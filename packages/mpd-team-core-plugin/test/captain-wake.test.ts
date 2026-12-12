import { expect, test } from "bun:test"
import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, join } from "node:path"
import { apply } from "../src/index"
import { addTeamMember, addTeamTask, bindActiveTeam, createTeam, endTeamRecord, readTeam, updateTeamMember, updateTeamTask, writeTeam, teamRecordPath, type TaskStatus } from "../src/team-store"
import { readMailbox, send } from "../src/mailbox-store"
import { decideWake, readWakeDecision, readWakeHistory, readWakeMatch } from "../src/captain-wake-store"

/** The tool executor as registered by the production row. */
interface Tool {
  /** Adapter-facing tool name. */
  readonly name: string
  /** Public argument path, with the fixture agent wired into the call context. */
  readonly execute: (args: unknown, exec: unknown) => Promise<unknown>
}

/** An explicit state from the public result, without casting away the receipt boundary. */
function registration(value: unknown): { readonly id: string; readonly state: string } {
  if (typeof value !== "object" || value === null || !("registration" in value)) throw new Error("missing registration")
  /** The action's structured result. */
  const row = value.registration
  if (typeof row !== "object" || row === null || !("id" in row) || !("state" in row) || typeof row.id !== "string" || typeof row.state !== "string") throw new Error("invalid registration")
  return { id: row.id, state: row.state }
}

/** Let the one coalesced feed window and scheduled callback run without model polling. */
async function settle(): Promise<void> {
  await Bun.sleep(60)
}

