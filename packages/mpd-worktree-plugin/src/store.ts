// The worktree state file: `<ws>/.mpd/worktrees/index.json`, version 1.
//
// These properties matter and are tested:
//   * ATOMIC WRITE — a temp file in the SAME directory then `rename`, so a crash never leaves a
//     half-written index a later read would misparse.
//   * TOLERANT DISPLAY — a corrupt or absent file can read as an empty index, and invalid rows are omitted.
//   * STRICT MUTATION — an existing index must parse in full, including every recovery journal.
//
// Synchronous index transactions use the same process-owned SQLite lock pattern as project admission.
// Older hosts without the builtin keep the manual tools' in-process guard.
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"
import type * as Sqlite from "node:sqlite"

/** The admin path and unpredictable marker captured when Git allocated a member checkout. */
export interface WorktreeAllocation {
  /** Canonical path to a single linked admin under the source common directory. */
  readonly admin: string
  /** Contents of the allocation marker in that admin directory. */
  readonly token: string
}

/** The write-ahead intent for a private retirement stage. */
export interface RetirementStage {
  /** Random reservation name and cache lock owner, protected by the process-owned index mutex. */
  readonly token: string
  /** Identity of the admin directory whose ownership was proved before staging. */
  readonly admin: string
  /** Identity of the original checkout directory, absent for a missing checkout. */
  readonly checkout?: string
  /** Identity authorized for promotion from the reserved recovery sibling to the staged and public paths. */
  recoveryCheckout?: string
  /** Identity of the inspected cache directory before acquiring its producer lock. */
  cache?: string
  /** Hash of the untouched Git index, recorded before removing tracked files. */
  indexHash?: string
}

/** A v4 token can safely become one path component. */
export function isToken(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)
}

/** Narrow the optional allocation metadata without treating damaged metadata as a legacy record. */
function isAllocation(value: unknown): value is WorktreeAllocation {
  return value !== null && typeof value === "object" && "admin" in value && typeof value.admin === "string"
    && "token" in value && isToken(value.token)
}

/** Narrow the optional recovery intent before any path is derived from it. */
function isStage(value: unknown): value is RetirementStage {
  return value !== null && typeof value === "object" && "token" in value && isToken(value.token)
    && "admin" in value && typeof value.admin === "string"
    && (!("checkout" in value) || typeof value.checkout === "string")
    && (!("recoveryCheckout" in value) || (typeof value.recoveryCheckout === "string" && "checkout" in value && "indexHash" in value))
    && (!("cache" in value) || typeof value.cache === "string")
    && (!("indexHash" in value) || typeof value.indexHash === "string")
}

/** The lifecycle of one recorded worktree. */
export type WorktreeStatus = "active" | "merged" | "removed"

/** One worktree the row knows about; the record is the durable truth, git is the live truth. */
export interface WorktreeEntry {
  /** The identity the contract fixes: `<teamId>/<member>` for team members, `manual/<name>` otherwise. */
  key: string
  /** The display/addressable name the tools accept. */
  name: string
  /** The team that owns the worktree, when one does. */
  teamId?: string
  /** The member that owns the worktree, when one does. */
  member?: string
  /** The repository the worktree belongs to (git's canonical toplevel). */
  repo: string
  /** The absolute worktree directory. */
  path: string
  /** The branch created for the worktree. */
  branch: string
  /** The ref/SHA the branch started from. */
  base: string
  /** ISO timestamp of the creation. */
  createdAt: string
  /** Where the worktree stands in its lifecycle. */
  status: WorktreeStatus
  /** True when the directory is gone but the branch could not be deleted yet; a later remove retries it. */
  branchPending?: boolean
  /** Automatic retirement kept the branch for a later explicit removal. */
  retired?: true
  /** Last reported automatic retention reason, kept across process restarts. */
  retirementReason?: string
  /** New member allocations carry a marker, or null when its installation could not be proved. */
  allocation?: WorktreeAllocation | null
  /** Exact linked Git administrative directory while staged retirement is recoverable. */
  retiringGitDir?: string
  /** Private recovery state, written before the first filesystem mutation. */
  retirementStage?: RetirementStage
}

/** The whole state file. */
export interface WorktreeIndex {
  /** Schema version; the row only reads and writes version 1. */
  version: 1
  /** Every record the row has created, including tombstones. */
  worktrees: WorktreeEntry[]
  /** Last indexed key attempted by the bounded legacy reconciliation. */
  retirementCursor?: string
}

/** An empty, well-formed index — the answer for a missing or unreadable file. */
export function emptyIndex(): WorktreeIndex {
  return { version: 1, worktrees: [] }
}

/**
 * Whether a parsed value is a well-formed record. A malformed record is DROPPED (tolerance is about
 * surviving damage, not about trusting it).
 * @param value one `worktrees[]` element.
 * @returns true when every required field has the right type and the status is one of the three.
 */
