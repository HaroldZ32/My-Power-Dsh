// AC-D5 — a MEMBER session resolves ITS OWN team and may close a task IT OWNS.
//
// THE TWO MEASURED DEFECTS THIS FILE PINS (both on a real session of the tui-dag-highlight wave):
//   D5a — a member session could not close its own board row: `agent_teams_task {action:"complete"}`
//         answered `no team record in this workspace — approve a plan first`. `recordFor` resolved a
//         team only through the ACTIVE-INDEX arm or the `leadSessionId` arm, and a teammate is neither
//         the index's key nor any record's lead — so a member resolved NOTHING.
//   D5b — the captain's own close was refused: `task T1 is owned by "Plan Reviewer" and this caller is
//         neither that owner nor this team's lead`, while `leadSessionId` on that very record named the
//         calling session. The closure gate read only the OFFICIAL membership flag, and in a dsh-tui
//         boot that service cannot mount at all, so the flag was always false.
//
// THE CAPTAIN'S RULING, which is what the arms below measure: a member resolves its own team and may
// close a task it OWNS; a member is STILL refused a task it does not own; the team's LEAD may close any
// task. Nothing wider — a member can never close a stranger's row, and a session that belongs to no
// team keeps exactly the refusal it got before.
//
// BOTH ENTRY POINTS ARE THE REAL ONES: the tool arms drive `apply()`'s own registered tools through
// their `execute` (the `agent_teams_plan` / `agent_teams_task` surface a captain and a member actually
// call), and the two store arms call `casCloseTask` straight, which is the pure decision the tool
// delegates to. No arm restates the resolution rule — each one reads the board back from disk.
import { afterEach, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, readFileSync, rmdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { apply, TEAMS_SERVICE, type MpdTeamsService } from "../src/index.ts"
import { activeTeamId, addTeamMember, addTeamTask, casCloseTask, createTeam, readTeam, settleMember, teamRecordPath, updateTeamMember, writeTeam } from "../src/team-store.ts"
import { ledgerKey, type DispatchLedger } from "../src/dispatch.ts"

/** One captured tool registration, with `execute` kept so an arm can actually drive it. */
interface Tool {
  /** The registered tool name. */
  name: string
  /** The registered tool's executor, exactly as the harness would call it. */
  execute: (args: unknown, exec: unknown) => Promise<unknown>
}

/** The session id the plan is approved from, so every fixture knows who the Lead is. */
const LEAD = "lead-session-1"

/** The instant the store arms stamp, so their fixtures are deterministic. */
const NOW = new Date("2026-10-07T12:00:00.000Z")

/** Every sandbox workspace these arms created, removed after each test. */
const sandboxes: string[] = []
/** Mounted rows must release host subscriptions and timers before their workspace is removed. */
const mounts: Array<() => void> = []
afterEach(() => {
  for (const dispose of mounts.splice(0)) dispose()
  for (const dir of sandboxes.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** The harness one arm drives: the sandbox, the registered tools and the published service. */
interface Harness {
  /** The sandbox workspace every call is scoped to. */
  workspace: string
  /** The tools the plugin registered, by name. */
  tools: Map<string, Tool>
  /** The `mpdTeams` service the plugin published; read through a getter because `apply` runs later. */
  readonly service: MpdTeamsService | undefined
  /** Every answer the stub's membership read gave, so an arm can prove the official plane was BLIND. */
  membershipAnswers: Array<{ role?: string; name?: string } | undefined>
  /**
   * Drive one registered tool by name as a given session.
   * @param name - the registered tool name.
   * @param args - the tool arguments.
   * @param sessionId - the calling session, which is what the resolution arms vary.
   * @param title - the session header title, the second identity spelling the close path sends.
   * @returns the tool's own result, or its thrown refusal.
   */
  call: (name: string, args: unknown, sessionId: string, title?: string) => Promise<unknown>
}

/**
 * Build the harness: the real plugin applied against a stub composition.
 *
 * THE OFFICIAL PLANE IS ABSENT ON PURPOSE, which is the measured condition of both defects: the team
 * service cannot mount in a dsh-tui boot, so `teamMembership` answers `undefined` on every call (the
 * `membershipAnswers` log is what lets an arm prove the lead identity came from the RECORD and not from
 * that flag). The executor is a stub that mints one predictable handle per member NAME, which the
 * record then keeps as that member's `executorRef` — the very spelling the member's own session id is.
 * @returns the harness an arm drives.
 */
function harness(host?: {
  readonly agents: Map<string, { id: string; status: string; session: { id: string; header: { cwd: string; origin?: string } } }>
  readonly statuses: Set<(event: unknown) => unknown>
  readonly deliveries: Array<{ caller: unknown; handle: string; content: string }>
  readonly transport?: { started: () => void; release: Promise<void> }
  readonly executorKind?: "native" | "official"
  readonly beforeDelivery?: () => void
  readonly afterDelivery?: () => void
}): Harness {
  /** The sandbox workspace, which is also what `workspaceRoot` answers. */
  const workspace = mkdtempSync(join(tmpdir(), "mpd-member-close-"))
  sandboxes.push(workspace)
  /** The tools the plugin registered. */
  const tools = new Map<string, Tool>()
  /** The service the plugin published. */
  let service: MpdTeamsService | undefined
  /** Every membership answer the stub gave: all `undefined`, by the harness contract above. */
  const membershipAnswers: Array<{ role?: string; name?: string } | undefined> = []
  /** The stub backend: it raises any member and mints a handle derived from the member's name. */
  const executor = {
    kind: host?.executorKind ?? "native",
    reason: "the arm's own executor",
    providers: (): string[] => ["spawn"],
    /**
     * Record nothing and answer a predictable handle.
     * @param _caller - the Lead agent, which this stub never inspects.
     * @param request - the raise request, read for the member's name.
     * @returns the handle the record will keep as the member's `executorRef`.
     */
    spawn: async (_caller: unknown, request: { name?: string }): Promise<{ handle: string; executor: string }> => ({
      handle: "child-" + String(request?.name ?? "").replace(/\s+/g, "-"),
      executor: "native",
    }),
    /** Observe delivery and the agent object the executor actually received. */
    send: async (caller: unknown, handle: string, content: string): Promise<void> => {
      host?.beforeDelivery?.()
      host?.deliveries.push({ caller, handle, content })
      host?.afterDelivery?.()
      if (host?.transport !== undefined) { host.transport.started(); await host.transport.release }
    },
    /** Interrupt nobody; no arm interrupts. */
    interrupt: async (): Promise<void> => {},
    /** The backend tracks no live identity — the same blindness as a dsh-tui boot. */
    membership: (): undefined => undefined,
    /** The backend tracks no members; the record is the roster. */
    members: (): [] => [],
  }
  /** The stub adapter: the seams this row uses, and nothing else. */
  const dsh = {
    registerTool: (definition: Tool): (() => void) => { tools.set(definition.name, definition); return () => {} },
    registerCommand: (): (() => void) => () => {},
    workspaceRoot: (): string => workspace,
    text: (value: unknown): unknown => value,
    teamExecutor: (): typeof executor => executor,
    teamMembership: (): undefined => { membershipAnswers.push(undefined); return undefined },
    teamListMembers: (): [] => [],
    teamListTasks: (): [] => [],
    capabilities: (): Record<string, never> => ({}),
    liveAgents: () => [...(host?.agents.values() ?? [])],
    liveAgent: (id: string) => host?.agents.get(id),
    liveAgentExact: (id: string) => host?.agents.get(id),
    onEvent: (name: string, listener: (event: unknown) => unknown): (() => void) => {
      if (name === "agent/status") host?.statuses.add(listener)
      return () => { host?.statuses.delete(listener) }
    },
  }
  /** The minimal cordis context `apply` needs; `provide` captures the service it publishes. */
  const ctx = {
    get: (id: string) => (id === "mpdDsh" ? dsh : undefined),
    on: (event: string, listener: () => void): void => { if (event === "dispose") mounts.push(listener) },
    effect: (fn: () => unknown) => { try { return fn() ?? (() => {}) } catch { return () => {} } },
    provide: (id: string, value: unknown) => { if (id === TEAMS_SERVICE) service = value as MpdTeamsService },
    inject: (): void => {},
  }
  apply(ctx as never)
  return {
    workspace,
    tools,
    membershipAnswers,
    /** The service the plugin published; a getter because `apply` runs after this literal is built. */
    get service(): MpdTeamsService | undefined { return service },
    call: async (name: string, args: unknown, sessionId: string, title?: string) => {
      /** The registered tool, or a thrown error naming what WAS registered. */
      const tool = tools.get(name)
      if (tool === undefined) throw new Error(`no tool ${name} (have ${[...tools.keys()].join(", ")})`)
      /** The calling agent in the shape `sessionIdOf` reads, with the title only when given. */
      const agent = host?.agents.get(sessionId) ?? { session: { id: sessionId, ...(title === undefined ? {} : { header: { title } }) } }
      return tool.execute(args, { agent, signal: undefined })
    },
  }
}

/**
 * Approve a two-member, two-task team through the REAL plan tool, as {@link LEAD}.
 *
 * T1 is owned by "Senior Engineer" and T2 by "Reviewer", so an arm can always ask a member to close a
 * row it owns and a row it does not.
 * @param h - the harness to approve in.
 * @returns the approved team's id.
 */
async function approveTeam(h: Harness, withJoin: boolean = false, withOccupancy: boolean = false): Promise<string> {
  await h.call("agent_teams_plan", { action: "create", name: "the wave", description: "one wave" }, LEAD)
  await h.call("agent_teams_plan", { action: "add_member", member: { name: "Senior Engineer", description: "implements", prompt: "You implement." } }, LEAD)
  await h.call("agent_teams_plan", { action: "add_member", member: { name: "Reviewer", description: "judges", prompt: "You review." } }, LEAD)
  await h.call("agent_teams_plan", { action: "create_task", task: { subject: "the lane work", description: "own the record", owner: "Senior Engineer", blocked_by: [] } }, LEAD)
  await h.call("agent_teams_plan", { action: "create_task", task: { subject: "the review", description: "judge it", owner: "Reviewer", blocked_by: [] } }, LEAD)
  if (withJoin) {
    if (withOccupancy) {
      await h.call("agent_teams_plan", { action: "create_task", task: { subject: "the free owner's join", description: "verify both predecessors", owner: "Senior Engineer", blocked_by: ["T1", "T2"] } }, LEAD)
    }
    await h.call("agent_teams_plan", { action: "create_task", task: { subject: "the downstream join", description: "verify both predecessors", owner: "Reviewer", blocked_by: ["T1", "T2"] } }, LEAD)
    await h.call("agent_teams_plan", { action: "create_task", task: { subject: "an unrelated root", description: "stays pending unless explicitly claimed", owner: withOccupancy ? "Reviewer" : "Senior Engineer", blocked_by: [] } }, LEAD)
  }
  await h.call("agent_teams_plan", { action: "approve" }, LEAD)
  /** The team the approval bound to the Lead session. */
  const teamId = activeTeamId(h.workspace, LEAD)
  if (teamId === undefined) throw new Error("the approval bound no team to the lead session")
  return teamId
}

/** Drive joined dependencies and the dispatch guard through the registered public tools. */
test.each(["yield", "halt", "fence", "end", "manual", "concurrent"] as const)("dependent dispatch preserves %s behavior after a member closes the join", async (scenario) => {
  /** Notify the concurrent case when the automatic pass has started transport. */
  const started = Promise.withResolvers<void>()
  /** Hold that transport until after a second caller attempts manual dispatch. */
  const release = Promise.withResolvers<void>()
  /** Track the executor boundary and the exact registered agent objects. */
  const host: NonNullable<Parameters<typeof harness>[0]> = {
    agents: new Map(), statuses: new Set(), deliveries: [],
    ...(scenario === "concurrent" ? { transport: { started: started.resolve, release: release.promise } } : {}),
  }
  /** The public tool registry and the team's on-disk state. */
  const h = harness(host)
  /** Keep the original captain separate from the child that closes the task. */
  const captain = { id: LEAD, status: "idle", session: { id: LEAD, header: { cwd: h.workspace } } }
  /** The two members remain live while executing their own close calls. */
  const children = ["child-Senior-Engineer", "child-Reviewer"].map((id) => ({ id, status: "running", session: { id, header: { cwd: h.workspace, origin: "subagent" } } }))
  for (const agent of [captain, ...children]) host.agents.set(agent.id, agent)
  /** Drive the same plan creation and approval used by ordinary Team clients. */
  const teamId = await approveTeam(h, true)
  /** The Reviewer is the second predecessor's owner and the join's declared owner. */
  const reviewer = host.agents.get("child-Reviewer")
  if (reviewer === undefined) throw new Error("missing Reviewer agent")
  await h.call("agent_teams_task", { action: "claim", task_id: "T1" }, "child-Senior-Engineer")
  await h.call("agent_teams_task", { action: "claim", task_id: "T2" }, reviewer.id)
  expect(await h.call("agent_teams_task", { action: "complete", task_id: "T1" }, "child-Senior-Engineer")).toMatchObject({ status: "completed", dependents: [] })
  await Bun.sleep(75)
  expect(host.deliveries).toEqual([])
  if (scenario === "halt") await h.call("agent_teams_control", { action: "halt", reason: "QA hold" }, LEAD)
  if (scenario === "fence") await h.call("agent_teams_control", { action: "fence", member: "Reviewer", reason: "QA fence" }, LEAD)
  expect(await h.call("agent_teams_task", { action: "fail", task_id: "T2" }, reviewer.id)).toMatchObject({ status: "failed", dependents: [{ id: "T3", became: "released-by-failure" }] })
  await Bun.sleep(75)
  expect(host.deliveries).toEqual([])
  if (scenario === "end") await h.call("agent_teams_control", { action: "end", reason: "QA end" }, LEAD)
  if (scenario === "manual") await h.call("agent_teams_dispatch", { action: "run", limit: 1 }, LEAD)
  /** Repeated notifications must neither add a second assignment nor launch the unrelated root. */
  const idle = (): void => { for (const listener of host.statuses) listener({ agent: reviewer, status: "idle" }) }
  reviewer.status = "idle"
  idle()
  idle()
  if (scenario === "concurrent") {
    try {
      await Promise.race([started.promise, Bun.sleep(800).then(() => { throw new Error("automatic dispatch never reached the executor") })])
      await expect(h.call("agent_teams_dispatch", { action: "run", limit: 1 }, "child-Senior-Engineer")).rejects.toThrow("a dispatch pass for this team is already running")
    } finally { release.resolve() }
  }
  if (scenario === "halt" || scenario === "fence") {
    await Bun.sleep(75)
    expect(host.deliveries).toEqual([])
    if (scenario === "halt") await h.call("agent_teams_control", { action: "resume" }, LEAD)
    else await h.call("agent_teams_control", { action: "unfence", member: "Reviewer" }, LEAD)
    idle()
  }
  if (scenario === "end") {
    await Bun.sleep(100)
    expect(host.deliveries).toEqual([])
    return
  }
  await until(() => host.deliveries.length > 0 && statusOnDisk(h.workspace, teamId, "T3") === "in_progress", "automatic T3 delivery and claim")
  expect(host.deliveries).toEqual([{ caller: captain, handle: reviewer.id, content: expect.stringContaining("T3") }])
  expect(host.deliveries[0]?.caller).toBe(captain)
  expect(readTeam(h.workspace, teamId)?.tasks).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: "T3", status: "in_progress", owner: "Reviewer" }),
    expect.objectContaining({ id: "T4", status: "pending" }),
  ]))
  // Nudge the scheduler after the claim and observe a separate window for stray deliveries.
  idle()
  await Bun.sleep(100)
  expect(host.deliveries).toHaveLength(1)
  expect(statusOnDisk(h.workspace, teamId, "T4")).toBe("pending")
})