/** Mount a real Team row on an isolated durable board with a controlled host turn seam. */
function fixture(eventless: boolean = false): {
  workspace: string
  captain: { id: string; status: string; session: { id: string; header: { cwd: string } } }
  submitted: unknown[]
  tool: (wake: unknown, signal?: AbortSignal) => Promise<unknown>
  call: (name: string, args: unknown, member?: boolean, signal?: AbortSignal) => Promise<unknown>
  steer: (kind: string, options?: { target?: "step" | "turn"; other?: boolean; senderSessionId?: string; form?: string }) => void
  concluded: () => number
  listeners: () => number
  closeTask: (id: string, status: TaskStatus, at?: Date) => void
  silentClose: () => () => void
  closeTeam: (at: Date, reason: string) => void
  injectMail: (at: Date, otherTeam?: boolean) => void
  idle: () => void
  present: (present: boolean) => void
  scans: () => number
  detach: () => void
  mount: () => void
  configure: (state: { accepted?: boolean; supported?: boolean; captainSupported?: boolean }) => void
  cleanup: () => void
} {
  /** Everything the case writes is isolated from the checkout. */
  const workspace = mkdtempSync(join(tmpdir(), "mpd-captain-wake-"))
  /** Switch global and exact next-turn support independently. */
  const host = { accepted: true, supported: true, captainSupported: true }
  /** Host hook presence is the adapter's exact-agent capability predicate. */
  const followup = (): void => {}
  /** The two pending host inbox destinations, exposed without consuming entries. */
  const inbox: { nextStep: unknown[]; nextTurn: unknown[] } = { nextStep: [], nextTurn: [] }
  /** The original captain and one addressable team member live in the same workspace. */
  const captain = { id: "captain", status: "running", inbox, session: { id: "captain", header: { cwd: workspace } },
    /** Existence of the captain's native submission hook can differ from another agent's. */
    get followup(): (() => void) | undefined { return host.supported && host.captainSupported ? followup : undefined } }
  /** The member's supported next-turn seam must never be mistaken for the captain's. */
  const member = { id: "member", status: "idle", followup, session: { id: "member", header: { cwd: workspace, origin: "subagent" } } }
  /** The production row supplies the tools and event listeners to this fixture. */
  const tools = new Map<string, Tool>()
  /** Host events and teardown follow the installed listeners. */
  const listeners = new Map<string, Set<(payload: unknown) => unknown>>()
  /** The host counts a conclusion requested on a queued next-turn follow-up. */
  let concluded = 0
  /** Emit one scoped event using the registry's original host agent object. */
  const emit = (event: string, payload: unknown): void => { for (const listener of listeners.get(event) ?? []) listener(payload) }
  /** Accepted attempts observed at the host boundary. */
  const submitted: unknown[] = []
  /** Whether the original captain is resident in the host registry. */
  let captainPresent = true
  /** Count registry scans so absence and cleanup probes can observe the controller. */
  let scans = 0
  /** The current row's disposer. */
  let dispose = (): void => {}
  /** The real row exercises only these adapter members in the wake case. */
  const dsh = {
    registerTool: (tool: Tool): (() => void) => { tools.set(tool.name, tool); return () => {} },
    registerCommand: (): (() => void) => () => {},
    workspaceRoot: (): string => workspace,
    workspaceRootsAll: (): string[] => [workspace],
    liveAgents: (): unknown[] => { scans += 1; return captainPresent ? [captain, member] : [] },
    liveAgentExact: (id: string): unknown => captainPresent ? id === captain.id ? captain : id === member.id ? member : undefined : undefined,
    capabilities: (): { turnSubmit: boolean } => ({ turnSubmit: host.supported }),
    onEvent: (event: string, handler: (payload: unknown) => unknown): (() => void) | undefined => {
      if (eventless) return undefined
      /** A single event can have multiple independent consumers. */
      const eventListeners = listeners.get(event) ?? new Set<(payload: unknown) => unknown>()
      eventListeners.add(handler)
      listeners.set(event, eventListeners)
      return () => { eventListeners.delete(handler) }
    },
    submitUserTurn: (target: unknown, message: unknown): boolean => {
      if (target !== captain) throw new Error("wrong agent")
      if (host.accepted) submitted.push(message)
      return host.accepted
    },
    teamMembership: (): undefined => undefined,
  }
  /** Mount this fixture without clearing its original session or durable state. */
  const mount = (): void => {
    apply({ get: (name: string): unknown => name === "mpdDsh" ? dsh : undefined, on: (name: string, fn: () => void): void => { if (name === "dispose") dispose = fn } })
  }
  mount()
  /** Three pending tasks and an addressable member on one Team record. */
  let team = createTeam(workspace, { name: "Wake", description: "Fixture", leadSessionId: captain.id }, new Date())
  for (const subject of ["One", "Two", "Unrelated"]) team = addTeamTask(team, { subject, description: "d" }, new Date())
  team = addTeamMember(team, { name: "Reader", description: "fixture" }, new Date())
  team = updateTeamMember(team, "M1", { executorRef: member.id })
  writeTeam(workspace, team)
  bindActiveTeam(workspace, captain.id, team.teamId)
  /** Call a tool through its actual team row registration. */
  const call = async (name: string, args: unknown, asMember: boolean = false, signal?: AbortSignal): Promise<unknown> => {
    /** Its registration is required for the case, even on a row reload. */
    const tool = tools.get(name)
    if (tool === undefined) throw new Error(`missing tool ${name}`)
    return tool.execute(args, { agent: asMember ? member : captain, signal, concludeTurn: () => { concluded += 1 } })
  }
  return {
    workspace, captain, submitted, mount, call,
    tool: (wake: unknown, signal?: AbortSignal): Promise<unknown> => call("agent_teams_control", { action: "wake", wake }, false, signal),
    steer: (kind, options): void => {
      /** Only an event for the exact captain comes with a pending input on this inbox. */
      const message = { role: "user", source: { kind, senderSessionId: options?.senderSessionId, form: options?.form } }
      if (options?.other !== true) (options?.target === "turn" ? inbox.nextTurn : inbox.nextStep).push(message)
      emit("agent/inbox/inserted", { agent: options?.other === true ? member : captain, message })
    },
    concluded: (): number => concluded,
    listeners: (): number => [...listeners.values()].reduce((total, set) => total + set.size, 0),
    closeTask: (id: string, status: TaskStatus, at: Date = new Date()): void => {
      /** Re-read the board so consecutive commits do not overwrite one another. */
      const fresh = readTeam(workspace, team.teamId)
      if (fresh === undefined) throw new Error("missing team")
      writeTeam(workspace, updateTeamTask(fresh, id, { status }, at))
    },
    silentClose: (): (() => void) => {
      /** Put the record bytes outside both watched directories without changing their authoritative read path. */
      const path = teamRecordPath(workspace, team.teamId)
      /** Only this filename receives the simulated external commit. */
      const target = join(workspace, "external-board.json")
      writeFileSync(target, readFileSync(path))
      unlinkSync(path)
      symlinkSync(target, path)
      /** Return a writer that bypasses both the module hook and directory watches. */
      return () => {
        /** The test writes the latest board without using the in-process write hook. */
        const fresh = readTeam(workspace, team.teamId)
        if (fresh === undefined) throw new Error("missing team")
        writeFileSync(target, JSON.stringify(updateTeamTask(fresh, "T1", { status: "completed" }, new Date())))
      }
    },
    closeTeam: (at, reason): void => { endTeamRecord(workspace, team.teamId, reason, at) },
    injectMail: (at, otherTeam = false): void => {
      /** A direct store producer writes only canonical fixture mail, outside the Team tool hook. */
      const result = send(workspace, { teamId: otherTeam ? "foreign-team" : team.teamId,
        fromId: member.id, fromMemberId: "M1", fromName: "Reader", toId: captain.id, toName: "captain",
        memberIds: ["M1"], leadIds: [captain.id], subject: "Fixture", body: "Fixture" }, at)
      if (!result.ok) throw new Error(result.detail)
    },
    idle: (): void => {
      captain.status = "idle"
      for (const _event of [1, 2]) emit("agent/status", { agent: captain })
    },
    present: (present): void => { captainPresent = present },
    scans: (): number => scans,
    configure: (state): void => { Object.assign(host, state) },
    detach: (): void => { dispose() },
    cleanup: (): void => { dispose(); rmSync(workspace, { recursive: true, force: true }) },
  }
}