function isEntry(value: unknown): value is WorktreeEntry {
  if (value === null || typeof value !== "object") return false
  /** The record viewed as an open bag, so each field is narrowed on its own. */
  const record = value as Record<string, unknown>
  /** The three statuses a record may carry. */
  const statuses: readonly string[] = ["active", "merged", "removed"]
  return (
    typeof record.key === "string" &&
    typeof record.name === "string" &&
    typeof record.repo === "string" &&
    typeof record.path === "string" &&
    typeof record.branch === "string" &&
    typeof record.base === "string" &&
    typeof record.createdAt === "string" &&
    typeof record.status === "string" &&
    statuses.includes(record.status) &&
    (record.teamId === undefined || typeof record.teamId === "string") &&
    (record.member === undefined || typeof record.member === "string") &&
    (record.branchPending === undefined || typeof record.branchPending === "boolean") &&
    (record.retired === undefined || record.retired === true) &&
    (record.retirementReason === undefined || typeof record.retirementReason === "string") &&
    (record.allocation === undefined || record.allocation === null || isAllocation(record.allocation)) &&
    (record.retiringGitDir === undefined || typeof record.retiringGitDir === "string") &&
    (record.retirementStage === undefined || (typeof record.retiringGitDir === "string" && isStage(record.retirementStage)))
  )
}

/**
 * Reads the index, tolerating absence and corruption.
 * @param file the absolute index path.
 * @returns the parsed index, or an empty index when the file is absent, unparsable or misshapen.
 */
export function readIndex(file: string): WorktreeIndex {
  return loadIndex(file, false) ?? emptyIndex()
}

/** Read a complete version-1 index before a mutation can rewrite it. */
export function readRetirementIndex(file: string): WorktreeIndex | undefined {
  return loadIndex(file, true)
}

/** Parse the index once, with an all-or-nothing read for mutations. */
function loadIndex(file: string, strict: boolean): WorktreeIndex | undefined {
  try {
    /** The file's raw text; the try/catch below covers the read as well as the parse. */
    const text = readFileSync(file, "utf8")
    /** The parsed JSON value, narrowed to the bag shape before any field is read. */
    const parsed: unknown = JSON.parse(text)
    if (parsed === null || typeof parsed !== "object") return undefined
    /** The index fields are narrowed before use; the array elements are checked individually. */
    const { version, worktrees, retirementCursor } = parsed as { version?: unknown; worktrees?: unknown; retirementCursor?: unknown }
    if (!Array.isArray(worktrees)) return undefined
    /** Valid records stay available to read-only display even after an unrelated row was damaged. */
    const entries = worktrees.filter(isEntry)
    if (strict && (version !== 1 || entries.length !== worktrees.length || (retirementCursor !== undefined && typeof retirementCursor !== "string"))) return undefined
    return { version: 1, worktrees: entries, ...(typeof retirementCursor === "string" ? { retirementCursor } : {}) }
  } catch {
    return undefined
  }
}

/**
 * Writes the index atomically (temp file in the same directory, then rename).
 * @param file the absolute index path; its parent directory is created when missing.
 * @param index the index to persist.
 * @returns nothing; a write failure throws, because a mutation that cannot be recorded must not look done.
 */
export function writeIndex(file: string, index: WorktreeIndex): void {
  mkdirSync(dirname(file), { recursive: true })
  /** A sibling temp name: `rename` is atomic only within one filesystem, so it must share the directory. */
  const temp = file + "." + process.pid + "." + Date.now() + ".tmp"
  writeFileSync(temp, JSON.stringify(index, null, 2) + "\n", "utf8")
  renameSync(temp, file)
}

/** The in-process critical sections, keyed by state-file path. */
const heldLocks = new Set<string>()

/**
 * Runs one mutation inside the state file's in-process critical section.
 * @param file the absolute index path that identifies the lock.
 * @param body the mutation; its return value is passed through.
 * @returns whatever `body` returned.
 */
export function withLock<T>(file: string, body: () => T, requireProcessLock: boolean = false): T {
  if (heldLocks.has(file)) throw new Error("[mpd-worktree] internal: re-entrant worktree state mutation for " + file)
  heldLocks.add(file)
  try {
    /** Resolve the optional builtin lazily so older hosts can still use the manual tools. */
    const sqlite: typeof Sqlite | undefined = process.getBuiltinModule?.("node:sqlite")
    if (sqlite === undefined) {
      if (requireProcessLock) throw new Error("index lock unavailable on this host")
      return body()
    }
    mkdirSync(dirname(file), { recursive: true })
    /** The database holds only the lock and is released by the OS on interruption. */
    const lock = file + ".lock.sqlite"
    /** A pre-existing link cannot redirect SQLite to a different checkout's lock or database. */
    const stat = lstatSync(lock, { throwIfNoEntry: false })
    if (stat !== undefined && (!stat.isFile() || stat.nlink !== 1)) throw new Error("unsafe worktree index lock path")
    /** SQLite owns the OS mutex for the duration of this synchronous transaction. */
    const db = new sqlite.DatabaseSync(lock)
    try {
      db.exec("PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE")
      return body()
    } finally {
      db.close()
    }
  } finally {
    heldLocks.delete(file)
  }
}

/**
 * Whether a state file already exists — used only for the boot line, never for a decision.
 * @param file the absolute index path.
 * @returns true when the file is present.
 */
export function indexExists(file: string): boolean {
  return existsSync(file)
}
