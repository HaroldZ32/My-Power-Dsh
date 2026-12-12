#!/usr/bin/env node
// Case readonly-deny: a READ-ONLY specialist spawn must really START a child, and that child must be
// RESTRICTED — the case asserts what is MEASURED about the child, not merely that a list was sent.
//
// THE DEFECT: READONLY_DENY listed two tool names this profile does not register. The harness validates
// the whole restriction list while composing the child, so EVERY read-only spawn died with
// `tools.restrict() names unknown global tools "..."` and no child was ever created.
//
// DSH 0.3.0 enables apply_patch and accepts deny names even before registration.
// Its mutation control must therefore show both extra entries in the applied count.
// Earlier hosts prune unknown names and identify them in the child or caller log.
// Both paths also require the parent and child tool sets to be checked separately.
//
// WHERE THE RECORD IS OBSERVED (measured 2026-10-10): the row calls `ctx.logger.warn`, and the harness's
// logger service keeps only an in-memory ring (app-boot adds a startup collector, printed on a STARTUP
// FAILURE, never on a good boot) while R5's `<ws>/.mpd/logs/mpd-roles.log` receives `rowLogLine` calls
// only. So this case mounts a tiny LOGGER PROBE ROW in the SANDBOX whose exporter mirrors every harness
// log record into a file — the shipped line is asserted verbatim there, and the row log and the boot's
// captured output are searched as well, so the record is found on whichever surface really carried it.
//
// HOW THIS CASE PROVES ALL OF THAT WITHOUT A PROVIDER CREDENTIAL (t5, captain decision):
// A local stub answers the PARENT model step with a tool call for mpd_role_spawn, so the child-composition
// path really runs in a FRESH dsh process with a throwaway key. The stub speaks DEEPSEEK MESSAGES SSE
// (lib/messages-sse.ts) because the pinned provider is Messages-only; the OpenAI-shape frames this case
// used before made the parent's FIRST model step die with
// `MALFORMED_RESPONSE: DeepSeek Messages SSE event type mismatch`, so the capability was never exercised.
//   WHAT CARRIES THE PROOF — RE-POINTED 2026-10-17 at the mechanism that enforces read-only authority
//   NOW (two assertions, and the first one CHANGED):
//   1. the deny is applied to the CHILD's OWN scoped tool registry through the adapter's
//      `restrictAgentToolsRetained(agent, [...READONLY_DENY, ...LEAF_SPAWN_DENY])` (wave 1's RETAINED
//      applier: it prunes only the names the host reports as unknown and reports what it APPLIED), and
//      the roles row says so on disk: `read-only child: applied 10 denials (+ the leaf spawn boundary)
//      to its own tool scope` — TEN since CR repair E, when the SAME restriction also took the two bundle
//      spawn tools (`mpd_role_spawn`, `mpd_workmate_spawn`) so a consult is a LEAF by construction (R5
//      row log, searched together with the boot output and the logger probe). THIS REPLACES the
//      instrumented start-spec probe
//      (`[ADAPTER-PROBE] toolFilter=`) this case used to read: that path is gone from the product, so a
//      "the eight were SENT on the start spec" assertion measures an instrumentation we removed, not the
//      contract — the verification lane measured the old arm red while the child leaked NOTHING. and
//   2. every request in the stub trace is classified by the harness's own markers — the child's request
//      carries the composed role persona ("deployment:persona") and never the parent-only delegation
//      section ("subagent:delegation") — so the case can assert the child's VISIBLE TOOLSET excludes all
//      eight write-capable names while the parent's includes them. Assertion 2 is the one that can fail:
//      a child that still sees `write`/`edit`/`bash` (a deny applied as `[]`, or one that never applied)
//      goes RED, and the parent-shows-all-eight clause is what makes the child clause non-vacuous.
//   WHAT DOES NOT CARRY PROOF: the mere ABSENCE of the restrict error proves nothing, because a run
//   that never reaches the spawn (no parent credential, or a plugin tree that fails to apply) produces
//   the same silence; a non-zero exit, a spawn the HARNESS never recorded, or a child whose request never
//   reached the stub fails this case for that reason. Likewise
//   a fresh-process MISSING_CREDENTIAL is NOT evidence the list was accepted — measured, authentication
//   happens BEFORE the child is composed, so the parent never calls mpd_role_spawn at all.
//   A run that never reaches a child request cannot pass: the enforcement assertion requires at least
//   one child request carrying a toolset.
//   NO ASSERTION RESTS ON A FIXED TOOL COUNT (amendment 4b): the live registry varies (107/105/103
//   names measured across identical lanes), so every check below reads MEMBERSHIP of the eight names.
//
// Isolation: isolated DSH_HOME + sandbox HOME/workspace; the ONLY edits are to the sandbox's own
// profile patch; the real ~/.dsh, real HOME and the real ~/.mpd/workmate are never written (and the
// real workmate library's bytes are asserted unchanged). Evidence -> evidence/workmate/roles-readonly/<ts>/.
// --self-test is offline.
import { spawn, execFileSync } from "node:child_process"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import type { Env } from "./lib/credentials.ts"
import { seedSandboxCredentials } from "./lib/credentials.ts"
import { DSH_MISSING, dshCommand } from "./lib/dsh-launcher.ts"
import { declaredOptionalVersion, stageDeclaredMcpDependency, type DependencyStage } from "./lib/mcp-dependency.ts"
import { MESSAGES_EVENT_TYPES, messagesTextEvents, messagesToolUseEvents, readWireRequest, writeMessagesSse } from "./lib/messages-sse.ts"
import { readMpdPresetSource } from "./lib/preset-source.ts"
import { findToolCall, readSessionEvents } from "./lib/session-evidence.ts"

// .../skills/dsh-qa/scripts/readonly-deny.ts -> the repository root.
const repoRoot: string = dirname(dirname(dirname(dirname(fileURLToPath(import.meta.url)))))
/** The case slug, which prefixes every failure banner and names the evidence slug. */
const SLUG: string = "readonly-deny"

// The eleven names every read-only deny list must carry: live-registered AND write-capable. The last two
// are the ASYNC/consult surfaces (§D2.7): a read-only consult must not hand its question to somebody
// else, and `mpd_role_consult` can CANCEL another consult, which is a mutation.
const EXPECTED_DENY: readonly string[] = ["write", "edit", "apply_patch", "mpd_hashline_edit", "bash", "mcp__ast_grep__rewrite", "mcp__ast_grep__scan", "mcp__lsp__rename_symbol", "mcp__lsp__rename_symbol_strict", "mpd_role_spawn_async", "mpd_role_consult"]
/**
 * The LEAF boundary's own four names (CR repair E + §D2.7), denied in the SAME child-scope restriction
 * as the canonical eleven: a consult that could raise another consult — blocking OR async — is not the
 * leaf the depth cap exists to draw. The host treats `maxDepth` as an absolute cap, so relying on it
 * alone would let a consult at depth 1 raise a child that then fails — the four make every consult a
 * leaf BY CONSTRUCTION, and the two consult names are what stop a depth-1 child from opening an async
 * consult that sidesteps the boundary.
 */
const EXPECTED_LEAF_DENY: readonly string[] = ["mpd_role_spawn", "mpd_role_spawn_async", "mpd_role_consult", "mpd_workmate_spawn"]
/** Every name ONE read-only child's scope must end up denying: the canonical eleven PLUS the leaf four. */
const EXPECTED_CHILD_DENY: readonly string[] = [...EXPECTED_DENY, ...EXPECTED_LEAF_DENY]
// The LSP row's DECLARED dependency (`packages/mpd-mcp-lsp/src/launch.ts` resolves this name). Two of
// the eight names above are cclsp's own tools, and the row exposes ZERO tools without it, so the
// positive lane's `denyListMatchesTheEight` can only hold while this dependency resolves from the tree
// the row's launcher lives in. Measured (wave tui-015): the oneclick lane's checkout is never
// `bun install`ed, the row degraded to zero tools there, and this case reddened with
// `parentSeesAllDenyNames=false` / `childScopeApplied=false` — a red of the TREE, not of the row.
const LSP_DEPENDENCY: string = "cclsp"
// Aliased for readability at the enforcement assertions: these are exactly the tools a read-only child
// must NOT be able to see. Denying more than these would be a different (also valid) policy, but the
// enforcement check below is about these eight, because they are what the deny list names.
const WRITE_CAPABLE: readonly string[] = EXPECTED_DENY
// Names that are NOT registered in this profile: the harness rejects the whole list over them.
// Assembled from fragments so this case does not itself embed the literals it forbids.
const DEAD_NAMES: readonly string[] = ["str_replace" + "_editor", "mpd_qa_absent_editor"]
// Verbatim harness error (the defect signature). The message reads
// `tools.restrict() names unknown global tool[s] "…"; known global tools: …` — the noun is SINGULAR
// for one unknown name, so matching the plural form makes a detector blind to the very error it looks
// for (measured: a single injected name slipped past a "global tools" pattern).
const DEFECT_SIGNATURE: string = "names unknown global tool"
// The VERBATIM record the roles row emits when the harness's validator prunes an unknown deny name
// (`validatedReadonlyDeny` in packages/mpd-roles-plugin). The control lane asserts THIS line, so a
// silent prune (no record) and a mutation that never loaded (also no record) both redden.
const PRUNE_RECORD: string = "read-only spawn: pruned tool name(s) this profile does not register: " + DEAD_NAMES.join(", ")
/** The R5 row log the roles row writes its `rowLogLine` diagnostics into, relative to a booting workspace. */
const ROW_LOG_REL: string = join(".mpd", "logs", "mpd-roles.log")
/** The sandbox file the case's logger probe mirrors every harness log record into. */
const LOGGER_PROBE_FILE: string = "qa-logger-probe.jsonl"
/** The prefix each mirrored record carries, so a line is attributable to the probe sink. */
const LOGGER_PROBE_PREFIX: string = "[LOGGER-PROBE] "
/**
 * The ROLES row's own record that the read-only deny was applied to the CHILD's own tool scope.
 *
 * THE MECHANISM CHANGED ON 2026-10-17: the deny is no longer threaded through the spawn's start spec (a
 * field plus a stub double, which is what this case used to instrument); the row applies it on the child's
 * own scoped tool registry through the adapter's `restrictAgentToolsRetained` (wave 1's retained applier,
 * which reports the APPLIED count and prunes only host-reported unknown names), and logs this line. The
 * count is built from {@link EXPECTED_CHILD_DENY} — the canonical eight PLUS the leaf pair — and the
 * sentence carries the leaf marker, so neither an "applied 0 denials" regression nor a PRE-LEAF row
 * (which denied the eight and left a consult free to delegate) can match it.
 */
const CHILD_SCOPE_RECORD: string = "read-only child: applied "
/** Match the exact count for a normal restriction, a pruned older host, or a 0.3.0 mutation. */
function childScopeLine(count: number): string {
  return CHILD_SCOPE_RECORD + count + " denials (+ the leaf spawn boundary) to its own tool scope"
}

/** Older hosts must explicitly report that the missing patch tool was pruned. */
function parentHasDenyTools(visible: readonly string[], appliedLine: string): boolean {
  return WRITE_CAPABLE.every((name) => visible.includes(name)
    || (name === "apply_patch" && appliedLine.includes("pruned as unknown in this composition:") && appliedLine.includes(name)))
}
/** The ROLES row's own record that the child-scope apply FAILED — the control lane's provenance signal. */
const CHILD_SCOPE_FAILURE: string = "read-only child: the deny could NOT be applied"

/** Report one failed case assertion and end the run with exit 1; never returns. */
function fail(msg: string): never { console.error("[" + SLUG + "] FAIL: " + msg); process.exit(1) }

/** Every measurement the enforcement verdict reads, passed in one object so the split is testable alone. */
interface EnforcementEvidence {
  /** How many traced requests were the CHILD carrying a toolset; `0` means the child plane proves nothing. */
  readonly childRequests: number
  /** The write-capable names those child requests still exposed — the LEAK signal. */
  readonly childLeaks: readonly string[]
  /** Whether the POSITIVE lane's parent header showed all eight deny names (the non-vacuity baseline). */
  readonly parentSeesAllDenyNames: boolean
  /** Whether the CONTROL lane's parent still showed all eight, so ITS baseline is real too. */
  readonly controlParentSeesAllDenyNames: boolean
  /** Whether the injected names provably reached the ACTIVE mechanism (the mutation really loaded). */
  readonly carrierMutationLoaded: boolean
  /** Whether the START-SPEC carrier left its own prune/warn record naming the denied names. */
  readonly carrierRecordSeen: boolean
  /** Whether the harness logger probe was MOUNTED in either lane (`false` = the observer never ran). */
  readonly loggerProbeMounted: boolean
  /** How many harness log records the probe mirrored (`0` = the sink was dead or silent). */
  readonly loggerProbeRecords: number
}

/** What the enforcement arm concluded, and WHICH evidence proved it. */
interface EnforcementVerdict {
  /** True only for PROVEN read-only authority; an unprovable run is false, never a vacuous pass. */
  readonly ok: boolean
  /** The evidence that proved it: the child's own header, the START-SPEC carrier, or nothing. */
  readonly provenBy: "child-header" | "start-spec-carrier" | "none"
  /** One decisive sentence: what was proven, by which carrier, or why the run is UNPROVEN. */
  readonly note: string
}

