import { createHash, randomUUID } from "node:crypto"
import { constants, copyFileSync, lstatSync, mkdirSync, opendirSync, readFileSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs"
import { basename, dirname, join } from "node:path"
import { branchRef, type GitResult } from "./git.ts"
import { canonicalPath } from "./paths.ts"
import { clearRetirementCache, releaseRetirementCache, retirementFiles } from "./retirement-files.ts"
import { backlink, directoryIdentity, isLinkedAdmin, matchesMarker, ownsAdmin, recoverableMarker, tornBacklink } from "./retirement-identity.ts"
import type { RetirementStage, WorktreeEntry } from "./store.ts"

/** Run isolated Git commands, with an alternate index only when removing tracked files. */
export type RetirementGit = (dir: string, args: string[], index?: string, input?: string) => GitResult

/** Recovery uses the recorded private reservation, or the old fixed spelling for v1 intents. */
function stageDir(entry: WorktreeEntry): string {
  return join(dirname(entry.path), `.mpd-retire-${entry.retirementStage?.token ?? basename(entry.path)}`)
}

/** In-memory proof for the fresh reservation and its own reaped Git child, scoped to this attempt. */
interface StageRun {
  /** Identity recorded immediately after the private directory was created. */
  readonly reservation: string | undefined
  /** Identity of the regular lock first observed after the child was reaped. */
  reapedLock?: string
}

/** Prove the reservation gives only this account access to the alternate-index path. */
function privateReservation(dir: string): string | undefined {
  /** Avoid following symlinks and decline when the owner or permissions cannot be proved. */
  const stat = lstatSync(dir, { throwIfNoEntry: false })
  if (!stat?.isDirectory() || stat.uid !== process.getuid?.() || (stat.mode & 0o777) !== 0o700) return undefined
  return directoryIdentity(dir)
}

/** Identify a single plain lock file in the authenticated private reservation. */
function regularLockIdentity(path: string): string | undefined {
  /** An aliased lock is never eligible for orphan recovery. */
  const stat = lstatSync(path, { bigint: true, throwIfNoEntry: false })
  return stat?.isFile() === true && stat.nlink === 1n ? `${stat.dev}:${stat.ino}:${stat.birthtimeNs}` : undefined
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
  for (const name of ["tracked.index", "git-marker"]) removeRegular(join(dir, name))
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

/** Restore a Gitfile only when the caller has authenticated its checkout. */
function repairMarker(path: string, other: string, dir: string, admin: string, allowMissing: boolean): boolean {
  if (matchesMarker(path, admin)) return true
  /** A missing Gitfile can remain after the intent removed it from the staged checkout. */
  const marker = join(path, ".git")
  if (!(allowMissing && lstatSync(marker, { throwIfNoEntry: false }) === undefined) && !recoverableMarker(path, other, admin)) return false
  replacePointer(marker, join(dir, "git-marker"), `gitdir: ${admin}\n`)
  return true
}

/** Treat a surviving file or symlink ancestor as data to preserve, never follow it during restore. */
function pathNeedsRestore(root: string, path: string): boolean {
  /** Git's index paths are relative and can have missing parents after removal. */
  const parts = path.split("/")
  if (parts.some((part) => part === "" || part === "." || part === "..") || path.includes("\ufffd")) throw new Error("unreadable tracked path in retirement index")
  /** Walk towards the tracked file, using lstat for each component. */
  let current = root
  for (const part of parts) {
    current = join(current, part)
    /** Any surviving non-directory stops traversal, including at the tracked path itself. */
    const state = lstatSync(current, { throwIfNoEntry: false })
    if (state === undefined) return true
    if (!state.isDirectory()) return false
  }
  return false
}

/** Fill only gaps in the saved index, preserving all surviving bytes and path types. */
function restoreMissing(git: RetirementGit, staged: string): boolean {
  /** NUL-delimited inventory preserves every Git filename supported by the retirement scanner. */
  const tracks = git(staged, ["ls-files", "-z"])
  if (tracks.code !== 0) return false
  /** Batch the missing paths over stdin without forcing replacements. */
  const missing = tracks.stdout.split("\0").filter((path) => path !== "" && pathNeedsRestore(staged, path))
  return missing.length === 0 || git(staged, ["checkout-index", "--quiet", "-z", "--stdin"], undefined, missing.join("\0") + "\0").code === 0
    || !missing.some((path) => pathNeedsRestore(staged, path))
}

/** Restore only missing tracked files from the preserved index, then put the exact checkout back. */
function restoreStage(git: RetirementGit, entry: WorktreeEntry, admin: string, staged: string, run?: StageRun): boolean {
  /** Only the unchanged original index can fill gaps after tracked removal began. */
  const snapshot = entry.retirementStage?.indexHash
  /** Old intents cannot establish ownership of an alternate index or a damaged marker. */
  const dir = dirname(staged)
  if (entry.retirementStage === undefined && (!matchesMarker(staged, admin)
    || lstatSync(join(dir, "tracked.index"), { throwIfNoEntry: false }) !== undefined)) return false
  if (lstatSync(join(admin, "index.lock"), { throwIfNoEntry: false }) !== undefined
    || (snapshot !== undefined && indexHash(admin) !== snapshot)) return false
  /** Only this synchronous attempt can vouch for a reaped Git writing in the fresh reservation. */
  const lock = join(dir, "tracked.index.lock")
  if (lstatSync(lock, { throwIfNoEntry: false }) !== undefined) {
    if (snapshot === undefined || run?.reapedLock === undefined || run.reservation !== privateReservation(dir)
      || run.reapedLock !== regularLockIdentity(lock)) return false
    unlinkSync(lock)
  }
  if (!repairMarker(staged, entry.path, dir, admin, snapshot !== undefined)) return false
  /** Only the known physical cache can contain this intent's abandoned producer lock. */
  const cache = join(staged, ".codegraph")
  /** The stage journal, when present, carries both cache identity and lock ownership. */
  const intent = entry.retirementStage
  if (intent?.cache !== undefined && directoryIdentity(cache) === intent.cache) releaseRetirementCache(cache, intent.token)
  if (backlink(admin) !== join(staged, ".git")) setBacklink(entry, admin, staged)
  if (snapshot !== undefined && !restoreMissing(git, staged)) return false
  return git(entry.repo, ["worktree", "move", "--", staged, entry.path]).code === 0
}

/** A preparation must be empty, and probing it only requires inspecting the first directory entry. */
function emptyDirectoryIdentity(path: string): string | undefined {
  /** Do not open a symlink or other unexpected object. */
  const identity = directoryIdentity(path)
  if (identity === undefined) return undefined
  /** Only the presence of an entry matters, regardless of the directory's size. */
  const contents = opendirSync(path)
  try {
    return contents.readSync() === null ? identity : undefined
  } finally {
    contents.closeSync()
  }
}

/** Prepare a replacement checkout privately and promote only the journaled directory. */
function rebuildStage(git: RetirementGit, entry: WorktreeEntry, intent: RetirementStage, admin: string, staged: string, prepared: string, persist: () => void): boolean {
  /** Recheck the same private reservation before promoting across the journal write. */
  const reservation = privateReservation(dirname(staged))
  if (reservation === undefined || intent.indexHash === undefined || indexHash(admin) !== intent.indexHash
    || lstatSync(join(admin, "index.lock"), { throwIfNoEntry: false }) !== undefined) return false
  /** The saved index must still belong to the expected worktree branch. */
  const head = git(entry.repo, ["--git-dir", admin, "symbolic-ref", "--quiet", "HEAD"])
  if (head.code !== 0 || head.stdout.trimEnd() !== branchRef(entry.branch)) return false
  if (lstatSync(entry.path, { throwIfNoEntry: false }) !== undefined) return false
  if (intent.recoveryCheckout === undefined) {
    if (lstatSync(prepared, { throwIfNoEntry: false }) !== undefined) {
      // A stop before the journal can leave only an empty private directory at this reserved name.
      if (emptyDirectoryIdentity(prepared) === undefined) return false
      rmdirSync(prepared)
    }
    mkdirSync(prepared)
    /** Persist the planned promotion while retaining the original checkout identity. */
    const recovered = emptyDirectoryIdentity(prepared)
    if (recovered === undefined) return false
    intent.recoveryCheckout = recovered
    persist()
  }
  if (privateReservation(dirname(staged)) !== reservation || emptyDirectoryIdentity(prepared) !== intent.recoveryCheckout
    || lstatSync(staged, { throwIfNoEntry: false }) !== undefined
    || lstatSync(entry.path, { throwIfNoEntry: false }) !== undefined) return false
  renameSync(prepared, staged)
  return true
}

/** Reconcile an interrupted stage while holding the process-owned index mutex. */
export function recoverStage(git: RetirementGit, entry: WorktreeEntry, common: string, persist: () => void, run?: StageRun): string | undefined {
  /** The original index route remains unchanged while Git points to the private stage. */
  const admin = entry.retiringGitDir
  if (admin === undefined) return undefined
  /** The persisted intent distinguishes exact reservations from arbitrary matching names. */
  const intent = entry.retirementStage
  /** Git may have renamed the checkout before writing its backlink. */
  const dir = stageDir(entry)
  /** Both sides of the Git move can be recognized from this one private path. */
  const staged = join(dir, "checkout")
  /** The preparation slot is used only when neither endpoint contains the checkout. */
  const prepared = join(dir, "recovery-checkout")
  if (dirname(admin) !== join(common, "worktrees") || canonicalPath(admin) !== admin || canonicalPath(dir) !== dir) return "retirement recovery has mismatched Git metadata"
  if (lstatSync(dir, { throwIfNoEntry: false }) === undefined) {
    if (intent?.checkout !== undefined && lstatSync(entry.path, { throwIfNoEntry: false }) === undefined
      && lstatSync(admin, { throwIfNoEntry: false }) !== undefined) {
      return `restore the retained checkout at ${staged}: private reservation is missing`
    }
    return undefined
  }
  if (directoryIdentity(dir) === undefined) return "retirement reservation is not a directory"
  /** Even a dangling symlink counts as a conflict at either endpoint. */
  const publicExists = lstatSync(entry.path, { throwIfNoEntry: false }) !== undefined
  /** Directory existence is separate from its subsequently verified identity. */
  const stagedExists = lstatSync(staged, { throwIfNoEntry: false }) !== undefined
  /** Recovery reports the exact lock path for an operator who can prove the writer has stopped. */
  const privateLock = join(dir, "tracked.index.lock")
  /** Keep the stage and its journal whenever the private lock has no usable owner proof. */
  const privateLockRefusal = `restore the retained checkout at ${staged}: unresolved private Git index lock at ${privateLock}`
  if (publicExists && stagedExists) return `restore the retained checkout at ${staged}`
  if (!stagedExists && lstatSync(privateLock, { throwIfNoEntry: false }) !== undefined) return privateLockRefusal
  /** A preparation can be reconciled only with its original registration and both endpoints absent. */
  const adminExists = lstatSync(admin, { throwIfNoEntry: false }) !== undefined
  if ((publicExists || stagedExists || !adminExists || intent?.checkout === undefined)
    && lstatSync(prepared, { throwIfNoEntry: false }) !== undefined) return `restore the retained checkout at ${prepared}`
  if (!adminExists && !stagedExists) {
    removeStageDir(dir)
    return undefined
  }
  /** A current intent records the inode before a move, even for a pre-token allocation. */
  const checkout = stagedExists ? staged : publicExists ? entry.path : undefined
  if (!isLinkedAdmin(common, admin) || (intent === undefined ? !ownsAdmin(entry, common, admin)
    : directoryIdentity(admin) !== intent.admin || (entry.allocation != null && !ownsAdmin(entry, common, admin)))) return "retirement recovery has mismatched Git metadata"
  /** Check both physical endpoints before allowing either pointer to be repaired. */
  const checkoutMatches = checkout !== undefined && canonicalPath(checkout) === checkout && directoryIdentity(checkout) !== undefined
    && (intent === undefined || directoryIdentity(checkout) === (intent.recoveryCheckout ?? intent.checkout))
  /** The two literal backlinks expected for this journal. */
  const publicMarker = join(entry.path, ".git")
  /** A known staged identity can distinguish a torn pointer from a foreign registration. */
  const stagedMarker = join(staged, ".git")
  /** A torn link is repairable only with pre-move identity for a checkout proved here. */
  const link = backlink(admin)
  if (link !== publicMarker && link !== stagedMarker && !(intent !== undefined && checkoutMatches
    && tornBacklink(admin, publicMarker, stagedMarker))) return "retirement recovery has mismatched Git backlink"
  if (!publicExists && !stagedExists && intent?.checkout !== undefined) {
    if (!rebuildStage(git, entry, intent, admin, staged, prepared, persist)) return `restore the retained checkout at ${staged}: original Git index or private reservation cannot be verified`
    return recoverStage(git, entry, common, persist, run)
  }
  if (publicExists && !stagedExists && intent !== undefined && intent.checkout === undefined) {
    // Roll back the registration for an initially absent checkout, preserving anything that reappeared.
    if (link === stagedMarker) {
      if (canonicalPath(entry.path) !== entry.path || (lstatSync(publicMarker, { throwIfNoEntry: false }) !== undefined
        && !matchesMarker(entry.path, admin))) return "checkout reappeared with different Git metadata"
      setBacklink(entry, admin, entry.path)
    }
  } else if (checkout !== undefined && !checkoutMatches) return `restore the retained checkout at ${staged}`
  else if (stagedExists) {
    if (!restoreStage(git, entry, admin, staged, run)) {
      return lstatSync(privateLock, { throwIfNoEntry: false }) === undefined
        ? `restore the retained checkout at ${staged}` : privateLockRefusal
    }
  } else {
    // Rollback never removes a registration. A new retirement attempt must apply current policy.
    if (publicExists && !matchesMarker(entry.path, admin)
      && (intent === undefined || !repairMarker(entry.path, staged, dir, admin, false))) return "retirement recovery has mismatched Gitfile"
    if (link !== publicMarker) setBacklink(entry, admin, entry.path)
  }
  removeRegular(backlinkTemp(entry, admin))
  removeStageDir(dir)
  return undefined
}

/** Clear the moved checkout by named files only, keeping a rollback route until rmdir succeeds. */
function emptyCheckout(git: RetirementGit, entry: WorktreeEntry, admin: string, staged: string, intent: RetirementStage, persist: () => void, run: StageRun): string | undefined {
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
  // Record the original index before removing the staged directory, including an empty checkout.
  intent.indexHash = indexHash(admin)
  if (intent.indexHash === undefined) return "Git index changed during retirement"
  persist()
  if (tracks.stdout !== "") {
    /** The alternate index leaves the original bytes available for rollback. */
    const alternate = join(dirname(staged), "tracked.index")
    copyFileSync(join(admin, "index"), alternate, constants.COPYFILE_EXCL)
    /** Existing locks cannot be attributed to the child about to run. */
    const lock = `${alternate}.lock`
    if (lstatSync(lock, { throwIfNoEntry: false }) !== undefined) return "private Git index lock already exists"
    /** Git is the exclusive alternate-index writer in this reservation under the retirement mutex. */
    const ownsReservation = run.reservation !== undefined && run.reservation === privateReservation(dirname(staged))
    /** Only a completed wait on this invocation can attest to an orphaned lock. */
    const result = git(staged, ["rm", "-r", "-q", "--", "."], alternate)
    if (result.reapedSignal !== undefined && ownsReservation && run.reservation === privateReservation(dirname(staged))) {
      run.reapedLock = regularLockIdentity(lock)
    }
    if (result.code !== 0) return "tracked files changed during retirement"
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
  /** Capture the freshly created reservation before giving its path to Git. */
  const run: StageRun = { reservation: privateReservation(dir) }
  try {
    if (missing) {
      if (lstatSync(entry.path, { throwIfNoEntry: false }) !== undefined) return "checkout reappeared during retirement"
      setBacklink(entry, admin, staged)
    } else {
      if (git(entry.repo, ["worktree", "move", "--", entry.path, staged]).code !== 0) return "Git refused to stage this checkout"
      if (directoryIdentity(staged) !== checkout || !matchesMarker(staged, admin) || backlink(admin) !== join(staged, ".git") || !branchStillRetirable(git, entry, admin)) return "Git registration or branch changed"
      /** Keep the stage recoverable until its checkout has been emptied. */
      const refusal = emptyCheckout(git, entry, admin, staged, intent, persist, run)
      if (refusal !== undefined) return refusal
    }
    if (!branchStillRetirable(git, entry, admin)) return "Git registration or branch changed"
    if (missing && lstatSync(entry.path, { throwIfNoEntry: false }) !== undefined) return "checkout reappeared during retirement"
    return git(entry.repo, ["worktree", "remove", "--", staged]).code === 0 ? undefined : "Git refused to remove the empty staged registration"
  } finally {
    /** Never clear the intent if rollback or Git removal remains unresolved. */
    const recovery = recoverStage(git, entry, common, persist, run)
    if (recovery !== undefined) throw new Error(recovery)
    delete entry.retiringGitDir
    delete entry.retirementStage
    persist()
  }
}