/** Wait for observable delivery and its board write, with a deadline on regression. */
async function until(condition: () => boolean, description: string): Promise<void> {
  /** Monotonic deadline covering a deferred queue pass. */
  const deadline = performance.now() + 1_800
  while (!condition()) {
    if (performance.now() >= deadline) throw new Error(`Timed out waiting for ${description}`)
    await Bun.sleep(10)
  }
}

/** The programmable executor and registry used by the public-handler dispatch fixtures. */
type DispatchHost = NonNullable<Parameters<typeof harness>[0]>

/** A native executor with a live captain and cold members isolates durable seat occupancy. */
function coldDispatchFixture(transport?: DispatchHost["transport"]): { h: Harness; host: DispatchHost; nudge: () => void } {
  /** Registry and delivery log available to the executor. */
  const host: DispatchHost = { agents: new Map(), statuses: new Set(), deliveries: [], ...(transport === undefined ? {} : { transport }) }
  /** The registered production handlers and fresh workspace. */
  const h = harness(host)
  /** The sole resident who can authorize an automatic pass. */
  const captain = { id: LEAD, status: "idle", session: { id: LEAD, header: { cwd: h.workspace } } }
  host.agents.set(LEAD, captain)
  return { h, host, nudge: (): void => { for (const listener of host.statuses) listener({ agent: captain, status: "idle" }) } }
}

