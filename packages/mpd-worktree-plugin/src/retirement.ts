import { lstatSync, realpathSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { setImmediate } from "node:timers/promises"
import type { ResolvedConfig } from "./config.ts"
import { branchRef, runGit, type GitResult } from "./git.ts"
import { canonicalPath, isUnderRoot, slugify } from "./paths.ts"
import { retirementFiles } from "./retirement-files.ts"
import { backlink, isLinkedAdmin, matchesMarker, ownsAdmin } from "./retirement-identity.ts"
import { recoverStage, stageRetirement, type RetirementGit } from "./retirement-stage.ts"
import { readRetirementIndex, withLock, writeIndex, type WorktreeEntry } from "./store.ts"

/** The team plane authorizes each exact indexed member before any checkout work starts. */
export interface RetirementRequest {
  /** The actual workspace whose index the caller is authorized to reconcile. */
  readonly workspace: string
  /** Explicit ends prioritize their own indexed worktrees. */
  readonly teamId?: string
  /** A cheap normal-use trigger may wait for the next reconciliation window. */
  readonly periodic?: boolean
  /** Positive retirement authority or the stable reason a checkout must remain. */
  readonly decision: (ref: { teamId: string; member: string }, path: string) => Promise<string | (() => Promise<void>)>
}

/** Maximum historical candidates one passive pass inspects, regardless of workspace history. */
const BATCH = 8

/** Minimum spacing for opportunistic lookups from a busy captain's session. */
const INTERVAL_MS = 30_000

/** Inventory output is bounded while allowing substantially more than 40,000 tracked paths. */
const GIT_INVENTORY_BYTES = 32 * 1024 * 1024

/** Repo-control variables must not redirect a safety check or a cleanup to another checkout. */
const GIT_LOCAL_ENV = ["GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_COMMON_DIR", "GIT_DIR", "GIT_GRAFT_FILE", "GIT_IMPLICIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_NAMESPACE", "GIT_NO_REPLACE_OBJECTS", "GIT_OBJECT_DIRECTORY", "GIT_PREFIX", "GIT_QUARANTINE_PATH", "GIT_REPLACE_REF_BASE", "GIT_SHALLOW_FILE", "GIT_WORK_TREE"]

/** Read Git state with consistent repository, index and status semantics. */
function git(dir: string, ...args: string[]): GitResult {
  return runRetirementGit(dir, args)
}

/** Do not inherit an alternate Git index except for explicitly staged tracked-file removal. */
const runRetirementGit: RetirementGit = (dir: string, args: string[], index?: string, input?: string): GitResult => {
  /** Preserve PATH while making repository selection depend only on `git -C`. */
  const env: NodeJS.ProcessEnv = { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" }
  for (const key of GIT_LOCAL_ENV) if (key !== "GIT_NO_REPLACE_OBJECTS") delete env[key]
  if (index !== undefined) env.GIT_INDEX_FILE = index
  return runGit(dir, ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.untrackedCache=false", ...args], 10_000, env, GIT_INVENTORY_BYTES, input)
}

/** One entry selected from the index, with both halves of its team ownership established. */
type TeamTree = WorktreeEntry & { teamId: string; member: string }

/** Manual rows have a flat name/path, even if they carry optional team/member labels. */
export function teamTree(entry: WorktreeEntry): entry is TeamTree {
  return entry.status !== "removed" && entry.branchPending !== true && !!entry.teamId && !!entry.member
    && entry.teamId !== "manual" && entry.key === `${entry.teamId}/${entry.member}`
    && entry.name === `${slugify(entry.teamId)}/${slugify(entry.member)}`
}

/** Verify the literal, canonical layout before rollback or new retirement can touch Git. */
export function layoutReason(root: string, dir: string, entry: TeamTree): string | undefined {
  if (entry.path !== join(dir, entry.name) || !isUnderRoot(root, entry.path) || canonicalPath(entry.path) !== entry.path
    || !isUnderRoot(root, entry.repo) || realpathSync(entry.repo) !== entry.repo || isUnderRoot(entry.path, entry.repo)) {
    return "index path or repository does not match the MPD worktree layout"
  }
  /** Check the team directory as well, including dangling symlinks that realpath cannot follow. */
  if (lstatSync(dirname(entry.path), { throwIfNoEntry: false })?.isSymbolicLink() === true) return "worktree path has a symlinked parent"
  return undefined
}

/** Current config governs new retirement and explicit adoption. */
export function policyReason(entry: TeamTree, config: ResolvedConfig): string | undefined {
  if (config.protectedBranches.includes(entry.branch)) return "branch is protected"
  if (entry.branch !== config.branchPrefix + entry.name) return "index branch does not match the MPD worktree layout"
  return undefined
}

/** Identify the canonical Git common directory of the recorded repository. */
export function commonDirectory(repo: string): string | undefined {
  /** Calling Git from a moved subdirectory must not select a different source checkout. */
  const source = git(repo, "rev-parse", "--path-format=absolute", "--show-toplevel", "--git-common-dir")
  /** The common directory may be shared by linked source checkouts. */
  const [top, common] = source.stdout.trimEnd().split("\n")
  return source.code === 0 && top === repo && common && realpathSync(common) === common ? common : undefined
}

/** Confirm the live checkout's branch and both pointers before using its administrative directory. */
export function linkedCheckoutAdmin(entry: WorktreeEntry, common: string): string | undefined {
  /** Each value identifies a separate part of the registration. */
  const linked = git(entry.path, "rev-parse", "--path-format=absolute", "--show-toplevel", "--git-common-dir", "--absolute-git-dir")
  /** Use Git's actual root and admin, paired with the raw files at the two exact paths. */
  const [top, linkedCommon, admin] = linked.stdout.trimEnd().split("\n")
  if (linked.code !== 0 || top !== entry.path || linkedCommon !== common || !admin || !isLinkedAdmin(common, admin)) return undefined
  return matchesMarker(entry.path, admin) && backlink(admin) === join(entry.path, ".git")
    && git(entry.path, "symbolic-ref", "--quiet", "HEAD").stdout.trim() === branchRef(entry.branch) ? admin : undefined
}

/** Roll back any authenticated prior intent before considering a new retirement. */
function retireCheckout(entry: TeamTree, config: ResolvedConfig, persist: () => void): string | undefined {
  /** Locate the one common directory permitted to own this registration. */
  const common = commonDirectory(entry.repo)
  if (common === undefined) return "Git common directory is unavailable"
  if (entry.retiringGitDir !== undefined) {
    /** A worktree can be protected after an interruption, so rollback precedes today's policy. */
    const recovery = recoverStage(runRetirementGit, entry, common, persist)
    if (recovery !== undefined) return recovery
    delete entry.retiringGitDir
    delete entry.retirementStage
    persist()
  }
  /** Branch protection and prefix changes govern fresh deletion only. */
  const policy = policyReason(entry, config)
  if (policy !== undefined) return policy
  /** Git's NUL-delimited worktree inventory carries the branch, SHA, lock and prunable fields. */
  const listed = git(entry.repo, "worktree", "list", "--porcelain", "-z")
  if (listed.code !== 0) return "Git repository or registration is unavailable"
  /** The porcelain primary row cannot be retired even if an index row for it exists. */
  const registrations = listed.stdout.split("\0\0").filter(Boolean).map((row) => row.split("\0"))
  /** The actual checkout target may be missing, but must not be an alias, ordinary file or symlink. */
  const pathState = lstatSync(entry.path, { throwIfNoEntry: false })
  /** Only the precise recorded checkout and branch are accepted, never an alternate registration. */
  const target = `worktree ${entry.path}`
  /** The fully qualified branch prevents tag/ref ambiguity. */
  const ref = branchRef(entry.branch)
  /** Identify the exact path and any unexpected checkout of the recorded branch. */
  const matching = registrations.filter((row) => row[0] === target || row.includes(`branch ${ref}`))
  /** A missing path that Git already unregistered can still converge the local index. */
  const row = matching[0]
  if (matching.length > 1 || row === registrations[0] || (row !== undefined && (row[0] !== target || !row.includes(`branch ${ref}`)))
    || (pathState !== undefined && (!pathState.isDirectory() || row === undefined))) return "Git registration or branch changed"
  if (row?.some((field) => field === "locked" || field.startsWith("locked "))) return "Git worktree is locked"
  if (pathState !== undefined && row?.some((field) => field.startsWith("prunable "))) return "Git registration or branch changed"
  /** Prove the recorded branch still exists and has no commits beyond the recorded repository's HEAD. */
  const tip = git(entry.repo, "rev-parse", "--verify", ref)
  if (tip.code !== 0 || (row !== undefined && !row.includes(`HEAD ${tip.stdout.trim()}`))) return "Git branch tip is unavailable or changed"
  /** Exit 1 means a known unmerged branch; other failures are indeterminate. */
  const ancestor = git(entry.repo, "merge-base", "--is-ancestor", tip.stdout.trim(), "HEAD").code
  if (ancestor !== 0) return ancestor === 1 ? "branch has unmerged commits" : "Git ancestry is unavailable"
  if (pathState !== undefined) {
    /** Only the exact two-way registration on this branch may proceed to ownership checks. */
    const admin = linkedCheckoutAdmin(entry, common)
    if (admin === undefined) return "Git registration or branch changed"
    if (!ownsAdmin(entry, common, admin)) return "Git allocation ownership cannot be proved"
    if (["index.lock", "MERGE_HEAD", "REBASE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "BISECT_START", "rebase-merge", "rebase-apply", "sequencer"].some((name) =>
      lstatSync(join(admin, name), { throwIfNoEntry: false }) !== undefined)) return "Git operation is still in progress"
    /** Track state is a separate proof from the filesystem inventory, which sees ignored files. */
    const status = git(entry.path, "status", "--porcelain=v1", "-z", "--ignore-submodules=none", "--untracked-files=no")
    if (status.code !== 0 || status.stdout !== "") return status.code === 0 ? "tracked changes exist" : "Git status is unavailable"
    /** A complete tracked inventory also catches flags that can hide work from Git status. */
    const tracked = git(entry.path, "ls-files", "-v", "--stage", "-z")
    if (tracked.code !== 0) return "Git index is unavailable"
    /** Check every extra name before modifying even rebuildable cache files. */
    const verdict = retirementFiles(entry.path, tracked.stdout)
    if ("reason" in verdict) return verdict.reason
    return stageRetirement(runRetirementGit, entry, admin, persist)
  }
  if (row === undefined) return undefined
  /** A missing public path cannot be handed to Git's potentially recursive remove operation. */
  const admin = entry.allocation?.admin
  if (admin === undefined || !ownsAdmin(entry, common, admin) || backlink(admin) !== join(entry.path, ".git")) return "Git allocation ownership cannot be proved"
  return stageRetirement(runRetirementGit, entry, admin, persist, true)
}

/** Build the optional service with a cheap per-workspace throttle before any index or Git read. */
export function createRetirement(config: ResolvedConfig, log: (line: string) => void): (request: RetirementRequest) => Promise<void> {
  /** Next eligible periodic read per workspace served by this process. */
  const nextPass = new Map<string, number>()
  /** Avoid overlapping this process's own lease acquisitions for the same index. */
  const active = new Set<string>()
  /** Avoid repeating an unchanged index-level failure across back-to-back operations. */
  const indexFailures = new Set<string>()
  return async (request): Promise<void> => {
    /** All filesystem paths are constructed from the supplied workspace and configured index root. */
    const workspace = resolve(request.workspace)
    /** Periodic reconciliation is optional housekeeping and runs off the dispatch path. */
    const now = Date.now()
    if (active.has(workspace) || (request.periodic === true && now < (nextPass.get(workspace) ?? 0))) return
    nextPass.set(workspace, now + INTERVAL_MS)
    active.add(workspace)
    try {
      /** Canonicalize only once the periodic pass is due. */
      const root = realpathSync(workspace)
      /** Refuse symlinked or outside-workspace index roots before attempting a lock. */
      const dir = resolve(root, config.dir ?? ".mpd/worktrees")
      /** The only index from which checkout ownership can be inferred. */
      const file = join(dir, "index.json")
      if (canonicalPath(dir) !== dir || dir === root || !isUnderRoot(root, dir)) return
      /** Preserve absent indexes, and do not write through substituted index paths. */
      const indexStat = lstatSync(file, { throwIfNoEntry: false })
      if (!indexStat?.isFile() || indexStat.nlink !== 1) return
      /** A partial or future-version index must remain byte-identical. */
      const snapshot = readRetirementIndex(file)
      if (snapshot === undefined) return
      /** The bounded historical walk rotates past retained entries, including after restart. */
      const candidates = snapshot.worktrees.filter(teamTree).filter((row) => request.teamId === undefined || request.teamId === row.teamId)
      candidates.sort((left, right) => left.key < right.key ? -1 : left.key > right.key ? 1 : 0)
      /** On wraparound, resume at the start of the same ordered index. */
      const start = request.teamId !== undefined ? 0 : Math.max(0, candidates.findIndex((row) => row.key > (snapshot.retirementCursor ?? "")))
      /** Keep historical and repeated work bounded. A direct end prioritizes its team. */
      const batch = [...candidates.slice(start), ...candidates.slice(0, start)].slice(0, request.teamId === undefined ? BATCH : config.max)
      /** Reasons are persisted before they are logged, so restart does not repeat them. */
      const notices: string[] = []
      /** Count retired checkouts without emitting one success line per member. */
      let retired = 0
      for (const candidate of batch) {
        // A large checkout can take several Git invocations; let the host service other work between seats.
        await setImmediate()
        /** Ignore half-built rows and obtain the child lease before locking the index for Git work. */
        const grant = await request.decision(candidate, candidate.path)
        try {
          if (grant === "skip" && (request.teamId !== undefined || candidates.length <= BATCH)) continue
          withLock(file, () => {
            /** Revalidate after waiting for a host lease; another process may have replaced the row. */
            const index = readRetirementIndex(file)
            if (index === undefined) return
            /** An unchanged ownership row can be acted on under this index lock. */
            const entry = index.worktrees.find((row) => row.key === candidate.key && row.path === candidate.path
              && row.createdAt === candidate.createdAt && row.repo === candidate.repo && row.branch === candidate.branch
              && row.allocation?.token === candidate.allocation?.token && row.retirementStage?.token === candidate.retirementStage?.token)
            if (entry === undefined || !teamTree(entry)) return
            /** Advance past the last attempted row even if it remained untouched. */
            const advance = request.teamId === undefined && candidates.length > BATCH && index.retirementCursor !== entry.key
            if (advance) index.retirementCursor = entry.key
            if (grant === "skip") { if (advance) writeIndex(file, index); return }
            /** A guard failure that does not invalidate sibling records. */
            let reason = typeof grant === "function" ? undefined : grant
            if (reason === undefined) {
              try {
                reason = index.worktrees.some((row) => row !== entry && row.status !== "removed" && (row.key === entry.key || row.path === entry.path))
                  ? "index has conflicting ownership" : layoutReason(root, dir, entry) ?? retireCheckout(entry, config, () => writeIndex(file, index))
              } catch (error) {
                reason = error instanceof Error && error.message.startsWith("restore the retained checkout at ") ? error.message : "checkout or cache state is unavailable"
              }
            }
            if (reason === undefined) {
              entry.status = "removed"
              entry.retired = true
              delete entry.retirementReason
              delete entry.retiringGitDir
              delete entry.retirementStage
              writeIndex(file, index)
              retired += 1
            } else if (entry.retirementReason !== reason) {
              entry.retirementReason = reason
              writeIndex(file, index)
              notices.push(`${JSON.stringify(entry.key)} (${reason})`)
            } else if (advance) writeIndex(file, index)
          }, true)
        } finally {
          if (typeof grant === "function") await grant()
        }
      }
      if (retired > 0 || notices.length > 0) {
        log(`[mpd-worktree] retired ${retired} team checkout(s), kept branch tips${notices.length === 0 ? "" : `; retained ${notices.slice(0, BATCH).join(", ")}${notices.length > BATCH ? ` and ${notices.length - BATCH} more` : ""}`}`)
      }
      indexFailures.delete(workspace)
    } catch (error) {
      if (!indexFailures.has(workspace)) {
        indexFailures.add(workspace)
        log(`[mpd-worktree] team checkout retirement deferred: ${error instanceof Error ? error.name : "index unavailable"}`)
      }
    } finally {
      active.delete(workspace)
    }
  }
}