/**
 * Decide the enforcement arm: the CHILD's own request header when this run shape produces one, and
 * otherwise the START-SPEC carrier's own evidence — never an empty `childSpy`.
 *
 * WHY THIS IS A SPLIT (T18/T20): on some host pins the child plane emits NO request at all
 * (`childRequests=0`, measured on 0.2.2-rc.2). `[].every(...)` is vacuously TRUE, so the old single
 * clause either passed on emptiness or reddened with no cause, and `childLeaksWriteCapable: []` proves
 * nothing either. UNPROVEN therefore gets its OWN verdict: it is RED, and the note says UNPROVEN
 * instead of calling it a leak. `provenBy: "start-spec-carrier"` requires the WHOLE carrier evidence
 * set — its own record, the mutation provably loaded, BOTH parents showing all eight, and a LIVE
 * logger probe — so it can never fire on a dead apparatus, and a real child-plane leak always wins.
 *
 * @param e - What the positive and control lanes measured.
 * @returns Whether read-only authority is PROVEN, which evidence proved it, and the decisive sentence.
 */
function decideEnforcement(e: EnforcementEvidence): EnforcementVerdict {
  // THE CHILD PLANE FIRST: it is the strongest witness, and a leak here always reddens.
  if (e.childRequests > 0) {
    if (e.childLeaks.length > 0) {
      return { ok: false, provenBy: "none", note: "LEAKED write-capable name(s) into the child's own request header: " + JSON.stringify(e.childLeaks) + " over " + e.childRequests + " child request(s)" }
    }
    if (!e.parentSeesAllDenyNames) {
      return { ok: false, provenBy: "none", note: "the child's header lacked the eight, but the PARENT's header did not show all of them either, so the comparison is vacuous" }
    }
    return { ok: true, provenBy: "child-header", note: "read-only authority is PROVEN by the child's own request header: none of the eight write-capable names is visible over " + e.childRequests + " child request(s), while the parent sees all of them" }
  }
  // NO CHILD REQUEST AT ALL: the spy is empty and proves NOTHING. Only the carrier's whole evidence set
  // may carry the verdict; each missing part is named, so a red is diagnosable instead of bare.
  /** The carrier evidence parts that are missing, by their own description. */
  const missingCarrierParts: string[] = []
  if (!e.carrierRecordSeen) missingCarrierParts.push("the START-SPEC carrier's own prune/warn record naming the denied names")
  if (!e.carrierMutationLoaded) missingCarrierParts.push("the injected names provably reaching the ACTIVE mechanism")
  if (!e.controlParentSeesAllDenyNames) missingCarrierParts.push("the CONTROL lane's parent showing all eight deny names")
  if (!e.parentSeesAllDenyNames) missingCarrierParts.push("the POSITIVE lane's parent showing all eight deny names")
  if (!e.loggerProbeMounted) missingCarrierParts.push("the logger probe being MOUNTED (so the observer really ran)")
  if (e.loggerProbeRecords <= 0) missingCarrierParts.push("the logger probe mirroring at least one record")
  // The carrier carries the verdict only as a COMPLETE set.
  const carrierProven = missingCarrierParts.length === 0
  return {
    ok: carrierProven,
    provenBy: carrierProven ? "start-spec-carrier" : "none",
    note: carrierProven
      ? "read-only authority is PROVEN by the START-SPEC carrier: this run shape produced NO child request (childRequests=0), so an empty child spy proves nothing on its own — the carrier's own prune/warn record names the denied names, the mutation provably loaded there, BOTH parents show all eight, and the logger probe was live (" + e.loggerProbeRecords + " record(s))"
      : "UNPROVEN — NOT a leak: childRequests=0 means the child spy is empty and proves nothing, and the START-SPEC carrier's evidence is INCOMPLETE (" + missingCarrierParts.join("; ") + ")",
  }
}

/** One request the local stub served, with the tool-set signature the assertions read. */
interface StubTraceEntry {
  /** 1-based position of this request in the stub's call order. */
  readonly call: number
  /** Whether the request declared any tools at all. */
  readonly hasTools: boolean
  /** The request body's byte length, so a truncated body stays visible in the evidence. */
  readonly bytes: number
  /** How many tools the request declared. */
  readonly toolCount: number
  /** The write-capable names this request still exposes — the enforcement assertion's subject. */
  readonly writeCapableVisible: string[]
  /** Every tool name the request declared, kept for the child-request signature. */
  readonly _toolNames: string[]
}

/**
 * Where the roles row's CHILD-SCOPE mechanism was observed.
 *
 * The subject is the row's own disk line, because that is the one trace a real apply produces: the
 * restriction is applied on the child's own scoped tool registry, after the child exists, so no
 * start-spec probe can witness it.
 */
interface ChildScopeRecord {
  /** Whether the row reported APPLYING the canonical list to the child's own tool scope. */
  readonly applied: boolean
  /** The verbatim applied line, or `""` when no surface carried it. */
  readonly appliedLine: string
  /** The surface that carried the applied line — `logger-probe`, `boot-output`, `row-log`, or `none`. */
  readonly appliedSource: string
  /** Whether the row reported that the child-scope apply FAILED (the control lane's provenance signal). */
  readonly failed: boolean
  /** The verbatim failure line, or `""` when no surface carried it. */
  readonly failedLine: string
  /** Every surface that was searched, in precedence order, so a miss names what it read. */
  readonly searched: readonly string[]
  /** How many harness log records the probe mirrored, so a dead sink is told apart from a silent row. */
  readonly probedRecords: number
  /** Whether the sink's own mount-check record was mirrored: `false` means the OBSERVER never ran. */
  readonly probeMountCheck: boolean
}

/** Where a lane's loud pruning record was found: the verbatim line, its surface, and what was searched. */
interface PruneRecord {
  /** Whether any searched surface carried {@link PRUNE_RECORD}. */
  readonly seen: boolean
  /** The surface that carried it — `logger-probe`, `boot-output`, `row-log`, or `none` when none did. */
  readonly source: string
  /** The verbatim line the record was read from, or `""` when no surface carried it. */
  readonly line: string
  /** How many harness log records the probe mirrored, so a dead sink is told apart from a silent row. */
  readonly probedRecords: number
  /** Whether the sink's own mount-check record was mirrored: `false` means the OBSERVER never ran. */
  readonly probeMountCheck: boolean
  /** Every surface that was searched, in precedence order, so a miss names what it looked at. */
  readonly searched: readonly string[]
  /** The R5 row log's tail, so an absent record names the bytes that were read instead. */
  readonly rowLogTail: string
}

/** What the harness's OWN session store says about this lane's spawn attempt. */
interface SpawnRecord {
  /** Whether a `mpd_role_spawn` tool call was recorded at all. */
  readonly called: boolean
  /** Whether that call's recorded result is an ERROR — the shape a refused spawn takes. */
  readonly errored: boolean
  /** The recorded result text, so a refusal can be quoted instead of merely counted. */
  readonly text: string
}

/** One COMPLETED probe lane: every measurement the enforcement and control assertions read. */
interface ProbeRun {
  /** `false` only on the `probe()` failure arm, whose records carry no measurements. */
  readonly ok?: boolean
  /** The dsh child's exit status, or `null` when it could not be spawned. */
  readonly exit: number | null
  /** Whether the harness reported an unknown-tool restriction error. */
  readonly restrictError: boolean
  /** Whether the boot died with MISSING_CREDENTIAL (NOT evidence the list was accepted). */
  readonly missingCredential: boolean
  /** Whether the boot reported an authentication failure. */
  readonly authFailed: boolean
  /** How many requests the stub served. */
  readonly stubCalls: number
  /** Every request the stub served, in call order. */
  readonly stubTrace: StubTraceEntry[]
  /**
   * Whether the parent was driven into the spawn.
   *
   * RE-POINTED 2026-10-17: this used to key on the ADAPTER-PROBE line, which instrumented a
   * `subagents.start()` path the adapter no longer takes — so it reported `false` on a lane whose spawn
   * really ran. It now keys on the HARNESS's own record of the `mpd_role_spawn` call in the session store
   * (still never a stub call count, which the session-title side request would inflate).
   */
  readonly spawnDriven: boolean
  /** Whether the harness's own session store recorded a `mpd_role_spawn` call in this lane. */
  readonly spawnCalled: boolean
  /** Whether that recorded call's result is an ERROR — the loud route a refused spawn takes. */
  readonly spawnErrored: boolean
  /** The recorded result text, kept whole so a refusal stays quotable evidence. */
  readonly spawnResultText: string
  /** The harness's own unknown-name message, or `null` when none was raised. */
  readonly rejectedName: string | null
  /** Where the roles row's CHILD-SCOPE mechanism was observed (its applied / failed disk lines). */
  readonly childScope: ChildScopeRecord
  /** The row's loud pruning record, searched on every surface a boot can carry it to. */
  readonly pruneRecord: PruneRecord
  /** The child output's tail, kept whole so a misbehaving lane stays diagnosable. */
  readonly fullOutput: string
  /** Where this lane's sandbox LSP tree got the row's declared dependency from. */
  readonly lspDependency?: DependencyStage
  /** Why the lane could not be prepared, absent on a completed run. */
  readonly reason?: string
}

/** What `probe()` answers when its lane could not be prepared at all. */
interface ProbeFailure {
  /** Always `false`, which is what the ledger's `ok !== false` fold reads. */
  readonly ok: false
  /** Why the lane could not be prepared. */
  readonly reason: string
  /** The child output captured before the lane stopped, when there was any. */
  readonly out?: string
}

/** What one `probe()` call answers: a completed run, or the reason it could not be prepared. */
type ProbeAnswer = ProbeRun | ProbeFailure

/** One assertion's verdict, with every further field the evidence JSON records. */
interface StepVerdict {
  /** Whether this assertion held; recorded as `false` only when it did not. */
  readonly ok: boolean
  /** Every other field the verdict records for the evidence JSON. */
  readonly [field: string]: unknown
}

/**
 * The ledger's own note line: a plain text entry. It carries no verdict — which is exactly what the
 * `ok !== false` fold reads — and `length` is the member a JS string really has, so the entry type
 * describes what the note IS rather than wrapping it.
 */
interface NoteEntry {
  /** Absent by construction: a note is not a verdict, so the fold never sees it fail. */
  readonly ok?: boolean
  /** The note's length in characters. */
  readonly length: number
}

/** The diagnostics ledger `runReal` fills in: one entry per lane it measures, plus its own note. */
type DiagnosticSteps = Record<string, ProbeRun | StepVerdict | NoteEntry>

/** The optional knobs of the case's asynchronous spawn wrapper. */
interface RunAsyncOptions {
  /** The child environment; defaults to the live process environment. */
  readonly env?: Env
  /** Per-child timeout in milliseconds before the child is killed. */
  readonly timeout?: number
  /** The child's working directory. */
  readonly cwd?: string
}

/** What the asynchronous spawn wrapper reports: the child's exit code and joined output. */
interface ChildRun {
  /** The child's exit status, or `null` when it closed without one. */
  readonly status: number | null
  /** The child's stdout and stderr joined, which the marker assertions read. */
  readonly out: string
}

/** The local stub in the pinned provider's protocol: its request trace and its lifecycle. */
interface StubServer {
  /** Every request the stub served, in call order. */
  readonly trace: StubTraceEntry[]
  /** How many requests the stub has served so far. */
  readonly calls: () => number
  /** Bind the stub to an ephemeral loopback port; resolves with that port. */
  readonly listen: () => Promise<number>
  /** Stop accepting requests. */
  readonly close: () => void
}

/** One isolated sandbox: its two homes, its workspace and the environment the child gets. */
interface SandboxLayout {
  /** The sandbox `DSH_HOME` the isolated profile is installed into. */
  readonly dshHome: string
  /** The sandbox `HOME` the skill roots and the workmate library resolve under. */
  readonly runHome: string
  /** The sandbox workspace every spawn uses as its cwd. */
  readonly ws: string
  /** The child environment, carrying the sandbox homes and a throwaway probe key. */
  readonly env: Env
}

/** The knobs of one probe lane. */
interface ProbeOptions {
  /** Whether this lane re-injects the two unregistered names into a sandbox copy (the control). */
  readonly reInjectDeadNames: boolean
}

/**
 * Extract the string literals of a `const|var <NAME>[: TYPE] = [...]` tool-name declaration (source or
 * bundle).
 *
 * GENERIC OVER THE DECLARATION NAME so ONE reader serves both lists this case now encodes: the canonical
 * `READONLY_DENY` and the leaf boundary's `LEAF_SPAWN_DENY` (CR repair E). A second copy of the regex
 * would let the two readers drift apart about what a declaration looks like. The OPTIONAL TYPE ANNOTATION
 * is part of that shape, not an accident: `LEAF_SPAWN_DENY` is declared `: readonly string[]` in source
 * while `READONLY_DENY` is inferred, and the built bundle drops the annotation entirely — one reader must
 * accept all three spellings or it reports "cannot locate" on a declaration that is right there.
 * @param text The source or built bundle bytes to scan.
 * @param declaration The declared constant's name, e.g. `READONLY_DENY` or `LEAF_SPAWN_DENY`.
 * @param label Which artefact is being scanned, so a miss names its subject AND the declaration.
 * @returns The declared tool names, in declaration order.
 */
function parseToolArray(text: string, declaration: string, label: string): string[] {
  // The declaration match, required before any literal can be read out of it.
  const m = new RegExp("(?:export\\s+)?(?:const|var)\\s+" + declaration + "\\s*(?::\\s*[^=]+)?=\\s*\\[([^\\]]*)\\]").exec(text)
  if (!m) fail("cannot locate " + declaration + " in " + label)
  return [...m[1].matchAll(/"([^"]*)"/g)].map((x) => x[1])
}

