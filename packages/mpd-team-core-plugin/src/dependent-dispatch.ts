import { isRecord, type DshAdapter } from "../../mpd-dsh-adapter-plugin/src/index"
import { WAKE_RECHECK_MS } from "./captain-event-wait.ts"
import { captainWakeScope } from "./captain-wake.ts"
import { runDispatch, type TeamActionDeps } from "./team-actions.ts"
import { readTeam, readyTasks, type TeamRecord } from "./team-store.ts"

/** A released revision and its earliest retry after a native capacity refusal. */
interface PendingRevision {
  /** The exact revision released by the predecessor. */
  readonly revision: number
  /** Monotonic deadline in milliseconds, absent before the first refusal. */
  readonly retryAt?: number
}

/** Authorization for the specific pending revisions a successful closure released. */
interface PendingDispatch {
  /** The canonical board location captured by the closing tool. */
  readonly workspace: string
  /** The board this batch belongs to. */
  readonly teamId: string
  /** The recorded lead at the time of the closure. */
  readonly lead: string
  /** Pending revisions that can be dispatched under this authorization. */
  readonly revisions: Map<string, PendingRevision>
}

/** Schedule committed releases on the captain's executor, outside the closing tool's write lock. */
export function installDependentDispatch(dsh: Pick<DshAdapter, "liveAgents" | "liveAgentExact" | "onEvent">, deps: TeamActionDeps): {
  enqueue: (workspace: string, record: TeamRecord, ids: ReadonlySet<string>) => void
  dispose: () => void
} {
  /** Queued releases are local to this row and shared by status events and the retry timer. */
  const pending = new Map<string, PendingDispatch>()
  /** One wake-up can be scheduled while no pass is running. */
  let scheduled: ReturnType<typeof setImmediate> | undefined
  /** Deferred retries also notice board availability and hold changes with no host status edge. */
  let retry: ReturnType<typeof setTimeout> | undefined
  /** A running pass owns the queue until its last transport settles. */
  let running = false
  /** Stop async work at the next boundary when the row unloads. */
  let disposed = false

  /** Coalesce duplicate events and never overlap our own passes. */
  const schedule = (): void => {
    if (disposed || running || scheduled !== undefined || pending.size === 0) return
    clearTimeout(retry)
    scheduled = setImmediate(() => {
      scheduled = undefined
      running = true
      void drain().finally(() => {
        running = false
        if (disposed || pending.size === 0) return
        retry = setTimeout(schedule, WAKE_RECHECK_MS)
        retry.unref()
      })
    })
  }

  /** Re-read the exact board and registry before each owner's assignment is considered. */
  const drain = async (): Promise<void> => {
    for (const [key, batch] of pending) {
      if (disposed) return
      try {
        /** The durable board must still belong to the same captain. */
        const record = readTeam(batch.workspace, batch.teamId)
        if (record === undefined || record.endedAt !== undefined || record.phase === "ended" || record.leadSessionId !== batch.lead) {
          pending.delete(key)
          continue
        }
        /** Drop changes such as a manual claim or a task reallocation. */
        const ready = readyTasks(record)
        for (const [id, candidate] of batch.revisions) {
          if (!ready.some((task) => task.id === id && task.revision === candidate.revision)) batch.revisions.delete(id)
        }
        if (batch.revisions.size === 0) { pending.delete(key); continue }
        /** Session IDs and Agent IDs can differ. Require one exact live captain on this board. */
        const agents = (dsh.liveAgents?.() ?? []).filter((agent) => isRecord(agent.session) && agent.session.id === batch.lead)
        /** The resolved captain, never the member whose tool caused this pass. */
        const [captain] = agents
        if (agents.length !== 1 || captain === undefined || dsh.liveAgentExact?.(captain.id) !== captain) continue
        /** Use the captain's explicit checkout and the closure's original project state root. */
        const scope = captainWakeScope(captain)
        if (scope?.workspace !== batch.workspace || scope.sessionId !== batch.lead) continue
        /** Measure cooldowns independently of status events and wall-clock changes. */
        const now = performance.now()
        /** Freeze eligible candidates while another tool may enqueue further releases. */
        const candidates = new Map([...batch.revisions].filter(([, candidate]) => (candidate.retryAt ?? 0) <= now))
        if (candidates.size === 0) continue
        /** Reuse the owner-only planner, dispatch window, compare-and-set and ledger. */
        const result = await runDispatch(deps, { workspace: batch.workspace, checkoutRoot: scope.checkout, sessionId: batch.lead, lineage: [], agent: captain }, {}, {
          teamId: batch.teamId,
          revisions: new Map([...candidates].map(([id, candidate]) => [id, candidate.revision])),
          // An unmounted member can still be cold-resumed by the native executor.
          memberBusy: (handle) => dsh.liveAgentExact?.(handle)?.status === "running",
          beginSend: (id) => !disposed && dsh.liveAgentExact?.(captain.id) === captain && pending.get(key) === batch
            && batch.revisions.get(id) === candidates.get(id) && batch.revisions.delete(id),
          deferCapacity: (id) => {
            /** Restore only the revision this pass consumed, without replacing newer work. */
            const candidate = candidates.get(id)
            /** A fresh closure may have updated this task while transport was suspended. */
            const queued = batch.revisions.get(id)
            if (disposed || pending.get(key) !== batch || candidate === undefined
              || (queued !== undefined && queued.revision !== candidate.revision)) return
            batch.revisions.set(id, { revision: candidate.revision, retryAt: performance.now() + WAKE_RECHECK_MS })
            if (candidate.retryAt === undefined) deps.log(`[mpd-team-core] dependency dispatch ${batch.teamId}/${id}: native ACTIVATION_LIMIT_REACHED before inbox admission; retry scheduled`)
          },
        })
        if (result.ok) {
          for (const skipped of result.skipped) {
            if (!batch.revisions.has(skipped.taskId)) deps.log(`[mpd-team-core] dependency dispatch ${batch.teamId}/${skipped.taskId}: ${skipped.reason}`)
          }
        } else if (result.unexpected === true) deps.log(`[mpd-team-core] dependency dispatch ${batch.teamId}: ${result.error}`)
        if (batch.revisions.size === 0 && pending.get(key) === batch) pending.delete(key)
      } catch (error) {
        deps.log(`[mpd-team-core] dependency dispatch ${batch.teamId}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
  }

  /** A yielding member or a reopened captain can make a queued release dispatchable. */
  const listeners = ["agent/status", "agent/created", "agent/disposed"].map((event) => dsh.onEvent?.(event, schedule))
  return {
    /** Queue only the revisions the successful close reported as unblocked. */
    enqueue(workspace: string, record: TeamRecord, ids: ReadonlySet<string>): void {
      if (disposed) return
      /** Roots, unassigned rows and already-active dependents are outside the closure's authority. */
      const tasks = record.tasks.filter((task) => ids.has(task.id) && task.status === "pending" && task.owner && task.blockedBy.length > 0)
      if (tasks.length === 0) return
      /** Team IDs are scoped to one durable workspace. */
      const key = JSON.stringify([workspace, record.teamId])
      /** A captain change invalidates authorization captured under the previous lead. */
      const existing = pending.get(key)
      /** Reuse the batch only while it belongs to the same captain. */
      const batch = existing?.lead === record.leadSessionId ? existing : { workspace, teamId: record.teamId, lead: record.leadSessionId, revisions: new Map<string, PendingRevision>() }
      for (const task of tasks) {
        if (batch.revisions.get(task.id)?.revision !== task.revision) batch.revisions.set(task.id, { revision: task.revision })
      }
      pending.set(key, batch)
      schedule()
    },
    /** Release the pending queue, host subscriptions and retry timer on row unload. */
    dispose(): void {
      disposed = true
      clearImmediate(scheduled)
      clearTimeout(retry)
      pending.clear()
      for (const off of listeners) if (typeof off === "function") off()
    },
  }
}