/** A public captain claim occupies the same seat regardless of the stored owner spelling. */
test.each(["M2", "project", "reviewer", "child-Reviewer", "pre-send"] as const)("dependency dispatch honors %s board occupancy", async (spelling) => {
  /** Signal that the first transport entered the race window. */
  const started = Promise.withResolvers<void>()
  /** Release the first send after the competing claim commits. */
  const finish = Promise.withResolvers<void>()
  /** Observe deliveries and trigger a normal status edge when needed. */
  const { h, host, nudge } = coldDispatchFixture(spelling === "pre-send" ? { started: started.resolve, release: finish.promise } : undefined)
  /** Pin the approved board so each assertion reads the same row. */
  const teamId = await approveTeam(h, true, true)
  /** Select the persisted claimant spelling for this arm. */
  const claimant = spelling === "project" ? readTeam(h.workspace, teamId)?.members.find((member) => member.id === "M2")?.projectMemberId : spelling === "pre-send" ? "M2" : spelling
  if (claimant === undefined) throw new Error("the approved Reviewer has no project identity")
  /** Occupy the Reviewer using the public captain claim. */
  const claim = async (): Promise<void> => {
    expect(await h.call("agent_teams_task", { action: "claim", task_id: "T5", claimant }, LEAD)).toMatchObject({ task: { owner: claimant, status: "in_progress" } })
  }
  await h.call("agent_teams_task", { action: "claim", task_id: "T1" }, "child-Senior-Engineer")
  await h.call("agent_teams_task", { action: "claim", task_id: "T2" }, "child-Reviewer")
  await h.call("agent_teams_task", { action: "complete", task_id: "T1" }, "child-Senior-Engineer")
  await Bun.sleep(75)
  expect(host.deliveries).toEqual([])
  if (spelling !== "pre-send") await claim()
  await h.call("agent_teams_task", { action: "complete", task_id: "T2" }, "child-Reviewer")
  if (spelling === "pre-send") {
    try {
      // T3 must already be in transport, so T4 was planned before the new public claim.
      await until(() => host.deliveries.length > 0, "first planned dispatch entering transport")
      await started.promise
      await claim()
    } finally { finish.resolve() }
  }
  await until(() => statusOnDisk(h.workspace, teamId, "T3") === "in_progress", "the unoccupied member's claim")
  await Bun.sleep(75)
  expect(host.deliveries.map(({ handle }) => handle)).toEqual(["child-Senior-Engineer"])
  expect(statusOnDisk(h.workspace, teamId, "T4")).toBe("pending")
  await h.call("agent_teams_task", { action: "release", task_id: "T5" }, LEAD)
  expect(statusOnDisk(h.workspace, teamId, "T5")).toBe("pending")
  nudge()
  await until(() => host.deliveries.length > 1 && statusOnDisk(h.workspace, teamId, "T4") === "in_progress", "the Reviewer's dispatch after release")
  nudge()
  await Bun.sleep(75)
  expect(host.deliveries.map(({ handle }) => handle)).toEqual(["child-Senior-Engineer", "child-Reviewer"])
  expect(host.deliveries[1]?.content).toContain("T4")
  expect(statusOnDisk(h.workspace, teamId, "T5")).toBe("pending")
})

