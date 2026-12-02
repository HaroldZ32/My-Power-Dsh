import { createHash, randomUUID } from "node:crypto"
import { copyFileSync, lstatSync, mkdirSync, readFileSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs"
import { basename, dirname, join } from "node:path"
import { branchRef, type GitResult } from "./git.ts"
import { canonicalPath } from "./paths.ts"
import { clearRetirementCache, releaseRetirementCache, retirementFiles } from "./retirement-files.ts"
import { backlink, directoryIdentity, isLinkedAdmin, ownsAdmin } from "./retirement-identity.ts"
import type { RetirementStage, WorktreeEntry } from "./store.ts"

/** Run isolated Git commands, with an alternate index only when removing tracked files. */
export type RetirementGit = (dir: string, args: string[], index?: string) => GitResult

/** Recovery uses the recorded private reservation, or the old fixed spelling for v1 intents. */
function stageDir(entry: WorktreeEntry): string {
  return join(dirname(entry.path), `.mpd-retire-${entry.retirementStage?.token ?? basename(entry.path)}`)
}

/** Read the stable Git index without updating it or trusting a substituted file. */
function indexHash(admin: string): string | undefined {
  /** Read the same index Git will consume on restore. */
  const file = join(admin, "index")
  /** Only an ordinary file can authorize reconstruction. */
  const stat = lstatSync(file, { throwIfNoEntry: false })
  return stat?.isFile() === true && stat.nlink === 1 ? createHash("sha256").update(readFileSync(file)).digest("hex") : undefined
}

/** Unlink only an auxiliary file of the expected type. */
function removeRegular(path: string): void {
  /** A symlink or shared inode is outside this operation's files. */
  const stat = lstatSync(path, { throwIfNoEntry: false })
  if (stat?.isFile() === true && stat.nlink === 1) unlinkSync(path)
}

/** Publish metadata atomically using a temporary file in the same private filesystem. */
function replacePointer(file: string, temp: string, contents: string): void {
  removeRegular(temp)
  writeFileSync(temp, contents, { flag: "wx", mode: 0o600 })
  renameSync(temp, file)
}

/** The temporary backlink name is unique to this intent and resides on the admin filesystem. */
function backlinkTemp(entry: WorktreeEntry, admin: string): string {
  return join(admin, `gitdir.mpd-retire-${entry.retirementStage?.token ?? "legacy"}`)
}

/** Rewrite only the recorded admin's backlink, even when that admin is on another filesystem. */
function setBacklink(entry: WorktreeEntry, admin: string, path: string): void {
  replacePointer(join(admin, "gitdir"), backlinkTemp(entry, admin), `${join(path, ".git")}\n`)
}

/** Drop only known stage auxiliaries without recursive directory deletion. */
function removeStageDir(dir: string): void {
  for (const name of ["tracked.index", "tracked.index.lock", "git-marker"]) removeRegular(join(dir, name))
  rmdirSync(dir)
}

/** Recheck protection and ancestry even when the checkout directory is already gone. */
function branchStillRetirable(git: RetirementGit, entry: WorktreeEntry, admin: string): boolean {
  /** Check HEAD directly in the saved admin. */
  const head = git(entry.repo, ["--git-dir", admin, "symbolic-ref", "--quiet", "HEAD"])
  return head.code === 0 && head.stdout.trimEnd() === branchRef(entry.branch)
    && !["locked", "index.lock", "MERGE_HEAD", "REBASE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "BISECT_START", "rebase-merge", "rebase-apply", "sequencer"].some((name) =>
      lstatSync(join(admin, name), { throwIfNoEntry: false }) !== undefined)
    && git(entry.repo, ["--git-dir", admin, "diff-index", "--cached", "--quiet", "HEAD", "--"]).code === 0
    && git(entry.repo, ["merge-base", "--is-ancestor", branchRef(entry.branch), "HEAD"]).code === 0
}

/** An existing Gitfile must be a regular file pointing to the exact saved admin. */
function matchesMarker(path: string, admin: string): boolean {
  /** Avoid following links or reading unrelated large files. */
  const state = lstatSync(path, { throwIfNoEntry: false })
  return state?.isFile() === true && state.nlink === 1 && state.size <= 65536
    && readFileSync(path, "utf8").trimEnd() === `gitdir: ${admin}`
}

/** Restore only missing tracked files from the preserved index, then put the exact checkout back. */
function restoreStage(git: RetirementGit, entry: WorktreeEntry, admin: string, staged: string): boolean {
  /** The marker may be absent if tracked removal finished before interruption. */
  const marker = join(staged, ".git")
  /** Relative or substituted pointers cannot redirect recovery to a different admin. */
  const state = lstatSync(marker, { throwIfNoEntry: false })
  if (state !== undefined && !matchesMarker(marker, admin)) return false
  /** Only the unchanged original index can fill gaps after tracked removal began. */
  const snapshot = entry.retirementStage?.indexHash
  if (entry.retirementStage === undefined && (state === undefined
    || lstatSync(join(dirname(staged), "tracked.index"), { throwIfNoEntry: false }) !== undefined)) return false
  if (snapshot !== undefined && (indexHash(admin) !== snapshot
    || lstatSync(join(admin, "index.lock"), { throwIfNoEntry: false }) !== undefined
    || lstatSync(join(dirname(staged), "tracked.index.lock"), { throwIfNoEntry: false }) !== undefined)) return false
  if (state === undefined) replacePointer(marker, join(dirname(staged), "git-marker"), `gitdir: ${admin}\n`)
  if (backlink(admin) !== marker) setBacklink(entry, admin, staged)
  if (snapshot !== undefined && git(staged, ["checkout-index", "--all", "--quiet"]).code !== 0) return false
  return git(entry.repo, ["worktree", "move", "--", staged, entry.path]).code === 0
}

/** Reconcile an interrupted stage while holding the process-owned index mutex. */
export function recoverStage(git: RetirementGit, entry: WorktreeEntry, common: string): string | undefined {
  /** The original index route remains unchanged while Git points to the private stage. */
  const admin = entry.retiringGitDir
  if (admin === undefined) return undefined
  /** The persisted intent distinguishes exact reservations from arbitrary matching names. */
  const intent = entry.retirementStage
  /** Git may have renamed the checkout before writing its backlink. */
  const dir = stageDir(entry)
  /** Both sides of the Git move can be recognized from this one private path. */
  const staged = join(dir, "checkout")
  if (dirname(admin) !== join(common, "worktrees") || canonicalPath(admin) !== admin || canonicalPath(dir) !== dir) return "retirement recovery has mismatched Git metadata"
  if (lstatSync(dir, { throwIfNoEntry: false }) === undefined) return undefined
  if (directoryIdentity(dir) === undefined) return "retirement reservation is not a directory"
  /** Even a dangling symlink counts as a conflict at either endpoint. */
  const publicExists = lstatSync(entry.path, { throwIfNoEntry: false }) !== undefined
  /** Directory existence is separate from its subsequently verified identity. */
  const stagedExists = lstatSync(staged, { throwIfNoEntry: false }) !== undefined
  if (publicExists && stagedExists) return `restore the retained checkout at ${staged}`
  if (lstatSync(admin, { throwIfNoEntry: false }) === undefined && !stagedExists) {
    removeStageDir(dir)
    return undefined
  }
  /** An old intent has no filesystem identity, so retain unless legacy creation evidence matches. */
  const checkout = stagedExists ? staged : publicExists ? entry.path : undefined
  if (!isLinkedAdmin(common, admin) || (intent === undefined ? !ownsAdmin(entry, common, admin, checkout)
    : directoryIdentity(admin) !== intent.admin || (entry.allocation !== undefined && !ownsAdmin(entry, common, admin)))) return "retirement recovery has mismatched Git metadata"
  /** Accept only either exact backlink from a move or an interrupted move. */
  const link = backlink(admin)
  if (link !== join(entry.path, ".git") && link !== join(staged, ".git")) return "retirement recovery has mismatched Git backlink"
  if (publicExists && !stagedExists && intent !== undefined && intent.checkout === undefined) {
    /** A directory reappearing at an initially missing path is never handed to Git removal. */
    const marker = join(entry.path, ".git")
    if (link === join(staged, ".git")) {
      if (canonicalPath(entry.path) !== entry.path || (lstatSync(marker, { throwIfNoEntry: false }) !== undefined
        && !matchesMarker(marker, admin))) return "checkout reappeared with different Git metadata"
      setBacklink(entry, admin, entry.path)
    }
  } else if (checkout !== undefined && (canonicalPath(checkout) !== checkout || directoryIdentity(checkout) === undefined
    || (intent !== undefined && directoryIdentity(checkout) !== intent.checkout))) return `restore the retained checkout at ${staged}`
  else if (stagedExists) {
    /** Only the known physical cache can contain this intent's abandoned producer lock. */
    const cache = join(staged, ".codegraph")
    if (intent?.cache !== undefined && directoryIdentity(cache) === intent.cache) releaseRetirementCache(cache, intent.token)
    if (!restoreStage(git, entry, admin, staged)) return `restore the retained checkout at ${staged}`
  } else if (link === join(staged, ".git")) {
    if (publicExists) {
      // A rollback may have moved the directory back before Git updated the backlink.
      setBacklink(entry, admin, entry.path)
    } else if (!branchStillRetirable(git, entry, admin)) {
      if (intent?.checkout !== undefined || intent === undefined) return `Git still registers the retirement stage at ${staged}`
      // A missing-checkout transaction has no staged files. Restore its registration for inspection.
      setBacklink(entry, admin, entry.path)
    } else if (git(entry.repo, ["worktree", "remove", "--", staged]).code !== 0) return `Git still registers the retirement stage at ${staged}`
  }
  removeRegular(backlinkTemp(entry, admin))
  removeStageDir(dir)
  return undefined
}

/** Clear the moved checkout by named files only, keeping a rollback route until rmdir succeeds. */
function emptyCheckout(git: RetirementGit, entry: WorktreeEntry, admin: string, staged: string, intent: RetirementStage, persist: () => void): string | undefined {
  /** Recheck the tracked inventory in the moved checkout, including late ignored files. */
  const tracks = git(staged, ["ls-files", "-v", "--stage", "-z"])
  if (tracks.code !== 0) return "Git index is unavailable after worktree move"
  /** Reject changes to a tracked cache marker before touching the untracked producer files. */
  const status = git(staged, ["status", "--porcelain=v1", "-z", "--ignore-submodules=none", "--untracked-files=no"])
  if (status.code !== 0 || status.stdout !== "") return "tracked files changed during retirement"
  /** The complete inventory authorizes every extra file before deleting any of it. */
  const inventory = retirementFiles(staged, tracks.stdout)
  if ("reason" in inventory) return inventory.reason
  if (inventory.files.length > 0) {
    /** Save the cache identity before acquiring the initializer's lock. */
    const cache = join(staged, ".codegraph")
    intent.cache = directoryIdentity(cache)
    if (intent.cache === undefined) return "CodeGraph changed during inspection"
    persist()
    if (!clearRetirementCache(cache, inventory.files, intent.token)) return "CodeGraph changed during inspection"
  }
  if (tracks.stdout !== "") {
    /** The alternate index leaves the original bytes available for rollback. */
    const alternate = join(dirname(staged), "tracked.index")
    intent.indexHash = indexHash(admin)
    if (intent.indexHash === undefined) return "Git index changed during retirement"
    persist()
    copyFileSync(join(admin, "index"), alternate)
    if (git(staged, ["rm", "-r", "-q", "--", "."], alternate).code !== 0) return "tracked files changed during retirement"
  }
  if (!branchStillRetirable(git, entry, admin)) return "Git registration or branch changed"
  unlinkSync(join(staged, ".git"))
  try { rmdirSync(staged) } catch { return "additional files appeared during retirement" }
  return undefined
}

/** Move an inspected checkout or its exact absent-path registration away from the public path. */
export function stageRetirement(git: RetirementGit, entry: WorktreeEntry, admin: string, persist: () => void, missing: boolean = false): string | undefined {
  /** The physical checkout identity follows its directory through either move. */
  const checkout = directoryIdentity(entry.path)
  /** Git admin stays in place until removal; a different inode cannot inherit the journal. */
  const identity = directoryIdentity(admin)
  if (identity === undefined || (checkout === undefined) !== missing || backlink(admin) !== join(entry.path, ".git")) return "Git registration or branch changed"
  if (missing && !branchStillRetirable(git, entry, admin)) return "Git registration has a changed branch or staged data"
  /** The caller has already proved this direct linked admin belongs to the repository. */
  const common = dirname(dirname(admin))
  /** Persist a new private reservation before any filesystem mutation. */
  const intent: RetirementStage = { token: randomUUID(), admin: identity, ...(checkout === undefined ? {} : { checkout }) }
  entry.retiringGitDir = admin
  entry.retirementStage = intent
  persist()
  /** Git removal can reach only the absent child inside this private reservation. */
  const dir = stageDir(entry)
  /** The registration always targets the same literal child after leaving the public path. */
  const staged = join(dir, "checkout")
  mkdirSync(dir, { mode: 0o700 })
  try {
    if (missing) {
      if (lstatSync(entry.path, { throwIfNoEntry: false }) !== undefined) return "checkout reappeared during retirement"
      setBacklink(entry, admin, staged)
    } else {
      if (git(entry.repo, ["worktree", "move", "--", entry.path, staged]).code !== 0) return "Git refused to stage this checkout"
      if (directoryIdentity(staged) !== checkout || backlink(admin) !== join(staged, ".git") || !branchStillRetirable(git, entry, admin)) return "Git registration or branch changed"
      /** Keep the stage recoverable until its checkout has been emptied. */
      const refusal = emptyCheckout(git, entry, admin, staged, intent, persist)
      if (refusal !== undefined) return refusal
    }
    if (!branchStillRetirable(git, entry, admin)) return "Git registration or branch changed"
    if (missing && lstatSync(entry.path, { throwIfNoEntry: false }) !== undefined) return "checkout reappeared during retirement"
    return git(entry.repo, ["worktree", "remove", "--", staged]).code === 0 ? undefined : "Git refused to remove the empty staged registration"
  } finally {
    /** Never clear the intent if rollback or Git removal remains unresolved. */
    const recovery = recoverStage(git, entry, common)
    if (recovery !== undefined) throw new Error(recovery)
    delete entry.retiringGitDir
    delete entry.retirementStage
    persist()
  }
}
