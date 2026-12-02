import { randomUUID } from "node:crypto"
import { lstatSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { canonicalPath } from "./paths.ts"
import { isToken, type WorktreeAllocation, type WorktreeEntry } from "./store.ts"

/** The Git admin marker binds the index entry to exactly the allocation MPD made. */
const ALLOCATION_MARKER = "mpd-allocation"

/** Resolve only a canonical, single Git worktree registration from the common directory. */
export function isLinkedAdmin(common: string, admin: string): boolean {
  return dirname(admin) === join(common, "worktrees") && canonicalPath(admin) === admin
    && lstatSync(admin, { throwIfNoEntry: false })?.isDirectory() === true
}

/** Read bounded Git pointer text without following filesystem aliases. */
function pointerText(file: string): string | undefined {
  /** Git pointers are small, singly-linked, ordinary files. */
  const stat = lstatSync(file, { throwIfNoEntry: false })
  if (stat?.isFile() !== true || stat.nlink !== 1 || stat.size > 65536) return undefined
  return readFileSync(file, "utf8").replace(/\r?\n$/, "")
}

/** Resolve a nonempty pointer relative to the directory where Git wrote it. */
function pointerTarget(dir: string, raw: string | undefined): string | undefined {
  if (!raw || raw.includes("\0") || raw.includes("\ufffd")) return undefined
  /** Accept Git's direct spellings only, so lexical resolution cannot hide a symlinked detour. */
  const target = resolve(dir, raw)
  /** Git may prefix a relative spelling with `./`. */
  const local = relative(dir, target)
  return raw === target || raw === local || raw === `./${local}` ? target : undefined
}

/** The backlink is relative to the worktree's Git administrative directory. */
export function backlink(admin: string): string | undefined {
  return pointerTarget(admin, pointerText(join(admin, "gitdir")))
}

/** The checkout's Gitfile is relative to the checkout itself. */
export function matchesMarker(path: string, admin: string): boolean {
  /** Git requires the literal Gitfile prefix before the path. */
  const raw = pointerText(join(path, ".git"))
  return raw?.startsWith("gitdir: ") === true && pointerTarget(path, raw.slice(8)) === admin
}

/** Accept a proper prefix of a known write, provided it does not name another live path. */
function partialPointer(raw: string | undefined, dir: string, prefix: string, spellings: readonly string[]): boolean {
  if (raw === undefined) return false
  /** A prefix that already resolves to a surviving path may be a complete foreign pointer. */
  const target = raw.startsWith(prefix) ? pointerTarget(dir, raw.slice(prefix.length)) : undefined
  return (target === undefined || lstatSync(target, { throwIfNoEntry: false }) === undefined)
    && spellings.some((value) => raw.length < value.length && value.startsWith(raw))
}

/** Recognize torn writes only to one of the two journaled endpoints. */
export function tornBacklink(admin: string, publicMarker: string, stagedMarker: string): boolean {
  /** Git can emit either spelling depending on which Git configuration applied to the move. */
  const spellings = [publicMarker, stagedMarker, relative(admin, publicMarker), relative(admin, stagedMarker)]
  return partialPointer(pointerText(join(admin, "gitdir")), admin, "", spellings)
}

/** Recognize a Gitfile still written for the other endpoint, or a torn write to this exact admin. */
export function recoverableMarker(path: string, other: string, admin: string): boolean {
  /** Only the two journaled declaring directories may explain the contents. */
  const raw = pointerText(join(path, ".git"))
  /** The relative Gitfile can outlive a rename by one write, provided it has no live foreign target. */
  const old = `gitdir: ${relative(other, admin)}`
  if (raw === old) {
    /** Resolve the old spelling at its actual location before treating it as stale metadata. */
    const target = pointerTarget(path, raw.slice(8))
    return target === undefined || lstatSync(target, { throwIfNoEntry: false }) === undefined
  }
  return partialPointer(raw, path, "gitdir: ", [admin, relative(path, admin), relative(other, admin)].map((value) => `gitdir: ${value}`))
}

/** A durable marker is usable only when it is an exact, unaliased allocation token. */
function allocationToken(admin: string): string | undefined {
  /** Unlike Git pointers, the allocation token is exact bytes without a terminator. */
  const file = join(admin, ALLOCATION_MARKER)
  /** Check the size and link count before reading the token. */
  const stat = lstatSync(file, { throwIfNoEntry: false })
  if (stat?.isFile() !== true || stat.nlink !== 1 || stat.size !== 36) return undefined
  /** Index parsing and marker reads share the same token grammar. */
  const token = readFileSync(file, "utf8")
  return isToken(token) ? token : undefined
}

/** Persist proof only for a verified pair of Git pointers in one canonical registration. */
export function createAllocation(common: string, admin: string, path: string, adopt: boolean = false): WorktreeAllocation | null {
  if (!isLinkedAdmin(common, admin) || !matchesMarker(path, admin) || backlink(admin) !== join(path, ".git")) return null
  /** Explicit adoption may resume a prior interrupted marker write for these same Git pointers. */
  const existing = adopt ? allocationToken(admin) : undefined
  if (existing !== undefined) return { admin, token: existing }
  /** This token is minted once per successful allocation, including a reattach. */
  const token = randomUUID()
  writeFileSync(join(admin, ALLOCATION_MARKER), token, { flag: "wx", mode: 0o600 })
  return { admin, token }
}

/** Historical path, branch and wall-clock data confer no authority to remove a registration. */
export function ownsAdmin(entry: WorktreeEntry, common: string, admin: string): boolean {
  return entry.allocation != null && admin === entry.allocation.admin && isLinkedAdmin(common, admin)
    && allocationToken(admin) === entry.allocation.token
}

/** A directory's identity survives rename and detects a substituted checkout or cache. */
export function directoryIdentity(path: string): string | undefined {
  /** lstat refuses a symlink in the directory position. */
  const stat = lstatSync(path, { bigint: true, throwIfNoEntry: false })
  return stat?.isDirectory() === true ? `${stat.dev}:${stat.ino}:${stat.birthtimeNs}` : undefined
}