/** The public closure reports the synchronous storage error at either write boundary. */
test.each(["ledger", "board"] as const)("dependency dispatch on public fail with a %s write error", async (stage) => {
  /** Observe deliveries and trigger a normal status edge when needed. */
  const { h, host, nudge } = coldDispatchFixture()
  /** Pin the approved board so each assertion reads the same row. */
  const teamId = await approveTeam(h, true)
  await h.call("agent_teams_task", { action: "claim", task_id: "T1" }, "child-Senior-Engineer")
  await h.call("agent_teams_dispatch", { action: "run", limit: 1 }, LEAD)
  expect(ledgerOnDisk(h.workspace)[ledgerKey(teamId, "T2")]).toBeDefined()
  await h.call("agent_teams_task", { action: "complete", task_id: "T1" }, "child-Senior-Engineer")
  host.deliveries.length = 0
  // A directory at this store's temp path rejects the write even under an elevated account.
  const destination = stage === "ledger" ? join(h.workspace, ".mpd", "team", "dispatch.json") : teamRecordPath(h.workspace, teamId)
  /** Obstruct only the selected atomic write. */
  const failure = `${destination}.tmp-${process.pid}`
  mkdirSync(failure)
  try {
    await expect(h.call("agent_teams_task", { action: "fail", task_id: "T2" }, "child-Reviewer")).rejects.toThrow("EISDIR")
    expect(statusOnDisk(h.workspace, teamId, "T2")).toBe(stage === "ledger" ? "failed" : "in_progress")
  } finally { rmdirSync(failure) }
  if (stage === "board") {
    nudge()
    await Bun.sleep(75)
    expect(host.deliveries).toEqual([])
    expect(statusOnDisk(h.workspace, teamId, "T3")).toBe("pending")
    return
  }
  await until(() => host.deliveries.length > 0 && statusOnDisk(h.workspace, teamId, "T3") === "in_progress", "the dependent after a committed failure")
  nudge()
  await Bun.sleep(75)
  expect(host.deliveries.map(({ handle }) => handle)).toEqual(["child-Reviewer"])
  expect(host.deliveries[0]?.content).toContain("T3")
  expect(statusOnDisk(h.workspace, teamId, "T4")).toBe("pending")
})

/** The native host's structured capacity refusal observed through send_message. */
class SubagentError extends Error {
  /** The host's exact pre-admission refusal code. */
  readonly code = "ACTIVATION_LIMIT_REACHED"
  /** Keep the error name on the instance, as the pinned host does. */
  override name = "SubagentError"
}

/** Exercise a true native refusal, a misleading post-admission failure, and the fallback executor. */
test.each(["capacity", "uncertain", "fallback"] as const)("dependent transport outcome: %s", async (scenario) => {
  /** Observe the first attempt separately from inbox acceptance. */
  const firstAttempt = Promise.withResolvers<void>()
  /** Resolve only when the transport admits an assignment. */
  const accepted = Promise.withResolvers<void>()
  /** Native capacity stays occupied until the test releases it. */
  let full = true
  /** Count refused attempts and accepted transport invocations separately. */
  let attempts = 0
  /** Observe the transport from the actual registered Team tools. */
  const host: NonNullable<Parameters<typeof harness>[0]> = {
    agents: new Map(), statuses: new Set(), deliveries: [],
    executorKind: scenario === "fallback" ? "official" : "native",
    beforeDelivery: () => {
      attempts++
      firstAttempt.resolve()
      if (scenario !== "uncertain" && full) throw new SubagentError("capacity occupied")
    },
    afterDelivery: () => {
      accepted.resolve()
      if (scenario === "uncertain") {
        throw Object.assign(new Error("receipt missing after send (ACTIVATION_LIMIT_REACHED)"), { code: "ACTIVATION_LIMIT_REACHED" })
      }
    },
  }
  /** The isolated public tool fixture and its exact live captain. */
  const h = harness(host)
  /** The transport must use this original captain object. */
  const captain = { id: LEAD, status: "idle", session: { id: LEAD, header: { cwd: h.workspace } } }
  host.agents.set(LEAD, captain)
  /** The join is assigned to a cold reviewer and has two predecessors. */
  const teamId = await approveTeam(h, true)
  await h.call("agent_teams_task", { action: "claim", task_id: "T1" }, "child-Senior-Engineer")
  await h.call("agent_teams_task", { action: "claim", task_id: "T2" }, "child-Reviewer")
  await h.call("agent_teams_task", { action: "complete", task_id: "T1" }, "child-Senior-Engineer")
  await h.call("agent_teams_task", { action: "complete", task_id: "T2" }, "child-Reviewer")
  await Promise.race([firstAttempt.promise, Bun.sleep(800).then(() => { throw new Error("automatic dispatch did not attempt the join") })])
  expect(statusOnDisk(h.workspace, teamId, "T3")).toBe("pending")
  // Busy host activity must not trigger a tight send loop while the pool is full.
  for (let edge = 0; edge < 4; edge++) {
    for (const listener of host.statuses) listener({ agent: captain, status: "idle" })
    await Bun.sleep(20)
  }
  expect(attempts).toBe(1)
  full = false
  if (scenario === "capacity") {
    expect(host.deliveries).toEqual([])
    await Promise.race([accepted.promise, Bun.sleep(2800).then(() => { throw new Error("automatic dispatch did not retry after capacity returned") })])
    await until(() => statusOnDisk(h.workspace, teamId, "T3") === "in_progress", "the T3 claim after capacity returned")
    expect(attempts).toBe(2)
    expect(host.deliveries).toEqual([{ caller: captain, handle: "child-Reviewer", content: expect.stringContaining("T3") }])
    expect(statusOnDisk(h.workspace, teamId, "T3")).toBe("in_progress")
  } else {
    await Bun.sleep(1100)
    expect(attempts).toBe(1)
    expect(host.deliveries).toHaveLength(scenario === "uncertain" ? 1 : 0)
    expect(statusOnDisk(h.workspace, teamId, "T3")).toBe("pending")
  }
  expect(statusOnDisk(h.workspace, teamId, "T4")).toBe("pending")
})

