import { afterEach, expect, test } from "bun:test"
import { execFileSync, spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { resolveConfig } from "../../mpd-worktree-plugin/src/config.ts"
import { createDshAdapter } from "../../mpd-dsh-adapter-plugin/src/index.ts"
import { runGit, type GitResult } from "../../mpd-worktree-plugin/src/git.ts"
import { stageRetirement, type RetirementGit } from "../../mpd-worktree-plugin/src/retirement-stage.ts"
import { adoptWorktree, createWorktree, createWorktreeService, type MemberRef } from "../../mpd-worktree-plugin/src/ops.ts"
import { readIndex, writeIndex } from "../../mpd-worktree-plugin/src/store.ts"
import { endTeam, runDispatch, type TeamActionDeps } from "../src/team-actions.ts"
import { addTeamMember, addTeamTask, createTeam, endTeamRecord, readTeam, updateTeamMember, updateTeamTask, writeTeam } from "../src/team-store.ts"
import { reconcileTeamWorktrees, type WorktreeResident } from "../src/worktree-retirement.ts"

/** The only directories the tests may remove. */
const fixtures: string[] = []
afterEach(() => { for (const fixture of fixtures.splice(0)) rmSync(fixture, { recursive: true, force: true }) })

/** Run Git in an isolated fixture and surface errors to the assertion. */
function git(workspace: string, ...args: string[]): string {
  return execFileSync("git", ["-C", workspace, ...args], { encoding: "utf8" }).trim()
}

/** Create a Git fixture with an ignored MPD tree and enough history to verify branch survival. */
function workspaceFixture(): string {
  /** Each arm gets a distinct physical checkout. */
  const workspace = mkdtempSync(join(tmpdir(), "mpd-retirement-"))
  fixtures.push(workspace)
  git(workspace, "init", "-q", "-b", "main")
  git(workspace, "config", "user.name", "Retirement Test")
  git(workspace, "config", "user.email", "retirement@example.invalid")
  writeFileSync(join(workspace, ".gitignore"), ".mpd/\n.codegraph/\n*.log\n")
  writeFileSync(join(workspace, "tracked.txt"), "initial\n")
  git(workspace, "add", ".")
  git(workspace, "commit", "-qm", "fixture")
  return workspace
}

/** A stable archive instant for fixtures and the repeat-end assertion. */
const NOW = new Date("2026-11-30T02:00:00.000Z")

/** A real service instance with the registry and lifecycle dependencies a test provides. */
function fixtureRuntime(workspace: string, residents: () => readonly WorktreeResident[] | undefined = () => [{ id: "lead", cwd: workspace }], cold: () => boolean = () => true): {
  worktrees: ReturnType<typeof createWorktreeService>; deps: TeamActionDeps; logs: string[]
} {
  /** Capture retirement notices without writing or touching a host's logs. */
  const logs: string[] = []
  /** A fresh instance simulates restarting MPD over the same index. */
  const worktrees = createWorktreeService({ rootOf: () => workspace, config: resolveConfig({}), log: (line) => logs.push(line) })
  /** The shared team action owns the real store and calls the real worktree service. */
  const deps: TeamActionDeps = {
    now: () => NOW,
    executor: () => { throw new Error("no fixture executor") },
    bundleApprovalEffects: async () => {},
    deriveParentTeam: () => undefined,
    resolveTeam: () => ({}),
    readWatchdogHold: () => ({ state: "free" }),
    service: (id) => id === "mpdWorktree" ? worktrees : undefined,
    worktreeResidents: () => residents(),
    holdColdWorktreeSession: async () => cold() ? async () => {} : undefined,
    log: (line) => logs.push(line),
    beginDispatch: () => () => {},
    assertPlanGraph: () => {},
    assertScopesOrdered: () => {},
  }
  return { worktrees, deps, logs }
}

/** Persist a version-1 board seat and create its corresponding indexed worktree. */
function fixtureTeam(workspace: string, worktrees: ReturnType<typeof createWorktreeService>, name: string): { ref: MemberRef; path: string; branch: string } {
  /** Keep separate boards so each can independently be live or archived. */
  const reserved = addTeamMember(createTeam(workspace, { name, description: "fixture", leadSessionId: "lead" }, NOW), { name: "Writer", description: "fixture" }, NOW)
  writeTeam(workspace, updateTeamMember(reserved, "Writer", { status: "inactive", executorRef: `writer-${reserved.teamId}` }))
  /** The worktree is associated with the stored member's exact identity. */
  const ref = { teamId: reserved.teamId, member: "Writer" }
  /** Run real Git worktree allocation through the member service. */
  const tree = worktrees.createForMember(undefined, ref)
  if (tree === undefined) throw new Error("fixture worktree did not create")
  return { ref, ...tree }
}

test("ending a team retires its clean checkout while keeping the branch tip", async () => {
  /** All state and Git mutations stay in a newly initialized fixture. */
  const workspace = workspaceFixture()
  /** The same worktree service that the bundled row publishes. */
  const { worktrees, deps, logs } = fixtureRuntime(workspace)
  /** The checkout actually issued to the ephemeral member. */
  const tree = fixtureTeam(workspace, worktrees, "wave")
  /** Capture the exact Git ref before retirement. */
  const tip = git(workspace, "rev-parse", "refs/heads/" + tree.branch)
  /** Run the shared action that serves explicit and automatic ending. */
  const caller = { workspace, sessionId: "lead", lineage: [] }
  /** The first termination persists the archive and removes the checkout. */
  const result = await endTeam(deps, caller, { teamId: tree.ref.teamId, reason: "finished" })
  expect(result).toMatchObject({ ok: true, changed: true })
  expect(readTeam(workspace, tree.ref.teamId)?.phase).toBe("ended")
  expect(existsSync(tree.path)).toBe(false)
  expect(git(workspace, "worktree", "list", "--porcelain")).not.toContain(tree.path)
  expect(git(workspace, "rev-parse", "refs/heads/" + tree.branch)).toBe(tip)
  await expect(endTeam(deps, caller, { teamId: tree.ref.teamId, reason: "repeated" })).resolves.toMatchObject({ ok: true, changed: false, reason: "finished" })
  expect(logs).toHaveLength(1)
})

/** Build the same completion metadata and graph tables observed from a real CodeGraph 1.5.0 index. */
function writeCodeGraphCache(path: string): void {
  /** The test database has the measured producer names and completion rows. */
  const db = new DatabaseSync(path)
  try {
    db.exec(`CREATE TABLE schema_versions (version INTEGER PRIMARY KEY);
      CREATE TABLE files (path TEXT PRIMARY KEY);
      CREATE TABLE nodes (id TEXT PRIMARY KEY);
      CREATE TABLE edges (id INTEGER PRIMARY KEY);
      CREATE TABLE unresolved_refs (id INTEGER PRIMARY KEY);
      CREATE TABLE project_metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL);
      INSERT INTO project_metadata VALUES ('index_state', 'complete', 0), ('indexed_with_version', '1.5.0', 0), ('indexed_with_extraction_version', '24', 0);`)
  } finally {
    db.close()
  }
}

/** Keep only the fields written by the pre-retirement version-1 allocator. */
function makeLegacyIndex(file: string): void {
  /** The original index has authentic timestamps from the running allocator. */
  const original = readIndex(file)
  for (const row of original.worktrees) delete row.allocation
  writeFileSync(file, JSON.stringify(original))
}

/** The byte-exact ignore marker shipped by the measured CodeGraph producer. */
const CACHE_IGNORE = "# CodeGraph data files — local to each machine, not for committing.\n# Ignore everything in .codegraph/ except this file itself, so transient\n# files (the database, daemon.pid, sockets, logs) never show up in git.\n*\n!.gitignore\n"

test("retains unmarked legacy registrations until explicit adoption and reconciles an already absent unregistered seat", async () => {
  /** Neither this fixture nor its Git common directory belongs to the actual project. */
  const workspace = workspaceFixture()
  /** Use the original service writer to model a populated pre-upgrade index. */
  const { worktrees } = fixtureRuntime(workspace)
  /** The CodeGraph directory uses the producer's database and cooldown names. */
  const cached = fixtureTeam(workspace, worktrees, "cached")
  mkdirSync(join(cached.path, ".codegraph"))
  writeCodeGraphCache(join(cached.path, ".codegraph", "codegraph.db"))
  writeFileSync(join(cached.path, ".codegraph", ".gitignore"), CACHE_IGNORE)
  writeFileSync(join(cached.path, ".codegraph", "init.cooldown"), "1796004000000")
  /** One checkout disappeared before Git unregistered it. */
  const missing = fixtureTeam(workspace, worktrees, "missing")
  rmSync(missing.path, { recursive: true })
  /** One interrupted retirement removed its Git registration before writing the index. */
  const unregistered = fixtureTeam(workspace, worktrees, "unregistered")
  git(workspace, "worktree", "remove", unregistered.path)
  /** An unrelated missing Git registration must survive the targeted repair. */
  const unrelated = join(workspace, "unrelated")
  git(workspace, "worktree", "add", "-qb", "unrelated", unrelated)
  rmSync(unrelated, { recursive: true })
  for (const tree of [cached, missing, unregistered]) endTeamRecord(workspace, tree.ref.teamId, "legacy archive", NOW)
  /** Simulate a pre-marker index on disk, including the unregistered seat. */
  const index = join(workspace, ".mpd", "worktrees", "index.json")
  makeLegacyIndex(index)
  /** The second service instance has no remembered worktree leases. */
  const restarted = fixtureRuntime(workspace)
  /** Trigger the ordinary path, including historical candidates. */
  const caller = { workspace, sessionId: "lead", lineage: [] }
  await reconcileTeamWorktrees(restarted.deps, caller)
  expect(existsSync(join(cached.path, ".codegraph", "codegraph.db"))).toBe(true)
  expect(readIndex(index).worktrees.map((row) => row.status)).toEqual(["active", "active", "removed"])
  /** Retention protects both a surviving checkout and a stale Git registration with no checkout. */
  const before = git(workspace, "worktree", "list", "--porcelain")
  expect(before).toContain(cached.path)
  expect(before).toContain(missing.path)
  expect(before).not.toContain(unregistered.path)
  expect(before).toContain(unrelated)
  expect(adoptWorktree({ root: workspace, config: resolveConfig({}), log: () => {} }, {
    key: `${cached.ref.teamId}/${cached.ref.member}`, path: cached.path, branch: cached.branch,
  })).toMatchObject({ adopted: true })
  expect(existsSync(cached.path)).toBe(true)
  await reconcileTeamWorktrees(restarted.deps, caller, undefined, undefined, false)
  /** Read registrations and refs directly from Git, independently of the index. */
  const registered = git(workspace, "worktree", "list", "--porcelain")
  expect(registered).toContain(unrelated)
  expect(registered).toContain(missing.path)
  expect(registered).not.toContain(cached.path)
  for (const tree of [cached, missing, unregistered]) {
    expect(existsSync(tree.path)).toBe(false)
    expect(git(workspace, "rev-parse", "refs/heads/" + tree.branch)).toBe(git(workspace, "rev-parse", "HEAD"))
  }
  expect(readIndex(index).worktrees.map((row) => row.status)).toEqual(["removed", "active", "removed"])
})

test("retains a manual allocation for a clean, cold seat on the same ended board as an automatically retired seat", async () => {
  /** Both allocations use the same disposable repository and captain. */
  const workspace = workspaceFixture()
  /** The default fixture proves both children cold and grants the required lease. */
  const { worktrees, deps } = fixtureRuntime(workspace)
  /** A positive control on the same board proves the retirement pass ran. */
  const automatic = fixtureTeam(workspace, worktrees, "paired ownership controls")
  /** The persisted board provides real seat identity for both allocation paths. */
  const board = readTeam(workspace, automatic.ref.teamId)
  if (board === undefined) throw new Error("fixture has no board")
  /** The manual checkout's team labels name a real seat. */
  const member = "Manual Writer"
  /** With an inactive handle and no work, the seat otherwise qualifies for retirement. */
  const seat = addTeamMember(board, { name: member, description: "fixture" }, NOW)
  writeTeam(workspace, updateTeamMember(seat, member, { status: "inactive", executorRef: "cold-manual" }))
  /** Allocate through the real manual create API, passing both ownership labels. */
  const manual = createWorktree({ root: workspace, config: resolveConfig({}), log: () => {} }, {
    teamId: board.teamId, member, name: "manual",
  })
  /** Capture the persisted row too, so a silent tombstone or retention error fails. */
  const index = join(workspace, ".mpd", "worktrees", "index.json")
  /** Use the actual team/member key, which alone does not make the allocation automatic. */
  const key = `${board.teamId}/${member}`
  /** Keep the full original manual index entry for byte-value comparison. */
  const before = readIndex(index).worktrees.find((row) => row.key === key)
  expect(before).toMatchObject({ status: "active", teamId: board.teamId, member, path: manual.path })
  expect(git(manual.path, "status", "--porcelain=v1", "--ignored")).toBe("")
  /** The branch is already merged and must still point at this commit after end. */
  const tip = git(workspace, "rev-parse", `refs/heads/${manual.branch}`)
  expect(tip).toBe(git(workspace, "rev-parse", "HEAD"))
  /** A manual allocation must stay outside the candidate scan, before later Git guards run. */
  const leased: string[] = []
  deps.holdColdWorktreeSession = async (id) => {
    leased.push(id)
    return async () => {}
  }
  expect(await endTeam(deps, { workspace, sessionId: "lead", lineage: [] }, { teamId: board.teamId })).toMatchObject({ ok: true, changed: true })
  expect(leased).toEqual([`writer-${automatic.ref.teamId}`])
  expect(existsSync(automatic.path)).toBe(false)
  expect(existsSync(manual.path)).toBe(true)
  expect(git(workspace, "worktree", "list", "--porcelain")).toContain(`worktree ${manual.path}\n`)
  expect(git(workspace, "rev-parse", `refs/heads/${manual.branch}`)).toBe(tip)
  expect(readIndex(index).worktrees.find((row) => row.key === key)).toEqual(before)
})

test.each(["pending", "claimed", "in_progress"] as const)("a %s board task assigned by a normalized owner name keeps the checkout and its activation", async (status) => {
  /** The same Git fixture runs independently for every unfinished status. */
  const workspace = workspaceFixture()
  /** A cold checkout would be eligible without the nonterminal assignment. */
  const { worktrees, deps, logs } = fixtureRuntime(workspace)
  /** Allocate through the automatic member service so the checkout would otherwise retire. */
  const tree = fixtureTeam(workspace, worktrees, "normalized owner")
  /** Read the exact archived seat identities the comparator sees. */
  const board = readTeam(workspace, tree.ref.teamId)
  if (board === undefined) throw new Error("fixture has no board")
  /** Preserve a stored spelling that is equivalent under the board comparator. */
  const withTask = addTeamTask(board, { subject: "assigned work", description: "fixture", owner: " WRITER " }, NOW)
  writeTeam(workspace, updateTeamTask(withTask, "T1", { status }, NOW))
  /** Count release attempts independently of the final checkout state. */
  let releases = 0
  deps.executor = () => ({
    kind: "native", reason: "fixture", providers: () => [],
    spawn: async () => { throw new Error("no fixture spawn") }, send: async () => {}, interrupt: async () => {},
    membership: () => undefined, members: () => [], releaseWorktreeActivation: async () => { releases += 1 },
  })
  /** Explicit end carries a live caller so it can request activation release. */
  const caller = { workspace, sessionId: "lead", lineage: [], agent: {} }
  expect(await endTeam(deps, caller, { teamId: tree.ref.teamId })).toMatchObject({ ok: true, changed: true })
  expect(existsSync(tree.path)).toBe(true)
  expect(releases).toBe(0)
  expect(logs[0]).toContain("member ownership or completion is unconfirmed")
})

test.each([
  ["seat ID", "M1", "M1", undefined, "cold-alice", true],
  ["normalized display name", "M1", " m1 ", undefined, "cold-alice", true],
  ["durable project ID", "legacy-writer", "legacy-writer", "legacy-writer", "cold-alice", true],
  ["executor handle", "Legacy Writer", "Legacy Writer", undefined, "legacy-writer", true],
  ["distinct owners", "Writer", "Writer", undefined, "cold-alice", false],
] as const)("ending a team preserves plausible pending owners: %s", async (_kind, owner, displayName, projectMemberId, aliceHandle, keepAlice) => {
  /** Real Git can retire any of the three clean, merged member checkouts. */
  const workspace = workspaceFixture()
  /** Use the actual checkout service with a synthetic native runtime. */
  const { worktrees, deps } = fixtureRuntime(workspace)
  /** A fresh board gives each member a deterministic internal ID. */
  const team = createTeam(workspace, { name: "retirement owners", description: "fixture", leadSessionId: "lead" }, NOW)
  /** Alice supplies a possible alias collision, and Bob is unrelated in every arm. */
  const roster = addTeamMember(addTeamMember(addTeamMember(team, {
    name: "Alice", description: "fixture", ...(projectMemberId === undefined ? {} : { projectMemberId }),
  }, NOW), { name: displayName, description: "fixture" }, NOW), { name: "Bob", description: "fixture" }, NOW)
  expect(roster.members.map(({ id, name }) => [id, name])).toEqual([["M1", "Alice"], ["M2", displayName.trim()], ["M3", "Bob"]])
  /** Update by unambiguous keys to give the three seats separate native leases. */
  const alice = updateTeamMember(roster, "Alice", { status: "inactive", executorRef: aliceHandle })
  /** Dispatch by display name should select this second seat. */
  const writer = updateTeamMember(alice, "M2", { status: "inactive", executorRef: "cold-writer" })
  /** Bob's cold handle makes him eligible for retirement. */
  const idle = updateTeamMember(writer, "Bob", { status: "inactive", executorRef: "cold-bob" })
  /** The only unfinished work still carries its declared owner spelling. */
  const board = addTeamTask(idle, { subject: "assigned work", description: "fixture", owner }, NOW)
  writeTeam(workspace, board)
  /** Keep paths in roster order to check each checkout after end. */
  const trees = roster.members.map(({ name }) => {
    /** Allocate as a team member so the service can consider it for retirement. */
    const tree = worktrees.createForMember(undefined, { teamId: board.teamId, member: name })
    if (tree === undefined) throw new Error(`fixture worktree did not create for ${name}`)
    expect(existsSync(tree.path)).toBe(true)
    return tree.path
  })
  /** Record exact activation release requests before the service checks Git eligibility. */
  const released: string[] = []
  deps.executor = () => ({
    kind: "native", reason: "fixture", providers: () => [],
    spawn: async () => { throw new Error("no fixture spawn") }, send: async () => {}, interrupt: async () => {},
    membership: () => undefined, members: () => [],
    releaseWorktreeActivation: async (_teamId, memberId) => { released.push(memberId) },
  })
  deps.resolveTeam = () => ({ record: readTeam(workspace, board.teamId) })
  /** A live Lead can preview the pending dispatch and request team end. */
  const caller = { workspace, sessionId: "lead", lineage: [], agent: {} }
  expect(await runDispatch(deps, caller, { dryRun: true })).toMatchObject({ ok: true, pairs: [{ taskId: "T1", memberId: "cold-writer" }] })
  expect(readTeam(workspace, board.teamId)?.tasks[0]).toMatchObject({ owner, status: "pending" })
  expect(await endTeam(deps, caller, { teamId: board.teamId })).toMatchObject({ ok: true, changed: true })
  expect({ released, checkoutsPresent: trees.map((path) => existsSync(path)) }).toEqual({
    released: keepAlice ? ["M3"] : ["M1", "M3"],
    checkoutsPresent: [keepAlice, true, false],
  })
})

test("retains dirty, ignored, untracked, unknown cache, unmerged, changed, locked and live checkouts", async () => {
  /** All cases share a disposable repository; each MPD seat still owns a distinct checkout. */
  const workspace = workspaceFixture()
  /** Select a real Git operation or on-disk change for each negative control. */
  const cases: Array<{ name: string; change: (path: string) => void }> = [
    { name: "modified", change: (path) => { writeFileSync(join(path, "tracked.txt"), "edited\n") } },
    { name: "staged", change: (path) => { writeFileSync(join(path, "tracked.txt"), "staged\n"); git(path, "add", "tracked.txt") } },
    { name: "ignored", change: (path) => { writeFileSync(join(path, "user.log"), "user log") } },
    { name: "untracked", change: (path) => { writeFileSync(join(path, "untracked.txt"), "user input") } },
    { name: "unknown-cache", change: (path) => { mkdirSync(join(path, ".codegraph")); writeCodeGraphCache(join(path, ".codegraph", "codegraph.db")); writeFileSync(join(path, ".codegraph", "keep.txt"), "user input") } },
    { name: "same-cache-name", change: (path) => { mkdirSync(join(path, ".codegraph")); writeFileSync(join(path, ".codegraph", "codegraph.db"), "user bytes") } },
    { name: "unrelated-sqlite", change: (path) => {
      mkdirSync(join(path, ".codegraph"))
      /** The extension and SQLite signature are the same, but this database belongs to the user. */
      const userDb = new DatabaseSync(join(path, ".codegraph", "codegraph.db"))
      userDb.exec("CREATE TABLE notes (value TEXT); INSERT INTO notes VALUES ('keep')")
      userDb.close()
    } },
    { name: "unmerged", change: (path) => { git(path, "commit", "--allow-empty", "-qm", "unmerged") } },
    { name: "changed-branch", change: (path) => { git(path, "switch", "-qc", "changed") } },
    { name: "locked", change: (path) => { git(workspace, "worktree", "lock", path) } },
  ]
  /** Prepare the historical rows before the first reconciliation. */
  const { worktrees } = fixtureRuntime(workspace)
  /** Compare the retained ignored user file before and after retries. */
  const trees = cases.map(({ name, change }) => {
    /** The exact indexed checkout this control changes. */
    const tree = fixtureTeam(workspace, worktrees, name)
    change(tree.path)
    endTeamRecord(workspace, tree.ref.teamId, "legacy archive", NOW)
    return { name, ...tree }
  })
  /** An active board remains active even when its Git directory is clean. */
  const active = fixtureTeam(workspace, worktrees, "live board")
  /** Create enough rows to cross the fixed historical batch limit. */
  const later = fixtureTeam(workspace, worktrees, "later clean")
  endTeamRecord(workspace, later.ref.teamId, "legacy archive", NOW)
  /** The real reconciliation can rotate to a later window even across service restarts. */
  const caller = { workspace, sessionId: "lead", lineage: [] }
  for (let pass = 0; pass < 3; pass += 1) await reconcileTeamWorktrees(fixtureRuntime(workspace).deps, caller)
  for (const tree of [...trees, active]) expect(existsSync(tree.path)).toBe(true)
  expect(existsSync(later.path)).toBe(false)
  /** Restore the modified track in the disposable checkout only. */
  const modified = trees.find((tree) => tree.name === "modified")
  if (modified === undefined) throw new Error("missing modified fixture")
  git(modified.path, "restore", "tracked.txt")
  /** The following ordinary pass retries the former refusal without a new command. */
  for (let pass = 0; pass < 2; pass += 1) await reconcileTeamWorktrees(fixtureRuntime(workspace).deps, caller)
  expect(existsSync(modified.path)).toBe(false)
  /** Unknown data still blocks removal of otherwise disposable cache contents. */
  const unknown = trees.find((tree) => tree.name === "unknown-cache")
  if (unknown === undefined) throw new Error("missing unknown-cache fixture")
  expect(existsSync(join(unknown.path, ".codegraph", "codegraph.db"))).toBe(true)
  /** A cache basename alone must never prove ownership. */
  const sameName = trees.find((tree) => tree.name === "same-cache-name")
  if (sameName === undefined) throw new Error("missing same-name fixture")
  expect(readFileSync(join(sameName.path, ".codegraph", "codegraph.db"), "utf8")).toBe("user bytes")
  expect(readFileSync(join(unknown.path, ".codegraph", "keep.txt"), "utf8")).toBe("user input")
  /** A valid user-owned SQLite database with the same basename also survives. */
  const unrelated = trees.find((tree) => tree.name === "unrelated-sqlite")
  if (unrelated === undefined) throw new Error("missing SQLite fixture")
  /** Query the user's original database after a complete reconciliation cycle. */
  const db = new DatabaseSync(join(unrelated.path, ".codegraph", "codegraph.db"), { readOnly: true })
  try { expect(db.prepare("SELECT value FROM notes").get()?.value).toBe("keep") } finally { db.close() }
})

test("defers live or unproven checkouts until a later registry proves them idle", async () => {
  /** A surviving effective cwd may belong to a reseeded handle absent from the archive. */
  const workspace = workspaceFixture()
  /** Fixtures expose the old registry and later the new one without mutating the board. */
  const { worktrees } = fixtureRuntime(workspace)
  /** This cache contains a normal producer entry and a lock that must survive a retry. */
  const tree = fixtureTeam(workspace, worktrees, "reseed")
  mkdirSync(join(tree.path, ".codegraph", "init.lock"), { recursive: true })
  writeCodeGraphCache(join(tree.path, ".codegraph", "codegraph.db"))
  /** The stable caller identity is the ordinary top-level seat. */
  const caller = { workspace, sessionId: "lead", lineage: [] }
  /** Neither a live reseed nor an absent registry can license removal. */
  const live = fixtureRuntime(workspace, () => [{ id: "new-handle", cwd: tree.path }])
  await endTeam(live.deps, caller, { teamId: tree.ref.teamId })
  expect(live.logs[0]).toContain("a live agent still holds the checkout")
  /** A degraded host answering no registry leaves the board end successful. */
  const degraded = fixtureRuntime(workspace, () => undefined)
  await reconcileTeamWorktrees(degraded.deps, caller)
  expect(degraded.logs[0]).toContain("registry is unavailable")
  /** An available registry still leaves the producer lock in place. */
  const locked = fixtureRuntime(workspace)
  await reconcileTeamWorktrees(locked.deps, caller)
  expect(locked.logs[0]).toContain("producer lock")
  expect(existsSync(join(tree.path, ".codegraph", "codegraph.db"))).toBe(true)
  /** Simulate producer completion only inside the temporary fixture. */
  rmSync(join(tree.path, ".codegraph", "init.lock"), { recursive: true })
  await reconcileTeamWorktrees(fixtureRuntime(workspace).deps, caller)
  expect(existsSync(tree.path)).toBe(false)
})

test("a throwing second registry read releases the exact child lease and permits a safe retry", async () => {
  /** No persistent host state participates in the injected registry failure. */
  const workspace = workspaceFixture()
  /** The first read succeeds, and the second throws while the lease is held. */
  let reads = 0
  /** After the injected failure, both reads must succeed on retry. */
  let checkRegistry = false
  /** Use actual retirement and temporary Git around the failing registry seam. */
  const { worktrees, deps } = fixtureRuntime(workspace, () => {
    reads += 1
    if (!checkRegistry && reads === 2) throw new Error("registry temporarily unavailable")
    return [{ id: "lead", cwd: workspace }]
  })
  /** Only the exact child handle from this archived seat should be leased. */
  const tree = fixtureTeam(workspace, worktrees, "transient registry")
  /** The worktree's stored handle, distinct from the caller's. */
  const childId = `writer-${tree.ref.teamId}`
  /** Model another opener being blocked until each exact lease closes. */
  const held = new Set<string>()
  /** Capture releases independently of whether retry succeeds. */
  const closed: string[] = []
  deps.holdColdWorktreeSession = async (id) => {
    if (held.has(id)) return undefined
    held.add(id)
    return async () => {
      held.delete(id)
      closed.push(id)
    }
  }
  /** Use the same end target and caller for the failing attempt and its retry. */
  const caller = { workspace, sessionId: "lead", lineage: [] }
  expect(await endTeam(deps, caller, { teamId: tree.ref.teamId })).toMatchObject({ ok: true, changed: true })
  expect(reads).toBe(2)
  expect(existsSync(tree.path)).toBe(true)
  expect(closed).toEqual([childId])
  expect(held.size).toBe(0)
  checkRegistry = true
  expect(await endTeam(deps, caller, { teamId: tree.ref.teamId })).toMatchObject({ ok: true, changed: false })
  expect(existsSync(tree.path)).toBe(false)
  expect(closed).toEqual([childId, childId])
  expect(held.size).toBe(0)
})

test("a second host retaining the durable child lease blocks a cold-looking observer", async () => {
  /** Both contexts see the identical persistent board and Git directories. */
  const workspace = workspaceFixture()
  /** Source worktree registry and a separate restart-style observer. */
  const { worktrees } = fixtureRuntime(workspace)
  /** This child is absent from the observer's process-local registry. */
  const tree = fixtureTeam(workspace, worktrees, "lease-owner")
  endTeamRecord(workspace, tree.ref.teamId, "legacy archive", NOW)
  /** Emulate the pinned backend's exact stat/header/ownership contract across adapter instances. */
  const lease = new Set<string>()
  /** The persisted child being used by the first host. */
  const childId = `writer-${tree.ref.teamId}`
  /** Hash-independent counters prove the cleanup only tries current stored children. */
  let opens = 0
  /** Shared write-open and finally-close mirror the host persistence plane. */
  const storage = {
    stat: async (id: string): Promise<unknown> => id === childId ? { header: { id }, formatStatus: "current", location: { kind: "jsonl" } } : undefined,
    open: async (id: string, access: string): Promise<unknown> => {
      opens += 1
      if (lease.has(id)) throw new Error("SessionAlreadyOwnedError")
      lease.add(id)
      return { id, header: { id }, access, close: async (): Promise<void> => { lease.delete(id) } }
    },
  }
  /** Each DSH adapter has a separate local registry and shares only durable storage. */
  const first = createDshAdapter({ get: (id: string) => id === "sessionPersistence" ? storage : undefined })
  /** The second adapter still has to acquire the first one's durable lease. */
  const second = createDshAdapter({ get: (id: string) => id === "sessionPersistence" ? storage : undefined })
  /** Opening an unknown child never requests write ownership. */
  expect(await second.holdColdTeamSession?.("missing")).toBeUndefined()
  expect(opens).toBe(0)
  /** Start with a write owner on the first host. */
  const release = await first.holdColdTeamSession?.(childId)
  if (release === undefined) throw new Error("fixture owns no lease")
  /** The second host sees its own lead, and no child in its local registry. */
  const observer = fixtureRuntime(workspace)
  observer.deps.holdColdWorktreeSession = second.holdColdTeamSession
  /** Explicitly bypass the passive cadence to simulate a later ordinary pass. */
  const caller = { workspace, sessionId: "lead", lineage: [] }
  try {
    await reconcileTeamWorktrees(observer.deps, caller)
    expect(observer.logs[0]).toContain("session write ownership is held")
    expect(existsSync(tree.path)).toBe(true)
  } finally { await release() }
  await reconcileTeamWorktrees(observer.deps, caller, undefined, undefined, false)
  expect(existsSync(tree.path)).toBe(false)
  expect(lease.size).toBe(0)
})

test.each(["reservation", "cache", "move", "marker", "changed-head"])("restart recovers a process killed during %s", async (point) => {
  /** Each killed process works in a disposable repository with a real linked checkout. */
  const workspace = workspaceFixture()
  /** Archive the actual allocated row so both processes use the normal ownership gate. */
  const { worktrees } = fixtureRuntime(workspace)
  /** Keep a valid DB and a producer cooldown file to exercise partial cache cleanup. */
  const tree = fixtureTeam(workspace, worktrees, `interrupted-${point}`)
  mkdirSync(join(tree.path, ".codegraph"))
  writeCodeGraphCache(join(tree.path, ".codegraph", "codegraph.db"))
  writeFileSync(join(tree.path, ".codegraph", "init.cooldown"), "1796004000000")
  endTeamRecord(workspace, tree.ref.teamId, "interrupted fixture", NOW)
  /** Patch Node's filesystem exports before loading source, then SIGKILL after the chosen syscall. */
  const worker = spawnSync("node", ["--input-type=module", "-e", `
    import fs from 'node:fs';
    import { syncBuiltinESMExports } from 'node:module';
    import { join } from 'node:path';
    const [point, workspace, path, source] = process.argv.slice(1);
    const stop = () => process.kill(process.pid, 'SIGKILL');
    const mkdir = fs.mkdirSync;
    fs.mkdirSync = (p, ...args) => {
      const result = mkdir(p, ...args);
      if (point === 'reservation' && String(p).includes('/.mpd-retire-')) stop();
      return result;
    };
    const unlink = fs.unlinkSync;
    fs.unlinkSync = (p, ...args) => {
      const result = unlink(p, ...args);
      if (point === 'cache' && String(p).endsWith('/.codegraph/init.cooldown')) stop();
      if ((point === 'marker' || point === 'changed-head') && String(p).endsWith('/checkout/.git')) stop();
      return result;
    };
    syncBuiltinESMExports();
    const { stageRetirement } = await import(source + 'retirement-stage.ts');
    const { runGit } = await import(source + 'git.ts');
    const { readIndex, withLock, writeIndex } = await import(source + 'store.ts');
    const file = join(workspace, '.mpd', 'worktrees', 'index.json');
    const run = (cwd, args, index, input) => {
      if (point === 'move' && args[0] === 'worktree' && args[1] === 'move') {
        fs.renameSync(args[3], args[4]);
        stop();
      }
      return runGit(cwd, args, 5000, { ...process.env, ...(index ? { GIT_INDEX_FILE: index } : {}) }, undefined, input);
    };
    withLock(file, () => {
      const data = readIndex(file);
      const entry = data.worktrees[0];
      const admin = run(path, ['rev-parse', '--absolute-git-dir']).stdout.trimEnd();
      stageRetirement(run, entry, admin, () => writeIndex(file, data));
    }, true);
  `, point, workspace, tree.path, new URL("../../mpd-worktree-plugin/src/", import.meta.url).href], { encoding: "utf8" })
  expect(worker.signal ?? worker.stderr).toBe("SIGKILL")
  /** Between processes, a human can change the saved Git HEAD without touching the tracked index. */
  const file = join(workspace, ".mpd", "worktrees", "index.json")
  if (point === "changed-head") {
    /** The exact staged admin is recorded before the original .git file disappears. */
    const admin = readIndex(file).worktrees[0]?.retiringGitDir
    if (admin === undefined) throw new Error("fixture retirement journal disappeared")
    git(workspace, "branch", "retained-branch")
    git(workspace, "--git-dir", admin, "symbolic-ref", "HEAD", "refs/heads/retained-branch")
  }
  await reconcileTeamWorktrees(fixtureRuntime(workspace).deps, { workspace, sessionId: "lead", lineage: [] })
  if (point === "changed-head") {
    expect(readIndex(file).worktrees[0]?.status).toBe("active")
    expect(git(tree.path, "branch", "--show-current")).toBe("retained-branch")
    expect(readFileSync(join(tree.path, "tracked.txt"), "utf8")).toBe("initial\n")
    return
  }
  expect(readIndex(file).worktrees[0]?.status).toBe("removed")
  expect(existsSync(tree.path)).toBe(false)
  expect(git(workspace, "worktree", "list", "--porcelain")).not.toContain(tree.path)
  expect(git(workspace, "rev-parse", "refs/heads/" + tree.branch)).toBe(git(workspace, "rev-parse", "HEAD"))
})

test.each(["version-1", "marked"])("a %s row cannot authorize a manually recreated checkout on the same path and branch", async (format) => {
  /** Capture the actual pre-upgrade allocation, then replace its Git admin at the exact same name. */
  const workspace = workspaceFixture()
  /** The member's original branch survives Git's worktree removal. */
  const { worktrees } = fixtureRuntime(workspace)
  /** Both the public path and branch strings match after the replacement. */
  const tree = fixtureTeam(workspace, worktrees, "recreated")
  /** Persist the historical fields without any new allocation metadata. */
  const file = join(workspace, ".mpd", "worktrees", "index.json")
  if (format === "version-1") makeLegacyIndex(file)
  else expect(readIndex(file).worktrees[0]?.allocation?.token).toMatch(/^[0-9a-f-]{36}$/)
  git(workspace, "worktree", "remove", tree.path)
  git(workspace, "worktree", "add", "-q", tree.path, tree.branch)
  endTeamRecord(workspace, tree.ref.teamId, "legacy archive", NOW)
  await reconcileTeamWorktrees(fixtureRuntime(workspace).deps, { workspace, sessionId: "lead", lineage: [] })
  expect(existsSync(tree.path)).toBe(true)
  expect(readIndex(file).worktrees[0]?.status).toBe("active")
  expect(git(tree.path, "branch", "--show-current")).toBe(tree.branch)
})

test("an ignored CodeGraph database can retire beside its clean tracked producer marker", async () => {
  /** Both seats inherit the same tracked producer marker from the disposable source repository. */
  const workspace = workspaceFixture()
  mkdirSync(join(workspace, ".codegraph"))
  writeFileSync(join(workspace, ".codegraph", ".gitignore"), CACHE_IGNORE)
  git(workspace, "add", "-f", "--", ".codegraph/.gitignore")
  git(workspace, "commit", "-qm", "track producer marker")
  /** Real worktrees let Git distinguish the unchanged marker from a user edit. */
  const { worktrees, deps } = fixtureRuntime(workspace)
  /** The untracked cache in the edited case must remain together with the tracked edit. */
  const clean = fixtureTeam(workspace, worktrees, "tracked-marker-clean")
  /** The comparison checkout contains a user-modified tracked file. */
  const edited = fixtureTeam(workspace, worktrees, "tracked-marker-edited")
  for (const tree of [clean, edited]) {
    writeCodeGraphCache(join(tree.path, ".codegraph", "codegraph.db"))
    endTeamRecord(workspace, tree.ref.teamId, "legacy archive", NOW)
  }
  writeFileSync(join(edited.path, ".codegraph", ".gitignore"), `${CACHE_IGNORE}# user edit\n`)
  await reconcileTeamWorktrees(deps, { workspace, sessionId: "lead", lineage: [] })
  expect(existsSync(clean.path)).toBe(false)
  expect(existsSync(join(edited.path, ".codegraph", "codegraph.db"))).toBe(true)
  expect(readFileSync(join(edited.path, ".codegraph", ".gitignore"), "utf8")).toContain("# user edit")
})

test("a cold current Cellwork handle cannot authorize a checkout still held by a prior session", async () => {
  /** The second host can see only its latest, now-cold handle and the ended board. */
  const workspace = workspaceFixture()
  /** Allocate using Cellwork's actual execution-board naming convention. */
  const { worktrees } = fixtureRuntime(workspace)
  /** The first handle no longer appears on the archived roster. */
  const tree = fixtureTeam(workspace, worktrees, "cell cell-20261130T020000000Z execution")
  /** The predecessor still owns the cross-process storage lease while the successor has released it. */
  const prior = `writer-${tree.ref.teamId}`
  /** Simulate a handle replacement over the same worktree. */
  const record = readTeam(workspace, tree.ref.teamId)
  if (record === undefined) throw new Error("fixture team disappeared")
  writeTeam(workspace, updateTeamMember(record, "Writer", { executorRef: "cold-successor" }))
  endTeamRecord(workspace, tree.ref.teamId, "reseeded archive", NOW)
  /** The host can lease the current session but cannot reconstruct the predecessor from the board. */
  const observer = fixtureRuntime(workspace)
  observer.deps.holdColdWorktreeSession = async (handle) => handle === prior ? undefined : async () => {}
  await reconcileTeamWorktrees(observer.deps, { workspace, sessionId: "lead", lineage: [] })
  expect(observer.logs[0]).toContain("Cellwork predecessor write ownership cannot be verified")
  expect(existsSync(tree.path)).toBe(true)
})

test("a path that reappears during missing-registration cleanup retains its ignored files and registration", () => {
  /** Simulate an independent user restoring the checkout's exact marker into a once-missing path. */
  const workspace = workspaceFixture()
  /** The missing-path stage uses the same real Git allocator and registration as normal end. */
  const { worktrees } = fixtureRuntime(workspace)
  /** The original checkout is removed outside of Git to leave its registration behind. */
  const tree = fixtureTeam(workspace, worktrees, "missing-race")
  /** Both the on-disk index and the old Gitfile identify the original registration. */
  const entry = readIndex(join(workspace, ".mpd", "worktrees", "index.json")).worktrees[0]
  if (entry?.allocation === undefined || entry.allocation === null) throw new Error("fixture allocation missing")
  /** Keep the marker that belongs to this exact Git admin. */
  const marker = readFileSync(join(tree.path, ".git"), "utf8")
  /** The admin backlink records when Git would start targeting the private reservation. */
  const admin = entry.allocation.admin
  rmSync(tree.path, { recursive: true })
  /** The final ancestry check lands after staging the old backlink and before removal. */
  const race: RetirementGit = (dir: string, args: string[]): GitResult => {
    if (args[0] === "merge-base" && readFileSync(join(admin, "gitdir"), "utf8").includes("/.mpd-retire-") && !existsSync(tree.path)) {
      mkdirSync(tree.path)
      writeFileSync(join(tree.path, ".git"), marker)
      writeFileSync(join(tree.path, "precious.log"), "ignored user data")
    }
    return runGit(dir, args)
  }
  expect(stageRetirement(race, entry, entry.allocation.admin, () => {}, true)).toBe("checkout reappeared during retirement")
  expect(readFileSync(join(tree.path, "precious.log"), "utf8")).toBe("ignored user data")
  expect(git(workspace, "worktree", "list", "--porcelain")).toContain(tree.path)
  expect(entry.retiringGitDir).toBeUndefined()
})

test.each(["reaped", "unproven", "admin-lock", "changed-index"])("a Git timeout holding its private index lock with %s proof", async (point) => {
  /** The helper and every Git write are confined to this temporary repository. */
  const workspace = workspaceFixture()
  /** Use the same linked allocation and retry path as normal retirement. */
  const { worktrees } = fixtureRuntime(workspace)
  /** Clean checkout to stage before stopping the real Git process. */
  const tree = fixtureTeam(workspace, worktrees, "git-timeout")
  /** The fsmonitor helper runs after Git acquires its alternate index lock. */
  const monitor = join(workspace, ".mpd", "pause-git-rm")
  writeFileSync(monitor, `#!/bin/sh
set -eu
test -f "$GIT_INDEX_FILE.lock"
test -f tracked.txt
rm -- tracked.txt
kill -STOP "$PPID"
`, { mode: 0o700 })
  /** The original admin index must remain byte-for-byte intact through rollback. */
  const admin = git(tree.path, "rev-parse", "--absolute-git-dir")
  /** Read the saved index without using a Git command that might refresh it. */
  const originalIndex = readFileSync(join(admin, "index"))
  /** Remember the exact lock path handed to the child for inspection after rollback. */
  let privateLock = ""
  /** Inject the pause only into the alternate-index invocation. */
  const pause: RetirementGit = (dir: string, args: string[], index?: string, input?: string): GitResult => {
    if (index === undefined) return runGit(dir, ["--no-optional-locks", ...args], undefined, undefined, undefined, input)
    /** The real Git parent is killed and waited for by the normal synchronous timeout path. */
    const result = runGit(dir, ["-c", `core.fsmonitor=${monitor}`, ...args], 1_000, { ...process.env, GIT_INDEX_FILE: index }, undefined, input)
    privateLock = `${index}.lock`
    expect(result.code).toBe(-2)
    expect(existsSync(privateLock)).toBe(true)
    expect(existsSync(join(dir, "tracked.txt"))).toBe(false)
    if (point === "unproven") return { code: result.code, stdout: result.stdout, stderr: result.stderr }
    if (point === "admin-lock") writeFileSync(join(admin, "index.lock"), "owned by another operation", { flag: "wx" })
    if (point === "changed-index") writeFileSync(join(admin, "index"), "changed since staging")
    return result
  }
  /** Reuse the recorded allocation, including the marker used by normal rollback. */
  const file = join(workspace, ".mpd", "worktrees", "index.json")
  /** Stage directly to inject the timeout, then retry through the public team path. */
  const data = readIndex(file)
  /** Retain the same row across the test process's restart boundary. */
  const entry = data.worktrees[0]
  if (entry === undefined) throw new Error("fixture index is empty")
  endTeamRecord(workspace, tree.ref.teamId, "retry fixture", NOW)
  /** Each retry reads the journal through the normal ownership and Git checks. */
  const retry = (): Promise<void> => reconcileTeamWorktrees(fixtureRuntime(workspace).deps, { workspace, sessionId: "lead", lineage: [] })
  if (point === "reaped") {
    expect(stageRetirement(pause, entry, admin, () => writeIndex(file, data))).toContain("tracked files changed")
    expect(entry.retiringGitDir).toBeUndefined()
    expect(existsSync(privateLock)).toBe(false)
    expect(readFileSync(join(admin, "index"))).toEqual(originalIndex)
    expect(readFileSync(join(tree.path, "tracked.txt"), "utf8")).toBe("initial\n")
  } else {
    expect(() => stageRetirement(pause, entry, admin, () => writeIndex(file, data))).toThrow("unresolved private Git index lock")
    await retry()
    expect(readIndex(file).worktrees[0]?.retirementReason).toContain(privateLock)
    expect(existsSync(privateLock)).toBe(true)
    expect(existsSync(tree.path)).toBe(false)
    if (point === "admin-lock") expect(readFileSync(join(admin, "index.lock"), "utf8")).toBe("owned by another operation")
    if (point === "changed-index") expect(readFileSync(join(admin, "index"), "utf8")).toBe("changed since staging")
    if (point !== "unproven") return
    // The fixture controls and has reaped the only possible writer, so it can follow the manual recovery step.
    unlinkSync(privateLock)
  }
  await retry()
  expect(readIndex(file).worktrees[0]?.status).toBe("removed")
  expect(git(workspace, "rev-parse", "refs/heads/" + tree.branch)).toBe(git(workspace, "rev-parse", "HEAD"))
})

test("a late ordinary ignored file survives the final empty-directory check", () => {
  /** Both the late writer and the stage are confined to this disposable real repository. */
  const workspace = workspaceFixture()
  /** The control uses the actual worktree allocation and staging functions. */
  const { worktrees } = fixtureRuntime(workspace)
  /** Use a new clean working directory with tracked fixture contents. */
  const tree = fixtureTeam(workspace, worktrees, "late-ignored")
  /** The worktree's linked Git administration contains its original index. */
  const admin = git(tree.path, "rev-parse", "--absolute-git-dir")
  /** This fixture captures the last instant after Git removes the fresh tracked files. */
  const race: RetirementGit = (dir: string, args: string[], index?: string, input?: string): GitResult => {
    /** The same real Git subprocess, with the staged alternate Git index only for `rm`. */
    const result = runGit(dir, args, 5_000, { ...process.env, ...(index === undefined ? {} : { GIT_INDEX_FILE: index }) }, undefined, input)
    if (index !== undefined && args[0] === "rm" && result.code === 0) writeFileSync(join(dir, "late.log"), "keep this late ignored file")
    return result
  }
  /** Use the exact on-disk record rather than inventing its Git ownership. */
  const entry = readIndex(join(workspace, ".mpd", "worktrees", "index.json")).worktrees[0]
  if (entry === undefined) throw new Error("fixture index is empty")
  expect(stageRetirement(race, entry, admin, () => {})).toContain("additional files appeared")
  expect(readFileSync(join(tree.path, "late.log"), "utf8")).toBe("keep this late ignored file")
  expect(readFileSync(join(tree.path, "tracked.txt"), "utf8")).toBe("initial\n")
  expect(git(workspace, "worktree", "list", "--porcelain")).toContain(tree.path)
})
