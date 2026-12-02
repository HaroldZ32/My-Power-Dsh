import { isAbsolute, relative, sep } from "node:path"
import { dispatchNameKey } from "./dispatch.ts"
import type { TeamActionCaller, TeamActionDeps } from "./team-actions.ts"
import { locateProject } from "./project-store.ts"
import { readTeam, taskOwnerMatches, type TeamMemberRecord, type TeamRecord } from "./team-store.ts"
import { WORKTREE_SERVICE, type WorktreeServiceView } from "./worktree.ts"

/** Live registry identity and physical cwd; both are needed for a reseeded or alternate seat. */
export interface WorktreeResident {
  /** An agent id or a session id reported by the same live registry. */
  readonly id: string
  /** Physical working directory, resolved without a process-cwd fallback. */
  readonly cwd: string
}

/** Exact host leases undergoing disposal; a periodic pass must wait for them as well. */
const releasing = new Map<string, Promise<void>>()

/** Non-dispatch transports may cold-resume a seat without opening the idle guard's tool window. */
const waking = new Map<string, number>()

/** Track a pending transport until it either enters the live registry or refuses delivery. */
export function beginWorktreeWake(handle: string): () => void {
  waking.set(handle, (waking.get(handle) ?? 0) + 1)
  return (): void => {
    /** Several messages can target the same seat before the first wakes it. */
    const remaining = (waking.get(handle) ?? 0) - 1
    if (remaining <= 0) waking.delete(handle)
    else waking.set(handle, remaining)
  }
}

/** Check whether a worktree contains a live working directory or durable project root. */
function contains(parent: string, child: string): boolean {
  /** Relative path also handles workspace roots reached by different lexical spellings. */
  const path = relative(parent, child)
  return path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path)
}

/** Retirement retains every plausible owner, even when the board's lookup resolves to another seat. */
function couldOwnTask(record: TeamRecord, owner: string | undefined, member: TeamMemberRecord): boolean {
  if (owner === undefined || owner === "") return false
  /** Owner-only dispatch resolves the display name with this same key. */
  const key = dispatchNameKey(owner)
  return [member.id, member.projectMemberId, member.name, member.executorRef].some((alias) =>
    alias !== undefined && (alias === owner || (key !== "" && dispatchNameKey(alias) === key)))
    || taskOwnerMatches(record, owner, [member.id])
}

/** An ended archive is authority only for the exact, successfully opened seat. */
function completedMember(record: TeamRecord, member: TeamMemberRecord): boolean {
  return (member.status === "inactive" || member.status === "running") && !!member.executorRef
    && member.mode !== "checkpoint" && member.fenced !== true && member.handoff === undefined && !record.tasks.some((task) =>
      (task.status === "pending" || task.status === "claimed" || task.status === "in_progress") && couldOwnTask(record, task.owner, member))
}

/** A Cellwork board can replace a seat handle without a complete durable predecessor history. */
function mayHaveCellworkPredecessor(record: TeamRecord): boolean {
  return record.parentTeamId !== undefined || /^cell cell-\d{8}T\d{9}Z(?:-[a-z0-9]{1,6})?(?: execution)?$/.test(record.name)
}