/** A grouped join wakes only after the exact targets settle and the captain yields. */
test("terminal group coalesces busy and duplicate events into one accepted follow-up", async () => {
  /** The registered Team tool and the host boundary it drives. */
  const f = fixture()
  try {
    /** The ID returned before any terminal work. */
    const armed = registration(await f.tool({ action: "arm", task_ids: ["T1", "T2"] }))
    expect(armed.state).toBe("waiting")
    expect(registration(await f.tool({ action: "arm", task_ids: ["T2", "T1", "T1"] })).id).toBe(armed.id)
    f.closeTask("T3", "completed")
    f.closeTask("T1", "failed")
    await settle()
    expect(registration(await f.tool({ action: "status", id: armed.id })).state).toBe("waiting")
    expect(f.submitted).toEqual([])
    f.closeTask("T2", "cancelled")
    await settle()
    expect(await f.tool({ action: "status", id: armed.id })).toMatchObject({ registration: { state: "ready", match: { tasks: { T1: "failed", T2: "cancelled" } } } })
    expect(f.submitted).toEqual([])
    f.idle()
    await settle()
    expect(f.submitted).toHaveLength(1)
    expect(f.submitted[0]).toMatchObject({ source: { kind: "mpd-team-wake", wakeId: armed.id } })
    expect(registration(await f.tool({ action: "status", id: armed.id })).state).toBe("submitted")
  } finally { f.cleanup() }
})

/** Cancellation wins before reservation; already-true conditions need no second turn. */
test("cancelled and already-satisfied registrations never submit", async () => {
  /** A normal active Team stands behind every call. */
  const f = fixture()
  try {
    /** An arm which would have matched any selected terminal task. */
    const armed = registration(await f.tool({ action: "arm", mode: "any", task_ids: ["T1", "T2"] }))
    await expect(f.call("agent_teams_control", { action: "wake", wake: { action: "cancel", id: armed.id } }, true)).rejects.toThrow("captain")
    expect(registration(await f.tool({ action: "cancel", id: armed.id })).state).toBe("cancelled")
    f.closeTask("T1", "failed")
    expect(registration(await f.tool({ action: "arm", mode: "any", task_ids: ["T1", "T2"] })).state).toBe("satisfied")
    f.idle()
    await settle()
    expect(f.submitted).toEqual([])
  } finally { f.cleanup() }
})

/** Reopen reconciles on-disk terminal data without needing the missed filesystem event. */
test("restart resumes an open wait and never retries an ambiguous submission", async () => {
  /** The same captain session is reopened across independent row mounts. */
  const f = fixture()
  try {
    /** The durable arm that survives row disposal. */
    const armed = registration(await f.tool({ action: "arm", task_ids: ["T1"] }))
    f.detach()
    f.closeTask("T1", "completed")
    f.idle()
    f.mount()
    await settle()
    expect(registration(await f.tool({ action: "status", id: armed.id })).state).toBe("submitted")
    /** Simulate interruption after the exclusive reservation and before the host receipt. */
    const second = registration(await f.tool({ action: "arm", task_ids: ["T2"] }))
    /** Persist only the reservation, in the same files the controller checks on reopen. */
    const scope = { workspace: f.workspace, sessionId: f.captain.session.id }
    /** The exact newly written wait. */
    const [record] = readWakeHistory(scope, 1)
    expect(decideWake(scope, record, { kind: "submit", match: { tasks: { T2: "completed" } } })).toBe(true)
    f.detach()
    f.mount()
    f.closeTask("T2", "completed")
    await settle()
    expect(registration(await f.tool({ action: "status", id: second.id })).state).toBe("delivery-unknown")
    expect(f.submitted).toHaveLength(1)
  } finally { f.cleanup() }
})