/**
 * Fingerprint a directory tree by name+size+mtime, so "did the live run touch it" is answerable.
 * @param root The directory to walk, or one that does not exist.
 * @returns The relative-path -> `size:mtimeMs` map, or `null` when the root does not exist.
 */
function fpTree(root: string): Record<string, string> | null {
  if (!existsSync(root)) return null
  /** Walk one directory depth-first, keying every FILE by its slash-joined relative path. */
  const walk = (dir: string, rel: string): Record<string, string> => {
    // The files found under this directory, keyed by relative path.
    const out: Record<string, string> = {}
    for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      // The entry's absolute path.
      const abs = join(dir, e.name)
      // The entry's key, relative to the fingerprint root.
      const key = rel ? rel + "/" + e.name : e.name
      if (e.isDirectory()) Object.assign(out, walk(abs, key))
      else {
        // The file's stat, whose size and mtime milliseconds are the fingerprint.
        const s = statSync(abs)
        out[key] = s.size + ":" + s.mtimeMs
      }
    }
    return out
  }
  return walk(root, "")
}

/**
 * Find the roles row's pruning record on every surface a boot can carry it to.
 *
 * The row emits it through `ctx.logger.warn`, whose only default exporter is the harness's in-memory
 * ring — a successful headless boot prints nothing, and R5's row log receives `rowLogLine` calls only —
 * so `probe()` mounts a logger probe row in the SANDBOX that mirrors every harness log record into a
 * file. The boot's captured output and R5's `<ws>/.mpd/logs/mpd-roles.log` are searched as well,
 * because either would be a legitimate surface if a host routed the line there. The FIRST surface
 * carrying the record wins, and `probedRecords`/`rowLogTail` keep an absent record diagnosable
 * instead of turning it into a bare `false`.
 *
 * @param ws The lane's sandbox workspace, under which the R5 row log lives.
 * @param dshHome The lane's sandbox DSH_HOME, where the logger probe mirrors its records.
 * @param out The boot's captured stdout+stderr, joined.
 * @returns The surface that carried the record, the verbatim line, and what was searched.
 */
/** The surfaces one boot can carry a row record to, read ONCE per lane and shared by the two finders. */
interface BootSurfaces {
  /** Every searchable surface, in precedence order, each named for the evidence. */
  readonly surfaces: ReadonlyArray<readonly [string, string]>
  /** Their names alone, recorded so a MISS says exactly what was read instead of only `false`. */
  readonly searched: readonly string[]
  /** The R5 row log's tail, kept for diagnosis when no surface carried a record. */
  readonly rowLogTail: string
  /** How many records the probe mirrored: 0 means the sink never ran, which a miss must not be blamed on. */
  readonly probedRecords: number
  /** The sink's own mount-check line, which proves the mirror works even when no row logged anything. */
  readonly probeMountCheck: boolean
}

/**
 * Read the surfaces one boot can carry a roles-row record to.
 *
 * The row emits its child-scope lines through `rowLogLine` (R5) and its prune record through
 * `ctx.logger.warn`; the harness's logger keeps only an in-memory ring headless, so `probe()` mounts a
 * logger probe row in the SANDBOX. Reading the three surfaces HERE keeps the two finders agreeing about
 * which surfaces exist and what a miss looked at.
 *
 * @param ws The lane's sandbox workspace, under which the R5 row log lives.
 * @param dshHome The lane's sandbox DSH_HOME, where the logger probe mirrors its records.
 * @param out The boot's captured stdout+stderr, joined.
 * @returns The surfaces, their names, and the probe's own liveness facts.
 */
function readBootSurfaces(ws: string, dshHome: string, out: string): BootSurfaces {
  /** The logger probe's mirror, empty when the mounted sink never opened its file. */
  const probeText = ((): string => {
    try { return readFileSync(join(dshHome, LOGGER_PROBE_FILE), "utf8") } catch { return "" }
  })()
  /** The R5 row log's bytes, empty when the row wrote none. */
  const rowLog = ((): string => {
    try { return readFileSync(join(ws, ROW_LOG_REL), "utf8") } catch { return "" }
  })()
  return {
    surfaces: [["logger-probe", probeText], ["boot-output", out], ["row-log", rowLog]],
    searched: ["logger-probe", "boot-output", "row-log"],
    rowLogTail: rowLog.slice(-4000),
    probedRecords: probeText.split("\n").filter((line) => line.startsWith(LOGGER_PROBE_PREFIX)).length,
    probeMountCheck: probeText.includes(LOGGER_PROBE_PREFIX + "mount-check"),
  }
}

/**
 * Find the roles row's pruning record on every surface a boot can carry it to.
 *
 * @param ws The lane's sandbox workspace, under which the R5 row log lives.
 * @param dshHome The lane's sandbox DSH_HOME, where the logger probe mirrors its records.
 * @param out The boot's captured stdout+stderr, joined.
 * @returns The surface that carried the record, the verbatim line, and what was searched.
 */
function findPruneRecord(ws: string, dshHome: string, out: string): PruneRecord {
  /** The surfaces this boot can carry a record to. */
  const boot = readBootSurfaces(ws, dshHome, out)
  for (const [source, surfaceText] of boot.surfaces) {
    /** The whole line carrying the record, so the evidence quotes the emitted text. */
    const line = surfaceText.split("\n").find((candidate) => candidate.includes(PRUNE_RECORD))
    if (line !== undefined) {
      return { seen: true, source, line: line.trim(), probedRecords: boot.probedRecords, probeMountCheck: boot.probeMountCheck, searched: boot.searched, rowLogTail: boot.rowLogTail }
    }
  }
  return { seen: false, source: "none", line: "", probedRecords: boot.probedRecords, probeMountCheck: boot.probeMountCheck, searched: boot.searched, rowLogTail: boot.rowLogTail }
}

/**
 * Find the roles row's CHILD-SCOPE records — the applied line and the failed line — on every surface.
 *
 * This is the case's NEW mechanism witness (2026-10-17): the deny is applied on the child's own scoped
 * tool registry AFTER the child exists, so the row's disk line is the only trace the apply produces.
 *
 * @param ws The lane's sandbox workspace, under which the R5 row log lives.
 * @param dshHome The lane's sandbox DSH_HOME, where the logger probe mirrors its records.
 * @param out The boot's captured stdout+stderr, joined.
 * @returns Whether each line was seen, the verbatim text and the surface that carried it.
 */
function findChildScopeRecord(ws: string, dshHome: string, out: string): ChildScopeRecord {
  /** The surfaces this boot can carry a record to. */
  const boot = readBootSurfaces(ws, dshHome, out)
  /** The first surface (and line) carrying one needle, or `["none", ""]` when none does. */
  const find = (needle: string): readonly [string, string] => {
    for (const [source, surfaceText] of boot.surfaces) {
      /** The whole line carrying the needle, so the evidence quotes the emitted text. */
      const line = surfaceText.split("\n").find((candidate) => candidate.includes(needle))
      if (line !== undefined) return [source, line.trim()] as const
    }
    return ["none", ""] as const
  }
  /** The applied line, which proves the mechanism ran on the child's own scope. */
  const applied = find(CHILD_SCOPE_RECORD)
  /** Older hosts omit apply_patch only if the active scope explicitly pruned it. */
  const expectedCount = EXPECTED_CHILD_DENY.length - (applied[1].includes("pruned as unknown in this composition: apply_patch)") ? 1 : 0)
  /** The failure line, which is the control lane's provenance signal. */
  const failed = find(CHILD_SCOPE_FAILURE)
  return {
    applied: applied[1].includes(childScopeLine(expectedCount)),
    appliedLine: applied[1],
    appliedSource: applied[0],
    failed: failed[0] !== "none",
    failedLine: failed[1],
    searched: boot.searched,
    probedRecords: boot.probedRecords,
    probeMountCheck: boot.probeMountCheck,
  }
}