/**
 * The executor handle the record kept for one member — which is that member's OWN session id.
 * @param workspace - the workspace holding the record.
 * @param teamId - the team to read.
 * @param memberName - the member to look up.
 * @returns the recorded handle.
 */
function handleOf(workspace: string, teamId: string, memberName: string): string {
  /** The member as the durable record names it. */
  const member = readTeam(workspace, teamId)?.members.find((candidate) => candidate.name === memberName)
  if (member?.executorRef === undefined) throw new Error(`the record kept no handle for "${memberName}"`)
  return member.executorRef
}

/** One task's status as the record on DISK holds it — the only reading an arm may call the board. */
function statusOnDisk(workspace: string, teamId: string, taskId: string): string | undefined {
  return readTeam(workspace, teamId)?.tasks.find((candidate) => candidate.id === taskId)?.status
}

/**
 * The dispatch ledger as this workspace has it ON DISK.
 *
 * Read straight from the documented sidecar path (`<workspace>/.mpd/team/dispatch.json`, named in
 * `src/index.ts`) rather than through a helper the fix could move, so an arm asserts the bytes a
 * release actually left behind.
 * @param workspace - the sandbox workspace.
 * @returns the parsed ledger; an absent or unreadable file is an empty ledger.
 */
function ledgerOnDisk(workspace: string): DispatchLedger {
  try {
    /** The parsed ledger, accepted only when it is a plain object — the rule `readLedger` applies. */
    const raw = JSON.parse(readFileSync(join(workspace, ".mpd", "team", "dispatch.json"), "utf8")) as DispatchLedger
    return raw !== null && typeof raw === "object" ? raw : {}
  } catch {
    return {}
  }
}

/**
 * Approve the team and dispatch BOTH of its ready tasks through the REAL dispatch tool, as {@link LEAD}.
 *
 * A release-authorization arm needs a pairing the ledger really holds: the pre-fix release freed that
 * row BEFORE it looked at who was calling, so an arm without one could not prove the pairing survived.
 * @param h - the harness to dispatch in.
 * @returns the approved team's id.
 */
async function dispatchedBoth(h: Harness): Promise<string> {
  /** The approved team, whose two ready tasks the pass must pair. */
  const teamId = await approveTeam(h)
  /** The pass's own answer. */
  const pass = await h.call("agent_teams_dispatch", { action: "run" }, LEAD) as { pairs?: Array<{ taskId?: string }> }
  expect(pass.pairs?.map((pair) => pair.taskId).sort()).toEqual(["T1", "T2"])
  return teamId
}

describe("AC-D5a — a member session resolves its own team", () => {
  test("a teammate is on the ROSTER, not in the index, and the tool path resolves it", async () => {
    /** The harness this arm drives. */
    const h = harness()
    /** The approved team. */
    const teamId = await approveTeam(h)
    /** The session id of the "Senior Engineer" member, as the backend minted it. */
    const member = handleOf(h.workspace, teamId, "Senior Engineer")
    // THE ARM IS THE ROSTER ARM and nothing else: the member is NOT the index's key for this team.
    expect(activeTeamId(h.workspace, member)).toBeUndefined()
    // The published service — the seam every other mpd surface reads — answers the same team.
    expect(h.service?.active(h.workspace, member)?.teamId).toBe(teamId)
    // AND THE TOOL PATH REALLY RESOLVES IT: `claim` needs a record, and before the fix this exact call
    // threw `no team record in this workspace — approve a plan first`.
    /** The claim's own answer. */
    const claimed = await h.call("agent_teams_task", { action: "claim", task_id: "T1" }, member) as { contract?: { taskId?: string; claimedBy?: string }; task?: { owner?: string } }
    expect(claimed.contract?.taskId).toBe("T1")
    expect(claimed.contract?.claimedBy).toBe(member)
    expect(claimed.task?.owner).toBe(member)
    // The claim landed on the member's OWN team and nowhere else.
    expect(readTeam(h.workspace, teamId)?.tasks.find((task) => task.id === "T1")?.owner).toBe(member)
  })

  test("a member completeS a task it OWNS and the board row goes terminal", async () => {
    /** The harness this arm drives. */
    const h = harness()
    /** The approved team. */
    const teamId = await approveTeam(h)
    /** The session id of the "Senior Engineer" member. */
    const member = handleOf(h.workspace, teamId, "Senior Engineer")
    await h.call("agent_teams_task", { action: "claim", task_id: "T1" }, member)
    /** The closure's own answer, which names the rule that allowed it. */
    const closed = await h.call("agent_teams_task", { action: "complete", task_id: "T1", note: "the lane landed" }, member) as { status?: string; closedBy?: string; note?: string; refused?: string }
    expect(closed.refused).toBeUndefined()
    expect(closed.status).toBe("completed")
    // OWNER, not the lead override: the member earned this closure itself.
    expect(closed.closedBy).toBe("owner")
    expect(closed.note).toBe("the lane landed")
    // THE BOARD ROW ITSELF, read back from disk: the closure is durable, not just a result payload.
    expect(statusOnDisk(h.workspace, teamId, "T1")).toBe("completed")
  })

  test("a member is STILL refused a task it does not own — and the refusal is quoted", async () => {
    /** The harness this arm drives. */
    const h = harness()
    /** The approved team. */
    const teamId = await approveTeam(h)
    /** The session id of the "Senior Engineer" member, which owns T1 and NOT T2. */
    const member = handleOf(h.workspace, teamId, "Senior Engineer")
    /** The refusal, in the shape the tool returns it. */
    const answer = await h.call("agent_teams_task", { action: "complete", task_id: "T2" }, member) as { refused?: string; taskId?: string }
    // THE EXACT SENTENCE, unchanged by this fix: a member may close only what it owns.
    expect(answer.refused).toBe('task T2 is owned by "Reviewer" and this caller is neither that owner nor this team\'s lead')
    expect(answer.taskId).toBe("T2")
    // AND NOTHING WAS WRITTEN: the stranger's row is exactly as it was.
    expect(statusOnDisk(h.workspace, teamId, "T2")).toBe("pending")
  })
})