/** The host's lack of submission capability and an actual refused follow-up are distinct. */
test("reports unsupported arm and refused delivery without counting acceptance", async () => {
  /** A host can decline delivery after successfully admitting the wait. */
  const f = fixture()
  try {
    f.configure({ supported: false })
    await expect(f.tool({ action: "arm", task_ids: ["T1"] })).rejects.toThrow("unsupported")
    expect(await f.tool({ action: "status" })).toEqual({ registrations: [] })
    f.configure({ supported: true, accepted: false })
    /** The registered wake races no other waiter. */
    const armed = registration(await f.tool({ action: "arm", task_ids: ["T1"] }))
    f.idle()
    f.closeTask("T1", "completed")
    await settle()
    expect(await f.tool({ action: "status", id: armed.id })).toMatchObject({ registration: { state: "failed", reason: "the host refused the captain follow-up" } })
    expect(f.submitted).toEqual([])
  } finally { f.cleanup() }
})

/** A Team mail send is committed before it wakes a captain; text stays in the inbox. */
test("mail wake filters by sender and delivers a neutral notice", async () => {
  /** The canonical captain mailbox and member sender on the same Team. */
  const f = fixture()
  try {
    /** The wait selects the first mail from roster member M1. */
    const armed = registration(await f.tool({ action: "arm", event: "mail", from_member: "M1" }))
    f.idle()
    /** A self-addressed message cannot satisfy the requested sender. */
    await f.call("agent_teams_mail", { action: "send", to: "captain", subject: "self", body: "irrelevant" })
    await settle()
    expect(f.submitted).toEqual([])
    await f.call("agent_teams_mail", { action: "send", to: "captain", subject: "UNTRUSTED_SUBJECT", body: "UNTRUSTED_BODY" }, true)
    await settle()
    expect(f.submitted).toHaveLength(1)
    expect(JSON.stringify(f.submitted[0])).not.toContain("UNTRUSTED_")
    expect(await f.tool({ action: "status", id: armed.id })).toMatchObject({ registration: { state: "submitted", match: { messageId: expect.any(String) } } })
  } finally { f.cleanup() }
})

/** Committed task outcomes survive close, and events committed later cannot satisfy the wait. */
test.each(["all", "any"] as const)("wake close boundary preserves a pre-close %s task match", async (mode) => {
  /** The target returns even if the auto-end has already committed before the next feed batch. */
  const f = fixture()
  try {
    /** A pending terminal join observes only its chosen tasks. */
    const armed = registration(await f.tool({ action: "arm", mode, task_ids: ["T1", "T2"] }))
    /** Use distinct persisted timestamps, without depending on millisecond timer ordering. */
    const end = Date.now()
    f.closeTask("T1", "failed", new Date(end - 1))
    f.closeTask("T2", "cancelled", new Date(mode === "all" ? end : end + 1))
    f.closeTeam(new Date(end), "clean-terminal auto-end")
    f.idle()
    await settle()
    expect(f.submitted).toHaveLength(1)
    expect(await f.tool({ action: "status", id: armed.id })).toMatchObject({ registration: {
      state: "submitted", match: { tasks: mode === "all" ? { T1: "failed", T2: "cancelled" } : { T1: "failed" } },
    } })
  } finally { f.cleanup() }
})

/** Closing the team before the predicate holds must keep later work and mail from waking it. */
test.each(["tasks", "mail"] as const)("wake close boundary excludes post-close %s", async (event) => {
  /** Writes bypass the public live-team checks, as a cross-process producer could. */
  const f = fixture()
  try {
    /** The registered condition has seen nothing before close. */
    const armed = registration(await f.tool({ action: "arm", ...(event === "tasks" ? { task_ids: ["T1"] } : { event }) }))
    /** The foreign and late records share the same captain address but cannot satisfy the wait. */
    const end = Date.now()
    f.injectMail(new Date(end - 1), true)
    f.closeTeam(new Date(end), "explicit close before matching")
    if (event === "tasks") f.closeTask("T1", "completed", new Date(end + 1))
    else f.injectMail(new Date(end + 1))
    f.idle()
    await settle()
    expect(f.submitted).toEqual([])
    expect(await f.tool({ action: "status", id: armed.id })).toMatchObject({ registration: { state: "failed", reason: expect.stringContaining("ended before") } })
  } finally { f.cleanup() }
})