/** Reconcile from indexed candidates only, reading each named team once and probing liveness lazily. */
export async function reconcileTeamWorktrees(deps: TeamActionDeps, caller: TeamActionCaller, teamId?: string, failed?: ReadonlySet<string>, periodic: boolean = true): Promise<void> {
  try {
    /** An older disabled, absent or independently loaded worktree row simply keeps its old behavior. */
    const service = deps.service(WORKTREE_SERVICE) as WorktreeServiceView | undefined
    if (typeof service?.retireTeamWorktrees !== "function") return
    /** Older allocation resolves the actual checkout, which can differ from the board's state root. */
    const roots = new Set([caller.workspace, caller.checkoutRoot ?? caller.workspace])
    /** The small batch may cover several seats of one team. */
    const archives = new Map<string, TeamRecord | undefined>()
    /** A periodic call from a plain tool/session cwd may still need an authenticated project binding. */
    let project: ReturnType<typeof locateProject> | undefined
    for (const workspace of roots) {
      await service.retireTeamWorktrees({ workspace, ...(teamId === undefined ? { periodic } : { teamId }), decision: async (ref, path): Promise<string | (() => Promise<void>)> => {
        project ??= locateProject(caller.workspace)
        /** Durable project state and independent copy bindings can outlive any team board. */
        if (project.copy !== undefined || (project.record !== undefined && (contains(path, project.record.projectRoot)
          || project.record.copies.some((copy) => contains(path, copy.checkoutRoot) || contains(copy.checkoutRoot, path))))) return "project-owned checkout"
        if (!archives.has(ref.teamId)) archives.set(ref.teamId, readTeam(project.record?.projectRoot ?? caller.workspace, ref.teamId))
        /** Require a positively ended record, never a missing or inferred archive. */
        const record = archives.get(ref.teamId)
        if (record === undefined || record.teamId !== ref.teamId) return "owning team record is unavailable"
        if (record.phase !== "ended" || typeof record.endedAt !== "string" || !Number.isFinite(Date.parse(record.endedAt))) return "skip"
        if (!Array.isArray(record.members) || !Array.isArray(record.tasks)) return "ended team record is incomplete"
        /** A pending spawn or any unfinished assigned work remains outside automatic retirement. */
        const seats = record.members.filter((member) => member.name === ref.member)
        /** Resolve only an unambiguous roster owner. */
        const seat = seats.length === 1 ? seats[0] : undefined
        if (seat === undefined || !completedMember(record, seat)) return "member ownership or completion is unconfirmed"
        if (mayHaveCellworkPredecessor(record)) return "Cellwork predecessor write ownership cannot be verified"
        /** A completedMember necessarily has a handle, but this guard also protects the registry lookup. */
        const handle = seat.executorRef
        if (typeof handle !== "string" || handle === "" || failed?.has(handle) === true || releasing.has(handle) || waking.has(handle)
          || deps.worktreeDispatchInFlight?.(handle) === true) return "executor shutdown is pending or unconfirmed"
        /** A second DSH sharing session storage may still hold the child even when this registry is empty. */
        const residents = deps.worktreeResidents?.(caller)
        if (residents === undefined) return "live agent registry is unavailable"
        if (residents.some((agent) => agent.id === handle || contains(path, agent.cwd))) return "a live agent still holds the checkout"
        /** Hold the durable cold-session lease until after the worktree service has finished with Git. */
        const release = await deps.holdColdWorktreeSession?.(handle)
        if (release === undefined) return "session write ownership is held or cannot be verified"
        /** Until the worktree service accepts ownership, this callback is responsible for closing the lease. */
        let transferred = false
        try {
          /** Detect an unrelated local agent entering the directory while the storage probe was pending. */
          const current = deps.worktreeResidents?.(caller)
          if (current === undefined || current.some((agent) => agent.id === handle || contains(path, agent.cwd))) {
            return "live checkout state changed during the ownership check"
          }
          transferred = true
          return release
        } finally {
          if (!transferred) await release()
        }
      } })
    }
  } catch (error) {
    deps.log(`[mpd-team-core] team checkout retirement deferred: ${error instanceof Error ? error.name : "workspace unavailable"}`)
  }
}

/** Wait briefly for exact owned leases; long shutdowns remain visible to subsequent normal use. */
export async function finishTeamWorktrees(deps: TeamActionDeps, caller: TeamActionCaller, record: TeamRecord): Promise<void> {
  /** Share repeated ends' in-flight disposal without reissuing it. */
  const pending: Promise<void>[] = []
  /** A rejected release cannot authorize removal on this end attempt. */
  const failed = new Set<string>()
  try {
    /** Resolve the optional capability only when a real worktree-backed member was raised. */
    const worktrees = deps.service(WORKTREE_SERVICE) as WorktreeServiceView | undefined
    if (typeof worktrees?.retireTeamWorktrees !== "function") return
    /** Backends without an exact lease can still reconcile after the registry confirms departure. */
    const executor = caller.agent === undefined ? undefined : deps.executor()
    for (const seat of record.members) {
      /** Only completed run activations can be closed, regardless of durable roster identity. */
      const handle = seat.executorRef
      if (!handle || !completedMember(record, seat) || waking.has(handle) || deps.worktreeDispatchInFlight?.(handle) === true
        || typeof executor?.releaseWorktreeActivation !== "function") continue
      /** A repeated call may arrive while the same host release is still settling. */
      let release = releasing.get(handle)
      if (release === undefined) {
        release = executor.releaseWorktreeActivation(record.teamId, seat.id, handle)
        releasing.set(handle, release)
        void release.then(() => releasing.delete(handle), () => releasing.delete(handle))
      }
      pending.push(release.catch(() => { failed.add(handle) }))
    }
    if (pending.length > 0) {
      /** Retain a slow checkout rather than making team end wait indefinitely for a provider. */
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        await Promise.race([Promise.all(pending), new Promise<void>((done) => { timer = setTimeout(done, 1_000) })])
      } finally {
        clearTimeout(timer)
      }
    }
  } catch (error) {
    deps.log(`[mpd-team-core] team checkout shutdown deferred: ${error instanceof Error ? error.name : "executor unavailable"}`)
  }
  await reconcileTeamWorktrees(deps, caller, record.teamId, failed)
}