describe("ordinary claim and close preserve the assigned attempt", () => {
  test("keeps declared and active ownership, replays the owner's claim, and permits explicit lead release", async () => {
    /** The real board tool on a disposable project with two assigned seats. */
    const h = harness()
    /** Both task rows preserve their declared owner before either member starts. */
    const teamId = await approveTeam(h)
    /** Resolve the board's exact recorded caller handles. */
    const writer = handleOf(h.workspace, teamId, "Senior Engineer")
    /** The second seat may claim only its own assignment until an explicit release. */
    const reviewer = handleOf(h.workspace, teamId, "Reviewer")
    await expect(h.call("agent_teams_task", { action: "claim", task_id: "T1" }, reviewer)).rejects.toThrow(/assigned to/)
    await expect(h.call("agent_teams_task", { action: "claim", task_id: "T1", claimant: writer }, reviewer)).rejects.toThrow(/cannot claim for/)
    /** The exact row and contract that the owner originally acquired. */
    const first = await h.call("agent_teams_task", { action: "claim", task_id: "T1" }, writer)
    await expect(h.call("agent_teams_task", { action: "claim", task_id: "T1", claimant: reviewer }, LEAD)).rejects.toThrow(/assigned to/)
    expect(await h.call("agent_teams_task", { action: "claim", task_id: "T1", claimant: "Senior Engineer" }, writer)).toEqual(first)
    expect(readTeam(h.workspace, teamId)?.tasks[0]).toMatchObject({ owner: writer, attempt: 1, status: "in_progress" })
    await expect(h.call("agent_teams_task", { action: "claim", task_id: "T1", expected_revision: 0 }, writer)).rejects.toThrow(/changed under you/)
    expect(await h.call("agent_teams_task", { action: "release", task_id: "T1" }, LEAD)).toMatchObject({ status: "pending" })
    /** A new authorized assignment after release increments the attempt once. */
    const reassigned = await h.call("agent_teams_task", { action: "claim", task_id: "T1", claimant: "Reviewer" }, LEAD)
    expect(reassigned).toMatchObject({ task: { owner: "Reviewer", attempt: 2 }, contract: { attempt: 2 } })
    expect(await h.call("agent_teams_task", { action: "complete", task_id: "T1" }, reviewer)).toMatchObject({ status: "completed", closedBy: "owner", attempt: 2 })
  })

  test("blocks successful review until its prerequisite closes and only the assigned reviewer can then complete", async () => {
    /** The harness provides actual member handles, while the fixture pins the board dependency. */
    const h = harness()
    /** The active board where T2 reviews T1. */
    const teamId = await approveTeam(h)
    /** Add the review dependency and retain the existing roster. */
    const team = readTeam(h.workspace, teamId)
    if (team === undefined) throw new Error("approval wrote no team")
    writeTeam(h.workspace, { ...team, tasks: team.tasks.map((row) => row.id === "T2" ? { ...row, kind: "review", blockedBy: ["T1"] } : row) })
    /** The original writer and verifier keep separate roles throughout the run. */
    const writer = handleOf(h.workspace, teamId, "Senior Engineer")
    /** Only this member can record successful closure of the independent review task. */
    const reviewer = handleOf(h.workspace, teamId, "Reviewer")
    await expect(h.call("agent_teams_task", { action: "claim", task_id: "T2" }, reviewer)).rejects.toThrow(/BLOCKED by T1/)
    expect(await h.call("agent_teams_task", { action: "complete", task_id: "T2" }, reviewer)).toMatchObject({ refused: expect.stringContaining("blocked by T1") })
    expect(readTeam(h.workspace, teamId)?.tasks[1]).toEqual({ ...team.tasks[1], kind: "review", blockedBy: ["T1"] })
    await h.call("agent_teams_task", { action: "claim", task_id: "T1" }, writer)
    expect(await h.call("agent_teams_task", { action: "complete", task_id: "T1" }, writer)).toMatchObject({ closedBy: "owner", status: "completed", attempt: 1 })
    expect(await h.call("agent_teams_task", { action: "complete", task_id: "T2" }, LEAD)).toMatchObject({ refused: expect.stringContaining("assigned independent reviewer") })
    // Explicit reassignment can change who holds a review row, but its writer still cannot return a successful verdict.
    await h.call("agent_teams_dispatch", { action: "run", reassign: [{ task_id: "T2", owner: "Senior Engineer" }] }, LEAD)
    expect(await h.call("agent_teams_task", { action: "complete", task_id: "T2" }, writer)).toMatchObject({ refused: expect.stringContaining("assigned independent reviewer") })
    await h.call("agent_teams_task", { action: "release", task_id: "T2" }, LEAD)
    await h.call("agent_teams_task", { action: "claim", task_id: "T2" }, reviewer)
    expect(await h.call("agent_teams_task", { action: "complete", task_id: "T2" }, reviewer)).toMatchObject({ closedBy: "owner", status: "completed", attempt: 2 })
  })
})

