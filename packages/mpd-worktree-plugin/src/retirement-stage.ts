import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs"
import { basename, dirname, join } from "node:path"
import type { GitResult } from "./git.ts"
import { canonicalPath, isUnderRoot } from "./paths.ts"
import { clearRetirementCache, retirementFiles } from "./retirement-files.ts"
import type { WorktreeEntry } from "./store.ts"

/** Run isolated Git commands, with an alternate index only when removing tracked files. */
export type RetirementGit = (dir: string, args: string[], index?: string) => GitResult

/** A hidden private directory contains the moved checkout and disposable alternate index. */
function stageDir(entry: WorktreeEntry): string {
  return join(dirname(entry.path), `.mpd-retire-${basename(entry.path)}`)
}

/** Match the stage to Git's actual backlink before restoring or removing any of it. */
function linkedTo(admin: string, path: string): boolean {
  return readFileSync(join(admin, "gitdir"), "utf8").trimEnd() === join(path, ".git")
}

/** Restore a previously staged checkout by regenerating only missing files from its unchanged index. */
function restoreStage(git: RetirementGit, entry: WorktreeEntry, admin: string, staged: string): boolean {
  if (lstatSync(staged, { throwIfNoEntry: false })?.isDirectory() !== true || canonicalPath(staged) !== staged
    || !linkedTo(admin, staged) || lstatSync(entry.path, { throwIfNoEntry: false }) !== undefined) return false
  /** The tracked-only removal never rewrites the real Git index. */
  const marker = join(staged, ".git")
  /** A substituted marker must be left for inspection instead of redirecting a recovery checkout. */
  const markerState = lstatSync(marker, { throwIfNoEntry: false })
  if (markerState === undefined) writeFileSync(marker, `gitdir: ${admin}\n`, { flag: "wx" })
  else if (!markerState.isFile() || git(staged, ["rev-parse", "--absolute-git-dir"]).stdout.trimEnd() !== admin) return false
  if (git(staged, ["checkout-index", "--all", "--quiet"]).code !== 0) return false
  return git(entry.repo, ["worktree", "move", "--", staged, entry.path]).code === 0
}

/** Remove only the staging auxiliaries this operation creates, never arbitrary or recursive paths. */
function removeStageDir(dir: string): void {
  for (const name of ["tracked.index", "tracked.index.lock"]) {
    /** An interrupted Git write may have left the alternate index lock alongside the alternate index. */
    const path = join(dir, name)
    if (lstatSync(path, { throwIfNoEntry: false })?.isFile() === true) unlinkSync(path)
  }
  rmdirSync(dir)
}

/** Reconcile an interrupted stage before another checkout inspection may proceed. */
export function recoverStage(git: RetirementGit, entry: WorktreeEntry, common: string): string | undefined {
  /** Only the exact saved linked admin under this repository can authenticate the stage. */
  const admin = entry.retiringGitDir
  /** The original index route is unchanged while Git points to the private checkout. */
  const dir = stageDir(entry)
  if (admin === undefined) return undefined
  if (admin === join(common, "worktrees") || !isUnderRoot(join(common, "worktrees"), admin) || canonicalPath(admin) !== admin || canonicalPath(dir) !== dir) return "retirement recovery has mismatched Git metadata"
  /** Private checkout path recorded by `git worktree move`. */
  const staged = join(dir, "checkout")
  if (!existsSync(dir)) return undefined
  if (existsSync(staged)) {
    if (!restoreStage(git, entry, admin, staged)) return `restore the retained checkout at ${staged}`
  } else if (existsSync(admin) && linkedTo(admin, staged)) {
    // The final path was emptied and removed before the process stopped. No public path is recursive here.
    if (git(entry.repo, ["worktree", "remove", "--", staged]).code !== 0) return `Git still registers the retirement stage at ${staged}`
  }
  removeStageDir(dir)
  return undefined
}

/** Move to private staging, delete only proved cache and tracked names, then require an empty root. */
export function stageRetirement(git: RetirementGit, entry: WorktreeEntry, admin: string, persist: () => void): string | undefined {
  /** An exclusively created directory keeps the final Git operation away from the public worktree path. */
  const dir = stageDir(entry)
  /** This path is private until Git records its move; the original location remains in the MPD index. */
  const staged = join(dir, "checkout")
  mkdirSync(dir, { mode: 0o700 })
  entry.retiringGitDir = admin
  try { persist() } catch (error) { rmdirSync(dir); throw error }
  /** Record the restorable route before the move can change either Git or filesystem state. */
  const moved = git(entry.repo, ["worktree", "move", "--", entry.path, staged])
  if (moved.code !== 0) {
    if (!existsSync(staged) && linkedTo(admin, entry.path)) {
      removeStageDir(dir)
      delete entry.retiringGitDir
      persist()
    }
    return "Git refused to stage this checkout"
  }
  try {
    /** Recheck the actual tracked index after the move, including files added during staging. */
    const tracks = git(staged, ["ls-files", "-v", "--stage", "-z"])
    if (tracks.code !== 0) return "Git index is unavailable after worktree move"
    /** Detect late ignored user content before making any disposable changes. */
    const inventory = retirementFiles(staged, tracks.stdout)
    if ("reason" in inventory) return inventory.reason
    if (inventory.files.length > 0 && !clearRetirementCache(staged, inventory.files)) return "CodeGraph changed during inspection"
    /** `git rm` refuses tracked changes and removes only tracked files, using a private copy of the index. */
    const alternate = join(dir, "tracked.index")
    copyFileSync(join(admin, "index"), alternate)
    if (tracks.stdout !== "" && git(staged, ["rm", "-r", "-q", "--", "."], alternate).code !== 0) return "tracked files changed during retirement"
    unlinkSync(join(staged, ".git"))
    try {
      rmdirSync(staged)
    } catch {
      // Unlike recursive Git removal, rmdir leaves even an ignored late arrival untouched.
      return "additional files appeared during retirement"
    }
    return git(entry.repo, ["worktree", "remove", "--", staged]).code === 0 ? undefined : "Git refused to remove the empty staged registration"
  } finally {
    if (existsSync(staged)) {
      if (!restoreStage(git, entry, admin, staged)) throw new Error(`restore the retained checkout at ${staged}`)
    }
    if (!existsSync(admin) || linkedTo(admin, entry.path)) {
      removeStageDir(dir)
      delete entry.retiringGitDir
      persist()
    }
  }
}