/** A different live agent advertising follow-up cannot stand in for the captain. */
test("wake arm requires exact captain follow-up and a known status", async () => {
  /** The global flag stays true because the other live agent can receive next-turn work. */
  const f = fixture()
  try {
    f.configure({ captainSupported: false })
    await expect(f.tool({ action: "arm", task_ids: ["T1"] })).rejects.toThrow("unsupported")
    f.configure({ captainSupported: true })
    f.captain.status = "unknown"
    await expect(f.tool({ action: "arm", task_ids: ["T1"] })).rejects.toThrow("unsupported")
    expect(await f.tool({ action: "status" })).toEqual({ registrations: [] })
  } finally { f.cleanup() }
})

/** A same-named independent clone cannot inspect or receive a wake for the original project. */
test("captain wake stays with the original project across a foreign checkout", async () => {
  /** Use the registered Team surface and original board, with an independent clone for the refusal. */
  const f = fixture()
  /** Keep the clone outside the original Git repository and give it the same basename. */
  const separate = mkdtempSync(join(tmpdir(), "mpd-captain-wake-clone-"))
  try {
    execFileSync("git", ["init", "--quiet", f.workspace])
    execFileSync("git", ["-c", "user.name=Wake QA", "-c", "user.email=wake@example.invalid", "commit", "--quiet", "--allow-empty", "-m", "Fixture"], { cwd: f.workspace })
    /** Even identical content and the same directory name keep distinct project authority. */
    const clone = join(separate, basename(f.workspace))
    execFileSync("git", ["clone", "--quiet", "--no-hardlinks", f.workspace, clone])
    /** Correlation ID that a caller in the other project must not be allowed to inspect. */
    const armed = registration(await f.tool({ action: "arm", task_ids: ["T1"] }))
    await expect(f.call("agent_teams_control", { action: "wake", wake: { action: "arm", task_ids: ["T1"] } }, true)).rejects.toThrow("captain's own team and session")
    f.captain.session.header.cwd = clone
    await expect(f.tool({ action: "status", id: armed.id })).rejects.toThrow("wake id was not found")
    await expect(f.tool({ action: "arm", task_ids: ["T1"] })).rejects.toThrow("requires your active team")
    f.closeTask("T1", "completed")
    f.idle()
    await settle()
    expect(f.submitted).toHaveLength(0)
    f.captain.session.header.cwd = f.workspace
    f.idle()
    await settle()
    expect(f.submitted).toHaveLength(1)
    expect(registration(await f.tool({ action: "status", id: armed.id })).state).toBe("submitted")
  } finally {
    f.cleanup()
    rmSync(separate, { recursive: true, force: true })
  }
})

/** A ready fact observed on the open team survives reload and a tied close timestamp. */
test("an already-recorded mail match survives close and restart", async () => {
  /** The matching mail is committed through the ordinary Team tool. */
  const f = fixture()
  try {
    /** The captain remains busy while the matching mail arrives. */
    const armed = registration(await f.tool({ action: "arm", event: "mail" }))
    await f.call("agent_teams_mail", { action: "send", to: "captain", subject: "sent", body: "matched" }, true)
    await settle()
    /** The original scope and persisted registration prove readiness without a submission. */
    const scope = { workspace: f.workspace, sessionId: f.captain.session.id }
    /** A close written in the same millisecond should still honor this observed fact. */
    const [record] = readWakeHistory(scope, 1)
    /** The mail receipt's persisted creation time and identity. */
    const [message] = readMailbox(f.workspace).messages
    if (message === undefined) throw new Error("expected Team mail")
    expect(readWakeMatch(scope, record)).toEqual({ messageId: message.id })
    expect(f.submitted).toEqual([])
    f.closeTeam(new Date(message.sentAt), "closed after the match was recorded")
    f.detach()
    f.idle()
    f.mount()
    await settle()
    expect(f.submitted).toHaveLength(1)
    expect(await f.tool({ action: "status", id: armed.id })).toMatchObject({ registration: { state: "submitted", match: { messageId: message.id } } })
  } finally { f.cleanup() }
})

