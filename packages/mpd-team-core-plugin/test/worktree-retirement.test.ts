import { afterEach, expect, test } from "bun:test"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { resolveConfig } from "../../mpd-worktree-plugin/src/config.ts"
import { createDshAdapter } from "../../mpd-dsh-adapter-plugin/src/index.ts"
import { runGit, type GitResult } from "../../mpd-worktree-plugin/src/git.ts"
import { stageRetirement, type RetirementGit } from "../../mpd-worktree-plugin/src/retirement-stage.ts"
import { createWorktree, createWorktreeService, type MemberRef } from "../../mpd-worktree-plugin/src/ops.ts"
import { readIndex } from "../../mpd-worktree-plugin/src/store.ts"
import { endTeam, type TeamActionDeps } from "../src/team-actions.ts"
import { addTeamMember, createTeam, endTeamRecord, readTeam, updateTeamMember, writeTeam } from "../src/team-store.ts"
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
  /** The historical index shape contains only its original ownership fields. */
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

test("version-1 indexes reconcile cache-only and absent checkouts after restart", async () => {
  /** Neither this fixture nor its Git common directory belongs to the actual project. */
  const workspace = workspaceFixture()
  /** Use the original service writer to model a populated pre-upgrade index. */
  const { worktrees } = fixtureRuntime(workspace)
  /** The CodeGraph directory uses the producer's database and cooldown names. */
  const cached = fixtureTeam(workspace, worktrees, "cached")
  mkdirSync(join(cached.path, ".codegraph"))
  writeCodeGraphCache(join(cached.path, ".codegraph", "codegraph.db"))
  writeFileSync(join(cached.path, ".codegraph", ".gitignore"), "# CodeGraph data files — local to each machine, not for committing.\n# Ignore everything in .codegraph/ except this file itself, so transient\n# files (the database, daemon.pid, sockets, logs) never show up in git.\n*\n!.gitignore\n")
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
  /** The second service instance has no remembered worktree leases. */
  const restarted = fixtureRuntime(workspace)
  await reconcileTeamWorktrees(restarted.deps, { workspace, sessionId: "lead", lineage: [] })
  /** Read registrations and refs directly from Git, independently of the index. */
  const registered = git(workspace, "worktree", "list", "--porcelain")
  expect(registered).toContain(unrelated)
  for (const tree of [cached, missing, unregistered]) {
    expect(existsSync(tree.path)).toBe(false)
    expect(registered).not.toContain(tree.path)
    expect(git(workspace, "rev-parse", "refs/heads/" + tree.branch)).toBe(git(workspace, "rev-parse", "HEAD"))
  }
  expect(readIndex(join(workspace, ".mpd", "worktrees", "index.json")).worktrees.map((row) => row.status)).toEqual(["removed", "removed", "removed"])
})

test("retains dirty, ignored, untracked, unknown cache, unmerged, changed, locked, live and manual checkouts", async () => {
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
  /** A manual worktree with attached team fields retains its separate lifecycle. */
  const manual = createWorktree({ root: workspace, config: resolveConfig({}), log: () => {} }, { ...active.ref, member: "Manual Writer", name: "manual" })
  /** Create enough rows to cross the fixed historical batch limit. */
  const later = fixtureTeam(workspace, worktrees, "later clean")
  endTeamRecord(workspace, later.ref.teamId, "legacy archive", NOW)
  /** The real reconciliation can rotate to a later window even across service restarts. */
  const caller = { workspace, sessionId: "lead", lineage: [] }
  for (let pass = 0; pass < 3; pass += 1) await reconcileTeamWorktrees(fixtureRuntime(workspace).deps, caller)
  for (const tree of [...trees, active, manual]) expect(existsSync(tree.path)).toBe(true)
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
  const race: RetirementGit = (dir: string, args: string[], index?: string): GitResult => {
    /** The same real Git subprocess, with the staged alternate Git index only for `rm`. */
    const result = runGit(dir, args, 5_000, { ...process.env, ...(index === undefined ? {} : { GIT_INDEX_FILE: index }) })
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
