import { randomUUID } from "node:crypto"
import { lstatSync, readFileSync, writeFileSync } from "node:fs"
import { basename, dirname, join } from "node:path"
import { canonicalPath } from "./paths.ts"
import type { WorktreeAllocation, WorktreeEntry } from "./store.ts"

/** The Git admin marker binds the index entry to exactly the allocation MPD made. */
const ALLOCATION_MARKER = "mpd-allocation"

/** Resolve only a canonical, single Git worktree registration from the common directory. */
export function isLinkedAdmin(common: string, admin: string): boolean {
  return dirname(admin) === join(common, "worktrees") && canonicalPath(admin) === admin
    && lstatSync(admin, { throwIfNoEntry: false })?.isDirectory() === true
}

/** Read only a regular, unaliased Git backlink. */
export function backlink(admin: string): string | undefined {
  /** Git records this target even while the public directory is missing. */
  const file = join(admin, "gitdir")
  /** A substituted link, directory or unrelated file cannot authorize a move. */
  const stat = lstatSync(file, { throwIfNoEntry: false })
  return stat?.isFile() === true && stat.nlink === 1 && stat.size <= 65536 ? readFileSync(file, "utf8").trimEnd() : undefined
}

/** Persist a fresh marker only after verifying the checkout's original Git backlink. */
export function createAllocation(common: string, admin: string, path: string): WorktreeAllocation | null {
  if (!isLinkedAdmin(common, admin) || backlink(admin) !== join(path, ".git")) return null
  /** This token is minted once per successful allocation, including a reattach. */
  const token = randomUUID()
  writeFileSync(join(admin, ALLOCATION_MARKER), token, { flag: "wx", mode: 0o600 })
  return { admin, token }
}

/** Git reserves an admin basename and increments its decimal suffix on collision. */
const LEGACY_ADMIN_PROBES = 32

/** Find the exact legacy missing registration without enumerating another checkout's metadata. */
export function missingAdmin(entry: WorktreeEntry, common: string): string | undefined {
  if (entry.allocation !== undefined) return entry.allocation?.admin
  /** The checkout's basename is the root of Git's candidate sequence. */
  const name = basename(entry.path)
  for (let suffix = 0; suffix < LEGACY_ADMIN_PROBES; suffix += 1) {
    /** Check only predictable direct children, and require the exact public backlink. */
    const admin = join(common, "worktrees", suffix === 0 ? name : `${name}${suffix}`)
    if (isLinkedAdmin(common, admin) && backlink(admin) === join(entry.path, ".git")) return admin
  }
  return undefined
}

/** Bind automatic mutation to an exact new allocation or corroborated v1 creation evidence. */
export function ownsAdmin(entry: WorktreeEntry, common: string, admin: string, checkout?: string): boolean {
  if (!isLinkedAdmin(common, admin) || entry.allocation === null) return false
  if (entry.allocation !== undefined) {
    /** Even if Git reused the same admin directory name, it cannot reproduce the allocation marker. */
    const marker = join(admin, ALLOCATION_MARKER)
    /** Allow only the original regular 36-byte marker, with no aliases. */
    const stat = lstatSync(marker, { throwIfNoEntry: false })
    return admin === entry.allocation.admin && stat?.isFile() === true && stat.nlink === 1 && stat.size === 36
      && readFileSync(marker, "utf8") === entry.allocation.token
  }
  /** Legacy creation time was written by MPD after Git add, rounded down to milliseconds. */
  const created = Date.parse(entry.createdAt)
  if (!Number.isFinite(created) || new Date(created).toISOString() !== entry.createdAt) return false
  /** A birth in the recorded millisecond is ambiguous because the original time was rounded down. */
  const bound = BigInt(created) * 1_000_000n
  return [admin, checkout ?? join(admin, "gitdir")].every((path) => {
    /** An unavailable birth time does not establish provenance. */
    const stat = lstatSync(path, { bigint: true, throwIfNoEntry: false })
    return stat !== undefined && stat.birthtimeNs > 0n && stat.birthtimeNs < bound
  })
}

/** A directory's identity survives rename and detects a substituted checkout or cache. */
export function directoryIdentity(path: string): string | undefined {
  /** lstat refuses a symlink in the directory position. */
  const stat = lstatSync(path, { bigint: true, throwIfNoEntry: false })
  return stat?.isDirectory() === true ? `${stat.dev}:${stat.ino}:${stat.birthtimeNs}` : undefined
}