describe("AC-D5b — the team's LEAD closes any task of its own team", () => {
  test("the recorded lead closes a task it does not own with NO official membership at all", async () => {
    /** The harness this arm drives. */
    const h = harness()
    /** The approved team. */
    const teamId = await approveTeam(h)
    // THE MEASURED CONDITION: the official identity read is unavailable in this composition, which is
    // exactly why the closure gate has to read the RECORD's own `leadSessionId`.
    /** The closure's own answer. */
    const closed = await h.call("agent_teams_task", { action: "complete", task_id: "T2", note: "captain closed it" }, LEAD) as { status?: string; closedBy?: string; refused?: string }
    expect(closed.refused).toBeUndefined()
    expect(closed.status).toBe("completed")
    // SAID, not blurred: the outcome names the rule that allowed a stranger to close the row.
    expect(closed.closedBy).toBe("lead")
    expect(statusOnDisk(h.workspace, teamId, "T2")).toBe("completed")
    // The proof that the lead identity came from the RECORD: every membership read answered undefined.
    expect(h.membershipAnswers.length).toBeGreaterThan(0)
    expect(h.membershipAnswers.every((answer) => answer === undefined)).toBe(true)
  })

  test("casCloseTask: the record's leadSessionId is the authority, even with lead:false", () => {
    /** The sandbox this store arm works in. */
    const workspace = mkdtempSync(join(tmpdir(), "mpd-member-close-store-"))
    sandboxes.push(workspace)
    /** A record whose owner is a NAME and whose lead is a session id — the captain's own shape. */
    let record = createTeam(workspace, { name: "the wave", description: "one wave", leadSessionId: "sess-lead" }, NOW)
    record = addTeamMember(record, { name: "Plan Reviewer", description: "judges" }, NOW)
    record = addTeamTask(record, { subject: "the review", description: "judge it", kind: "review", owner: "Plan Reviewer" }, NOW)
    /** The decision: the lead session, with the official flag FALSE. */
    const outcome = casCloseTask(record, { taskId: "T1", status: "completed", caller: ["sess-lead"], lead: false, now: NOW })
    expect(outcome.applied).toBe(true)
    if (outcome.applied) expect(outcome.closedBy).toBe("lead")
  })

  test("casCloseTask: the lead comparison is nameMatches, so a spelling difference still resolves", () => {
    /** The sandbox this store arm works in. */
    const workspace = mkdtempSync(join(tmpdir(), "mpd-member-close-store-"))
    sandboxes.push(workspace)
    /** A record whose lead session is spelled in the record's own casing. */
    let record = createTeam(workspace, { name: "the wave", description: "one wave", leadSessionId: "SESS-Lead" }, NOW)
    record = addTeamMember(record, { name: "Plan Reviewer", description: "judges" }, NOW)
    record = addTeamTask(record, { subject: "the review", description: "judge it", kind: "review", owner: "Plan Reviewer" }, NOW)
    /** The decision: the SAME session, spelled as the caller's own identity resolver reports it. */
    const outcome = casCloseTask(record, { taskId: "T1", status: "completed", caller: ["sess-lead"], lead: false, now: NOW })
    expect(outcome.applied).toBe(true)
    if (outcome.applied) expect(outcome.closedBy).toBe("lead")
  })

  test("casCloseTask: a member that owns and leads neither is refused with the SAME sentence", () => {
    /** The sandbox this store arm works in. */
    const workspace = mkdtempSync(join(tmpdir(), "mpd-member-close-store-"))
    sandboxes.push(workspace)
    /** A record whose lead is somebody else entirely. */
    let record = createTeam(workspace, { name: "the wave", description: "one wave", leadSessionId: "sess-lead" }, NOW)
    record = addTeamMember(record, { name: "Plan Reviewer", description: "judges" }, NOW)
    record = addTeamTask(record, { subject: "the review", description: "judge it", kind: "review", owner: "Plan Reviewer" }, NOW)
    /** The decision: a member session that owns nothing here. */
    const refused = casCloseTask(record, { taskId: "T1", status: "completed", caller: ["child-Senior-Engineer"], lead: false, now: NOW })
    expect(refused.applied).toBe(false)
    if (!refused.applied) expect(refused.reason).toBe('task T1 is owned by "Plan Reviewer" and this caller is neither that owner nor this team\'s lead')
  })
})

// PR #60 REVIEW F1 (CWE-862) — a release frees TWO things, and NEITHER is a teammate's to take.
//
// THE MEASURED DEFECT: `releaseDispatchedTask` freed the ledger pairing and then reset the task row
// with NO caller authorization at all, while `resolveForWrite` resolves a team through the MEMBER arm.
// Any teammate could therefore reopen a row another member had claimed — the work silently unbooked
// and the pairing gone. The rule the captain set is the close gate's own: the LEAD, or the task's OWNER.
describe("PR #60 F1 — only the Lead or the task's own owner may release", () => {
  test("a member that owns NEITHER the task nor the lead role is refused, and NOTHING is unbooked", async () => {
    /** The harness under test. */
    const h = harness()
    /** The approved team, with BOTH tasks dispatched so the ledger really holds a pairing. */
    const teamId = await dispatchedBoth(h)
    /** The session id of the "Reviewer" member, which owns T2 and NOT T1. */
    const reviewer = handleOf(h.workspace, teamId, "Reviewer")
    // THE PRECONDITION: T1 is ANOTHER member's claimed row with a live pairing on the ledger.
    expect(statusOnDisk(h.workspace, teamId, "T1")).toBe("in_progress")
    expect(ledgerOnDisk(h.workspace)[ledgerKey(teamId, "T1")]).toBeDefined()
    /** The refusal, in the exact shape the task surface returns it. */
    const answer = await h.call("agent_teams_task", { action: "release", task_id: "T1" }, reviewer) as { released?: boolean; refused?: string; taskId?: string }
    // THE EXACT SENTENCE — the same rule and wording the close gate already used, never a bare refusal.
    expect(answer.refused).toBe('task T1 is owned by "Senior Engineer" and this caller is neither that owner nor this team\'s lead')
    expect(answer.released).toBe(false)
    expect(answer.taskId).toBe("T1")
    // NOTHING WAS UNBOOKED: the task row and the pairing are exactly as they were.
    expect(statusOnDisk(h.workspace, teamId, "T1")).toBe("in_progress")
    expect(readTeam(h.workspace, teamId)?.tasks.find((task) => task.id === "T1")?.owner).toBe("Senior Engineer")
    expect(ledgerOnDisk(h.workspace)[ledgerKey(teamId, "T1")]).toBeDefined()
    // THE SECOND SURFACE IS THE SAME RULE: `agent_teams_dispatch release` refuses the same caller, and
    // the pairing still survives it — the gap this fix closes exists on BOTH verbs.
    /** The refusal as the dispatch surface returns it. */
    const dispatchAnswer = await h.call("agent_teams_dispatch", { action: "release", task_id: "T1" }, reviewer) as { released?: boolean; refused?: string }
    expect(dispatchAnswer.refused).toBe('task T1 is owned by "Senior Engineer" and this caller is neither that owner nor this team\'s lead')
    expect(dispatchAnswer.released).toBe(false)
    expect(statusOnDisk(h.workspace, teamId, "T1")).toBe("in_progress")
    expect(ledgerOnDisk(h.workspace)[ledgerKey(teamId, "T1")]).toBeDefined()
  })

  test("the task's OWNER releases its own task, and the pairing really is freed", async () => {
    /** The harness under test. */
    const h = harness()
    /** The approved, fully dispatched team. */
    const teamId = await dispatchedBoth(h)
    /** The session id of the "Senior Engineer" member, which owns T1. */
    const member = handleOf(h.workspace, teamId, "Senior Engineer")
    /** The owner's own release. */
    const answer = await h.call("agent_teams_task", { action: "release", task_id: "T1" }, member) as { released?: boolean; refused?: string; status?: string }
    expect(answer.refused).toBeUndefined()
    expect(answer.released).toBe(true)
    expect(answer.status).toBe("pending")
    // BOTH HALVES LANDED: the row is pending with no owner, and the pairing is gone.
    expect(statusOnDisk(h.workspace, teamId, "T1")).toBe("pending")
    expect(readTeam(h.workspace, teamId)?.tasks.find((task) => task.id === "T1")?.owner).toBeUndefined()
    expect(ledgerOnDisk(h.workspace)[ledgerKey(teamId, "T1")]).toBeUndefined()
    // The OTHER task's pairing is untouched: a release frees ONE row.
    expect(ledgerOnDisk(h.workspace)[ledgerKey(teamId, "T2")]).toBeDefined()
    // THE OTHER OWNER SPELLING: a row this member claimed ITSELF is owned by its executorRef (its
    // session id), not by the roster name — the same member must still be allowed to release it.
    await h.call("agent_teams_task", { action: "claim", task_id: "T1" }, member)
    expect(readTeam(h.workspace, teamId)?.tasks.find((task) => task.id === "T1")?.owner).toBe(member)
    /** The second release, decided against a session-id owner and a ledger row that was never booked. */
    const claimOnly = await h.call("agent_teams_task", { action: "release", task_id: "T1" }, member) as { released?: boolean; refused?: string; status?: string }
    expect(claimOnly.refused).toBeUndefined()
    expect(claimOnly.status).toBe("pending")
    expect(statusOnDisk(h.workspace, teamId, "T1")).toBe("pending")
  })

  test("the Lead releases ANY task of its own team", async () => {
    /** The harness under test. */
    const h = harness()
    /** The approved, fully dispatched team. */
    const teamId = await dispatchedBoth(h)
    /** The Lead's release of a row another member owns. */
    const answer = await h.call("agent_teams_task", { action: "release", task_id: "T2" }, LEAD) as { released?: boolean; refused?: string; status?: string }
    expect(answer.refused).toBeUndefined()
    expect(answer.released).toBe(true)
    expect(answer.status).toBe("pending")
    expect(statusOnDisk(h.workspace, teamId, "T2")).toBe("pending")
    expect(ledgerOnDisk(h.workspace)[ledgerKey(teamId, "T2")]).toBeUndefined()
    // The member's own row is left for the member (or a later pass), not swept along by the override.
    expect(statusOnDisk(h.workspace, teamId, "T1")).toBe("in_progress")
    expect(ledgerOnDisk(h.workspace)[ledgerKey(teamId, "T1")]).toBeDefined()
  })
})