/** An in-flight wait reads a committed predicate once, without injecting another turn. */
test("in-turn wait ignores unrelated Team and inbox events and resolves once on the join", async () => {
  /** The fixture drives the real registered tool and the original captain's host state. */
  const f = fixture()
  try {
    /** An abandoned promise is always released by fixture disposal. */
    const caller = new AbortController()
    /** Keep rejection observable during the deliberately quiet window. */
    let value: unknown
    /** Observe the original tool result without a second prompt. */
    const waiting = f.tool({ action: "wait", task_ids: ["T1", "T2"] }, caller.signal)
      .then((answer) => { value = answer }, (error: unknown) => { value = error })
    f.closeTask("T3", "completed")
    f.closeTask("T1", "failed")
    f.steer("goal", { target: "turn" })
    f.steer("user", { other: true })
    await settle()
    expect(value).toBeUndefined()
    expect(f.submitted).toEqual([])
    f.closeTask("T2", "cancelled")
    await waiting
    expect(value).toMatchObject({ wait: { state: "matched", match: { tasks: { T1: "failed", T2: "cancelled" } } } })
    expect(await f.tool({ action: "status" })).toEqual({ registrations: [] })
    expect(f.submitted).toEqual([])
  } finally { f.cleanup() }
})

/** A write unseen by the change feed must still release the original parked tool. */
test("in-turn wait recovers a committed task match without a file change event", async () => {
  /** The parked tool and the external board writer share only the persisted bytes. */
  const f = fixture()
  try {
    /** Redirect before the tool installs its directory watch. */
    const close = f.silentClose()
    /** Bound the regression on the old build without completing the condition through another event. */
    const waiting = f.tool({ action: "wait", task_ids: ["T1"] }, AbortSignal.timeout(1800))
    await settle()
    close()
    expect(await waiting).toMatchObject({ wait: { state: "matched", match: { tasks: { T1: "completed" } } } })
    expect(f.submitted).toEqual([])
  } finally { f.cleanup() }
})

/** A recorded match must survive a missed idle notification at the turn boundary. */
test("ready captain wake follows the live idle state without a status event", async () => {
  /** The original captain starts busy and the match is recorded first. */
  const f = fixture()
  try {
    /** Keep the receipt scoped to this specific arm. */
    const armed = registration(await f.tool({ action: "arm", task_ids: ["T1"] }))
    f.closeTask("T1", "completed")
    await settle()
    expect(registration(await f.tool({ action: "status", id: armed.id })).state).toBe("ready")
    expect(f.submitted).toEqual([])
    f.captain.status = "idle"
    await Bun.sleep(1400)
    expect(f.submitted).toHaveLength(1)
    expect(registration(await f.tool({ action: "status", id: armed.id })).state).toBe("submitted")
  } finally { f.cleanup() }
})

/** Wait for a registry observation or durable delivery without stimulating the controller. */
async function observeUntil(observed: () => boolean, description: string): Promise<void> {
  /** Monotonic deadline covering the one-second backstop. */
  const deadline = performance.now() + 1_800
  while (!observed()) {
    if (performance.now() >= deadline) throw new Error(`Timed out waiting for ${description}`)
    await Bun.sleep(10)
  }
}

/** No event announces the captain's disappearance, durable match or eventual reopen. */
test.each(["before match", "after match", "restart before reopen"] as const)("eventless captain wake survives disappearance %s", async (scenario) => {
  /** A host with durable state and no event subscriptions. */
  const f = fixture(true)
  try {
    /** The immutable workspace and session that own the arm. */
    const scope = { workspace: f.workspace, sessionId: f.captain.session.id }
    /** A writer outside both watched directories. */
    const close = f.silentClose()
    /** Retain the ID for the final receipt or explicit cancellation. */
    const armed = registration(await f.tool({ action: "arm", task_ids: ["T1"] }))
    /** Read the durable arm without triggering reconciliation. */
    const [record] = readWakeHistory(scope, 1)
    if (record === undefined) throw new Error("expected a durable registration")
    if (scenario === "after match") {
      close()
      await observeUntil(() => readWakeMatch(scope, record) !== undefined, "the persisted match while the captain is busy")
    }
    /** Require a scan beyond the observations already made. */
    const scanned = f.scans()
    f.present(false)
    if (scenario === "restart before reopen") { f.detach(); f.mount() }
    await observeUntil(() => f.scans() > scanned, "a registry scan without the captain")
    if (scenario !== "after match") close()
    expect(f.submitted).toEqual([])
    // A live agent with the same handle and a different session cannot receive the wake.
    f.captain.session.id = "other-session"
    f.captain.status = "idle"
    f.present(true)
    /** Ensure that the foreign session was actually visible. */
    const impostorScanned = f.scans()
    await observeUntil(() => f.scans() > impostorScanned, "an eventless rescan after the wrong session appears")
    expect(f.submitted).toEqual([])
    f.captain.session.id = scope.sessionId
    await observeUntil(() => f.submitted.length > 0, "one wake for the reopened original session")
    expect(await f.tool({ action: "status", id: armed.id })).toMatchObject({ registration: { state: "submitted", match: { tasks: { T1: "completed" } } } })
    await settle()
    /** A settled arm must schedule no further registry scans. */
    const submittedScan = f.scans()
    await Bun.sleep(1_100)
    expect(f.submitted).toHaveLength(1)
    expect(f.scans()).toBe(submittedScan)
  } finally { f.cleanup() }
}, 8_000)