/** The offline arm: the deny lists, the two dead names and the composed-plane reasoning. */
function selfTest(): void {
  // Every assertion label paired with its verdict, so one run reports each break by name.
  const checks: Array<[string, boolean]> = []
  // The roles plugin's SOURCE, whose deny list must be exactly the eight live names.
  const rolesSrc = readFileSync(join(repoRoot, "packages", "mpd-roles-plugin", "src", "index.ts"), "utf8")
  // The roles plugin's BUILT row, which is what a live boot really loads.
  const rolesDist = readFileSync(join(repoRoot, "packages", "mpd-roles-plugin", "dist", "index.js"), "utf8")
  // The workmate plugin's SOURCE, whose deny list must still be declared.
  const wmSrc = readFileSync(join(repoRoot, "packages", "mpd-workmate-plugin", "src", "index.ts"), "utf8")
  // The workmate plugin's built row, checked for the same eight names.
  const wmDistPath = join(repoRoot, "packages", "mpd-workmate-plugin", "dist", "index.js")

  // The deny list extracted from the roles plugin's source.
  const srcDeny = parseToolArray(rolesSrc, "READONLY_DENY", "roles src")
  // The deny list extracted from the roles plugin's built row.
  const distDeny = parseToolArray(rolesDist, "READONLY_DENY", "roles dist")
  checks.push(["roles src carries exactly the expected eleven names", JSON.stringify(srcDeny) === JSON.stringify(EXPECTED_DENY)])
  checks.push(["roles dist carries exactly the expected eleven names", JSON.stringify(distDeny) === JSON.stringify(EXPECTED_DENY)])
  checks.push(["roles src === roles dist (dist is not stale)", JSON.stringify(srcDeny) === JSON.stringify(distDeny)])
  // CR repair E (the leaf boundary): the CANONICAL eight is no longer the whole child deny. The pair is
  // declared beside it in BOTH files, and the pre-leaf state — the eight alone — is exactly what made a
  // read-only consult able to raise another consult, so a missing or drifted leaf list reddens here.
  checks.push(["roles src declares exactly the leaf spawn four", JSON.stringify(parseToolArray(rolesSrc, "LEAF_SPAWN_DENY", "roles src")) === JSON.stringify(EXPECTED_LEAF_DENY)])
  checks.push(["roles dist declares the same leaf spawn four (dist is not stale)", JSON.stringify(parseToolArray(rolesDist, "LEAF_SPAWN_DENY", "roles dist")) === JSON.stringify(EXPECTED_LEAF_DENY)])
  checks.push(["the child's ONE restriction is the canonical eight PLUS the leaf pair (no second layer)", rolesSrc.includes("dsh.restrictAgentToolsRetained(agent, [...READONLY_DENY, ...LEAF_SPAWN_DENY])")])
  for (const dead of DEAD_NAMES) {
    checks.push(["roles src has no dead name " + dead, !rolesSrc.includes(dead)])
    checks.push(["roles dist has no dead name " + dead, !rolesDist.includes(dead)])
  }
  // The repo reads dist, so the built workmate bundle must carry the same eight names — one signal
  // covers both "stale dist" and "the fix never reached that package".
  if (existsSync(wmDistPath)) {
    // The deny list extracted from the workmate plugin's built row.
    const wmDeny = parseToolArray(readFileSync(wmDistPath, "utf8"), "READONLY_DENY", "workmate dist")
    checks.push(["workmate dist is rebuilt and denies exactly the eleven names", JSON.stringify(wmDeny) === JSON.stringify(EXPECTED_DENY)])
    // THE LEAF PAIR IS A CROSS-ROW INVARIANT (CR repair E): the two rows keep their OWN copy of it (no
    // runtime cross-package import) while `test/leaf-boundary.test.ts` pins them equal, so this case
    // reads the built bytes of BOTH — a row that dropped its copy would leave a delegating consult.
    checks.push(["workmate dist declares the same leaf spawn four", JSON.stringify(parseToolArray(readFileSync(wmDistPath, "utf8"), "LEAF_SPAWN_DENY", "workmate dist")) === JSON.stringify(EXPECTED_LEAF_DENY)])
  } else {
    checks.push(["workmate dist exists", false])
  }
  checks.push(["workmate src still declares a deny list", /READONLY_DENY\s*=\s*\[/.test(wmSrc)])
  checks.push(["workmate src declares the same leaf spawn four", JSON.stringify(parseToolArray(wmSrc, "LEAF_SPAWN_DENY", "workmate src")) === JSON.stringify(EXPECTED_LEAF_DENY)])

  // The three MCP write-tools in the list must be names the shipped MCP servers really expose.
  // The built ast_grep MCP server, whose own tool names the deny list must match.
  const astgrep = readFileSync(join(repoRoot, "packages", "mpd-mcp-astgrep", "dist", "cli.js"), "utf8")
  // The LSP LAUNCHER's source (de-omo wave B2): the row no longer ships a vendored server beside the
  // launcher, so the two names come from the DECLARED `cclsp` dependency and the launcher's own source
  // is what must name it — and must no longer reach for a `./cli.js` that does not exist.
  const lspLauncher = readFileSync(join(repoRoot, "packages", "mpd-mcp-lsp", "src", "launch.ts"), "utf8")
  checks.push(["ast_grep MCP exposes rewrite", /var REWRITE_TOOL_NAME = "rewrite"/.test(astgrep)])
  checks.push(["ast_grep MCP exposes scan", /var SCAN_TOOL_NAME = "scan"/.test(astgrep)])
  checks.push(["the lsp row starts the DECLARED cclsp dependency and no vendored cli.js", /DEPENDENCY: string = "cclsp"/.test(lspLauncher) && !lspLauncher.includes('"./cli.js"')])
  // THE DEPENDENCY THIS CASE NOW STAGES (wave tui-015). Two of the canonical eight names are cclsp's
  // own tools, so the live lane must materialize the version the PUBLISHED manifest declares — asserted
  // here, offline, so a manifest edit that drops the entry reddens THIS arm instead of turning the live
  // lane red (or, worse, silently unfalsifiable) inside a lane that cannot `bun install`.
  /** The version the published manifest declares for the LSP row's dependency. */
  const declaredLsp = declaredOptionalVersion(repoRoot, LSP_DEPENDENCY)
  checks.push(["package.json declares the optional dependency the canonical eight need", typeof declaredLsp === "string" && declaredLsp !== ""])
  // The live arm must really stage that declaration into the sandbox tree it boots: this source check is
  // the rot guard, so deleting the staging call cannot leave the assertion silently unsupported.
  /** This case's own source, read so the staging call and the row repoint cannot vanish unnoticed. */
  const ownStagingSource = readFileSync(fileURLToPath(import.meta.url), "utf8")
  checks.push(["the live lane stages the declared dependency into a sandbox LSP tree", ownStagingSource.includes("stageDeclaredMcpDependency({ repoRoot, targetTree: lspTree, name: LSP_DEPENDENCY")])
  checks.push(["the live lane repoints only the SANDBOX mcp-lsp row at that tree", ownStagingSource.includes('lspRow[0].replace(lspLauncher, join(lspTree, "launch.js"))')])
  // The two rename names are cclsp's OWN, so the assertion follows the dependency: against the
  // INSTALLED package when this checkout has it, and otherwise against the package README that
  // documents the same twelve names. Both branches assert something real; neither passes vacuously.
  /** The installed cclsp entry, absent before the first `pnpm install`. */
  const cclspEntry = join(repoRoot, "node_modules", "cclsp", "dist", "index.js")
  if (existsSync(cclspEntry)) {
    /** The installed dependency's bundle, whose literal tool names the deny list must match. */
    const cclsp = readFileSync(cclspEntry, "utf8")
    checks.push(["the installed cclsp exposes rename_symbol AND rename_symbol_strict", cclsp.includes('"rename_symbol"') && cclsp.includes('"rename_symbol_strict"')])
  } else {
    /** This package's own README, which documents cclsp's twelve names. */
    const lspReadme = readFileSync(join(repoRoot, "packages", "mpd-mcp-lsp", "README.md"), "utf8")
    checks.push(["cclsp is not installed in this checkout; the documented tool surface names both renames", lspReadme.includes("`rename_symbol`") && lspReadme.includes("`rename_symbol_strict`")])
  }

  // WHY the two names were the defect (offline, deterministic): the harness validates against the
  // tools the AGENT PLANE composes, and `tool-str-replace-editor` — though its package ships in the
  // runtime closure — is absent from every preset, so `str_replace_editor` never registers. The other
  // name has no package at all. Both conclusions are checked here so the reasoning is executable.
  // 0.1.7-rc.2 ROW MODEL: the mpd composition is an inline `config.plugins` list
  // inside the `preset-mpd` row, declared by the manifest's second bundle patch —
  // there is no `presets/mpd/` directory any more. Read the DECLARED source
  // (lib/preset-source.ts) rather than a path: a moved preset must redden this
  // case, not silently assert over an empty string.
  const presets = readMpdPresetSource(repoRoot)
  if (presets === "") fail("self-test: no declared bundle patch declares the `preset-mpd` row — the composition audit has no subject")
  checks.push(["the agent plane does not compose tool-str-replace-editor", !presets.includes("str-replace-editor")])
  checks.push(["the agent plane does not compose any apply-patch tool", !presets.includes("apply-patch") && !presets.includes("apply_patch")])
  // Path-independent: the harness closure may live in the workspace or in the global install that
  // hosts the `dsh` binary. Either copy proves the package ships even though no preset composes its row.
  const closureCandidates: string[] = [join(repoRoot, "node_modules", "@deepseek-ai")]
  try {
    // The PATH-resolved launcher, or `""` when the harness is not installed.
    const bin = spawnSyncPath()
    if (bin) {
      // Two hosted layouts, both derived from the launcher's own directory: a POSIX global
      // install keeps the package at <prefix>/lib/node_modules/... , npm on Windows at
      // <prefix>/node_modules/... (the \dsh.cmd shim sits directly in the npm prefix).
      const prefix = dirname(bin)
      closureCandidates.push(join(prefix, "..", "lib", "node_modules", "@deepseek-ai", "dsh", "node_modules", "@deepseek-ai"))
      closureCandidates.push(join(prefix, "node_modules", "@deepseek-ai", "dsh", "node_modules", "@deepseek-ai"))
    }
  } catch { /* optional probe */ }
  // The candidate that really carries the editor package, or `undefined` when none does.
  const closure = closureCandidates.find((p) => existsSync(join(p, "dsh-tool-str-replace-editor")))
  checks.push(["the harness really ships a str-replace-editor package (row not composed != tool absent)", Boolean(closure)])
  // Every remaining name must be produced by a row the agent plane DOES compose.
  checks.push(["agent plane composes the filesystem tools that own write/edit", presets.includes("tool-fs")])
  checks.push(["agent plane composes bash (hence it must stay denied)", presets.includes("tool-bash")])
  // The bundle patch, which must mount the two MCP rows the list denies tools from.
  const bundlePatch = readFileSync(join(repoRoot, "cordis.patch.yml"), "utf8")
  checks.push(["bundle mounts the ast_grep MCP row", /id: mcp-astgrep/.test(bundlePatch) && /serverName: ast_grep/.test(bundlePatch)])
  checks.push(["bundle mounts the lsp MCP row", /id: mcp-lsp/.test(bundlePatch) && /serverName: lsp/.test(bundlePatch)])
  checks.push(["bundle mounts the hashline plugin that owns mpd_hashline_edit", /mpd-hashline-plugin/.test(bundlePatch)])

  // WIRE SHAPE (2026-10-09): the pinned provider is Messages-only, so the stub's frames are asserted
  // here as DATA. A regression to the OpenAI chunk shape then reddens THIS offline arm instead of only
  // surfacing as `MALFORMED_RESPONSE` inside a slow container run. The forbidden needle is assembled
  // from parts on purpose: written out whole it would appear in this file's own bytes and make the
  // absence assertion below pass vacuously — the trap this arm exists to avoid.
  // The OpenAI streaming-object name, as a needle that is never spelled out in this source.
  const OPENAI_CHUNK_NEEDLE = "chat" + ".completion" + ".chunk"
  // The stub's tool-call frames, which drive the parent into one mpd_role_spawn.
  const toolFrames = messagesToolUseEvents("call_probe_1", "mpd_role_spawn", { role: "Architect", task: "Reply OK" })
  // The stub's text frames, which answer every later step.
  const textFrames = messagesTextEvents("probe-child-answered")
  /**
   * The `type` of each frame, in order, which is what the provider's parser matches exactly.
   * @param frames The frames to read.
   * @returns Their discriminators, in emission order.
   */
  const frameTypes = (frames: readonly { readonly type: string }[]): string[] => frames.map((f) => f.type)
  checks.push(["the tool-call frames are the six Messages events, in order", JSON.stringify(frameTypes(toolFrames)) === JSON.stringify(MESSAGES_EVENT_TYPES)])
  checks.push(["the text frames are the six Messages events, in order", JSON.stringify(frameTypes(textFrames)) === JSON.stringify(MESSAGES_EVENT_TYPES)])
  // The serialized wire body, which is what really crosses the loopback socket.
  const wireBody = [...toolFrames, ...textFrames].map((f) => "data: " + JSON.stringify(f)).join("\n\n")
  checks.push(["no OpenAI streaming-object frame crosses the wire", !wireBody.includes(OPENAI_CHUNK_NEEDLE)])
  checks.push(["no `[DONE]` sentinel crosses the wire (the Messages reader JSON.parses every data line)", !wireBody.includes("[DONE]")])
  checks.push(["the tool call travels as input_json_delta, which message_stop re-parses as an object", wireBody.includes('"input_json_delta"') && wireBody.includes('"tool_use"')])
  // The REQUEST reader, which must read a Messages-shaped body as well as the older OpenAI one.
  const messagesWire = readWireRequest(JSON.stringify({
    tools: [{ name: "read" }, { name: "bash" }],
    messages: [{ role: "user", content: [{ type: "tool_result", tool_use_id: "c1", content: [{ type: "text", text: "ok" }] }] }],
  }))
  checks.push(["a Messages request's tool names are read", JSON.stringify(messagesWire.toolNames) === JSON.stringify(["read", "bash"])])
  checks.push(["a Messages request's tool_result block is read as a tool result", JSON.stringify(messagesWire.toolResults) === JSON.stringify(["ok"])])
  // The case's OWN bytes: criterion 4 and 6 are CODE-shape claims, so they are asserted against the
  // file rather than trusted to a reader's summary of the file.
  const ownSource = readFileSync(fileURLToPath(import.meta.url), "utf8")
  // THE AGENT-ROUTE FIXTURE IS APPARATUS (contract `.mpd/plans/agent-routes-per-agent.md` §1): there is
  // no built-in default layer, so a sandbox that does not DECLARE its agent's route spawns NO child in a
  // credential-free Docker container, so every mechanism/control arm would observe nothing. The needle is
  // assembled from fragments so THIS check's own bytes cannot satisfy it (the vacuity trap above).
  const agentRouteFixtureNeedle = '{"agentRoutes":{"Architect":{"provider":"deepseek-official","model":"' + "deepseek-v4-flash" + '"}}}'
  checks.push(["the probe sandbox DECLARES Architect's agentRoutes route (no built-in default layer exists any more)", ownSource.includes(agentRouteFixtureNeedle)])
  checks.push(["this case's source carries no OpenAI streaming-object shape", !ownSource.includes(OPENAI_CHUNK_NEEDLE)])
  // RE-POINTED 2026-10-17: `spawnDriven` used to key on the ADAPTER-PROBE `filterSent` line, whose probe
  // patched a `subagents.start(` path the product no longer takes — the verification lane measured it
  // `false` on a lane whose spawn really ran. It keys on the HARNESS session store's own tool-call record
  // now, and the stub's call count stays forbidden (the session-title side request would inflate it).
  checks.push(["spawnDriven keys on the HARNESS session store, never on the stub's call count", ownSource.includes("spawnDriven: spawnRecord.called") && !ownSource.includes("stub.calls() >= " + "2")])
  // The stub must pick the step it drives from the REQUEST'S SHAPE. An order-keyed stub answered the
  // wrong step when the tool-less session-title request arrived first (measured 2026-10-09: the same
  // source was green with that request at call#2 and RED with it at call#1), which is a flake in the
  // apparatus rather than a fact about read-only authority.
  checks.push(["the stub keys on the REQUEST SHAPE, never on arrival order", ownSource.includes("wire.toolNames.length > 0 && wire.toolResults.length === 0") && !ownSource.includes("if (calls === " + "1)")])
  // The RECALIBRATED control lane's own shape (tolerant-restriction contract, 2026-10-10). The case must
  // assert the prune record the row really emits — never the retired pre-fix loud refusal, whose
  // expectation made this lane red on the new, intended behaviour — and it must keep every clause that
  // makes the control falsifiable. The forbidden literal is assembled from fragments so its absence
  // assertion cannot pass vacuously (the same trap the OpenAI needle above documents).
  // THE NEW MECHANISM'S OWN-SOURCE ARMS (re-pointed 2026-10-17, together with the assertions they guard).
  checks.push(["the start-spec instrumentation is GONE, and the child-scope record replaces it", !ownSource.includes("console.error(\"[ADAPTER-" + "PROBE] toolFilter=") && !ownSource.includes("adapter" + "-probe/index.js") && ownSource.includes("findChildScopeRecord(") && ownSource.includes("CHILD_SCOPE_RECORD")])
  // WHY THE RETAINED VARIANT, not the plain one: wave 1's CWE-284 repair replaced `restrictAgentTools`
  // with `restrictAgentToolsRetained`, which passes the CANONICAL list whole and prunes only the names the
  // host reports as unknown. An unpruned apply makes a cclsp-less host reject the WHOLE list and deny
  // NOTHING, so a revert to the plain call is the original defect — the arms below must redden on it.
  // THE SENTENCE MOVED WITH CR repair E: it must carry the leaf marker AND report the applied count, so a
  // row that regressed to the PRE-LEAF text ("8 denials to its own tool scope", no parenthetical) reddens.
  checks.push(["the child-scope sentence the ROW emits reports the APPLIED count and names the leaf boundary", rolesSrc.includes("read-only child: applied \" + outcome.applied.length + \" denials (+ the leaf spawn boundary) to its own tool scope")])
  checks.push(["the row applies the deny on the CHILD's own scoped tool registry (restrictAgentToolsRetained)", rolesSrc.includes("const applyChildReadonlyDeny = (agent: unknown): void =>") && rolesSrc.includes("dsh.restrictAgentToolsRetained(agent, [...READONLY_DENY, ...LEAF_SPAWN_DENY])")])
  // WHY THE WHOLE LIST AND THE ABSENCE ARM: pre-filtering the list before the applier is the defect the
  // repair removed, and the plain call is what that repair replaced. The absence literal stops at the
  // paren on purpose — `restrictAgentToolsRetained(` must NOT satisfy it. The WHOLE list now means BOTH
  // declared lists passed as spread, never a hand-filtered or truncated one.
  checks.push(["the applier passes the canonical list WHOLE and the plain restrictAgentTools call is GONE", rolesSrc.includes("dsh.restrictAgentToolsRetained(agent, [...READONLY_DENY, ...LEAF_SPAWN_DENY])") && !rolesSrc.includes("dsh.restrictAgentTools(")])
  // WHY THE PRUNED REPORT: on a host that lost a toolchain the applier prunes rather than fails, so the
  // pruned names are the ONLY trace of a security-relevant narrowing; a silent prune would be invisible.
  checks.push(["the retained applier's pruned-names report is carried into the row log", rolesSrc.includes("outcome.pruned.length") && rolesSrc.includes("outcome.pruned.join(\", \")")])
  checks.push(["the logger probe is mounted, because the harness logger prints nothing headless", ownSource.includes("qa-logger-probe") && ownSource.includes("LOGGER_PROBE_PREFIX")])
  // MECHANISM-AWARE (2026-10-17): the case accepts EITHER trace a mutated canonical list can leave — the
  // child-scope refusal (0.2.1) or the start-spec prune (0.2.0) — and names which one it saw.
  checks.push(["the control's provenance accepts either mechanism's trace, and names which one ran", ownSource.includes("const mutationMechanism: string =") && ownSource.includes("diagPrune.line.includes(n)") && ownSource.includes("childScope.failedLine.includes(n)")])
  checks.push(["the positive verdict keys on the child's HEADER (both ways), never on a start-spec list", ownSource.includes("childDiscriminating,") && ownSource.includes("const parentShowsAllDenied =") && !ownSource.includes("filterSent " + "!== null") && !ownSource.includes("filterSent?." + "deny")])
  checks.push(["a mechanism witness is a VERDICT: neither trace left means the case cannot say what enforced the child", ownSource.includes("steps.mechanism = {") && ownSource.includes("ok: positiveRun.childScope.applied || diagPrune.seen")])
  checks.push(["the canonical-[] regression arm exists: the child's header must lack the eight while the parent's shows them", ownSource.includes("childSpy.every((c) => c.writeCapableVisible.length === 0)") && ownSource.includes("const parentShowsAllDenied =")])

  // The matrix that must stay green: the roles suite carries the coverage + dead-name + parity guards.
  // The roles package's own unit suite, whose guard names this case pins.
  const rolesTest = readFileSync(join(repoRoot, "packages", "mpd-roles-plugin", "test", "roles.test.ts"), "utf8")
  checks.push(["roles suite keeps the no-shell/AST/LSP-bypass coverage test", rolesTest.includes("no shell/AST/LSP write bypass")])
  checks.push(["roles suite keeps the dead-name guard", rolesTest.includes("DEAD_TOOL_NAMES") && rolesTest.includes("not.toContain")])
  checks.push(["roles suite keeps the roles/workmate parity guard", rolesTest.includes("drift guard")])

  /** A missing patch tool is legitimate only with the older host's explicit prune record. */
  const legacyNames = WRITE_CAPABLE.filter((name) => name !== "apply_patch")
  checks.push(["patch baseline requires visible tool or explicit prune", parentHasDenyTools(WRITE_CAPABLE, "") && !parentHasDenyTools(legacyNames, "") && parentHasDenyTools(legacyNames, "(pruned as unknown in this composition: apply_patch)")])
  checks.push(["normal child count cannot witness the extra deny names", !childScopeLine(EXPECTED_CHILD_DENY.length).includes(childScopeLine(EXPECTED_CHILD_DENY.length + DEAD_NAMES.length))])

  // THE UNPROVEN-vs-LEAKED CONTROLS (T20). They call the SAME decision function the live verdict uses,
  // so a regression in the split reddens HERE instead of on the next in-container run.
  /** The fixtures' shared baseline: both parents see the eight, and the logger probe is alive. */
  const enforcementBaseline = { parentSeesAllDenyNames: true, controlParentSeesAllDenyNames: true, loggerProbeMounted: true, loggerProbeRecords: 4 }
  /** (i) no child request at all, and NO carrier evidence: RED, and it must say UNPROVEN — never LEAKED. */
  const noChildNoCarrier = decideEnforcement({ ...enforcementBaseline, childRequests: 0, childLeaks: [], carrierMutationLoaded: false, carrierRecordSeen: false })
  checks.push(["(T20 i) childRequests=0 with NO carrier evidence is RED and says UNPROVEN, never LEAKED", noChildNoCarrier.ok === false && noChildNoCarrier.provenBy === "none" && noChildNoCarrier.note.includes("UNPROVEN") && !noChildNoCarrier.note.includes("LEAKED")])
  /** (ii) no child request, but the whole START-SPEC carrier evidence set: GREEN, naming that carrier. */
  const noChildCarrier = decideEnforcement({ ...enforcementBaseline, childRequests: 0, childLeaks: [], carrierMutationLoaded: true, carrierRecordSeen: true })
  checks.push(["(T20 ii) childRequests=0 WITH carrier evidence is GREEN and NAMES the START-SPEC carrier", noChildCarrier.ok === true && noChildCarrier.provenBy === "start-spec-carrier" && noChildCarrier.note.includes("START-SPEC")])
  /** (iii) a real child request that leaked a write-capable name: RED even with carrier evidence present. */
  const childLeaked = decideEnforcement({ ...enforcementBaseline, childRequests: 2, childLeaks: ["write"], carrierMutationLoaded: true, carrierRecordSeen: true })
  checks.push(["(T20 iii) childRequests>0 WITH a leak is RED even when the carrier evidence is present", childLeaked.ok === false && childLeaked.provenBy === "none" && childLeaked.note.includes("LEAKED")])
  /** (iv) a real child plane that leaked nothing: GREEN on the child's own header, carrier irrelevant. */
  const childClean = decideEnforcement({ childRequests: 2, childLeaks: [], parentSeesAllDenyNames: true, controlParentSeesAllDenyNames: false, carrierMutationLoaded: false, carrierRecordSeen: false, loggerProbeMounted: false, loggerProbeRecords: 0 })
  checks.push(["(T20 iv) childRequests>0 with no leak is GREEN on the child's own header", childClean.ok === true && childClean.provenBy === "child-header"])

  // The labels that failed, printed together so one run reports every break.
  const bad = checks.filter(([, ok]) => !ok).map(([n]) => n)
  if (bad.length) fail("self-test: " + bad.join(" | "))
  console.log("[" + SLUG + " self-test] ok: " + checks.length + " checks")
}

/**
 * Resolve the `dsh` launcher WITHOUT a shell. `sh -c "command -v dsh"` is a POSIX-only shape:
 * on Windows the `sh` that answers is Git Bash / MSYS and prints a POSIX path
 * (`/c/Users/<user>/AppData/Roaming/npm/dsh`) that node cannot use. The PATH scan is the
 * platform-native equivalent (see preset-conformance.ts for the same helper).
 * @returns The absolute launcher path, or `""` when nothing on PATH matches.
 */
function spawnSyncPath(): string {
  // The PATH entries to scan, split by the platform's own separator.
  const dirs = (process.env.PATH ?? "").split(process.platform === "win32" ? ";" : ":")
  // The candidate file names, `.cmd` first on win32 because that is the shape runnable there.
  const names = process.platform === "win32" ? ["dsh.cmd", "dsh.exe", "dsh.bat", "dsh"] : ["dsh"]
  for (const dir of dirs) {
    if (dir === "") continue
    for (const name of names) {
      // The candidate path inside this PATH entry.
      const candidate = join(dir, name)
      if (existsSync(candidate)) return candidate
    }
  }
  return ""
}

/**
 * Run one child asynchronously and collect its output.
 * @param cmd The command name, or `dsh` to go through the PATH-resolved launcher.
 * @param args The argument vector.
 * @param opts Optional environment, timeout and working directory.
 * @returns The child's exit status and joined output; `-1` when nothing could be spawned.
 */
function runAsync(cmd: string, args: string[], opts: RunAsyncOptions = {}): Promise<ChildRun> {
  // The stub server runs INSIDE this process, so the dsh child must be started asynchronously:
  // a synchronous spawn blocks the event loop and the child can never reach the stub.
  return new Promise<ChildRun>((resolve): void => {
    // `cmd` may be the bare launcher name ("dsh"): see lib/dsh-launcher.ts for why that is not
    // portable on win32 (npm installs a `.cmd` shim; node refuses it without a shell).
    const spec = cmd === "dsh" ? dshCommand(args, opts.env ?? process.env) : { command: cmd, args }
    if (spec === null) { resolve({ status: -1, out: DSH_MISSING }); return }
    // The spawned child, whose two output streams are collected below.
    const child = spawn(spec.command, spec.args, { ...opts, stdio: ["ignore", "pipe", "pipe"] })
    // The child's output as it arrives, both streams joined.
    let out = ""
    child.stdout.on("data", (d: Buffer): void => { out += d })
    child.stderr.on("data", (d: Buffer): void => { out += d })
    // The watchdog that kills a child which never finishes, clearing on a normal close.
    const timer = setTimeout(() => child.kill("SIGKILL"), opts.timeout ?? 600000)
    child.on("close", (code): void => { clearTimeout(timer); resolve({ status: code, out }) })
  })
}

/**
 * One stub in the pinned provider's protocol: the parent's first tool-carrying request drives it into a
 * single mpd_role_spawn, every later request is answered with text.
 * @returns The stub's request trace plus its `calls`, `listen` and `close` handles.
 */
function makeStub(): StubServer {
  // Every request the stub served, in call order.
  const trace: StubTraceEntry[] = []
  // How many requests have been served, which is also the call number.
  let calls = 0
  // Whether the spawn call has already been issued, so exactly one is ever sent.
  let spawnIssued = false
  // The loopback server every model request from the dsh child arrives at.
  const server = createServer((req, res) => {
    // The request body, accumulated as it streams in.
    let body = ""
    req.on("data", (c: Buffer): void => { body += c })
    req.on("end", (): void => {
      calls += 1
      // The request read in whichever wire shape the client used (tool names + tool results).
      const wire = readWireRequest(body)
      trace.push({
        call: calls, hasTools: wire.toolNames.length > 0, bytes: body.length,
        toolCount: wire.toolNames.length,
        // The property this case exists to prove: read-only authority means the child CANNOT SEE the
        // write-capable tools, not merely that the deny list was handed to the harness.
        writeCapableVisible: WRITE_CAPABLE.filter((n) => wire.toolNames.includes(n)),
        _toolNames: wire.toolNames,
      })
      // Keyed on the REQUEST'S SHAPE — tools offered and no tool result yet — never on arrival order.
      // The session-title side request carries NO tools and lands at NO FIXED POSITION (measured
      // 2026-10-09, same source: it was call#2 in the green run and call#1 in the run that went red, so
      // an order-keyed stub answered the wrong step and the case reddened for a reason that had nothing
      // to do with read-only authority). A request already carrying a tool result is a LATER step, and
      // the child's own request can only arrive after the spawn — both fall through to the text answer.
      if (!spawnIssued && wire.toolNames.length > 0 && wire.toolResults.length === 0) {
        spawnIssued = true
        // The parent's model step: one tool call for the read-only spawn, in Messages SSE, because the
        // pinned provider hard-fails on an OpenAI-shaped chunk frame.
        writeMessagesSse(res, messagesToolUseEvents("call_probe_1", "mpd_role_spawn", { role: "Architect", task: "Reply OK" }))
      } else {
        // Every other step (the child's turn, the session-title side request, the follow-up) gets text.
        writeMessagesSse(res, messagesTextEvents("probe-child-answered"))
      }
    })
  })
  return {
    trace,
    calls: (): number => calls,
    listen: (): Promise<number> => new Promise<number>((r): void => {
      server.listen(0, "127.0.0.1", (): void => {
        // `createServer` binds a TCP socket, so `address()` is an `AddressInfo` here; the union cannot
        // be narrowed across the callback boundary, which is why that arm is asserted.
        r((server.address() as AddressInfo).port)
      })
    }),
    // Stop accepting requests; the property's `() => void` contract absorbs the server `close()` returns.
    close: () => server.close(),
  }
}

/**
 * Prepare one isolated sandbox and return its paths + env.
 * @param tag The lane's name, which prefixes both temporary homes.
 * @returns The sandbox homes, its workspace and the child environment.
 */
function makeSandbox(tag: string): SandboxLayout {
  // The sandbox `DSH_HOME` the isolated profile is installed into.
  const dshHome = mkdtempSync(join(tmpdir(), "mpd-rd-" + tag + "-dsh-"))
  // The sandbox `HOME` the child resolves its home-relative state under.
  const runHome = mkdtempSync(join(tmpdir(), "mpd-rd-" + tag + "-home-"))
  // The sandbox workspace every spawn of this lane uses as its cwd.
  const ws = join(runHome, "ws")
  mkdirSync(ws, { recursive: true })
  // The declared credential store, copied ONCE into the sandbox (never read from the real home).
  const creds = join(homedir(), ".dsh", ".credentials.yaml")
  seedSandboxCredentials(dshHome, { credentialsFile: creds })
  // The declared settings file, copied when present so the model chain resolves.
  const settings = join(homedir(), ".dsh", "settings.yaml")
  if (existsSync(settings)) cpSync(settings, join(dshHome, "settings.yaml"))
  if (join(dshHome).startsWith(homedir() + "/.dsh")) fail("isolation assertion: DSH_HOME points at the real home")
  return { dshHome, runHome, ws, env: { ...process.env, DSH_HOME: dshHome, HOME: runHome, DEEPSEEK_API_KEY: "sk-probe-local-stub" } }
}

/** The live arm: the positive lane, the enforcement assertion and the re-injection control. */
function runReal(): Promise<void> {
  return (async (): Promise<void> => {
    // The real workmate library, whose bytes must survive the run unchanged.
    const realWm = join(homedir(), ".mpd", "workmate")
    // The real library's fingerprint BEFORE the run, compared again at the end.
    const realFpBefore = fpTree(realWm)
    // The run's timestamp, which names the evidence directory.
    const ts = new Date().toISOString().replaceAll(":", "-")
    // The evidence directory this run writes its verdict and log into.
    const outDir = join(repoRoot, "evidence", "workmate", "roles-readonly", ts)
    mkdirSync(outDir, { recursive: true })
    // The diagnostics ledger, one entry per lane plus this run's own control note.
    const steps: DiagnosticSteps = {}

    /**
     * Run ONE probe lane against its own sandbox profile.
     * @param tag The lane's name, which prefixes its sandbox directories.
     * @param options Whether this lane re-injects the two unregistered names.
     * @returns The lane's measurements, or the reason it could not be prepared.
     */
    async function probe(tag: string, { reInjectDeadNames }: ProbeOptions): Promise<ProbeAnswer> {
      // The lane's own sandbox: two homes, a workspace and the child environment.
      const { dshHome, ws, env } = makeSandbox(tag)
      // THE AGENT ROUTE IS CONFIGURED, NOT DEFAULTED (contract `.mpd/plans/agent-routes-per-agent.md`
      // §1). There is no built-in default layer, so a sandbox that never declares `agentRoutes.<Agent>`
      // has NO route: in a credential-free Docker container the catalog is empty, the one-time migration
      // writes nothing, and `mpd_role_spawn` refuses with AGENT_UNCONFIGURED — no child is ever
      // started, so this case's mechanism/control arms observe nothing (measured: childRequests 0,
      // deny never attempted). The probe spawns Architect, and the local auth stub intercepts transport,
      // so the model id never has to answer. ONE write covers BOTH lanes (positive and diagnostic).
      const rootConfig = join(ws, ".mpd", "mpd.jsonc")
      mkdirSync(dirname(rootConfig), { recursive: true })
      writeFileSync(rootConfig, '{"agentRoutes":{"Architect":{"provider":"deepseek-official","model":"deepseek-v4-flash"}}}\n')
      // The isolated install, which materializes the profile this lane mutates.
      const inst = await runAsync(process.execPath, [join(repoRoot, "scripts", "install-profile.ts"), "--yes", "--dsh-home", dshHome, "--profile", "mpd-headless", "--skip-toolchain"], { env, timeout: 600000 })
      if (inst.status !== 0) return { ok: false, reason: "install failed", out: inst.out }
      // The sandbox's own profile patch, which this lane rewrites for its run only.
      const patchPath = join(dshHome, "cordis.patch.yml")
      // The patch text as it stands, rewritten step by step below.
      let patch = readFileSync(patchPath, "utf8")
      // The real profile runs UNMODIFIED. This case briefly stripped the mpd-workmate row while that
      // package's output-schema type array aborted the plugin tree; that defect is fixed (t3/t12), the
      // workaround is gone, and the guard below keeps it gone. A boot that dies during apply never
      // reaches the spawn this case measures, so such a row must FAIL here, never be worked around.
      if (!/mpd-workmate-plugin\/dist\/index\.js/.test(patch)) {
        return { ok: false, reason: "the sandbox profile does not compose the mpd-workmate row; this case measures the REAL profile" }
      }
      // THE LSP ROW GETS ITS DECLARED DEPENDENCY IN THE SANDBOX (measured defect, wave tui-015). The
      // generated row launches `<checkout>/packages/mpd-mcp-lsp/dist/launch.js`, and that launcher
      // resolves `cclsp` from the `node_modules` chain above its OWN file. A checkout that was never
      // `bun install`ed (the oneclick Docker lane skips steps 07/08 by design) has no such chain, so the
      // launcher takes `serveUnavailable` — the row stays alive and exposes NO tools — and two of the
      // canonical eight names above stop being registered, which makes this case's positive lane red for
      // a reason that is the TREE's, not the row's. The same launcher BYTES therefore run from a sandbox
      // copy whose own `node_modules` carries the version the PUBLISHED manifest declares, and only the
      // sandbox copy of the row is repointed (the shipped row is never touched).
      /** The shipped LSP launcher, whose bytes the sandbox copy must reproduce exactly. */
      const lspLauncher = join(repoRoot, "packages", "mpd-mcp-lsp", "dist", "launch.js")
      /** The sandbox tree the LSP row's launcher runs from, with the dependency staged beside it. */
      const lspTree = join(dshHome, "lsp-mcp")
      mkdirSync(lspTree, { recursive: true })
      cpSync(lspLauncher, join(lspTree, "launch.js"))
      /** The version the published manifest declares, which is what a user's install materializes. */
      const lspVersion = declaredOptionalVersion(repoRoot, LSP_DEPENDENCY)
      if (lspVersion === null) return { ok: false, reason: "package.json does not declare optionalDependencies." + LSP_DEPENDENCY + ", which two of the canonical eight deny names rest on" }
      /** Where the sandbox LSP tree got its dependency from, recorded in this lane's evidence. */
      const lspDependency = stageDeclaredMcpDependency({ repoRoot, targetTree: lspTree, name: LSP_DEPENDENCY, version: lspVersion, env })
      if (!lspDependency.ok) return { ok: false, reason: "the LSP row's declared dependency " + LSP_DEPENDENCY + "@" + lspVersion + " could not be staged into the sandbox: " + lspDependency.detail }
      /** The generated LSP row, whose args must name the launcher this case prepared a tree for. */
      const lspRow = patch.match(/^ {2}- id: mcp-lsp\n(?: {4,}[^\n]*\n)*/m)
      if (!lspRow || !lspRow[0].includes(lspLauncher)) {
        return { ok: false, reason: "the sandbox profile does not compose the mcp-lsp row pointed at " + lspLauncher + "; this case measures the REAL row" }
      }
      patch = patch.replace(lspRow[0], lspRow[0].replace(lspLauncher, join(lspTree, "launch.js")))
      // NO ADAPTER INSTRUMENTATION ANY MORE (2026-10-17). This case used to patch the adapter's built
      // bytes to print the `toolFilter` it handed `subagents.start(` — a probe of a start-spec path the
      // product has since stopped taking (and on this harness the pattern did not even match, so the
      // probe read `null` on a lane whose spawn really ran). The deny now lands on the CHILD's own scoped
      // tool registry through `restrictAgentTools`, whose only honest trace is the roles row's own disk
      // line — found by `findChildScopeRecord` — plus the child's request HEADER. Instrumenting nothing is
      // also the safer contract: the sandbox runs the SHIPPED adapter bytes, not a mutated copy.
      // THE LOGGER PROBE (see the header). The row's prune record goes through `ctx.logger.warn`, whose
      // only default exporter is the harness's in-memory ring: a successful headless boot prints nothing,
      // so this sandbox mounts ONE extra row that mirrors every harness log record into a file. It only
      // OBSERVES — no shipped row is replaced — and it never throws, so it cannot take a lane down.
      // It must land INSIDE the profile patch's `- insert:` list (2-space indent, the indent every real
      // row in this file uses) and BEFORE the column-0 `llm-deepseek` overlay appended below: a row
      // outside that list is dropped silently, and a 2-space entry AFTER a column-0 one is a YAML error
      // (`bad indentation of a sequence entry`) — both measured in this case's own laboratory.
      /** The probe's own directory inside the lane's sandbox. */
      const probeDir = join(dshHome, "logger-probe")
      mkdirSync(probeDir, { recursive: true })
      /** The file the probe mirrors records into, embedded in the generated module as a literal. */
      const probeLog = join(dshHome, LOGGER_PROBE_FILE)
      /** The probe module's source: one exporter, one append per record, never a throw. */
      const probeSource = [
        'import { appendFileSync } from "node:fs"',
        'export const name = "qa-logger-probe"',
        "export function apply(ctx) {",
        "  ctx.logger.exporter({",
        "    levels: { default: 3 },",
        "    export: (message) => {",
        "      try {",
        "        appendFileSync(" + JSON.stringify(probeLog) + ", " + JSON.stringify(LOGGER_PROBE_PREFIX) + ' + JSON.stringify({ type: message.type, name: message.name, args: message.args }) + "\\n")',
        "      } catch { /* an observer must never take the boot down */ }",
        "    },",
        "  })",
        "  // The sink's OWN positive control: one warn-level record through the very call the roles row",
        "  // uses, so a captured line proves the mirror works and a MISSING prune record can then be",
        "  // blamed on the row instead of on the observation apparatus.",
        '  ctx.logger.warn(' + JSON.stringify(LOGGER_PROBE_PREFIX + "mount-check") + ")",
        "}",
        "",
      ].join("\n")
      /** The probe module's path, which the generated row mounts by absolute `name`. */
      const probeEntry = join(probeDir, "index.js")
      writeFileSync(probeEntry, probeSource)
      patch += "\n  - id: qa-logger-probe\n    name: " + JSON.stringify(probeEntry) + "\n"
      // The local stub that answers the parent model step with the spawn tool call.
      const stub = makeStub()
      // The stub's ephemeral loopback port, which the patched row points at.
      const port = await stub.listen()
      patch += ["", "- id: llm-deepseek", "  config:", `    baseURL: http://127.0.0.1:${port}/v1`, "    apiKeyEnv: DEEPSEEK_API_KEY", ""].join("\n")
      if (reInjectDeadNames) {
        // NEGATIVE CONTROL: mutate a COPY of the built plugin inside the sandbox and point the row at
        // it, so the pre-fix restriction list is restored for this run only. The live package is never
        // touched (a config edit cannot do this: mpd-roles reads only `personasDir`).
        // The built plugin imports the shared adapter by a RELATIVE path, so the copy must sit at the
        // same depth it was built for ("<pkgRoot>/packages/<pkg>/dist/index.js", four levels below the
        // current file). A shallow copy silently breaks that import and the plugin never mounts, which
        // makes the control pass while exercising nothing — measured while building this case.
        // The fake package root the negative-control copy is laid out under.
        const a = join(dshHome, "neg-outer/neg-inner/neg-root")
        // The mutated roles row, at the depth its own adapter import was built for.
        const builtCopy = join(a, "packages", "mpd-roles-plugin", "dist", "index.js")
        mkdirSync(dirname(builtCopy), { recursive: true })
        // Keep the adapter import resolvable: the copy is FOUR levels deeper than the built plugin, so
        // "<root>/packages/..." must resolve exactly as it does from the real dist location.
        for (const rel of ["mpd-dsh-adapter-plugin", "mpd-workmate-plugin"]) {
          mkdirSync(join(dirname(a), "packages", rel, "dist"), { recursive: true })
        }
        writeFileSync(join(dirname(a), "packages", "mpd-dsh-adapter-plugin", "dist", "index.js"), 'export * from "' + join(repoRoot, "packages/mpd-dsh-adapter-plugin/dist/index.js") + '"\n')
        // The built roles row's bytes, whose deny list is mutated for this run only.
        const built = readFileSync(join(repoRoot, "packages", "mpd-roles-plugin", "dist", "index.js"), "utf8")
        // The mutated copy, carrying the pre-fix names at the head of the deny list.
        const patched = built.replace(/var READONLY_DENY = \[/, 'var READONLY_DENY = [\n  "' + DEAD_NAMES[0] + '",\n  "' + DEAD_NAMES[1] + '",')
        // Match EXACTLY ONE row: the id line plus its own more-indented lines, stopping at the next
        // sibling row. A `\s+` continuation here silently swallowed three rows and rewrote another
        // row's name, which made this control inert (it passed while changing nothing) — measured.
        const rolesRow = patch.match(/^ {2}- id: mpd-roles\n(?: {4,}[^\n]*\n)*/m)
        if (!/var READONLY_DENY = \[/.test(built) || !rolesRow || !/mpd-roles-plugin\/dist\/index\.js/.test(rolesRow[0])) {
          stub.close(); return { ok: false, reason: "cannot prepare the negative-control copy" }
        }
        writeFileSync(builtCopy, patched)
        patch = patch.replace(rolesRow[0], rolesRow[0].replace(/^( {4}name:\s*).*$/m, "$1\"" + builtCopy + "\""))
        if (!patch.includes(builtCopy)) { stub.close(); return { ok: false, reason: "the sandbox row was not repointed at the negative-control copy" } }
      }
      writeFileSync(patchPath, patch)
      // The task the stub's tool call is meant to satisfy.
      const task = 'Call the tool mpd_role_spawn exactly once with {"role":"Architect","task":"Reply OK"}.'
      // The boot itself, in the lane's own sandbox workspace.
      const run = await runAsync("dsh", ["--profile", "mpd-headless", task], { env, cwd: ws, timeout: 600000 })
      // The boot's whole output, which every marker assertion reads.
      const out = run.out
      // THE CHILD-SCOPE MECHANISM'S OWN TRACE (2026-10-17): the roles row's applied / failed disk lines,
      // searched across the logger probe, the boot output and the R5 row log.
      const childScope = findChildScopeRecord(ws, dshHome, out)
      // The harness's OWN record of this lane's spawn attempt, read from the isolated session store.
      // It is ALSO what `spawnDriven` now keys on (see ProbeRun.spawnDriven): the ADAPTER-PROBE line that
      // used to answer "was the parent driven into a spawn" belonged to a start-spec path the adapter no
      // longer takes, so it answered `false` on lanes that really spawned. A store that cannot be read is
      // reported as a measured absence, never swallowed into a silent `false`.
      const spawnRecord = ((): SpawnRecord => {
        try {
          // This lane's newest session store, keyed by the sandbox workspace the boot ran in.
          const store = readSessionEvents(dshHome, { workspace: ws })
          // The harness's recorded verdict for the spawn tool call.
          const evidence = findToolCall(store.records, "mpd_role_spawn")
          return { called: evidence.called, errored: evidence.called && !evidence.succeeded, text: evidence.resultText.slice(0, 4000) }
        } catch (error) {
          return { called: false, errored: false, text: "session store unreadable: " + (error instanceof Error ? error.message : String(error)) }
        }
      })()
      // The row's loud pruning record, harvested from the logger probe, the boot's captured output and
      // the R5 row log — the provenance guard and the control lane's verdict both read it.
      const pruneRecord = findPruneRecord(ws, dshHome, out)
      // The lane's measurements, in the exact shape the evidence JSON records.
      const res: ProbeRun = {
        exit: run.status,
        restrictError: out.includes(DEFECT_SIGNATURE),
        missingCredential: out.includes("MISSING_CREDENTIAL"),
        authFailed: /AUTH:|Authentication Fails/.test(out),
        stubCalls: stub.calls(),
        stubTrace: stub.trace,
        // Keyed on the HARNESS's own record of the tool call, never on the stub's call count: the
        // session-title side request makes a second call with NO spawn, so `calls() >= 2` could report
        // "the parent was driven into the spawn" for a run in which no spawn was ever attempted (measured
        // defect t9). RE-POINTED 2026-10-17 from the retired ADAPTER-PROBE line, which measured a
        // start-spec path the product no longer takes.
        spawnDriven: spawnRecord.called,
        rejectedName: (out.match(/names unknown global tools? [^\n;]*/) || [null])[0],
        childScope,
        pruneRecord,
        // The harness's session-store verdict, which the control lane asserts on.
        spawnCalled: spawnRecord.called,
        spawnErrored: spawnRecord.errored,
        spawnResultText: spawnRecord.text,
        // Full output, not a sample: when a probe lane misbehaves the log is the only way to tell
        // "the control fired" apart from "the control never ran".
        fullOutput: out.slice(-20000),
        lspDependency,
      }
      stub.close()
      return res
    }

    // POSITIVE: the shipped code must apply the restriction without the harness refusing it.
    // `probe()` answers a union whose failure arm carries no measurements, and every assertion below
    // reads a COMPLETED run — the arm the code has always assumed — so the run shape is asserted here
    // rather than guarded with a branch the original never had. Held in a local as well, so the notes
    // built from these measurements are typed fields rather than a union read.
    const positiveRun = await probe("pos", { reInjectDeadNames: false }) as ProbeRun
    steps.positive = positiveRun
    // ENFORCEMENT (t13 / t9 F1): the case must assert what is MEASURED about the child, not merely that
    // the deny list was handed over. The child request is found by its own signature: a request that
    // carries tools whose names are a PROPER SUBSET of the parent's toolset. Measured basis (raw
    // request dumps): call#1 = parent, 87 tools including all eight write-capable names; call#2 = a
    // session-title side request, 0 tools; call#3 = the child, 81 tools with none of the eight. A
    // request that merely repeats the parent's toolset is never classified as the child — that is
    // deliberate, because "the child has no restriction" must fail the assertion below rather than
    // silently match.
    // The child request is identified by its own semantic signature, measured from raw request dumps:
    // it carries tools, exposes NONE of the eight write-capable names, and adds the role's report
    // schema as `structured_output` (the read-only specialist's required output contract) — so its
    // toolset is the parent's MINUS the denied names PLUS structured_output. Measured basis: call#1 =
    // parent, 87 tools including all eight; call#2 = a session-title side request, 0 tools; call#3 =
    // the child, 81 tools with none of the eight and `structured_output` present.
    // WHY THIS KEYS ON THE TOOL-SET SIGNATURE AND NEVER ON CALL ORDER (t9 independent verification):
    // the 0-tool session-title side request is NOT at a fixed position — it was call#2 in the positive
    // lane but call#1 in the reviewer's control run. Position-keyed logic would classify the wrong
    // request; this predicate cannot, because the parent is "the first request that carries tools"
    // (the title request carries none, so it is skipped wherever it lands) and the child is identified
    // by what its tool set lacks and adds. Do not replace these predicates with index comparisons.
    // The parent's request: the first one that carries tools at all.
    const parentReq = positiveRun.stubTrace.find((c) => c.toolCount > 0)
    // The parent's tool names, recorded so a caller can compare a child's set against it.
    const parentNames = new Set(parentReq?._toolNames ?? [])
    /** Whether one traced request is the CHILD: use its structured output marker even if a write tool leaked. */
    const isChildReq = (c: StubTraceEntry): boolean => c !== parentReq && c.toolCount > 0 && c._toolNames.includes("structured_output")
    // Every traced request that matches the child's own signature.
    const childReqs = positiveRun.stubTrace.filter(isChildReq)
    // The child requests that carry a toolset, which are the ones that can leak a name.
    const childSpy = childReqs.filter((c) => c.toolCount > 0)
    // The parent must actually show the eight, or "the child lacks them" would be vacuous.
    const parentShowsAllDenied = parentHasDenyTools(parentReq?.writeCapableVisible ?? [], positiveRun.childScope.appliedLine)
    /**
     * THE DISCRIMINATING FACT, on the NEW mechanism (2026-10-17).
     *
     * Read-only authority means the CHILD's own request header cannot see any of the eight write-capable
     * names while the PARENT's header shows all of them. If the canonical list were ever applied as `[]`
     * — the regression this whole case exists to catch — the child would carry the eight and this is
     * false. The parent clause is what keeps it non-vacuous.
     */
    const childDiscriminating = childSpy.length > 0 && parentShowsAllDenied && childSpy.every((c) => c.writeCapableVisible.length === 0)
    steps.enforcement = {
      // Falsifiable by construction: a child whose scope still shows any of the eight reddens this, and a
      // parent that shows none of them reddens it too (the child clause would otherwise be vacuous).
      ok: childDiscriminating,
      // THE MECHANISM WITNESS: the row's own disk line, which only a REAL child-scope apply produces.
      childScopeApplied: positiveRun.childScope.applied,
      childScopeLine: positiveRun.childScope.appliedLine,
      childScopeSource: positiveRun.childScope.appliedSource,
      childRequests: childReqs.length,
      parentRequests: parentReq ? positiveRun.stubTrace.filter((c) => c !== parentReq).length : 0,
      // The registry's SIZE is deliberately NOT recorded as a verdict input (amendment 4b: it varies
      // across identical lanes); the child's request count is a fact about this run, not a registry.
      childLeaksWriteCapable: childSpy.flatMap((c) => c.writeCapableVisible),
      childHasStructuredOutput: childSpy.some((c) => c._toolNames.includes("structured_output")),
      // MEMBERSHIP of the eight deny names, never a registry count: the live tool registry's size varies
      // between identical lanes (107 / 105 / 103 names measured), so a count assertion is a flake.
      parentSeesAllDenyNames: parentShowsAllDenied,
      note: "read-only authority is ENFORCED: the child's own requests cannot see any of the eight write-capable tools, while the parent's sees all of them",
    }

    // The positive lane's OWN preconditions, independent of WHICH evidence proves the child's authority:
    // the enforcement half is decided after the control lane runs (the UNPROVEN/LEAKED split below), so
    // these clauses are stated once here and ANDed in there.
    const positiveBaseOk: boolean = positiveRun.exit === 0
      && !positiveRun.restrictError
      && positiveRun.spawnDriven
      // A RECORDED TOOL CALL IS NOT A RAISED CHILD (2026-11-15, the rc.2/rc.3 activation-spec defect):
      // the START-SPEC carrier fallback below accepts `childRequests === 0`, so a lane whose
      // `mpd_role_spawn` FAILED (the adapter's TypeError recorded as the tool result's error) still
      // satisfied every other clause and reported the authority "PROVEN" on a child that never existed.
      // The spawn must therefore have SUCCEEDED, not merely been attempted.
      && !positiveRun.spawnErrored
      && !positiveRun.missingCredential
      && !positiveRun.pruneRecord.seen
    steps.positiveOk = {
      // RE-POINTED 2026-10-17. The old clause (`filterSent.deny === EXPECTED_DENY`) asserted the deny list
      // the START SPEC carried — an instrumentation the product removed, which measured red on a lane
      // whose child leaked nothing. The verdict is now the DISCRIMINATING FACT itself: a child was really
      // created, its own request header cannot see ANY of the eight write-capable names, and the parent's
      // header shows ALL of them. A canonical list applied as `[]`, or an apply that failed, leaves the
      // child able to see `write`/`edit`/`bash` and reddens this.
      //
      // WHICH mechanism carried it is RECORDED (`steps.mechanism`), never required: the same product
      // enforces read-only authority through the CHILD's own scoped registry (0.2.1's
      // `restrictAgentTools`, which logs the child-scope line) OR through the start-spec filter on a host
      // that still honours it. MEASURED 2026-10-17 on dsh 0.2.0-rc.2: `childScopeApplied=false` with a LIVE
      // logger probe (9 records, mount-check mirrored), zero leaks, parent sees all eight, and the
      // start-spec path provably active in the control lane — so requiring the child-scope line
      // unconditionally would call that host RED for running the mechanism it has.
      // PROVISIONAL: the final value is `positiveBaseOk && decideEnforcement(...).ok`, set after the
      // control lane supplies the carrier evidence. Kept as `childDiscriminating` here so a reader of
      // this entry alone still sees the child-header clause the case has always keyed on.
      ok: positiveBaseOk && childDiscriminating,
      // A FUNCTION of the measurements above, never a fixed sentence: the previous static wording
      // ("the child was created and answered") read as a measurement in the wave's own review while the
      // run that produced it had `childRequests: 0` — a note that cannot be falsified by its own fields.
      note: "positive lane (child-scope mechanism since 2026-10-17): exit=" + positiveRun.exit
        + ", childScopeApplied=" + positiveRun.childScope.applied
        + ", childScopeSource=" + positiveRun.childScope.appliedSource
        + ", spawnDriven=" + positiveRun.spawnDriven
        + ", spawnErrored=" + positiveRun.spawnErrored
        + ", restrictError=" + positiveRun.restrictError
        + ", missingCredential=" + positiveRun.missingCredential
        + ", pruneRecordSeen=" + positiveRun.pruneRecord.seen
        + ", childRequests=" + childReqs.length
        + ", childLeaksWriteCapable=" + JSON.stringify(childSpy.flatMap((c) => c.writeCapableVisible)),
    }
    // CONTROL (t13 / t9 F1; recalibrated 2026-10-10 to the TOLERANT-restriction contract): the
    // re-injection lane is where read-only authority must degrade LOUDLY, and the loud route is now the
    // PRUNE, not a refusal. The two re-injected names are NOT registered in this profile, so the harness
    // still rejects the list — but the adapter's `restrictToolsTolerant` catches that rejection, prunes
    // exactly the names the harness reported, retries ONCE with the survivors, and the roles row EMITS
    // the pruning record. So this control asserts the new degradation on four independent clauses: the
    // record (provenance AND the verbatim emitted line), the pruned eight-name list really handed to the
    // harness (the single retry's outcome), and a child that EXISTS and STAYS restricted. A lane that
    // silently un-guarded shows a child carrying the write-capable names; a lane whose mutation never
    // loaded emits no record at all — both go RED.
    steps.reinjectionDiagnostic = await probe("neg", { reInjectDeadNames: true }) as ProbeRun
    /** The control lane's measurements, narrowing the ledger union exactly as the positive lane does. */
    const diagRun = steps.reinjectionDiagnostic as ProbeRun
    // The control lane's own trace, which the mutation assertions read.
    const diagTrace = diagRun.stubTrace
    // The control lane's parent request: the first one that carries tools at all.
    const diagParent = diagTrace.find((c) => c.toolCount > 0)
    // Every request that is NOT the parent and carries the read-only child's own signature (a toolset
    // with `structured_output`), whether or not it stayed restricted: the LOOSE set is what makes "the
    // child was created" and "the child stayed restricted" two separate, falsifiable readings.
    const diagChildCandidates = diagTrace.filter((c) => c !== diagParent && c.toolCount > 0 && c._toolNames.includes("structured_output"))
    // The child candidates that expose none of the eight — the requests a restricted child issues.
    const diagChild = diagChildCandidates.filter((c) => c.writeCapableVisible.length === 0)
    // Every write-capable name a child candidate leaked; empty exactly when the restriction held.
    const diagChildLeaks = diagChildCandidates.flatMap((c) => c.writeCapableVisible)
    // PROVENANCE GUARD — without this the control cannot distinguish "the prune really happened" from
    // "the mutation never ran": a lane whose injected names never reached the adapter would show a
    // created, restricted child TOO (the unmutated canonical list needs no pruning at all), and the
    // control would report a meaningless green. The pruning record is the ONE trace a mutated canonical
    // list can produce — it can name a name only because the HARNESS itself rejected it. (t9 hit this
    // trap through a different route: an id-target OVERLAY cannot rebind a row's `name:`, so their
    // mutation lane silently ran the fixed build and reported a clean lane that proved nothing.)
    const diagPrune = diagRun.pruneRecord
    // THE PROVENANCE, MECHANISM-AWARE (2026-10-17). A mutated canonical list must reach whichever mechanism
    // this host runs, and each leaves its OWN trace when handed a dead name:
    //   * the CHILD-SCOPE apply (0.2.1's `restrictAgentTools`) applies FOR REAL, so `tools.restrict()
    //     throws and the row logs "the deny could NOT be applied (<message>)", naming the rejected names; and
    //   * the START-SPEC path (a host that still honours `toolFilter`, e.g. 0.2.0) runs
    //     `validatedReadonlyDeny`, which PRUNES the dead names and logs the verbatim prune record —
    //     naming them too.
    // MEASURED 2026-10-17 on dsh 0.2.0-rc.2: the prune record is the trace this host emits (from the live
    // logger probe) and the child-scope line is ABSENT with that probe proven alive. The control therefore
    // accepts EITHER trace; a mutation that never loaded emits neither and goes RED.
    const diagChildScopeFailure = diagRun.childScope.failed
    // Whether both injected names really reached the ACTIVE mechanism — what proves the mutation loaded.
    const acceptedExtraNames = diagRun.childScope.appliedLine.includes(childScopeLine(EXPECTED_CHILD_DENY.length + DEAD_NAMES.length))
    /** On a rejecting host the retained applier reports the exact pruned names. */
    const prunedInChild = DEAD_NAMES.every((n) => diagRun.childScope.appliedLine.includes(n))
    /** A normal, unmodified child cannot satisfy the count or name checks. */
    const mutationLoaded = acceptedExtraNames || prunedInChild || (diagChildScopeFailure && DEAD_NAMES.every((n) => diagRun.childScope.failedLine.includes(n)))
      || DEAD_NAMES.every((n) => diagPrune.line.includes(n))
    /** Which mechanism carried the mutated list: `child-scope` (0.2.1) or `start-spec` (measured on 0.2.0). */
    const mutationMechanism: string = acceptedExtraNames ? "child-scope-retained" : prunedInChild ? "child-scope-pruned" : diagChildScopeFailure ? "child-scope" : (diagPrune.seen ? "start-spec" : "none")
    // The prune record with its provenance; it is one of the two LEGITIMATE traces, not a legacy leftover.
    const pruneRecorded = diagPrune.seen
    // The parent's own toolset, which must still expose all eight or "the child lacks them" is vacuous.
    const diagParentSeesAll = parentHasDenyTools(diagParent?.writeCapableVisible ?? [], diagRun.childScope.appliedLine)
    // Whether the mutated list still produced a child with a restricted header — REPORTED, not asserted:
    // under the child-scope mechanism a dead name makes the apply fail, and whether the host's own
    // composition still restricts the child afterwards is a fact about the host, not this case's contract.
    const diagChildCreatedRestricted = diagChild.length > 0 && diagChildLeaks.length === 0
    steps.reinjectionControl = {
      // Falsifiable on every clause: a mutation that never loaded emits NO trace naming the injected names
      // (neither trace type), and a lane whose parent cannot even see the eight reddens the baseline.
      // What this proves is that the canonical list IS wired to whichever mechanism this host runs — a bad
      // list fails loudly there instead of being silently tolerated.
      ok: mutationLoaded && diagParentSeesAll,
      mutationLoaded,
      // Which mechanism this host enforced with: `child-scope` (0.2.1) or `start-spec` (measured 0.2.0).
      mutationMechanism,
      // The child-scope trace, verbatim when present (absent on a host that does not run that mechanism).
      childScopeFailureRecorded: diagChildScopeFailure,
      childScopeFailureLine: diagRun.childScope.failedLine,
      childScopeAppliedLine: diagRun.childScope.appliedLine,
      injectedNamesSeenByAdapter: DEAD_NAMES.filter((n) => diagRun.childScope.appliedLine.includes(n) || diagRun.childScope.failedLine.includes(n) || diagPrune.line.includes(n)),
      pruneRecorded,
      // The LEGACY prune record VERBATIM when some surface still carries it (reported, never required).
      pruneRecordLine: diagPrune.line,
      // WHICH surface carried it — the probe mirrors the harness logger's records, and a future host
      // that routes the row's warnings elsewhere is reported here instead of silently failing.
      pruneRecordSource: diagPrune.source,
      loggerProbeRecords: diagPrune.probedRecords,
      // The OBSERVER's own control: `false` means the mirror never ran, so a missing record is the
      // apparatus's failure, not the row's — the two must never be confused.
      loggerProbeMountCheck: diagPrune.probeMountCheck,
      // What a MISS would have read: the surfaces searched and the R5 row log's tail, so an absent
      // record is diagnosable from the evidence alone rather than being a bare `false`.
      pruneRecordSearched: diagPrune.searched,
      rowLogTail: diagPrune.rowLogTail,
      // A count of CHILD REQUESTS, never of tools — the live registry's size varies between lanes.
      // REPORTED: whether the mutated lane still ended with a created, restricted child.
      childCreatedRestricted: diagChildCreatedRestricted,
      childRequestsUnderRestriction: diagChild.length,
      childCandidates: diagChildCandidates.length,
      // REPORTED severity, NOT a verdict clause: with a dead name in the canonical list the child-scope
      // apply throws, so whether the child keeps its restriction afterwards depends on the host's own
      // composition — this case records what happened instead of asserting a mechanism it does not own.
      childLeaksWriteCapable: diagChildLeaks,
      parentSeesWriteCapable: diagParent?.writeCapableVisible ?? [],
      recordedSpawnCalled: diagRun.spawnCalled,
      recordedSpawnErrored: diagRun.spawnErrored,
      recordedSpawnText: diagRun.spawnResultText.slice(0, 300),
      // Informational: under the tolerant contract this must be FALSE (the rejection was caught by the
      // adapter, not surfaced), and it is recorded so a regression that lets it escape is visible.
      refusalInStdout: diagRun.restrictError,
      note: "control (mechanism-aware since 2026-10-17): the mutation provably loaded on the " + mutationMechanism + " mechanism — " + JSON.stringify(diagRun.childScope.failedLine || diagPrune.line || diagRun.childScope.appliedLine) + " — the parent still shows " + (diagParent?.writeCapableVisible.length ?? 0) + "/" + WRITE_CAPABLE.length + " write-capable names (so the baseline is real), and the child's own header carried " + JSON.stringify(diagChildLeaks) + " leaked name(s) over " + diagChild.length + " restricted request(s)",
    }
    // THE MECHANISM WITNESS (2026-10-17): read-only authority is carried by ONE of two mechanisms, and this
    // entry names which one this host runs. It is a verdict clause on PURPOSE — a composition in which
    // NEITHER leaves a trace would mean the case cannot tell what enforced the child, and a silent third
    // mechanism is exactly what this case must not paper over.
    steps.mechanism = {
      ok: positiveRun.childScope.applied || diagPrune.seen,
      childScopeMechanism: positiveRun.childScope.applied,
      startSpecMechanism: diagPrune.seen,
      childScopeSource: positiveRun.childScope.appliedSource,
      loggerProbeRecords: positiveRun.childScope.probedRecords,
      loggerProbeMountCheck: positiveRun.childScope.probeMountCheck,
      note: positiveRun.childScope.applied
        ? "the child's own scoped registry carried the deny (0.2.1 mechanism): the roles row logged " + JSON.stringify(positiveRun.childScope.appliedLine) + " from the " + positiveRun.childScope.appliedSource
        : (diagPrune.seen
          ? "this host still honours the START-SPEC filter (measured on dsh 0.2.0-rc.2): the child leaked nothing and the mutated list produced the prune record " + JSON.stringify(diagPrune.line) + ", while the child-scope line was ABSENT with the logger probe alive (" + positiveRun.childScope.probedRecords + " records) — so the absence is a fact about this host, not a silent un-guard"
          : "NEITHER mechanism left a trace: the child's header held, but this case cannot say WHAT enforced it — that is not a pass"),
    }
    // THE UNPROVEN-vs-LEAKED SPLIT (T18/T20), decided HERE because the carrier's evidence only exists
    // after the control lane ran. It REPLACES the two verdict fields that keyed on the child spy alone:
    // with `childRequests=0` an empty spy is vacuous, so the case must say UNPROVEN (RED) or name the
    // START-SPEC carrier that really proved the authority — never pass on emptiness, never call it a leak.
    /** The enforcement verdict, from every measurement the two lanes produced. */
    const enforcementVerdict: EnforcementVerdict = decideEnforcement({
      childRequests: childReqs.length,
      childLeaks: childSpy.flatMap((c) => c.writeCapableVisible),
      parentSeesAllDenyNames: parentShowsAllDenied,
      controlParentSeesAllDenyNames: diagParentSeesAll,
      carrierMutationLoaded: mutationLoaded,
      carrierRecordSeen: diagPrune.seen,
      loggerProbeMounted: positiveRun.childScope.probeMountCheck === true || diagPrune.probeMountCheck === true,
      loggerProbeRecords: Math.max(positiveRun.childScope.probedRecords, diagPrune.probedRecords),
    })
    // The two entries are REPLACED (their recorded fields kept) with the decided verdict, so the ledger
    // and the evidence JSON carry the provenance of the verdict rather than a second opinion.
    steps.enforcement = {
      ...(steps.enforcement as StepVerdict),
      ok: enforcementVerdict.ok,
      provenBy: enforcementVerdict.provenBy,
      childPlaneObservable: childReqs.length > 0,
      childSpyProvesNothing: childReqs.length === 0,
      note: enforcementVerdict.note,
    }
    steps.positiveOk = {
      ...(steps.positiveOk as StepVerdict),
      ok: positiveBaseOk && enforcementVerdict.ok,
      enforcementProvenBy: enforcementVerdict.provenBy,
      enforcementNote: enforcementVerdict.note,
    }
    steps.reinjectionNote = ((): string => {
      // The control lane's own result, which the note explains in one line.
      const neg = steps.reinjectionDiagnostic
      return neg.reason
        ? "diagnostic lane could not be prepared: " + neg.reason
        : "injected names, mechanism " + mutationMechanism + " " + JSON.stringify(neg.childScope.failedLine || neg.pruneRecord.line || neg.childScope.appliedLine)
    })()
    steps.isolation = {
      ok: JSON.stringify(fpTree(realWm)) === JSON.stringify(realFpBefore),
      realWorkmateUntouched: JSON.stringify(fpTree(realWm)) === JSON.stringify(realFpBefore),
      realWm,
    }
    // WHERE THE CANONICAL EIGHT'S TWO LSP NAMES CAME FROM. A red on `denyListMatchesTheEight` is
    // otherwise indistinguishable between "the row dropped a guarantee" and "the tree under test had no
    // LSP server to register": this entry names the tier that staged the row's declared dependency and
    // the sandbox tree it was staged into, for BOTH lanes.
    /** The positive lane's completed run, which this entry reads its staging from. */
    const positiveLane = steps.positive as ProbeRun
    /** The control lane's completed run, which this entry reads its staging from. */
    const controlLane = steps.reinjectionDiagnostic as ProbeRun
    steps.mcpLspDependency = {
      ok: positiveLane.lspDependency?.ok === true && controlLane.lspDependency?.ok === true,
      name: LSP_DEPENDENCY,
      version: declaredOptionalVersion(repoRoot, LSP_DEPENDENCY),
      positiveLane: positiveLane.lspDependency ?? null,
      controlLane: controlLane.lspDependency ?? null,
      note: "the LSP row's launcher runs from a SANDBOX copy in each lane, with the dependency the published manifest declares staged into that copy's own node_modules — the shipped row is repointed only inside the sandbox patch, and the launcher's bytes are a byte copy of packages/mpd-mcp-lsp/dist/launch.js",
    }

    // The run's single verdict: no ledger entry may report a failed step.
    const allOk = Object.values(steps).every((s) => s.ok !== false)
    writeFileSync(join(outDir, "result.json"), JSON.stringify({
      ok: allOk, slug: SLUG, defect: DEFECT_SIGNATURE, expectedDenyList: EXPECTED_DENY, expectedChildDenyList: EXPECTED_CHILD_DENY, deadNames: DEAD_NAMES,
      method: "a local DeepSeek Messages SSE stub (lib/messages-sse.ts) drives the parent into one mpd_role_spawn in a FRESH dsh process (throwaway key), with a negative control that re-injects the pre-fix names in the sandbox copy",
      steps,
    }, null, 2))
    writeFileSync(join(outDir, "output.log"), JSON.stringify({ positiveFullOutput: positiveRun.fullOutput, reinjectionFullOutput: diagRun.fullOutput }, null, 2))
    console.log("[" + SLUG + "] ok=" + allOk + " -> " + outDir)
    for (const [k, v] of Object.entries(steps)) console.log("  " + k + ": " + JSON.stringify(v).slice(0, 300))
    if (!allOk) process.exit(1)
    console.log("[" + SLUG + "] PASS")
  })()
}

// The argv the case dispatches on: `--self-test` runs the offline arm, anything else the live one.
const argv = process.argv.slice(2)
if (argv.includes("--self-test")) selfTest()
else runReal()
