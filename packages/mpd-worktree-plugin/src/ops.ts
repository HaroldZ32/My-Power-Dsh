// The five worktree operations and the member service, expressed against a DEPENDENCY object
// (`root`, `config`, `log`) rather than a cordis context — so every rule in the contract is unit
// testable against a real temporary git repository, with no harness stub.
//
// Error policy: a REFUSAL throws {@link WorktreeError} carrying a machine-readable `code`; an expected
// NEGOTIATION (a merge conflict) is DATA in the return value (`{ merged: false, conflicts }`) and never
// a throw. The service methods NEVER throw — they degrade to `undefined` plus ONE log line (D4).
import { existsSync, lstatSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import type { ResolvedConfig } from "./config.ts"
import {
  addWorktree,
  attachWorktree,
  branchExists,
  branchRef,
  checkedOutBranch,
  deleteBranch,
  headOf,
  headSha,
  isAncestor,
  isDirty,
  isValidBranch,
  mergeBranch,
  pruneWorktrees,
  removeWorktreePath,
  repoTopLevel,
  resolvesToCommit,
  revCount,
  runGit,
  trackedDirty,
  worktreePaths,
} from "./git.ts"
import { canonicalPath, isUnderRoot, isValidName, slugify } from "./paths.ts"
import { commonDirectory, createRetirement, layoutReason, linkedCheckoutAdmin, policyReason, teamTree, type RetirementRequest } from "./retirement.ts"
import { createAllocation, ownsAdmin } from "./retirement-identity.ts"
import { emptyIndex, readIndex, readRetirementIndex, withLock, writeIndex, type WorktreeAllocation, type WorktreeEntry, type WorktreeIndex } from "./store.ts"

/** Everything one operation needs: the CALLING session's workspace root, the effective config, one log sink. */
export interface WorktreeDeps {
  /** Absolute workspace root of the calling session (resolved per call, never cached). */
  root: string
  /** The effective row config. */
  config: ResolvedConfig
  /** One-line row logger; the row never prints to a terminal. */
  log: (line: string) => void
}

/** A typed refusal: `code` is stable and machine-readable, `message` names the rule and the remedy. */
export class WorktreeError extends Error {
  /** The stable refusal code (`invalid-name`, `outside-workspace`, `protected-branch`, …). */
  readonly code: string

  /**
   * @param code the stable refusal code.
   * @param message the human explanation, which must state the rule and the remedy.
   */
  constructor(code: string, message: string) {
    super("[mpd-worktree] " + code + ": " + message)
    this.code = code
    this.name = "WorktreeError"
  }
}

/**
 * The absolute worktree parent directory for one call.
 * @param deps the call dependencies.
 * @returns `config.dir` resolved against the workspace root, or `<root>/.mpd/worktrees`.
 */
export function worktreeDir(deps: WorktreeDeps): string {
  return deps.config.dir === undefined ? join(deps.root, ".mpd", "worktrees") : resolve(deps.root, deps.config.dir)
}

/**
 * The absolute state-file path for one call.
 * @param deps the call dependencies.
 * @returns `<worktreeDir>/index.json`.
 */
export function indexFile(deps: WorktreeDeps): string {
  return join(worktreeDir(deps), "index.json")
}

/**
 * Refuses a repository whose canonical top level sits outside the calling workspace.
 *
 * The D2 fence is about WRITE reach: a worktree path can be under the workspace while the repository
 * that owns it is somewhere else, which would let a worktree operation mutate a checkout the member
 * could not otherwise touch. The check precedes every git mutation, not just the creation itself.
 * @param deps the call dependencies.
 * @param repo git's canonical toplevel for the selected repository.
 * @throws WorktreeError `repo-outside-workspace` when the toplevel escapes the workspace root.
 */
function assertRepoInWorkspace(deps: WorktreeDeps, repo: string): void {
  if (!isUnderRoot(deps.root, repo)) {
    throw new WorktreeError(
      "repo-outside-workspace",
      `repository "${repo}" is outside the workspace root "${deps.root}"; select a repository contained in this workspace`,
    )
  }
}

/**
 * Resolves the repository an operation works on.
 * @param deps the call dependencies.
 * @param override an explicit `repo` argument, which outranks the row config.
 * @returns git's canonical toplevel for the chosen directory.
 * @throws WorktreeError `not-a-repo` when the directory is not inside a git work tree, or
 *   `repo-outside-workspace` when the canonical toplevel escapes the workspace.
 */
function resolveRepo(deps: WorktreeDeps, override?: string): string {
  /** The explicit argument first, then the row config; both are directories, not toplevels. */
  const candidate = override ?? deps.config.repo
  /** The absolute candidate: a relative row-config path resolves against the workspace root. */
  const dir = candidate === undefined ? deps.root : resolve(deps.root, candidate)
  /** git's own canonical answer, or undefined for a non-repository. */
  const top = repoTopLevel(dir)
  if (top === undefined) {
    throw new WorktreeError(
      "not-a-repo",
      `"${dir}" is not a git repository (git rev-parse --show-toplevel failed); pass repo or configure worktree.repo`,
    )
  }
  assertRepoInWorkspace(deps, top)
  return top
}

/** Arguments of `mpd_worktree_create`. */
export interface CreateArgs {
  /** The worktree name; also the directory segment under the worktree parent. */
  name: string
  /** Optional team id: with `member`, it forms the record key `<teamId>/<member>`. */
  teamId?: string
  /** Optional member name: with `teamId`, it forms the record key `<teamId>/<member>`. */
  member?: string
  /** Base ref/SHA; default is the row config's base, else the main checkout's current HEAD. */
  base?: string
  /** Branch to create; default is `<branchPrefix><name>`. */
  branch?: string
  /** Repository directory; default is the row config's repo, else the workspace root. */
  repo?: string
}

/** The create operation's answer, as the contract fixes it. */
export interface CreateResult {
  /** The recorded name. */
  name: string
  /** The absolute worktree directory. */
  path: string
  /** The branch that was created. */
  branch: string
  /** The ref/SHA the branch started from. */
  base: string
  /** The repository the worktree belongs to. */
  repo: string
}

/** One live-enriched worktree record, the shape `list` and `status` report. */
export interface WorktreeRecord {
  /** The recorded name. */
  name: string
  /** The absolute worktree directory. */
  path: string
  /** The branch created for it. */
  branch: string
  /** The repository it belongs to. */
  repo: string
  /** Whether the directory exists on disk. */
  exists: boolean
  /** Whether the worktree has uncommitted changes (false when it is absent or unmanaged). */
  dirty: boolean
  /** Commits the branch has that the main checkout does not. */
  ahead: number
  /** Commits the main checkout has that the branch does not. */
  behind: number
  /** Whether every commit of the branch is reachable from the main checkout's current ref. */
  merged: boolean
}

/** Arguments of `mpd_worktree_merge`. */
export interface MergeArgs {
  /** The recorded worktree name (or its key). */
  name: string
  /** Target branch; default is the main checkout's current branch, and it must already be checked out there. */
  into?: string
  /** Whether a protected target branch may be merged into. */
  force?: boolean
}

/** The merge operation's answer: a success carries the commit, a conflict carries the paths and changes nothing. */
export interface MergeResult {
  /** Whether the merge committed. */
  merged: boolean
  /** The merged branch (present on success). */
  branch?: string
  /** The target branch (present on success). */
  into?: string
  /** The merge commit (present on success). */
  commit?: string
  /** The conflicted paths (present on a conflict). */
  conflicts?: string[]
  /** git's explanation when the failure was not a plain conflict, or when the abort itself failed. */
  reason?: string
}

/** Arguments of `mpd_worktree_remove`. */
export interface RemoveArgs {
  /** The recorded worktree name (or its key). */
  name: string
  /** Whether a dirty or unmerged worktree may be discarded. */
  force?: boolean
}

/** The remove operation's answer. */
export interface RemoveResult {
  /** Whether the record is gone from the working tree (a repeat call is idempotent). */
  removed: boolean
  /** The recorded name. */
  name: string
  /** The absolute worktree directory. */
  path: string
  /** The branch the worktree carried. */
  branch: string
  /** Whether the branch was deleted as part of the removal. */
  branchDeleted: boolean
  /** git's explanation when the branch could not be deleted (the record is still marked removed). */
  branchError?: string
}

/** The pair the member service addresses. */
export interface MemberRef {
  /** The owning team's id, as the caller spells it. */
  teamId: string
  /** The member's display name (for example `Senior Engineer`). */
  member: string
}

/** The service surface the team/cellwork lanes consume (`createForMember` / `cwdForMember`). */
export interface MpdWorktreeService {
  /**
   * Creates (or reuses) the worktree of one team member.
   * @param exec the tool exec of the spawn site, used only to resolve the workspace root.
   * @param ref the owning team and member.
   * @returns the worktree path and branch, or undefined when the row degraded (never a throw).
   */
  createForMember: (exec: unknown, ref: MemberRef) => { path: string; branch: string } | undefined
  /**
   * Reads the recorded worktree path of one team member, for the compaction reseed (D8).
   * @param exec the tool exec of the spawn site, used only to resolve the workspace root.
   * @param ref the owning team and member.
   * @returns the existing path, or undefined when no active worktree is recorded (never a throw).
   */
  cwdForMember: (exec: unknown, ref: MemberRef) => string | undefined
  /** Reconcile ended team checkouts under a directly supplied canonical workspace. */
  retireTeamWorktrees: (request: RetirementRequest) => Promise<void>
}

/** Construction inputs for {@link createWorktreeService}. */
export interface WorktreeServiceOptions {
  /** Resolves the calling session's workspace root for one exec. */
  rootOf: (exec?: unknown) => string
  /** The effective config of the composition. */
  config: ResolvedConfig
  /** One-line row logger. */
  log: (line: string) => void
}

/** The plan one create call executes, after the tool grammar and the caller's overrides are applied. */
interface CreatePlan {
  /** The recorded name. */
  name: string
  /** The absolute directory to create. */
  path: string
  /** The branch to create; undefined means `<branchPrefix>` + a caller-supplied suffix. */
  branch: string
  /** Optional team id for the record. */
  teamId?: string
  /** Optional member name for the record. */
  member?: string
  /** Optional repository override. */
  repo?: string
  /** Optional base override. */
  base?: string
  /** Whether a vanished member worktree may REATTACH its existing branch instead of failing `branch-exists`. */
  reattachBranch?: boolean
  /** The stale record this recovery replaces; only that record stops counting as a name/cap clash. */
  replaceKey?: string
  /** Repository whose stale registration may need pruning before reattaching. */
  recoverRepo?: string
}

/**
 * One-line description of a thrown value, used by the never-throwing service methods.
 * @param error whatever was thrown.
 * @returns the message, or the stringified value.
 */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Looks one record up by display name or key.
 * @param index the already-read index for this operation.
 * @param name the name or key the caller supplied.
 * @returns the record.
 * @throws WorktreeError `unknown-worktree` naming every known record.
 */
function findEntry(index: WorktreeIndex, name: string): WorktreeEntry {
  /** The record addressed by its display name or its key (team entries answer to both). */
  const entry = index.worktrees.find((candidate) => candidate.name === name || candidate.key === name)
  if (entry === undefined) {
    /** The known names, sorted, so a refusal lists what IS addressable. */
    const known = index.worktrees.map((candidate) => candidate.name).sort()
    throw new WorktreeError(
      "unknown-worktree",
      `no worktree named "${name}"` + (known.length === 0 ? "; the index is empty" : "; known: " + known.join(", ")),
    )
  }
  return entry
}

/** Mutations may initialize a missing index, but must preserve every row of an existing index. */
function mutationIndex(file: string): WorktreeIndex {
  /** An absent file is distinct from an unreadable file or a link. */
  const stat = lstatSync(file, { throwIfNoEntry: false })
  if (stat === undefined) return emptyIndex()
  /** Parse only a regular file, and require its complete schema before changing Git. */
  const index = stat.isFile() && stat.nlink === 1 ? readRetirementIndex(file) : undefined
  if (index === undefined) throw new WorktreeError("invalid-index", `cannot read the complete worktree index at ${file}; restore or repair it before retrying`)
  return index
}

/** Keep every operation from invalidating a Git registration that an interrupted retirement owns. */
function pendingRetirement(): WorktreeError {
  return new WorktreeError("retirement-pending", "automatic retirement recovery needs the checkout's existing Git registration; retry after the next top-level turn")
}

/** Git's unscoped prune must preserve interrupted transactions in the same common directory. */
function pruneForMutation(repo: string, index: WorktreeIndex): void {
  if (index.worktrees.some((row) => row.retiringGitDir !== undefined)) {
    /** Linked source checkouts can have distinct tops while sharing these same Git registrations. */
    const common = runGit(repo, ["rev-parse", "--path-format=absolute", "--git-common-dir"])
    if (common.code !== 0) throw new WorktreeError("git-failed", "cannot identify Git common directory before pruning")
    /** Only pending journals belonging to this repository can be affected by its prune. */
    const registrations = join(canonicalPath(common.stdout.trimEnd()), "worktrees")
    if (index.worktrees.some((row) => row.retiringGitDir !== undefined && dirname(row.retiringGitDir) === registrations)) throw pendingRetirement()
  }
  pruneWorktrees(repo)
}

/** A plan can supersede a record by its key, display name or canonical checkout path. */
function matchesCreate(row: WorktreeEntry, key: string, name: string, path: string): boolean {
  return row.key === key || row.name === name || canonicalPath(row.path) === canonicalPath(path)
}

/**
 * Creates one worktree and records it, applying every rule of `mpd_worktree_create` to a plan.
 * @param deps the call dependencies.
 * @param plan the resolved name, path, branch and optional identity.
 * @param locked the complete index held by the member reattach transaction, when supplied.
 * @returns the created record's contract fields.
 */
function createEntry(deps: WorktreeDeps, plan: CreatePlan, locked?: WorktreeIndex): CreateResult {
  /** The repository the worktree belongs to (canonical toplevel). */
  const repo = resolveRepo(deps, plan.repo)
  if (!isUnderRoot(deps.root, plan.path)) {
    throw new WorktreeError(
      "outside-workspace",
      `worktree path "${plan.path}" is outside the workspace root "${deps.root}" ` +
        "(D2: a member's sandbox fence is the parent workspace, so an outside-root worktree is unwritable)",
    )
  }
  /** The record identity: the team pair when both halves are known, else `manual/<name>`. */
  const key = plan.teamId !== undefined && plan.member !== undefined ? plan.teamId + "/" + plan.member : "manual/" + plan.name
  /** The state file this mutation serializes on. */
  const file = indexFile(deps)
  /** Validate replacements and allocate while holding the same index snapshot. */
  const create = (index: WorktreeIndex): CreateResult => {
    if (index.worktrees.some((row) => row.retiringGitDir !== undefined && matchesCreate(row, key, plan.name, plan.path))) throw pendingRetirement()
    /** An active record that already owns this name, key or path, other than the stale record being replaced. */
    const clash = index.worktrees.find(
      (candidate) =>
        candidate.status === "active" &&
        candidate.key !== plan.replaceKey &&
        matchesCreate(candidate, key, plan.name, plan.path),
    )
    if (clash !== undefined) {
      throw new WorktreeError(
        "name-registered",
        `"${plan.name}" is already registered as ${clash.key} (status ${clash.status}, branch ${clash.branch}); ` +
          "remove it first or pick another name",
      )
    }
    // The registry check comes FIRST so a duplicate name is reported as such; an unregistered leftover
    // directory on the target path is a different refusal, and it is checked here.
    if (existsSync(plan.path)) {
      throw new WorktreeError("path-exists", `"${plan.path}" already exists on disk; remove it or pick another name`)
    }
    if (plan.recoverRepo !== undefined) pruneForMutation(plan.recoverRepo, index)
    /** The records the cap counts: the stale record being replaced frees its own slot. */
    const active = index.worktrees.filter((candidate) => candidate.status === "active" && candidate.key !== plan.replaceKey)
    if (active.length >= deps.config.max) {
      throw new WorktreeError(
        "limit-reached",
        `${active.length} worktrees are active and worktree.max is ${deps.config.max}; remove one first`,
      )
    }
    if (!isValidBranch(repo, plan.branch)) {
      throw new WorktreeError("invalid-branch", `"${plan.branch}" is not a valid branch name (git check-ref-format --branch failed)`)
    }
    // `git check-ref-format --branch` ACCEPTS a full ref spelling, and git then creates
    // `refs/heads/refs/heads/<name>`: the record keeps the spelling verbatim while every branch git
    // reports is short, so remove/merge could never consume the record. It also walks straight past the
    // protected-name check below, which compares short names. Refuse the spelling before any branch,
    // HEAD, worktree or index mutation.
    if (plan.branch.startsWith("refs/")) {
      throw new WorktreeError(
        "invalid-branch",
        `"${plan.branch}" is a full ref name; pass a short branch name such as "dev" instead of "refs/heads/dev"`,
      )
    }
    // Creation (including the member-service reattach recovery) is force-blind about protection, like
    // the remove/merge revalidation: a record on a protected branch could never be removed or merged,
    // so admitting the name here would strand the worktree, the branch and the registered name.
    if (deps.config.protectedBranches.includes(plan.branch)) {
      throw new WorktreeError(
        "protected-branch",
        `branch "${plan.branch}" is a protected branch (worktree.protectedBranches); refusing to create a worktree on it — ` +
          "pick another branch or remove the name from the protected list",
      )
    }
    /** Whether the branch already exists locally, the question a recovery must answer before reattaching. */
    const branchPresent = branchExists(repo, plan.branch)
    /** A reattach checks the EXISTING branch out as-is; only the missing-directory recovery may ask for it. */
    const reattach = branchPresent && plan.reattachBranch === true
    if (branchPresent && !reattach) {
      throw new WorktreeError("branch-exists", `branch "${plan.branch}" already exists in ${repo}; pass a different branch`)
    }
    /** The main checkout's current HEAD, the base fallback. */
    const head = headOf(repo)
    if (head === undefined) {
      throw new WorktreeError("git-failed", `cannot read HEAD of ${repo} (an unborn repository has no base commit)`)
    }
    /** The base ref/SHA: argument, then row config, then the main checkout's HEAD. */
    const base = plan.base ?? deps.config.base ?? head.ref
    // A creation starts from `base`; a reattach takes the branch's own history, so its old base pointer
    // is recorded but never required to resolve.
    if (!reattach && !resolvesToCommit(repo, base)) {
      throw new WorktreeError("invalid-base", `"${base}" does not resolve to a commit in ${repo}`)
    }
    /** git's failure text for the creation or the safe reattach, or undefined on success. */
    const failure = reattach ? attachWorktree(repo, plan.path, plan.branch) : addWorktree(repo, plan.path, plan.branch, base)
    if (failure !== undefined) throw new WorktreeError("git-failed", `git worktree add failed: ${failure}`)
    /** Only the nested member allocation can become a candidate for automatic retirement. */
    let allocation: WorktreeAllocation | null | undefined
    if (plan.name.includes("/")) {
      /** Git reports the new allocation and its common directory as two absolute paths. */
      const linked = runGit(plan.path, ["rev-parse", "--path-format=absolute", "--absolute-git-dir", "--git-common-dir"])
      /** Require both exact lines before writing the private marker. */
      const [admin, common] = linked.stdout.trimEnd().split("\n")
      allocation = null
      try {
        if (linked.code === 0 && admin && common) allocation = createAllocation(common, admin, plan.path)
      } catch (error) {
        deps.log(`[mpd-worktree] allocation cannot be proved for automatic retirement: ${error instanceof Error ? error.name : "unknown error"}`)
      }
    }
    /** The record this call writes. */
    const entry: WorktreeEntry = {
      key,
      name: plan.name,
      ...(plan.teamId === undefined ? {} : { teamId: plan.teamId }),
      ...(plan.member === undefined ? {} : { member: plan.member }),
      repo,
      path: plan.path,
      branch: plan.branch,
      base,
      createdAt: new Date().toISOString(),
      status: "active",
      ...(allocation === undefined ? {} : { allocation }),
    }
    /** Older records for the same identity (a removed/merged tombstone) are superseded by this one. */
    const kept = index.worktrees.filter((candidate) => !matchesCreate(candidate, key, plan.name, plan.path))
    try {
      writeIndex(file, { ...index, worktrees: [...kept, entry] })
    } catch (error) {
      // An unrecorded worktree must not survive: a retry would hit `path-exists`/`branch-exists`.
      // The branch is deleted only when THIS call created it, so a reattached branch keeps its commits.
      /** git's failure text for the rollback removal, or undefined when it succeeded. */
      const rollbackRemoval = removeWorktreePath(repo, plan.path, true)
      if (rollbackRemoval !== undefined) {
        deps.log(`[mpd-worktree] rollback after an index write failure could not remove ${plan.path}: ${rollbackRemoval}`)
      }
      if (!reattach) {
        /** git's failure text for the rollback branch deletion, or undefined when it succeeded. */
        const rollbackBranch = deleteBranch(repo, plan.branch, true)
        if (rollbackBranch !== undefined) {
          deps.log(`[mpd-worktree] rollback after an index write failure could not delete ${plan.branch}: ${rollbackBranch}`)
        }
      }
      throw error
    }
    return { name: plan.name, path: plan.path, branch: plan.branch, base, repo }
  }
  return locked === undefined ? withLock(file, () => create(mutationIndex(file))) : create(locked)
}

/**
 * `mpd_worktree_create`: one worktree under the workspace, on a new branch, recorded in the index.
 * @param deps the call dependencies.
 * @param args the tool arguments.
 * @returns the created record's contract fields.
 */
export function createWorktree(deps: WorktreeDeps, args: CreateArgs): CreateResult {
  /** The name as the caller spelled it, trimmed and validated against the tool grammar. */
  const name = typeof args.name === "string" ? args.name.trim() : ""
  if (!isValidName(name)) {
    throw new WorktreeError("invalid-name", `"${name}" must match [a-z0-9][a-z0-9._-]{0,79}`)
  }
  /** The team half, kept only when it is a non-blank string. */
  const teamId = typeof args.teamId === "string" && args.teamId.trim() !== "" ? args.teamId.trim() : undefined
  /** The member half, kept only when it is a non-blank string. */
  const member = typeof args.member === "string" && args.member.trim() !== "" ? args.member.trim() : undefined
  /** The branch override, trimmed, or the prefix + name default computed by {@link createEntry}'s caller below. */
  const branch = typeof args.branch === "string" && args.branch.trim() !== "" ? args.branch.trim() : deps.config.branchPrefix + name
  /** The base override, trimmed when present. */
  const base = typeof args.base === "string" && args.base.trim() !== "" ? args.base.trim() : undefined
  /** The repository override, trimmed when present. */
  const repo = typeof args.repo === "string" && args.repo.trim() !== "" ? args.repo.trim() : undefined
  return createEntry(deps, {
    name,
    path: resolve(worktreeDir(deps), name),
    branch,
    ...(teamId === undefined ? {} : { teamId }),
    ...(member === undefined ? {} : { member }),
    ...(base === undefined ? {} : { base }),
    ...(repo === undefined ? {} : { repo }),
  })
}

/** An operator confirms the full identity of one live legacy checkout. */
export interface AdoptArgs {
  /** The exact team/member record key, with its original spelling. */
  readonly key: string
  /** The exact absolute checkout path observed by the operator. */
  readonly path: string
  /** The exact checked-out branch observed by the operator. */
  readonly branch: string
}

/** Record present-day provenance for the one worktree the operator explicitly confirmed. */
export function adoptWorktree(deps: WorktreeDeps, args: AdoptArgs): { adopted: true } {
  /** Adoption uses the same complete index and lock as the cleanup it can later authorize. */
  const file = indexFile(deps)
  return withLock(file, () => {
    /** Require an intact index even when the user knows the candidate's location. */
    const index = mutationIndex(file)
    /** Only the exact key is accepted, with no display-name or normalized lookup. */
    const rows = index.worktrees.filter((row) => row.key === args.key)
    /** The exact record must still describe the worktree the operator inspected. */
    const entry = rows[0]
    if (rows.length !== 1 || entry === undefined || !teamTree(entry) || entry.path !== args.path || entry.branch !== args.branch) {
      throw new WorktreeError("adoption-mismatch", "confirm the exact key, absolute path and branch of one recorded team checkout")
    }
    if (entry.retiringGitDir !== undefined) throw pendingRetirement()
    if (index.worktrees.some((row) => row !== entry && row.status !== "removed" && row.path === entry.path)) {
      throw new WorktreeError("adoption-mismatch", "more than one live record claims this checkout path")
    }
    /** Use the same boundary and branch policy that fresh retirement would apply. */
    const blocked = layoutReason(deps.root, worktreeDir(deps), entry) ?? policyReason(entry, deps.config)
    if (blocked !== undefined) throw new WorktreeError("adoption-refused", blocked)
    /** Neither Git nor adoption may infer a registration from a missing or substituted directory. */
    const common = commonDirectory(entry.repo)
    /** Both raw pointer directions, the exact linked admin and the branch must agree. */
    const admin = common === undefined ? undefined : linkedCheckoutAdmin(entry, common)
    if (common === undefined || admin === undefined || !isGitManaged(entry)) {
      throw new WorktreeError("adoption-refused", "the recorded branch and checkout are not a live two-way Git registration")
    }
    if (entry.allocation != null) {
      if (!ownsAdmin(entry, common, admin)) throw new WorktreeError("adoption-refused", "the live checkout differs from the recorded Git allocation")
      return { adopted: true }
    }
    /** Mint proof for this observed allocation only after the explicit confirmation. */
    const allocation = createAllocation(common, admin, entry.path, true)
    if (allocation === null) throw new WorktreeError("adoption-refused", "Git registration changed during adoption")
    entry.allocation = allocation
    delete entry.retirementReason
    writeIndex(file, index)
    return { adopted: true }
  })
}

/**
 * Whether git still lists the recorded path as a worktree of the entry's repository.
 *
 * A stale directory that git unregistered must never be handed to a child as its cwd, and must not be
 * probed with `git -C`: it would ascend to the parent repository and report the MAIN checkout's status.
 * @param entry the recorded worktree.
 * @returns true when `git worktree list` reports the canonical recorded path.
 */
function isGitManaged(entry: WorktreeEntry): boolean {
  /** The canonical recorded path, compared against git's own canonical listing. */
  const target = canonicalPath(entry.path)
  return worktreePaths(entry.repo).some((path) => canonicalPath(path) === target)
}

/**
 * Revalidates a record's recorded branch against git before a remove or merge consumes it.
 *
 * The index is attacker-writable from a member session (the member sandbox is the parent workspace),
 * so `entry.branch` is untrusted input even though this row wrote it: the name must be legal, a branch
 * in `protectedBranches` is refused for BOTH operations regardless of `force`, and a PRESENT worktree
 * directory must still have its branch, be git-managed and report exactly the recorded branch as its
 * HEAD. A missing directory is the documented prune case for remove: it cannot answer for its HEAD and
 * has no directory to delete, so remove prunes the record even when the branch is gone too; a merge has
 * nothing to merge from and refuses.
 * @param deps the call dependencies (the protected list is read from its config).
 * @param entry the recorded worktree whose `branch` is about to be used.
 * @param repo the entry's canonical repository toplevel.
 * @param operation the consuming operation, named in every refusal.
 * @throws WorktreeError `invalid-branch`, `protected-branch`, `branch-missing`, `unregistered-worktree`
 *   or `branch-mismatch`; every message names the record, the recorded branch and what git reports.
 */
function revalidateRecordedBranch(deps: WorktreeDeps, entry: WorktreeEntry, repo: string, operation: "remove" | "merge", branchOnly: boolean = false): void {
  /** The record half every refusal names: the addressable name and the stable key. */
  const record = `"${entry.name}" (${entry.key})`
  if (!isValidBranch(repo, entry.branch)) {
    throw new WorktreeError(
      "invalid-branch",
      `record ${record} names branch "${entry.branch}", which git check-ref-format --branch refuses; fix or delete the record before a ${operation}`,
    )
  }
  /** Whether the recorded worktree directory is still present on disk. */
  const pathPresent = !branchOnly && existsSync(entry.path)
  /** Whether git still lists that path as a worktree of the recorded repository. */
  const managed = pathPresent && isGitManaged(entry)
  /** The branch git reports for the live worktree; undefined for a vanished or unmanaged path. */
  const reported = managed ? checkedOutBranch(entry.path) : undefined
  /** git's own answer, quoted in every refusal so the message teaches the live state. */
  const gitSays =
    reported === undefined
      ? pathPresent
        ? "git cannot report a branch for that path"
        : "the worktree directory is gone"
      : `git reports "${reported}"`
  // The protected check precedes the existence/HEAD checks deliberately: a record naming master must
  // be refused for being PROTECTED even when the live worktree is on another branch or no branch.
  if (deps.config.protectedBranches.includes(entry.branch)) {
    throw new WorktreeError(
      "protected-branch",
      `record ${record} names protected branch "${entry.branch}" (worktree.protectedBranches); remove and merge refuse it even with force:true (${gitSays})`,
    )
  }
  if (!pathPresent) {
    if (operation === "merge") {
      throw new WorktreeError(
        "unregistered-worktree",
        `record ${record} points at "${entry.path}", which is gone; nothing is checked out there to merge (${gitSays})`,
      )
    }
    // The contract's own rule (agent-worktrees.md §3): a missing path is PRUNED, not an error. There
    // is no directory to answer for its HEAD and nothing left to delete, so the branch-existence gate
    // below must NOT run: a crash between the branch delete and the index tombstone (or an out-of-band
    // rm -rf + git branch -D) leaves exactly this state, and refusing it would wedge the name forever.
    return
  }
  if (!branchExists(repo, entry.branch)) {
    throw new WorktreeError(
      "branch-missing",
      `record ${record} names branch "${entry.branch}", which does not exist in ${repo}; refusing a ${operation} (${gitSays})`,
    )
  }
  if (!managed) {
    throw new WorktreeError(
      "unregistered-worktree",
      `record ${record} points at "${entry.path}", which git does not list as a worktree of ${repo}; refusing a ${operation}`,
    )
  }
  if (reported === undefined) {
    throw new WorktreeError(
      "branch-mismatch",
      `record ${record} names branch "${entry.branch}", but git could not report the branch of "${entry.path}" (git symbolic-ref --quiet HEAD failed); refusing a ${operation}`,
    )
  }
  if (reported === "HEAD") {
    throw new WorktreeError(
      "branch-mismatch",
      `record ${record} names branch "${entry.branch}", but the worktree "${entry.path}" is detached (git reports "HEAD"); refusing a ${operation}`,
    )
  }
  if (reported !== entry.branch) {
    throw new WorktreeError(
      "branch-mismatch",
      `record ${record} names branch "${entry.branch}", but git reports "${reported}" for "${entry.path}" (git symbolic-ref --quiet HEAD); refusing a ${operation}`,
    )
  }
}

/**
 * Enriches one record with the live git facts `list`/`status` report.
 * @param entry the recorded worktree.
 * @returns the record plus `exists`, `dirty`, `ahead`, `behind` and `merged`.
 */
function recordOf(entry: WorktreeEntry): WorktreeRecord {
  /** Whether the recorded directory still exists on disk. */
  const exists = existsSync(entry.path)
  /** Whether git still manages this path, the guard for running git inside it. */
  const managed = isGitManaged(entry)
  /** The main checkout's current ref, the comparison base for ahead/behind/merged. */
  const head = headOf(entry.repo)
  /** The ahead/behind pair, absent when either side does not resolve. */
  const counts = head === undefined ? undefined : revCount(entry.repo, branchRef(entry.branch), head.ref)
  return {
    name: entry.name,
    path: entry.path,
    branch: entry.branch,
    repo: entry.repo,
    exists,
    dirty: exists && managed && isDirty(entry.path),
    ahead: counts?.ahead ?? 0,
    behind: counts?.behind ?? 0,
    merged: head !== undefined && branchExists(entry.repo, entry.branch) && isAncestor(entry.repo, branchRef(entry.branch), head.ref),
  }
}

/**
 * `mpd_worktree_list`: every live record, enriched from `git worktree list --porcelain` and the index.
 * Removed records are tombstones, not worktrees, and are omitted.
 * @param deps the call dependencies.
 * @returns one record per active or merged worktree.
 */
export function listWorktrees(deps: WorktreeDeps): WorktreeRecord[] {
  /** The index as this call reads it. */
  const index = readIndex(indexFile(deps))
  return index.worktrees.filter((entry) => entry.status !== "removed").map((entry) => recordOf(entry))
}

/**
 * `mpd_worktree_status`: the enriched record of one worktree.
 * @param deps the call dependencies.
 * @param name the recorded name or key.
 * @returns the record.
 */
export function worktreeStatus(deps: WorktreeDeps, name: string): WorktreeRecord {
  /** The record the caller addressed. */
  const entry = findEntry(readIndex(indexFile(deps)), typeof name === "string" ? name.trim() : "")
  return recordOf(entry)
}

/**
 * `mpd_worktree_merge`: `--no-ff` merge of a member branch into the main checkout's current branch.
 * Every precondition is a refusal that changes nothing; a conflict aborts and returns its paths.
 * @param deps the call dependencies.
 * @param args the tool arguments.
 * @returns the merge outcome.
 */
export function mergeWorktree(deps: WorktreeDeps, args: MergeArgs): MergeResult {
  /** The state file this call reads and finally updates. */
  const file = indexFile(deps)
  return withLock(file, () => mergeRecordedWorktree(deps, args, file))
}

/** Keep the checked-out branch and its index row stable through the whole merge. */
function mergeRecordedWorktree(deps: WorktreeDeps, args: MergeArgs, file: string): MergeResult {
  /** The complete index that will be written after the Git operation. */
  const index = mutationIndex(file)
  /** The record the caller addressed. */
  const entry = findEntry(index, typeof args.name === "string" ? args.name.trim() : "")
  if (entry.retiringGitDir !== undefined) throw pendingRetirement()
  if (entry.status !== "active") {
    throw new WorktreeError("not-active", `"${entry.name}" is ${entry.status}, not active; nothing to merge`)
  }
  /** The repository, re-canonicalised; a moved checkout refuses instead of guessing. */
  const repo = repoTopLevel(entry.repo)
  if (repo === undefined) {
    throw new WorktreeError("not-a-repo", `repository "${entry.repo}" is not a git checkout any more; refusing to merge`)
  }
  assertRepoInWorkspace(deps, repo)
  revalidateRecordedBranch(deps, entry, repo, "merge")
  /** The main checkout's current HEAD. */
  const head = headOf(repo)
  if (head === undefined) throw new WorktreeError("git-failed", `cannot read HEAD of ${repo}`)
  if (head.detached) {
    throw new WorktreeError("detached-main", `the main checkout of ${repo} is detached at ${head.ref}; check out a branch before merging`)
  }
  /** The target branch: the explicit argument, else the main checkout's current branch. */
  const into = typeof args.into === "string" && args.into.trim() !== "" ? args.into.trim() : head.ref
  if (into !== head.ref) {
    throw new WorktreeError(
      "into-not-checked-out",
      `"${into}" is not checked out in the main worktree (it is on "${head.ref}"); a --no-ff merge runs in the checked-out branch`,
    )
  }
  if (deps.config.protectedBranches.includes(into) && args.force !== true) {
    throw new WorktreeError(
      "protected-branch",
      `"${into}" is a protected branch (worktree.protectedBranches); pass force:true to merge into it deliberately`,
    )
  }
  if (trackedDirty(repo)) {
    throw new WorktreeError("dirty-main", `the main checkout of ${repo} has uncommitted TRACKED changes; commit or stash them first`)
  }
  /** The merge attempt's outcome; the full local ref keeps a same-named tag from being merged instead. */
  const outcome = mergeBranch(repo, branchRef(entry.branch), `merge(${entry.key}): ${entry.branch}`)
  if (!outcome.ok) {
    deps.log(`[mpd-worktree] merge of ${entry.branch} into ${into} refused: ` + (outcome.conflicts.length > 0 ? outcome.conflicts.join(", ") : outcome.reason ?? "unknown"))
    return {
      merged: false,
      conflicts: outcome.conflicts,
      ...(outcome.reason === undefined ? {} : { reason: outcome.reason }),
    }
  }
  /** The merge commit the main checkout now points at. */
  const commit = headSha(repo) ?? ""
  entry.status = "merged"
  writeIndex(file, index)
  return { merged: true, branch: entry.branch, into, commit }
}

/**
 * `mpd_worktree_remove`: removes the worktree directory and its branch, refusing unforced loss.
 * A missing directory is pruned, not an error.
 * @param deps the call dependencies.
 * @param args the tool arguments.
 * @returns the removal outcome.
 */
export function removeWorktree(deps: WorktreeDeps, args: RemoveArgs): RemoveResult {
  /** The state file this call reads and finally updates. */
  const file = indexFile(deps)
  return withLock(file, () => removeRecordedWorktree(deps, args, file))
}

/** Serialize an explicit removal with automatic retirement of the same registration. */
function removeRecordedWorktree(deps: WorktreeDeps, args: RemoveArgs, file: string): RemoveResult {
  /** The complete index that will be written after the Git operation. */
  const index = mutationIndex(file)
  /** The record the caller addressed. */
  const entry = findEntry(index, typeof args.name === "string" ? args.name.trim() : "")
  if (entry.retiringGitDir !== undefined) throw pendingRetirement()
  if (entry.status === "removed" && entry.branchPending !== true && entry.retired !== true) {
    return { removed: true, name: entry.name, path: entry.path, branch: entry.branch, branchDeleted: false }
  }
  /** The repository, re-canonicalised; a moved checkout refuses instead of deleting the wrong tree. */
  const repo = repoTopLevel(entry.repo)
  if (repo === undefined) {
    throw new WorktreeError("not-a-repo", `repository "${entry.repo}" is not a git checkout any more; refusing to touch it`)
  }
  assertRepoInWorkspace(deps, repo)
  /** A retired or previously removed checkout owns only its branch, even if the path was reused. */
  const branchOnly = entry.status === "removed"
  /** The worktree root the recorded path must stay inside before any checkout mutation. */
  const treeRoot = worktreeDir(deps)
  if (!branchOnly && !isUnderRoot(treeRoot, entry.path)) {
    throw new WorktreeError(
      "outside-workspace",
      `recorded path "${entry.path}" is outside the worktree root "${treeRoot}"; refusing to remove it`,
    )
  }
  revalidateRecordedBranch(deps, entry, repo, "remove", branchOnly)
  /** Whether the worktree directory carries uncommitted changes. */
  const dirty = !branchOnly && existsSync(entry.path) && isDirty(entry.path)
  /** The main checkout's current ref. */
  const head = headOf(repo)
  /** Whether the branch holds commits the main checkout does not have; the full ref names the BRANCH. */
  const unmerged = head !== undefined && branchExists(repo, entry.branch) && !isAncestor(repo, branchRef(entry.branch), head.ref)
  /** Whether the caller accepted the loss of commits or uncommitted work. */
  const force = args.force === true
  if ((dirty || unmerged) && !force) {
    throw new WorktreeError(
      dirty ? "dirty-worktree" : "unmerged",
      `"${entry.name}" is ${dirty ? "dirty (uncommitted changes)" : "unmerged (commits the main checkout does not have)"}; pass force:true to discard it`,
    )
  }
  if (!branchOnly && existsSync(entry.path)) {
    /** Whether git itself still lists the recorded path as a worktree of the recorded repository. */
    const registered = worktreePaths(repo).some((path) => canonicalPath(path) === canonicalPath(entry.path))
    if (!registered) {
      throw new WorktreeError(
        "unregistered-worktree",
        `recorded path "${entry.path}" exists but git does not list it as a worktree of ${repo}; refusing to remove it`,
      )
    }
    /** git's failure text for the removal, or undefined. */
    const failure = removeWorktreePath(repo, entry.path, force)
    if (failure !== undefined) throw new WorktreeError("git-failed", `git worktree remove failed: ${failure}`)
  } else if (!branchOnly) {
    pruneForMutation(repo, index)
  }
  /** Whether the branch still exists after the directory went away. */
  const branchPresent = branchExists(repo, entry.branch)
  /** git's failure text for the branch deletion, or undefined. */
  const branchFailure = branchPresent ? deleteBranch(repo, entry.branch, force) : undefined
  entry.status = "removed"
  if (branchFailure === undefined) {
    delete entry.retired
    delete entry.branchPending
  } else {
    entry.branchPending = true
  }
  delete entry.retirementReason
  writeIndex(file, index)
  return {
    removed: true,
    name: entry.name,
    path: entry.path,
    branch: entry.branch,
    branchDeleted: branchPresent && branchFailure === undefined,
    ...(branchFailure === undefined ? {} : { branchError: branchFailure }),
  }
}

/**
 * The D2/D3 worktree of one team member: `<dir>/<teamId>/<memberSlug>` on `agent/<teamId>/<memberSlug>`.
 * IDEMPOTENT per `{teamId, member}`: an existing active record whose directory is present is returned
 * unchanged; a recorded directory that disappeared is dropped (after a prune) and re-created.
 * @param deps the call dependencies.
 * @param ref the owning team and member.
 * @returns the worktree path and branch, or undefined when it could not be created (never a throw).
 */
export function createForMember(deps: WorktreeDeps, ref: MemberRef): { path: string; branch: string } | undefined {
  /** The team segment used in the path and branch. */
  const teamSlug = slugify(ref.teamId)
  /** The member segment used in the path and branch. */
  const memberSlug = slugify(ref.member)
  /** The record key the contract fixes: the caller's own spelling of the pair. */
  const key = ref.teamId + "/" + ref.member
  /** The state file this call reads. */
  const file = indexFile(deps)
  /** Check reuse, reattach and creation against the same journal snapshot. */
  return withLock(file, () => {
    /** Member reattach is a mutation and must validate every journal in the index. */
    const index = mutationIndex(file)
    /** The nested layout shared with automatic retirement. */
    const name = teamSlug + "/" + memberSlug
    /** The canonical directory the plan may create. */
    const path = join(worktreeDir(deps), teamSlug, memberSlug)
    if (index.worktrees.some((row) => row.retiringGitDir !== undefined && matchesCreate(row, key, name, path))) throw pendingRetirement()
    /** A previously allocated active checkout, when there is one. */
    const existing = index.worktrees.find((candidate) => candidate.key === key && candidate.status === "active")
    if (existing !== undefined && existsSync(existing.path) && isGitManaged(existing)) {
      return { path: existing.path, branch: existing.branch }
    }
    /** A vanished registration may be pruned only in a contained repository. */
    const recoverRepo = existing === undefined ? undefined : repoTopLevel(existing.repo)
    if (recoverRepo !== undefined) assertRepoInWorkspace(deps, recoverRepo)
    /** Preserve the old base when it still resolves, without resetting the existing branch. */
    const recoveredBase = existing !== undefined && recoverRepo !== undefined && resolvesToCommit(recoverRepo, existing.base)
      ? existing.base : undefined
    /** Git preserves all commits on a reattached branch and refuses one checked out elsewhere. */
    const result = createEntry(deps, {
      name,
      path,
      branch: deps.config.branchPrefix + name,
      teamId: ref.teamId,
      member: ref.member,
      ...(recoverRepo === undefined ? {} : { recoverRepo }),
      ...(recoveredBase === undefined ? {} : { base: recoveredBase }),
      reattachBranch: existing !== undefined,
      ...(existing === undefined ? {} : { replaceKey: existing.key }),
    }, index)
    return { path: result.path, branch: result.branch }
  })
}

/**
 * The read-only lookup a compaction reseed uses (D8): where one member's worktree is, if it exists.
 * @param deps the call dependencies.
 * @param ref the owning team and member.
 * @returns the recorded path, or undefined (absent record, missing directory, or any read failure).
 */
export function cwdForMember(deps: WorktreeDeps, ref: MemberRef): string | undefined {
  try {
    /** The active record for this pair. */
    const entry = readIndex(indexFile(deps)).worktrees.find(
      (candidate) => candidate.key === ref.teamId + "/" + ref.member && candidate.status === "active",
    )
    // A cwd is handed out only while git still registers the directory as a worktree of its repo.
    return entry !== undefined && entry.retiringGitDir === undefined && existsSync(entry.path) && isGitManaged(entry) ? entry.path : undefined
  } catch {
    return undefined
  }
}

/**
 * Builds the `mpdWorktree` service the team and cellwork lanes consume. Both methods NEVER throw:
 * a failure degrades to `undefined`, and `createForMember` logs exactly ONE line naming the pair.
 * @param options the root resolver, the effective config and the row logger.
 * @returns the service object `ctx.provide("mpdWorktree", …)` publishes.
 */
export function createWorktreeService(options: WorktreeServiceOptions): MpdWorktreeService {
  /**
   * The call dependencies for one exec; the root is resolved PER CALL (a workspace can be re-pointed).
   * @param exec the tool exec handed to the service method.
   * @returns the dependencies the operation runs with.
   */
  const depsFor = (exec: unknown): WorktreeDeps => ({ root: options.rootOf(exec), config: options.config, log: options.log })
  return {
    retireTeamWorktrees: createRetirement(options.config, options.log),
    createForMember: (exec, ref) => {
      try {
        return createForMember(depsFor(exec), ref)
      } catch (error) {
        // ONE line, naming the pair and the fallback: a degraded spawn is never an error (D4).
        options.log(
          `[mpd-worktree] member worktree unavailable for ${ref?.teamId}/${ref?.member}: ${messageOf(error)} ` +
            "(the member spawns in the shared checkout)",
        )
        return undefined
      }
    },
    cwdForMember: (exec, ref) => {
      try {
        return cwdForMember(depsFor(exec), ref)
      } catch {
        return undefined
      }
    },
  }
}