/** Cancel and unload both remove the missed-event scan even after a durable match. */
test.each(["cancel", "dispose", "unmet team closed"] as const)("eventless wake stops observation after %s", async (scenario) => {
  /** A host with durable state and no event subscriptions. */
  const f = fixture(true)
  try {
    /** Retain the ID for the final receipt or explicit cancellation. */
    const armed = registration(await f.tool({ action: "arm", task_ids: ["T1"] }))
    /** Require a scan beyond the observations already made. */
    const scanned = f.scans()
    await observeUntil(() => f.scans() > scanned, "observation of the pending registration")
    if (scenario === "cancel") await f.tool({ action: "cancel", id: armed.id })
    else if (scenario === "dispose") f.detach()
    else {
      /** The immutable workspace and session that own the arm. */
      const scope = { workspace: f.workspace, sessionId: f.captain.session.id }
      /** Read the durable arm without triggering reconciliation. */
      const [record] = readWakeHistory(scope, 1)
      if (record === undefined) throw new Error("expected a durable registration")
      f.present(false)
      f.closeTeam(new Date(), "closed with an unmet condition")
      await observeUntil(() => typeof readWakeDecision(scope, record) === "object", "the durable failure decision with the captain absent")
      f.present(true)
      expect(registration(await f.tool({ action: "status", id: armed.id })).state).toBe("failed")
    }
    await settle()
    /** Check for another scan after a full backstop interval. */
    const stopped = f.scans()
    await Bun.sleep(1_100)
    expect(f.scans()).toBe(stopped)
    expect(f.submitted).toEqual([])
  } finally { f.cleanup() }
})

/** Next-step steering and next-turn human follow-ups both open the parked tool. */
test.each(["step", "turn"] as const)("in-turn wait releases for exact human input queued for the next %s", async (target) => {
  /** A running captain has a valid host inbox and an abortable tool call. */
  const f = fixture()
  try {
    /** Keep the host events available until the wait is established. */
    const caller = new AbortController()
    /** The number of listeners the permanent Team row installed. */
    const count = f.listeners()
    /** Hold the return of this exact tool, not a future registration. */
    const waiting = f.tool({ action: "wait", task_ids: ["T1"] }, caller.signal)
    f.steer("user", { target })
    expect(await waiting).toMatchObject({ wait: { state: "steered" } })
    expect(f.concluded()).toBe(target === "turn" ? 1 : 0)
    expect(f.listeners()).toBe(count)
    expect(f.submitted).toEqual([])
  } finally { f.cleanup() }
})

/** Only attributed input on the original inbox may release an unfiltered in-turn mail wait. */
test("unfiltered mail wait releases once on an authorized native relay", async () => {
  /** Keep the same row, live recipient and durable member handle for all probes. */
  const f = fixture()
  try {
    /** Cleanup must restore the permanent row's listener count. */
    const count = f.listeners()
    /** Observe native mail without permitting the tool to hang this test on regression. */
    const waiting = f.tool({ action: "wait", event: "mail" }, AbortSignal.timeout(1_800))
    f.closeTask("T1", "completed")
    f.steer("agent-message", { senderSessionId: "foreign", form: "relay" })
    f.steer("agent-message", { senderSessionId: "member", form: "notice" })
    f.steer("agent-message", { senderSessionId: "member", form: "relay", other: true })
    await settle()
    expect(f.listeners()).toBeGreaterThan(count)
    f.steer("agent-message", { senderSessionId: "member", form: "relay" })
    f.steer("agent-message", { senderSessionId: "member", form: "relay" })
    expect(await waiting).toMatchObject({ wait: { state: "native-input", reason: expect.stringContaining("agent-message") } })
    expect(f.listeners()).toBe(count)
    expect(f.concluded()).toBe(0)
    expect(f.submitted).toEqual([])
    expect(readMailbox(f.workspace).messages).toEqual([])
  } finally { f.cleanup() }
})