// PR #60 REVIEW F3 — a claim must leave the member RUNNING, not silently settled.
//
// THE MEASURED DEFECT: only the dispatch claim flipped a member to `running`. A settled member woken
// by a Lead message and claiming its OWN task through `agent_teams_task` stayed `inactive`, so the
// workmate in-use gate treated it as free, and `settleMember` only ever settles a `running` row — so
// nothing corrected the record afterwards.
describe("PR #60 F3 — a settled member that claims its own task is running again", () => {
  test("claim through agent_teams_task flips an `inactive` row back to `running`", async () => {
    /** The harness under test. */
    const h = harness()
    /** The approved team. */
    const teamId = await approveTeam(h)
    /** The session id of the "Senior Engineer" member. */
    const member = handleOf(h.workspace, teamId, "Senior Engineer")
    /** The record exactly as approval left it, so settlement is applied to real state. */
    const approved = readTeam(h.workspace, teamId)
    if (approved === undefined) throw new Error("the approval wrote no record to settle")
    // SETTLE the member by the store's own rule: it owns no OPEN task yet, so it is written `inactive`.
    writeTeam(h.workspace, settleMember(approved, member, NOW))
    expect(readTeam(h.workspace, teamId)?.members.find((candidate) => candidate.name === "Senior Engineer")?.status).toBe("inactive")
    /** The claim's own answer. */
    const claimed = await h.call("agent_teams_task", { action: "claim", task_id: "T1" }, member) as { contract?: { claimedBy?: string }; task?: { owner?: string; status?: string } }
    expect(claimed.contract?.claimedBy).toBe(member)
    expect(claimed.task?.owner).toBe(member)
    expect(claimed.task?.status).toBe("in_progress")
    // THE FIX: the row the claim resurrected is `running` again, so the in-use gate sees it busy.
    expect(readTeam(h.workspace, teamId)?.members.find((candidate) => candidate.name === "Senior Engineer")?.status).toBe("running")
    // ONLY the claimant's row moved: the untouched member is where approval left it.
    expect(readTeam(h.workspace, teamId)?.members.find((candidate) => candidate.name === "Reviewer")?.status).toBe("running")
  })
})

describe("AC-D5 — the bounds this fix must NOT widen", () => {
  test("a session on NO roster keeps the honest refusal it got before", async () => {
    /** The harness this arm drives. */
    const h = harness()
    // A team EXISTS in this workspace, so the refusal is about the CALLER and not about an empty one.
    await approveTeam(h)
    /** The thrown refusal, captured so the arm can quote the sentence. */
    const failure = await h.call("agent_teams_task", { action: "complete", task_id: "T1" }, "sess-that-joined-no-team").then(() => undefined, (error: unknown) => error)
    expect(failure).toBeInstanceOf(Error)
    expect(String((failure as Error).message)).toBe("no team record in this workspace — approve a plan first")
  })

  test("a session on the roster of TWO teams resolves NEITHER, and the refusal names them", async () => {
    /** The harness this arm drives. */
    const h = harness()
    /** The approved team. */
    const teamId = await approveTeam(h)
    /** The member session whose handle this arm duplicates onto a second team. */
    const member = handleOf(h.workspace, teamId, "Senior Engineer")
    // A SECOND team in the SAME workspace naming the SAME handle. The instant differs by a minute
    // because a team id is derived from the creation instant (`team-` + YYYYMMDDHHMMSS).
    let second = createTeam(h.workspace, { name: "another wave", description: "a second board", leadSessionId: "sess-other-lead" }, new Date(NOW.getTime() + 60_000))
    second = addTeamMember(second, { name: "Senior Engineer", description: "implements" }, NOW)
    second = updateTeamMember(second, "M1", { executorRef: member })
    writeTeam(h.workspace, second)
    /** The thrown refusal, captured so the arm can quote the sentence. */
    const failure = await h.call("agent_teams_task", { action: "complete", task_id: "T1" }, member).then(() => undefined, (error: unknown) => error)
    expect(failure).toBeInstanceOf(Error)
    /** The sentence itself. */
    const sentence = String((failure as Error).message)
    expect(sentence).toContain("on the roster of 2 teams")
    expect(sentence).toContain(teamId)
    expect(sentence).toContain(second.teamId)
    // NEVER A GUESS: nothing was written, so the row is still open on the FIRST team's board.
    expect(statusOnDisk(h.workspace, teamId, "T1")).toBe("pending")
  })
})