/** A queued settlement crosses only the host's normal next-turn boundary. */
test("queued native settlement leaves filtered waits on durable mail", async () => {
  /** This fixture exposes a next-turn inbox but does not claim messages automatically. */
  const f = fixture()
  try {
    f.steer("subagent-settled", { senderSessionId: "member", form: "notice", target: "turn" })
    /** There is no durable match for the filtered wait yet. */
    const filtered = f.tool({ action: "wait", event: "mail", from_member: "M1" }, AbortSignal.timeout(1_800))
    f.injectMail(new Date())
    expect(await filtered).toMatchObject({ wait: { state: "matched", match: { messageId: expect.any(String) } } })
    /** The unread durable row still wins over a pending native notice. */
    expect(await f.tool({ action: "wait", event: "mail" }, AbortSignal.timeout(1_800))).toMatchObject({ wait: { state: "matched" } })
    expect(f.concluded()).toBe(0)
  } finally { f.cleanup() }

  /** A fresh board has only the queued native notice and no durable rows. */
  const queued = fixture()
  try {
    queued.steer("subagent-settled", { senderSessionId: "member", form: "notice", target: "turn" })
    expect(await queued.tool({ action: "wait", event: "mail" }, AbortSignal.timeout(1_800)))
      .toMatchObject({ wait: { state: "native-input", reason: expect.stringContaining("subagent-settled") } })
    expect(queued.concluded()).toBe(1)
    expect(queued.submitted).toEqual([])
  } finally { queued.cleanup() }
})

/** Abort, plugin disposal and unsupported synchronous calls are observable boundaries. */
test("in-turn wait has clean abort, disposal and unsupported results", async () => {
  /** This fixture counts live host event listeners to catch failed setup leaks. */
  const f = fixture()
  try {
    /** The ordinary row's listeners are the baseline before any wait. */
    const before = f.listeners()
    expect(await f.tool({ action: "wait", task_ids: ["T1"] })).toMatchObject({ wait: { state: "unsupported" } })
    /** Use one signal per tool call. */
    const first = new AbortController()
    await expect(f.tool({ action: "wait", task_ids: ["nowhere"] }, first.signal)).rejects.toThrow("task_ids")
    expect(f.listeners()).toBe(before)
    /** A second wait is rejected without disturbing the first call's listeners. */
    const waiting = f.tool({ action: "wait", task_ids: ["T1"] }, first.signal)
    await expect(f.tool({ action: "wait", task_ids: ["T2"] }, first.signal)).rejects.toThrow("pending in-turn")
    await expect(f.tool({ action: "arm", task_ids: ["T2"] })).rejects.toThrow("pending in-turn")
    first.abort()
    expect(await waiting).toMatchObject({ wait: { state: "cancelled" } })
    expect(f.listeners()).toBe(before)
    /** A fresh wait should settle immediately when its row is unloaded. */
    const second = new AbortController()
    /** The reply resolves through the same tool call during plugin unload. */
    const closing = f.tool({ action: "wait", task_ids: ["T1"] }, second.signal)
    f.detach()
    expect(await closing).toMatchObject({ wait: { state: "disposed" } })
    expect(f.listeners()).toBe(0)
  } finally { f.cleanup() }
})

/** An arm must be cancelled before the captain opts into an in-turn wait. */
test("in-turn wait refuses pending arm and immediately matches a settled task", async () => {
  /** Both wait styles bind the same original captain. */
  const f = fixture()
  try {
    /** The already registered durable watch must not post a duplicate turn. */
    const armed = registration(await f.tool({ action: "arm", task_ids: ["T1"] }))
    /** Normal host execution proves that a tool call may wait. */
    const caller = new AbortController()
    await expect(f.tool({ action: "wait", task_ids: ["T1"] }, caller.signal)).rejects.toThrow(armed.id)
    await f.tool({ action: "cancel", id: armed.id })
    f.closeTask("T1", "completed")
    expect(await f.tool({ action: "wait", task_ids: ["T1"] }, caller.signal)).toMatchObject({ wait: { state: "matched" } })
    expect(f.submitted).toEqual([])
  } finally { f.cleanup() }
})
