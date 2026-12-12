// mpd-dsh-adapter: THE single place where this bundle touches DeepSeek Harness
// seams. Every mpd plugin calls through this adapter instead of the raw ctx
// services, so a harness release that renames or reshapes a seam is absorbed
// HERE — one file, one rebuild — instead of across every plugin.
//
// Wrapped seams (each feature-detected, never assumed):
//   tools.register / tools.guard / tools.get / tools.execute / tools/pre-execute / tools/post-execute
//   subagents.startActivation (0.2.1+) |
//   subagents.start (retired)                     -> spawnAgent / startContinuableAgent
//   subagents.getProvider / list / registerProvider / interrupt
//   agentTeams.* (the official team service)       -> teamService / teamMembership /
//                                                     teamListMembers / teamListTasks / teamCreateTask /
//                                                     teamGetTask / teamUpdateTask / teamSendMessage /
//                                                     teamSpawnTeammate / teamInterrupt /
//                                                     teamWaitForChange / teamLiveTeams
//   skills.registerProvider / skills.list / skills.get
//   agentPresets.resolve
//   agents.list (session cwds)                    -> workspaceRoot / workspaceRootsAll
//   commands.register (slash commands)            -> registerCommand
//   llm.listProviders / listModels / resolveModelInfo -> llmCatalog
//   user-role message construction (injection)    -> userMessage
//
// Consumers use `createDshAdapter(ctx)` directly (works standalone, e.g. in
// unit tests) or `ctx.get("mpdDsh")` for the mounted instance provided by the
// `mpd-dsh-adapter` row. The adapter never mutates harness state on import and
// never throws at construction: a missing seam surfaces as an actionable error
// at call time, or as a `capabilities()` flag a caller can degrade on.
import { randomUUID } from "node:crypto"
import { helperFileRefusal, type DshHelperFiles } from "./scoped-helper"
export { helperTarget } from "./scoped-helper"
export type { DshHelperFiles } from "./scoped-helper"
import { readFileSync } from "node:fs"
import { userInfo } from "node:os"
import { resolve, sep } from "node:path"
import { errorMessage, isRecord } from "./shared"
import type { DshGoCaps, DshGoStripValue, DshGoView } from "./dshgo-view"
// R5: the ONE log sink every row routes its diagnostics through. The adapter is the sanctioned
// contact surface (AGENTS.md §6) AND the owner of workspace-root resolution, so a row asks the
// adapter instead of importing the sink itself — which keeps the coupling inventory at ONE entry.
import { openLogSink } from "../../mpd-mcp-shared/log-sink"
import type { LogSink } from "../../mpd-mcp-shared/log-sink"

// The pure, harness-free helpers every row uses are re-exported from the ONE module
// consumers already import, so a row needs a single specifier for both the seam
// surface and the shared utilities. See ./shared.ts for why they live there.
export { bundleRootOf, errorMessage, isRecord } from "./shared"

/** The plugin row name cordis mounts this module under. */
export const name = "mpd-dsh-adapter"
// No hard service dependency: every seam is resolved lazily through ctx.get()
// so the row mounts in any composition order and in partial installs.
export const inject: string[] = []

// ── the harness seam-name vocabulary ────────────────────────────────────────────────
// A row's cordis `inject` array spells harness SERVICE IDS as string literals. Those
// literals are the coupling: the harness owns the ids, so a rename there used to be an
// edit in EVERY row that listed one. They are declared HERE — the one file AGENTS.md §6
// makes the contact surface — and rows build their array with `dshSeamInject`.
//
// An id is a cordis DEPENDENCY, not a seam OBJECT: naming one only orders the row against
// the service. Every seam is still READ through `resolveDshAdapter(ctx)`; a row that names
// no id is simply inject-free. The values are the harness's own strings and must never be
// "improved" here — they are compared against ids the harness declares, so a typo is a
// silently absent dependency rather than a compile error.

/** The `tools` service: the tool registry, guards and the read/execute helpers. */
export const DSH_SEAM_TOOLS = "tools"
/** The `subagents` service: the continuable-subagent registry and the spawn seam. */
export const DSH_SEAM_SUBAGENTS = "subagents"
/** The `skills` service: the skill registry a provider registers into. */
export const DSH_SEAM_SKILLS = "skills"
/** The `agents` service: the live-agent registry (session cwds, the watchdog's stream fold). */
export const DSH_SEAM_AGENTS = "agents"
/** The `commands` service: the slash-command registry. */
export const DSH_SEAM_COMMANDS = "commands"
/** The `sessions` service: the session store behind the web host. */
export const DSH_SEAM_SESSIONS = "sessions"
/** The `webServer` service: the HTTP host a web-plane row mounts its routes onto. */
export const DSH_SEAM_WEB_SERVER = "webServer"

/** Minimal Cordis surface for browser admission, shared with the sidebar host facade. */
interface WebAdmissionContext {
  /** Resolve the host service in this plugin's own scope. */
  get?(name: string, strict?: boolean): unknown
  /** The first host authorization listener returning a decision owns it. */
  bail?(source: unknown, event: string, request: unknown, policy: string): unknown
}

/** Ask DSH to authorize the original request. Missing, malformed or failed decisions refuse access. */
export function hostWebRequestRejection(ctx: WebAdmissionContext, request: unknown): 401 | 403 | undefined {
  try {
    /** DSH 0.2.x exposes the decision on the connection. Keep its verdict final. */
    const connection = ctx?.get?.("connection", false) as { requestRejection?: (value: unknown) => 401 | 403 | undefined } | undefined
    if (!connection) return 401
    /** Forward the same HTTP facts that DSH's own web server submits for this route. */
    const req = request as { headers?: unknown; method?: string; url?: string; socket?: unknown }
    /** A missing header map carries no authorization. */
    const headers = typeof req?.headers === "object" && req.headers !== null ? req.headers : {}
    if (typeof connection.requestRejection === "function") return connection.requestRejection({ headers }) ?? undefined
    /** DSH 0.3.0 moved the decision to a synchronous event dispatched from webServer. */
    const server = ctx.get?.(DSH_SEAM_WEB_SERVER, false)
    if (!server || typeof ctx.bail !== "function") return 401
    /** The same URL base and mandatory policy used for named HTTP handlers by dsh-host-webserver. */
    const admission = ctx.bail(server, "webserver/authorize", {
      headers, method: req.method, url: new URL(req.url ?? "/", "http://x"), transport: "http", socket: req.socket,
    }, "required") as { kind?: string; status?: number; peer?: { signal?: AbortSignal } } | undefined
    if (admission?.kind === "allow" && admission.peer?.signal?.aborted === false) return undefined
    return admission?.kind === "deny" && admission.status === 403 ? 403 : 401
  } catch {
    return 401
  }
}
/** The `webRuntime` service: the browser-runtime/asset plane of the web host. */
export const DSH_SEAM_WEB_RUNTIME = "webRuntime"
/** The `agentPresets` service: the named preset roster a session resolves its preset from. */
export const DSH_SEAM_AGENT_PRESETS = "agentPresets"

/** Every harness seam id above, in declaration order — one set a gate or a probe can iterate. */
export const DSH_SEAM_NAMES: readonly string[] = [
  DSH_SEAM_TOOLS,
  DSH_SEAM_SUBAGENTS,
  DSH_SEAM_SKILLS,
  DSH_SEAM_AGENTS,
  DSH_SEAM_COMMANDS,
  DSH_SEAM_SESSIONS,
  DSH_SEAM_WEB_SERVER,
  DSH_SEAM_WEB_RUNTIME,
  DSH_SEAM_AGENT_PRESETS,
]

/**
 * One harness seam id: the union of the constants above.
 *
 * The type is what makes a row's `inject` array checkable — `dshSeamInject("tool")` is a
 * compile error rather than a dependency that silently never activates.
 */
export type DshSeamName =
  | typeof DSH_SEAM_TOOLS
  | typeof DSH_SEAM_SUBAGENTS
  | typeof DSH_SEAM_SKILLS
  | typeof DSH_SEAM_AGENTS
  | typeof DSH_SEAM_COMMANDS
  | typeof DSH_SEAM_SESSIONS
  | typeof DSH_SEAM_WEB_SERVER
  | typeof DSH_SEAM_WEB_RUNTIME
  | typeof DSH_SEAM_AGENT_PRESETS

/**
 * Build a row's `inject` array from the seam-name constants.
 *
 * A fresh array every call, so two rows can never end up sharing one mutable dependency
 * list. The returned array holds exactly the ids passed in, unchanged — the bundle's
 * contract with the loader is byte-identical to the literals this replaced.
 *
 * @param names the harness seam ids this row declares a dependency on, in order.
 * @returns a new `string[]` carrying those ids verbatim.
 */
export function dshSeamInject(...names: readonly DshSeamName[]): string[] {
  return [...names]
}

/** Object-rooted JSON Schema used whenever a caller omits one. */
const OBJECT_SCHEMA: Record<string, unknown> = { type: "object", properties: {} }
/** Fallback timeout in milliseconds for `executeTool` when neither the caller nor the row config sets one. */
const DEFAULT_TOOL_TIMEOUT_MS = 120_000
/** The four Agent Teams seams a USABLE shared task board needs (see `capabilities().teamTasks`). */
const TEAM_TASK_METHODS = ["createTask", "getTask", "listTasks", "updateTask"] as const

/** One model-facing text block; the only content shape every harness build accepts. */
export type DshTextBlock = { type: "text"; text: string }

/** The execution object a tool body receives: call identity, arguments, calling agent, cancellation. */
export interface DshToolExec {
  /** The registered name of the tool being dispatched. */
  name?: string
  /** The argument object the harness validated for this call. */
  arguments?: Record<string, unknown>
  /** The live Agent the call runs on behalf of; opaque here, forwarded verbatim. */
  agent?: unknown
  /** Cancellation for the call, as the harness re-fuses it around the waterfalls. */
  signal?: AbortSignal
  /** Request a normal turn boundary after this tool result when the host supports it. */
  concludeTurn?: () => void
  [key: string]: unknown
}

/** The output contract of a tool definition: result schema, renderer and presentation hints. */
export interface DshToolOutput {
  /** Canonical value contract of the tool result; defaults to an object-rooted schema. */
  schema?: Record<string, unknown>
  /** Renders `(args, value)` into harness content blocks; defaults to a single text block. */
  render?: (args: unknown, value: unknown) => unknown
  /** Opaque presentation hints, forwarded to capable clients. */
  presentationMeta?: unknown
}

/** One tool definition as an mpd plugin registers it, normalized by `registerTool`. */
export interface DshToolDef {
  /** The tool name the model calls; must be unique inside the registry. */
  name: string
  /** Model-facing description of what the tool does. */
  description: string
  /** Object-rooted JSON Schema for the arguments; defaults to `{type:'object', properties:{}}`. */
  parameters?: Record<string, unknown>
  /** Optional output contract; see {@link DshToolOutput}. */
  output?: DshToolOutput
  /** Per-call timeout in milliseconds; the adapter's configured default applies when omitted. */
  timeoutMs?: number
  /** The tool body; the adapter always invokes it with an arguments object and an exec object. */
  execute: (args: any, exec: any) => unknown
}

/**
 * Optional input hint advertised to capable clients.
 *
 * MEASURED against the installed harness (`dsh-commands/lib/index.ts`
 * `normalizeDefinition`): `hint` must be a non-empty string and `attachments`, when
 * present, must be a boolean; a definition that fails either check throws at
 * `register()` time.
 */
export interface DshCommandInput {
  /** Optional input hint advertised to clients that accept attachments. */
  hint: string
  /** Whether the command accepts attachments; when present the host requires a boolean. */
  attachments?: boolean
}

/** The invocation the harness hands one registered command handler. */
export interface DshCommandInvocation {
  /** Exact text following the command name, including separator whitespace. */
  rawInput: string
  /** The Agent whose surface received the command — the injection target. */
  agent?: unknown
  /** Cancellation for the invocation's own lifetime. */
  signal?: AbortSignal
  /** Files the user attached to the command, when the surface carries any. */
  attachments?: readonly unknown[]
  /**
   * Submit one user-role message into the INVOKING agent's own next turn, through
   * {@link DshAdapter.submitUserTurn}. Bound by `registerCommand`, so a handler
   * never has to touch the host's `invocation.agent` shape itself (AGENTS.md §6).
   *
   * A handler that only RETURNS `{kind:'success', text}` does not run the
   * objective — the host runs a command "without sending the command to the
   * model" — so a command that must start work submits through here (or through
   * a pre-step `{kind:'enter', messages:[…]}` decision, which needs no seam:
   * `onEvent` forwards to `ctx.on`).
   *
   * @returns true when the submission reached the agent's turn seam.
   */
  submit?: (message: DshUserMessage) => boolean
  [key: string]: unknown
}

/**
 * One command registration.
 *
 * `name` is the LOWERCASE name WITHOUT the leading slash: the host parses
 * `/^\/([a-z][a-z0-9_-]*)(?=$|[\t\n\r ])/u` and validates the registered name
 * against its own `COMMAND_NAME` pattern, so `/autoproject` registers as
 * `"autoproject"` — the ONE command this bundle contributes, which runs the
 * `mpd_autoproject` tool. A duplicate name THROWS inside the host registry.
 */
export interface DshCommandDef {
  /** The lowercase command name WITHOUT the leading slash: `/autoproject` registers as `autoproject`. */
  name: string
  /** Model-facing description shown by the command surface. */
  description: string
  /** Optional input hint; see {@link DshCommandInput}. */
  input?: DshCommandInput
  /** The handler the host calls with one invocation. */
  handler: (invocation: DshCommandInvocation) => unknown
}

// Producer tag of an injected message. The harness's format-v4 gate accepts a
// PRODUCER-OWNED kind and REFUSES the retired shared `plugin` member (measured on
// 0.1.7-rc.2: `dsh: format v4 message requires a producer-owned source kind`, which
// takes the whole boot down), so a producer names itself — `{kind:'user'}`,
// `{kind:'mpd-roles',reason:'session-start-advisory'}`, `{kind:'mpd-autoproject',…}`.
export interface DshUserMessageSource {
  /** Producer-owned tag naming the injector; the format-v4 gate refuses the retired shared `plugin` member. */
  kind: string
  [key: string]: unknown
}

/** A user-role message the harness accepts for session injection. */
export interface DshUserMessage {
  /** Fresh identity, the branded `MessageId` string the host stores. */
  id: string
  /** The fixed user role the harness's format-v4 message gate requires. */
  role: "user"
  /** The message body: exactly one text block for an injected advisory. */
  content: DshTextBlock[]
  /** Producer tag for this message; see {@link DshUserMessageSource}. */
  source: DshUserMessageSource
}

/** Input for {@link DshAdapter.userMessage}: the text plus an optional producer tag. */
export interface DshUserMessageInput {
  /** Model-facing text; becomes the single `text` content block. */
  text: string
  /** Producer tag; defaults to `{kind:'user'}` (a plain user gesture). */
  source?: DshUserMessageSource
}

/**
 * One selectable answer of a user question, in the bundle's own vocabulary.
 *
 * A structural copy of the harness's `AskUserQuestionOption`, redeclared HERE on purpose: no
 * consumer may import a harness type (AGENTS.md §6 — the adapter is the ONE contact surface), and
 * the two labels are what an answer travels back as, never an index.
 */
export interface DshQuestionOption {
  /** The label this option is answered with; matching is by label, never by position. */
  label: string
  /** Optional extra context a capable UI renders beside the label. */
  description?: string
}

/** One question of a user-questions request, narrowed to the fields this bundle forwards. */
export interface DshQuestionItem {
  /** Stable caller-provided id, echoed on the answer for this item. */
  id: string
  /** The question text to display. */
  question: string
  /** Optional short heading/group label. */
  header?: string
  /** Choices a UI may render; absent means the question expects free text. */
  options?: DshQuestionOption[]
  /** Whether more than one option may be selected; the harness defaults to single-select. */
  multiSelect?: boolean
}

/** One answer to one question, in the bundle's own vocabulary. */
export interface DshQuestionAnswer {
  /** The id of the question this answer belongs to. */
  id: string
  /** Selected option labels; may accompany `custom` for a multi-select question. */
  selected: string[]
  /** Free-text "Other" answer, present only when the human typed one. */
  custom?: string
}

/**
 * The harness's OWN `user-questions/request` reply shape: the answers wrapped in a single object.
 *
 * The waterfall's declared return value is `{ answers: [...] }`, NOT a bare array, and cordis
 * `waterfall()` hands the caller the OUTERMOST listener's return value — so a listener that answers
 * with an array replaces the harness envelope and the consuming tool crashes on `result.answers.map`.
 * Every listener on this event therefore speaks this object, `next()` forwards the downstream object
 * by identity, and only {@link DshAdapter.askUserQuestion} projects it down to a plain array for this
 * bundle's own callers.
 */
export interface DshQuestionAnswerEnvelope {
  /** One entry per answered question, in the harness's own order. */
  answers: DshQuestionAnswer[]
}

/** A user-question request as this bundle exposes it: the questions, their session, cancellation. */
export interface DshUserQuestionRequest {
  /** Questions to display, in ask order. */
  questions: DshQuestionItem[]
  /** Live session that owns the request, when the harness request names one. */
  sessionId?: string
  /** Cancellation lifetime of the pending request, forwarded unchanged. */
  signal?: AbortSignal
}

/** Input for {@link DshAdapter.askUserQuestion}: the questions plus their cancellation lifetime. */
export interface DshAskUserQuestionInput {
  /** Questions to display, in ask order. */
  questions: DshQuestionItem[]
  /** Cancellation lifetime, forwarded to the harness service unchanged. */
  signal?: AbortSignal
}

/**
 * Panel spec for {@link DshAdapter.dshGoPanel}.
 *
 * Opaque to this adapter by contract: `view`, `data` and `actions` are the DSH Go bridge's own
 * shapes, so they are forwarded verbatim rather than re-typed here (a copy would pin this file to
 * one bridge version).
 */
export interface DshGoPanelSpec {
  /**
   * The view tree the bridge renders, or a function it calls per render with the invocation scope
   * and the app's capabilities; required, passed through verbatim.
   */
  view: DshGoPanelView
  /** Data bindings the view reads; passed through verbatim. */
  data?: unknown
  /** Tap actions keyed by action name; passed through verbatim. */
  actions?: Record<string, unknown>
}

/** The scope of one DSH Go invocation (session, turn, message, clipboard…), forwarded verbatim. */
export type DshGoScope = Record<string, unknown>

/** The event payload of one DSH Go invocation, forwarded verbatim. */
export type DshGoEvent = Record<string, unknown>

/**
 * A tap handler registered through {@link DshAdapter.dshGoOn}.
 *
 * The return value is the bridge's effects object (`{ toast }`, `{ copy }`, an effect list, or the
 * v1.1 deferred shape) — `unknown` on purpose, because the bridge owns that vocabulary and a copy
 * here would pin this file to one bridge version.
 */
export type DshGoHandler = (scope: DshGoScope, event: DshGoEvent) => unknown

/**
 * The data function a composer strip registers through {@link DshAdapter.dshGoStrip}.
 *
 * `emit` pushes one line to the strip; the returned function is the bridge's cancel handle.
 */
export type DshGoStripData = (scope: DshGoScope, emit: (data: DshGoStripValue) => void, caps: DshGoCaps) => () => void

/** The `view` a panel spec carries: a static tree, or a per-render function of scope and caps. */
export type DshGoPanelView = DshGoView | ((scope: DshGoScope, caps: DshGoCaps) => DshGoView | Promise<DshGoView>)


/** Waterfall decision handed to a post-execute listener (the downstream result). */
export interface DshPostDecision {
  /** Which side of the waterfall produced the decision: a replacement or a veto. */
  kind: "accept" | "block"
  /** Replacement content when the listener accepts with one. */
  content?: unknown
  /** Replacement value for the tool result when the listener supplies one. */
  value?: unknown
  /** The harness's block-reason key; `decision.block(reason)` builds it. */
  feedback?: unknown
  /** Extra context entries appended to the downstream result. */
  additionalContexts?: unknown[]
  [key: string]: unknown
}

/**
 * The `tools/pre-execute` decision the harness's own gate consumes.
 *
 * Measured in the installed harness (`dsh-tools/lib/index.ts:3116`,
 * `types/index.d.ts:38`): the pre-execute waterfall resolves to this object and the
 * registry then reads `gate.kind` (`allow` dispatches, `ask` goes through approval,
 * `deny` is turned into an error result). A listener that returns without delegating
 * REPLACES it — the same veto shape `agent/pre-step` has.
 */
export interface DshPreDecision {
  /** The gate outcome the registry acts on: allow dispatches, ask goes through approval, deny errors. */
  kind: "allow" | "ask" | "deny"
  /** Human-readable reason attached to an ask or deny decision. */
  reason?: unknown
  [key: string]: unknown
}

/** The raw result object a tool returned, as the post-execute waterfall sees it. */
export interface DshPostResult {
  /** Replacement content blocks when a listener rewrote the result. */
  content?: unknown
  /** Whether the harness marked the result an error. */
  isError?: boolean
  /** The error the tool reported; its `message` is read when present. */
  error?: { message?: string } | unknown
  /** The tool's structured value, when the result carries one. */
  value?: unknown
  [key: string]: unknown
}

/** One subagent spawn request as the adapter forwards it. */
export interface DshSpawnSpec {
  /** Display label for the child session. */
  label: string
  /** The child's task; a plain string becomes one text block. */
  prompt: string | DshTextBlock[]
  /** Flat route (preferred by this bundle) or the harness-shaped agentOptions. */
  provider?: string
  /** Model id for the child, merged after the flat provider/model keys. */
  model?: string
  /** Harness-shaped route object; its keys are merged after the flat ones. */
  agentOptions?: { provider?: string; model?: string; reasoningEffort?: string }
  /**
   * Independent preset id for the child, on a harness that still offers preset selection.
   *
   * Requires the provider to advertise `agentPreset`; the in-process spawn provider does.
   */
  agentPreset?: string
  /**
   * Persona text for the child's system prompt — RETIRED harness generation only.
   *
   * Harness 0.2.1-rc.2 dropped `persona` from the start request, so it is forwarded on the
   * `start()` arm alone. On the `startActivation()` arm it is NOT forwarded and the adapter logs
   * that ONCE per process rather than dropping it silently: a persona there belongs to the
   * selected preset's composition.
   */
  persona?: string
  /**
   * Tool filter forwarded verbatim — RETIRED harness generation only.
   *
   * Like {@link DshSpawnSpec.persona}, 0.2.1-rc.2 removed it from the start request: the
   * `startActivation()` arm does not forward it and logs the omission once.
   */
  toolFilter?: unknown
  /** A project one-shot's exact file scope, installed before its first request. */
  helperFiles?: DshHelperFiles
  /** Maximum nesting depth the child may spawn down to. */
  maxDepth?: number
  /** JSON Schema the child's answer must satisfy. */
  outputSchema?: Record<string, unknown>
  /** The parent Agent authorizing the spawn. */
  parent?: unknown
  /** Cancellation for the spawn and for the child's run. */
  signal?: AbortSignal
  /** Subagent PROVIDER name; this bundle uses the in-process "spawn" provider. */
  mode?: string
  /**
   * The child's EFFECTIVE working directory, forwarded as `request.cwd` when supplied.
   *
   * This moves WHERE the child's tools read and write; it never moves the child's STATE ROOT,
   * which stays the parent's workspace (D1 of `.mpd/plans/agent-worktrees.md`). Omitted means the
   * host's own default — the parent agent's directory — so an absent path is never sent as
   * `cwd: undefined`.
   */
  cwd?: string
}

/** The normalized answer of one completed spawn. */
export interface DshSpawnResult {
  /** The child's final text, the empty string when it produced none. */
  output: string
  /** The child's structured answer, when an outputSchema was requested. */
  structured: any
  /** Why the child stopped, or null when the host declared none. */
  stopReason: string | null
}

/**
 * A STARTED one-shot child, before its report exists (§D2 of the throughput contract).
 *
 * This is the shared handle every one-shot consult rides: the blocking `spawnAgent` is only its
 * `result` projection, and the background tools (`mpd_role_spawn_async`, `mpd_role_consult`) hold it
 * while the captain does other work. A CHILD failure stays a REJECTION: `result` disposes the
 * activation first and then rethrows, so the failure reaches the consult supervisor's `failRecord`
 * and the consult settles `failed` with the failure text. Only a TEARDOWN failure is swallowed
 * (`releaseActivation`), so a consult that produced its report is never reported as a failed consult.
 */
export interface DshAsyncAgent {
  /** The child's session id the host minted (empty string when the host reports none). */
  id: string
  /** The normalized report, settling ONCE, after the activation was released. */
  result: Promise<DshSpawnResult>
  /** Cancel exactly this child through the harness interrupt seam; idempotent and best-effort. */
  interrupt(): void
}

// ── the official Agent Teams plane ──────────────────────────────────────────
// The shapes below are the INSTALLED harness's own public team types
// (`@deepseek-ai/dsh-experimental-agent-team/lib/types/{roster,types}.d.ts`),
// re-declared HERE rather than imported: the package is not resolvable by bare
// specifier from this repository, and AGENTS.md §6 makes this file the ONE place
// a harness rename or reshape is absorbed, so the mpd-facing contract must not
// depend on the host's module layout. Field names mirror the host exactly, so a
// consumer never has to guess and a projection below never invents a key.

/**
 * One part of the official `agentTeams` surface this adapter probes (D6b/A1).
 *
 * 0.2.2-rc.2 kept the shared task board and REMOVED the roster/mailbox/spawn API; 0.2.2-rc.1 has
 * both halves. ONE predicate ({@link DshTeamServiceSurface}) reports every part, so no team method
 * tests the raw service itself.
 */
export type DshTeamSurfaceName = "identity" | "roster" | "task-board" | "send" | "wait" | "spawn" | "interrupt" | "enable-switch"

/**
 * The STRUCTURED answer a team operation gives when this host generation does not expose the part
 * of the official surface it needs.
 *
 * 0.2.2-rc.2 turned `ctx.agentTeams` into a task-board-only service. A caller must never receive a
 * raw service throw for that (D6b): roster/board reads answer an empty result carrying this marker,
 * and command-shaped answers carry it as an optional field. `capabilities()` publishes the same
 * facts, so a caller can gate BEFORE acting; the marker serves a caller that did not.
 */
export interface DshTeamUnsupported {
  /** Stable discriminator: a caller branches on this instead of parsing prose. */
  readonly unsupported: true
  /** Which part of the official surface is missing. */
  readonly capability: DshTeamSurfaceName
  /** The host generation, as this adapter observed it. */
  readonly generation: "task-board-only" | "partial" | "absent"
  /** ONE actionable sentence: the missing part, the generation, and the supported path. */
  readonly reason: string
}

/**
 * A team row array that may also carry the degraded marker (see {@link DshTeamUnsupported}).
 *
 * It IS a plain array — `map`/`filter`/iteration behave exactly as before — and the marker is a
 * non-enumerable property, so a consumer serializing the rows cannot leak it into a record.
 */
export type DshTeamMarkedArray<T> = T[] & { readonly unsupported?: DshTeamUnsupported }

/**
 * The `agentTeams` surface as ONE capability predicate reports it (D6b).
 *
 * Every team adapter method derives its behavior from this shape instead of testing the raw
 * service, so the "present is not servable" and "board is not roster" distinctions are decided in
 * exactly one place. `present` names the raw row; the rest name the seam family a method needs.
 */
export interface DshTeamServiceSurface {
  /** The service is mounted at all (`ctx.get("agentTeams")` answered a value). */
  present: boolean
  /** The identity read (`tryMembership`) — what `teamMembership` consults FIRST. */
  identity: boolean
  /** The roster read (`listMembers`) — what `teamListMembers` needs. */
  roster: boolean
  /** The shared task board: ALL FOUR task methods, i.e. the board is fully usable. */
  taskBoard: boolean
  /** The single board seams, so a PARTIAL board keeps today's per-method throw exactly. */
  createTask: boolean
  /** The task-read seam; see {@link DshTeamServiceSurface.createTask}. */
  getTask: boolean
  /** The board-list seam; see {@link DshTeamServiceSurface.createTask}. */
  listTasks: boolean
  /** The board-write seam; see {@link DshTeamServiceSurface.createTask}. */
  updateTask: boolean
  /** Queueing a peer message (`sendMessage`) — what `teamSendMessage` needs. */
  send: boolean
  /** Waiting for a change (`waitForChange`) — what `teamWaitForChange` needs. */
  wait: boolean
  /** Raising a teammate (`spawnTeammate`) — what `teamSpawnTeammate` needs. */
  spawn: boolean
  /** Interrupting a teammate (`interrupt`) — what `teamInterrupt` needs. */
  interrupt: boolean
  /** The 0.2.2-rc.2 Team enable switch (`isEnabled` AND `setEnabled`). */
  enableSwitch: boolean
  /** The mailbox as a whole: `send` AND `wait` (the existing `teamMessages` flag). */
  messaging: boolean
}

/** One Agent's Team identity, as `tryMembership(agent)` resolves it (`TeamMembership`). */
export interface DshTeamMembership {
  /** The implicit team's identity (the Lead Session id, branded `TeamId` on the host). */
  teamId: string
  /** Whether this Agent is the team's Lead or one of its members. */
  role: "lead" | "teammate"
  /** The model-facing member name. */
  name: string
}

/** One runtime-enriched roster row (`TeamMemberView`). */
export interface DshTeamMemberView {
  /** The member's session id, unique inside its team. */
  id: string
  /** The model-facing member name used to address it. */
  name: string
  /** The member's team role, mirroring the host's own union. */
  role: "lead" | "teammate"
  /** The member's lifecycle state; anything undeclared reads as inactive. */
  status: "running" | "inactive" | "provisioning" | "failed"
  /** Free-text description the spawn request carried. */
  description?: string
  /** Provider route the member was spawned on, when the host reports one. */
  provider?: string
  /** Whether the member started from a fresh context or forked its parent's. */
  context?: "fresh" | "fork"
  /** Model id the member runs on, when the host reports one. */
  model?: string
  /** Always an array (`[]` when the host declares none), so a consumer can iterate. */
  diagnostics: string[]
}

/** Durable task lifecycle (`TeamTaskStatus`). */
export type DshTeamTaskStatus = "pending" | "in_progress" | "completed" | "deleted"

/** One runtime-enriched shared-task row (`TeamTaskView`). */
export interface DshTeamTaskView {
  /** The task's identity, stable across revisions. */
  id: string
  /** Compare-and-set revision the caller must echo back to mutate the task. */
  revision: number
  /** One-line subject shown on the board. */
  subject: string
  /** Full task description; the empty string when the host declared none. */
  description: string
  /** The task's lifecycle status, normalized onto the four declared values. */
  status: DshTeamTaskStatus
  /** Ids of tasks that must complete before this one may be claimed; always an array. */
  blockedBy: string[]
  /** Paths this task may write, used by the board's conflict warnings; always an array. */
  writeScopes: string[]
  /** Name of the member that currently owns the task, while it is claimed. */
  ownerName?: string
  /** Whether every blocker is complete and the task may be claimed. */
  ready: boolean
  /** Overlap warnings the board computed for this task's write scopes; always an array. */
  writeScopeWarnings: string[]
}

/** Input for one new shared task (`CreateTeamTaskRequest`). */
export interface DshTeamCreateTaskRequest {
  /** One-line subject for the new task. */
  subject: string
  /** Optional full description of the work. */
  description?: string
  /** Ids of tasks that must complete first; the board copies them onto the row. */
  blockedBy?: readonly string[]
  /** Paths the new task may write; no scope means no claim restriction. */
  writeScopes?: readonly string[]
}

/** The eight supported task transitions (`TeamTaskAction`). */
export type DshTeamTaskAction =
  | "claim" | "release" | "edit" | "set_dependencies" | "complete" | "reopen" | "reassign" | "delete"

/** One compare-and-set task mutation (`UpdateTeamTaskRequest`). */
export interface DshTeamUpdateTaskRequest {
  /** Id of the task to mutate. */
  taskId: string
  /** The revision the caller last read; a mismatch makes the host refuse the write. */
  expectedRevision: number
  /** The transition to apply; see {@link DshTeamTaskAction}. */
  action: DshTeamTaskAction
  /** Replacement subject, used by the edit action. */
  subject?: string
  /** Replacement description, used by the edit action. */
  description?: string
  /** Replacement dependency set, used by set_dependencies. */
  blockedBy?: readonly string[]
  /** Replacement write scopes, used by the edit action. */
  writeScopes?: readonly string[]
  /** Replacement owner name, used by reassign. */
  owner?: string
}

/** Input for one durable peer message (`SendTeamMessageRequest`). */
export interface DshTeamSendMessageRequest {
  /** Name of the member the message is addressed to. */
  target: string
  /** The message body, forwarded verbatim to the durable mailbox. */
  content: unknown
  /** Cancellation for the send itself. */
  signal?: AbortSignal
}

/** Result after a peer message enters the durable mailbox (`SendTeamMessageResult`). */
export interface DshTeamSendMessageResult {
  /** Identity of the queued mailbox entry; the empty string on a degraded answer (nothing was queued). */
  messageId: string
  /**
   * Whether delivery happened immediately, the entry waits in the mailbox, or this host generation
   * cannot send at all. `unsupported` means NOTHING was sent: gate on `capabilities().teamMessaging`.
   */
  status: "accepted" | "queued" | "unsupported"
  /** Set ONLY on a degraded answer (this host generation exposes no messaging API). */
  unsupported?: DshTeamUnsupported
}

/** Input for one durable teammate (`SpawnTeammateRequest`). */
export interface DshTeamSpawnTeammateRequest {
  /** The member name, unique inside its team. */
  name: string
  /** Description the host shows on the roster. */
  description: string
  /** The teammate's task prompt, forwarded verbatim. */
  prompt: unknown
  /** Whether the teammate starts fresh or forks the Lead's context. */
  context?: "fresh" | "fork"
  /** Provider route override, when the host accepts one. */
  provider?: string
  /** Cancellation for the spawn and for the teammate's run. */
  signal?: AbortSignal
}

/** Result after one teammate reaches a durable active or failed edge. */
export interface DshTeamSpawnTeammateResult {
  /** The roster row the host produced for the new teammate; empty on a degraded answer. */
  member: DshTeamMemberView
  /** Set ONLY on a degraded answer (this host generation exposes no spawn API). */
  unsupported?: DshTeamUnsupported
}

// ── THE TEAM EXECUTOR: mpd's team system behind ONE seam ─────────────────────
//
// WHY THIS EXISTS (the 2026-09-30 team-plane split, W2). Until now the ONLY way to
// raise a teammate was the official service, so the bundle's team plane could not exist
// in a composition where that service is absent or unmountable — measured in the
// `dsh-tui` case, where `TeamService`'s ROOT-bound projection registration is refused
// and the row never activates at all.
//
// A team's life is three operations, and BOTH backends can perform them:
//   spawn a member · deliver a message to it · interrupt it.
// Everything else a team has (the roster, the board, the dependency DAG, attempts,
// verdicts) belongs to `mpd-team-core`'s own record, which is why this seam is
// deliberately NARROW: the more it carries, the more the two backends must agree on,
// and the more the official plane creeps back into being the system of record.
//
// The two implementations, and what each one buys:
//   `native`   — the harness durable-child start (`startActivation` on 0.2.1+, the retired
//                `startContinuable` below it) + `sendMessage` + `interrupt`, with the
//                provider and the per-member `agentOptions` chosen BY THE CALLER. That is
//                the whole point: a teammate's model route stops depending on the
//                official tool row's `freshProvider` config, the read-only deny list and
//                the persona travel as ordinary spawn arguments, and nothing here needs
//                the official plugin to be mounted. DEFAULT.
//   `official` — the `dsh.team*` calls the bundle already made. Kept because it is a real
//                implementation with behaviour the native path does not reproduce
//                (adjacency-checked delivery between peers, a host-owned roster), and
//                because a composition that already runs it must not regress.
//
// Selection is a CAPABILITY decision, made once and REPORTED (`reason`), never guessed at
// a call site. An explicit override exists for a diagnosis, not for normal operation.

/** Which backend raises and drives a team's members. */
export type DshTeamExecutorKind = "native" | "official"

/** Everything a backend needs to raise ONE member, in a vocabulary both backends can serve. */
export interface DshTeamSpawnRequest {
  /** The mpd team this member belongs to; carried into the native registry for membership. */
  teamId: string
  /** The mpd member id (`M1`), which is what a caller addresses the member by. */
  memberId: string
  /** The member's display name; unique inside its team and what the roster shows. */
  name: string
  /** One-line description shown on the roster; also the identity the roster route reads. */
  description: string
  /**
   * The member's ROLE label, when its creator knows one (`Architect`, `Reviewer`, …).
   * NATIVE only: it is the FIRST identity channel the route reads, before the description's head
   * and the whole name. The official backend ignores it — its identity channel is the descriptor
   * label (`description`) alone.
   */
  role?: string
  /** The instantiation prompt the member receives. */
  prompt: string
  /**
   * The subagent provider to raise the member through (`spawn`, `fork`, `mpd-roster`, …).
   * NATIVE only — the official backend resolves its provider from row config and has no
   * per-call override, which is exactly the limitation this seam removes. Absent means
   * the composition's own default (`spawn`).
   */
  provider?: string
  /**
   * Harness-shaped `AgentOptions` (provider / model / reasoningEffort) for this member.
   * NATIVE only, for the same reason as {@link provider}: it is how a roster slot route
   * reaches a teammate WITHOUT the official tool row's `freshProvider` indirection.
   */
  agentOptions?: unknown
  /**
   * The ABSOLUTE delegation-depth cap the member's own activation must respect (the harness
   * `startActivation` request's `maxDepth`). NATIVE only: the native backend forwards it verbatim
   * when the caller supplied one and OMITS the field entirely when it did not, which is what lets a
   * subcaptain raise a deeper team without touching the `subagent` tool's service default
   * (capability fact F1). The OFFICIAL backend has no per-call depth channel and ignores it.
   */
  maxDepth?: number
  /**
   * The member's EFFECTIVE working directory — its own git worktree (contract D3).
   *
   * NATIVE only: it is forwarded as the start request's `cwd`, moving where the member reads and
   * writes while its state root stays the parent workspace (D1). The OFFICIAL backend has no
   * per-call cwd channel, so a supplied path is reported in ONE log line and the member runs in
   * the shared checkout (D7) — degraded, never an error.
   */
  cwd?: string
  /** Publish a reserved native child id before its first turn. Older and official backends omit this callback. */
  onOpening?: (handle: string) => void
  /** Cancellation until the initial message is accepted. */
  signal?: AbortSignal
}

/** What one backend reports after raising a member. */
export interface DshTeamSpawnResult {
  /** The backend's OWN handle for the member (a durable child session id). Never an mpd id. */
  handle: string
  /** Which backend produced it, so a caller can record it and a reader can see it. */
  executor: DshTeamExecutorKind
}

/** One member a backend currently knows about, for a surface that lists them. */
export interface DshTeamExecutorMember {
  /** The backend's own handle. */
  handle: string
  /** The mpd team id this member was raised for. */
  teamId: string
  /** The mpd member id this handle was raised for. */
  memberId: string
  /** The member's display name. */
  name: string
}

/**
 * The ONE seam a team's execution goes through.
 *
 * Every method is total: an absent backend is a REFUSAL with a sentence, never a crash and
 * never a silent success. A caller records what this seam answers; it never infers it.
 */
export interface DshTeamExecutor {
  /** Which backend this is. A caller records it; a reader sees it. */
  readonly kind: DshTeamExecutorKind
  /** Why this backend is the active one — shown on a boot line and carried into a refusal. */
  readonly reason: string
  /** The subagent provider names this backend can raise a member through; `[]` for official. */
  providers(): string[]
  /**
   * Raise one member.
   * @param caller - the exact live Lead agent the member is raised under.
   * @param request - who the member is, what it is told, and (native) how it is routed.
   * @returns the backend's handle for the member.
   * @throws when the member cannot be raised — a member that does not exist must be loud.
   */
  spawn(caller: unknown, request: DshTeamSpawnRequest): Promise<DshTeamSpawnResult>
  /**
   * Deliver one message to a member.
   * @param caller - the exact live sender authorizing the delivery.
   * @param handle - the backend handle {@link spawn} returned.
   * @param content - the message text.
   * @param signal - cancellation, owning the operation only until acceptance.
   * @throws when the message was not admitted.
   */
  send(caller: unknown, handle: string, content: string, signal?: AbortSignal): Promise<void>
  /**
   * Interrupt a member's current turn. Fire-and-return, like both underlying seams.
   * @param caller - the exact live caller authorizing the interrupt.
   * @param handle - the backend handle {@link spawn} returned.
   * @throws when the interrupt is refused.
   */
  interrupt(caller: unknown, handle: string): Promise<void>
  /** Dispose the exact worktree-backed activation this executor owns, when that lease is still available. */
  releaseWorktreeActivation?(teamId: string, memberId: string, handle: string): Promise<void>
  /**
   * The team identity of one live agent, in the SAME shape the official roster answers, so
   * a consumer (the read-only discipline's tool guard) needs no knowledge of the backend.
   * @param agent - the agent to identify.
   * @returns the membership, or undefined when this agent is not a member of any team.
   */
  membership(agent: unknown): DshTeamMembership | undefined
  /** The members this backend currently knows about; `[]` when it tracks none. */
  members(): DshTeamExecutorMember[]
}

/** The target status sampled before a teammate interrupt. */
export interface DshTeamInterruptResult {
  /** The member's status sampled immediately BEFORE cancellation; `inactive` on a degraded answer. */
  previousStatus: "running" | "inactive"
  /** Set ONLY on a degraded answer (this host generation exposes no interrupt API). */
  unsupported?: DshTeamUnsupported
}

/** Result of waiting for Team activity (`TeamWaitResult`). */
export interface DshTeamWaitResult {
  /** Whether the wait expired instead of observing a change; `true` on a degraded answer. */
  timedOut: boolean
  /** Set ONLY on a degraded answer (this host generation exposes no wait API). */
  unsupported?: DshTeamUnsupported
}

/**
 * One LIVE Team, folded from the agent registry (see {@link DshAdapter.teamLiveTeams}).
 *
 * There is no durable `.mpd/team` record any more (the harness keeps team state in the
 * Lead Session log and publishes it as the `agentTeam` Session projection), so a live
 * Lead Agent is the only handle from which a roster and a board can be read.
 */
export interface DshTeamView {
  /** The implicit team identity (the Lead Session id on the host). */
  teamId: string
  /** Model-facing name of the Lead that owns this team. */
  leadName: string
  /** The Lead's session id, which is also the team identity. */
  leadSessionId: string
  /** The team's current roster, one projected row per member. */
  members: DshTeamMemberView[]
  /** The team's current board, tombstones excluded. */
  tasks: DshTeamTaskView[]
}

/**
 * The `agent/pre-step` payload, as much of it as an mpd listener depends on.
 *
 * MEASURED against the installed harness (`dsh-agent-loop/lib/index.ts`
 * `preStep()`): the waterfall is dispatched with `{messages: claimed, turn, step,
 * agent?, signal}` and its default decision is `{kind:'enter', messages}` — the
 * SAME payload `dsh-agent-instructions` and `dsh-compaction-basic` read. `messages`
 * are the step's claimed inbox items, which is where the user-role turn lives.
 */
export interface DshAgentPreStep {
  /** The Agent the step belongs to, when the loop's dispatcher fuses it into the payload. */
  agent?: unknown
  /** The step's claimed inbox messages, which is where the user-role turn lives. */
  messages?: readonly unknown[]
  /** Ordinal of the turn this step belongs to. */
  turn?: number
  /** Ordinal of the step inside its turn. */
  step?: number
  /** Cancellation for the step. */
  signal?: AbortSignal
  [key: string]: unknown
}

/**
 * The `agent/pre-step` decision the harness consumes: `{kind:'enter', messages}`
 * carrying the messages the step will run with, or `{kind:'reject'}` to refuse it.
 *
 * A listener may replace `messages` (that is how a user-role advisory notice is
 * injected) — see {@link DshAdapter.onAgentPreStep}.
 */
export interface DshPreStepDecision {
  /** The decision kind the loop switches on: enter runs the step, reject refuses it. */
  kind?: string
  /** The messages the step will run with; a listener may replace this list. */
  messages?: readonly unknown[]
  [key: string]: unknown
}

/** The normalized outcome of one in-process tool call. */
export interface DshToolCallResult {
  /** Whether the call completed without the harness marking an error. */
  ok: boolean
  /** Whether the harness returned an error result for the call. */
  isError: boolean
  /** The tool's structured value, on success. */
  value?: unknown
  /** The failure's message, when the call did not succeed. */
  error?: unknown
  /** The harness's own result object, for a caller that needs an unprojected field. */
  raw?: unknown
}

/** One skill row as the skills registry reports it. */
export interface DshSkillSummary {
  /** The skill's registered name, used to load it. */
  name: string
  /** Model-facing description of what the skill covers. */
  description?: string
  /** Which registry served the skill: bundled, user, or a provider name. */
  source?: string
  /** Name of the provider that owns the skill, when it is not the built-in loader. */
  provider?: string
  /** Location of the skill's resources, when they are not in-process text. */
  resourceBase?: { kind: string; path?: string; url?: string; description?: string }
  [key: string]: unknown
}

/** One agent preset row as the preset registry reports it. */
export interface DshPresetInfo {
  /** The preset's id, unique inside the registry. */
  id: string
  /** Filesystem path of the preset, when the host resolved one. */
  path?: string
  /** The trust level the host assigned to the preset. */
  trust?: string
  /** Why the preset is unusable, when the host marked it broken. */
  broken?: string
}

/**
 * One system-prompt section, as {@link DshAdapter.registerPromptSection} forwards it.
 *
 * MEASURED against the installed harness (`dsh-system-prompt/lib/types/index.d.ts`
 * `PromptSection`): `name` is unique (a duplicate registration THROWS inside the
 * registry, and that error is deliberately NOT swallowed here), sections are
 * concatenated in ascending `order`, and `text` is either static or a provider
 * re-evaluated at every assembly. The host's optional `complete` flag is not modelled
 * because no mpd caller sets it; the open index signature keeps such extra keys
 * forwardable VERBATIM instead of being silently dropped by a spread.
 */
export interface DshPromptSection {
  /** Unique section name; a duplicate THROWS inside the registry. */
  name: string
  /** Sort position: sections are concatenated in ascending order. */
  order: number
  /** Static text, or a provider re-evaluated at every assembly with `{agent, scope, signal?}`. */
  text: string | ((ctx: unknown) => string)
  [key: string]: unknown
}

/**
 * One agent's OWN scope: the RAW agent context plus the three members a plugin needs
 * from it, each a thin forwarder bound to that same context object.
 *
 * `context` IS `agent.ctx` (identity, never a projection). That is load-bearing:
 * the adopted agent-teams plugin hands it to a member's setup callback, and
 * `dsh-tools`' `restrict` resolves against a REAL scoped cordis context — a rebuilt
 * look-alike would be rejected there.
 *
 * Measured harness shapes: `dsh-tools/lib/types/index.d.ts`
 * `restrict(filter): () => void` (the filter is `{allow?, deny?}` of names);
 * cordis `ctx.on(event, listener): () => void` and `ctx.effect(fn, label?): () => void`.
 */
export interface DshAgentScope {
  /** The RAW `agent.ctx` — identity, never a projection. */
  context: unknown
  /** Per-agent tool restriction, resolved against that same real scoped context. */
  tools: { restrict(filter: { allow?: readonly string[]; deny?: readonly string[] }): () => void }
  /** The scope's own event subscription (`ctx.on`), returning its disposer. */
  on(event: string, handler: (...args: unknown[]) => unknown): () => void
  /** Run `fn` as an effect owned by that scope and return its disposer. */
  effect(fn: () => unknown, label?: string): () => void
}

/** One boolean per seam, so a caller can degrade instead of crashing. */
export interface DshCapabilities {
  /** `ctx.get("tools")` answered at probe time. */
  tools: boolean
  /** The registry's `register()` — the seam `registerTool`/`registerTools` need. */
  toolsRegister: boolean
  /** The registry's `guard()` — the seam `guardTool` needs. */
  toolsGuard: boolean
  /** The registry's `get()` — what `hasTool` reads. */
  toolsGet: boolean
  /** The registry's `execute()` — what `executeTool` drives. */
  toolsExecute: boolean
  /** The `tools/pre-execute` waterfall is reachable through the event bus. */
  toolsPreExecute: boolean
  /** The `tools/post-execute` waterfall is reachable through the event bus. */
  toolsPostExecute: boolean
  /** `ctx.get("subagents")` answered at probe time. */
  subagents: boolean
  /** The service's `start()` — the seam `spawnAgent` needs. */
  subagentsSpawn: boolean
  /** `ctx.get("skills")` answered at probe time. */
  skills: boolean
  /** The skills registry's `registerProvider()` — what `registerSkillProvider` needs. */
  skillsProvider: boolean
  /** The preset registry's `resolve()` — what `resolvePreset` needs. */
  agentPresets: boolean
  /** `ctx.get("commands")`: the human-command registry. */
  commands: boolean
  /** The registry's `register()` — the seam {@link DshAdapter.registerCommand} needs. */
  commandsRegister: boolean
  /**
   * The turn-submission seam: at least one LIVE agent exposes `agent.followup`,
   * i.e. {@link DshAdapter.submitUserTurn} can start a turn for it.
   *
   * This is a LIVE-REGISTRY probe (the same shape as {@link DshCapabilities.compactionForAgent}),
   * so a composition with no live session reports false even though the surface
   * exists. `submitUserTurn`'s own boolean return is therefore the authoritative
   * per-call signal; this flag is the apply-time snapshot.
   */
  turnSubmit: boolean
  /** The live-session registry (`agents.list`) — the only way to reach a member's Agent. */
  agents: boolean
  /** `ctx.get("compaction")`: the HOST-plane engine. Never used to drive a member. */
  compaction: boolean
  /** A memoized per-agent engine lookup through the agent's OWN scoped context. */
  compactionForAgent: boolean
  /** The harness event seam (`ctx.on`) — used to observe status edges. */
  events: boolean
  /**
   * The model-catalog seam: `ctx.get("llm")` exposes ALL THREE methods
   * {@link DshAdapter.llmCatalog} reads (`listProviders`, `listModels`,
   * `resolveModelInfo`). Callers degrade to their declared option lists when false.
   */
  llmCatalog: boolean
  /**
   * The VERBATIM host-tool registration seam (`tools.register`) used by
   * {@link DshAdapter.registerHostTool}. Same probe as {@link DshCapabilities.toolsRegister},
   * reported separately because the two methods carry DIFFERENT contracts: `registerTool`
   * normalizes a definition, `registerHostTool` forwards an already harness-shaped one.
   */
  toolsRegisterHost: boolean
  /**
   * `ctx.subagents.getProvider` AND `.list` (both must be callable, because
   * {@link DshAdapter.subagentProvider} and {@link DshAdapter.subagentProviders} address
   * the same catalogue; a half-present service reports false so a caller degrades to its
   * own message instead of a `TypeError`).
   */
  subagentsProvider: boolean
  /**
   * `ctx.subagents` can raise a durable child on THIS harness generation.
   *
   * True when the service exposes `startActivation` (harness 0.2.1+) or the retired
   * `startContinuable`; `teamExecutor().reason` names WHICH member was bound, so a future
   * rename is one boot line away from diagnosis.
   */
  subagentsContinuable: boolean
  /**
   * The NATIVE team executor is the active backend for `teamExecutor()`.
   *
   * The pre-flight check for a caller that must know whether a team member will be raised
   * through mpd's own path (true) or through the mounted official service (false). It is
   * deliberately not the only thing a caller reads: `teamExecutor().reason` carries the
   * sentence, including the case where NEITHER backend can serve and every call will refuse.
   */
  teamExecutorNative: boolean
  /**
   * The OFFICIAL team executor is SERVABLE for `teamExecutor()`: the mounted `agentTeams` service
   * carries ALL FOUR executor seams (`spawnTeammate`, `sendMessage`, `interrupt`, `waitForChange`),
   * not merely the task board.
   *
   * D6: presence is not servability. 0.2.2-rc.2's service is task-board only, so it reports FALSE
   * here while `teamTasks` is TRUE, and the executor falls through to the native backend. Native
   * remains the default when both can serve.
   */
  teamExecutorOfficial: boolean
  /** `ctx.subagents.interrupt` — the parked-child interrupt seam. */
  subagentsInterrupt: boolean
  /** `ctx.llm.listModels` — the per-provider model list (the catalog seam needs its own trio). */
  llmListModels: boolean
  /** `ctx.llm.resolveCallConfig` — resolves one call's provider/model/effort config. */
  llmResolveCallConfig: boolean
  /** `ctx.systemPrompt.section` — the system-prompt contribution seam. */
  systemPromptSection: boolean
  /**
   * A live agent's own context exposes every member {@link DshAgentScope} promises
   * (`on`, `effect`, `tools.restrict`), i.e. {@link DshAdapter.agentScope} can build a
   * scope for it.
   *
   * Like {@link DshCapabilities.turnSubmit} this is a LIVE-REGISTRY probe, so a
   * composition with no live session reports false even though the surface exists;
   * `agentScope`'s own `undefined` return is the authoritative per-call signal.
   */
  agentScope: boolean
  /**
   * A live agent exposes `followup` — the THROWING turn seam
   * {@link DshAdapter.startAgentTurn} forwards to. Same live probe as
   * {@link DshCapabilities.turnSubmit}; the two flags are distinct because the METHODS
   * have deliberately different contracts (throwing vs boolean).
   */
  agentTurnStart: boolean
  /** A live agent exposes `cancel` — the seam {@link DshAdapter.cancelAgentTurn} forwards to. */
  agentTurnCancel: boolean
  /**
   * A live agent exposes `steer` — the seam {@link DshAdapter.steerAgentTurn} forwards to
   * (nearest-step steering, distinct from `followup`'s own new turn).
   */
  agentTurnSteer: boolean
  /**
   * A live agent exposes `inject` — the inbox seam {@link DshAdapter.injectAgentMessage}
   * forwards to.
   */
  agentTurnInject: boolean
  /**
   * A live agent's OWN scope exposes `systemPrompt.section`, i.e.
   * {@link DshAdapter.agentPromptSection} can register a section for THAT agent
   * (and not for every session of the process).
   *
   * A LIVE-REGISTRY probe like {@link DshCapabilities.agentScope}: a composition with
   * no live session reports false although the surface exists, and the per-call
   * return/throw stays authoritative.
   */
  agentPromptSection: boolean
  /**
   * The `agent/pre-step` waterfall is reachable (`ctx.on`), i.e.
   * {@link DshAdapter.onAgentPreStep} can observe and amend a step's decision.
   * Same probe as {@link DshCapabilities.events}; reported apart because the two
   * methods carry different contracts (a raw forwarded listener vs. one whose
   * decision replaces the downstream one).
   */
  agentPreStep: boolean
  /**
   * A LIVE agent's own scope exposes `on`, i.e. {@link DshAdapter.registerAgentPreStep} can
   * register an `agent/pre-step` listener THAT DELIVERY REACHES.
   *
   * This is the flag a caller must branch on for the waterfall: a scope-filtered dispatch
   * reaches a listener only when the listener's scope is the dispatch scope or an ancestor of
   * it, so the agent-scoped registration is the reliable one (see
   * {@link DshAdapter.registerAgentPreStep}). A LIVE-REGISTRY probe like
   * {@link DshCapabilities.agentScope}: no live session reports false although the surface
   * exists, and the per-call throw stays authoritative.
   */
  agentPreStepScope: boolean
  /**
   * The official Agent Teams service (`ctx.get("agentTeams")`) exposes the IDENTITY +
   * ROSTER read surface (`tryMembership` and `listMembers`).
   *
   * PER GENERATION: `true` on 0.2.2-rc.1; **FALSE on 0.2.2-rc.2**, whose service is task-board
   * only (the roster/mailbox/spawn API was removed). This is NOT the pre-flight for board work —
   * gate board callers on {@link DshCapabilities.teamTasks}. It also does not gate the two finer
   * families, which report their own flags below.
   */
  team: boolean
  /**
   * The raw `agentTeams` service is MOUNTED, whatever it can do (A1 item 3).
   *
   * `true` on BOTH generations (and on a task-board-only host it is the flag that says "a service
   * is there"), so a consumer can tell "this host removed the roster API" apart from "this
   * composition mounts no team row at all". {@link DshAdapter.teamService} hands the raw value out
   * only when this is true.
   */
  teamServiceMounted: boolean
  /**
   * The roster read is usable: `tryMembership` AND `listMembers` (the fine-grained twin of
   * {@link DshCapabilities.team}, added by A1/D6b; `team` is kept for existing consumers).
   */
  teamRoster: boolean
  /**
   * The shared task board is usable: `createTask`, `getTask`, `listTasks` and
   * `updateTask` are ALL callable, so {@link DshAdapter.teamCreateTask} /
   * `teamGetTask` / `teamUpdateTask` / `teamListTasks` can run.
   *
   * THE board pre-flight: `true` on both generations (rc.2 kept the board).
   */
  teamTasks: boolean
  /**
   * The peer-mailbox surface is usable: `sendMessage` AND `waitForChange` are callable,
   * so {@link DshAdapter.teamSendMessage} and {@link DshAdapter.teamWaitForChange} can run.
   * FALSE on 0.2.2-rc.2 (the mailbox was removed).
   */
  teamMessages: boolean
  /** The SEND half alone (`sendMessage`) — the pre-flight for {@link DshAdapter.teamSendMessage}. */
  teamMessaging: boolean
  /** Raising a teammate (`spawnTeammate`) — the pre-flight for {@link DshAdapter.teamSpawnTeammate}. */
  teamSpawn: boolean
  /** Waiting for a change (`waitForChange`) — the pre-flight for {@link DshAdapter.teamWaitForChange}. */
  teamWait: boolean
  /** Interrupting a teammate (`interrupt`) — the pre-flight for {@link DshAdapter.teamInterrupt}. */
  teamInterrupt: boolean
  /**
   * The Team enable switch (`isEnabled` AND `setEnabled`) is callable, i.e.
   * {@link DshAdapter.teamEnabled} / {@link DshAdapter.setTeamEnabled} can answer.
   * FALSE on 0.2.2-rc.1 (the switch did not exist there: those two methods answer `undefined`).
   */
  teamEnableSwitch: boolean
  /**
   * `ctx.subagents.sendMessage` — the delivery seam the NATIVE team executor's `send` needs
   * (A1 item 4: it was probed inline with no flag; flag and call path now read one helper).
   */
  subagentsSendMessage: boolean
  /**
   * `ctx.subagents.registerProvider` — the seam
   * {@link DshAdapter.registerSubagentProvider} needs (the existing
   * {@link DshCapabilities.subagentsProvider} flag covers the READ half, `getProvider`
   * + `list`; the two are reported apart because the methods carry different contracts).
   */
  subagentsProviderRegister: boolean
  /**
   * `ctx.get("goals")` answered with the goal service's own `get()` — the DURABLE read
   * {@link DshAdapter.goalState} performs. It is deliberately separate from
   * {@link DshCapabilities.goalTools}: the service is host-plane and always there in a
   * web/base boot, while the tools a WRITE must go through are preset-plane rows a
   * composition can omit, and a caller must be able to tell the two halves apart.
   */
  goals: boolean
  /**
   * The three harness goal tools (`get_goal` / `create_goal` / `update_goal`) all
   * resolve, at the host plane or inside a live agent's own scope — i.e.
   * {@link DshAdapter.goalControl} can actually run. A preset that mounts only
   * `tool-goal` reports true; one whose rows are disabled reports false and the caller
   * degrades to the durable read.
   */
  goalTools: boolean
  /**
   * The harness `userQuestions` service answered at probe time, i.e.
   * {@link DshAdapter.askUserQuestion} finds a service to drive.
   *
   * Presence is the flag's whole subject (the method's own check for a callable `ask` stays
   * authoritative, like every other per-call throw in this file). Deliberately NOT the waterfall
   * flag: `onUserQuestionRequest` rides the event bus ({@link DshCapabilities.events}), so a
   * composition can accept questions without being able to ask one, and a caller must be able to
   * tell the two halves apart.
   */
  askUser: boolean
  /**
   * The DSH Go bridge service `dshGo` is bound, i.e. {@link DshAdapter.dshGoPanel} and
   * {@link DshAdapter.dshGoRefresh} reach a live native-panel bridge.
   *
   * A composition without the bridge is the NORMAL case for a non-DSH-Go host, so this probe is
   * read per call rather than cached: a bridge that binds after the row applies is still seen.
   */
  dshGo: boolean
}

/**
 * A live session's Agent, as much of it as this bundle depends on.
 *
 * Measured by the compact-hinge experiment (t45, evidence/omo-align/compact-hinge):
 * `ctx.agents.list()` returns live Agents, `id` is the shared session/agent id, and a
 * member's own compaction engine is reachable ONLY as `agent.ctx.get("compaction")` —
 * the host-plane instance is a DIFFERENT object serving a different realm.
 */
export interface DshLiveAgent {
  /** The shared session/agent id, which is how the registry keys a live Agent. */
  id: string
  /** The host's own status string, uninterpreted by this adapter. */
  status?: string
  /** The session this Agent serves, opaque here. */
  session?: unknown
  /** The Agent's OWN scoped context; the only route to its per-agent services. */
  ctx?: unknown
  /** The host's maintenance hook, when this build exposes one. */
  runMaintenance?: unknown
}

/**
 * How one context-pressure read was sourced, or why it carries no ratio.
 *
 * `observed` — the token meter holds the session's projection AND the window the model reported;
 * `no-window` — the projection exists but no model has reported a window yet;
 * `unavailable` — no projection registry, no session, or no materialized state.
 */
export type DshContextPressureProvenance = "observed" | "no-window" | "unavailable"

/**
 * The OCCUPIED context of ONE live session, read from the harness token meter
 * (`sessionProjections` unit `contextPressure`).
 *
 * The window is READ from what the model reported at runtime and is never defaulted: `null` means
 * "not observed", so a caller that needs a budget must treat it as unmeasurable rather than
 * substitute a constant. The same rule governs {@link DshContextPressure.ratio}, which exists only
 * when both sides are positive numbers.
 */
export interface DshContextPressure {
  /** Tokens the next request would carry (`projectedTokens ?? pressureTokens`); null when unreported. */
  usedTokens: number | null
  /** The context window the model reported at runtime; null when the meter recorded none. */
  windowTokens: number | null
  /** `usedTokens / windowTokens`, only when both are numbers greater than 0; null otherwise. */
  ratio: number | null
  /** Machine-readable provenance for the two numbers above. */
  provenance: DshContextPressureProvenance
}

/**
 * One persisted session goal, projected for a plugin caller.
 *
 * The durable half mirrors the harness `goalValue` shape (`id`, `revision`,
 * `objective`, `phase`, `roundsStarted`, `maxGoalRounds`, optional `blockedReason`);
 * `activation` is PROCESS-LOCAL and present only when the read came through the
 * harness tool set, which is the only surface that observes it.
 */
export interface DshGoalSnapshot {
  /** Stable goal identity — the compare-and-set id a mutation has to name. */
  id: string
  /** Positive revision; every durable mutation increments it. */
  revision: number
  /** The human-requested completion objective. */
  objective: string
  /** Durable lifecycle phase. */
  phase: "active" | "paused" | "blocked" | "complete"
  /** Highest admitted goal round; absent when the read could not see the counter. */
  roundsStarted?: number
  /** Total admitted automatic-continuation round cap. */
  maxGoalRounds: number
  /** Present exactly while `phase` is `blocked`. */
  blockedReason?: { code: string; message: string }
  /** Whether THIS process may auto-continue the goal; `undefined` when unobserved. */
  activation?: "armed" | "disarmed"
}

/** One goal operation {@link DshAdapter.goalControl} can drive for one agent. */
export interface DshGoalControlInput {
  /**
   * The live calling agent. `get_goal`/`create_goal`/`update_goal` authenticate it as
   * the registry's exact instance inside an active driver, so a hand-built Agent-like
   * object is refused by the harness — same rule as
   * {@link DshAdapter.executeTool}'s `agent`.
   */
  agent?: unknown
  /** The operation; `read` is `get_goal` and every other action mutates through the tools. */
  action: "read" | "create" | "edit" | "pause" | "resume" | "complete" | "blocked"
  /** Completion objective: required by `create`, optional replacement for `edit`. */
  objective?: string
  /** Round cap for `create` / replacement cap for `edit`; the service default applies when omitted. */
  maxGoalRounds?: number
  /** Exact goal id from a prior read; read on demand when a ref-taking action omits it. */
  goalId?: string
  /** Exact revision from a prior read; read on demand when a ref-taking action omits it. */
  revision?: number
  /** Required by `blocked`: the concrete condition that persisted across goal rounds. */
  blockedReason?: string
  /** Traceability id for the underlying tool call; one is minted when omitted. */
  callId?: string
  /** Cancellation forwarded to the tool call. */
  signal?: AbortSignal
  /** Per-call timeout in milliseconds; the adapter's configured default applies when omitted. */
  timeoutMs?: number
}

/** What one {@link DshAdapter.goalControl} call produced. */
export interface DshGoalControlResult {
  /** Whether the operation was admitted; a POLICY refusal is `ok:false`, never a throw. */
  ok: boolean
  /** Whether the harness marked the underlying tool result an error. */
  isError: boolean
  /** The goal after the operation; `null` when the session has none. */
  goal?: DshGoalSnapshot | null
  /** The activation the tool observed after the call, when it reported one. */
  activation?: "armed" | "disarmed"
  /** The harness's own refusal/failure text when the call did not succeed. */
  error?: unknown
  /** Which registry answered: the agent's own scope, the host plane, or the service. */
  via?: "agent-scope" | "host-plane" | "service"
  /** The harness's raw tool result, forwarded for diagnostics. */
  raw?: unknown
}

/**
 * One selectable reasoning effort of one model (see {@link DshLlmCatalog}).
 */
export interface DshLlmCatalogEffort {
  /** Opaque value accepted as `reasoningEffort` (host `LlmReasoningEffortInfo.id`). */
  id: string
  /** Human-readable effort name for selectors. */
  name: string
  /** Human-readable effort description for selectors, when the host declares one. */
  description?: string
}

/** One model of one provider, with its reasoning metadata FLATTENED onto it. */
export interface DshLlmCatalogModel {
  /** Opaque model id the host routes on. */
  id: string
  /** Model name shown in pickers; falls back to the id. */
  name: string
  /** Model description shown in pickers, when the host declares one. */
  description?: string
  /** Always an array: `[]` when the model declares no reasoning block. */
  efforts: DshLlmCatalogEffort[]
  /** The adapter-configured default effort, absent when the host declares none. */
  defaultEffort?: string
  /**
   * The context window the HARNESS resolved for this exact route
   * (`resolveModelInfo().context.contextWindow`), or null when the host resolved none.
   *
   * OPTIONAL ON THE TYPE, ALWAYS PRESENT ON THE PROJECTION: `undefined` means "a producer did not
   * report this field" (a hand-built catalog double), while an adapter-produced catalog always
   * carries it as `number | null`. Never a guessed constant.
   */
  contextWindow?: number | null
  /**
   * The route's maximum output tokens as the host exposes them
   * (`resolveModelInfo().defaultMaxTokens`), or null when the host exposes none. Same presence rule
   * as {@link DshLlmCatalogModel.contextWindow}.
   */
  maxOutputTokens?: number | null
}

/** One provider route and every model it currently advertises. */
export interface DshLlmCatalogProvider {
  /** Provider id, the route's first key. */
  id: string
  /** Provider name shown in pickers; falls back to the id. */
  name: string
  /** Every model this provider currently advertises. */
  models: DshLlmCatalogModel[]
}

/**
 * The host's live model catalog, projected for a SERVER-side picker (see
 * {@link DshAdapter.llmCatalog}).
 *
 * The host builds its own browser catalog in
 * `@deepseek-ai/dsh-api-session-controller` (`buildModelCatalog(ctx)`); this seam is that
 * same read performed HERE, so a plugin never touches `ctx.llm` (AGENTS.md §6).
 * Two shape differences are deliberate:
 *   1. the host nests `reasoning: {efforts, defaultEffort}`; this projection FLATTENS it
 *      onto the model (`efforts`/`defaultEffort`), because a settings knob addresses the
 *      effort as one leaf of the model;
 *   2. `efforts` is ALWAYS present (`[]` for a model with no reasoning block) so a
 *      consumer can iterate without a guard.
 * Absent providers/models are simply not listed; `degraded` says whether anything was
 * dropped or unreadable.
 */
export interface DshLlmCatalog {
  /** The providers readable at call time; empty when the seam is unusable. */
  providers: DshLlmCatalogProvider[]
  /** True when any part of the catalog could not be read (missing seam, rejecting provider/model). */
  degraded: boolean
}

/**
 * The route fields one child run is described by, as an effort-carrying caller states them.
 *
 * This is the shape `mpd-roles-plugin` resolves a roster agent's `agentRoutes` entry into and the
 * shape `mpd-roster-provider-plugin` resolves from a teammate's descriptor label; both hand it to
 * {@link withSupportedEffort} before the provider ever sees it.
 */
export interface DshEffortRoute {
  /** Provider id the child run will use; one half of the catalog key. */
  provider: string
  /** Model id the child run will use; the other half of the catalog key. */
  model: string
  /** The effort the caller WANTS sent; dropped when the catalog says the model declares none. */
  reasoningEffort?: string
}

/**
 * Whether the host catalog lists this provider/model with NO reasoning efforts at all.
 *
 * The distinction this module rests on: `true` means the host itself listed the model and its effort
 * array is EMPTY — the model is known and declares no reasoning support, so ANY effort keyword handed
 * to it is a value the provider cannot accept and the call fails. `false` is ALSO the honest "no
 * knowledge" answer (the provider or model is not listed at all, or the read was degraded): an
 * incapability nobody measured is never inferred.
 *
 * @param catalog - the catalog `DshAdapter.llmCatalog()` projected.
 * @param provider - provider id the run will use.
 * @param model - model id the run will use.
 * @returns true only when both the provider AND the model are listed with an empty `efforts` array.
 */
export function modelDeclaresNoEffort(catalog: DshLlmCatalog, provider: string, model: string): boolean {
  /** The catalog's own entry for this model, or undefined when the read did not list it. */
  const entry = catalog.providers.find((p) => p.id === provider)?.models.find((m) => m.id === model)
  return entry !== undefined && Array.isArray(entry.efforts) && entry.efforts.length === 0
}

/**
 * The route to actually SEND: the caller's own, or a copy with `reasoningEffort` removed when the
 * catalog says the model declares no reasoning efforts at all.
 *
 * WHY THIS EXISTS. A configured route may carry an effort keyword the model it names does not
 * support — a hand-written `agentRoutes.<Agent>.reasoningEffort`, or a route migrated from the
 * retired `teamModels` defaults (`max`/`high`). Handing that keyword to a model the host lists with
 * an EMPTY effort array fails the whole call — a defect first measured on `mpd_role_spawn`,
 * `mpd_workmate_spawn` and a routed `spawn_teammate` alike. Both settings front doors already DERIVE
 * the effort list from the selected model's own `efforts`; this is the runtime half of the same
 * adaptation.
 *
 * The rule is deliberately narrow, and it is NOT clamping:
 *   * a model listed with NO efforts loses the keyword — the run proceeds on the model's own default
 *     reasoning behaviour, and the drop is logged so an adapted call is never silent;
 *   * a model that DOES declare efforts keeps the caller's keyword UNCHANGED, supported or not: an
 *     unsupported keyword there is a configuration error that must stay visible, never be swapped for
 *     another value;
 *   * an unknown model, a composition without the catalog seam and a rejected catalog read keep the
 *     keyword too, because "not listed" is not "declares none".
 *
 * NEVER throws: the catalog read is contained, so a degraded host cannot fail a spawn here.
 *
 * @param dsh - the adapter (or a double) carrying the catalog read; a missing seam adapts nothing.
 * @param route - the caller's route, or `undefined` when the caller routes nothing.
 * @returns the SAME route object when nothing is adapted, and a NEW copy without `reasoningEffort`
 *   when the model declares none — object identity tells the two apart.
 */
export async function withSupportedEffort(
  dsh: { llmCatalog?: (() => Promise<DshLlmCatalog>) | undefined } | undefined,
  route: DshEffortRoute | undefined,
): Promise<DshEffortRoute | undefined> {
  if (route === undefined) return route
  /** The requested keyword; an absent or empty one is nothing to adapt. */
  const effort = typeof route.reasoningEffort === "string" ? route.reasoningEffort : ""
  if (effort === "") return route
  if (typeof dsh?.llmCatalog !== "function") return route
  /** The catalog as the host projects it; a rejecting read is contained and adapts nothing. */
  let catalog: DshLlmCatalog
  try {
    catalog = await dsh.llmCatalog()
  } catch {
    return route
  }
  // ONE implementation of the adaptation rule: the helper below is what `resolveRunRoute` reuses
  // against a catalog it already read, so the two entry points can never drift.
  return adaptEffortWithCatalog(catalog, route)
}

/**
 * The route a run ACTUALLY takes after its agent route's fallback chain is consumed (contract §8).
 *
 * The chain is consumed ONCE, before the spawn: the first candidate the catalog POSITIVELY lists
 * (provider listed AND model present) wins, and the winner is then adapted by the SAME
 * effort rule {@link withSupportedEffort} applies. "Not listed" is NOT "unavailable" — when no
 * candidate is positively listed the PRIMARY still stands, so a catalog that cannot see a route
 * never silently moves a run.
 */
export interface DshRunRoute {
  /** The route to send, after the model-capability effort adaptation. */
  readonly route: DshEffortRoute
  /** Which candidate won: `0` the primary, `1..n` the fallback's 1-based position in the chain. */
  readonly index: number
  /** True when a fallback won, so the caller logs the switch exactly once. */
  readonly fallback: boolean
  /** How many malformed fallback entries were ignored (never fatal). */
  readonly dropped: number
}

/**
 * Whether the catalog POSITIVELY lists this route: the provider AND the model both appear.
 *
 * This is the only check the fallback consumption may act on: a route nobody listed is NOT thereby
 * unavailable (it may simply be configured outside the catalog), so it can never REASON a switch
 * away from a primary that is listed — it only fails to WIN a fallback.
 * @param catalog - the catalog the adapter projected.
 * @param provider - the candidate's provider id.
 * @param model - the candidate's model id.
 * @returns true when the provider and the model are both listed.
 */
export function routePositivelyListed(catalog: DshLlmCatalog, provider: string, model: string): boolean {
  return catalog.providers.some((p) => p.id === provider && p.models.some((m) => m.id === model))
}

/**
 * The effort adaptation against an ALREADY-READ catalog: the one rule {@link withSupportedEffort}
 * applies, kept here so a consumer that already paid for a catalog read does not pay twice.
 * @param catalog - the catalog the adapter projected.
 * @param route - the caller's route.
 * @returns the SAME route when nothing is adapted, a copy without `reasoningEffort` otherwise.
 */
function adaptEffortWithCatalog(catalog: DshLlmCatalog, route: DshEffortRoute): DshEffortRoute {
  /** The requested keyword; an absent or empty one is nothing to adapt. */
  const effort = typeof route.reasoningEffort === "string" ? route.reasoningEffort : ""
  if (effort === "") return route
  if (!modelDeclaresNoEffort(catalog, route.provider, route.model)) return route
  /** The route with the unusable keyword removed; every other field survives untouched. */
  const adapted: DshEffortRoute = { ...route }
  delete adapted.reasoningEffort
  rowLogLine("mpd-dsh-adapter", `mpd-dsh-adapter: ${route.provider}/${route.model} declares no reasoning efforts — the "${effort}" effort is omitted (a keyword this model cannot take fails the call)`)
  return adapted
}

/**
 * Consume ONE route's fallback chain and adapt the winner's effort — the single entry point every
 * spawn applier calls before a child is started (contract §8).
 *
 * Rules, in order:
 *   1. a malformed fallback entry is DROPPED, counted and reported in ONE log line, never fatal;
 *   2. the catalog is read ONCE (a rejecting or missing seam adapts nothing and keeps the primary);
 *   3. the first candidate the catalog positively lists wins — the primary included, so a listed
 *      primary is never displaced;
 *   4. the winner passes the effort adaptation; ONE log line reports a fallback win.
 * Never throws: a degraded host cannot fail a spawn here.
 *
 * @param dsh - the adapter (or a double) carrying the catalog read.
 * @param primary - the configured route the caller resolved (a roster agent's surviving primary).
 * @param fallbacks - that route's own fallback chain, in the user's order (unknown shapes are dropped).
 * @returns the route to send plus which candidate won and how many entries were dropped.
 */
export async function resolveRunRoute(
  dsh: { llmCatalog?: (() => Promise<DshLlmCatalog>) | undefined } | undefined,
  primary: DshEffortRoute,
  fallbacks: readonly unknown[] = [],
): Promise<DshRunRoute> {
  /** The well-formed fallback candidates, in the user's order. */
  const wellFormed: DshEffortRoute[] = []
  /** How many declared entries were dropped as malformed. */
  let dropped = 0
  for (const entry of Array.isArray(fallbacks) ? fallbacks : []) {
    if (entry === null || typeof entry !== "object") { dropped += 1; continue }
    /** The candidate read as the route shape it must be. */
    const candidate = entry as { provider?: unknown; model?: unknown; reasoningEffort?: unknown }
    if (typeof candidate.provider !== "string" || candidate.provider.trim() === ""
      || typeof candidate.model !== "string" || candidate.model.trim() === ""
      || (candidate.reasoningEffort !== undefined && candidate.reasoningEffort !== null && typeof candidate.reasoningEffort !== "string")) {
      dropped += 1
      continue
    }
    /** The candidate's optional effort keyword, trimmed; a blank one states none. */
    const effort = typeof candidate.reasoningEffort === "string" ? candidate.reasoningEffort.trim() : ""
    wellFormed.push({ provider: candidate.provider.trim(), model: candidate.model.trim(), ...(effort === "" ? {} : { reasoningEffort: effort }) })
  }
  /** The catalog as the host projects it, or undefined when the read is unavailable. */
  let catalog: DshLlmCatalog | undefined
  if (typeof dsh?.llmCatalog === "function") {
    try {
      catalog = await dsh.llmCatalog()
    } catch {
      catalog = undefined
    }
  }
  /** The winning candidate's position: 0 is the primary, 1..n the fallback's 1-based index. */
  let index = 0
  // The primary wins whenever it is listed — or whenever nothing at all is positively listed, which
  // is the "not listed is not unavailable" half of the rule.
  if (catalog !== undefined && !routePositivelyListed(catalog, primary.provider, primary.model)) {
    /** The first fallback the catalog positively lists, if any. */
    const found = wellFormed.findIndex((candidate) => routePositivelyListed(catalog as DshLlmCatalog, candidate.provider, candidate.model))
    if (found >= 0) index = found + 1
  }
  /** The winning candidate, before the effort adaptation. */
  const winner = index === 0 ? primary : wellFormed[index - 1]
  if (index > 0) {
    rowLogLine("mpd-dsh-adapter", `mpd-dsh-adapter: ${primary.provider}/${primary.model} is not listed by the model catalog — agent-route fallback #${index} (${winner.provider}/${winner.model}) wins for this run`)
  }
  if (dropped > 0) {
    rowLogLine("mpd-dsh-adapter", `mpd-dsh-adapter: ${dropped} malformed fallback entr${dropped === 1 ? "y was" : "ies were"} dropped from the agent route's chain (never fatal — the run proceeds)`)
  }
  /** The route after the effort adaptation: the same catalog read, never a second one. */
  const route = catalog === undefined ? winner : adaptEffortWithCatalog(catalog, winner)
  return { route, index, fallback: index > 0, dropped }
}

// ── THE NATIVE TEAM MEMBER'S ROUTE ──────────────────────────────────────────
//
// WHY THIS EXISTS. `nativeTeamExecutor().spawn` used to build the durable-child spec from the
// caller's request and consult no route source, so in a default (native) composition EVERY team
// member inherited the STAGING session's model route and the configured per-agent routes applied to
// no teammate. The route decision now lives here, in ONE pure function, and the spawn turns its
// answer into the child's `agentOptions`.
//
// IDENTITY is the hard half. The native path knows a member's role, its description and its name,
// but none of them is guaranteed to BE a roster member: a caller may raise a custom helper whose
// description is ordinary prose. The precedence below is therefore a walk (role, then the
// description's head, then the whole name) that stops at the FIRST channel the config service
// recognizes, and the service itself is the membership oracle — this module deliberately imports
// no roster list, so a role added by an extension can never drift from the routing table.

/** The identity a native team member presents when its model route is resolved. */
export interface DshTeamMemberIdentity {
  /** The member's role label, when its creator knows one; the FIRST identity channel. */
  role?: string
  /** The member's one-line description; its HEAD is the second identity channel. */
  description: string
  /** The member's display name; the last identity channel, before the identity is unmatched. */
  name: string
}

/**
 * The code every refused spawn carries, MIRRORED from `AGENT_UNCONFIGURED_CODE` in
 * `packages/mpd-config-plugin/src/index.ts` (contract §3).
 */
export const AGENT_UNCONFIGURED_CODE = "AGENT_UNCONFIGURED"

/**
 * The `AGENT_UNCONFIGURED` sentence ONE refused spawn reports — a MIRROR of
 * `agentUnconfiguredMessage` in `packages/mpd-config-plugin/src/index.ts` (contract §3).
 *
 * WHY MIRRORED INSTEAD OF IMPORTED: the spawn appliers reach the config row as a SERVICE, and a
 * cross-package import would be a NEW entry in the frozen coupling inventory
 * (`packages/mpd-dsh-adapter-plugin/test/cross-package-coupling-inventory.test.ts`, which may only
 * shrink). This module is the one surface every applier already imports, so the sentence lives here
 * ONCE and the mirror keeps the facts identical: the agent, the missing or malformed leaf paths, both
 * recovery paths, and that nothing was written and no child was started.
 *
 * @param agent - the canonical roster display name whose route is unusable.
 * @param detail - what is wrong: the missing leaf paths, or the malformed one.
 * @returns the ONE sentence the appliers throw and the executor quotes.
 */
export function agentUnconfiguredMessage(agent: string, detail: string): string {
  return AGENT_UNCONFIGURED_CODE + ": " + agent + " is not usable — " + detail
    + "; nothing was written and no child was started. Configure it with /mpd-model, or set agentRoutes."
    + agent + " in .mpd/mpd.jsonc."
}

/**
 * The ONE structured failure a single-call spawn applier throws (contract §3).
 * @param agent - the canonical roster display name whose route is unusable.
 * @param detail - the missing leaf paths, or the malformed path.
 * @returns the error, carrying {@link AGENT_UNCONFIGURED_CODE} so a caller branches on the code.
 */
export function agentUnconfiguredRefusal(agent: string, detail: string): Error {
  /** The thrown error, carrying the canonical sentence and the branchable code. */
  const error = new Error(agentUnconfiguredMessage(agent, detail))
  ;(error as Error & { code?: string }).code = AGENT_UNCONFIGURED_CODE
  return error
}

/**
 * The subset of the `mpdConfig` service's TOTAL agent-route resolution this module reads.
 *
 * Mirrored STRUCTURALLY on purpose: a cross-package import would be a new entry in the frozen
 * coupling inventory, and a foreign service of any shape may answer — an answer without the union's
 * markers is treated as NO answer, never as a route.
 */
export interface DshTeamAgentRouteAnswer {
  /** The service's usable marker; `true` carries a route, `false` a reason. */
  ok: boolean
  /** The canonical roster display name the answer belongs to, when it names one. */
  agent?: string
  /** Why an unusable answer is unusable; `unrouted` means the name is not a roster member. */
  reason?: "unconfigured" | "invalid" | "unrouted"
  /** The configured route; every leaf is optional because a foreign dist may omit one. */
  route?: { provider?: string; model?: string; reasoningEffort?: string; fallbacks?: readonly unknown[] }
  /** The dotted leaf paths an `unconfigured` answer still needs (`agentRoutes.<Agent>.provider` first). */
  missing?: readonly unknown[]
  /** The offending dotted path an `invalid` answer reports, e.g. `agentRoutes.Architect.model`. */
  problem?: string
}

/**
 * What one member's identity resolved to, as a TOTAL union: the spawn branches on it and never on
 * an exception, because `approve` raises N members in a loop and a throw at member k would leave a
 * half-built team.
 */
export type DshTeamRouteOutcome =
  | {
      /** A roster member was recognized and its own `agentRoutes` entry is usable. */
      status: "routed"
      /** The identity channel that matched, as it was sent to the service. */
      member: string
      /** The configured primary route, before {@link resolveRunRoute} consumes the chain. */
      route: DshEffortRoute
      /** The agent's own fallback chain, in the user's order. */
      fallbacks: readonly unknown[]
    }
  | {
      /** No identity channel named a roster member: inherit the staging session's route. */
      status: "unmatched"
    }
  | {
      /** The matched agent's route cannot be used; the spawn still raises it (inheritance). */
      status: "unusable"
      /** The identity channel that matched, as it was sent to the service. */
      member: string
      /** Which unusable shape the service reported. */
      reason: "unconfigured" | "invalid"
      /** The canonical `AGENT_UNCONFIGURED` sentence, quoted verbatim in the spawn's ONE log line. */
      detail: string
    }
  | {
      /** No `mpdConfig` resolver answered at all: the composition has no config row (or no read). */
      status: "no-config-service"
    }

/**
 * The text before the FIRST identity separator in a label.
 *
 * The separators are `—` (em dash), `–` (en dash), `:`, `|` and a hyphen with whitespace on both
 * sides (` - `). The middle dot `·` (U+00B7) is deliberately NOT a separator: it is the native
 * spec's own `${name} · ${teamId}` spelling, so splitting on it would turn a TEAM ID into a
 * member name. The head keeps its original case; matching is case-insensitive at the caller.
 *
 * @param label - the raw label; a non-string has no head.
 * @returns the trimmed head with its original case, or "" when the label carries none.
 */
export function rosterNameHead(label: unknown): string {
  if (typeof label !== "string") return ""
  return label.split(/[—–:|]|\s-\s/)[0]?.trim() ?? ""
}

/**
 * The identity channels a member presents, in precedence order, deduplicated case-insensitively.
 *
 * WHY THE ORDER: an explicit `role` is the most precise statement a caller can make, the head of a
 * description is the channel the OFFICIAL provider path also reads, and the whole name is the last
 * resort for a caller that only had a name. A duplicate spelling is asked ONCE, so a service that
 * counts its reads cannot observe one identity as two.
 * @param identity - the identity the spawn request carries.
 * @returns the non-empty candidate names, in precedence order.
 */
function memberIdentityCandidates(identity: DshTeamMemberIdentity): string[] {
  /** The candidate names, before deduplication. */
  const candidates: string[] = []
  if (typeof identity?.role === "string" && identity.role.trim() !== "") candidates.push(identity.role.trim())
  /** The description's head, the identity channel a roster-named description carries. */
  const head = rosterNameHead(identity?.description)
  if (head !== "") candidates.push(head)
  if (typeof identity?.name === "string" && identity.name.trim() !== "") candidates.push(identity.name.trim())
  /** The candidates already seen, keyed lower-cased; matching is case-insensitive. */
  const seen = new Set<string>()
  /** The candidates to walk, with duplicates removed but order preserved. */
  const unique: string[] = []
  for (const candidate of candidates) {
    /** The case-insensitive key this candidate is compared under. */
    const key = candidate.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(candidate)
  }
  return unique
}

/**
 * Resolve ONE native team member's route from its OWN `agentRoutes` entry (contract: role ->
 * description head -> whole name -> unmatched).
 *
 * TOTAL by contract: it never throws. A service that refuses the read, an answer that does not
 * carry the union's shape, and a matched agent whose route is unusable are all REPORTED as union
 * states, because the spawn must degrade to today's inheritance instead of leaving a team
 * half-built. An `unrouted` answer is NOT a failure — the name simply is not a roster agent — so the
 * identity walk continues to the next channel.
 *
 * @param identity - the member's identity channels, in the caller's own spelling.
 * @param agentRouteResolutionOf - the live config service's total read, or `undefined` when absent.
 * @returns the routed route (plus its fallback chain), or the exact reason no route applies.
 */
export function resolveTeamMemberRoute(
  identity: DshTeamMemberIdentity,
  agentRouteResolutionOf: ((member: string) => unknown) | undefined,
): DshTeamRouteOutcome {
  if (typeof agentRouteResolutionOf !== "function") return { status: "no-config-service" }
  for (const candidate of memberIdentityCandidates(identity)) {
    /** The service's answer for this candidate, contained: a throwing read is "no answer". */
    let answer: unknown
    try {
      answer = agentRouteResolutionOf(candidate)
    } catch {
      continue
    }
    if (answer === null || typeof answer !== "object") continue
    /** The answer read as the service's documented union. */
    const routeAnswer = answer as DshTeamAgentRouteAnswer
    /** The canonical display name the answer carries, else the caller's own spelling. */
    const agentName = typeof routeAnswer.agent === "string" && routeAnswer.agent !== "" ? routeAnswer.agent : candidate
    if (routeAnswer.ok === true) {
      /** The primary route's provider, trimmed; an absent/blank one makes the answer unusable. */
      const provider = typeof routeAnswer.route?.provider === "string" ? routeAnswer.route.provider.trim() : ""
      /** The primary route's model, trimmed; an absent/blank one makes the answer unusable. */
      const model = typeof routeAnswer.route?.model === "string" ? routeAnswer.route.model.trim() : ""
      if (provider === "" || model === "") {
        // `ok: true` with a route nobody can send is a CONTRADICTION, reported as invalid rather
        // than silently inheriting: the service claimed the agent IS routed.
        return {
          status: "unusable",
          member: candidate,
          reason: "invalid",
          detail: agentUnconfiguredMessage(agentName, "the mpdConfig service reported a usable agent route but returned no provider/model"),
        }
      }
      /** The effort keyword, carried only when the service declared a non-blank one. */
      const effort = typeof routeAnswer.route?.reasoningEffort === "string" ? routeAnswer.route.reasoningEffort.trim() : ""
      return {
        status: "routed",
        member: candidate,
        route: { provider, model, ...(effort === "" ? {} : { reasoningEffort: effort }) },
        // The agent's OWN chain rides on its route (config `AgentRoute.fallbacks`), consumed once by
        // the caller's `resolveRunRoute`.
        fallbacks: Array.isArray(routeAnswer.route?.fallbacks) ? routeAnswer.route.fallbacks : [],
      }
    }
    if (routeAnswer.ok === false) {
      // `unrouted` is NOT a failure: the name simply is not a roster agent, so the walk continues to
      // the next identity channel. Only a real agent with an unusable route stops it.
      if (routeAnswer.reason === "unrouted") continue
      if (routeAnswer.reason === "unconfigured" || routeAnswer.reason === "invalid") {
        /** The detail the canonical `AGENT_UNCONFIGURED` sentence names: leaves, or the bad path. */
        const detail = routeAnswer.reason === "invalid"
          ? String(routeAnswer.problem ?? "agentRoutes." + agentName) + " must be a string"
          : "missing " + (Array.isArray(routeAnswer.missing) && routeAnswer.missing.length > 0
            ? routeAnswer.missing.map(String).join(", ")
            : "agentRoutes." + agentName + ".provider, agentRoutes." + agentName + ".model")
        return {
          status: "unusable",
          member: candidate,
          reason: routeAnswer.reason,
          detail: agentUnconfiguredMessage(agentName, detail),
        }
      }
    }
    // A malformed answer is no answer: the walk continues, and the identity may still match on
    // another channel. It can never become a throw.
  }
  return { status: "unmatched" }
}

/**
 * The harness settings-service subset the mpd settings bridge needs (t34 design
 * §5 invariant 2: no mpd plugin may touch a harness service directly).
 *
 * The NAMESPACE IS REGISTERED BY `mpd-tui-plugin` (captain ruling, 2026-09-15);
 * this seam therefore only READS and SUBSCRIBES — it never registers, so a second
 * registration (which the provider rejects loudly) is impossible by construction.
 */
/** The outcome of {@link DshAdapter.settingsMutate}: never a throw, always a result. */
export type DshSettingsMutateResult = { ok: true } | { ok: false; error: string; conflict?: boolean }

/** One namespace's read surface: the resolved value and its descriptor. */
export interface DshSettingsReader {
  /** Resolved value of the namespace (`undefined` while it is not served). */
  get(): unknown
  /** The namespace descriptor when available: value/revision/user/base/applies. */
  describe(): { value?: unknown; revision?: number; user?: unknown; base?: unknown; applies?: string } | undefined
}

/** The seam surface every mpd plugin consumes instead of the raw cordis ctx. */
export interface DshAdapter {
  /** The machine-readable degradation contract: one boolean per seam. */
  capabilities(): DshCapabilities
  /**
   * Authoritative workspace root for one call. Precedence, highest first:
   *   1. the CALLING SESSION's workspace  (exec.agent.session.header.cwd)
   *   2. `DSH_WORKSPACE_ROOT`             (process override: operator/QA only)
   *   3. `process.cwd()`                  (last resort: boot, unit tests)
   * The session fact outranks the process-wide env because one host serves
   * many sessions with different workspaces.
   */
  workspaceRoot(exec?: DshToolExec): string
  /**
   * Workspace roots of every LIVE session, deduplicated, in registration order.
   * `[]` when the harness exposes no agent registry — callers then fall back to
   * the exec-less `workspaceRoot()`. For agentless surfaces (web routes) only.
   */
  workspaceRootsAll(): string[]
  /**
   * Workspace root of ONE live session, or undefined when no live agent owns that id.
   *
   * WHY THIS EXISTS (measured 2026-10-19, Docker web lane): a browser route request carries no agent
   * exec, so a route that names a session has no exec to hand `workspaceRoot()`. Resolving from the
   * artifacts instead is a guess; the agent registry already knows each live session's
   * `session.header.cwd`, and this method exposes exactly that lookup. Agentless surfaces only.
   *
   * PRESENCE IS PART OF THE ANSWER (CodeRabbit round 4): a session created WITHOUT `meta.cwd` (a fork
   * that preserved the omission) has no `session.header.cwd`. For a session the registry DOES hold, the
   * answer follows the host's own precedence — cwd, then `DSH_WORKSPACE_ROOT`, then `process.cwd()`;
   * an id no live agent holds still answers undefined, so the caller can refuse instead of guessing.
   *
   * @param sessionId the live session id the request names.
   * @returns the absolute workspace root for a matched live session, or undefined for an unknown id.
   */
  workspaceRootForSession(sessionId: string): string | undefined
  /**
   * Append one diagnostic line to a ROW's own log file (`<root>/.mpd/logs/<name>.log`).
   *
   * R5: rows never print. In a TUI session the host's stdout/stderr IS the Ink alternate screen, so a
   * row's boot line, warning or trace goes to a file. Total by contract: an unresolvable or unwritable
   * root drops the line into the sink's bounded ring and NEVER writes to a terminal.
   *
   * @param name the log's base name — the row's own `[mpd-…]` prefix without brackets.
   * @param line the diagnostic text; one newline is appended.
   */
  rowLog(name: string, line: string): void
  /** Every live Agent in this process (`[]` when the registry is absent). */
  liveAgents(): DshLiveAgent[]
  /** Read the committed effective cwd, when the host supports session-scoped working directories. */
  agentWorkingDirectory?(agent: DshLiveAgent): string | undefined
  /** Hold the host's durable write-ownership lease for an existing cold child without appending to it. */
  holdColdTeamSession?(sessionId: string): Promise<(() => Promise<void>) | undefined>
  /** One live Agent by id, or undefined. */
  liveAgent(agentId: string): DshLiveAgent | undefined
  /**
   * One live Agent by id, from the registry's OWN `get` and NOTHING else — no list scan, no fallback.
   *
   * WHY THIS EXISTS BESIDE {@link DshAdapter.liveAgent} (VEdit P0, root cause 2): the subagent host
   * refuses a spawn unless `ctx.get("agents").get(parent.id) === parent` — STRICT identity against its
   * own registry — so a parent resolved through the list scan (`liveAgent`'s fallback) can be an object
   * the host's `get` will never return, and the spawn then throws `UNAUTHORIZED: subagent creation
   * requires the exact live parent agent`. A caller that must forward a parent therefore asks THIS seam:
   * the answer is either the registry's own instance or `undefined`, which is the caller's cue to refuse
   * with its own reason instead of letting the host throw.
   */
  liveAgentExact(agentId: string): DshLiveAgent | undefined
  /**
   * OCCUPIED context of ONE live session, read from the harness `sessionProjections` unit
   * `contextPressure` — the SAME token-meter projection the host's own status display reads.
   *
   * WHY THIS EXISTS (cellwork wave 1): a checkpoint has to fire from the OBSERVED occupancy of the
   * model that is actually running, not from a configured threshold on a guessed window. The window
   * is whatever the harness recorded from the provider's `request/context`; this seam never invents
   * one.
   *
   * NEVER throws: a missing `sessionProjections` service, an unresolvable session, a projection the
   * registry has not materialized and a throwing read all answer `provenance: "unavailable"`.
   *
   * @param target the live Agent, its Session object, or a session id (resolved through `sessions`).
   * @returns the occupancy and its provenance; both numbers are null when nothing was observed.
   */
  contextPressure(target: unknown): DshContextPressure
  /**
   * The compaction engine THAT SERVES ONE AGENT, resolved through the same two doors as
   * {@link DshAdapter.compactionEngineForLiveAgent}: the host's preset roster
   * (`agentPresets.serviceFor(agent, "compaction")`) first, then the agent's own scoped
   * `ctx.get("compaction")`. Both doors are the agent's OWN realm; the host-plane
   * `ctx.get("compaction")` is a different instance covering a different realm (measured
   * `sameObject: false`), so using it would compact the wrong thing. Memoized per live Agent,
   * and dropped when the Agent is gone so a recycled id cannot inherit a stale engine.
   */
  compactionEngineForAgent(agentId: string): unknown
  /**
   * The compaction engine of a LIVE AGENT HANDLE the caller already holds, read from the agent's OWN
   * realm WITHOUT consulting the live-session registry.
   *
   * WHY THIS EXISTS BESIDE {@link DshAdapter.compactionEngineForAgent}: a member at its context checkpoint
   * is frequently already detached from `ctx.agents` by the time `agent/turn-stopping` fires, so the
   * id-keyed seam answers nothing for a handle whose own realm still serves a working engine. The event
   * carries that handle, and this seam resolves it directly, which is what lets a barrier compact IN
   * PLACE instead of fencing a live member (VEdit P0, defect D1).
   *
   * THE ORDER IS THE 0.17.1 FIX (root cause of that release's miss): the host's preset door
   * `agentPresets.serviceFor(agent, "compaction")` first, then `agent.ctx.get("compaction")`. On a
   * composition whose preset realm-isolates compaction (this bundle's `mpd` preset under dsh-tui 0.18.0,
   * which disables the host's root `compaction-basic` row) the agent-scope read answers NOTHING, so a
   * scope-only resolver reported `no-engine` for every member.
   *
   * Same memoization (keyed by the Agent OBJECT) and the same validity checks as the id-keyed seam, so
   * the two can never disagree about which realm owns an engine. Absent handle or absent engine answers
   * `undefined`; never throws, and never fabricates an engine.
   */
  compactionEngineForLiveAgent(agent: unknown): unknown
  /** Subscribe to a harness event; returns a disposer, or undefined when unavailable. */
  onEvent(event: string, handler: (...args: unknown[]) => unknown): (() => void) | undefined
  /**
   * Read ONE agent's current persisted goal through the host-plane goal service.
   *
   * NEVER throws, and the two empty answers mean different things on purpose: `null` is
   * "this session has no current goal", `undefined` is "this composition could not tell"
   * (no `goals` service, or the service refused the agent because it is not the live
   * registry instance). Reported by `capabilities().goals`.
   */
  goalState(agent: unknown): DshGoalSnapshot | null | undefined
  /**
   * Drive ONE goal operation for one agent through the HARNESS GOAL TOOLS.
   *
   * WHY THE TOOLS AND NOT THE SERVICE: the goal domain's authorisation lives in
   * `@deepseek-ai/dsh-tool-goal` — `create`/`edit`/`pause`/`resume` require a direct
   * human turn on a top-level agent, `blocked` requires the configured consecutive-round
   * threshold, and every call requires the exact live calling agent inside its active
   * driver. Writing `ctx.goals` directly would make this bundle a policy-free authority
   * over goal state, so the seam deliberately cannot reach the mutating service methods:
   * it forwards to the tools and hands their refusal back verbatim.
   *
   * NEVER throws and never rejects: a policy refusal is `{ok:false, error}`, and a
   * composition without the tools reports `capabilities().goalTools === false`.
   */
  goalControl(input: DshGoalControlInput): Promise<DshGoalControlResult>
  /**
   * The host's live model catalog, read ONLY through `ctx.llm`
   * (`listProviders` / `listModels` / `resolveModelInfo`) and projected as
   * {@link DshLlmCatalog} for a server-side picker.
   *
   * NEVER throws and never rejects. A missing `llm` service, or one lacking any one
   * of the three methods, resolves to `{ providers: [], degraded: true }` and logs ONE
   * warn-once line naming the missing seam. A provider whose `listModels` rejects, or a
   * model whose `resolveModelInfo` rejects, is SKIPPED — it no longer takes the whole
   * catalog down — and the returned catalog carries `degraded: true`.
   */
  llmCatalog(): Promise<DshLlmCatalog>
  /**
   * List one provider's models through the harness llm service — the read the
   * adopted agent-teams plugin needs when it validates a member's route.
   *
   * A THIN forwarder: `listModels(provider)` on the service, receiver-bound, and the
   * service's own promise handed back untouched (its rejections stay rejections).
   * Degrade: a composition without the service, or without `listModels`, THROWS
   * synchronously — parity with the raw `ctx.llm.listModels(provider)` expression the
   * caller would otherwise run, so a caller's `try/catch` keeps working. Reported by
   * `capabilities().llmListModels`.
   */
  llmListModels(provider: string): Promise<unknown>
  /**
   * Resolve one call's provider/model/effort configuration through the harness llm
   * service (`resolveCallConfig(config, signal?)`), receiver-bound, promise forwarded.
   *
   * Degrade: THROWS synchronously when the service or the method is absent (parity
   * with the raw expression). Reported by `capabilities().llmResolveCallConfig`.
   */
  llmResolveCallConfig(config: unknown, signal?: AbortSignal): Promise<unknown>
  /** Reader for one settings namespace, or undefined when the service is absent. */
  settingsReader(namespace: string): DshSettingsReader | undefined
  /**
   * Subscribe to `settings/document-updated(ns, revision)` — the RAW-section change
   * event (fires even when the resolved value did not change), which is the
   * write-back trigger.
   *
   * `revision` and `source` describe the SAME change. The host emits
   * `bumpRevision` (=> `settings/document-updated`) BEFORE `commit`
   * (=> `settings/updated(ns,next,prev,source)`) inside one synchronous
   * `write()`/`publish()` call — MEASURED in
   * `@deepseek-ai/dsh-settings/lib/index.ts:466-467` and `:497-498` — so the
   * source cannot be read at document-updated time. This seam therefore
   * COALESCES the two events per tick and calls the listener on the next
   * microtask, after both have fired, with the source of the same change.
   *
   * `source === undefined` means the raw section changed while the resolved value
   * did not (`commit` returns early), so no `settings/updated` fired; callers must
   * gate such a change on their own value diff rather than treating it as a
   * front-door edit.
   */
  onSettingsDocumentUpdated(
    namespace: string,
    listener: (revision: number | undefined, source: string | undefined) => void,
  ): () => void
  /**
   * REGISTER a settings namespace and receive its owner scope (design §10.1 places this call in
   * `mpd-config-plugin`, because only it can supply the file-derived `base`). Duplicate
   * registration fails loud on this host (`dsh-settings` `register()` line 283), which is why the
   * TUI package's fallback must probe first.
   *
   * NOTE, MEASURED: the host exposes NO disposal handle for a live registration — `register()`
   * returns only `{get, watch, update, replace}` and removes the namespace from an internal
   * `ctx.effect`. The design's §1.3 fallback therefore governs: the base is fixed for the process
   * lifetime and the resolved value is the authority (the host's own `installSection` does the
   * same, `dsh-settings/lib/index.ts:327-350`).
   */
  settingsRegister(
    namespace: string,
    schema: unknown,
    options?: { base?: unknown; applies?: string },
  ): { ok: true } | { ok: false; error: string }
  /**
   * Run `callback` once the settings provider is MOUNTED. MEASURED: a loader applies rows
   * concurrently, so `service("settings")` can be undefined while a row that mounts before the
   * provider is applying — `mpd-config`'s registration attempt then fails with "settings service is
   * unavailable" and the TUI fallback ends up owning the namespace without a file-derived base.
   * The callback parks on `ctx.inject(["settings"], …)` inside the adapter (invariant 2: the
   * adapter is the only place allowed to reach the harness directly).
   */
  whenSettingsAvailable(callback: () => void): void
  /**
   * Write ops into a namespace this plugin does NOT register
   * (`settings.mutate(ns, ops, expectedRevision)`; the revision fence raises the
   * host's `SettingsConflictError` on a concurrent change). Used by the bridge's
   * §1.2 clearing rule: a fresh FILE edit unsets the overlapping settings override.
   * Returns the mode name on success, or `{ error }` — never throws into an event
   * listener.
   */
  settingsMutate(
    namespace: string,
    ops: readonly { op: "set" | "unset"; path: readonly string[]; value?: unknown }[],
    expectedRevision?: number,
  ): Promise<DshSettingsMutateResult>
  /**
   * Register an ALREADY harness-shaped tool definition, VERBATIM.
   *
   * WHY THIS EXISTS BESIDE {@link DshAdapter.registerTool} (not a duplicate):
   * `registerTool` RECONSTRUCTS what it is given — it injects `parameters` and
   * `output.schema` defaults, supplies a `render` fallback and replaces `execute`
   * with an `(args ?? {}, exec ?? {})` wrapper. A definition that is already
   * harness-shaped (the adopted agent-teams plugin registers `defineTool(...)`
   * output, whose schemas are compiled and whose `execute` validates its own args)
   * loses `finalizeContent`, `presentCall`, `presentResult` and `isConcurrencySafe`
   * through that rebuild, and its `execute` identity would change.
   *
   * This method therefore passes the SAME object reference to `tools.register` and
   * applies NO normalization of its own: `Object.is` holds end to end, and the
   * registry's disposer is passed back. A non-callable return (a stub registry) is
   * degraded to a no-op disposer rather than leaked.
   *
   * Degrade: THROWS when the tools service is unavailable — parity with the injected
   * `ctx.tools` a plugin would otherwise reach. Reported by
   * `capabilities().toolsRegisterHost`.
   *
   * @param definition - the harness-shaped definition; forwarded untouched.
   * @returns the registry's effect disposer (a no-op only when it returned none).
   */
  registerHostTool(definition: unknown): () => void
  /** Register one NORMALIZED tool definition; `registerHostTool` is the verbatim sibling. */
  registerTool(definition: DshToolDef): () => void
  /** Register several definitions at once; the returned disposer removes all of them. */
  registerTools(definitions: DshToolDef[]): () => void
  /**
   * Register ONE slash command through the harness command registry — the ONLY
   * sanctioned path (AGENTS.md §6: no plugin touches `ctx.commands` /
   * `ctx.get("commands")` directly).
   *
   * Feature-detected exactly like every other seam: a composition without the
   * `commands` row (or one whose registry exposes no `register()`) returns a
   * NO-OP disposer and NEVER throws, so a plugin's `apply` cannot be taken down
   * while it degrades on `capabilities().commandsRegister`.
   *
   * MEASURED in the installed harness (`dsh-commands/lib/index.ts`): `register()`
   * RETURNS the exact `() => void` effect disposer that unregisters the
   * definition, and that disposer is passed through verbatim when it is a
   * function — a stub registry may return anything (the codegraph test double
   * returns `Array.push`'s number), which must degrade to a no-op rather than
   * leak a non-callable as a "disposer". Host-side validation errors (a
   * duplicate name, a malformed definition) are NOT swallowed: they are real
   * programming errors and stay loud, unlike a missing optional seam.
   *
   * @param definition - `{name, description, input?, handler}`; the name carries
   *   NO leading slash (`/autoproject` registers as `"autoproject"`).
   * @returns the registry's disposer, or a no-op when the seam is absent.
   */
  registerCommand(definition: DshCommandDef): () => void
  /**
   * Contribute ONE section to the host's system prompt
   * (`systemPrompt.section(section)`), the section object forwarded VERBATIM.
   *
   * MEASURED against the installed harness
   * (`dsh-system-prompt/lib/types/index.d.ts` `SystemPrompt.section`) and its runtime
   * (`dsh-agent/lib/index.ts` `assembleContextFor`): the section's `text` provider is
   * re-evaluated at every assembly with `{agent, scope, signal?}`, and `section()`
   * returns the exact cordis effect disposer (a non-callable stub answer degrades to a
   * no-op). A DUPLICATE name throws inside the registry and that error is deliberately
   * NOT swallowed.
   *
   * Degrade: THROWS at the call — the adopted plugin's usage section is mandatory, so a
   * composition without this seam must fail loudly at apply time instead of silently
   * dropping the section. Reported by `capabilities().systemPromptSection`.
   */
  registerPromptSection(section: DshPromptSection): () => void
  /** Register native dynamic request context, or return undefined on a host without this seam. */
  registerPromptContext(context: DshPromptSection): (() => void) | undefined
  /** Install a guard that denies a call by returning a string, or allows it with undefined. */
  guardTool(guard: (exec: DshToolExec) => string | undefined): () => void
  /**
   * Observe a tool call BEFORE dispatch — the `tools/pre-execute` waterfall.
   *
   * **OBSERVE-ONLY, by construction.** The adapter owns `next()` exactly like
   * {@link DshAdapter.onPostToolExecute} does: it awaits the downstream decision, hands it
   * to the listener (whose return value is IGNORED) and returns the downstream
   * decision object itself, so this hook can neither alter nor veto a call. The listener
   * observes a **frozen shallow copy** of the execution — it cannot mutate what will be
   * dispatched — and a listener that throws is contained. A harness build with no event bus
   * makes this a no-op (`() => {}`), never a boot failure; `capabilities().toolsPreExecute`
   * reports it.
   *
   * The listener runs AFTER `next()` resolves but still BEFORE the tool body dispatches
   * (the harness awaits the whole waterfall before it executes, `dsh-tools/lib/index.ts:3116`),
   * so it sees the decision that will actually be used.
   *
   * @param listener - `(exec, decision)`; the decision is the harness's own
   *   `{kind:'allow'|'ask'|'deny'}` gate value (see {@link DshPreDecision}).
   * @returns a disposer (a no-op when the seam does not exist).
   */
  onPreToolExecute(listener: (exec: DshToolExec, decision: DshPreDecision | undefined) => void): () => void
  /** Decide the post-execute waterfall: return a decision to replace the downstream one, undefined to pass it through. */
  onPostToolExecute(
    listener: (exec: DshToolExec, result: DshPostResult, downstream: DshPostDecision) => DshPostDecision | undefined | Promise<DshPostDecision | undefined>,
  ): () => void
  /**
   * Observe and AMEND one agent step BEFORE it runs — the `agent/pre-step` waterfall.
   *
   * The adapter owns `next()` exactly like {@link DshAdapter.onPostToolExecute} does:
   * it awaits the downstream decision, hands the listener `(payload, downstream)` and
   * returns the listener's decision when it returns one, else the downstream decision
   * UNCHANGED. That is what makes an advisory injection possible — a listener replaces
   * `messages` (the harness runs the step with the decision's message list) — while a
   * listener that returns nothing is bit-identical to a composition without this hook.
   *
   * A listener that THROWS is contained: the downstream decision is returned, so a
   * broken observer can never break a step (a missing optional seam must never take a
   * boot down). A harness build with no event bus makes this a no-op (`() => {}`),
   * never a boot failure; `capabilities().agentPreStep` reports it.
   *
   * @param listener - `(payload, decision)`; the payload carries the claimed `messages`,
   *   `turn`, `step` and `signal` (see {@link DshAgentPreStep}). It USUALLY carries `agent`
   *   too (the loop's dispatcher fuses it), but a caller must not depend on that: bind the
   *   agent with {@link DshAdapter.registerAgentPreStep} instead.
   * @returns a disposer (a no-op when the seam does not exist).
   *
   * NOTE: this host-plane registration is NOT guaranteed to be delivered — `agent/pre-step`
   * is dispatched through the agent's SCOPE CARRIER, and a scope-filtered dispatch reaches a
   * listener only when the listener's scope is the dispatch scope or an ancestor of it. Use
   * {@link DshAdapter.registerAgentPreStep} for anything that must actually run.
   */
  onAgentPreStep(
    listener: (payload: DshAgentPreStep, decision: DshPreStepDecision) => DshPreStepDecision | undefined | Promise<DshPreStepDecision | undefined>,
  ): () => void
  /**
   * Register a pre-step listener in ONE agent's OWN scope — the registration site that
   * DELIVERY actually reaches, and the agent-scoped sibling of
   * {@link DshAdapter.onAgentPreStep}.
   *
   * MEASURED WHY THIS EXISTS (2026-09-27): the session-start gate was installed through a
   * row's ctx, printed its install line, and injected NOTHING on six live headless boots —
   * while the SAME row's `agent/created` listener (an unfiltered emit) ran on every one. The
   * harness dispatches `agent/pre-step` through the agent's scope carrier
   * (`dsh-agent` `agentEvents(…).waterfall` -> `ctx.waterfall(carrier, …)`), and `dsh-scope`'s
   * `scopeTarget` filter admits a listener only when its scope IS the dispatch scope or an
   * ancestor of it. Registering on `agent.ctx` makes the listener's scope the agent itself, so
   * the filter admits it by construction — which is exactly how the harness's own pre-step
   * subscribers (`dsh-agent`, `dsh-subagent-in-process-driver`) register.
   *
   * The listener contract is IDENTICAL to {@link DshAdapter.onAgentPreStep} (the adapter owns
   * `next()`, a returned decision replaces the downstream one, `undefined` passes through, a
   * throw is contained); only the registration site differs, and binding the agent at
   * registration also removes any dependence on the payload carrying `agent`.
   *
   * Degrade: THROWS at the call when the agent (or its scoped context) exposes no `on` — a
   * silently unregistered listener is precisely the defect this seam exists to prevent.
   * Reported by `capabilities().agentPreStepScope` (a live-registry probe).
   *
   * @param agent - a live Agent whose `ctx` is the registration scope.
   * @param listener - `(payload, decision)`; the payload may omit `agent` (the bound agent is
   *   the caller identity).
   * @returns the scope's disposer.
   */
  /** The harness web server, probed tolerantly; see the implementation for the two names it tries. */
  webServerOf(): unknown
  /**
   * The HOST'S OWN verdict on one browser request: `403` for an untrusted Host/Origin, `401` when no
   * authenticated live Peer carries the request, `undefined` when it may proceed.
   *
   * The host owns admission via `webserver/authorize` on 0.3.0 and
   * `connection.requestRejection` on preceding releases. The query only selects among
   * sessions the authenticated UI already exposes.
   *
   * @param request - the route's Node request.
   * @returns the HTTP status to answer, or `undefined` when the request is admitted.
   */
  webRequestRejection(request: unknown): 401 | 403 | undefined
  /** Run `callback` when one of `names` binds (or rebinds) as a service; returns a disposer. */
  onServiceBound(names: readonly string[], callback: (name: string) => void): () => void
  /**
   * Ask the human a structured question through the harness `userQuestions` service.
   *
   * The adapter is the ONLY place a harness question shape is read: the caller passes its own
   * {@link DshQuestionItem} list and receives a plain {@link DshQuestionAnswer} array, so no
   * consumer imports a harness type.
   *
   * Degrade: THROWS `ask_user_question failed: no user-questions service` when the service (or its
   * `ask`) is absent — an empty answer would be a wrong turn, not a degraded one — and rethrows a
   * service rejection as `ask_user_question failed: <message>` with the harness `code`
   * (e.g. `NO_PROVIDER`) copied onto the error, so a caller can tell a missing answerer from a
   * malformed call.
   * @param request - the questions plus the caller's cancellation lifetime.
   * @returns one answer entry per answered question, in the harness's own order.
   */
  askUserQuestion(request: DshAskUserQuestionInput): Promise<DshQuestionAnswer[]>
  /**
   * Register a WATERFALL answerer on the harness `user-questions/request` event.
   *
   * The listener receives the narrowed {@link DshUserQuestionRequest} plus a `next` continuation
   * that resolves the DOWNSTREAM answerer's own {@link DshQuestionAnswerEnvelope}. Returning an
   * envelope claims the request; awaiting `next()` delegates to the next answerer.
   *
   * THE ENVELOPE IS THE HARNESS'S, NOT OURS (independent review F1, 2026-11-02): the event's
   * declared reply is the OBJECT `{ answers: [...] }`, and cordis `waterfall()` returns the
   * OUTERMOST listener's value — this row registers at boot, so it IS outer. A listener returning a
   * bare array would therefore REPLACE the harness envelope and `dsh-tool-ask-user` would throw on
   * `result.answers.map`. So `next()` forwards the downstream value UNCHANGED BY IDENTITY (never
   * re-mapped into a fresh object, which is the same class of defect) and `handler`'s own value goes
   * back to cordis unchanged. A downstream value that is not an envelope is forwarded as-is too: the
   * harness owns that error surface, and synthesising a replacement would hide it.
   *
   * A rejection from `handler` is propagated unchanged — the harness must see a broken answerer
   * rather than an invented answer.
   *
   * Degrade: when the harness event bus is unavailable (`ctx.on` missing or throwing) ONE warning
   * line is logged and a no-op disposer returned, so a composition without the waterfall still
   * boots. The listener registration is row-scoped, which is well-defined for this event: every
   * answerer observes the request, and `next()` composes them.
   * @param handler - the answerer; its second argument is the waterfall continuation.
   * @param label - optional caller name used in the degrade warning (the bus takes no label).
   * @returns the registration's disposer (a no-op in the degraded case).
   */
  onUserQuestionRequest(
    handler: (request: DshUserQuestionRequest, next: () => Promise<DshQuestionAnswerEnvelope>) => Promise<DshQuestionAnswerEnvelope>,
    label?: string,
  ): () => void
  /**
   * Whether the DSH Go bridge service `dshGo` is bound; the per-call form of
   * `capabilities().dshGo`, read through the same probe.
   */
  dshGoPresent(): boolean
  /**
   * Publish or replace one DSH Go native panel: `service.panel(id, spec)`.
   *
   * `spec` is forwarded VERBATIM: `view`/`data`/`actions` are the bridge's own contract, and
   * re-shaping them here would pin this adapter to one bridge version.
   *
   * Degrade: `false` — plus ONE warning line — when the bridge is absent or the call throws, so a
   * host without DSH Go renders nothing instead of failing the row that publishes the panel.
   * @param id - the panel id the DSH Go manifest declares.
   * @param spec - the panel's view/data/actions, passed through unchanged.
   * @returns true only when the bridge accepted the call without throwing.
   */
  dshGoPanel(id: string, spec: DshGoPanelSpec): boolean
  /**
   * Ask the DSH Go bridge to re-render one panel because its data changed.
   *
   * Never throws and never logs: this is called from a polling path, so a missing bridge or a
   * failed refresh is a silent no-op by contract rather than a per-tick diagnostic.
   * @param id - the panel id to refresh.
   * @returns nothing; the refresh is best-effort.
   */
  dshGoRefresh(id: string): void
  /**
   * Subscribe to the taps of ONE declared action: `service.on(id, handler)`.
   *
   * `id` is the action id the DSH Go manifest declares, so an unhandled tap is a missing
   * subscription rather than a wrong name. The handler's return value is forwarded to the bridge
   * unchanged: it is the bridge's effects vocabulary, not this adapter's.
   *
   * Degrade: `false` — plus ONE warning line — when the bridge is absent, exposes no `on()`, or the
   * call throws, so a host without DSH Go stays bootable.
   * @param id - the action id from the manifest.
   * @param handler - the tap handler, receiving the invocation scope and event.
   * @returns true only when the bridge accepted the registration without throwing.
   */
  dshGoOn(id: string, handler: DshGoHandler): boolean
  /**
   * Publish the live line of ONE composer strip: `service.strip(id, dataFn)`.
   *
   * The bridge calls `dataFn(scope, emit, caps)` on its own schedule; `emit` carries one line. The
   * returned cancel function is the bridge's to call.
   *
   * Degrade: `false` — plus ONE warning line — when the bridge is absent, exposes no `strip()`, or
   * the call throws.
   * @param id - the strip id from the manifest.
   * @param dataFn - the data function the bridge drives.
   * @returns true only when the bridge accepted the registration without throwing.
   */
  dshGoStrip(id: string, dataFn: DshGoStripData): boolean
  /**
   * Read what the app on the other end can draw.
   *
   * The 1.0.9 bridge hands `caps` to every view/data function as an ARGUMENT and documents no
   * `caps()` member, so this seam feature-detects both spellings: a `caps()` function, or a `caps`
   * / `capabilities` property. It never invents a field the bridge did not send.
   *
   * Degrade: `null` — plus ONE warning line — when the bridge is absent, exposes neither spelling,
   * or the read throws. Callers that already received `caps` as an argument must use THAT object.
   * @returns the narrowed capabilities, or null when the bridge cannot answer.
   */
  dshGoCaps(): DshGoCaps | null
  /** Register the pre-step listener inside ONE agent's own scope — the site delivery reliably reaches. */
  registerAgentPreStep(
    agent: unknown,
    listener: (payload: DshAgentPreStep, decision: DshPreStepDecision) => DshPreStepDecision | undefined | Promise<DshPreStepDecision | undefined>,
  ): () => void
  /**
   * Whether a tool of this name is registered right now.
   *
   * WITH `agent` the answer is that agent's OWN view — the view that would execute the call: it
   * contains the host-plane globals, the preset plane mounted as the agent scope's PARENT, and
   * the agent's own registrations, while a global this scope RESTRICTED away reads as absent.
   * WITHOUT one the read is the host-plane GLOBAL view, and that is deliberate rather than a
   * shortcut: an agentless caller (a TUI panel, a web route, the MCP name-clash check) acts on
   * the host plane, so answering from some other session's scope would promise a call that site
   * cannot make. A caller holding the live object the registry returned should pass it.
   * @param name - the registered tool name to look for.
   * @param agent - the calling agent, when the call site has one.
   */
  hasTool(name: string, agent?: unknown): boolean
  /**
   * Structural view of the tool runtime for internal tool calls.
   *
   * `execute`'s optional `agent` is forwarded verbatim as the harness execution's
   * `exec.agent` (measured contract: `dsh-tools/lib/index.ts:3025-3045` reads
   * `exec.agent` and `:3190-3192` resolves the tool against it). It stays OPTIONAL
   * so every existing caller keeps its exact meaning: absent = no agent (the
   * pre-existing behaviour).
   *
   * `get` takes the same optional `agent` and resolves through the SAME two views `hasTool`
   * documents, so a caller that probed with an agent never fetches a definition from a different
   * plane than the one that answered it.
   */
  toolRuntime(): { get(name: string, agent?: unknown): unknown; execute(input: { name: string; arguments?: unknown; callId?: string; signal?: AbortSignal; agent?: unknown }): Promise<unknown> }
  /**
   * Call one registered tool in-process and normalize the result.
   *
   * The optional `agent` is the ONE way an agentless surface (a TUI scene, a web
   * route) can drive an agent-scoped tool: the adopted agent-teams write tools
   * begin with `requireCaptain(exec)` and throw without it. Pass the object the
   * live registry returned (`liveAgent(id)` / `liveAgents()[0]`) — never a
   * hand-built Agent-like object.
   */
  executeTool(input: { name: string; arguments?: unknown; callId?: string; signal?: AbortSignal; timeoutMs?: number; agent?: unknown }): Promise<DshToolCallResult>
  /**
   * Run one ONE-SHOT single-call consult and normalize its answer onto {@link DshSpawnResult}.
   *
   * The child runs one bounded delegation and reports once; the moment `activation.result` settles,
   * the adapter disposes that exact activation (best-effort, once), so the live child is released
   * instead of accumulated. A failed teardown never changes the report and never throws.
   *
   * The honest bound on harness 0.2.1-rc.2: `dispose()` settles and releases the LIVE activation
   * only, and the child catalog is append-only — the finished child may remain listed `inactive`
   * and is technically cold-resumable. The CONTRACT is nevertheless one-shot: a new question means
   * a NEW consult (or a workmate for durable continuity), never a resume of the finished child.
   * {@link DshAdapter.startContinuableAgent} is the separate durable seam the team path keeps using.
   */
  spawnAgent(spec: DshSpawnSpec): Promise<DshSpawnResult>
  /**
   * Start one ONE-SHOT child and return its handle WITHOUT waiting for the child to finish (§D2).
   *
   * It reuses the SAME activation arm {@link DshAdapter.spawnAgent} has always used
   * (`startActivation`, with the retired `start` generation as the fallback), so team, cellwork and
   * autoproject inherit it without a second spawn path. The activation is disposed when `result`
   * settles — success, failure or interrupt — and `interrupt()` targets THIS child's session id
   * only, never the parent.
   */
  spawnAgentAsync(spec: DshSpawnSpec): Promise<DshAsyncAgent>
  /**
   * The subagent DELIVERY RUNTIME itself (identity-preserving), or `undefined` when
   * the service is absent.
   *
   * This is the object the adopted agent-teams plugin's Harness-generation ladder
   * reads (`prompt` / `followup` / `[HOST_PROMPT_QUEUE]` / `sendMessage` /
   * `registerContinuableSetup`). WHICH object that ladder operates on is the
   * adapter's business (contract D6); the ladder POLICY stays in the plugin, which
   * is why the adapter hands the raw runtime out rather than projecting it.
   * Reported by the existing `capabilities().subagents` flag.
   */
  subagentRuntime(): unknown
  /**
   * Look one subagent provider up by name (`subagents.getProvider(name)`),
   * receiver-bound, the provider handed back untouched.
   *
   * Degrade: `undefined` when the service or the method is absent — the caller's own
   * capability check then throws its own actionable message. Reported by
   * `capabilities().subagentsProvider`.
   */
  subagentProvider(name: string): unknown
  /**
   * The registered provider NAMES in insertion order (`subagents.list()`).
   *
   * Degrade: `[]` when the service or the method is absent, and a non-string entry in
   * a stub answer is dropped rather than leaking a value the frozen `string[]`
   * return type cannot carry. Reported by `capabilities().subagentsProvider`.
   */
  subagentProviders(): string[]
  /**
   * Establish a durable continuable child — `subagents.startActivation(spec)` on harness
   * 0.2.1+, the retired `subagents.startContinuable(spec)` on an older host — receiver-bound,
   * the service's own promise forwarded untouched.
   *
   * Degrade: THROWS synchronously — a member that cannot be spawned must be loud, and
   * a synchronous throw keeps parity with the raw expression a caller would run.
   * Reported by `capabilities().subagentsContinuable`.
   */
  startContinuableAgent(spec: unknown): Promise<unknown>
  /**
   * Interrupt one durable child session (`subagents.interrupt(targetSessionId,
   * authority)`), receiver-bound, arguments forwarded verbatim.
   *
   * Degrade: THROWS synchronously when the service or the method is absent. Reported
   * by `capabilities().subagentsInterrupt`.
   */
  interruptAgent(targetSessionId: string, authority: unknown): void
  /**
   * The mounted Agent Teams service itself (`ctx.get("agentTeams")`), or `undefined`
   * when this composition has no team row.
   *
   * The RAW service is handed out deliberately for the same reason
   * {@link DshAdapter.subagentRuntime} is: a consumer may need a surface this adapter
   * does not model yet, and re-declaring it here would be a second seam to keep in
   * sync. Every mpd consumer is expected to prefer the typed methods below and to read
   * this one only as an escape hatch (it is also what the team plane's own probes use).
   * It is contained: a `ctx` that cannot answer is `undefined`, never a throw.
   */
  /**
   * The ACTIVE team executor — the seam mpd's own team system raises members through.
   *
   * NEVER throws and never returns undefined: a composition always gets a backend, and when
   * neither can serve, the answer is an executor whose every call REFUSES with the reason.
   * The choice is made from `capabilities()` once per call (cheap, and it keeps a late-ACTIVE
   * service from being frozen out) and the `reason` says which way it went:
   *
   *   `native`   when `subagentsContinuable` is true — the default, and the one that needs
   *              nothing from the official plugin;
   *   `official` when the native seams are absent but `ctx.agentTeams` is mounted;
   *   a REFUSING `native` executor when neither is available, naming both misses, so a
   *              caller gets a sentence rather than a TypeError.
   *
   * `MPD_DSH_TEAM_EXECUTOR=native|official` overrides the choice. It exists for a
   * DIAGNOSIS — "is this defect in the executor or in the record?" — and never for normal
   * operation: the whole point of the split is that mpd owns the team, and an override that
   * quietly handed execution back would hide exactly the regression this seam prevents.
   */
  teamExecutor(): DshTeamExecutor
  /**
   * The mounted Agent Teams service itself (`ctx.get("agentTeams")`), or `undefined` when this
   * composition has no team row.
   *
   * The RAW service is handed out deliberately for the same reason
   * {@link DshAdapter.subagentRuntime} is: a consumer may need a surface this adapter does not
   * model yet, and re-declaring it here would be a second seam to keep in sync. Every mpd consumer
   * is expected to prefer the typed methods — and, for a TEAM, `teamExecutor()` — and to read this
   * one only as an escape hatch. It is contained: a `ctx` that cannot answer is `undefined`, never
   * a throw.
   *
   * PRE-FLIGHT (A1 item 3): `capabilities().teamServiceMounted` names PRESENCE; `capabilities()
   * .teamTasks` is the pre-flight for BOARD work. `capabilities().team` is NOT — it is false on
   * 0.2.2-rc.2 (roster removed) while this service and its board are perfectly usable.
   */
  teamService(): unknown | undefined
  /**
   * One Agent's Team identity (`agentTeams.tryMembership(agent)`), projected onto
   * {@link DshTeamMembership}.
   *
   * **NEVER throws**: a missing service, a service lacking `tryMembership`, a non-Team
   * subagent, a stale identity, a host rejection or a membership whose `role` is not one
   * of the two declared values all answer `undefined`. This is the FILTER method — a
   * caller decides "is this agent on a team?" with it, so an exception would turn a
   * normal negative answer into a failure.
   *
   * IDENTITY LADDER (A2): the host roster answers first. On a task-board-only host (0.2.2-rc.2)
   * the ACTIVE team executor's own handle map supplies the identity the host removed, so a member
   * THIS bundle raised keeps its name and role. Both silent => `undefined`, and the roster
   * read-only guard DEFAULTS TO DENY rather than silently widening a read-only member's tools.
   */
  teamMembership(agent: unknown): DshTeamMembership | undefined
  /**
   * The runtime-enriched roster visible to one Team member
   * (`agentTeams.listMembers(agent)`), each row projected onto {@link DshTeamMemberView}.
   *
   * Degrade (D6b): an ABSENT service THROWS — `[]` would conflate "this team has no members"
   * with "no team service is mounted". A MOUNTED service WITHOUT `listMembers` (0.2.2-rc.2's
   * task-board-only shape) answers `[]` carrying an `unsupported` marker instead of a raw throw.
   * A caller gates on `capabilities().teamRoster`. A non-array host answer is `[]`.
   */
  teamListMembers(agent: unknown): DshTeamMarkedArray<DshTeamMemberView>
  /**
   * The current non-deleted board visible to one Team member
   * (`agentTeams.listTasks(agent)`), each row projected onto {@link DshTeamTaskView}.
   *
   * A1 item 5 (the BOARD half is NOT degraded): THROWS when the service or `listTasks` is absent,
   * exactly as before — `[]` would conflate "no tasks" with "no board". The board works on BOTH
   * generations. Gate on `capabilities().teamTasks`.
   */
  teamListTasks(agent: unknown): DshTeamTaskView[]
  /**
   * Create one unowned pending task on the caller's board
   * (`agentTeams.createTask(caller, request, signal?)`).
   *
   * `caller` is the exact live Agent used as the authority credential and `request` is
   * forwarded **by identity** (no copy, no key rewrite), so a host field this adapter
   * does not model still reaches the service. The promise is forwarded untouched —
   * the host's own rejections stay rejections — and only a FULFILLED answer is
   * projected onto {@link DshTeamTaskView}. The optional `signal` is the 0.2.2-rc.2 addition
   * (D6b): forwarded only when supplied, so an rc.1 host receives the exact call it always did.
   *
   * Degrade: THROWS when the service or `createTask` is absent (the board half is untouched).
   */
  teamCreateTask(caller: unknown, request: DshTeamCreateTaskRequest, signal?: AbortSignal): Promise<DshTeamTaskView>
  /**
   * One task by id, including a deleted tombstone (`agentTeams.getTask(caller, id)`).
   *
   * Degrade: an ABSENT service THROWS and the host's OWN throw for an unknown id propagates
   * verbatim (this adapter never invents a task view); a mounted service without the board
   * throws when `getTask` is absent. Gate on `capabilities().teamTasks`.
   */
  teamGetTask(caller: unknown, id: string): DshTeamTaskView
  /**
   * One compare-and-set task transition (`agentTeams.updateTask(caller, request, signal?)`);
   * `caller` and `request` are forwarded by identity and the promise untouched, exactly
   * like {@link DshAdapter.teamCreateTask} — including the optional rc.2 `signal`.
   *
   * Degrade: THROWS when the service or `updateTask` is absent (the board half is untouched).
   */
  teamUpdateTask(caller: unknown, request: DshTeamUpdateTaskRequest, signal?: AbortSignal): Promise<DshTeamTaskView>
  /**
   * Queue one durable peer message (`agentTeams.sendMessage(caller, request)`), the
   * request forwarded by identity and the promise untouched.
   *
   * Degrade (D6b): an ABSENT service THROWS; a mounted service WITHOUT the mailbox (0.2.2-rc.2)
   * answers `{ messageId: "", status: "unsupported" }` plus the marker — NOTHING was queued, and
   * the answer says so. Gate on `capabilities().teamMessaging`.
   */
  teamSendMessage(caller: unknown, request: DshTeamSendMessageRequest): Promise<DshTeamSendMessageResult>
  /**
   * Create one named continuable teammate (`agentTeams.spawnTeammate(caller, request)`),
   * the request forwarded by identity and the promise untouched.
   *
   * NOTE (AGENTS.md §3 of the adaptation plan): this is the path on which per-member
   * model routing CANNOT be applied mechanically — the official
   * `SubagentStartRequest` carries no `agentOptions`/`persona`/`toolFilter`, so the
   * teammate runs on the route of the session that stages it: the captain's in a
   * top-level spawn, the Lead's in a team-lead spawn. `mpd-roster-provider-plugin` applies
   * a roster agent's own `agentRoutes` entry only when the teammate DESCRIPTION names that
   * member; prompt text cannot change a route.
   *
   * Degrade (D6b): an ABSENT service THROWS; a mounted service WITHOUT the spawn API answers an
   * empty member row plus the marker. Gate on `capabilities().teamSpawn` or use `teamExecutor()`.
   */
  teamSpawnTeammate(caller: unknown, request: DshTeamSpawnTeammateRequest): Promise<DshTeamSpawnTeammateResult>
  /**
   * Interrupt one live teammate turn without clearing its inbox
   * (`agentTeams.interrupt(caller, targetName)`), answering the status sampled BEFORE
   * cancellation.
   *
   * Degrade (D6b): an ABSENT service THROWS; a mounted service WITHOUT the interrupt seam answers
   * `previousStatus: "inactive"` plus the marker. Gate on `capabilities().teamInterrupt`.
   */
  teamInterrupt(caller: unknown, targetName: string): DshTeamInterruptResult
  /**
   * Wait for the next Team-domain or member-status change
   * (`agentTeams.waitForChange(caller, timeoutMs, signal)`), both arguments forwarded
   * verbatim (`signal` is the caller's cancellation for the WAIT only).
   *
   * Degrade (D6b): an ABSENT service THROWS; a mounted service WITHOUT `waitForChange` answers
   * `timedOut: true` immediately (no change was observed because none could be) plus the marker.
   * Gate on `capabilities().teamWait`.
   */
  teamWaitForChange(caller: unknown, timeoutMs: number, signal?: AbortSignal): Promise<DshTeamWaitResult>
  /**
   * The Team enable switch — ADDED by 0.2.2-rc.2 and exposed through THIS adapter only (A1/D6b).
   *
   * Answers the host's own `isEnabled(agent)`. On 0.2.2-rc.1 the switch does not exist there:
   * `undefined` ("unknown") is returned, with ONE log line, and this NEVER throws for the absence.
   * A host that throws (a stale identity) is a real rejection and propagates. Gate on
   * `capabilities().teamEnableSwitch`.
   */
  teamEnabled(agent: unknown): boolean | undefined
  /**
   * Set one root session's Team selection and read the resulting state back.
   *
   * `undefined` on 0.2.2-rc.1 (no switch there), never a throw for that absence; the 0.2.2-rc.2
   * host's own rejections (`TEAM_LEAD_REQUIRED` for a descendant, a persistence failure)
   * propagate. The optional `signal` is checked by the host BEFORE the change.
   */
  setTeamEnabled(agent: unknown, enabled: boolean, signal?: AbortSignal): Promise<boolean | undefined>
  /**
   * Every LIVE Team in this process, folded over {@link DshAdapter.liveAgents}: for each
   * live Agent whose `tryMembership` answers `role: "lead"`, its roster and board.
   *
   * `[]` when the team service is absent, when the agent registry is absent, when NO live agent
   * is a Lead, AND on a task-board-only host (0.2.2-rc.2 has no roster to fold; the loss is
   * reported ONCE by the roster capability, D6b) — each of those means "there is nothing to
   * report" to a web route or a TUI scene. Per-agent reads are CONTAINED: a call that throws
   * yields `[]` for that entry instead of taking either the fold or the caller down (this is a
   * readout, not a command path). The board half is READ whenever `listTasks` is callable: the
   * gate is the READ method ALONE, so a board that can be listed but not written still yields its
   * tasks; without `listTasks` the entry's tasks are `[]` carrying the `task-board`
   * `unsupported` marker ({@link DshTeamMarkedArray}).
   */
  teamLiveTeams(): DshTeamView[]
  /**
   * Register one subagent provider (`ctx.subagents.registerProvider(provider)`), the
   * provider forwarded VERBATIM and the registry's disposer passed back.
   *
   * Degrade: THROWS when the subagents service (or its `registerProvider`) is absent —
   * parity with {@link DshAdapter.registerSkillProvider}, a registration that silently
   * vanished would leave a caller believing its provider is served. A non-callable
   * registry answer degrades to a no-op disposer rather than leaking. Reported by
   * `capabilities().subagentsProviderRegister`.
   */
  registerSubagentProvider(provider: unknown): () => void
  /** Register one skill provider VERBATIM; THROWS when the skills service is absent. */
  registerSkillProvider(provider: unknown): () => void
  /** List the skills visible from `options.cwd`; THROWS when the registry exposes no list(). */
  listSkills(options?: { cwd?: string }): Promise<DshSkillSummary[]>
  /** Load one skill by name, resolved against `options.cwd` when one is given. */
  loadSkill(skillName: string, options?: { cwd?: string }): Promise<unknown>
  /** Read the session's committed preset selection. Undefined means the host cannot report it. */
  selectedAgentPreset?(agent: unknown): string | null | undefined
  /** Resolve one preset id onto the normalized {@link DshPresetInfo} shape. */
  resolvePreset(presetId: string): Promise<DshPresetInfo>
  /** Wrap any value into the single-text-block content array a harness message takes. */
  text(content: unknown): DshTextBlock[]
  /**
   * Build ONE user-role message for SESSION INJECTION — the value
   * `agent.followup(message)` takes and the value a pre-step
   * `{kind:'enter', messages:[…]}` decision appends (in-tree precedent:
   * `packages/mpd-agent-teams-plugin/lib/command.ts`, the `/agent-teams`
   * handler, which is what makes a command actually RUN its objective instead of
   * only answering).
   *
   * The shape is built LOCALLY to the installed host's contract rather than
   * imported: `@deepseek-ai/dsh-llm` is not resolvable by bare specifier from
   * this repository (MODULE_NOT_FOUND, measured), and no mpd plugin outside the
   * adopted tree runtime-imports a host package. The field set is measured
   * against the installed `dsh-llm/lib/types/message.d.ts`
   * (`Message = {id, role, content, source}`, `MessageId` is a brand-only
   * passthrough) and the vendored reference implementation
   * (`_deps/dsh-llm/lib/index.ts` `createUserMessage`): a fresh `id`, the
   * `user` role, one `{type:'text', text}` block, and the producer tag
   * (`source.kind`). The message is frozen like the host's own constructors
   * freeze theirs.
   */
  userMessage(input: DshUserMessageInput): DshUserMessage
  /**
   * One agent's OWN scope, built from its RAW context, or `undefined` when the context
   * does not expose every member {@link DshAgentScope} promises (the caller then falls
   * back to the raw `agent.ctx` itself).
   *
   * `scope.context` IS `agent.ctx` — identity, never a projection — and `on` / `effect`
   * / `tools.restrict` are thin forwarders bound to that same object, so a member's
   * scoped context keeps working against the harness's own scoped cordis context.
   * The adapter performs NO call during construction: a scope is inert until used.
   *
   * This is the ONE sanctioned spelling of `agent.ctx.<seam>` (contract D5/D8): the
   * Agent's own DATA (`id`/`status`/`session`/`ctx`) stays a direct read on the handle
   * the adapter hands out, while the per-agent SEAMS go through here.
   * Reported by `capabilities().agentScope` (a live-registry probe).
   */
  agentScope(agent: unknown): DshAgentScope | undefined
  /**
   * Contribute ONE section to ONE agent's OWN system prompt
   * (`agent.ctx.systemPrompt.section(section)`), the section forwarded VERBATIM and
   * the registry's disposer passed back.
   *
   * WHY THIS EXISTS BESIDE {@link DshAdapter.registerPromptSection}: the host-plane call
   * adds the section to EVERY session's prompt, which is wrong for a contribution that
   * belongs to one preset's sessions (the roster is advertised to an mpd Lead, not to
   * every session this process serves). The official Agent Teams tool plugin registers
   * its `team:policy` section exactly this way — `const scoped = agent.ctx;
   * scoped.systemPrompt.section({name, order, text})` — which is the measured shape this
   * seam mirrors.
   *
   * Degrade: THROWS at the call when the agent (or its scoped context) exposes no
   * `systemPrompt.section` — a silently dropped section would be a WRONG prompt rather
   * than a missing feature, and the caller reports it as a warning. The host-side name
   * uniqueness rule applies per scope: a duplicate name throws INSIDE the registry and is
   * deliberately NOT swallowed. Reported by `capabilities().agentPromptSection` (a
   * live-registry probe).
   *
   * @param agent - a live Agent whose `ctx` is the target scope.
   * @param section - `{name, order, text}`; forwarded untouched.
   * @returns the registry's effect disposer (a no-op when it returned none).
   */
  agentPromptSection(agent: unknown, section: DshPromptSection): () => void
  /**
   * The durable delegation LABEL of one subagent session, or `undefined` when it carries none.
   *
   * WHY THIS SEAM EXISTS. Harness 0.2.1-rc.2 removed `persona` / `toolFilter` from the subagent
   * start request, so a composition that still wants them must apply them to the CHILD's own
   * scoped context. An `agent/created` listener can only do that if it can tell WHICH child it
   * was handed, and the label the spawn recorded is the identity the child carries itself — a
   * plugin-side map would let two concurrent spawns cross personas.
   *
   * The descriptor is appended by the agent factory's `setup` callback, which the harness AWAITS
   * before publishing the agent, and the projection folds lazily over the in-memory log, so the
   * label is readable at `agent/created` time — the one window a continuable child's first turn
   * needs. The shipped identity is FLAT (`{mode, label?, seq}`), with no wrapper object, and the
   * label is OPTIONAL on the external arm.
   *
   * Degrade: `undefined` — never a throw — because this answers "is this child mine?" inside a
   * listener whose failure would fail the whole spawn.
   */
  subagentLabelOf(agent: unknown): string | undefined
  /**
   * Contribute the DEPLOYMENT PERSONA slot to one agent's own system prompt.
   *
   * This is the slot harness 0.2.0 filled internally from a spawn request's `persona`, and the
   * name is the host's own exported `PERSONA_PREFIX_SECTION` (`"deployment:persona-prefix"`) at
   * `SECTION_ORDERS.DEPLOYMENT_PERSONA_PREFIX` (order 0). Naming the SAME slot is what lets a
   * composition REPLACE the deployment persona rather than duplicate it — a second section under
   * a name of our own would append beside the host's instead.
   *
   * `interpolate: false` is load-bearing, not cosmetic: interpolation defaults ON and an unknown
   * `{{…}}` reference throws on EVERY assembly, which would break the child's very first step
   * because a persona is prose that may legitimately contain braces.
   *
   * Degrade: THROWS when the agent exposes no scoped `systemPrompt.section` (a silently dropped
   * persona is a WRONG prompt rather than a missing feature, and the caller reports it), and the
   * per-scope duplicate-name rule still throws INSIDE the registry.
   * @param agent - the child agent whose own prompt receives the section.
   * @param text - the persona prose, registered literally.
   * @returns the registry's effect disposer (a no-op when it returned none).
   */
  applyPersonaSection(agent: unknown, text: string): () => void
  /**
   * Apply one tool restriction to ONE agent's own scope.
   *
   * This is the narrow seam that mirrors the harness's OWN child-override line — 0.2.1's
   * `applyChildOverrides` runs `childCtx.tools.restrict(composition.toolFilter)` — and it is the
   * one a read-only member's deny must go through. {@link DshAdapter.agentScope} is an
   * all-or-nothing probe (`on`, `effect` AND `tools.restrict` together), so a child whose ctx
   * carries only `tools.restrict` would report NO scope and its write tools would silently
   * survive.
   *
   * Degrade: THROWS when the agent exposes no `tools.restrict` (a silently dropped deny is a
   * read-only member that can write, which is worse than a loud failure the caller reports).
   * @param agent - the agent whose own scope is restricted.
   * @param filter - the harness's own `ToolRestriction` (`allow` and/or `deny`).
   * @returns the restriction's disposer (a no-op when the host returned none).
   */
  restrictAgentTools(agent: unknown, filter: { allow?: readonly string[]; deny?: readonly string[] }): () => void
  /**
   * Apply a read-only deny to ONE agent's own scope and KEEP it, pruning only what the host rejects.
   *
   * The harness validates the WHOLE list, so ONE dead entry invalidates ALL of it: on a profile
   * without `cclsp` the two `mcp__lsp__*` names are unknown, the entire deny is rejected, and the
   * read-only member keeps `write`/`edit`/`bash`. This prunes exactly the names the host names,
   * retries ONCE, and keeps the restriction.
   *
   * NOT {@link restrictToolsTolerant}: that one is a PROBE and releases its own restriction, so
   * using it here would lift the deny in the same tick.
   *
   * Degrade: THROWS for a non-unknown rejection, for a rejected retry, and when pruning would leave
   * nothing to deny — "restricted nothing" is never reported as success.
   * @param agent - the agent whose own scope is restricted.
   * @param names - the canonical deny list; never mutated.
   * @returns the accepted names and the names pruned as unknown.
   */
  restrictAgentToolsRetained(agent: unknown, names: readonly string[]): { applied: string[]; pruned: string[] }
  /**
   * Start an agent's next turn: `agent.followup(message)`, receiver-bound, forwarded
   * THROWING.
   *
   * This is deliberately NOT {@link DshAdapter.submitUserTurn}: the host's `followup`
   * throws for a rejected submission, and the adopted plugin's own call site depends on
   * that throw inside its `try`/`catch` (contract D9). Swallowing it into a boolean here
   * would silently change the plugin's behaviour, so this seam preserves the throw and
   * the ORIGINAL error.
   *
   * Degrade: THROWS when the agent exposes no `followup` (a caller that wants the
   * safe boolean uses `submitUserTurn` instead). Reported by
   * `capabilities().agentTurnStart`.
   */
  startAgentTurn(agent: unknown, message: unknown): void
  /**
   * Cancel an agent's turn/parked work: `agent.cancel(cause, options?)`,
   * receiver-bound, arguments forwarded verbatim, THROWING (errors from the agent are
   * never swallowed).
   *
   * Degrade: THROWS when the agent exposes no `cancel`. Reported by
   * `capabilities().agentTurnCancel`.
   */
  cancelAgentTurn(agent: unknown, cause: unknown, options?: unknown): void
  /**
   * Steer an agent's NEAREST step: `agent.steer(message)`, receiver-bound, forwarded
   * VERBATIM and THROWING — the same D9 discipline as {@link DshAdapter.startAgentTurn}
   * (a rejected steer must stay a throw, never a swallowed boolean).
   *
   * Measured harness shape: `dsh-agent-loop/lib/index.ts` `steer(input)` is
   * `send(input, "next-step", true)` — an idle driver starts a turn, a running driver
   * consumes the item at its next step boundary (distinct from `followup`, which opens
   * its OWN turn). Adopted call sites: the approval notice and the captain-report steer.
   *
   * Degrade: THROWS when the agent exposes no `steer`. Reported by
   * `capabilities().agentTurnSteer`.
   */
  steerAgentTurn(agent: unknown, message: unknown): void
  /**
   * Queue one message into an agent's inbox: `agent.inject(message)`, receiver-bound,
   * forwarded VERBATIM and THROWING (same D9 discipline).
   *
   * The spelling matters: this is the AGENT's `inject(message)`, NOT the cordis
   * `ctx.inject(deps, callback)` dependency-injection seam — the two share a name and
   * nothing else. Adopted call site: the staged-team discard path.
   *
   * Degrade: THROWS when the agent exposes no `inject`. Reported by
   * `capabilities().agentTurnInject`.
   */
  injectAgentMessage(agent: unknown, message: unknown): void
  /**
   * Submit one user-role message into an agent's OWN next turn — the turn seam a
   * command handler needs, because the host runs a command "without sending the
   * command to the model", so returning `{kind:'success', text}` starts nothing.
   *
   * MEASURED in the installed harness (`dsh-agent-loop/lib/index.ts`):
   * `followup(input)` is `send(input, "next-turn", true)` — the item becomes the
   * sole ordinary message of its own turn and the driver wakes. The in-tree
   * precedent is `packages/mpd-agent-teams-plugin/lib/command.ts`, the
   * `/agent-teams` handler calling `invocation.agent.followup(createUserMessage(…))`.
   *
   * The agent's shape is read HERE ONLY: a caller passes whatever it holds (the
   * command invocation's `agent`, a live-registry entry, a pre-step gesture's
   * agent) and never touches `followup` itself (AGENTS.md §6). `steer`/`inject`
   * are deliberately NOT exposed: this seam's contract is the agent's own turn.
   * The conventional pair is `submitUserTurn(agent, userMessage({…}))`.
   *
   * Never throws: a non-object, or an object without a callable `followup`, is a
   * reported `false` — the safe no-op a caller degrades on.
   *
   * @returns true when the submission reached the agent's turn seam.
   */
  submitUserTurn(agent: unknown, message: DshUserMessage): boolean
}

/** Canonical model-facing text block (the one shape every harness build accepts). */
export function textBlock(content: unknown): DshTextBlock[] {
  return [{ type: "text", text: typeof content === "string" ? content : String(content ?? "") }]
}

/**
 * Build one user-role message for session injection (see {@link DshAdapter.userMessage}).
 *
 * Local construction is deliberate: importing the host's own `createUserMessage`
 * would need `@deepseek-ai/dsh-llm`, which the installed harness does not expose to
 * this repository as a resolvable bare specifier (measured MODULE_NOT_FOUND), and
 * the seam rule here is that a harness rename is absorbed in THIS file.
 *
 * Frozen at the same levels the host's constructor freezes, so a message already
 * handed to an Agent's inbox can no longer be mutated by its producer.
 */
export function userMessage(input: DshUserMessageInput): DshUserMessage {
  /** The message body, already normalized to one text block. */
  const content = textBlock(input?.text)
  for (const block of content) Object.freeze(block)
  Object.freeze(content)
  /** The producer tag, defaulted to `{kind:'user'}` before it is frozen. */
  const source: DshUserMessageSource = { kind: "user", ...(input?.source ?? {}) }
  Object.freeze(source)
  /** The assembled, frozen user-role message handed to an agent's turn seam. */
  const message: DshUserMessage = { id: randomUUID(), role: "user", content, source }
  return Object.freeze(message)
}

/** Post-execute decision helpers (the harness uses `feedback`, older notes `reason`). */
export const decision = {
  accept: (content?: unknown): DshPostDecision => (content === undefined ? { kind: "accept" } : { kind: "accept", content }),
  block: (feedback: unknown): DshPostDecision => ({ kind: "block", feedback }),
}

/** Probe next-turn submission on the specific host agent that would receive it. */
export function canSubmitUserTurn(agent: unknown): boolean {
  return typeof (agent as { followup?: unknown } | null | undefined)?.followup === "function"
}

/** Probe both observable inbox destinations without changing their contents. */
function pendingInbox(agent: unknown): { readonly nextStep: readonly unknown[]; readonly nextTurn: readonly unknown[] } | undefined {
  /** A missing destination makes responsive steering unprovable on this host. */
  const inbox = isRecord(agent) ? agent.inbox : undefined
  if (!isRecord(inbox) || !Array.isArray(inbox.nextStep) || !Array.isArray(inbox.nextTurn)) return undefined
  return { nextStep: inbox.nextStep, nextTurn: inbox.nextTurn }
}

/** Inspect the exact agent's public inbox without removing a message or reading its body. */
export function pendingHumanInput(agent: unknown): "step" | "turn" | "none" | undefined {
  /** Older hosts may lack a reliable inbox snapshot. */
  const inbox = pendingInbox(agent)
  if (inbox === undefined) return undefined
  /** Follow the host job-tool convention. Goal and plugin producers use other source kinds. */
  const isHuman = (message: unknown): boolean => {
    /** Read only the host's role and producer marker, including optional legacy fields. */
    const entry = message as { role?: unknown; source?: { kind?: unknown } } | null | undefined
    return entry?.role === "user" && entry.source?.kind === "user"
  }
  if (inbox.nextStep.some(isHuman)) return "step"
  return inbox.nextTurn.some(isHuman) ? "turn" : "none"
}

/** Public host attribution for a native relay or a child settlement notice. */
export type DshNativeMemberInput = {
  /** The normal loop boundary at which the host will admit this message. */
  readonly destination: "step" | "turn"
  /** The host producer, distinct from human input and durable Team mail. */
  readonly source: "agent-message" | "subagent-settled"
}

/** Return an eligible pending native input without removing it or reading its body. */
export function pendingNativeMemberInput(agent: unknown, isMember: (sessionId: string) => boolean): DshNativeMemberInput | undefined {
  /** Only an exact session with observable inbox destinations can provide the signal. */
  const inbox = pendingInbox(agent)
  if (inbox === undefined) return undefined
  /** Reject other host producers before asking the caller to authorize a sender. */
  const find = (messages: readonly unknown[]): DshNativeMemberInput["source"] | undefined => {
    for (const message of messages) {
      if (!isRecord(message) || message.role !== "user" || !isRecord(message.source)) continue
      /** The installed host pairs each producer kind with an explicit form and sender session. */
      const { kind, form, senderSessionId } = message.source
      if (((kind === "agent-message" && form === "relay") || (kind === "subagent-settled" && form === "notice"))
        && typeof senderSessionId === "string" && isMember(senderSessionId)) return kind
    }
    return undefined
  }
  /** An eligible next-step item can continue the current turn directly. */
  const step = find(inbox.nextStep)
  if (step !== undefined) return { destination: "step", source: step }
  /** A next-turn item must keep its original host admission boundary. */
  const turn = find(inbox.nextTurn)
  return turn === undefined ? undefined : { destination: "turn", source: turn }
}

// ── workspace root: the ONE resolution every mpd plugin (and only it) uses ────
// The harness never defines DSH_WORKSPACE_ROOT; a session's header cwd is the
// authoritative workspace (dsh-tool-bash resolves its workdir the same way:
// explicit workdir -> session header.cwd -> executor default). Precedence,
// highest first: session -> DSH_WORKSPACE_ROOT (operator/QA override) ->
// process.cwd() (boot, unit tests). Never cached: one host serves many sessions
// with different workspaces.
/** One agent's session workspace, or undefined when absent/not a usable string. */
function sessionCwdOf(agent: any): string | undefined {
  try {
    /** The session header's cwd, when it is a usable non-empty string. */
    const cwd = agent?.session?.header?.cwd
    return typeof cwd === "string" && cwd.length > 0 ? cwd : undefined
  } catch {
    return undefined
  }
}

/**
 * The host's workspace precedence for ONE agent: its cwd, then `DSH_WORKSPACE_ROOT`, then the process
 * directory.
 *
 * Split out of {@link workspaceRootOf} so a MATCHED live session with no `meta.cwd` (a fork that
 * preserved the omission) resolves exactly as the host resolves it, while an UNMATCHED id remains
 * undefined for {@link workspaceRootForSessionOf} — presence is what separates a fallback from a guess.
 * @param agent - a live harness Agent.
 * @returns the absolute workspace root this agent resolves to.
 */
function workspaceRootOfAgent(agent: any): string {
  /** The agent's own session workspace, which outranks every process-wide source. */
  const session = sessionCwdOf(agent)
  if (session !== undefined) return resolve(session)
  /** The operator/QA process override, read per call and never cached. */
  const override = process.env.DSH_WORKSPACE_ROOT
  if (typeof override === "string" && override.length > 0) return resolve(override)
  return process.cwd()
}

/** The authoritative workspace root for a call (see precedence above). */
export function workspaceRootOf(exec?: DshToolExec): string {
  if (exec?.agent !== undefined && exec?.agent !== null) return workspaceRootOfAgent(exec.agent)
  /** The operator/QA process override, read per call and never cached. */
  const override = process.env.DSH_WORKSPACE_ROOT
  if (typeof override === "string" && override.length > 0) return resolve(override)
  return process.cwd()
}

/**
 * The home-scoped state root one mutation would write, plus the row's own message identity.
 *
 * WHY THIS EXISTS (wave W0): two rows keep state under the user's HOME — the workmate library
 * (`~/.mpd/workmate`) and, since the global-memory decision D6, `~/.mpd/memory`. Both must refuse a
 * mutation in an isolated QA boot (T-43), so the PREDICATE lives here ONCE and a row supplies only its
 * own root, its message prefix and its deliberate-override variable name. Moving it here is what keeps
 * each row's refusal text byte-identical instead of forking a second copy that drifts.
 */
export interface HomeMutationGuard {
  /** The home-scoped state root the mutation would write (e.g. `<HOME>/.mpd/workmate`). */
  root: string
  /** The operation the refusal names, phrased by the row itself (e.g. "rename a workmate"). */
  operation: string
  /** The row's message prefix (e.g. `mpd_workmate`), so a row's refusal text survives the shared move. */
  label: string
  /** The env var that deliberately overrides the refusal for this row (e.g. `MPD_DSH_WORKMATE_ALLOW_REAL_HOME`). */
  allowEnv: string
}

/** A refused home-scoped mutation, carrying the wire reason and HTTP status a row's transport maps verbatim. */
export class HomeGuardRefusal extends Error {
  /** The wire reason (`real-home-refused`) a row's HTTP layer maps onto its own protocol. */
  code: string
  /** The HTTP status a row's transport answers with for this refusal. */
  status: number
  /** Build the refusal the shared guard throws; a row may subclass it to add its own fields. */
  constructor(code: string, message: string, status: number) {
    super(message)
    this.name = "HomeGuardRefusal"
    this.code = code
    this.status = status
  }
}

/**
 * T-43 — the REAL user home, determined WITHOUT reading `$HOME`.
 *
 * `homedir()` must not be used for the isolation comparison: on POSIX it reads `$HOME`, so comparing
 * `$HOME` against it is a tautology — which is how the T-43 guard came to refuse the SANCTIONED
 * sandboxed boot while being unable to tell it from the real home. The passwd entry for the effective
 * uid is consulted first (it cannot follow `$HOME`); `userInfo()` is only the fallback.
 *
 * Windows first: `%USERPROFILE%` is the OS profile variable and is HOME-INDEPENDENT by construction,
 * which is exactly what this comparison needs. It is also the only source that survives a failing
 * libuv passwd emulation — measured on a Windows host: node's `userInfo()` throws
 * `uv_os_get_passwd returned ENOMEM`, which collapsed the real home to `undefined` and made the guard
 * REFUSE the sanctioned sandboxed boot (T-43).
 *
 * @returns the real user's home directory, or `undefined` when this host cannot report one.
 */
export function realUserHome(): string | undefined {
  if (process.platform === "win32") {
    /** %USERPROFILE% on Windows: the HOME-independent profile variable this comparison needs. */
    const profile = process.env.USERPROFILE
    if (typeof profile === "string" && profile !== "") return profile
  }
  try {
    /** The effective uid, or undefined on a host that cannot report one. */
    const uid = typeof process.getuid === "function" ? process.getuid() : undefined
    if (uid !== undefined) {
      /** The /etc/passwd entry for that uid — passwd-derived, so it cannot follow $HOME. */
      const line = readFileSync("/etc/passwd", "utf8").split("\n").find((l) => l.split(":")[2] === String(uid))
      /** The passwd home field, when the entry carries one. */
      const home = line === undefined ? undefined : line.split(":")[5]
      if (home !== undefined && home !== "") return home
    }
  } catch { /* fall through to the API below */ }
  try {
    /** The OS API's home, consulted only when passwd could not answer (and only when it differs from $HOME). */
    const api = userInfo().homedir
    if (api !== "" && resolve(api) !== resolve(process.env.HOME ?? api)) return api
  } catch { /* undeterminable on this host */ }
  return undefined
}

/**
 * T-43 — refuse a home-scoped MUTATION that would land in the real user's home while `DSH_HOME` marks
 * an isolated (QA/verification) boot.
 *
 * The rows that keep state under HOME are the ONE user-approved exception to the workspace-scoped
 * state rule (AGENTS.md §6), so an isolated boot that forgets `HOME=<sandbox>` would write the user's
 * REAL library. This guard refuses that and does nothing else:
 *   · it fires ONLY when the process looks isolated (`DSH_HOME` is set) AND the row's root would land
 *     in the real user home — i.e. `HOME` is absent/empty, or equals the real home, or does not cover
 *     the root;
 *   · a NORMAL session (`DSH_HOME` unset) is never refused, and reads are never guarded;
 *   · the deliberate escape hatch is the row's own `allowEnv` variable set to `1`.
 *
 * The message is built from the row's `label` and `operation`, so a row that moves its guard here keeps
 * its refusal text byte-identical; {@link HomeGuardRefusal} carries the wire reason and HTTP status.
 *
 * @param guard the row's root, the operation it names, its message prefix and its override variable.
 * @returns nothing; when it fires it THROWS a {@link HomeGuardRefusal} (403 `real-home-refused`).
 */
export function assertHomeMutationSandboxed(guard: HomeMutationGuard): void {
  /** The isolation marker: unset means a normal session, which is never refused. */
  const dshHome = process.env.DSH_HOME
  if (dshHome === undefined || dshHome === "") return                 // normal session: unaffected
  if (process.env[guard.allowEnv] === "1") return                     // explicit, documented override
  /** The sandbox HOME this process was booted with, if any. */
  const home = process.env.HOME
  /** The real user's home, determined WITHOUT reading $HOME, so the comparison is not a tautology. */
  const realHome = realUserHome()
  /** Whether the row's root would land inside a given home directory. */
  const inside = (h: string): boolean => guard.root === h || guard.root.startsWith(h.endsWith(sep) ? h : h + sep)
  if (home !== undefined && home !== "" && realHome !== undefined && resolve(home) !== resolve(realHome) && inside(resolve(home))) return
  throw new HomeGuardRefusal(
    "real-home-refused",
    guard.label + ": refusing to " + guard.operation + " inside the REAL library " + guard.root
      + " while DSH_HOME=" + dshHome + " marks an isolated/QA boot — set HOME=<sandbox> (T-43), or set "
      + guard.allowEnv + "=1 to override deliberately"
      + (realHome === undefined ? " (the real home could not be determined on this host)" : ""),
    403,
  )
}

/**
 * One sink per ROW NAME, each remembering the root it was opened against (module scope).
 *
 * Keyed by name, not by root, so a host running many rows opens one file (and one fd) per row instead
 * of reopening on every call. The stored root is re-checked on every use — AGENTS.md §6 forbids caching
 * a workspace ROOT, so a different session's root replaces the entry. Declared bound: one fd per
 * distinct row name this process has logged for.
 */
const rowLogSinks = new Map<string, { root: string; sink: LogSink }>()

/**
 * Append one diagnostic line to a ROW's own log file (`<root>/.mpd/logs/<name>.log`).
 *
 * R5: an MPD row must never print. In a TUI session the host's stdout/stderr IS the Ink alternate
 * screen, so a row's boot line, warning or trace goes to a file instead. The module-level form is the
 * ONE implementation — {@link DshAdapter.rowLog} delegates to it — because a row that has no adapter
 * instance in scope (a module-level helper, a callback object) still needs the same destination.
 *
 * Totality is the contract: an unresolvable root, an unwritable directory or a failed append all DROP
 * the line (into the sink's bounded in-memory ring) and never write to a terminal.
 *
 * @param name the log's base name — the row's own `[mpd-…]` prefix, without brackets.
 * @param line the diagnostic text; the sink appends exactly one newline.
 */
export function rowLogLine(name: string, line: string): void {
  try {
    /** The workspace root for this call; an exec-less row resolves DSH_WORKSPACE_ROOT → cwd. */
    const root = workspaceRootOf(undefined)
    /** The cached entry for this row name, reused while its root is unchanged. */
    let entry = rowLogSinks.get(name)
    if (entry === undefined || entry.root !== root) {
      entry = { root, sink: openLogSink(name, { roots: [root] }) }
      rowLogSinks.set(name, entry)
    }
    entry.sink.write(line)
  } catch {
    // Never throw and never print: a diagnostic must not take a boot down.
  }
}

/**
 * One attempt at applying a tool-name list through the harness's OWN validation.
 *
 * The callback is handed the CURRENT candidate list and either applies it (returning the restriction's
 * disposer, which the helper releases before it returns) or throws the harness's own error.
 */
export type RestrictAttempt = (names: readonly string[]) => (() => void) | undefined

/** What one tolerant restriction produced: the list the harness ACCEPTED and the names it rejected. */
export interface RestrictToolsOutcome {
  /** The names that survived the harness's validation — the list a caller may really pass on. */
  applied: readonly string[]
  /** The names the harness reported as unknown, pruned in the order it named them. */
  pruned: readonly string[]
}

/**
 * Extract the tool names a `tools.restrict()` rejection named as unknown.
 *
 * The message shape is the harness's own (`dsh-tools`):
 * `tools.restrict() names unknown global tool[s] "a", "b"; known global tools: …` — the QUOTED names
 * are the unknown ones, so parsing stops at `; known global tools:` and never reads the known list as
 * a verdict. A message that carries no quoted name is not a parsable rejection.
 *
 * @param error - the thrown value from one restrict attempt.
 * @returns the unknown names, or `undefined` when this is not the unknown-names rejection.
 */
function unknownRestrictedNames(error: unknown): string[] | undefined {
  /** The thrown message, read defensively: a non-Error rejection carries no `.message`. */
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : ""
  if (!/names unknown global tool/.test(message)) return undefined
  /** Everything before the known-tools tail, which is the only part that names the rejections. */
  const head = message.split("; known global tools:")[0] ?? ""
  /** Every quoted token in that head, in the order the harness printed them. */
  const names = [...head.matchAll(/"([^"]+)"/g)].map((match) => String(match[1] ?? "")).filter((name) => name !== "")
  return names.length > 0 ? names : undefined
}

/**
 * Apply a canonical tool-name list through the harness's own validation, pruning what it rejects.
 *
 * WHY THIS EXISTS (measured defect F2, 2026-10-10): a read-only spawn's deny list must name tools the
 * PROFILE really registers, because `tools.restrict()` rejects the WHOLE list when one name is unknown
 * (`names unknown global tools …`) and the harness offers no ignore-unknown option — so one unregistered
 * name (the two `mcp__lsp__*` names on a profile without `cclsp`) killed EVERY read-only spawn of both
 * the roster and the workmate library, which is exactly what pushed the captain onto the official
 * `subagent` tool. The harness's own validation stays the ONLY pruner: this helper never probes the
 * registry with `hasTool` (the glossary rule — the canonical list is never pre-filtered), it calls the
 * real `restrict` and reads the verdict out of the rejection.
 *
 * EXACTLY ONE RETRY: the second failure — whatever it is — is rethrown, so a harness that rejects the
 * pruned list too, or that fails for another reason, still reddens loudly instead of silently dropping
 * the read-only guarantee.
 *
 * @param restrict - one attempt at applying a list (the harness's own `tools.restrict`, bound).
 * @param names - the CANONICAL list, which is never mutated.
 * @returns the accepted list and the pruned names.
 */
/**
 * Apply one filter to ONE agent's own scope, returning the host's disposer UNRELEASED.
 *
 * This is the harness's own child-override call — 0.2.1's `applyChildOverrides` runs
 * `childCtx.tools.restrict(filter)` — bound to that agent's `tools`, so the restriction lands on ITS
 * layer rather than the composition's. It is narrower than `agentScope`, which is all-or-nothing over
 * `on` + `effect` + `tools.restrict` and would report no scope for a ctx carrying only the last.
 * @param agent - the agent whose own scope is restricted.
 * @param filter - the harness's own `ToolRestriction`.
 * @returns the host's disposer, or a no-op when it returned none.
 * @throws when the agent exposes no `tools.restrict`, or when the host rejects the filter.
 */
function applyScopedRestriction(agent: unknown, filter: { allow?: readonly string[]; deny?: readonly string[] }): () => void {
  /** The agent's raw scoped context, behind a guard so a throwing proxy is a miss. */
  const context = scopeContextOf(agent)
  /** The scoped tools service, the receiver the harness itself restricts. */
  const tools = context?.tools
  if (typeof tools?.restrict !== "function") {
    throw new Error("mpd-dsh-adapter: the agent's own scope exposes no tools.restrict() — cannot apply a tool restriction to it")
  }
  /** The host's own disposer, or a no-op when it returned none. */
  const applied = tools.restrict(filter)
  return typeof applied === "function" ? applied : noop
}

/**
 * Apply a read-only deny to ONE agent's own scope and KEEP it, pruning only what the host itself
 * rejects as unknown.
 *
 * WHY THE PRUNING RETRY IS MANDATORY HERE (CWE-284, measured 2026-10-17): the harness validates the
 * WHOLE list, so ONE dead entry invalidates ALL of them. On a profile without `cclsp` the two
 * `mcp__lsp__*` names are unknown, the host rejects the entire eight-name deny, and the read-only
 * child keeps `write`, `edit` and `bash` — the discipline becomes a silent no-op. A profile that has
 * every toolchain installed can never expose this, which is exactly why it survived a live probe.
 *
 * WHY IT CANNOT BE {@link restrictToolsTolerant}: that helper is a PROBE — it applies each attempt
 * and RELEASES the restriction before returning, so using it as the application lifts the deny in the
 * same tick. This one NEVER calls the disposer: the restriction must outlive the call and is released
 * by the host with the agent's scope.
 *
 * FAILURE IS ALWAYS LOUD. Any non-unknown rejection, a rejection of the retry, and a prune-to-empty
 * list all THROW, because "restricted nothing" must never be reported as success.
 * @param agent - the agent whose own scope is restricted.
 * @param names - the canonical deny list; never mutated.
 * @returns the accepted names and the names pruned as unknown.
 * @throws when the restriction could not be applied, or when nothing would be left to deny.
 */
export function restrictAgentToolsRetained(agent: unknown, names: readonly string[]): { applied: string[]; pruned: string[] } {
  /** The candidate list, narrowed by at most ONE pruning round. */
  let candidate: readonly string[] = [...names]
  /** The names the host reported as unknown, in the order it named them. */
  const pruned: string[] = []
  for (let attempt = 0; ; attempt += 1) {
    if (candidate.length === 0) {
      // Pruning everything is NOT a success: an empty deny leaves the member fully writable.
      throw new Error("every name in the read-only deny was rejected as unknown, so nothing would be denied")
    }
    try {
      // RETAINED, NOT RELEASED: the returned disposer is deliberately dropped so the restriction
      // lives as long as the agent's scope does.
      applyScopedRestriction(agent, { deny: candidate })
      return { applied: [...candidate], pruned }
    } catch (error) {
      // Only the host's OWN unknown-names verdict is prunable, and only on the FIRST attempt.
      const unknown = attempt === 0 ? unknownRestrictedNames(error) : undefined
      if (unknown === undefined) throw error
      /** The candidate minus exactly the names the host named. */
      const next = candidate.filter((name) => !unknown.includes(name))
      // A verdict that prunes nothing would repeat the same call; the rejection stands.
      if (next.length === candidate.length) throw error
      pruned.push(...candidate.filter((name) => unknown.includes(name)))
      candidate = next
    }
  }
}

/**
 * Apply one tool-name list through the harness's OWN validation, tolerating its unknown-name verdict
 * with EXACTLY ONE pruning round.
 *
 * THIS IS A PROBE, NOT AN APPLICATION: each attempt's restriction is RELEASED before this returns
 * ("a probe must not linger"). Use it to learn which names a composition really resolves — for a
 * spawn spec, or for a team-plane guard — and use {@link restrictAgentToolsRetained} to leave a
 * restriction standing on an agent. Wiring this one in as the application lifts the deny in the same
 * tick, which is how a read-only member spent a wave being writable.
 * @param restrict - one attempt at applying a list (the harness's own `tools.restrict`, bound).
 * @param names - the CANONICAL list, which is never mutated.
 * @returns the accepted list and the pruned names.
 * @throws when a non-unknown rejection occurs, when the retry fails, or when pruning removes nothing.
 */
export function restrictToolsTolerant(restrict: RestrictAttempt, names: readonly string[]): RestrictToolsOutcome {
  /** The candidate list, narrowed by at most one pruning round. */
  let candidate: readonly string[] = [...names]
  /** The names the harness rejected, in the order it named them. */
  const pruned: string[] = []
  for (let attempt = 0; ; attempt += 1) {
    try {
      /** The restriction this attempt applied, released at once: a probe must not linger. */
      const release = restrict(candidate)
      if (typeof release === "function") release()
      return { applied: candidate, pruned }
    } catch (error) {
      // The cap is the contract: a second failure of ANY kind is rethrown, never retried again.
      if (attempt >= 1) throw error
      /** The names the harness itself reported as unknown, or `undefined` for any other failure. */
      const unknown = unknownRestrictedNames(error)
      if (unknown === undefined) throw error
      /** The candidate minus the rejected names, keeping the canonical order of the survivors. */
      const next = candidate.filter((name) => !unknown.includes(name))
      // Nothing to prune means the retry would repeat the same call; the rejection stands.
      if (next.length === candidate.length) throw error
      pruned.push(...candidate.filter((name) => unknown.includes(name)))
      candidate = next
    }
  }
}

/** What installing the child-persona seam needs: the lookup, the read-only applier, the reporter. */
export interface ChildPersonaSeamOptions {
  /** The identity one child LABEL names, or `null` for any other child in this process. */
  resolve: (label: string) => { persona: string; readonly: boolean } | null
  /** Apply the read-only deny list to the CHILD's scope (the surface it actually filters). */
  restrictReadonly: (agent: unknown) => void
  /** One-line reporter for a degradation; the seam itself never throws. */
  warn: (line: string) => void
  /** `on`-style subscription; a test drives {@link ChildPersonaSeam.handle} directly instead. */
  onEvent?: (event: string, handler: (...args: unknown[]) => unknown) => (() => void) | undefined
}

/** The install outcome: whether a subscription landed and the handler every event drives. */
export interface ChildPersonaSeam {
  /** True when the seam attached to the event bus; false when the bus was absent. */
  installed: boolean
  /**
   * Apply one child's persona (and read-only discipline) to its OWN scope.
   * @param payload - the `agent/created` payload, or the agent itself.
   */
  handle: (payload: unknown) => void
}

/**
 * Restore, for a SPAWNED child, the `persona` and `toolFilter` capabilities that harness
 * 0.2.1-rc.2 removed from the subagent start request.
 *
 * The child is identified by the label its OWN descriptor carries, never by a map kept beside the
 * spawn, so two concurrent spawns cannot cross personas. The section is contributed on the child's
 * own scoped prompt through {@link DshAdapter.applyPersonaSection}, and the read-only half rides
 * the same listener because 0.2.1 dropped both fields together.
 *
 * WHY `agent/created` IS THE RIGHT WINDOW (measured on the 0.2.1 code): `agents.create` runs the
 * factory's `setup` callback — which appends the child's `subagent/descriptor` — and only THEN
 * publishes the agent; publication is what dispatches `agent/created` through `serial()`, which
 * the harness AWAITS. Only after that does the subagent manager submit the child's first prompt,
 * and `SystemPrompt.assemble()` re-reads the scope chain on every pre-step. A section registered
 * synchronously here is therefore present for a continuable child's first turn.
 *
 * Never throws: a child that cannot take the section is REPORTED, because a throw inside
 * `agent/created` fails the whole spawn and a missing persona must not cost the spawn.
 * @param dsh - the two adapter seams this needs.
 * @param options - the identity lookup, the read-only applier and the reporter.
 * @returns the outcome, including the handler for tests.
 */
export function installChildPersonaSeam(
  dsh: Pick<DshAdapter, "subagentLabelOf" | "applyPersonaSection">,
  options: ChildPersonaSeamOptions,
): ChildPersonaSeam {
  /**
   * Apply one child's persona and read-only discipline.
   * @param payload - the `agent/created` payload, or the agent itself.
   */
  const handle = (payload: unknown): void => {
    /** The agent the payload carries; a build that hands the agent itself still works. */
    const agent = (payload as { agent?: unknown } | undefined)?.agent ?? payload
    /** The identity this child is, or `null` when it is not ours. */
    let member: { persona: string; readonly: boolean } | null = null
    try {
      /** The child's own delegation label; absent for a child this composition did not raise. */
      const label = dsh.subagentLabelOf(agent)
      if (label === undefined) return
      member = options.resolve(label)
    } catch (error) {
      // An unreadable identity leaves the child ALONE — it cannot be attributed, so applying either
      // half to it would be a guess. Reported, never thrown: a throw fails the whole spawn.
      options.warn("a spawned child could not be identified, so neither its persona nor its read-only discipline was applied: " + String((error as Error)?.message ?? error))
      return
    }
    if (member === null) return
    // ORDER IS PART OF THE CONTRACT, NOT STYLE. The read-only discipline is a SECURITY control, so it
    // is applied FIRST and inside its OWN try/catch. While persona registration and the restriction
    // shared one `catch`, a throwing section skipped the restriction entirely — and the likeliest
    // throw is a SECOND `deployment:persona-prefix` registration for the same child scope, because
    // the roster seam and the workmate seam can both resolve one child. That made a "read-only"
    // member spawn WRITABLE with only a warning: a security control silently becoming a no-op, which
    // is the exact defect class this seam exists to close.
    if (member.readonly) {
      try {
        options.restrictReadonly(agent)
      } catch (error) {
        options.warn("a read-only child could NOT be restricted (" + String((error as Error)?.message ?? error) + ") — this member may be able to write")
      }
    }
    // The persona is PRESENTATION: it may fail without costing the discipline applied above.
    // An empty persona is not registered at all — `""` would collide on the slot name for no gain.
    if (typeof member.persona === "string" && member.persona.trim() !== "") {
      try {
        // The slot 0.2.0 filled internally from the request's `persona`: the adapter names it and
        // passes `interpolate: false`, because interpolation defaults ON and an unknown `{{…}}`
        // reference throws on every assembly — which would break the child's very first step.
        dsh.applyPersonaSection(agent, member.persona)
      } catch (error) {
        options.warn("a spawned child did not receive its persona section: " + String((error as Error)?.message ?? error))
      }
    }
  }
  /** The subscription disposer, when one was attached. */
  const dispose = options.onEvent?.("agent/created", (payload: unknown) => handle(payload))
  return { installed: dispose !== undefined, handle }
}

/**
 * Workspace roots of every live session, deduplicated, registration order.
 * `[]` when the agent registry is absent — the caller then falls back to the
 * exec-less {@link workspaceRootOf}.
 */
export function workspaceRootsOf(agents: any): string[] {
  if (agents === undefined || agents === null || typeof agents.list !== "function") return []
  try {
    /** The registry's live Agent list, validated as an array before it is folded. */
    const list = agents.list()
    if (!Array.isArray(list)) return []
    /** Deduplicated workspace roots, kept in the registry's registration order. */
    const roots = new Set<string>()
    for (const agent of list) {
      /** One live agent's session workspace, added only when it resolves. */
      const cwd = sessionCwdOf(agent)
      if (cwd !== undefined) roots.add(resolve(cwd))
    }
    return [...roots]
  } catch {
    return []
  }
}

/**
 * The workspace root of ONE live session, found through the agent registry.
 *
 * The counterpart of {@link workspaceRootsOf} for a route that already knows WHICH session it serves:
 * it matches the live agent's `session.id` and answers that agent's `session.header.cwd`. Total by
 * contract — a missing registry, an absent id or a throwing `list()` answers undefined, never throws.
 * TRUST BOUNDARY, stated rather than implied: the caller is the host's OWN authenticated surface, and
 * any LIVE session id may be addressed. That is the same data that session's own panel shows, and it
 * is strictly narrower than the process-wide fallback it replaces; a surface that must enforce
 * per-user isolation has to bind the id to its request identity ABOVE this helper.
 * @param agents - the harness agent registry (or anything with a `list()`).
 * @param sessionId - the live session id to resolve.
 * @returns the absolute workspace root, or undefined when no live agent owns that id.
 */
export function workspaceRootForSessionOf(agents: any, sessionId: string): string | undefined {
  if (typeof sessionId !== "string" || sessionId === "") return undefined
  if (agents === undefined || agents === null || typeof agents.list !== "function") return undefined
  try {
    /** The registry's live Agent list, validated as an array before it is scanned. */
    const list = agents.list()
    if (!Array.isArray(list)) return undefined
    for (const agent of list) {
      /** One live agent's session identity, when it exposes one. */
      const id = agent?.session?.id
      if (typeof id === "string" && id === sessionId) {
        // A MATCHED live session always answers: with its cwd, or with the host's own fallback when a
        // cwd-less session (a fork that omitted `meta.cwd`) genuinely has none. An UNMATCHED id falls
        // through to undefined, which is what lets the caller refuse instead of reading another root.
        return workspaceRootOfAgent(agent)
      }
    }
  } catch {
    return undefined
  }
  return undefined
}

/** The shared no-op disposer for a registration that did not happen. */
function noop(): void { /* seam absent: nothing was registered */ }

/**
 * The three harness goal tools this adapter drives, in the order the goal seam reads them.
 *
 * Exported because they are part of the seam contract: `capabilities().goalTools` reports whether
 * THEY resolve, and a caller that pre-flights a composition should not re-spell the list.
 */
export const GOAL_TOOL_NAMES: readonly string[] = ["get_goal", "create_goal", "update_goal"]

/**
 * Normalize one harness goal object into {@link DshGoalSnapshot}.
 *
 * Accepts BOTH shapes the harness exposes: a `GoalView` from `ctx.goals.get(agent)`
 * (which carries `roundsStarted` and the process-local `activation`) and the cropped
 * `goal` member of a tool value (same durable fields, activation spelled beside it).
 * @param view - the service view, or the tool value's `goal` member.
 * @returns the snapshot, or undefined when the object carries no usable goal identity.
 */
function goalSnapshotOf(view: unknown): DshGoalSnapshot | undefined {
  if (view === null || view === undefined || typeof view !== "object") return undefined
  /** The goal object viewed as the loose record it is at the harness boundary. */
  const raw = view as Record<string, unknown>
  if (typeof raw.id !== "string" || raw.id === "") return undefined
  /** The normalized snapshot, filled field by field so no unvalidated value crosses. */
  const snapshot: DshGoalSnapshot = {
    id: raw.id,
    revision: typeof raw.revision === "number" ? raw.revision : 0,
    objective: typeof raw.objective === "string" ? raw.objective : "",
    phase: raw.phase === "paused" || raw.phase === "blocked" || raw.phase === "complete" ? raw.phase : "active",
    maxGoalRounds: typeof raw.maxGoalRounds === "number" ? raw.maxGoalRounds : 0,
  }
  if (typeof raw.roundsStarted === "number") snapshot.roundsStarted = raw.roundsStarted
  if (raw.activation === "armed" || raw.activation === "disarmed") snapshot.activation = raw.activation
  /** The blocking policy record, present exactly while the phase is `blocked`. */
  const reason = raw.blockedReason
  if (reason !== null && typeof reason === "object") {
    /** The stable policy code, accepted only as a non-empty string. */
    const code = (reason as { code?: unknown }).code
    /** The human-readable explanation, accepted only as a non-empty string. */
    const message = (reason as { message?: unknown }).message
    if (typeof code === "string" && code !== "" && typeof message === "string" && message !== "") {
      snapshot.blockedReason = { code, message }
    }
  }
  return snapshot
}

/**
 * Read one goal TOOL VALUE (`{ goal: {...} | null, activation }`) into a snapshot pair.
 * @param value - the tool result value, or anything else that arrived.
 * @returns the goal (null when the session has none) and the observed activation.
 */
function goalValueOf(value: unknown): { goal: DshGoalSnapshot | null; activation?: "armed" | "disarmed" } {
  if (value === null || value === undefined || typeof value !== "object") return { goal: null }
  /** The tool value viewed as the record it is at the harness boundary. */
  const raw = value as Record<string, unknown>
  /** The activation the tool reported beside the goal, or undefined when it said nothing. */
  const activation = raw.activation === "armed" || raw.activation === "disarmed" ? raw.activation : undefined
  /** The normalized goal; absent members mean the session has no current goal. */
  const goal = goalSnapshotOf(raw.goal)
  if (goal === undefined) return activation === undefined ? { goal: null } : { goal: null, activation }
  // The tool spells activation BESIDE the goal; move it onto the snapshot so callers read one object.
  if (activation !== undefined) goal.activation = activation
  return activation === undefined ? { goal } : { goal, activation }
}

/**
 * The agent-scope context probe shared by this adapter: `agent.ctx`, all-or-nothing.
 *
 * A cordis scope is only usable when EVERY member the adapter forwards exists, because a
 * partially-shaped context turns a feature-detectable absence into a `TypeError` at an
 * arbitrary later moment. The probe is contained (a throwing getter or a proxy context is a
 * miss, never a crash — the adapter's never-crash-at-construction contract).
 *
 * The returned `context` is the SAME object (`agent.ctx`), and each member is a
 * forwarder that binds the raw receiver, so the host's own scoped cordis semantics
 * (effect ownership, `restrict` resolution) are preserved.
 */
function scopeOfAgentContext(agent: unknown): DshAgentScope | undefined {
  /** The raw `agent.ctx`, read behind a guard so a throwing proxy is a miss. */
  let context: unknown
  try {
    context = (agent as { ctx?: unknown } | undefined)?.ctx
  } catch {
    return undefined
  }
  if (context === undefined || context === null) return undefined
  /** The context's `typeof`, used to reject primitives before any member is probed. */
  const kind = typeof context
  if (kind !== "object" && kind !== "function") return undefined
  /** The context's `on`, captured before it is called as a forwarder. */
  let on: unknown
  /** The context's `effect`, captured before it is called as a forwarder. */
  let effect: unknown
  /** The context's `tools.restrict`, captured before it is bound to `tools`. */
  let restrict: unknown
  try {
    /** The context viewed as the three members this scope promises, probed in one guard. */
    const scoped = context as { on?: unknown; effect?: unknown; tools?: { restrict?: unknown } }
    on = scoped.on
    effect = scoped.effect
    restrict = scoped.tools?.restrict
  } catch {
    return undefined
  }
  if (typeof on !== "function" || typeof effect !== "function" || typeof restrict !== "function") return undefined
  /** The raw `tools` object, kept as the receiver `restrict` is called on. */
  const tools = (context as { tools: object }).tools
  return {
    context,
    tools: { restrict: (filter) => (restrict as (filter: unknown) => () => void).call(tools, filter) },
    on: (event, handler) => (on as (event: string, handler: (...args: unknown[]) => unknown) => () => void).call(context, event, handler),
    effect: (fn, label) => (effect as (fn: () => unknown, label?: string) => () => void).call(context, fn, label),
  }
}

// ── the team plane's projections ────────────────────────────────────────────
// The host's `TeamMemberView` / `TeamTaskView` rows are runtime-enriched values rebuilt
// on every read, so projecting them onto the mpd-facing types costs nothing and buys the
// guarantee the adapter exists for: a harness that renames or drops an OPTIONAL field is
// absorbed here, and a declared `diagnostics: string[]` is never `undefined` at a
// consumer. The REQUIRED host fields are normalized rather than defaulted away — an
// unreadable `id` stays the empty string, never an invented one.

/** `'fresh' | 'fork'` when the host declares one, else `undefined`. */
function teamContextOf(raw: unknown): "fresh" | "fork" | undefined {
  return raw === "fresh" || raw === "fork" ? raw : undefined
}

/** One of the four roster statuses; anything else degrades to `inactive` (the host always declares one). */
function teamStatusOf(raw: unknown): DshTeamMemberView["status"] {
  return raw === "running" || raw === "provisioning" || raw === "failed" ? raw : "inactive"
}

/** One of the four task statuses; anything else degrades to `pending` (the safe non-terminal value). */
function teamTaskStatusOf(raw: unknown): DshTeamTaskStatus {
  return raw === "in_progress" || raw === "completed" || raw === "deleted" ? raw : "pending"
}

/** The string members of an unknown array, dropping non-strings instead of leaking them. */
function teamStrings(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((entry): entry is string => typeof entry === "string") : []
}

/**
 * Project one raw `tryMembership` answer onto {@link DshTeamMembership}, or undefined.
 *
 * ONE projection for BOTH identity sources (the host roster and the native executor's handle map),
 * so the two can never disagree about what a complete, declared membership looks like.
 * @param membership the raw `tryMembership`/`membership` value; any shape is accepted.
 * @returns the declared membership, or undefined for anything incomplete or undeclared.
 */
function projectMembership(membership: any): DshTeamMembership | undefined {
  if (membership === undefined || membership === null) return undefined
  /** The host's role, accepted only when it is one of the two declared values. */
  const role = membership.role
  // Anything that is not one of the two declared roles is a MISS: the frozen return
  // type has no third value to report, and inventing `teammate` would lie.
  if (role !== "lead" && role !== "teammate") return undefined
  // `root` (the Lead Agent the host carries on the membership) is deliberately NOT
  // projected: a consumer resolves the Lead through `liveAgent`/`liveAgents`, which
  // is the registry of record — never a handle captured in a stale row.
  return { teamId: String(membership.id ?? membership.teamId ?? ""), role, name: String(membership.name ?? "") }
}

/** One roster row projected onto {@link DshTeamMemberView} (see the section header). */
function teamMemberView(raw: unknown): DshTeamMemberView {
  /** The host's member row viewed as a plain record, so every read is guarded. */
  const row = (raw ?? {}) as Record<string, unknown>
  /** The validated spawn context, or undefined when the host declared none. */
  const context = teamContextOf(row.context)
  return {
    id: String(row.id ?? ""),
    name: String(row.name ?? ""),
    role: row.role === "lead" ? "lead" : "teammate",
    status: teamStatusOf(row.status),
    ...(typeof row.description === "string" ? { description: row.description } : {}),
    ...(typeof row.provider === "string" ? { provider: row.provider } : {}),
    ...(context === undefined ? {} : { context }),
    ...(typeof row.model === "string" ? { model: row.model } : {}),
    diagnostics: teamStrings(row.diagnostics),
  }
}

/** One task row projected onto {@link DshTeamTaskView} (see the section header). */
function teamTaskView(raw: unknown): DshTeamTaskView {
  /** The host's task row viewed as a plain record, so every read is guarded. */
  const row = (raw ?? {}) as Record<string, unknown>
  return {
    id: String(row.id ?? ""),
    revision: typeof row.revision === "number" ? row.revision : 0,
    subject: String(row.subject ?? ""),
    description: String(row.description ?? ""),
    status: teamTaskStatusOf(row.status),
    blockedBy: teamStrings(row.blockedBy),
    writeScopes: teamStrings(row.writeScopes),
    ...(typeof row.ownerName === "string" ? { ownerName: row.ownerName } : {}),
    ready: row.ready === true,
    writeScopeWarnings: teamStrings(row.writeScopeWarnings),
  }
}

/**
 * One CONTAINED roster/board read for {@link DshAdapter.teamLiveTeams}: a throwing call or a
 * non-array answer degrades to `[]`, because a fold over live teams must never be taken down by one
 * member's failing read. The CALLER gates on the ONE team-surface predicate — this helper is never
 * reached for a seam the surface reported absent, so it carries no `typeof` of its own.
 */
function teamRows<T>(teams: any, method: string, agent: unknown, project: (raw: unknown) => T): T[] {
  try {
    /** The raw host answer, accepted only when it is an array. */
    const rows = teams[method].call(teams, agent)
    return Array.isArray(rows) ? rows.map(project) : []
  } catch {
    return []
  }
}

/**
 * One agent's OWN scoped context (`agent.ctx`), or `undefined` when it is missing or its
 * read throws. The contained probe behind {@link agentSystemPromptOf} and
 * `registerAgentPreStep`: an agent-scoped cordis ctx is a proxy that THROWS on a service it
 * was not injected with, so an unguarded property read would turn a feature-detectable
 * absence into a crash.
 */
function scopeContextOf(agent: unknown): any {
  try {
    return (agent as { ctx?: unknown } | undefined)?.ctx
  } catch {
    return undefined
  }
}

/**
 * The ONE `agent/pre-step` wrapper both registration sites share.
 *
 * `agent/pre-step` is a WATERFALL whose returned decision the loop runs with
 * (`dsh-agent-loop` `preStep()`: the default is `{kind:'enter', messages}`). The adapter owns
 * `next()` — the same discipline as `onPostToolExecute` — and returns the listener's decision
 * when it produces one, else the downstream object VERBATIM, so a listener that returns
 * nothing (or throws) is bit-identical to a composition without the hook.
 */
function preStepWrapper(
  listener: (payload: DshAgentPreStep, decision: DshPreStepDecision) => DshPreStepDecision | undefined | Promise<DshPreStepDecision | undefined>,
): (payload: DshAgentPreStep, next: () => Promise<DshPreStepDecision>) => Promise<DshPreStepDecision> {
  return async (payload: DshAgentPreStep, next: () => Promise<DshPreStepDecision>) => {
    /** The decision used when the waterfall's own `next()` yields nothing. */
    const fallback: DshPreStepDecision = { kind: "enter", messages: payload?.messages ?? [] }
    /** The harness's own decision, which a silent listener leaves untouched. */
    const downstream: DshPreStepDecision = typeof next === "function" ? (await next()) ?? fallback : fallback
    try {
      /** The listener's decision; undefined keeps the downstream one. */
      const decided = await listener(payload ?? {}, downstream)
      return decided ?? downstream
    } catch {
      // A broken observer must never break a step: the harness's own decision stands.
      return downstream
    }
  }
}

/**
 * One agent's OWN scoped `systemPrompt` service, or `undefined` when that scope does
 * not expose it.
 *
 * Returning the SERVICE (not a boolean) keeps `capabilities()` and `agentPromptSection` on
 * one probe, so the flag can never disagree with the method.
 */
function agentSystemPromptOf(agent: unknown): any {
  /** The agent's scoped context, the carrier of its own systemPrompt service. */
  const context = scopeContextOf(agent)
  if (context === undefined || context === null) return undefined
  try {
    /** The scoped service, accepted only when it exposes a callable `section()`. */
    const systemPrompt = (context as { systemPrompt?: unknown }).systemPrompt
    return typeof (systemPrompt as { section?: unknown } | undefined)?.section === "function" ? systemPrompt : undefined
  } catch {
    return undefined
  }
}

/**
 * Register one section on ONE agent's own scoped prompt registry.
 *
 * Shared by {@link DshAdapter.agentPromptSection} and {@link DshAdapter.applyPersonaSection} so
 * the throw-on-missing-seam rule and the "a non-callable answer degrades" rule live in ONE place,
 * and so neither method depends on `this` (a destructured seam must keep working).
 * @param agent - the agent whose scoped prompt receives the section.
 * @param section - the section, forwarded VERBATIM to the registry.
 * @returns the registry's effect disposer (a no-op when it returned none).
 * @throws when the agent (or its scoped context) exposes no `systemPrompt.section`.
 */
function registerAgentSection(agent: unknown, section: DshPromptSection): () => void {
  /** The agent's own prompt registry. */
  const systemPrompt = agentSystemPromptOf(agent)
  if (systemPrompt === undefined) {
    throw new Error("mpd-dsh-adapter: the agent's own scope exposes no systemPrompt.section() — cannot register prompt section \"" + String(section?.name) + "\" for it")
  }
  // VERBATIM section, receiver-bound. A duplicate name throws INSIDE the registry (per scope) and
  // is deliberately not swallowed; only a non-callable answer degrades to a no-op disposer.
  const registered = systemPrompt.section(section)
  return typeof registered === "function" ? registered : noop
}

// ── the durable-child seam, across harness generations ──────────────────────
//
// Harness 0.2.1-rc.2 REMOVED `SubagentRuntime.startContinuable()` and `.start()`. A durable child
// is now raised through `startActivation(spec)`, which differs in two ways that matter here:
// `delivery` is a REQUIRED field, and `childId` is an OPTIONAL pre-reservation (the continuation
// manager mints one when it is absent, and returns it on the activation). The retired members are
// still reached when present, so one adapter boots either host; the probes below are the ONE place
// that decides which generation is in front of it, so no call site can disagree with another.

// ── the async one-shot handle (§D2) ─────────────────────────────────────────
//
// The ACTIVATION arm is the ONE place a one-shot child is raised. `spawnAgentAsync` creates the
// handle there and every caller inherits it (roles, workmate, cellwork_recon, autoproject through
// `mpd_role_spawn`); `spawnAgent` is its blocking projection, so both paths share the supervision
// and the documented `{output, structured, stopReason}` shape. This is the §D0 rule: a per-plane
// re-implementation of the handle would be a defect.

/**
 * Normalize one settled activation/run onto {@link DshSpawnResult}.
 *
 * `result` is a promise on one harness generation and a plain object on another; the caller resolves
 * it first and this function only projects, so an absent answer reads as an empty report.
 * @param settled - the host's own settled answer, of unknown shape.
 * @returns the normalized report every consumer already reads.
 */
function normalizeSpawnResult(settled: unknown): DshSpawnResult {
  /** The host answer as the three fields every generation carries. */
  const value = (settled ?? {}) as { output?: unknown; structured?: unknown; stopReason?: unknown }
  return {
    output: textOfOutput(value.output),
    structured: value.structured,
    stopReason: typeof value.stopReason === "string" ? value.stopReason : null,
  }
}

/**
 * Wrap one STARTED activation (or retired run) in the non-blocking {@link DshAsyncAgent}.
 *
 * The dispose is armed on the settle path, not before it: `result` has settled by then, so teardown
 * can no longer change the report, and a failed teardown is swallowed by `releaseActivation`. The
 * interrupt targets this child's session id only (the SAME seam `interruptAgent` delegates to) and
 * is idempotent; it presents the SPAWNING parent as the `ancestor` authority — the form the host
 * validates for an ancestor lineage — and falls back to the handle's own `abort()` when the seam is
 * absent, reports no child id, or REJECTS the interrupt, so a refused call never leaves the child
 * running.
 * @param raw - the activation/run handle the host returned.
 * @param subagents - the subagent service THIS call resolved, used for the interrupt seam.
 * @param parent - the parent Agent the spawn was authorized by (`spec.parent`), i.e. the interrupt authority.
 * @returns the handle the caller supervises.
 */
function activationHandleOf(raw: any, subagents: any, parent: unknown): DshAsyncAgent {
  /** The child's session id: `childId` on 0.2.1+, `id` on the retired run, empty when unreported. */
  const id = typeof raw?.childId === "string" ? raw.childId : typeof raw?.id === "string" ? raw.id : ""
  /** Whether the activation was already released (the settle path releases exactly once). */
  let disposed = false
  /** Whether this handle already asked the host to interrupt (the call is idempotent). */
  let interrupted = false
  /** Release the activation exactly once, best-effort. */
  const disposeOnce = async (): Promise<void> => {
    if (disposed) return
    disposed = true
    await releaseActivation(raw)
  }
  /** The normalized report; teardown runs first on BOTH settle paths. */
  const result: Promise<DshSpawnResult> = Promise.resolve(raw?.result).then(
    async (settled: unknown): Promise<DshSpawnResult> => {
      await disposeOnce()
      return normalizeSpawnResult(settled)
    },
    async (error: unknown): Promise<never> => {
      await disposeOnce()
      throw error
    },
  )
  return {
    id,
    result,
    /** Cancel exactly this child through the harness interrupt seam; idempotent and best-effort. */
    interrupt(): void {
      if (interrupted) return
      interrupted = true
      /** Abort the raw handle when it offers one — the fallback for every refused interrupt. */
      const abortRaw = (): void => {
        try {
          if (typeof raw?.abort === "function") raw.abort()
        } catch {
          // Best-effort: the handoff on disk is the durable notification even when nothing can stop
          // the child.
        }
      }
      try {
        // The id guard is what keeps this from ever reaching the parent: a handle with no id has no
        // child to interrupt.
        if (id !== "" && typeof subagents?.interrupt === "function") {
          // The SPAWNING parent is the ancestor authority this seam validates — the same
          // `{kind:"ancestor", agent:<caller>}` form the team executor sends, never a bare reason.
          /** The host's answer; a promise on an async generation, otherwise the call's own result. */
          const outcome = subagents.interrupt.call(subagents, id, { kind: "ancestor", agent: parent })
          // An ASYNC rejection is a failed interrupt too: fall back to the raw abort instead of
          // leaving the child running behind an unhandled rejection.
          if (outcome !== null && typeof outcome === "object" && typeof (outcome as { then?: unknown }).then === "function") {
            void Promise.resolve(outcome).catch(abortRaw)
          }
        } else {
          abortRaw()
        }
      } catch {
        // A REFUSED interrupt must not take the supervisor down, but it also must not leave the child
        // running: fall back to the handle's own abort when it has one.
        abortRaw()
      }
    },
  }
}

/** The members that can raise a durable child, NEWEST generation first. */
const CONTINUABLE_START_MEMBERS = ["startActivation", "startContinuable"] as const

/**
 * Whether {@link DshAdapter.spawnAgent} can start a local child on this generation.
 *
 * The ONE-TRUE predicate behind both the call path and `capabilities().subagentsSpawn`: 0.2.1-rc.2
 * removed `start()` and starts through `startActivation`, while an older host has only `start`. The
 * capability flag used to check `start` alone and therefore reported FALSE on the harness this bundle
 * now targets, contradicting the code that actually spawned.
 * @param subagents - the subagent service, or `undefined` when the composition has none.
 * @returns true when a local spawn has a callable member.
 */
function hasOneShotSpawn(subagents: any): boolean {
  return typeof subagents?.startActivation === "function" || typeof subagents?.start === "function"
}

/**
 * Whether this `ctx.subagents` service can deliver a message to a durable child.
 *
 * The ONE-TRUE predicate behind BOTH the native executor's `send` and
 * `capabilities().subagentsSendMessage` (A1 item 4): the seam used to be probed inline at the call
 * site with no flag, so a pre-flight could not see the capability the delivery needs.
 * @param subagents - the subagent service, or `undefined` when the composition has none.
 * @returns true when `sendMessage` is callable.
 */
function hasSubagentSendMessage(subagents: any): boolean {
  return typeof subagents?.sendMessage === "function"
}

/**
 * Which durable-child member this `ctx.subagents` service exposes.
 *
 * Probed newest-first, so a 0.2.1 host never reports the retired member and the answer is also
 * the diagnostic a boot line needs when a future harness renames the seam again.
 * @param subagents - the subagent service, or `undefined` when the composition has none.
 * @returns the member name to call, or `undefined` when this build can raise no durable child.
 */
function continuableStartMember(subagents: any): (typeof CONTINUABLE_START_MEMBERS)[number] | undefined {
  for (const member of CONTINUABLE_START_MEMBERS) if (typeof subagents?.[member] === "function") return member
  return undefined
}

/**
 * The official Agent Teams surface, probed ONCE and shared by every team method (D6b).
 *
 * 0.2.2-rc.2 kept the shared task board and REMOVED the roster/mailbox/spawn API; 0.2.2-rc.1 has
 * both halves and no enable switch. The probe is total and never throws: a non-object, a partial
 * stub or a missing service all answer the field-level truth, so a caller gates on
 * `capabilities()` BEFORE a call instead of discovering a `typeof` at the call site.
 * @param service the raw `ctx.get("agentTeams")` value; any value is accepted.
 * @returns one boolean per part of the surface.
 */
function teamServiceSurfaceOf(service: unknown): DshTeamServiceSurface {
  /** The service as a method bag; a non-object carries none of the seams. */
  const bag = (service ?? undefined) as Record<string, unknown> | undefined
  /** Whether one method name is callable on that bag; a throwing getter is a MISS, never a throw. */
  const has = (method: string): boolean => {
    try {
      return bag !== undefined && bag !== null && typeof bag[method] === "function"
    } catch {
      return false
    }
  }
  /** The mailbox halves, kept apart so a half-present service reports honestly. */
  const send = has("sendMessage")
  /** The wait half. */
  const wait = has("waitForChange")
  /** Whether the service answered at all. */
  const present = bag !== undefined && bag !== null
  return {
    present,
    identity: has("tryMembership"),
    roster: has("listMembers"),
    taskBoard: TEAM_TASK_METHODS.every((method: string): boolean => has(method)),
    createTask: has("createTask"),
    getTask: has("getTask"),
    listTasks: has("listTasks"),
    updateTask: has("updateTask"),
    send,
    wait,
    spawn: has("spawnTeammate"),
    interrupt: has("interrupt"),
    enableSwitch: has("isEnabled") && has("setEnabled"),
    messaging: send && wait,
  }
}

/**
 * The official executor seams a mounted team service is MISSING; empty means it can execute the roster.
 * D6's quartet, derived from the SAME predicate every other team method reads.
 * @param surface the probed surface.
 * @returns the missing method names, in the frozen probe order.
 */
function missingOfficialExecutorMethods(surface: DshTeamServiceSurface): string[] {
  /** The missing names, in the order the executor needs them. */
  const missing: string[] = []
  if (!surface.spawn) missing.push("spawnTeammate")
  if (!surface.send) missing.push("sendMessage")
  if (!surface.interrupt) missing.push("interrupt")
  if (!surface.wait) missing.push("waitForChange")
  return missing
}

/**
 * Whether the mounted service can EXECUTE the team roster (D6's four seams), not merely exist.
 * @param surface the probed surface.
 * @returns true only when every executor seam is callable.
 */
function officialTeamExecutable(surface: DshTeamServiceSurface): boolean {
  return missingOfficialExecutorMethods(surface).length === 0
}

/** The host-generation token one degraded answer carries, derived from the surface alone. */
function teamGenerationOf(surface: DshTeamServiceSurface): DshTeamUnsupported["generation"] {
  if (!surface.present) return "absent"
  // rc.2's exact shape: the board and the enable switch, none of the executor/roster halves.
  if (surface.taskBoard && !surface.identity && !surface.roster && !surface.send && !surface.wait && !surface.spawn && !surface.interrupt) return "task-board-only"
  return "partial"
}

/** The ONE actionable sentence per missing capability: the supported path, not just the loss. */
const TEAM_UNSUPPORTED_GUIDANCE: Readonly<Record<DshTeamSurfaceName, string>> = {
  identity: "teamMembership() answers from the NATIVE executor's handle map, or undefined when that backend does not know the agent; gate on capabilities().teamRoster",
  roster: "roster reads answer [] with an `unsupported` marker; gate on capabilities().teamRoster, or use the NATIVE team executor (mpd's default) for member identity",
  "task-board": "board reads answer an empty result with an `unsupported` marker; gate on capabilities().teamTasks",
  send: "teamSendMessage() answers status `unsupported` and nothing is queued; gate on capabilities().teamMessaging",
  wait: "teamWaitForChange() answers `timedOut: true` immediately; gate on capabilities().teamWait",
  spawn: "teamSpawnTeammate() answers an empty member row; gate on capabilities().teamSpawn or use teamExecutor()",
  interrupt: "teamInterrupt() answers `inactive`; gate on capabilities().teamInterrupt or use teamExecutor()",
  "enable-switch": "teamEnabled() answers undefined (UNKNOWN) and setTeamEnabled() is a no-op returning undefined; gate on capabilities().teamEnableSwitch",
}

/** Capabilities whose degradation has already been reported (ONE line per process, per capability). */
const reportedTeamCapabilities = new Set<string>()

/**
 * The STRUCTURED answer for one missing capability, plus its ONE-per-process log line.
 * @param capability the missing surface part.
 * @param surface the probed surface.
 * @returns the marker a degraded answer carries.
 */
function unsupportedTeamAnswer(capability: DshTeamSurfaceName, surface: DshTeamServiceSurface): DshTeamUnsupported {
  /** The host generation this decision was made on. */
  const generation = teamGenerationOf(surface)
  /** The generation spoken in the sentence, so the reason reads without the enum. */
  const where = generation === "task-board-only"
    ? "0.2.2-rc.2 removed the roster/mailbox/spawn API (the service is task-board only)"
    : generation === "absent"
      ? "no agentTeams service is mounted in this composition"
      : "this host exposes only part of the official team surface"
  /** The marker's one-sentence reason: missing part, generation, supported path. */
  const reason = "the " + capability + " part of the official team surface is unavailable: " + where + " — " + TEAM_UNSUPPORTED_GUIDANCE[capability]
  if (!reportedTeamCapabilities.has(capability)) {
    reportedTeamCapabilities.add(capability)
    rowLogLine("mpd-dsh-adapter", "mpd-dsh-adapter: " + reason)
  }
  return { unsupported: true, capability, generation, reason }
}

/**
 * An empty team-row array carrying the degraded marker on a non-enumerable property.
 * @param capability the missing surface part.
 * @param surface the probed surface.
 * @returns `[]` a consumer can iterate exactly as before, whose `unsupported` names the loss.
 */
function markedTeamRows<T>(capability: DshTeamSurfaceName, surface: DshTeamServiceSurface): DshTeamMarkedArray<T> {
  /** The empty rows, carrying the marker beside their indices. */
  const rows: T[] = []
  Object.defineProperty(rows, "unsupported", { value: unsupportedTeamAnswer(capability, surface), enumerable: false, configurable: false, writable: false })
  return rows as DshTeamMarkedArray<T>
}


/** Whether the mounted-but-not-executable official service has already been reported (ONE line per process). */
let officialExecutorFallbackReported = false

/**
 * Report — ONCE per process — that the mounted official service cannot execute the roster.
 *
 * The line names the missing seams AND the fallback, because the operator-visible symptom otherwise
 * reads as "the official override did nothing": `MPD_DSH_TEAM_EXECUTOR=official` on 0.2.2-rc.2 is
 * honoured only when the mounted service can serve, and this is the record of why it could not.
 * @param missing the executor seams the mounted service lacks, in probe order.
 */
function reportOfficialExecutorFallback(missing: readonly string[]): void {
  if (officialExecutorFallbackReported) return
  officialExecutorFallbackReported = true
  rowLogLine("mpd-dsh-adapter", "mpd-dsh-adapter: the mounted agentTeams service cannot execute the team roster (missing " + missing.join(", ") + ") — teamExecutor() falls through to the NATIVE backend. 0.2.2-rc.2's service is TASK-BOARD ONLY: the roster/mailbox API was removed, so presence is not servability")
}

/**
 * Build ONE activation spec that BOTH harness generations of `startActivation` accept.
 *
 * 0.2.2-rc.1 declares `SubagentActivationSpec` NESTED — `{ provider, label, request:
 * SubagentStartRequest, signal, delivery }` — and reads `spec.request.parent`; 0.2.2-rc.2
 * (and rc.3, byte-identical there) declares it FLAT — `extends Omit<SubagentStartRequest,
 * "label" | "signal">` — and reads `spec.parent`, so an rc.1-only spec throws
 * `Cannot read properties of undefined (reading 'id')` on rc.2+. Carrying BOTH spellings is the
 * compatibility fix, measured against the real runtimes (`.qa-tmp/rel-diag/probe-dual-spec.log`):
 * rc.1 resolves through the `request` mirror, rc.2+ resolve through the flat fields, and rc.3's
 * `SubagentManager.startLocal` selects named fields only, so the extra `request` key never
 * reaches the provider.
 * @param head - the spec fields outside the start request: provider, label, signal, delivery.
 * @param request - the `SubagentStartRequest` fields, mirrored under `request` for 0.2.2-rc.1.
 * @returns the head fields, the flat request fields and their `request` mirror.
 */
function dualShapeActivationSpec(head: Record<string, unknown>, request: Record<string, unknown>): Record<string, unknown> {
  return { ...head, ...request, request }
}

/**
 * Raise one durable child on whichever generation this host exposes.
 *
 * `startActivation` receives `delivery: "parent"` because 0.2.1 requires the field and this is
 * what BOTH canonical callers in the harness pass for a model-visible child
 * (`dsh-experimental-agent-team`'s teammate spawn and `dsh-tool-subagent`). The retired member
 * never had that field, so it is handed the caller's spec untouched.
 * @param subagents - the subagent service resolved for THIS call, never a cached one.
 * @param spec - the activation spec minus `delivery`, which this function owns.
 * @param action - the caller's own phrasing of what could not happen, used in the failure.
 * @returns the service's own activation answer, unprojected by this adapter.
 */
async function startContinuableChild(subagents: any, spec: Record<string, unknown>, action: string): Promise<any> {
  /** The member this host actually exports. */
  const member = continuableStartMember(subagents)
  if (member === undefined) {
    throw new Error(`mpd-dsh-adapter: the harness subagents service exposes neither startActivation() nor startContinuable() — ${action}`)
  }
  /** The argument for that member: 0.2.1+ needs the delivery policy, the retired one rejects none of it. */
  const argument = member === "startActivation" ? { ...spec, delivery: "parent" } : spec
  return subagents[member].call(subagents, argument)
}

/**
 * Release ONE activation the harness handed back — the teardown used by BOTH the one-shot consult and a
 * team raise that could not be recorded.
 *
 * `activation.result` has already settled when this runs, so the report is captured and a failed
 * teardown can no longer change it. The 0.2.1 handle documents `dispose()` as cancelling that exact
 * activation and waiting for its descendants and their cleanup, and as REJECTING on a teardown
 * failure — which is why the answer is swallowed here rather than surfaced: a consult that produced
 * its report is not a failed consult, and cleanup is not the caller's answer. A handle with no
 * `dispose` (the retired generation, a stub) is a no-op, and the call happens exactly once.
 *
 * The bound this does NOT claim: the harness child catalog is append-only, so the settled child may
 * stay listed `inactive` and is technically cold-resumable. The CONTRACT is one-shot regardless.
 * @param activation - the handle `startActivation` returned, read for its `dispose` member only.
 */
async function releaseActivation(activation: unknown): Promise<void> {
  /** The handle's own teardown member; only a callable may be invoked. */
  const dispose = (activation as { dispose?: unknown } | undefined)?.dispose
  if (typeof dispose !== "function") return
  try {
    // Awaited so the release is complete when the consult returns; the settled report is untouched.
    await (dispose as () => unknown).call(activation)
  } catch {
    /* Best effort: the report already settled, and a teardown failure must never become the answer. */
  }
}

/**
 * Retired start-request fields already reported, so the per-spawn warning is said ONCE per field
 * per process instead of on every role spawn.
 */
const REPORTED_RETIRED_SPAWN_FIELDS = new Set<"persona" | "toolFilter">()

/**
 * Say OUT LOUD that a retired start-request field is being dropped on the 0.2.1 arm.
 *
 * 0.2.1-rc.2 removed `persona` and `toolFilter` from `SubagentStartRequest`, and in-repo callers
 * still pass `persona` (`mpd-roles-plugin`, `mpd-workmate-plugin`). Dropping it silently would
 * cost a roster member its persona with nobody noticing, which is the one failure mode this
 * repository forbids; the spawn still proceeds, because refusing would cost the whole call.
 * @param spec - the caller's spawn spec, inspected for the retired fields only.
 */
function warnRetiredSpawnFields(spec: DshSpawnSpec): void {
  for (const field of ["persona", "toolFilter"] as const) {
    if (spec[field] === undefined || REPORTED_RETIRED_SPAWN_FIELDS.has(field)) continue
    REPORTED_RETIRED_SPAWN_FIELDS.add(field)
    try {
      rowLogLine("mpd-dsh-adapter", `mpd-dsh-adapter: spawnAgent was given "${field}", which harness 0.2.1-rc.2 removed from the start request — it is NOT forwarded, so the child runs without it (the selected preset owns persona and tool composition now)`)
    } catch {
      // A missing log seam must never be the reason a spawn fails.
    }
  }
}

/**
 * Project a subagent result's final output onto the plain string {@link DshSpawnResult} carries.
 *
 * 0.2.1 returns the child's assistant blocks (`SubagentResult.output: readonly ContentBlock[]`),
 * while an older host returned the flattened string, so both shapes are accepted and only `text`
 * blocks contribute — an image or reasoning block is not this field's contract.
 * @param output - the runtime's own `result.output`, of either generation.
 * @returns the child's final text, or the empty string when it produced none.
 */
function textOfOutput(output: unknown): string {
  if (typeof output === "string") return output
  if (!Array.isArray(output)) return ""
  /** The text blocks, in the order the child produced them. */
  const parts: string[] = []
  for (const block of output) {
    /** One content block, read defensively: a stub answer may carry anything. */
    const candidate = block as { type?: unknown; text?: unknown } | undefined
    if (candidate?.type === "text" && typeof candidate.text === "string") parts.push(candidate.text)
  }
  return parts.join("")
}

/**
 * Narrow one harness question item onto {@link DshQuestionItem}, or `undefined` when it is not
 * question-shaped.
 *
 * Only the fields this bundle forwards are read: the harness item also carries `detail` and
 * `intent`, which are presentation hints for a capable UI and deliberately NOT forwarded (a
 * consumer that received them would be reading harness vocabulary). The narrowing keeps a
 * question's `header`/`multiSelect` only when they are present, so absence stays absence.
 * @param raw - the harness item, read as `unknown` so no harness type is imported.
 * @returns the narrowed item, or undefined when it carries no usable id/question pair.
 */
function questionItemOf(raw: unknown): DshQuestionItem | undefined {
  if (raw === null || typeof raw !== "object") return undefined
  /** The item's own fields, read defensively: a service double may answer anything. */
  const fields = raw as { id?: unknown; question?: unknown; header?: unknown; options?: unknown; multiSelect?: unknown }
  if (typeof fields.id !== "string" || typeof fields.question !== "string") return undefined
  /** The option list, present only when the harness sent an array. */
  const options = questionOptionsOf(fields.options)
  return {
    id: fields.id,
    question: fields.question,
    ...(typeof fields.header === "string" ? { header: fields.header } : {}),
    ...(options === undefined ? {} : { options }),
    ...(typeof fields.multiSelect === "boolean" ? { multiSelect: fields.multiSelect } : {}),
  }
}

/**
 * Narrow a harness option list, keeping each option's `label` and optional `description`.
 * @param raw - the harness `options` field, read as `unknown`.
 * @returns the narrowed options, or undefined when the field is not an array — absence is not an
 *   empty list, because a question with no options expects free text.
 */
function questionOptionsOf(raw: unknown): DshQuestionOption[] | undefined {
  if (!Array.isArray(raw)) return undefined
  /** The options that carry a usable label, in the harness's own order. */
  const options: DshQuestionOption[] = []
  for (const entry of raw) {
    if (entry === null || typeof entry !== "object") continue
    /** One option's fields, read defensively. */
    const fields = entry as { label?: unknown; description?: unknown }
    if (typeof fields.label !== "string") continue
    options.push({
      label: fields.label,
      ...(typeof fields.description === "string" ? { description: fields.description } : {}),
    })
  }
  return options
}

/**
 * Narrow a harness question array, dropping entries that are not question-shaped.
 * @param raw - the request's `questions` field, read as `unknown`.
 * @returns the narrowed questions, in ask order; a non-array reports no questions.
 */
function questionItemsOf(raw: unknown): DshQuestionItem[] {
  if (!Array.isArray(raw)) return []
  /** The questions that passed the item narrowing, in ask order. */
  const items: DshQuestionItem[] = []
  for (const entry of raw) {
    /** One narrowed item, or undefined when the entry is not question-shaped. */
    const item = questionItemOf(entry)
    if (item !== undefined) items.push(item)
  }
  return items
}

/**
 * Narrow the harness answer batch (`{answers:[{id,selected,custom?}]}`) onto plain answers.
 *
 * `custom` is kept ONLY when defined, so an absent free-text answer stays absent instead of
 * becoming an empty string a UI would render as a blank "Other" row. A `selected` entry that is
 * not a string is dropped, because answers are matched by label and a non-label can never match.
 * @param raw - the harness answer object, read as `unknown`.
 * @returns one entry per answer that carries a string id; a malformed batch yields [].
 */
function questionAnswersOf(raw: unknown): DshQuestionAnswer[] {
  if (raw === null || typeof raw !== "object") return []
  /** The batch's own `answers` field, kept only when it is an array. */
  const items = (raw as { answers?: unknown }).answers
  if (!Array.isArray(items)) return []
  /** The answers that carry a usable id, in the harness's own order. */
  const answers: DshQuestionAnswer[] = []
  for (const entry of items) {
    if (entry === null || typeof entry !== "object") continue
    /** One answer's fields, read defensively. */
    const fields = entry as { id?: unknown; selected?: unknown; custom?: unknown }
    if (typeof fields.id !== "string") continue
    /** The selected labels, keeping only the strings a caller can match. */
    const selected = Array.isArray(fields.selected)
      ? fields.selected.filter((label: unknown): label is string => typeof label === "string")
      : []
    answers.push({
      id: fields.id,
      selected,
      ...(typeof fields.custom === "string" ? { custom: fields.custom } : {}),
    })
  }
  return answers
}

/**
 * Read the harness error's stable `code` (e.g. `NO_PROVIDER`) when it carries one.
 *
 * The harness's `UserQuestionError` extends `HarnessError`, which puts `code` on the instance; the
 * adapter copies it so a caller can branch on the taxonomy without importing the harness class.
 * @param error - the rejection, read as `unknown`.
 * @returns the code string, or undefined when the error carries none.
 */
function errorCodeOf(error: unknown): string | undefined {
  if (error === null || typeof error !== "object") return undefined
  /** The error's own `code` field, kept only when it is a non-empty string. */
  const code = (error as { code?: unknown }).code
  return typeof code === "string" && code.length > 0 ? code : undefined
}

/**
 * The message an unknown rejection carries, or its string form when it is not an object.
 * @param error - the rejection, read as `unknown`.
 * @returns a human message; never throws, and falls back to the value's own string form.
 */
function errorTextOf(error: unknown): string {
  if (error !== null && typeof error === "object") {
    /** The rejection's own `message` field, when it is a non-empty string. */
    const message = (error as { message?: unknown }).message
    if (typeof message === "string" && message.length > 0) return message
  }
  return String(error)
}

/**
 * The request's cancellation lifetime, forwarded as-is.
 *
 * A structural guard instead of `instanceof AbortSignal`: the harness request is read as `unknown`
 * here (no harness type may leak), and the field IS the harness's own AbortSignal — the only thing
 * left to establish is that it is an object-shaped signal. The cast projects from `unknown`; it
 * does not re-interpret the value.
 * @param raw - the request's `signal` field.
 * @returns the signal, or undefined when the field is absent or not signal-shaped.
 */
function abortSignalOf(raw: unknown): AbortSignal | undefined {
  return raw !== null && typeof raw === "object" && typeof (raw as { aborted?: unknown }).aborted === "boolean"
    ? raw as AbortSignal
    : undefined
}

/**
 * The live session id a harness user-questions request belongs to.
 *
 * The harness request carries the owner `Agent` (`agent?: Agent`), whose `id` IS the shared
 * session id (`dsh-agent` `types.d.ts`: `readonly id: SessionId`). Read structurally so no harness
 * type is imported; a request with no agent, or an agent without a string id, reports `undefined`
 * rather than a guess.
 * @param raw - the request's `agent` field.
 * @returns the session id, or undefined when it is not plainly available.
 */
function requestSessionIdOf(raw: unknown): string | undefined {
  if (raw === null || typeof raw !== "object") return undefined
  /** The agent's own id field, kept only when it is a non-empty string. */
  const id = (raw as { id?: unknown }).id
  return typeof id === "string" && id.length > 0 ? id : undefined
}

/**
 * Narrow a harness user-questions request onto {@link DshUserQuestionRequest}.
 *
 * Only what this bundle forwards is read: the questions, the owner session (from the harness
 * request's `agent` scope) and the cancellation signal. The request's `wait` field is a Client-card
 * hint the relay never needs, so it is dropped rather than smuggled through as `unknown`.
 * @param raw - the harness request, read as `unknown`.
 * @returns the narrowed request; a malformed field degrades to its empty form, never a throw.
 */
function userQuestionRequestOf(raw: unknown): DshUserQuestionRequest {
  /** The request's own fields, read defensively: a service double may dispatch anything. */
  const fields = raw !== null && typeof raw === "object"
    ? raw as { questions?: unknown; agent?: unknown; signal?: unknown }
    : undefined
  /** The owner session id, when the request's agent scope names one. */
  const sessionId = requestSessionIdOf(fields?.agent)
  /** The cancellation lifetime, forwarded only when the field is signal-shaped. */
  const signal = abortSignalOf(fields?.signal)
  return {
    questions: questionItemsOf(fields?.questions),
    ...(sessionId === undefined ? {} : { sessionId }),
    ...(signal === undefined ? {} : { signal }),
  }
}

/** Build one adapter over a cordis ctx; every seam is probed lazily, so construction never throws. */
export function createDshAdapter(ctx: any, config: { defaultTimeoutMs?: number } = {}): DshAdapter {
  /** The row's configured `executeTool` timeout, or the module default. */
  const defaultTimeoutMs = config.defaultTimeoutMs ?? DEFAULT_TOOL_TIMEOUT_MS
  // Cordis exposes a service through ctx.get(name) and as a ctx property; unit
  // test doubles often provide only one of the two, so try both. Reading an
  // uninjected service as a property THROWS in Cordis ("cannot get property
  // without inject"), which is why this row stays inject-free and every probe
  // is contained here.
  /**
   * THE SCOPED `settings` SERVICE the deferred inject proved, or `undefined`.
   *
   * MEASURED (docker/ui, 2026-09-27): the TUI's MPD settings section rendered
   * `[命名空间未注册]` with every one of its 25 knobs reading `（未设置）`, and BOTH surfaces logged
   * `[mpd-config] settings bridge: could not register the "mpd" namespace (settings service is
   * unavailable)`. The inject had fired — so a `settings` service EXISTS — but `service("settings")`
   * reads the adapter's ROOT ctx, and Cordis resolves a service through the FIBER that provides it,
   * so a service living below the root is invisible there. The inject hands us the scoped ctx that
   * CAN see it; remembering it is what makes the two halves agree.
   */
  let scopedSettings: any
  /** The settings service, preferring the one an inject proved over a root read. */
  const settingsService = (): any => scopedSettings ?? service("settings")
  /** Resolve a harness service: `ctx.get(name)` first, then the ctx property form. */
  const service = (serviceName: string): any => {
    if (typeof ctx?.get === "function") {
      try {
        /** The `ctx.get` answer, preferred because an uninjected property read THROWS in cordis. */
        const viaGet = ctx.get(serviceName)
        if (viaGet !== undefined && viaGet !== null) return viaGet
      } catch { /* fall through to the property form */ }
    }
    try { return ctx?.[serviceName] } catch { return undefined }
  }

  /**
   * THE SCOPED `dshGo` BRIDGE the deferred inject proved, or `undefined`.
   *
   * WHY A DEFERRED INJECT (R11, 2026-11-07): the DSH Go native-plugin standard binds the host half
   * with `ctx.inject(['dshGo'], …)` — `'dshGo?'` is not cordis syntax and a top-level `inject`
   * entry would keep a bridgeless host from starting the row at all. The bundle's own rows stay
   * seam-only (AGENTS.md §6), so the ONE sanctioned contact file registers the binding: the
   * INJECTED scope is what proves the service reachable (the T4-INERT-1 lesson the TUI adapter
   * measured — a root probe can answer nothing for a service provided in another fiber), and the
   * lazy root probe stays the fallback for a ctx that has no inject seam.
   */
  let scopedDshGo: any
  /**
   * The DSH Go bridge, preferring the one the deferred inject proved over a root read.
   *
   * The scoped slot is per ACTIVATION: cordis unloads and re-runs the inject body whenever the
   * required service changes, so each run binds the bridge IT probed and clears only that binding
   * (see {@link bindDshGoBridge}), and a cached predecessor never outlives its own activation.
   */
  const dshGoService = (): any => scopedDshGo ?? service("dshGo")

  /**
   * The `dshGo` late-bind subscribers that registered through {@link DshAdapter.onServiceBound}.
   *
   * WHY THE ADAPTER OWNS THIS SET: the standard's binding is the deferred inject, so the callback
   * that PROVES the service is the authoritative wake-up. The raw `internal/service` bus stays as
   * the other path (an older harness, or a rebind), and a subscriber can be woken by both — every
   * consumer's attempt is idempotent, so a duplicate wake costs nothing, while a bus event that
   * arrives before the inject resolved would otherwise leave the surface absent forever.
   */
  const dshGoBoundCallbacks = new Set<(name: string) => void>()

  /**
   * Wake every `dshGo` late-bind subscriber this adapter registered.
   *
   * One throwing consumer must never stop the others from publishing their surface.
   * @returns nothing.
   */
  const notifyDshGoBound = (): void => {
    for (const callback of [...dshGoBoundCallbacks]) {
      try {
        callback("dshGo")
      } catch {
        /* one consumer's failure must not silence the seam's other subscribers */
      }
    }
  }

  /**
   * Register THE one deferred `ctx.inject(["dshGo"], …)` binding for this adapter.
   *
   * A host that is not the DSH Go app never fires the callback, so nothing is registered, nothing
   * polls and no line is written. An inject call that throws, or a callback whose scoped ctx
   * answers neither form, leaves `scopedDshGo` undefined: the seams then read the root probe,
   * which is exactly the bridgeless/older path, so a construction can never fail over a seam.
   *
   * EACH FIRING BINDS ITS OWN BRIDGE (review finding A, PR #103). cordis treats the callback as a
   * plugin body: it is UNLOADED and RE-RUN whenever a required service changes, so a `dshGo`
   * reload/re-inject reaches here a second time. Probing behind an "already bound" early return
   * would keep the seams pointing at the retired service, so every firing probes afresh and the
   * disposer it returns clears the slot ONLY while it still holds the bridge that firing bound —
   * an unload that lands after a newer binding must never clobber it.
   * @returns nothing; {@link scopedDshGo} carries the result.
   */
  const bindDshGoBridge = (): void => {
    if (typeof ctx?.inject !== "function") return
    try {
      ctx.inject(["dshGo"], (scoped: any) => {
        /**
         * The bridge THIS firing proved, held in a local so the cleanup below can recognise its own
         * binding; it is published to {@link scopedDshGo} only after both probe forms are tried.
         */
        let bound: any
        // The property read THROWS on a cordis ctx that did not declare the service, so both forms
        // are probed in their own guards — the same shape `whenSettingsAvailable` uses.
        try {
          bound = scoped?.dshGo
        } catch { /* fall through to the ctx.get form */ }
        if (bound === undefined || bound === null) {
          try {
            bound = typeof scoped?.get === "function" ? scoped.get("dshGo", false) : undefined
          } catch { /* the scoped ctx answers neither form */ }
        }
        // A callback that fired but yielded no service leaves the root probe in charge: nothing is
        // bound and nothing is registered, so a bridgeless host still writes no line of its own.
        if (bound === undefined || bound === null) return
        // Publish the FRESH bridge, replacing whatever a previous firing left behind.
        scopedDshGo = bound
        notifyDshGoBound()
        return () => {
          // Clear this firing's binding, never a newer one: the slot is shared by every activation.
          if (scopedDshGo === bound) scopedDshGo = undefined
        }
      })
    } catch {
      // An unusable inject seam leaves the lazy root probe in charge; a bridgeless host stays absent.
    }
  }
  bindDshGoBridge()

  /**
   * The LIVE `mpdConfig` agent-route resolver, or `undefined` when the composition mounts no config row.
   *
   * WHY THE ADAPTER ROW CAN READ IT (measured, this wave): `mpd-config` provides `mpdConfig`
   * unconditionally in its own `apply`, the two rows are siblings in the same host patch layer,
   * and cordis 4.0.4 gives every plugin ctx the root `ReflectService` store (`ctx.extend` is
   * prototype inheritance), so `ctx.get` sees a sibling's provide regardless of row ORDER. The
   * lookup happens per SPAWN, never at apply time, so a config row that mounts after this one is
   * still seen — and a composition that has none answers `undefined`, which is exactly the
   * `no-config-service` outcome rather than a boot failure.
   *
   * THE READ IS TOTAL AND TYPED (contract §2): `agentRouteResolutionOf` is the ONE method, and an
   * answer without the union's `ok` marker is treated as NO answer — never as a route — so a foreign
   * or half-present service degrades to inheritance instead of moving a teammate onto a guess.
   * @param workspace - the approving agent's workspace, independent of the child's working directory.
   * @returns the total agent-route read the spawn passes to {@link resolveTeamMemberRoute}, or undefined.
   */
  const configAgentRouteResolver = (workspace: string): ((member: string) => unknown) | undefined => {
    /** The live config service, read per call so a late-mounted row is still seen. */
    const config = service("mpdConfig") as { agentRouteResolutionOf?: unknown } | undefined
    if (config === undefined || config === null) return undefined
    if (typeof config.agentRouteResolutionOf !== "function") return undefined
    return (member: string): unknown => {
      try {
        /** The service's total answer, trusted only when it carries the union's `ok` marker. */
        const answer = (config.agentRouteResolutionOf as (m: string, root: string) => unknown).call(config, member, workspace)
        return answer !== null && typeof answer === "object" && typeof (answer as { ok?: unknown }).ok === "boolean" ? answer : undefined
      } catch {
        // A service that throws on the typed read answers NOTHING; the spawn inherits, never fails.
        return undefined
      }
    }
  }

  /** The service, or a THROW naming the exact action that could not happen. */
  function requireService(serviceName: string, needed: string): any {
    /** The resolved service, rejected when it is nullish. */
    const found = service(serviceName)
    if (found === undefined || found === null) {
      throw new Error(`mpd-dsh-adapter: harness service "${serviceName}" is unavailable — ${needed}`)
    }
    return found
  }

  // The workspace plane forwards to the ONE module-level resolution below; the
  // instance form exists so plugins with a ctx still go through the adapter surface.
  const workspaceRoot = (exec?: DshToolExec): string => workspaceRootOf(exec)
  /** The union of live session workspaces, read through the registry at call time. */
  const workspaceRootsAll = (): string[] => workspaceRootsOf(service("agents"))
  /** One live session's workspace, or undefined when the registry does not know it. */
  const workspaceRootForSession = (sessionId: string): string | undefined => {
    try {
      return workspaceRootForSessionOf(service("agents"), sessionId)
    } catch {
      // A composition with no agent registry simply cannot resolve a session; the caller falls back.
      return undefined
    }
  }

  /** The instance form of the module-level row logger: one implementation, two surfaces. */
  const rowLog = (name: string, line: string): void => rowLogLine(name, line)

  // ── live-session plane ────────────────────────────────────────────────────
  // `agents.list()` is the ONLY handle on a member's Agent: the durable team record
  // carries member NAMES and session IDs, not Agents, and a continuable member's Agent
  // lives in this process only while its session does.
  function liveAgents(): DshLiveAgent[] {
    /** The live-session registry, or undefined when this composition has none. */
    const agents = service("agents")
    if (agents === undefined || typeof agents.list !== "function") return []
    try {
      /** The registry's live Agent array, accepted only when it is an array. */
      const list = agents.list()
      return Array.isArray(list) ? list.filter((entry: any) => entry !== undefined && entry !== null) : []
    } catch { return [] }
  }

  /** One live Agent by id, from `agents.get` when present and the list scan otherwise. */
  function liveAgent(agentId: string): DshLiveAgent | undefined {
    /** The requested id, normalized so a non-string can never match a row. */
    const id = String(agentId ?? "")
    if (id === "") return undefined
    /** The live-session registry used for this lookup. */
    const agents = service("agents")
    if (agents !== undefined && typeof agents.get === "function") {
      try {
        /** The registry's own answer, preferred over the list scan. */
        const found = agents.get(id)
        if (found !== undefined && found !== null) return found as DshLiveAgent
      } catch { /* fall through to the list scan */ }
    }
    // A registry without get() (or one that does not know the id) still answers from
    // the live list, which is what the hinge experiment measured.
    return liveAgents().find((candidate) => candidate.id === id)
  }

  /**
   * One live Agent by id, from `agents.get` ONLY — the instance the host's own identity check compares.
   *
   * NO LIST SCAN AND NO FALLBACK, deliberately: `@deepseek-ai/dsh-subagent` refuses a spawn unless
   * `this.ctx.get("agents")?.get(spec.request.parent.id) === spec.request.parent`, so a handle the list
   * happens to carry is still refused when `get` does not answer it. Returning `undefined` there is the
   * signal a caller needs to refuse with its own reason (`reseed-parent-unavailable`) instead of
   * forwarding a handle the host will reject with UNAUTHORIZED.
   *
   * @param agentId - the live session/agent id; "" names nothing.
   * @returns the registry's own Agent instance, or undefined.
   */
  function liveAgentExact(agentId: string): DshLiveAgent | undefined {
    /** The requested id, normalized so a non-string can never match a row. */
    const id = String(agentId ?? "")
    if (id === "") return undefined
    /** The live-session registry; a composition without one cannot prove identity at all. */
    const agents = service("agents")
    if (agents === undefined || agents === null || typeof agents.get !== "function") return undefined
    try {
      /** The registry's own answer, never a rebuilt or scanned substitute. */
      const found = agents.get(id)
      return found === undefined || found === null ? undefined : found as DshLiveAgent
    } catch {
      return undefined
    }
  }

  /**
   * Per-agent compaction engines, memoized by Agent OBJECT.
   *
   * The engine must be the one that serves THIS agent's realm. The compact-hinge experiment measured
   * the host-plane `ctx.get("compaction")` and the member-scoped lookup returning objects that are NOT
   * the same (`sameObject: false`) while both report `name: "compaction"` — each realm has its own
   * BasicCompactionEngine, so driving a member with the host-plane instance would compact a different
   * realm's history. {@link engineOfLiveHandle} is the ONE resolver, so no call site can get the
   * precedence wrong on its own.
   *
   * The cache is keyed by the LIVE AGENT OBJECT, not by its id (S2): a `WeakMap` entry disappears
   * as soon as the registry stops holding that Agent, so a finished session can never hand out its
   * realm's engine and an id the host RECYCLES can never inherit a previous incarnation's engine.
   */
  const engineCache = new WeakMap<DshLiveAgent, unknown>()
  /**
   * The engine a PRESET-ISOLATED realm serves for one agent, read through the host's own door.
   *
   * WHY THE PRESET DOOR EXISTS AT ALL (measured, root cause of the 0.17.1 miss): dsh-tui 0.18.0
   * disables the host's root `compaction-basic` row (`- id: compaction-basic / disabled: true`) and
   * this bundle's `presets/mpd.patch.yml` mounts compaction inside a group carrying
   * `isolate: { compaction: true, toolResultPruner: true }`. A realm-isolated service is NOT reachable
   * by name from `agent.ctx.get("compaction")`; the host's door into that realm is
   * `agentPresets.serviceFor(agent, key)`, which is also what the installed TUI adapter reads
   * (`agentPresets.serviceFor(agent, key) ?? ctx.get(key)`).
   *
   * @param handle - the live Agent handle, read structurally.
   * @returns the realm's engine, or undefined when this composition serves none through presets.
   */
  function presetEngineOf(handle: DshLiveAgent): unknown {
    /** The host's preset roster; its absence means this composition has no isolate realm door. */
    const presets = service("agentPresets")
    if (presets === undefined || presets === null || typeof presets.serviceFor !== "function") return undefined
    try {
      /** The realm-scoped service the preset isolate serves this agent. */
      const engine = presets.serviceFor(handle, "compaction")
      return engine === undefined || engine === null ? undefined : engine
    } catch {
      // A roster that refuses this handle answers nothing; the agent-scope door below is still tried.
      return undefined
    }
  }
  /**
   * The engine ONE AGENT OBJECT's realm serves, memoized on that object.
   *
   * This is the shared body of both public seams: the ONLY difference between them is how the Agent is
   * obtained (by id from the registry, or handed over directly by an event payload). TWO DOORS, IN THIS
   * ORDER: the host's preset door (`agentPresets.serviceFor(agent, "compaction")`) first, because a
   * realm-isolated engine is invisible to the agent scope; then `agent.ctx.get("compaction")`, which is
   * what a composition that does NOT isolate compaction serves. Whichever answers is the member's own
   * realm, and the WeakMap key is the Agent OBJECT (never its id), so a recycled id cannot inherit a
   * previous incarnation's engine.
   *
   * @param agent - the live Agent handle, read structurally.
   * @returns the memoized engine, or undefined when NEITHER door carries one (never a fabricated engine).
   */
  function engineOfLiveHandle(agent: unknown): unknown {
    if (agent === undefined || agent === null || typeof agent !== "object") return undefined
    // The handle is opaque (an event payload or a host Agent); the fields read below are the two the
    // compact-hinge experiment measured, and anything else is treated as "no engine".
    /** The handle, narrowed to the shape the two door reads use. */
    const handle = agent as DshLiveAgent
    /** The memoized engine, returned only while THIS Agent object is the one asked about. */
    const cached = engineCache.get(handle)
    if (cached !== undefined) return cached
    /** The preset realm's engine, which only the host's roster door can reach. */
    const isolated = presetEngineOf(handle)
    if (isolated !== undefined) {
      engineCache.set(handle, isolated)
      return isolated
    }
    /** The Agent's own scoped context, the second door. */
    const scoped = handle.ctx
    if (scoped === undefined || scoped === null) return undefined
    /** The engine resolved from the agent's own scope, before it is memoized. */
    let engine: unknown
    try {
      engine = typeof (scoped as any).get === "function" ? (scoped as any).get("compaction") : undefined
    } catch {
      return undefined
    }
    if (engine === undefined || engine === null) return undefined
    engineCache.set(handle, engine)
    return engine
  }

  /** The member-scoped engine lookup described above: memoized per live Agent, re-read from the registry. */
  function compactionEngineForAgent(agentId: string): unknown {
    /** The requested agent id, normalized before the registry is asked. */
    const id = String(agentId ?? "")
    if (id === "") return undefined
    /** The live Agent whose own scope owns the engine; absent once its session ends. */
    const agent = liveAgent(id)
    if (agent === undefined || agent === null) return undefined
    return engineOfLiveHandle(agent)
  }

  /**
   * The engine of a LIVE HANDLE the caller already holds, read WITHOUT the registry.
   *
   * WHY THIS EXISTS (VEdit P0, defect D1): a member reaching its context checkpoint is often ALREADY
   * detached from `ctx.agents` by the time the `agent/turn-stopping` barrier runs, so the id-keyed lookup
   * above answers `no-engine` for a member whose own scope still serves a working engine. The event hands
   * the barrier the live Agent object; this seam resolves that object's engine directly, which is what
   * lets the barrier compact IN PLACE instead of fencing the member.
   *
   * It shares the memo and the validity checks of {@link compactionEngineForAgent}, so both seams can
   * never disagree about which realm owns an engine.
   *
   * @param agent - the live Agent handle (an event payload's `agent`, or any held Agent object).
   * @returns the agent's own engine, or undefined when the handle carries none.
   */
  function compactionEngineForLiveAgent(agent: unknown): unknown {
    return engineOfLiveHandle(agent)
  }

  /**
   * The Session object a context-pressure read needs, from whatever a caller holds.
   *
   * The projection registry keys its cells on the SESSION OBJECT, so a bare id has to be resolved
   * through the harness `sessions` store (falling back to the live-agent registry, whose id IS the
   * session id). Anything unrecognizable answers undefined rather than a fabricated object.
   * @param target a live Agent, a Session object, or a session id.
   * @returns the session object, or undefined when none can be resolved.
   */
  function contextPressureSession(target: unknown): unknown {
    if (typeof target === "string") {
      /** The id as given; an empty string names nothing. */
      const id = target.trim()
      if (id === "") return undefined
      /** The session store's own lookup, when the composition mounts one. */
      const sessions = service("sessions")
      if (sessions !== undefined && sessions !== null && typeof sessions.get === "function") {
        try {
          /** The store's session for this id, or a miss the live-registry lookup below can answer. */
          const found = sessions.get(id)
          if (found !== undefined && found !== null) return found
        } catch { /* fall through to the live-agent registry */ }
      }
      return liveAgent(id)?.session
    }
    if (target === undefined || target === null || typeof target !== "object") return undefined
    /** The session a live Agent carries; a Session object itself has none and is its own answer. */
    const session = (target as { session?: unknown }).session
    if (session !== undefined && session !== null) return session
    return target
  }

  /**
   * A finite number, or null for anything else a projection could answer.
   *
   * Every limit read is a pass-through of what the harness resolved: a missing or malformed value is
   * `null` ("unknown"), never a default.
   * @param value the raw projection field.
   * @returns the number, or null.
   */
  function finiteNumberOrNull(value: unknown): number | null {
    return typeof value === "number" && Number.isFinite(value) ? value : null
  }

  /**
   * Read one session's context occupancy from the token-meter projection.
   *
   * The STATE supplies the observed window (`contextWindow`) and the provider-reported
   * `pressureTokens`; the CLIENT VIEW supplies the forward-looking `projectedTokens` the state does
   * not carry. Neither read is allowed to fail the caller: every miss degrades to a provenance.
   * @param target a live Agent, a Session object, or a session id.
   * @returns the occupancy plus its provenance; never throws.
   */
  function contextPressure(target: unknown): DshContextPressure {
    /** The session whose projection cell is read; absent means this caller names nothing live. */
    const session = contextPressureSession(target)
    if (session === undefined) return { usedTokens: null, windowTokens: null, ratio: null, provenance: "unavailable" }
    /** The projection registry; its absence is a composition fact, not an error. */
    const projections = service("sessionProjections")
    if (projections === undefined || projections === null || typeof projections.stateOf !== "function") {
      return { usedTokens: null, windowTokens: null, ratio: null, provenance: "unavailable" }
    }
    /** The unit's host state — the only carrier of the observed window; undefined means no cell. */
    let state: unknown
    try {
      state = projections.stateOf(session, "contextPressure")
    } catch {
      return { usedTokens: null, windowTokens: null, ratio: null, provenance: "unavailable" }
    }
    if (state === undefined || state === null || typeof state !== "object") {
      return { usedTokens: null, windowTokens: null, ratio: null, provenance: "unavailable" }
    }
    /** That state read field by field: the harness `ContextPressureState` shape. */
    const stateFields = state as { contextWindow?: unknown; pressureTokens?: unknown }
    // The CLIENT VIEW is where `projectedTokens` lives; a registry without `snapshot` still answers
    // with the provider-reported pressure from the state instead of reporting nothing.
    /** The client-visible snapshot for this unit, or undefined when the registry produces none. */
    let snapshot: unknown
    try {
      snapshot = typeof projections.snapshot === "function" ? projections.snapshot(session, ["contextPressure"]) : undefined
    } catch { snapshot = undefined }
    /** The snapshot's `values` map, per the harness `ProjectionSnapshot` shape. */
    const snapshotValues = snapshot !== undefined && snapshot !== null && typeof snapshot === "object"
      ? (snapshot as { values?: unknown }).values
      : undefined
    /** The unit's own view inside that map, when it produced one. */
    const view = snapshotValues !== undefined && snapshotValues !== null && typeof snapshotValues === "object"
      ? (snapshotValues as { contextPressure?: unknown }).contextPressure
      : undefined
    /** The view read field by field: the harness `ContextPressureProjection` shape. */
    const viewFields = view !== undefined && view !== null && typeof view === "object"
      ? view as { projectedTokens?: unknown; pressureTokens?: unknown }
      : undefined
    /** The projection's forward-looking figure, absent before the first provider usage sample. */
    const projectedTokens = finiteNumberOrNull(viewFields?.projectedTokens)
    /** The provider-reported prompt size, from whichever read carries it. */
    const pressureTokens = finiteNumberOrNull(viewFields?.pressureTokens) ?? finiteNumberOrNull(stateFields.pressureTokens)
    // `??` and not `||`: a projected 0 tokens is a real observation, not a missing one.
    /** The occupied figure, preferring the projection's forward-looking value. */
    const usedTokens = projectedTokens ?? pressureTokens
    /** The window the MODEL reported; null is the honest "not observed" answer. */
    const windowTokens = finiteNumberOrNull(stateFields.contextWindow)
    if (windowTokens === null) return { usedTokens, windowTokens: null, ratio: null, provenance: "no-window" }
    // A zero or negative window is not a usable denominator, so it gets NO ratio rather than a
    // division by zero or a negative occupancy.
    /** The ratio, only where both sides are positive numbers. */
    const ratio = usedTokens !== null && usedTokens > 0 && windowTokens > 0 ? usedTokens / windowTokens : null
    return { usedTokens, windowTokens, ratio, provenance: "observed" }
  }

  /** Subscribe to a harness event; undefined when no event bus is reachable. */
  function onEvent(event: string, handler: (...args: unknown[]) => unknown): (() => void) | undefined {
    if (typeof ctx?.on !== "function") return undefined
    try {
      /** The bus's own disposer, degraded to a no-op when it returned none. */
      const disposer = ctx.on(event, handler)
      return typeof disposer === "function" ? disposer : () => { /* event bus owns teardown */ }
    } catch {
      return undefined
    }
  }

  /**
   * ONE warning line for a DSH Go seam that could not be used.
   *
   * A panel is a rendering extra, so every failure degrades silently to `false`/no-op at the call
   * site; this line is the only trace a host gets, which is why it says WHICH panel and why.
   * @param detail - the reason plus the panel id, already formatted by the caller.
   * @returns nothing; the line is best-effort and never throws.
   */
  function warnDshGo(detail: string): void {
    try {
      rowLogLine("mpd-dsh-adapter", "mpd-dsh-adapter: dshGo degraded — " + detail)
    } catch {
      // A missing log seam must never take the row down.
    }
  }

  /**
   * Read one callable member of a service object without trusting its shape.
   *
   * The bridge is a `ctx` service with no declaration this bundle owns, so the member is fetched as
   * `unknown` and only the `typeof` check promotes it to a callable.
   * @param target - the service object, possibly absent.
   * @param member - the member name to read.
   * @returns the member when it is a function, otherwise undefined.
   */
  function callableMember(target: unknown, member: string): ((...args: unknown[]) => unknown) | undefined {
    if (typeof target !== "object" || target === null) return undefined
    /** The member as the service exposes it: unknown until the typeof check below. */
    const value = (target as Record<string, unknown>)[member]
    // `typeof` narrows to `Function`, which carries no call signature; the cast restores the
    // "call it with the bridge's own arguments" shape without changing the value.
    // BOUND TO ITS SERVICE: every caller invokes the member DETACHED (`member(args)`), so a bridge that
    // implements it as a class method reading `this` would throw on every call — and the degrade path
    // would turn that into `false`/`null` plus a warning, i.e. a silently dead surface.
    return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : undefined
  }

  /**
   * The capabilities object a bridge may carry as a property instead of a `caps()` method.
   * @param bridge - the bridge service object.
   * @returns the `caps` field, else the `capabilities` field, else undefined.
   */
  function capsPropertyOf(bridge: unknown): unknown {
    if (typeof bridge !== "object" || bridge === null) return undefined
    /** The bridge's own fields, read without trusting their types. */
    const fields = bridge as Record<string, unknown>
    return fields.caps !== undefined ? fields.caps : fields.capabilities
  }

  /**
   * Narrow a raw capabilities answer to the four fields this bundle consumes.
   * @param raw - whatever the bridge answered.
   * @returns the narrowed capabilities, or null when the answer is not an object.
   */
  function dshGoCapsOf(raw: unknown): DshGoCaps | null {
    if (typeof raw !== "object" || raw === null) return null
    /** The answer's own fields, read field by field. */
    const source = raw as Record<string, unknown>
    /** The capabilities this read could confirm; every absent field stays absent. */
    const caps: DshGoCaps = {}
    if (typeof source.app === "string") caps.app = source.app
    if (typeof source.locale === "string") caps.locale = source.locale
    if (Array.isArray(source.components)) {
      /** The component names that are actually strings. */
      const components = source.components.filter((name): name is string => typeof name === "string")
      if (components.length > 0) caps.components = components
    }
    if (Array.isArray(source.surfaces)) {
      /** The surface names that are actually strings. */
      const surfaces = source.surfaces.filter((name): name is string => typeof name === "string")
      if (surfaces.length > 0) caps.surfaces = surfaces
    }
    return caps
  }

  // ── llm plane: the model catalog, read ONLY here (AGENTS.md §6) ───────────
  // The projection mirrors the host's own buildModelCatalog
  // (dsh-api-session-controller/lib/types/catalog.js) so a picker fed from here sees
  // the same providers/models the host's own surfaces do.
  const LLM_CATALOG_METHODS = ["listProviders", "listModels", "resolveModelInfo"] as const
  /** Set on the first degraded catalog read, so the warn-once line is emitted at most once. */
  let llmCatalogWarned = false
  /** ONE warn-once line per adapter instance, naming the seam that degraded the catalog. */
  function warnLlmCatalogOnce(detail: string): void {
    if (llmCatalogWarned) return
    llmCatalogWarned = true
    // A replaced/hostile console must never take a read down (the never-throw contract).
    try { rowLogLine("mpd-dsh-adapter", "mpd-dsh-adapter: llmCatalog degraded — " + detail) } catch { /* seam absent: nothing to report */ }
  }

  /** `name` with the id as fallback, so a caller never renders `undefined`. */
  function catalogLabel(value: unknown, id: string): string {
    return typeof value === "string" && value.length > 0 ? value : id
  }

  /** Read the host's model catalog through `ctx.llm`; never throws and never rejects. */
  async function llmCatalog(): Promise<DshLlmCatalog> {
    /** The harness llm service, or undefined when this composition has none. */
    const llm = service("llm")
    if (llm === undefined || llm === null) {
      warnLlmCatalogOnce("the harness llm service is unavailable")
      return { providers: [], degraded: true }
    }
    /** The names of the three catalog methods the service does not expose. */
    const missing = LLM_CATALOG_METHODS.filter((method) => typeof llm?.[method] !== "function")
    if (missing.length > 0) {
      warnLlmCatalogOnce("the harness llm service lacks " + missing.join(", "))
      return { providers: [], degraded: true }
    }
    /** The host's raw provider list, validated as an array before projection. */
    let providers: unknown
    try {
      // `await` keeps this correct for the host's SYNC listProviders() as well as a
      // remote variant that answers a promise (dsh-llm/lib/typert.remote-client).
      providers = await llm.listProviders()
    } catch (error) {
      warnLlmCatalogOnce("listProviders() failed: " + errorMessage(error))
      return { providers: [], degraded: true }
    }
    if (!Array.isArray(providers)) {
      warnLlmCatalogOnce("listProviders() did not return an array")
      return { providers: [], degraded: true }
    }
    // `degraded` is sticky: ONE skipped provider or model marks the whole read degraded.
    let degraded = false
    /** The projected providers, filled as each host row is accepted. */
    const catalog: DshLlmCatalogProvider[] = []
    for (const rawProvider of providers as any[]) {
      /** The provider's id, the only required host field. */
      const providerId = typeof rawProvider?.id === "string" ? rawProvider.id : undefined
      if (providerId === undefined) { degraded = true; continue }
      try {
        /** The provider's raw model list, validated as an array. */
        const models = await llm.listModels(providerId)
        if (!Array.isArray(models)) throw new Error("listModels(" + providerId + ") did not return an array")
        /** The projected models of this provider. */
        const entries: DshLlmCatalogModel[] = []
        for (const rawModel of models as any[]) {
          /** The model's id, the only required host field. */
          const modelId = typeof rawModel?.id === "string" ? rawModel.id : undefined
          if (modelId === undefined) { degraded = true; continue }
          /** The host's resolved model info, the carrier of the reasoning block. */
          let resolved: any
          try {
            resolved = await llm.resolveModelInfo(providerId, modelId)
          } catch {
            // One unresolvable model is skipped, never fatal for the catalog.
            degraded = true
            continue
          }
          /** The host's optional reasoning block, flattened onto the model below. */
          const reasoning = resolved?.reasoning
          /** The projected efforts, always present even when the model declares none. */
          const efforts: DshLlmCatalogEffort[] = []
          /** The host's effort array, or empty when it declared none. */
          const rawEfforts = Array.isArray(reasoning?.efforts) ? reasoning.efforts : []
          for (const rawEffort of rawEfforts as any[]) {
            /** The effort's opaque id, the only required host field. */
            const effortId = typeof rawEffort?.id === "string" ? rawEffort.id : undefined
            if (effortId === undefined) continue
            efforts.push({
              id: effortId,
              name: catalogLabel(rawEffort?.name, effortId),
              ...(typeof rawEffort?.description === "string" ? { description: rawEffort.description } : {}),
            })
          }
          /** The host's configured default effort, when it declared one. */
          const defaultEffort = typeof reasoning?.defaultEffort === "string" ? reasoning.defaultEffort : undefined
          /** The context window the HOST resolved for this exact route, when it advertised one. */
          const contextWindow = finiteNumberOrNull(resolved?.context?.contextWindow)
          /** The host's adapter-configured output cap, when it declared one. */
          const maxOutputTokens = finiteNumberOrNull(resolved?.defaultMaxTokens)
          entries.push({
            id: modelId,
            name: catalogLabel(rawModel?.name, modelId),
            ...(typeof rawModel?.description === "string" ? { description: rawModel.description } : {}),
            // A model with NO reasoning block still appears: empty efforts, no defaultEffort.
            efforts,
            ...(defaultEffort === undefined ? {} : { defaultEffort }),
            // BOTH LIMITS ARE ALWAYS PRESENT: `null` is the honest "the harness resolved nothing",
            // and a consumer must handle it instead of inheriting an invented constant.
            contextWindow,
            maxOutputTokens,
          })
        }
        catalog.push({ id: providerId, name: catalogLabel(rawProvider?.name, providerId), models: entries })
      } catch {
        degraded = true
        continue
      }
    }
    return { providers: catalog, degraded }
  }

  /** An `AbortSignal.timeout` for one call, or undefined where the runtime lacks it. */
  function timeoutSignal(timeoutMs: number): AbortSignal | undefined {
    try {
      if (typeof AbortSignal !== "undefined" && typeof (AbortSignal as any).timeout === "function") return (AbortSignal as any).timeout(timeoutMs)
    } catch { /* fall through to no signal */ }
    return undefined
  }

  /** The assembled seam surface, provided as the row's `mpdDsh` service. */
  // ── the two team backends ─────────────────────────────────────────────────
  //
  // Both registries below are created ONCE per adapter instance, not per call: the
  // `teamExecutor()` factory is re-entered on every call (so a late-ACTIVE service is picked
  // up), and a handle recorded by one call must still be resolvable by the next.
  /** Native members, by the durable child session id the durable-child seam returned. */
  const nativeMembers = new Map<string, { teamId: string; memberId: string; name: string; description: string }>()
  /** A worktree-backed resident epoch can be disposed only through its exact host lease. */
  const worktreeActivations = new Map<string, { dispose(): Promise<void>; result: Promise<unknown> }>()
  /** Official members, by handle, so an interrupt can name the member the way that backend wants. */
  const officialMembers = new Map<string, { teamId: string; memberId: string; name: string }>()

  /** A signal that is never aborted, for a call that supplied none. */
  const neverAborted = (): AbortSignal => new AbortController().signal

  /** The session id of one live agent, or the empty string when it carries none. */
  const sessionIdOfAgent = (agent: unknown): string => {
    /** The agent's session, read defensively: a stub or a stale handle may carry none. */
    const session = (agent as { session?: { id?: unknown } } | undefined)?.session
    return typeof session?.id === "string" ? session.id : ""
  }

  /**
   * Build the NATIVE executor: `ctx.subagents`, with the provider and the member's route
   * chosen BY THE CALLER.
   *
   * This is the whole point of the split. The official tool row forwards only
   * `{ prompt, parent }` to the harness durable-child start, so a per-member route had to be
   * smuggled in through row config (`freshProvider`) and a member's identity had to be encoded in
   * its DESCRIPTION. Here the provider and `agentOptions` are ordinary arguments, which is what
   * lets the roster's model slots, its persona and its read-only deny list apply to a
   * teammate directly — and what makes the path independent of the official plugin.
   * @param reason - why this backend is the active one, shown on a boot line and in a refusal.
   * @param ready - whether `subagentsContinuable` answered true; false makes every call refuse.
   * @returns the executor.
   */
  function nativeTeamExecutor(reason: string, ready: boolean): DshTeamExecutor {
    /** The subagents service, resolved per call so a late-ACTIVE service is not frozen out. */
    const subagentsOf = (): any => service("subagents")
    return {
      kind: "native",
      reason,
      providers: () => {
        // The SAME read `subagentProviders()` performs (A1 item 4): the host declares provider
        // names on `list()`, and the old `.providers` probe here was dead code that answered `[]`
        // on every generation — a silent contradiction between the executor and the adapter.
        /** The subagent service, resolved per call so a late-ACTIVE service is not frozen out. */
        const subagents = subagentsOf()
        /** The catalogue read, probed before it is called with the service as receiver. */
        const list = (subagents as { list?: unknown } | undefined)?.list
        if (typeof list !== "function") return []
        try {
          /** The host's answer, filtered to strings so the declared `string[]` cannot leak a stub value. */
          const names: unknown = (list as () => unknown).call(subagents)
          return Array.isArray(names) ? names.filter((entry: unknown): entry is string => typeof entry === "string") : []
        } catch { return [] }
      },
      /** Raise one member through the harness's durable-child seam, with the caller's route. */
      async spawn(caller: unknown, request: DshTeamSpawnRequest): Promise<DshTeamSpawnResult> {
        if (!ready) throw new Error(`mpd-dsh-adapter: no team executor is available — ${reason}`)
        /** The subagents service, or a throw naming the action that could not happen. */
        const subagents = requireService("subagents", `cannot raise team member "${request.name}"`)
        /** The child's route: the caller's OWN when supplied, else the member's own `agentRoutes` entry. */
        let agentOptions: unknown = request.agentOptions
        if (agentOptions === undefined) {
          // A CALLER'S ROUTE IS NEVER SECOND-GUESSED: when `agentOptions` arrived it was already
          // resolved by the spawner, so no agent-route read happens at all.
          /** What this member's identity resolved to; the config read is per spawn, never cached. */
          const outcome = resolveTeamMemberRoute(
            { role: request.role, description: request.description, name: request.name },
            configAgentRouteResolver(workspaceRootOfAgent(caller)),
          )
          if (outcome.status === "routed") {
            /** The agent's fallback chain consumed ONCE, then the winner's effort adapted. */
            const resolved = await resolveRunRoute({ llmCatalog }, outcome.route, outcome.fallbacks)
            agentOptions = resolved.route
          } else {
            // EXACTLY ONE line per non-routed spawn. `approve` raises N members in a loop, so this
            // is a REPORT and never a throw: a throw at member k would leave a half-built team.
            // Omitting `agentOptions` is today's inheritance (the staging session's route).
            /** The one diagnostic sentence: every non-routed outcome names the member and why. */
            const line = outcome.status === "unusable"
              ? `mpd-dsh-adapter: team member "${request.name}" inherits the staging session's route — its agent route is unusable: ${outcome.detail}`
              : outcome.status === "no-config-service"
                ? `mpd-dsh-adapter: team member "${request.name}" inherits the staging session's route — no mpdConfig service is mounted (is the mpd-config row present?)`
                : `mpd-dsh-adapter: team member "${request.name}" inherits the staging session's route — its role, description head and name name no roster member`
            rowLogLine("mpd-dsh-adapter", line)
          }
        }
        /** The member's start request: its prompt, its live parent and its ROUTE. */
        const activationRequest: Record<string, unknown> = {
          prompt: textBlock(request.prompt),
          parent: caller,
          // The member's worktree path when its spawner supplied one; the same
          // forward-only-when-supplied rule as `maxDepth` below, because an absent path must let
          // the host inherit the Lead's directory rather than receive `cwd: undefined`.
          ...(request.cwd === undefined ? {} : { cwd: request.cwd }),
          ...(agentOptions === undefined ? {} : { agentOptions }),
          // FORWARDED ONLY WHEN SUPPLIED: an absent cap must stay ABSENT (never `undefined`), so
          // the harness applies its own service default instead of a converted or guessed value.
          ...(request.maxDepth === undefined ? {} : { maxDepth: request.maxDepth }),
        }
        /** The host's local backend unless the caller explicitly selected a provider. */
        const provider = typeof request.provider === "string" && request.provider !== "" ? request.provider : "spawn"
        // The 0.2.2-rc.2+ local prompt seam shares the reserved-id contract. Retired hosts and
        // arbitrary providers keep the old receipt-only path. Register before submitting input.
        /** The child's identity the local host will reserve, or absent on the compatibility path. */
        const childId = request.onOpening !== undefined && provider === "spawn" && typeof subagents.startActivation === "function" && typeof subagents.prompt === "function" ? randomUUID() : undefined
        if (childId !== undefined) request.onOpening?.(childId)
        /** The continuable-start spec in the DUAL shape 0.2.2-rc.1 and rc.2+ each read. */
        const spec: Record<string, unknown> = dualShapeActivationSpec(
          {
            provider,
            ...(childId === undefined ? {} : { childId }),
            label: `${request.name} · ${request.teamId}`,
            signal: request.signal ?? neverAborted(),
          },
          activationRequest,
        )
        /** The manager's answer, whose `childId` is the durable handle a caller records. */
        const started: any = await startContinuableChild(subagents, spec, `cannot raise team member "${request.name}"`)
        /** The durable child id, or the empty string when the manager reported none. */
        const handle = String(started?.childId ?? started?.id ?? "")
        // A start that resolved WITHOUT an id is a backend contradiction, and recording it would
        // put a member on the roster that no later call could reach. It is refused here — AFTER the
        // activation is RELEASED: the harness counted that child the moment it started (the measured
        // `subagent limit reached (active child limit: 8)` behind contract
        // `.mpd/plans/agent-slot-hygiene.md`), so a refusal that walked away would leak exactly one
        // slot per attempt. `dispose()` is the only release this adapter has, and it is the adapter's
        // to call: the activation lives here, and no consumer may touch the subagents seam.
        if (handle === "") {
          await releaseActivation(started)
          throw new Error(`mpd-dsh-adapter: the native backend raised "${request.name}" but reported no child id — the activation was RELEASED, so no slot is held`)
        }
        nativeMembers.set(handle, { teamId: request.teamId, memberId: request.memberId, name: request.name, description: request.description })
        if (request.cwd !== undefined && provider === "spawn" && typeof started.dispose === "function" && typeof started.result?.then === "function") {
          worktreeActivations.set(handle, started)
          /** A settled epoch must never be confused with a later cold resume of the same session. */
          const forget = (): void => { if (worktreeActivations.get(handle) === started) worktreeActivations.delete(handle) }
          void Promise.resolve(started.result).then(forget, forget)
        }
        return { handle, executor: "native" }
      },
      /** Deliver one message to a member; the manager cold-resumes a child that is not live. */
      async send(caller: unknown, handle: string, content: string, signal?: AbortSignal): Promise<void> {
        // The SAME availability guard as `spawn`: an executor that cannot raise a member must not
        // half-work by delivering into a team it could never have built. Refusing here is what
        // makes "the reason" a property of the BACKEND rather than of one method.
        if (!ready) throw new Error(`mpd-dsh-adapter: no team executor is available — ${reason}`)
        /** The subagents service, or a throw naming the action that could not happen. */
        const subagents = requireService("subagents", `cannot deliver a message to team member "${handle}"`)
        // The SAME predicate `capabilities().subagentsSendMessage` reports (A1 item 4), so a
        // pre-flight and this call path can never disagree about the delivery seam.
        if (!hasSubagentSendMessage(subagents)) {
          throw new Error("mpd-dsh-adapter: the harness subagents service exposes no sendMessage() — cannot deliver to a team member")
        }
        // `sendMessage` cold-resumes an absent direct child, which is why the native path does
        // NOT need the child to be live the way a raw `agent.inject` would.
        await subagents.sendMessage.call(subagents, caller, handle, textBlock(content), { signal: signal ?? neverAborted() })
      },
      /** Interrupt a member's current turn under the exact live caller's ancestry. */
      async interrupt(caller: unknown, handle: string): Promise<void> {
        // Same availability guard as `spawn` and `send`, for the same reason.
        if (!ready) throw new Error(`mpd-dsh-adapter: no team executor is available — ${reason}`)
        /** The subagents service, or a throw naming the action that could not happen. */
        const subagents = requireService("subagents", `cannot interrupt team member "${handle}"`)
        if (typeof subagents.interrupt !== "function") {
          throw new Error("mpd-dsh-adapter: the harness subagents service exposes no interrupt() — cannot interrupt a team member")
        }
        // The `ancestor` authority is the exact live caller whose lineage must contain the child,
        // which is the form this seam can honestly present: the record carries no human address.
        subagents.interrupt.call(subagents, handle, { kind: "ancestor", agent: caller })
      },
      /** Close only the exact worktree-backed epoch minted for this board seat. */
      async releaseWorktreeActivation(teamId: string, memberId: string, handle: string): Promise<void> {
        /** A project account can outlive this board, so both board-local ownership keys must match. */
        const owner = nativeMembers.get(handle)
        if (owner?.teamId !== teamId || owner.memberId !== memberId) return
        /** A board task can be terminal while the host is still finishing tools or holding parked input. */
        const agent = liveAgentExact(handle) as (DshLiveAgent & { inbox?: { nextTurn?: unknown; nextStep?: unknown } }) | undefined
        if (agent?.status !== "idle" || !Array.isArray(agent.inbox?.nextTurn) || agent.inbox.nextTurn.length > 0
          || !Array.isArray(agent.inbox.nextStep) || agent.inbox.nextStep.length > 0) return
        await worktreeActivations.get(handle)?.dispose()
      },
      /** Identify a member this adapter raised, by the handle its own session id carries. */
      membership(agent: unknown): DshTeamMembership | undefined {
        /** The agent's own session id, which is what a handle IS on this backend. */
        const id = sessionIdOfAgent(agent)
        if (id === "") return undefined
        /** The member this handle was raised for, if this adapter raised it. */
        const entry = nativeMembers.get(id)
        // No entry is a normal negative: this is used as a FILTER, so an unknown agent is a miss.
        return entry === undefined ? undefined : { teamId: entry.teamId, role: "teammate", name: entry.name }
      },
      members: () => [...nativeMembers.entries()].map(([handle, entry]) => ({ handle, teamId: entry.teamId, memberId: entry.memberId, name: entry.name })),
    }
  }

  /**
   * Build the OFFICIAL executor: the `dsh.team*` calls the bundle already made.
   *
   * Kept as a real implementation rather than a shim, because it does two things the native path
   * does not: the host owns the roster (so a member raised outside this adapter is still
   * visible), and delivery is adjacency-checked between peers. A composition that already runs
   * it must not regress to something worse.
   * @returns the executor.
   */
  function officialTeamExecutor(): DshTeamExecutor {
    return {
      kind: "official",
      reason: "official: the native seams are unavailable, so the mounted Agent Teams service executes the team",
      providers: () => [],
      /** Raise one member through the official service, in that service's own vocabulary. */
      async spawn(caller: unknown, request: DshTeamSpawnRequest): Promise<DshTeamSpawnResult> {
        /** The Agent Teams service, or a throw naming the action that could not happen. */
        const teams = requireService("agentTeams", `cannot raise team member "${request.name}"`)
        if (typeof teams.spawnTeammate !== "function") {
          throw new Error("mpd-dsh-adapter: the Agent Teams service exposes no spawnTeammate() — cannot raise a team member")
        }
        // `request.maxDepth` is deliberately NOT forwarded: the official service owns its roster and
        // exposes no per-call depth channel, so a supplied cap is IGNORED without throwing.
        // A WORKTREE PATH IS THE SAME LIMITATION, SAID OUT LOUD (contract D7): the official
        // `spawnTeammate` request has no cwd channel, so the path would vanish silently and the
        // member would write into the shared checkout while its spawner believed otherwise. ONE
        // line, then the member is raised WITHOUT cwd — a degraded spawn is never an error.
        if (request.cwd !== undefined) {
          rowLogLine("mpd-dsh-adapter", `mpd-dsh-adapter: the official executor cannot set cwd — team member "${request.name}" runs in the shared checkout instead of ${request.cwd}`)
        }
        /** The host's spawn answer, whose id is read from whichever field this version fills. */
        const spawned: any = await teams.spawnTeammate.call(teams, caller, {
          name: request.name,
          description: request.description === "" ? request.name : request.description,
          prompt: request.prompt,
          ...(request.signal === undefined ? {} : { signal: request.signal }),
        })
        /** The handle, read the same way the tool row reads it. */
        const handle = String(spawned?.id ?? spawned?.sessionId ?? spawned?.member?.id ?? "")
        if (handle === "") throw new Error(`mpd-dsh-adapter: the official backend raised "${request.name}" but reported no id`)
        officialMembers.set(handle, { teamId: request.teamId, memberId: request.memberId, name: request.name })
        return { handle, executor: "official" }
      },
      /** Deliver one message through the official service, which adjacency-checks the pair. */
      async send(caller: unknown, handle: string, content: string, signal?: AbortSignal): Promise<void> {
        /** The Agent Teams service, or a throw naming the action that could not happen. */
        const teams = requireService("agentTeams", `cannot deliver a message to team member "${handle}"`)
        if (typeof teams.sendMessage !== "function") {
          throw new Error("mpd-dsh-adapter: the Agent Teams service exposes no sendMessage() — cannot deliver to a team member")
        }
        await teams.sendMessage.call(teams, caller, { target: handle, content: textBlock(content), ...(signal === undefined ? {} : { signal }) })
      },
      /** Interrupt one member; this backend addresses it by NAME, which is why the handle is kept. */
      async interrupt(caller: unknown, handle: string): Promise<void> {
        /** The Agent Teams service, or a throw naming the action that could not happen. */
        const teams = requireService("agentTeams", `cannot interrupt team member "${handle}"`)
        if (typeof teams.interrupt !== "function") {
          throw new Error("mpd-dsh-adapter: the Agent Teams service exposes no interrupt() — cannot interrupt a team member")
        }
        // This backend addresses a member by NAME, which is why the handle was recorded with one.
        /** The recorded member name, or the handle itself when this adapter did not raise it. */
        const target = officialMembers.get(handle)?.name ?? handle
        teams.interrupt.call(teams, caller, target)
      },
      /** Ask the HOST for the identity, so a member raised by another row is still identified. */
      membership: (agent: unknown): DshTeamMembership | undefined => {
        // The host owns this answer, so it is asked rather than reconstructed: a member raised by
        // ANOTHER row (the official tool plugin's own `spawn_teammate`) is still identified.
        /** The Agent Teams service, or undefined when it is not mounted. */
        const teams = service("agentTeams")
        /** The identity read, probed before it is called with the service as receiver. */
        const tryMembership = teams?.tryMembership
        if (typeof tryMembership !== "function") return undefined
        try {
          /** The host's raw answer. */
          const membership: any = tryMembership.call(teams, agent)
          if (membership === undefined || membership === null) return undefined
          /** The host's role, accepted only when it is one of the two declared values. */
          const role = membership.role
          if (role !== "lead" && role !== "teammate") return undefined
          return { teamId: String(membership.id ?? ""), role, name: String(membership.name ?? "") }
        } catch {
          // A stale identity or a non-Team subagent is a normal negative: this is a FILTER.
          return undefined
        }
      },
      members: () => [...officialMembers.entries()].map(([handle, entry]) => ({ handle, teamId: entry.teamId, memberId: entry.memberId, name: entry.name })),
    }
  }

  // ── goal plane helpers ────────────────────────────────────────────────────
  //
  // The goal DOMAIN (its state machine, its authorisation) is the harness's. These
  // helpers only find the right registry and normalize what comes back.

  /**
   * The tool registry inside ONE agent's own scope, when that scope exposes one.
   *
   * The agent's scope is the view that resolves PRESET-plane rows (the goal trio lives
   * there in an mpd session); the host-plane registry is a different view and may not
   * carry them at all. All-or-nothing, contained: a throwing getter is a miss.
   *
   * A CALLER reading visibility through the returned handle must name this agent as the
   * viewing scope (`get(name, agent)`), since the registry resolves a preset row only
   * along that agent's scope chain; `execute()` needs no such argument because it reads
   * the CALLING agent off its own input (see {@link executeToolForAgent}).
   * @param agent - the live Agent, or anything that arrived.
   * @returns the registry, or undefined when this agent exposes none.
   */
  function scopedToolRegistry(agent: unknown): any {
    /** The agent's own scope, or undefined when it does not expose every member. */
    const scope = scopeOfAgentContext(agent)
    if (scope === undefined) return undefined
    try {
      /** That scope context's own `tools`, probed for the one method execution needs. */
      const tools = (scope.context as { tools?: unknown } | undefined)?.tools
      return typeof (tools as { execute?: unknown } | undefined)?.execute === "function" ? tools : undefined
    } catch {
      return undefined
    }
  }

  /**
   * The tool definition the HOST plane resolves for one name — the registry's GLOBAL view.
   *
   * This is the view an unscoped `get(name)` answers in the installed registry, and the only
   * view a composition with no live session has; a preset-plane row is invisible here by design.
   * Contained: a missing registry and a throwing `get` both read as "not carried".
   * @param name - the registered tool name to look for.
   * @returns the definition, or undefined when the global layer does not carry it.
   */
  function hostToolDefinition(name: string): unknown {
    try {
      /** The host-plane registry's own view of this name, probed for the read it is called through. */
      const hostView = service("tools") as { get?: (toolName: string) => unknown } | undefined
      return typeof hostView?.get === "function" ? hostView.get(name) : undefined
    } catch { return undefined }
  }

  /**
   * Resolve one tool definition for a member that takes an OPTIONAL agent.
   *
   * WITH an agent the agent's own view is the answer — it is the view that would execute the
   * call: the registry walks that agent's scope chain (the preset plane mounted as its parent)
   * plus the agent's own layer and the globals, so a preset-mounted tool resolves and a scoped
   * registration shadows a global one, while a global this scope RESTRICTED away reads as
   * absent. A THROWING scoped read is NOT retried at the host plane. WITHOUT an agent the read
   * falls back to the host-plane global view, which is what an agentless caller (a TUI panel, a
   * web route, the MCP name-clash check) actually acts on; see {@link DshAdapter.hasTool}.
   * @param name - the registered tool name to look for.
   * @param agent - the calling agent, when the call site has one.
   * @returns the definition, or undefined when that view does not carry it.
   */
  function toolDefinitionFor(name: string, agent?: unknown): unknown {
    if (agent === undefined) return hostToolDefinition(name)
    /** The agent's own scoped registry, when it exposes one. */
    const scoped = scopedToolRegistry(agent)
    // A bare or foreign object that carries no scope still gets the ONE view left to ask; a real
    // agent whose scope simply misses the name reads as absent, never as a global resurrection.
    if (scoped === undefined) return hostToolDefinition(name)
    try {
      return scoped.get(name, agent)
    } catch {
      return undefined
    }
  }

  /**
   * Whether one tool name resolves at the HOST plane or inside any live agent's scope.
   *
   * The per-agent arm MUST pass the agent as the registry's VIEWING SCOPE, because a
   * PRESET-plane row is invisible to an unscoped read: the installed registry's signature
   * is `get(name, scope)` and an omitted scope means the GLOBAL view only (`dsh-tools`
   * `get…view()`: "the viewing scope (the agent); omitted = the global view"). The goal
   * trio and every other model-facing row the `mpd` preset mounts registers through the
   * agent's ctx, and the preset's own scope is that scope's PARENT
   * (`dsh-agent-preset-registry.join()` → `bindScopeParent(agentScope, presetScope)`), so
   * only `view(agent)` — the ancestor chain plus the agent's own layer — carries them.
   * The scope key IS the live Agent object itself (`dsh-agent-loop`:
   * `this.scope = createScope(loopCtx, this)`; the harness's own execution path resolves
   * with `this.get(name, exec.agent)`), which is why the registry's `list()` entries are
   * the right argument verbatim.
   * @param name - the registered tool name to look for.
   * @returns true when some reachable registry answers with a definition.
   */
  function toolReachable(name: string): boolean {
    if (hostToolDefinition(name) !== undefined) return true
    // A scope-less live agent answers the host read again, already known to be empty here, so
    // this stays exactly the "host plane OR some agent's own plane" question it has always been.
    return liveAgents().some((candidate) => toolDefinitionFor(name, candidate) !== undefined)
  }

  /**
   * Project one raw harness tool result onto {@link DshToolCallResult}.
   * @param raw - whatever the registry's `execute()` resolved with.
   * @returns the normalized result; an error result carries the harness's own message.
   */
  function projectToolResult(raw: unknown): DshToolCallResult {
    /** The harness result viewed as the loose record it is at that boundary. */
    const record = raw as DshPostResult | undefined
    if (record?.isError === true) {
      /** The error the tool reported, read for its message. */
      const error = record.error
      return { ok: false, isError: true, error: (error as { message?: unknown } | undefined)?.message ?? error ?? "tool error", raw }
    }
    return { ok: true, isError: false, value: record?.value, raw }
  }

  /**
   * Whether a tools registry takes the BATCH `execute` contract harness 0.2.2 introduced.
   *
   * WHY A CAPABILITY AND NOT A VERSION: `execute` itself is arity-identical in both supported lines
   * (one argument), so the method cannot be introspected directly, and a version string would be a
   * constant this bundle would have to keep in step with every upstream release. 0.2.2 ADDED
   * `executable()` and `resolve()` to the service (and removed `executionMode()`), so either member is
   * a batch marker. 0.3.0 kept the batch envelope but replaced both markers with root registry
   * selection (`setRoot`). Never retry after a throw: a tool may already have mutated state.
   *
   * @param registry - the tools service, or an agent-scoped registry on the same seam.
   * @returns true when the registry must be asked with `{ calls: [...] }`.
   */
  function toolRegistrySpeaksBatch(registry: unknown): boolean {
    /** The registry read through the loose member shapes every harness generation is probed with. */
    const candidate = registry as { setRoot?: unknown; executable?: unknown; resolve?: unknown } | null | undefined
    return typeof candidate?.setRoot === "function" || typeof candidate?.executable === "function" || typeof candidate?.resolve === "function"
  }

  /**
   * Execute ONE tool call through a tools registry in the shape THAT registry takes.
   *
   * THE TWO CONTRACTS (measured against the installed packages, never the release notes):
   *   · 0.2.1 — `execute({ callId, name, arguments, signal?, agent? })` answers one
   *     `ToolExecutionResult`;
   *   · 0.2.2 and 0.3.0 — `execute({ calls: [{ type: "tool-call", id, name, arguments }], signal, agent? })`
   *     answers a `ToolBatchResult`, where `calls[].arguments` is the RAW JSON STRING and
   *     `results[0].result` is the SAME `ToolExecutionResult` type — so {@link projectToolResult}
   *     reads either answer unchanged.
   *
   * The call id, the parsed arguments and the optional calling agent keep their exact meanings in
   * both shapes; only the envelope and the argument ENCODING differ, which is why the raw string is
   * serialized here and nowhere else.
   *
   * @param registry - the tools service, or an agent-scoped registry on the same seam.
   * @param input - the tool name, parsed arguments, call id, cancellation and optional calling agent.
   * @returns the per-call `ToolExecutionResult` the caller projects.
   */
  async function executeToolCall(
    registry: { execute: (payload: unknown) => unknown },
    input: { name: string; arguments?: unknown; callId: string; signal?: AbortSignal; agent?: unknown },
  ): Promise<unknown> {
    /** The arguments in the batch contract's encoding: a RAW JSON STRING, never an object. */
    const rawArguments = input.arguments === undefined
      ? "{}"
      : typeof input.arguments === "string" ? input.arguments : JSON.stringify(input.arguments)
    /** The tail both shapes share: the calling agent, present only when the caller supplied one. */
    const common = {
      ...(input.agent === undefined ? {} : { agent: input.agent }),
    }
    if (!toolRegistrySpeaksBatch(registry)) {
      return await registry.execute({
        name: input.name,
        arguments: input.arguments ?? {},
        callId: input.callId,
        ...(input.signal === undefined ? {} : { signal: input.signal }),
        ...common,
      })
    }
    /** The batch answer; `signal` is REQUIRED there, so an absent caller signal becomes a live one. */
    const batch = await registry.execute({
      calls: [{ type: "tool-call", id: input.callId, name: input.name, arguments: rawArguments }],
      signal: input.signal ?? new AbortController().signal,
      ...common,
    }) as { results?: readonly { result?: unknown }[] } | undefined
    /**
     * The call's own outcome. The batch contract answers ONE result per input call, so the index-0
     * read is total; a defensive `undefined` (an empty answer) projects as an empty success, which is
     * the same shape the single-call path would produce for a tool that returned nothing.
     */
    return batch?.results?.[0]?.result
  }

  /**
   * Execute ONE tool for ONE agent, preferring that agent's own scoped registry.
   *
   * The order matters and is the whole reason this helper exists: an agent-scoped row's
   * tools (the goal trio) resolve in `agent.ctx.tools`, and a host-plane registry would
   * answer "unknown tool" for them even though the model can call them.
   * @param input - the tool name, arguments, the calling agent and the call's call id/signal/timeout.
   * @returns the projected result plus which registry answered.
   */
  async function executeToolForAgent(input: {
    name: string
    arguments?: unknown
    agent?: unknown
    callId?: string
    signal?: AbortSignal
    timeoutMs?: number
  }): Promise<{ result: DshToolCallResult; via: "agent-scope" | "host-plane" }> {
    /** A traceability id for this call, minted when the caller supplied none. */
    const callId = input.callId ?? "mpd-" + Math.random().toString(36).slice(2, 10)
    /** The cancellation this call runs under, defaulted to a per-call timeout. */
    const signal = input.signal ?? timeoutSignal(input.timeoutMs ?? defaultTimeoutMs)
    /** The agent's own scoped registry, when it exposes one. */
    const scoped = input.agent === undefined ? undefined : scopedToolRegistry(input.agent)
    if (scoped !== undefined) {
      try {
        /** The harness's own result, from the agent-scoped registry, in THAT registry's shape. */
        const raw = await executeToolCall(scoped, {
          name: input.name,
          arguments: input.arguments ?? {},
          callId,
          ...(signal === undefined ? {} : { signal }),
          ...(input.agent === undefined ? {} : { agent: input.agent }),
        })
        return { result: projectToolResult(raw), via: "agent-scope" }
      } catch (error) {
        // A scoped registry that throws is NOT retried at the host plane: the throw is this
        // call's outcome, and a silent second attempt could run the same mutation twice.
        return { result: { ok: false, isError: true, error: errorMessage(error) }, via: "agent-scope" }
      }
    }
    /** The host-plane path: the same normalization `executeTool` exposes. */
    const result = await adapter.executeTool({
      name: input.name,
      arguments: input.arguments ?? {},
      callId,
      ...(signal === undefined ? {} : { signal }),
      ...(input.agent === undefined ? {} : { agent: input.agent }),
      ...(input.timeoutMs === undefined ? {} : { timeoutMs: input.timeoutMs }),
    })
    return { result, via: "host-plane" }
  }

  /** The frozen adapter surface, assembled once from the primitives above. */
  const adapter: DshAdapter = {
    /** Probe every seam once and report one boolean per contract; see {@link DshCapabilities}. */
    capabilities(): DshCapabilities {
      /** The tools registry snapshot. */
      const tools = service("tools")
      /** The subagent service snapshot. */
      const subagents = service("subagents")
      /** The skills registry snapshot. */
      const skills = service("skills")
      /** The agent-preset registry snapshot. */
      const presets = service("agentPresets")
      /** The command registry snapshot. */
      const commands = service("commands")
      /** The live-session registry snapshot. */
      const agents = service("agents")
      /** The host-plane compaction engine snapshot, never used to drive a member. */
      const compaction = service("compaction")
      /** The llm service snapshot, read for the catalog and for the two thin reads. */
      const llmService = service("llm")
      /** The host-plane system-prompt registry snapshot. */
      const systemPrompt = service("systemPrompt")
      /** The official Agent Teams service snapshot. */
      const agentTeams = service("agentTeams")
      /** The ONE team-surface predicate every `team*` flag below derives from (D6b). */
      const teamSurface = teamServiceSurfaceOf(agentTeams)
      /** The host-plane goal service snapshot, read for the durable goal read. */
      const goalService = service("goals")
      /** The harness user-questions service snapshot: the seam `askUserQuestion` drives. */
      const questionService = service("userQuestions")
      /** The DSH Go bridge snapshot; absent on every host that is not the DSH Go app. */
      const dshGoBridge = dshGoService()
      /** One live Agent, the sample every live-registry flag is probed against. */
      const sample = liveAgents()[0]
      /** That Agent's own scoped context, probed for the per-agent flags. */
      const sampleScoped = sample?.ctx
      /** Whether the sampled Agent's own scope exposes a compaction engine. */
      let scopedCompaction = false
      try {
        scopedCompaction = sampleScoped !== undefined && typeof (sampleScoped as any).get === "function"
          && (sampleScoped as any).get("compaction") !== undefined
      } catch { scopedCompaction = false }
      return {
        tools: tools !== undefined,
        toolsRegister: typeof tools?.register === "function",
        toolsGuard: typeof tools?.guard === "function",
        toolsGet: typeof tools?.get === "function",
        toolsExecute: typeof tools?.execute === "function",
        toolsPreExecute: typeof ctx?.on === "function",
        toolsPostExecute: typeof ctx?.on === "function",
        subagents: subagents !== undefined,
        // Derived from the SAME newest-first probe `spawnAgent` runs, so a capability flag can
        // never contradict the call path that implements it (it reported FALSE on 0.2.1 while
        // spawning worked through `startActivation`).
        subagentsSpawn: hasOneShotSpawn(subagents),
        skills: skills !== undefined,
        skillsProvider: typeof skills?.registerProvider === "function",
        agentPresets: typeof presets?.resolve === "function",
        commands: commands !== undefined,
        commandsRegister: typeof commands?.register === "function",
        // LIVE-REGISTRY probe (like compactionForAgent): the turn seam lives on the
        // Agent, so this reports whether one is reachable and usable right now.
        turnSubmit: liveAgents().some((candidate) => typeof (candidate as { followup?: unknown } | undefined)?.followup === "function"),
        agents: agents !== undefined && typeof agents?.list === "function",
        compaction: typeof compaction?.compactNow === "function",
        compactionForAgent: scopedCompaction,
        events: typeof ctx?.on === "function",
        // The catalog seam needs the WHOLE trio: a service exposing only part of it
        // cannot satisfy llmCatalog's projection, so it reports false.
        llmCatalog: LLM_CATALOG_METHODS.every((method) => typeof (service("llm") as any)?.[method] === "function"),
        // ── the agent-teams surface (each flag faces ONE adapter method) ──────
        // `registerTool` and `registerHostTool` share the `tools.register` seam but
        // carry different contracts, so each reports its own flag.
        toolsRegisterHost: typeof tools?.register === "function",
        // The provider catalogue needs BOTH halves (getProvider + list): a caller that
        // reads this flag must never hit a half-present service.
        subagentsProvider: typeof subagents?.getProvider === "function" && typeof subagents?.list === "function",
        subagentsContinuable: continuableStartMember(subagents) !== undefined,
        // The same predicate `teamExecutor()` uses, so a caller that pre-flights cannot disagree
        // with the backend it is about to get.
        teamExecutorNative: continuableStartMember(subagents) !== undefined,
        // D6: the OFFICIAL backend is servable only when the mounted service can EXECUTE the roster
        // (all four seams), never merely because it is present — rc.2 mounts a task board only.
        teamExecutorOfficial: officialTeamExecutable(teamSurface),
        subagentsInterrupt: typeof subagents?.interrupt === "function",
        llmListModels: typeof llmService?.listModels === "function",
        llmResolveCallConfig: typeof llmService?.resolveCallConfig === "function",
        systemPromptSection: typeof systemPrompt?.section === "function",
        // The three agent-object seams are LIVE-REGISTRY probes (like turnSubmit): a
        // composition with no live session reports false although the surface exists —
        // the per-call return value (undefined / the throw) stays authoritative.
        agentScope: liveAgents().some((candidate) => scopeOfAgentContext(candidate) !== undefined),
        agentTurnStart: liveAgents().some((candidate) => typeof (candidate as { followup?: unknown } | undefined)?.followup === "function"),
        agentTurnCancel: liveAgents().some((candidate) => typeof (candidate as { cancel?: unknown } | undefined)?.cancel === "function"),
        agentTurnSteer: liveAgents().some((candidate) => typeof (candidate as { steer?: unknown } | undefined)?.steer === "function"),
        agentTurnInject: liveAgents().some((candidate) => typeof (candidate as { inject?: unknown } | undefined)?.inject === "function"),
        // A live agent's own scope carries the prompt registry (the official team tool
        // plugin registers its `team:policy` section there). LIVE probe, like agentScope.
        agentPromptSection: liveAgents().some((candidate) => agentSystemPromptOf(candidate) !== undefined),
        // The pre-step waterfall rides the same event bus as every other hook; the SCOPE flag
        // is the one a caller must branch on for delivery (see registerAgentPreStep).
        agentPreStep: typeof ctx?.on === "function",
        agentPreStepScope: liveAgents().some((candidate) => typeof scopeContextOf(candidate)?.on === "function"),
        // ── the official Agent Teams plane (D6/A1/A2: reachable ONLY through here) ──
        // ONE predicate (`teamSurface`, computed above) reports the whole surface; each flag below
        // names ONE method family, because the families degrade differently PER GENERATION:
        //   0.2.2-rc.1  : identity+roster, task board, send+wait, spawn, interrupt; NO enable switch
        //   0.2.2-rc.2  : task board ONLY; NO roster/mailbox/spawn/interrupt; enable switch ADDED
        // `teamTasks` is the ONLY pre-flight for BOARD work — `team` is NOT (it is false on rc.2
        // while the board works; A1 item 3). The `team*` methods answer a structured
        // `unsupported` marker instead of a raw throw on a task-board-only host (D6b).
        team: teamSurface.identity && teamSurface.roster,
        teamServiceMounted: teamSurface.present,
        teamRoster: teamSurface.identity && teamSurface.roster,
        teamTasks: teamSurface.taskBoard,
        teamMessages: teamSurface.messaging,
        teamMessaging: teamSurface.send,
        teamSpawn: teamSurface.spawn,
        teamWait: teamSurface.wait,
        teamInterrupt: teamSurface.interrupt,
        teamEnableSwitch: teamSurface.enableSwitch,
        subagentsProviderRegister: typeof subagents?.registerProvider === "function",
        // A1 item 4: the native executor's `send` probes this seam inline; the flag and the call
        // path now read the SAME helper, so a pre-flight cannot contradict the delivery.
        subagentsSendMessage: hasSubagentSendMessage(subagents),
        // ── the goal plane (one flag per HALF, because a composition can carry the
        // durable service without the preset-plane tools, and the read and the write
        // then degrade differently) ──────────────────────────────────────────────
        goals: typeof goalService?.get === "function",
        goalTools: GOAL_TOOL_NAMES.every((goalToolName) => toolReachable(goalToolName)),
        // ── the drive surface (question relay + DSH Go native panel) ─────────
        // Both are optional SERVICES rather than event seams, so each flag names exactly the
        // probe its method performs; the methods re-probe per call, so a late bind is seen.
        askUser: questionService !== undefined && questionService !== null,
        dshGo: dshGoBridge !== undefined && dshGoBridge !== null,
      }
    },

    // ── workspace plane ─────────────────────────────────────────────────────
    workspaceRoot,
    workspaceRootsAll,
    workspaceRootForSession,
    rowLog,

    // ── live-session plane ──────────────────────────────────────────────────
    liveAgents,
    agentWorkingDirectory: (agent: DshLiveAgent): string | undefined => {
      /** The pinned host records effective cwd separately from the original session header. */
      const directory = service("workingDirectory") as { get?: (session: unknown) => unknown } | undefined
      if (typeof directory?.get !== "function" || agent.session === undefined) return undefined
      /** The committed directory projection is synchronous and performs no filesystem changes. */
      const cwd = directory.get(agent.session)
      return typeof cwd === "string" ? cwd : undefined
    },
    holdColdTeamSession: async (sessionId: string): Promise<(() => Promise<void>) | undefined> => {
      /** The persistence service owns the same OS write lease taken by a resumed child. */
      const persistence = service("sessionPersistence") as {
        stat?: (id: string, options: { signal: AbortSignal }) => Promise<{ formatStatus?: unknown; header?: { id?: unknown }; location?: { kind?: unknown } } | undefined>
        open?: (id: string, mode: "write", options: { signal: AbortSignal }) => Promise<unknown>
      } | undefined
      if (typeof persistence?.open !== "function" || typeof persistence.stat !== "function") return undefined
      try {
        /** Bound the combined metadata and ownership read for this existing child. */
        const options = { signal: AbortSignal.timeout(1000) }
        /** JSONL is the measured cross-process backend. Avoid its write-open migration path. */
        const stored = await persistence.stat(sessionId, options)
        if (stored?.formatStatus !== "current" || stored.header?.id !== sessionId || stored.location?.kind !== "jsonl") return undefined
        /** An existing current artifact is opened without creating or appending session events. */
        const handle = await persistence.open(sessionId, "write", options) as {
          id?: unknown; access?: unknown; header?: { id?: unknown }; close?: () => Promise<void>
        } | undefined
        if (typeof handle?.close !== "function") return undefined
        if (handle.id !== sessionId || handle.header?.id !== sessionId || handle.access !== "write") {
          await handle.close()
          return undefined
        }
        return async (): Promise<void> => { await handle.close?.() }
      } catch {
        // Missing storage, a foreign owner or an unavailable backend all fail closed.
        return undefined
      }
    },
    liveAgent,
    liveAgentExact,
    contextPressure,
    compactionEngineForAgent,
    compactionEngineForLiveAgent,
    onEvent,
    llmCatalog,

    // ── goal plane (AGENTS.md §6: the ONE place `ctx.goals` and the goal tools are named) ──
    goalState(agent: unknown): DshGoalSnapshot | null | undefined {
      // The service READ is deliberate and safe: reading a goal mutates nothing, and the
      // service's own guard (a non-live agent makes `get` throw) is preserved as "cannot
      // tell" rather than being papered over with a fabricated empty answer.
      /** The host-plane goal service, absent in a composition without `@deepseek-ai/dsh-goal`. */
      const goals = service("goals")
      if (goals === undefined || typeof goals.get !== "function") return undefined
      try {
        /** The service's own view for this agent, or undefined when no goal is current. */
        const view = goals.get(agent)
        return goalSnapshotOf(view) ?? null
      } catch {
        return undefined
      }
    },

    /** Delegate browser admission to the same host policy the bundled sidebar uses. */
    webRequestRejection(request: unknown): 401 | 403 | undefined {
      return hostWebRequestRejection(ctx, request)
    },

    /** Drive one goal operation through the harness goal tools; a refusal is returned, never thrown. */
    async goalControl(input: DshGoalControlInput): Promise<DshGoalControlResult> {
      if (input === null || typeof input !== "object" || typeof input.action !== "string") {
        return { ok: false, isError: true, error: "goalControl requires an action" }
      }
      if (input.agent === undefined) return { ok: false, isError: true, error: "goal tools require a calling agent" }
      // A mutation names an EXACT revision, so a ref the caller did not supply is read
      // first — through the tool, which reports the same numbers the model would see.
      /** The ref this call will mutate, resolved below for every non-create action. */
      let goalId = input.goalId
      /** The revision half of that ref. */
      let revision = input.revision
      /** Set for the non-create actions, which all go through `update_goal`. */
      const needsRef = input.action !== "create" && input.action !== "read"
      if (needsRef && (goalId === undefined || revision === undefined)) {
        /** The current goal, read on demand so a caller may pass only the action. */
        const current = await executeToolForAgent({ name: "get_goal", agent: input.agent, callId: input.callId, signal: input.signal, timeoutMs: input.timeoutMs })
        if (!current.result.ok) return { ok: false, isError: true, error: current.result.error, via: current.via, raw: current.result.raw }
        /** The tool's own view of the current goal, or null when the session has none. */
        const read = goalValueOf(current.result.value)
        if (read.goal === null) return { ok: false, isError: true, error: "no current goal", via: current.via, raw: current.result.raw }
        goalId = goalId ?? read.goal.id
        revision = revision ?? read.goal.revision
      }
      // Argument names are the HARNESS tool contract (`max_goal_rounds`, `goal_id`,
      // `blocked_reason`); keeping them verbatim is what lets a refusal read the same as
      // it would for the model.
      /** The tool to call for this action. */
      const toolName = input.action === "read" ? "get_goal" : input.action === "create" ? "create_goal" : "update_goal"
      /** The tool arguments for this action. */
      const toolArguments: Record<string, unknown> = input.action === "read"
        ? {}
        : input.action === "create"
          ? { objective: input.objective, ...(input.maxGoalRounds === undefined ? {} : { max_goal_rounds: input.maxGoalRounds }) }
          : {
              goal_id: goalId,
              revision,
              action: input.action,
              ...(input.objective === undefined ? {} : { objective: input.objective }),
              ...(input.maxGoalRounds === undefined ? {} : { max_goal_rounds: input.maxGoalRounds }),
              ...(input.blockedReason === undefined ? {} : { blocked_reason: input.blockedReason }),
            }
      if (input.action === "create" && (typeof input.objective !== "string" || input.objective.trim() === "")) {
        return { ok: false, isError: true, error: "goalControl create requires a non-empty objective" }
      }
      if (needsRef && (goalId === undefined || revision === undefined)) {
        return { ok: false, isError: true, error: "goalControl " + input.action + " requires an exact goal id and revision" }
      }
      /** The harness's answer for this call and the registry that produced it. */
      const call = await executeToolForAgent({
        name: toolName,
        arguments: toolArguments,
        agent: input.agent,
        callId: input.callId,
        signal: input.signal,
        timeoutMs: input.timeoutMs,
      })
      if (!call.result.ok) return { ok: false, isError: call.result.isError, error: call.result.error, via: call.via, raw: call.result.raw }
      /** The goal the tool reported after the call (`null` when the session has none). */
      const value = goalValueOf(call.result.value)
      return {
        ok: true,
        isError: false,
        goal: value.goal,
        ...(value.activation === undefined ? {} : { activation: value.activation }),
        via: call.via,
        raw: call.result.raw,
      }
    },

    // ── llm plane: the two thin reads the agent-teams bridge forwards ───────
    // Both are THIN and both THROW synchronously on a missing seam: the raw
    // `ctx.llm.listModels(provider)` / `ctx.llm.resolveCallConfig(config, signal)`
    // expression a caller would otherwise run throws the same way, so a caller's
    // try/catch keeps its exact meaning.
    llmListModels(provider: string): Promise<unknown> {
      /** The llm service, or a THROW naming the provider whose models were requested. */
      const llm = requireService("llm", "cannot list the models of provider \"" + provider + "\"")
      if (typeof llm.listModels !== "function") throw new Error("mpd-dsh-adapter: the harness llm service exposes no listModels()")
      return llm.listModels.call(llm, provider)
    },

    /** Forward one call-config resolution to the harness llm service; THROWS when the seam is absent. */
    llmResolveCallConfig(config: unknown, signal?: AbortSignal): Promise<unknown> {
      /** The llm service, or a THROW explaining that no call config could be resolved. */
      const llm = requireService("llm", "cannot resolve a call config")
      if (typeof llm.resolveCallConfig !== "function") throw new Error("mpd-dsh-adapter: the harness llm service exposes no resolveCallConfig()")
      return llm.resolveCallConfig.call(llm, config, signal)
    },

    // ── tool plane ──────────────────────────────────────────────────────────
    registerHostTool(definition: unknown): () => void {
      /** The tools registry, or a THROW naming the definition that could not be registered. */
      const tools = requireService("tools", "cannot register host tool \"" + String((definition as { name?: unknown } | undefined)?.name) + "\"")
      if (typeof tools.register !== "function") throw new Error("mpd-dsh-adapter: the harness tools service exposes no register()")
      // VERBATIM by contract: the SAME reference reaches the registry — no rebuild, no
      // spread, no default `parameters`/`output.schema`, no `render` fallback, no
      // `execute` wrapper. The adopted agent-teams plugin registers `defineTool(...)`
      // output, so `finalizeContent`/`presentCall`/`presentResult`/`isConcurrencySafe`
      // and the exact `execute` function must survive untouched (Object.is end to end).
      const registered = tools.register(definition)
      // Only a callable may be handed back as a disposer (a stub registry can return
      // anything); an absent registry answer degrades to a no-op, never to a leak.
      return typeof registered === "function" ? registered : noop
    },

    /** Register one NORMALIZED tool definition, filling in the schema and render defaults. */
    registerTool(definition: DshToolDef): () => void {
      /** The tools registry, or a THROW naming the tool that could not be registered. */
      const tools = requireService("tools", "cannot register tool \"" + String(definition?.name) + "\"")
      if (typeof tools.register !== "function") throw new Error("mpd-dsh-adapter: the harness tools service exposes no register()")
      /** The definition's declared output contract, or an empty object to fill in below. */
      const output = definition.output ?? {}
      /** The caller's renderer, or the text-block fallback the adapter supplies. */
      const render = typeof output.render === "function" ? output.render : (_args: unknown, value: unknown) => textBlock(value)
      /** The caller's result schema, or the shared object-rooted default. */
      const schema = output.schema ?? OBJECT_SCHEMA
      return tools.register({
        name: definition.name,
        description: definition.description,
        parameters: definition.parameters ?? OBJECT_SCHEMA,
        output: { ...output, schema, render },
        ...(definition.timeoutMs === undefined ? {} : { timeoutMs: definition.timeoutMs }),
        // Normalized call shape: a harness build that hands execute() no exec
        // object still gives every mpd tool a stable (args, exec) contract.
        execute: async (args: unknown, exec: unknown) => definition.execute(args ?? {}, exec ?? {}),
      })
    },

    /** Register several normalized definitions; the disposer removes every one of them. */
    registerTools(definitions: DshToolDef[]): () => void {
      /** One registry disposer per definition, invoked together below. */
      const disposers = definitions.map((definition) => adapter.registerTool(definition))
      return () => { for (const dispose of disposers) dispose() }
    },

    // ── command plane ───────────────────────────────────────────────────────
    registerCommand(definition: DshCommandDef): () => void {
      /** The command registry, or undefined when this composition has none. */
      const commands = service("commands")
      // Missing optional seam: a no-op disposer, never a throw (the caller degrades on
      // capabilities().commandsRegister instead of being taken down at apply time).
      if (commands === undefined || commands === null || typeof commands.register !== "function") return noop
      /** The registry's own disposer, or a value degraded to a no-op below. */
      const registered = commands.register({
        name: definition?.name,
        description: definition?.description,
        ...(definition?.input === undefined ? {} : { input: definition.input }),
        handler: (invocation: DshCommandInvocation) => {
          /** The invocation, defaulted so a handler always receives a rawInput. */
          const host = invocation ?? { rawInput: "" }
          // The plugin receives a COPY carrying the submission surface bound to the
          // INVOKING agent: the host's own invocation object is never mutated, and the
          // plugin never reads `agent.followup` itself (AGENTS.md §6).
          return definition.handler({
            ...host,
            submit: (message: DshUserMessage) => adapter.submitUserTurn(host.agent, message),
          })
        },
      })
      // The host's register() returns the exact effect disposer; a stub registry can
      // return anything, and only a callable may be handed back as a disposer.
      return typeof registered === "function" ? registered : noop
    },

    /** Contribute one section to the HOST-plane prompt; THROWS when the seam is absent. */
    registerPromptSection(section: DshPromptSection): () => void {
      // THROW, not a no-op: the adopted agent-teams plugin's usage section is
      // MANDATORY, so a composition without the seam must be loud (contract §3 #9)
      // instead of silently dropping the section.
      const systemPrompt = requireService("systemPrompt", "cannot register prompt section \"" + String(section?.name) + "\"")
      if (typeof systemPrompt.section !== "function") throw new Error("mpd-dsh-adapter: the harness systemPrompt service exposes no section()")
      // VERBATIM section, receiver-bound. A duplicate name throws INSIDE the registry
      // and is deliberately not swallowed; only a non-callable answer degrades.
      const registered = systemPrompt.section(section)
      return typeof registered === "function" ? registered : noop
    },

    /** Use the host's dynamic context snapshot path instead of rewriting a complete system prompt. */
    registerPromptContext(context: DshPromptSection): (() => void) | undefined {
      /** Optional native runtime context registry, resolved against this host at call time. */
      const systemPrompt = service("systemPrompt")
      if (typeof systemPrompt?.context !== "function") return undefined
      /** The registration's scope-owned disposer, or a no-op for a recording host. */
      const registered = systemPrompt.context(context)
      return typeof registered === "function" ? registered : noop
    },

    /** Install a tool guard whose exec argument is always an object. */
    guardTool(guard: (exec: DshToolExec) => string | undefined): () => void {
      /** The tools registry, or a THROW explaining that no guard could be installed. */
      const tools = requireService("tools", "cannot install a tool guard")
      if (typeof tools.guard !== "function") throw new Error("mpd-dsh-adapter: the harness tools service exposes no guard()")
      return tools.guard((exec: DshToolExec) => guard(exec ?? {}))
    },

    /** Observe the pre-execute gate without the ability to alter or veto it. */
    onPreToolExecute(
      listener: (exec: DshToolExec, decision: DshPreDecision | undefined) => void,
    ): () => void {
      if (typeof ctx?.on !== "function") return noop
      // `tools/pre-execute` is a WATERFALL with the same veto shape as `agent/pre-step`:
      // cordis runs the listeners outermost-first with `next` appended, so a listener
      // that returns without delegating REPLACES the gate decision. This wrapper owns
      // `next()` and RETURNS THE DOWNSTREAM OBJECT VERBATIM, so the listener's own
      // return value is discarded by construction and the gate is bit-identical to a
      // composition without this hook. A listener that throws changes nothing either.
      return ctx.on("tools/pre-execute", async (exec: DshToolExec, next: () => Promise<DshPreDecision>) => {
        /** The downstream gate decision, returned verbatim so the hook stays observe-only. */
        const downstream = typeof next === "function" ? await next() : undefined
        try {
          // The listener observes a FROZEN SHALLOW COPY, never the live execution object: it
          // cannot mutate what the harness will dispatch (`dsh-tools` re-fuses `exec.signal`
          // around this waterfall, so freezing the original would break the harness itself),
          // and an attempted write throws inside the listener — which is contained below.
          listener(Object.freeze({ ...(exec ?? {}) }), downstream)
        } catch {
          // observe-only: a broken observer must never affect the call it observes
        }
        return downstream
      })
    },

    /** Decide the post-execute waterfall, owning the `next()` call a listener would otherwise make. */
    onPostToolExecute(
      listener: (exec: DshToolExec, result: DshPostResult, downstream: DshPostDecision) => DshPostDecision | undefined | Promise<DshPostDecision | undefined>,
    ): () => void {
      if (typeof ctx?.on !== "function") return noop
      return ctx.on("tools/post-execute", async (exec: DshToolExec, result: DshPostResult, next: () => Promise<DshPostDecision>) => {
        // The harness waterfall requires the listener to run `next()`; this
        // adapter owns that call so a listener only decides what to change.
        const downstream: DshPostDecision = typeof next === "function" ? (await next()) ?? { kind: "accept" } : { kind: "accept" }
        /** The listener's decision, or the downstream one when it returned nothing. */
        const decided = await listener(exec ?? {}, result ?? {}, downstream)
        return decided ?? downstream
      })
    },

    /** Observe and amend the `agent/pre-step` waterfall at the host-plane registration site. */
    onAgentPreStep(
      listener: (payload: DshAgentPreStep, decision: DshPreStepDecision) => DshPreStepDecision | undefined | Promise<DshPreStepDecision | undefined>,
    ): () => void {
      if (typeof ctx?.on !== "function") return noop
      return ctx.on("agent/pre-step", preStepWrapper(listener))
    },

    /** Register the pre-step listener inside ONE agent's own scope; THROWS when that scope exposes no `on`. */
    registerAgentPreStep(
      agent: unknown,
      listener: (payload: DshAgentPreStep, decision: DshPreStepDecision) => DshPreStepDecision | undefined | Promise<DshPreStepDecision | undefined>,
    ): () => void {
      // The AGENT-SCOPED registration site. `agent/pre-step` is dispatched through the agent's
      // own scope carrier (`dsh-agent` `agentEvents(...).waterfall` -> `ctx.waterfall(carrier, …)`),
      // and such a dispatch reaches a listener only when the listener's scope IS the dispatch
      // scope or an ancestor of it (`dsh-scope` `scopeTarget`'s filter). A listener registered
      // on a ROW's ctx is therefore not a reliable subscriber — MEASURED 2026-09-27: the
      // session-start gate was installed and silent on six live boots while the SAME row's
      // unfiltered `agent/created` listener ran on every one of them. The harness's own
      // pre-step subscribers (`dsh-agent`, `dsh-subagent-in-process-driver`) register on the
      // agent's scoped ctx for exactly this reason.
      const context = scopeContextOf(agent)
      if (typeof context?.on !== "function") {
        throw new Error("mpd-dsh-adapter: the agent's own scope exposes no on() — cannot register its agent/pre-step listener")
      }
      return context.on("agent/pre-step", preStepWrapper(listener))
    },

    /**
     * The harness WEB SERVER, probed tolerantly, or `undefined` when this composition has none.
     *
     * `webServer` is the current service name and `httpServer` the older one; both are tried, and a
     * probing failure means "not bound yet", never a reason to take a row down. Callers register their
     * routes on the returned object and should re-register through
     * {@link DshAdapter.onServiceBound}, because the service can be provided AFTER the row applies.
     */
    webServerOf(): unknown {
      try {
        if (typeof ctx?.get !== "function") return undefined
        return ctx.get("webServer", false) ?? ctx.get("httpServer", false)
      } catch {
        return undefined
      }
    },

    /**
     * Run `callback` when the harness binds (or REBINDS) one of `names` as a service.
     *
     * `internal/service` is cordis's own binding event, so this re-enters on every later bind and a
     * route registered here can never be silently lost to a provider that started after the row.
     *
     * @param names - service names to watch, e.g. `["webServer", "httpServer"]`.
     * @param callback - invoked with the name that bound.
     * @returns a disposer removing the subscription.
     */
    onServiceBound(names: readonly string[], callback: (name: string) => void): () => void {
      /** Whether the deferred `dshGo` inject can wake this subscription (the standard's channel). */
      const tracksDshGo = names.includes("dshGo")
      if (tracksDshGo) dshGoBoundCallbacks.add(callback)
      /** Stop tracking this callback; safe to call after the bus disposer already ran. */
      const release = (): void => {
        if (tracksDshGo) dshGoBoundCallbacks.delete(callback)
      }
      if (typeof ctx?.on !== "function") return release
      /** The binding subscription's disposer, degraded to a no-op when the bus returned none. */
      const off = ctx.on("internal/service", (name: unknown) => {
        try {
          if (typeof name === "string" && names.includes(name)) callback(name)
        } catch {
          /* a throwing listener must not break the runtime's own binding dispatch */
        }
      })
      /** The bus's own disposer, or a no-op when the runtime answered none. */
      const offBus = typeof off === "function" ? off : (): void => {}
      return (): void => {
        release()
        offBus()
      }
    },

    /**
     * Ask the harness's own question service and project its answer batch onto plain answers.
     *
     * See the interface declaration for the failure contract: a missing service is an ACTIONABLE
     * throw (an empty array would read as "the human answered nothing"), and a rejection keeps the
     * harness `code` so a relay can recognise `NO_PROVIDER` without importing the harness class.
     * The `ask` call passes the caller's questions and signal through unchanged.
     */
    async askUserQuestion(request: DshAskUserQuestionInput): Promise<DshQuestionAnswer[]> {
      /** The harness user-questions service, or undefined when this composition has none. */
      const questionService = service("userQuestions")
      if (questionService === undefined || questionService === null || typeof questionService.ask !== "function") {
        throw new Error("ask_user_question failed: no user-questions service")
      }
      /** The service's answer batch, projected below; a rejection is re-shaped, never swallowed. */
      let raw: unknown
      try {
        raw = await questionService.ask({
          questions: request.questions,
          ...(request.signal === undefined ? {} : { signal: request.signal }),
        })
      } catch (error) {
        /** The harness taxonomy code (`NO_PROVIDER`, `ASK_ABORTED`, …) when the original had one. */
        const code = errorCodeOf(error)
        /** The re-shaped failure: the required prefix plus the code, so a caller can branch. */
        const failure = Object.assign(
          new Error("ask_user_question failed: " + errorTextOf(error)),
          code === undefined ? {} : { code },
        )
        throw failure
      }
      return questionAnswersOf(raw)
    },

    /**
     * Register a waterfall answerer for the harness's user-question request.
     *
     * The listener's LAST argument is the waterfall continuation: cordis dispatches
     * `(request, next)` and takes the OUTERMOST listener's promise as the reply, which for this
     * event is the harness envelope `{ answers: [...] }` — never a bare array (review F1). The
     * continuation is therefore forwarded by IDENTITY: whatever the downstream answerer produced
     * reaches `handler` untouched, and `handler`'s own value reaches cordis untouched, so neither
     * the envelope the harness built nor an error it put there is re-shaped by this adapter.
     */
    onUserQuestionRequest(
      handler: (request: DshUserQuestionRequest, next: () => Promise<DshQuestionAnswerEnvelope>) => Promise<DshQuestionAnswerEnvelope>,
      label?: string,
    ): () => void {
      /** The registered listener's disposer, or undefined when the event bus is unavailable. */
      const off = onEvent("user-questions/request", (...args: unknown[]) => {
        /** The harness request, narrowed by {@link userQuestionRequestOf}. */
        const request = userQuestionRequestOf(args[0])
        /** The waterfall continuation: cordis passes it as the listener's LAST argument. */
        const next = args[args.length - 1]
        /** The downstream envelope, awaited and handed on UNCHANGED (identity, never re-mapped). */
        const nextEnvelope = async (): Promise<DshQuestionAnswerEnvelope> => {
          if (typeof next !== "function") {
            throw new Error("ask_user_question failed: the user-questions waterfall supplied no next()")
          }
          // `typeof` narrows to `Function`, which carries no call signature, so the cast restores the
          // harness's own zero-argument continuation shape — it does not change the value, and the
          // envelope cast documents the shape cordis/harness put there. A value that is NOT an
          // envelope is still forwarded as-is: the harness owns that error surface.
          return (await (next as () => unknown)()) as DshQuestionAnswerEnvelope
        }
        return handler(request, nextEnvelope)
      })
      if (off === undefined) {
        // ONE line per degraded registration (a row registers once), naming WHO could not attach.
        try {
          rowLogLine("mpd-dsh-adapter", `mpd-dsh-adapter: onUserQuestionRequest(${label ?? "anonymous"}) degraded — the harness event bus is unavailable (ctx.on), so no question will be routed to this answerer`)
        } catch {
          // A missing log seam must never take the row down.
        }
        return noop
      }
      return off
    },

    /** Whether the DSH Go bridge is bound right now; see the interface member for the contract. */
    dshGoPresent(): boolean {
      /** The bridge service, or undefined when this host is not DSH Go. */
      const bridge = dshGoService()
      return bridge !== undefined && bridge !== null
    },

    /**
     * Publish one native panel through the DSH Go bridge.
     *
     * `spec` is forwarded by identity — the bridge's own contract — and a bridge that is absent or
     * throws becomes ONE warning line plus `false`, never a failed row.
     */
    dshGoPanel(id: string, spec: DshGoPanelSpec): boolean {
      /** The bridge service, or undefined when this host is not DSH Go. */
      const bridge = dshGoService()
      if (bridge === undefined || bridge === null || typeof bridge.panel !== "function") {
        warnDshGo(`panel "${id}" not published — the bridge service is absent or exposes no panel()`)
        return false
      }
      try {
        bridge.panel(id, spec)
        return true
      } catch (error) {
        warnDshGo(`panel "${id}" not published — the bridge threw: ${errorTextOf(error)}`)
        return false
      }
    },

    /** Ask the bridge to re-render one panel; a no-op (never a throw, never a log) without one. */
    dshGoRefresh(id: string): void {
      /** The bridge service, or undefined when this host is not DSH Go. */
      const bridge = dshGoService()
      if (bridge === undefined || bridge === null || typeof bridge.refresh !== "function") return
      try {
        bridge.refresh(id)
      } catch {
        // A refresh is best-effort by contract: a polling caller must never see a rejected tick.
      }
    },

    /**
     * Subscribe one action handler; see the interface member for the contract.
     *
     * A bridge that cannot register degrades to ONE warning line plus `false`: an unhandled tap must
     * never take down the row that would have served it.
     */
    dshGoOn(id: string, handler: DshGoHandler): boolean {
      /** The bridge's own `on`, or undefined when this host is not DSH Go. */
      const on = callableMember(dshGoService(), "on")
      if (on === undefined) {
        warnDshGo(`action "${id}" not registered — the bridge service is absent or exposes no on()`)
        return false
      }
      try {
        on(id, handler)
        return true
      } catch (error) {
        warnDshGo(`action "${id}" not registered — the bridge threw: ${errorTextOf(error)}`)
        return false
      }
    },

    /** Publish one strip's data function; see the interface member for the contract. */
    dshGoStrip(id: string, dataFn: DshGoStripData): boolean {
      /** The bridge's own `strip`, or undefined when this host is not DSH Go. */
      const strip = callableMember(dshGoService(), "strip")
      if (strip === undefined) {
        warnDshGo(`strip "${id}" not published — the bridge service is absent or exposes no strip()`)
        return false
      }
      try {
        strip(id, dataFn)
        return true
      } catch (error) {
        warnDshGo(`strip "${id}" not published — the bridge threw: ${errorTextOf(error)}`)
        return false
      }
    },

    /**
     * Read the app's capabilities; see the interface member for the contract and the honest bound
     * (the 1.0.9 bridge documents no `caps()` member, so both spellings are feature-detected).
     */
    dshGoCaps(): DshGoCaps | null {
      /** The bridge service, or undefined when this host is not DSH Go. */
      const bridge = dshGoService()
      if (bridge === undefined || bridge === null) {
        warnDshGo("capabilities are unavailable — the bridge service is absent")
        return null
      }
      /** The raw capabilities answer, when the bridge gave one. */
      let raw: unknown
      try {
        /** The bridge's own `caps()`, when this bridge version exposes one. */
        const read = callableMember(bridge, "caps")
        raw = read !== undefined ? read() : capsPropertyOf(bridge)
      } catch (error) {
        warnDshGo(`capabilities are unavailable — the bridge threw: ${errorTextOf(error)}`)
        return null
      }
      /** The narrowed capabilities, or null when the answer is not an object. */
      const caps = dshGoCapsOf(raw)
      if (caps === null) {
        warnDshGo("capabilities are unavailable — the bridge exposes neither caps() nor a caps object")
        return null
      }
      return caps
    },

    /**
     * Whether a tool of this name is registered; the calling agent's view when one is given,
     * the host-plane global view otherwise. Never throws: a registry that cannot answer reads
     * as absent, which is the same false a genuine miss produces.
     */
    hasTool(toolName: string, agent?: unknown): boolean {
      return toolDefinitionFor(toolName, agent) !== undefined
    },

    /** Structural view of the tool runtime; the interface member's declared return type is reused. */
    toolRuntime(): ReturnType<DshAdapter["toolRuntime"]> {
      return {
        // The SAME resolution `hasTool` uses, so a probe and the definition it promised can never
        // come from different planes (see {@link toolDefinitionFor}).
        get: (toolName: string, agent?: unknown) => toolDefinitionFor(toolName, agent),
        execute: (input: { name: string; arguments?: unknown; callId?: string; signal?: AbortSignal; agent?: unknown }) =>
          adapter.executeTool({ ...input, timeoutMs: defaultTimeoutMs }).then((result) => result.raw),
      }
    },

    /** Call one registered tool in-process and normalize its result; a missing runtime is an error result, not a throw. */
    async executeTool(input: Parameters<DshAdapter["executeTool"]>[0]): Promise<DshToolCallResult> {
      /** The tools registry, or undefined when this composition has none. */
      const tools = service("tools")
      if (tools === undefined || typeof tools.execute !== "function") {
        return { ok: false, isError: true, error: "the harness tool runtime has no execute()" }
      }
      /** The caller's call id, or a fresh one so every call stays traceable. */
      const callId = input.callId ?? "mpd-" + Math.random().toString(36).slice(2, 10)
      /** The caller's signal, or a per-call timeout so no tool can hang a turn. */
      const signal = input.signal ?? timeoutSignal(input.timeoutMs ?? defaultTimeoutMs)
      try {
        /** The harness's own result object, asked in the shape the INSTALLED registry takes. */
        const raw = await executeToolCall(tools, {
          name: input.name,
          arguments: input.arguments ?? {},
          callId,
          ...(signal === undefined ? {} : { signal }),
          // The calling agent rides the execution only when the caller supplied one:
          // absent stays absent, so no existing call site changes meaning.
          ...(input.agent === undefined ? {} : { agent: input.agent }),
        })
        /** The normalized outcome: the shared projection keeps one error contract for both paths. */
        return projectToolResult(raw)
      } catch (error) {
        return { ok: false, isError: true, error: errorMessage(error) }
      }
    },

    // ── agent plane ─────────────────────────────────────────────────────────
    /**
     * Start ONE one-shot child and return its handle WITHOUT awaiting the child (§D2).
     *
     * This is the shared ACTIVATION arm: it resolves the route, assembles the same request
     * `spawnAgent` always sent, calls `startActivation` (or the retired `start`), and hands back the
     * non-blocking handle. The activation is disposed when `result` settles; a failure to START is a
     * throw (the caller has no child to supervise), while a child's own failure is a REJECTED
     * `result` — rethrown AFTER the activation was disposed, so the consult supervisor records it as a
     * failed consult. Only a teardown failure is swallowed.
     */
    async spawnAgentAsync(spec: DshSpawnSpec): Promise<DshAsyncAgent> {
      /** The subagent service, or a THROW naming the child that could not be spawned. */
      const subagents = requireService("subagents", "cannot spawn subagent \"" + String(spec?.label) + "\"")
      /** The flat route merged with `agentOptions`, whose keys win on a collision. */
      const route = {
        ...(spec.provider === undefined ? {} : { provider: spec.provider }),
        ...(spec.model === undefined ? {} : { model: spec.model }),
        ...(spec.agentOptions ?? {}),
      }
      /** The backend to run on; the in-process spawn provider is this bundle's normal one. */
      const provider = spec.mode ?? "spawn"
      /** The child's task as content blocks, the shape every generation of the seam takes. */
      const prompt = typeof spec.prompt === "string" ? textBlock(spec.prompt) : spec.prompt
      // 0.2.1-rc.2 made `signal` a REQUIRED spec field, so the caller's own cancellation is
      // forwarded and an absent one becomes a never-aborting signal rather than a fabricated
      // deadline this method never promised.
      /** The spawn's cancellation channel. */
      const signal = spec.signal ?? neverAborted()
      if (typeof subagents.startActivation === "function") {
        // The retired fields are not part of this release's request, so say so instead of dropping
        // them in silence. This runs before the start so the notice precedes the child's own logs.
        warnRetiredSpawnFields(spec)
        /** The child's start request: its task, its live parent and its ROUTE. */
        const activationRequest: Record<string, unknown> = {
          prompt,
          parent: spec.parent,
          // FORWARDED ONLY WHEN SUPPLIED, like `maxDepth` below: an absent path must stay
          // absent so the host applies its own default (the parent's directory) instead of a
          // written `cwd: undefined`. Supplied, it moves the child's EFFECTIVE directory only —
          // its state root remains the parent workspace (D1).
          ...(spec.cwd === undefined ? {} : { cwd: spec.cwd }),
          ...(Object.keys(route).length === 0 ? {} : { agentOptions: route }),
          ...(spec.agentPreset === undefined ? {} : { agentPreset: spec.agentPreset }),
          ...(spec.outputSchema === undefined ? {} : { outputSchema: spec.outputSchema }),
          ...(spec.maxDepth === undefined ? {} : { maxDepth: spec.maxDepth }),
        }
        /** An unscoped consult uses the longstanding native start without additional registrations. */
        const files = spec.helperFiles
        if (files === undefined) {
          /** The start request shape both supported native host generations accept. */
          const activation: unknown = await subagents.startActivation.call(subagents, dualShapeActivationSpec({ provider, label: spec.label, signal, delivery: "parent" }, activationRequest))
          return activationHandleOf(activation, subagents, spec.parent)
        }
        if (provider !== "spawn" || typeof service("tools")?.guard !== "function") throw new Error("scoped one-shot requires native child and tool-guard support")
        if (files.current?.() === false) throw new Error("the original helper assignment changed before admission")
        /** A reserved child id ties policy to the exact new worker, including during concurrent starts. */
        const childId = randomUUID()
        /** Restrict arguments even on a host that exposes more file tools in the child scope. */
        const offGuard = adapter.guardTool((exec) => sessionIdOfAgent(exec.agent) === childId ? helperFileRefusal(files, exec.name, exec.arguments) : undefined)
        /** Authorize no tools before the scoped restriction lands inside native creation. */
        let installed = false
        /** The host awaits creation listeners before submitting the child's first request. */
        const offCreated = onEvent("agent/created", (payload) => {
          /** The exact local native agent, before its first model request. */
          const child = (payload as { agent?: unknown } | undefined)?.agent
          if (sessionIdOfAgent(child) !== childId) return
          /** An empty scope offers no tools; reading writable files is permitted. */
          const allow = files.write.length > 0 ? ["read", "write", "edit"] : files.read.length > 0 ? ["read"] : []
          applyScopedRestriction(child, { allow })
          installed = true
        })
        try {
          if (offCreated === undefined) throw new Error("scoped one-shot requires the native agent creation hook")
          /** Caller delivery keeps the helper report on the owner's explicit collection path. */
          const activation: unknown = await subagents.startActivation.call(subagents, dualShapeActivationSpec({ provider, label: spec.label, signal, delivery: "caller", childId }, { ...activationRequest, cwd: files.checkout }))
          if (!installed) {
            await releaseActivation(activation)
            throw new Error("the host did not publish the reserved scoped helper")
          }
          /** The supervisor retains the guard for exactly the child's execution lifetime. */
          const handle = activationHandleOf(activation, subagents, spec.parent)
          return { ...handle, result: handle.result.finally(offGuard) }
        } catch (error) {
          offGuard()
          throw error
        } finally {
          offCreated?.()
        }
      }
      if (spec.helperFiles !== undefined) throw new Error("scoped one-shot requires native child start support")
      // The RETIRED generation: `start(mode, request)` returned a run whose `output` was already the
      // flattened string. Kept reachable so this adapter still boots an older host.
      if (typeof subagents.start !== "function") throw new Error("mpd-dsh-adapter: the harness subagent service exposes neither startActivation() nor start()")
      /** The host's run handle, whose `result` the returned handle consumes. */
      const run = await subagents.start(provider, {
        label: spec.label,
        prompt,
        ...(spec.parent === undefined ? {} : { parent: spec.parent }),
        signal,
        ...(spec.cwd === undefined ? {} : { cwd: spec.cwd }),
        ...(Object.keys(route).length === 0 ? {} : { agentOptions: route }),
        ...(spec.persona === undefined ? {} : { persona: spec.persona }),
        ...(spec.outputSchema === undefined ? {} : { outputSchema: spec.outputSchema }),
        ...(spec.toolFilter === undefined ? {} : { toolFilter: spec.toolFilter }),
        ...(spec.maxDepth === undefined ? {} : { maxDepth: spec.maxDepth }),
      })
      return activationHandleOf(run, subagents, spec.parent)
    },

    /**
     * Run one ONE-SHOT consult and resolve with its normalized report (the BLOCKING contract).
     *
     * Unchanged in arguments and shape (§D0.1): it is the `result` projection of
     * {@link DshAdapter.spawnAgentAsync}, so a caller that awaits it keeps exactly the
     * `{output, structured, stopReason}` answer it always had — workmate and cellwork_recon depend on
     * that shape and therefore ride the same seam without changing themselves.
     */
    async spawnAgent(spec: DshSpawnSpec): Promise<DshSpawnResult> {
      return (await adapter.spawnAgentAsync(spec)).result
    },

    // ── subagent plane: the delivery runtime and its provider catalogue ──────
    // (the adopted agent-teams plugin's seam set; contract §3 rows 2–6)
    subagentRuntime(): unknown {
      // IDENTITY-preserving: the plugin's Harness-generation ladder reads
      // `prompt`/`followup`/`[HOST_PROMPT_QUEUE]`/`sendMessage` off THIS object and the
      // ladder's own policy stays in the plugin (contract D6). `service()` is contained,
      // so a missing service is `undefined`, never a throw.
      //
      // DECLARED BOUND (A2): this hands the service out UNPROBED on purpose — probing it would
      // wrap or replace the identity a consumer's own ladder must read. A consumer therefore
      // probes the member it needs itself and degrades on absence; ZERO consumers exist in this
      // tree today, so the bound costs nothing and is recorded here instead of silently widening.
      return service("subagents")
    },

    /** Look one subagent provider up by name; undefined when the service cannot answer. */
    subagentProvider(name: string): unknown {
      /** The subagent service, or undefined when it is absent. */
      const subagents = service("subagents")
      /** The catalogue read, probed before it is called with the service as receiver. */
      const getProvider = (subagents as { getProvider?: unknown } | undefined)?.getProvider
      // Degrade: `undefined` — the plugin's own capability check throws its own
      // actionable message, so this seam must not invent one.
      if (typeof getProvider !== "function") return undefined
      return (getProvider as (name: string) => unknown).call(subagents, name)
    },

    /** The registered provider names in insertion order; empty when the service cannot answer. */
    subagentProviders(): string[] {
      /** The subagent service, or undefined when it is absent. */
      const subagents = service("subagents")
      /** The catalogue read, probed before it is called with the service as receiver. */
      const list = (subagents as { list?: unknown } | undefined)?.list
      if (typeof list !== "function") return []
      /** The host's answer, accepted only when it is an array of strings. */
      const names: unknown = (list as () => unknown).call(subagents)
      // The host answers provider NAMES in insertion order (`list(): string[]`); a stub
      // that answers something else degrades to the declared type rather than leaking
      // values the frozen `string[]` contract cannot carry.
      return Array.isArray(names) ? names.filter((entry): entry is string => typeof entry === "string") : []
    },

    /**
     * Start a durable continuable child; THROWS synchronously when the seam is absent.
     *
     * Bound to `startActivation()` on harness 0.2.1+ and to the retired `startContinuable()` on an
     * older host. On the newer generation the adapter SUPPLIES the `delivery: "parent"` field that
     * release made mandatory — the one field the caller no longer has to know about.
     *
     * The caller's spec is forwarded VERBATIM, so a `request.cwd` it supplies — the cellwork
     * reseed's member worktree (contract D8) — reaches the host unchanged. Nothing here strips,
     * rewrites or defaults that field: an absent `cwd` keeps the host's inherit-the-parent default.
     */
    startContinuableAgent(spec: unknown): Promise<unknown> {
      // Synchronous THROW on a missing seam (parity with the raw expression a caller
      // would run). The guard must stay AHEAD of the call: a rejected promise is a
      // different contract from the synchronous throw this surface promises.
      const subagents = requireService("subagents", "cannot start a continuable agent")
      if (continuableStartMember(subagents) === undefined) {
        throw new Error("mpd-dsh-adapter: the harness subagents service exposes neither startActivation() nor startContinuable()")
      }
      // The service's own promise is forwarded UNTOUCHED, so its rejections stay rejections for
      // the caller. The frozen signature takes `unknown`; the seam's spec is an object, so the
      // cast is where that narrowing happens and nowhere deeper.
      return startContinuableChild(subagents, spec as Record<string, unknown>, "cannot start a continuable agent")
    },

    /** Register one subagent provider VERBATIM; THROWS when the seam is absent. */
    registerSubagentProvider(provider: unknown): () => void {
      // THROW, not a no-op (parity with `registerSkillProvider`): a registration that
      // silently vanished would leave its caller believing the provider is served, and
      // `capabilities().subagentsProviderRegister` is the pre-flight check.
      const subagents = requireService("subagents", "cannot register a subagent provider")
      if (typeof subagents.registerProvider !== "function") throw new Error("mpd-dsh-adapter: the harness subagents service exposes no registerProvider()")
      // VERBATIM provider, receiver-bound; only a non-callable answer degrades to a
      // disposer that does nothing (a stub registry can return anything).
      const registered = subagents.registerProvider(provider)
      return typeof registered === "function" ? registered : noop
    },

    /** Interrupt one durable child session; THROWS when the seam is absent. */
    interruptAgent(targetSessionId: string, authority: unknown): void {
      /** The subagent service, or a THROW naming the session that could not be interrupted. */
      const subagents = requireService("subagents", "cannot interrupt subagent session \"" + String(targetSessionId) + "\"")
      if (typeof subagents.interrupt !== "function") throw new Error("mpd-dsh-adapter: the harness subagents service exposes no interrupt()")
      subagents.interrupt.call(subagents, targetSessionId, authority)
    },

    // ── the official Agent Teams plane (D6: the ONLY route to the team service) ──
    // The `caller` Agent and every request object are forwarded BY IDENTITY, receiver
    // bound: the host validates its own request shape (and rejects it loudly), so a copy
    // or a key rewrite here could only lose a field this adapter does not model — the
    // same discipline `registerHostTool` follows. Replies are PROJECTED (see the
    // module-level projections), so a consumer's declared types are truthful.
    /**
     * The active team executor. A FACTORY, not a field: the choice is re-made per call so a
     * service that becomes ACTIVE later is picked up rather than frozen out, and so the
     * native registry below is the only state this seam keeps.
     */
    teamExecutor(): DshTeamExecutor {
      /** The operator's explicit override, when one was set. */
      const override = ((): string | undefined => {
        try {
          /** The env value, trimmed; the harness also exposes it through the row config. */
          const raw = typeof process !== "undefined" && process.env ? process.env.MPD_DSH_TEAM_EXECUTOR : undefined
          return typeof raw === "string" && raw.trim() !== "" ? raw.trim().toLowerCase() : undefined
        } catch {
          return undefined
        }
      })()
      // Read with the SAME expression `capabilities()` uses, rather than through it: the
      // capabilities object is built inside the adapter literal below, and this factory must
      // stay callable from every method without depending on construction order.
      /** Whether the native path can raise a durable child at all, and WHICH member it will use. */
      const nativeMember = continuableStartMember(service("subagents"))
      /** Whether the native path can raise a durable child at all. */
      const nativeReady = nativeMember !== undefined
      /** The raw official Agent Teams service this composition mounts, when it mounts one. */
      const officialService = service("agentTeams")
      /** The ONE team-surface predicate; executor readiness is a view of it, never a second probe. */
      const officialSurface = teamServiceSurfaceOf(officialService)
      /** The official executor seams that service is missing; empty means it can serve the executor. */
      const officialMissing = missingOfficialExecutorMethods(officialSurface)
      /** Whether the official service can EXECUTE the roster, not merely whether it is mounted (D6). */
      const officialReady = officialMissing.length === 0
      // D6: PRESENCE IS NOT SERVABILITY. 0.2.2-rc.2 mounts a TASK-BOARD-ONLY service, so selecting it
      // as the executor would fail on the first spawn/send/interrupt; it falls through to the native
      // backend and ONE line records why. A service that is absent entirely is the older, expected
      // shape and stays quiet — every capability consumer already degrades on that.
      if (officialService !== undefined && !officialReady) reportOfficialExecutorFallback(officialMissing)
      /** The chosen backend, honouring a valid override and falling through when it cannot serve. */
      const chosen: DshTeamExecutorKind = override === "official" && officialReady ? "official"
        : override === "native" && nativeReady ? "native"
          : nativeReady ? "native"
            : officialReady ? "official"
              : "native"
      if (chosen === "official") return officialTeamExecutor()
      return nativeTeamExecutor(
        nativeReady
          ? (override === undefined
            ? `native: the default backend — bound ${String(nativeMember)}() on the harness subagent seam, and it needs nothing from the official plugin`
            : `native: chosen by MPD_DSH_TEAM_EXECUTOR=native, bound ${String(nativeMember)}() on the harness subagent seam`)
          : "native UNAVAILABLE: the harness subagents service exposes neither startActivation() nor startContinuable(), and no EXECUTABLE team service is mounted either (a task-board-only service does not count) — every team call will refuse",
        nativeReady,
      )
    },

    /**
     * Hand out the raw Agent Teams service; the contained probe never throws.
     *
     * `undefined` means NO team row is mounted. For "a service is mounted but this generation
     * cannot do X", read `capabilities()`: `teamServiceMounted` names presence, `teamTasks` is the
     * BOARD pre-flight, and the per-family flags name the rest (A1 item 3 — `capabilities().team`
     * is NOT the board pre-flight: it is false on 0.2.2-rc.2 while the board works).
     */
    teamService(): unknown | undefined {
      // The contained probe (never a throw): `undefined` is the whole degrade contract.
      const teams = service("agentTeams")
      return teams === undefined || teams === null ? undefined : teams
    },

    /**
     * One Agent's team identity, or undefined; this method NEVER throws.
     *
     * IDENTITY LADDER (A2). The host roster answers FIRST and, on 0.2.2-rc.1, is the only source —
     * byte-identical to before. On a TASK-BOARD-ONLY host (0.2.2-rc.2) the roster read is gone, so
     * the ACTIVE team executor's own handle map answers instead: it is the identity THIS bundle
     * raised, which is why the read-only guard and the board's authority checks keep a name and a
     * role on rc.2. When the host cannot answer and the executor does not know the agent, the
     * answer is undefined and the roster guard DEFAULTS TO DENY (never a silent widening).
     */
    teamMembership(agent: unknown): DshTeamMembership | undefined {
      /** The team service, or undefined when this composition has no team row. */
      const teams = service("agentTeams")
      /** The ONE capability predicate: it decides WHICH identity source can answer. */
      const surface = teamServiceSurfaceOf(teams)
      if (surface.identity) {
        /** The host's raw membership answer, validated field by field below. */
        let membership: any
        try {
          membership = (teams as { tryMembership: (agent: unknown) => unknown }).tryMembership.call(teams, agent)
        } catch {
          // A stale identity, a non-Team subagent or a host that rejects the handle is a
          // normal negative answer here — this method is used as a FILTER, so an exception
          // would turn "not on a team" into a failure.
          return undefined
        }
        return projectMembership(membership)
      }
      // D6b/A2: no host identity read on this generation. Ask the ACTIVE executor, whose NATIVE
      // backend maps exactly the durable child session ids this adapter raised; the official
      // backend answers from the host it wraps. Both silent => undefined (the guard denies).
      if (surface.present) unsupportedTeamAnswer("identity", surface)
      try {
        /** The identity the ACTIVE backend knows for this agent, when it knows one. */
        const viaExecutor = adapter.teamExecutor().membership(agent)
        if (viaExecutor !== undefined) return viaExecutor
      } catch {
        // A backend that cannot answer is a miss, exactly like a missing seam.
      }
      return undefined
    },

    /**
     * The runtime-enriched roster visible to one member; never throws on a task-only host.
     *
     * DEGRADE (D6b): a MOUNTED service without `listMembers` is 0.2.2-rc.2's shape, not a bad
     * mount — the answer is `[]` carrying an `unsupported` marker (non-enumerable, see
     * {@link DshTeamMarkedArray}) instead of a raw throw. An ABSENT service still THROWS, as it
     * always has: `[]` there would conflate "no members" with "no team plane".
     */
    teamListMembers(agent: unknown): DshTeamMarkedArray<DshTeamMemberView> {
      /** The team service, or a THROW naming the roster that could not be listed. */
      const teams = requireService("agentTeams", "cannot list the team roster of an agent")
      /** The ONE capability predicate. */
      const surface = teamServiceSurfaceOf(teams)
      if (!surface.roster) return markedTeamRows<DshTeamMemberView>("roster", surface)
      /** The host's raw roster, accepted only when it is an array. */
      const rows = (teams as { listMembers: (agent: unknown) => unknown }).listMembers.call(teams, agent)
      return Array.isArray(rows) ? rows.map(teamMemberView) : []
    },

    /**
     * The board visible to one member; never throws on a service that kept the board.
     *
     * DEGRADE (D6b): a mounted service without the board answers `[]` carrying an `unsupported`
     * marker; an ABSENT service throws, for the reason {@link DshAdapter.teamListMembers} names.
     */
    teamListTasks(agent: unknown): DshTeamTaskView[] {
      /** The team service, or a THROW naming the board that could not be listed. */
      const teams = requireService("agentTeams", "cannot list the shared task board of an agent")
      /** The ONE capability predicate. */
      const surface = teamServiceSurfaceOf(teams)
      // A1 item 5: the BOARD half is untouched — a missing board seam still THROWS naming it, so
      // "[]" can never be confused with "this team has no tasks".
      if (!surface.listTasks) throw new Error("mpd-dsh-adapter: the harness agentTeams service exposes no listTasks()")
      /** The host's raw board, accepted only when it is an array. */
      const rows = (teams as { listTasks: (agent: unknown) => unknown }).listTasks.call(teams, agent)
      return Array.isArray(rows) ? rows.map(teamTaskView) : []
    },

    /** Create one pending task, forwarding the caller and the request by identity. */
    async teamCreateTask(caller: unknown, request: DshTeamCreateTaskRequest, signal: AbortSignal | undefined = undefined): Promise<DshTeamTaskView> {
      /** The team service, or a THROW naming the task that could not be created. */
      const teams = requireService("agentTeams", "cannot create team task \"" + String(request?.subject) + "\"")
      /** The ONE capability predicate. */
      const surface = teamServiceSurfaceOf(teams)
      if (!surface.createTask) throw new Error("mpd-dsh-adapter: the harness agentTeams service exposes no createTask()")
      // `signal` is the 0.2.2-rc.2 ADDITION (D6b): forwarded only when the caller supplied one, so
      // an rc.1 host keeps the exact two-argument call it always received.
      const created: unknown = signal === undefined
        ? await (teams as { createTask: (caller: unknown, request: unknown) => Promise<unknown> }).createTask.call(teams, caller, request)
        : await (teams as { createTask: (caller: unknown, request: unknown, signal: AbortSignal) => Promise<unknown> }).createTask.call(teams, caller, request, signal)
      return teamTaskView(created)
    },

    /** Read one task by id, tombstone included; the host's own throw propagates verbatim. */
    teamGetTask(caller: unknown, id: string): DshTeamTaskView {
      /** The team service, or a THROW naming the task that could not be read. */
      const teams = requireService("agentTeams", "cannot read team task \"" + String(id) + "\"")
      /** The ONE capability predicate. */
      const surface = teamServiceSurfaceOf(teams)
      if (!surface.getTask) throw new Error("mpd-dsh-adapter: the harness agentTeams service exposes no getTask()")
      // A host throw (an unknown id, a revoked authority) propagates VERBATIM: this
      // adapter never invents a task view and never masks a real rejection.
      return teamTaskView((teams as { getTask: (caller: unknown, id: string) => unknown }).getTask.call(teams, caller, id))
    },

    /** Apply one compare-and-set transition, forwarding the caller and the request by identity. */
    async teamUpdateTask(caller: unknown, request: DshTeamUpdateTaskRequest, signal: AbortSignal | undefined = undefined): Promise<DshTeamTaskView> {
      /** The team service, or a THROW naming the task that could not be updated. */
      const teams = requireService("agentTeams", "cannot update team task \"" + String(request?.taskId) + "\"")
      /** The ONE capability predicate. */
      const surface = teamServiceSurfaceOf(teams)
      if (!surface.updateTask) throw new Error("mpd-dsh-adapter: the harness agentTeams service exposes no updateTask()")
      // Same `signal` discipline as `teamCreateTask`: the rc.2 addition rides only when supplied.
      const updated: unknown = signal === undefined
        ? await (teams as { updateTask: (caller: unknown, request: unknown) => Promise<unknown> }).updateTask.call(teams, caller, request)
        : await (teams as { updateTask: (caller: unknown, request: unknown, signal: AbortSignal) => Promise<unknown> }).updateTask.call(teams, caller, request, signal)
      return teamTaskView(updated)
    },

    /** Queue one durable peer message; a task-board-only host answers the structured marker. */
    async teamSendMessage(caller: unknown, request: DshTeamSendMessageRequest): Promise<DshTeamSendMessageResult> {
      /** The team service, or a THROW naming the message target. */
      const teams = requireService("agentTeams", "cannot send a team message to \"" + String(request?.target) + "\"")
      /** The ONE capability predicate. */
      const surface = teamServiceSurfaceOf(teams)
      // D6b: 0.2.2-rc.2 removed the mailbox. NOTHING was queued, and the answer says so instead of
      // pretending an `accepted` delivery that never happened.
      if (!surface.send) return { messageId: "", status: "unsupported", unsupported: unsupportedTeamAnswer("send", surface) }
      /** The host's raw send answer, projected onto the two declared fields. */
      const result: any = await (teams as { sendMessage: (caller: unknown, request: unknown) => Promise<unknown> }).sendMessage.call(teams, caller, request)
      return {
        messageId: String(result?.messageId ?? ""),
        // The host declares exactly these two; anything else is read as the conservative
        // `accepted` (the message WAS queued durably — `queued` only says immediate
        // delivery did not happen).
        status: result?.status === "queued" ? "queued" : "accepted",
      }
    },

    /** Spawn one named continuable teammate, forwarding the request by identity. */
    async teamSpawnTeammate(caller: unknown, request: DshTeamSpawnTeammateRequest): Promise<DshTeamSpawnTeammateResult> {
      /** The team service, or a THROW naming the member that could not be spawned. */
      const teams = requireService("agentTeams", "cannot spawn team member \"" + String(request?.name) + "\"")
      /** The ONE capability predicate. */
      const surface = teamServiceSurfaceOf(teams)
      // D6b: no spawn API on a task-board-only host. The answer is a stable EMPTY member row plus
      // the marker, so a caller that ignored capabilities() sees the loss instead of a TypeError.
      if (!surface.spawn) {
        return {
          member: { id: "", name: String(request?.name ?? ""), role: "teammate", status: "inactive", diagnostics: [] },
          unsupported: unsupportedTeamAnswer("spawn", surface),
        }
      }
      /** The host's raw spawn answer, whose member row is projected below. */
      const result: any = await (teams as { spawnTeammate: (caller: unknown, request: unknown) => Promise<unknown> }).spawnTeammate.call(teams, caller, request)
      return { member: teamMemberView(result?.member) }
    },

    /** Interrupt one live teammate turn, answering the status sampled before cancellation. */
    teamInterrupt(caller: unknown, targetName: string): DshTeamInterruptResult {
      /** The team service, or a THROW naming the member that could not be interrupted. */
      const teams = requireService("agentTeams", "cannot interrupt team member \"" + String(targetName) + "\"")
      /** The ONE capability predicate. */
      const surface = teamServiceSurfaceOf(teams)
      // D6b: `inactive` is the conservative reading already documented for an undeclared status,
      // and the marker makes the loss explicit instead of a raw throw on rc.2.
      if (!surface.interrupt) return { previousStatus: "inactive", unsupported: unsupportedTeamAnswer("interrupt", surface) }
      /** The host's raw interrupt answer, carrying the pre-cancellation status. */
      const result: any = (teams as { interrupt: (caller: unknown, targetName: string) => unknown }).interrupt.call(teams, caller, targetName)
      // The host answers the status sampled BEFORE cancellation; `inactive` is the
      // conservative reading of anything it does not declare.
      return { previousStatus: result?.previousStatus === "running" ? "running" : "inactive" }
    },

    /** Wait for the next team-domain or member-status change; both arguments are forwarded verbatim. */
    async teamWaitForChange(caller: unknown, timeoutMs: number, signal?: AbortSignal): Promise<DshTeamWaitResult> {
      /** The team service, or a THROW explaining that no wait could be started. */
      const teams = requireService("agentTeams", "cannot wait for team activity")
      /** The ONE capability predicate. */
      const surface = teamServiceSurfaceOf(teams)
      // D6b: no wait seam on a task-board-only host. `timedOut: true` is the honest reading — no
      // change was observed because none COULD be — and the marker says why.
      if (!surface.wait) return { timedOut: true, unsupported: unsupportedTeamAnswer("wait", surface) }
      // Both arguments verbatim (the host validates its own 10s..1h bound and rejects
      // outside it); the promise is forwarded untouched.
      const result: any = await (teams as { waitForChange: (caller: unknown, timeoutMs: number, signal?: AbortSignal) => Promise<unknown> }).waitForChange.call(teams, caller, timeoutMs, signal)
      return { timedOut: result?.timedOut === true }
    },

    /**
     * The Team enable switch, ADDED by 0.2.2-rc.2 and exposed ONLY here (A1/D6b).
     *
     * The host answers `isEnabled(caller)` for a live root or descendant. On 0.2.2-rc.1 the switch
     * does not exist: this answers `undefined` ("unknown"), logs the degrade once, and NEVER throws
     * — a caller must not have to probe a generation it cannot see.
     */
    teamEnabled(agent: unknown): boolean | undefined {
      /** The team service, or undefined when this composition has no team row. */
      const teams = service("agentTeams")
      /** The ONE capability predicate. */
      const surface = teamServiceSurfaceOf(teams)
      if (!surface.enableSwitch) { unsupportedTeamAnswer("enable-switch", surface); return undefined }
      // A host throw (a stale identity, a descendant that is not the root) is a REAL rejection and
      // propagates: the switch is a command, not a filter.
      return (teams as { isEnabled: (agent: unknown) => unknown }).isEnabled.call(teams, agent) === true
    },

    /**
     * Set one root session's Team selection, then read it BACK (A1/D6b).
     *
     * The host's `setEnabled(agent, enabled, signal?)` is awaited and the effective state is read
     * again, so a caller receives a value instead of a bare `void`. `undefined` on 0.2.2-rc.1 (the
     * switch does not exist there) and a host throw propagates: persistence failures and a
     * descendant caller are real rejections.
     */
    async setTeamEnabled(agent: unknown, enabled: boolean, signal: AbortSignal | undefined = undefined): Promise<boolean | undefined> {
      /** The team service, or undefined when this composition has no team row. */
      const teams = service("agentTeams")
      /** The ONE capability predicate. */
      const surface = teamServiceSurfaceOf(teams)
      if (!surface.enableSwitch) { unsupportedTeamAnswer("enable-switch", surface); return undefined }
      /** The switch, as the host declares it. */
      const setEnabled = (teams as { setEnabled: (agent: unknown, enabled: boolean, signal?: AbortSignal) => Promise<unknown> }).setEnabled
      // The signal rides only when the caller supplied one: the host checks it BEFORE the change.
      await (signal === undefined ? setEnabled.call(teams, agent, enabled) : setEnabled.call(teams, agent, enabled, signal))
      return (teams as { isEnabled: (agent: unknown) => unknown }).isEnabled.call(teams, agent) === true
    },

    /** Fold the live registry into one entry per Lead team; never throws, empty when nothing is reportable. */
    teamLiveTeams(): DshTeamView[] {
      /** The team service, or undefined when this composition has no team row. */
      const teams = service("agentTeams")
      /** The ONE capability predicate. */
      const surface = teamServiceSurfaceOf(teams)
      // [] when the team service or the agent registry is absent: a readout has nothing
      // to report, and a route must not be taken down by a missing optional seam.
      if (!surface.present) return []
      // D6b: a task-board-only host has no roster to fold. Nothing is reported, and the loss is
      // named ONCE (the same roster capability every other read reports).
      if (!surface.identity || !surface.roster) { unsupportedTeamAnswer("roster", surface); return [] }
      if (typeof service("agents")?.list !== "function") return []
      /** One entry per live Lead, in registry order. */
      const views: DshTeamView[] = []
      for (const agent of liveAgents()) {
        /** The Agent's raw membership answer, filtered to Lead rows below. */
        let membership: any
        try {
          membership = (teams as { tryMembership: (agent: unknown) => unknown }).tryMembership.call(teams, agent)
        } catch {
          // One unreadable identity never hides the other teams.
          continue
        }
        if (membership?.role !== "lead") continue
        views.push({
          teamId: String(membership.id ?? ""),
          leadName: String(membership.name ?? ""),
          leadSessionId: String((agent as { id?: unknown })?.id ?? ""),
          members: teamRows(teams, "listMembers", agent, teamMemberView),
          // The READ gate is `listTasks` ALONE (the same predicate `teamListTasks` uses), never the
          // four-method write set: a read-only board must still yield its tasks, and a board that
          // cannot be listed reports the loss as the marked empty array instead of a silent [].
          tasks: surface.listTasks ? teamRows(teams, "listTasks", agent, teamTaskView) : markedTeamRows<DshTeamTaskView>("task-board", surface),
        })
      }
      return views
    },

    // ── skill plane ─────────────────────────────────────────────────────────
    registerSkillProvider(provider: unknown): () => void {
      /** Register one skill provider VERBATIM; THROWS when the skills service is absent. */
      const skills = requireService("skills", "cannot register a skill provider")
      if (typeof skills.registerProvider !== "function") throw new Error("mpd-dsh-adapter: the harness skills service exposes no registerProvider()")
      return skills.registerProvider(provider)
    },

    /** List the skills visible from `options.cwd`; THROWS when the registry exposes no list(). */
    async listSkills(options: { cwd?: string } = {}): Promise<DshSkillSummary[]> {
      /** The skills registry, or a THROW explaining that skills could not be listed. */
      const skills = requireService("skills", "cannot list skills")
      if (typeof skills.list !== "function") throw new Error("mpd-dsh-adapter: the harness skills service exposes no list()")
      return (await skills.list(options)) ?? []
    },

    /** Load one skill by name; THROWS when the registry exposes no get(). */
    async loadSkill(skillName: string, options: { cwd?: string } = {}): Promise<unknown> {
      /** The skills registry, or a THROW naming the skill that could not be loaded. */
      const skills = requireService("skills", "cannot load skill \"" + skillName + "\"")
      if (typeof skills.get !== "function") throw new Error("mpd-dsh-adapter: the harness skills service exposes no get()")
      return skills.get(skillName, options)
    },

    // ── preset plane ────────────────────────────────────────────────────────
    /** The live preset is stored in the session projection, independently of its immutable header. */
    selectedAgentPreset(agent: unknown): string | null | undefined {
      /** The exact session object the preset registry uses to read its projection. */
      const session = (agent as { session?: unknown } | null | undefined)?.session
      if (session === undefined || session === null) return undefined
      try {
        /** Older hosts may offer preset resolution without the committed selection read. */
        const presets = service("agentPresets")
        if (typeof presets?.presetForSession !== "function") return undefined
        /** Null is an authoritative preset-less session. Undefined leaves callers on the legacy path. */
        const selected: unknown = presets.presetForSession(session)
        return selected === null || (typeof selected === "string" && selected.length > 0) ? selected : undefined
      } catch {
        return undefined
      }
    },
    /** Resolve the named preset definition without changing any session's selection. */
    async resolvePreset(presetId: string): Promise<DshPresetInfo> {
      /** The preset registry, or a THROW naming the preset that could not be resolved. */
      const presets = requireService("agentPresets", "cannot resolve preset \"" + presetId + "\"")
      if (typeof presets.resolve !== "function") throw new Error("mpd-dsh-adapter: the harness agentPresets service exposes no resolve()")
      /** The host's resolved preset, projected onto the declared fields below. */
      const preset = await presets.resolve(presetId)
      return {
        id: String(preset?.id ?? presetId),
        ...(preset?.path === undefined ? {} : { path: String(preset.path) }),
        ...(preset?.trust === undefined ? {} : { trust: String(preset.trust) }),
        ...(preset?.broken === undefined ? {} : { broken: String(preset.broken) }),
      }
    },

    // ── settings plane (t34 §5 invariant 2: the ONE harness contact surface) ──
    settingsReader(namespace: string): DshSettingsReader | undefined {
      /** The settings service, preferring the instance a deferred inject proved over a root read. */
      const settings = settingsService()
      if (settings === undefined || settings === null) return undefined
      return {
        /** The namespace's resolved value, or undefined while it is not served. */
        get(): unknown {
          try {
            return typeof settings.get === "function" ? settings.get(namespace) : undefined
          } catch {
            return undefined
          }
        },
        /** The namespace descriptor, or undefined when the service cannot report one. */
        describe(): ReturnType<DshSettingsReader["describe"]> {
          try {
            if (typeof settings.describe !== "function") return undefined
            /** The service's raw descriptor list, validated as an array before it is searched. */
            const list = settings.describe() as Array<Record<string, unknown>>
            if (!Array.isArray(list)) return undefined
            /** This namespace's descriptor row, or undefined when the service does not know it. */
            const found = list.find((entry) => entry?.ns === namespace)
            if (found === undefined) return undefined
            return {
              value: found.value,
              revision: typeof found.revision === "number" ? found.revision : undefined,
              user: found.user,
              base: found.base,
              applies: typeof found.applies === "string" ? found.applies : undefined,
            }
          } catch {
            return undefined
          }
        },
      }
    },

    /** Subscribe to one namespace's raw-document changes, coalescing the two host events per write. */
    onSettingsDocumentUpdated(
      namespace: string,
      listener: (revision: number | undefined, source: string | undefined) => void,
    ): () => void {
      // Both events fire synchronously inside ONE host write, document-updated FIRST,
      // so the change's source is only known after the tick: coalesce, then defer.
      let pendingRevision: number | undefined
      /** The source carried by `settings/updated`, known only after the document event fired. */
      let pendingSource: string | undefined
      /** Whether a change is waiting for the microtask flush. */
      let hasPending = false
      /** Whether the flush is already queued for this tick. */
      let scheduled = false
      /** Deliver the coalesced change once, then clear the pending state. */
      const flush = (): void => {
        scheduled = false
        if (!hasPending) return
        /** The revision captured for the listener, or undefined when the host declared none. */
        const revision = pendingRevision
        /** The change's source, undefined when the resolved value did not change. */
        const source = pendingSource
        pendingRevision = undefined
        pendingSource = undefined
        hasPending = false
        try {
          listener(revision, source)
        } catch {
          // A bridge failure must never break the settings commit that emitted it.
        }
      }
      /** The `settings/updated` subscription, which carries the change's source. */
      const offUpdated = adapter.onEvent("settings/updated", (ns: unknown, _next: unknown, _prev: unknown, from: unknown) => {
        if (String(ns) !== namespace) return undefined
        pendingSource = from === undefined ? undefined : String(from)
        return undefined
      })
      /** The `settings/document-updated` subscription, the flush trigger. */
      const offDocument = adapter.onEvent("settings/document-updated", (ns: unknown, revision: unknown) => {
        if (String(ns) !== namespace) return undefined
        pendingRevision = typeof revision === "number" ? revision : undefined
        hasPending = true
        if (!scheduled) {
          scheduled = true
          // Promise.resolve().then() = a microtask: it runs after the host's
          // synchronous write()/publish() returned, i.e. after settings/updated.
          void Promise.resolve().then(flush)
        }
        return undefined
      })
      return () => {
        try {
          offUpdated?.()
        } catch {
          // best effort
        }
        try {
          offDocument?.()
        } catch {
          // best effort
        }
      }
    },

    /** Run the callback once a settings provider is mounted, through the adapter's deferred inject. */
    whenSettingsAvailable(callback: () => void): void {
      if (typeof ctx?.inject !== "function") {
        // No deferred-inject seam: try once immediately rather than never. SAY SO: this path and
        // the deferred one fail with the SAME sentence downstream ("settings service is
        // unavailable"), and a reader cannot tell a race from a missing seam without this line.
        rowLogLine("mpd-dsh-adapter", "[mpd-dsh-adapter] no ctx.inject seam: the settings registration runs immediately (the settings provider may not be mounted yet)")
        try {
          callback()
        } catch {
          /* the caller reports its own failure */
        }
        return
      }
      try {
        ctx.inject(["settings"], (scoped: any) => {
          try {
            // The property read THROWS on a Cordis ctx that did not declare the service, so it is
            // probed in its own guard: a throw here must not cost the callback its run.
            try {
              if (scopedSettings === undefined || scopedSettings === null) scopedSettings = scoped?.settings
            } catch {
              /* fall through to the ctx.get form */
            }
            if (scopedSettings === undefined || scopedSettings === null) {
              try {
                scopedSettings = typeof scoped?.get === "function" ? scoped.get("settings") : undefined
              } catch {
                /* the scoped ctx answers neither form */
              }
            }
            if (scopedSettings === undefined || scopedSettings === null) {
              rowLogLine("mpd-dsh-adapter", "[mpd-dsh-adapter] the settings inject fired but the SCOPED ctx yielded no settings service (property and get both empty) — the registration will fail as unavailable; this is the TUI-profile shape measured 2026-09-27")
            }
            callback()
          } catch {
            /* the caller reports its own failure */
          }
        })
      } catch {
        /* an unusable inject seam leaves the caller's own degradation path */
      }
    },

    /** Register a namespace and report the outcome as a value, never as a throw. */
    settingsRegister(
      namespace: string,
      schema: unknown,
      options?: { base?: unknown; applies?: string },
    ): { ok: true } | { ok: false; error: string } {
      /** The settings service, which the caller may find absent or unable to register. */
      const settings = settingsService()
      // NAME THE SHAPE. These were ONE sentence — "settings service is unavailable" — for a service
      // that is ABSENT and for one that is PRESENT but cannot register, and that ambiguity cost a
      // full investigation (docker/ui, 2026-09-27: the TUI profile's settings section rendered
      // `[命名空间未注册]` with all 25 knobs unset, and the log could not say which of the two it
      // was). Measured in the dsh-tui profile: the deferred inject fires IMMEDIATELY, so a
      // `settings` service IS present, and the failure is the second shape.
      if (settings === undefined || settings === null) {
        return { ok: false, error: "settings service is unavailable" }
      }
      if (typeof settings.register !== "function") {
        // THE MODEL ITSELF IS GONE, not racing. Harness 0.1.7-rc.2 replaced the namespace-registry
        // settings model with the CORDIS PATCH EDITOR: a plugin declares the fields it exposes in
        // its OWN row's schemastery `Config` with `.volatile()`, and the settings UI edits them per
        // profile ENTRY. `@deepseek-ai/dsh-settings@0.1.7-rc.2` exposes `describe()` and hangs the
        // rest off `configEditor` — measured on the installed package: NO `register(namespace, …)`.
        // Say that, with the replacement named, so the next reader does not re-run this hunt.
        return {
          ok: false,
          error: "the settings service is present but exposes no register() — harness 0.1.7-rc.2 replaced the namespace-registry model with the Cordis patch editor, where a plugin declares its editable fields in its own row Config with .volatile() (keys: " + Object.keys(settings).slice(0, 8).join(",") + ")",
        }
      }
      try {
        settings.register(namespace, schema, { ...(options?.base === undefined ? {} : { base: options.base }), ...(options?.applies === undefined ? {} : { applies: options.applies }) })
        return { ok: true }
      } catch (error) {
        return { ok: false, error: String((error as Error)?.message ?? error) }
      }
    },

    /** Apply write ops to a namespace this plugin does not register; conflicts are reported, never thrown. */
    async settingsMutate(
      namespace: string,
      ops: readonly { op: "set" | "unset"; path: readonly string[]; value?: unknown }[],
      expectedRevision?: number,
    ): Promise<DshSettingsMutateResult> {
      /** The settings service, or undefined when it cannot mutate. */
      const settings = settingsService()
      if (settings === undefined || settings === null || typeof settings.mutate !== "function") {
        return { ok: false, error: "settings service is unavailable" }
      }
      try {
        await settings.mutate(namespace, ops.map((op) => (op.op === "unset" ? { op: "unset", path: [...op.path] } : { op: "set", path: [...op.path], value: op.value })), expectedRevision)
        return { ok: true }
      } catch (error) {
        /** The error's name, read to recognize the host's revision conflict. */
        const name = String((error as { name?: unknown })?.name ?? "")
        /** Whether the failure was a revision conflict rather than a transport error. */
        const conflict = name === "SettingsConflictError" || /conflict/i.test(String((error as Error)?.message ?? ""))
        return { ok: false, error: String((error as Error)?.message ?? error), ...(conflict ? { conflict: true } : {}) }
      }
    },

    text: textBlock,
    userMessage,

    // ── agent plane: the per-agent scope and the throwing turn engine ────────
    // (contract D5/D8/D9: the agent's own SEAMS are routed; its DATA stays a direct
    // read on the handle this adapter hands out)
    agentScope(agent: unknown): DshAgentScope | undefined {
      // The ONE spelling of `agent.ctx.<seam>`: the all-or-nothing probe below keeps a
      // partial context from producing a scope that throws later.
      return scopeOfAgentContext(agent)
    },

    /** Contribute one section to ONE agent's own prompt scope; THROWS when that scope exposes no section(). */
    agentPromptSection(agent: unknown, section: DshPromptSection): () => void {
      // THROW, not a no-op: a section that silently vanished leaves the Lead with a
      // prompt that promises nothing — the same reasoning as `registerPromptSection`.
      return registerAgentSection(agent, section)
    },

    /** The durable delegation label the child carries itself; never throws. */
    subagentLabelOf(agent: unknown): string | undefined {
      /** The child's own session, or a miss when the agent carries none. */
      const session = (agent as { session?: any } | undefined)?.session
      if (session === undefined || session === null) return undefined
      // 1. THE CHILD'S OWN LOG is the authoritative identity, and it needs NO service. The harness
      //    appends `subagent/descriptor` in the factory's `setup` callback, which it AWAITS before
      //    publishing the agent — so the descriptor is already in this log when an `agent/created`
      //    listener runs. The subagent package states the FIRST descriptor is authoritative (the
      //    establishing provider appends exactly one), so an unlabelled first descriptor is a MISS
      //    rather than a reason to keep scanning.
      //    MEASURED WHY THIS IS PRIMARY (2026-10-17, live 0.2.1 spawn): the projection read below
      //    returned nothing for a child that demonstrably HAD a descriptor, so the seam no-opped and
      //    BOTH the persona section and the read-only deny silently vanished.
      try {
        /** This session's own events, when the session object exposes its log. */
        const events: unknown = typeof session.ownEvents === "function" ? session.ownEvents() : undefined
        if (Array.isArray(events)) {
          for (const event of events) {
            /** One log event, read defensively. */
            const candidate = event as { type?: unknown; data?: { label?: unknown } } | undefined
            if (candidate?.type !== "subagent/descriptor") continue
            /** The descriptor's label, the identity the spawn recorded. */
            const label = candidate.data?.label
            return typeof label === "string" && label !== "" ? label : undefined
          }
        }
      } catch {
        // A log that refuses the read falls through to the projection plane below.
      }
      // 2. FALLBACK: the session-projection registry, for a build whose session exposes no log.
      /** The projection registry; absent in a composition with no session projection plane. */
      const projections = service("sessionProjections")
      if (typeof projections?.stateOf !== "function") return undefined
      try {
        // The shipped `SubagentIdentityProjection` is FLAT: `{mode, label?, seq}`. There is no
        // `identity` wrapper, and an external (non-continuable) child may omit the label entirely, so both the
        // nullish state and a non-string label are ordinary misses.
        /** The folded identity of this child, or null when it carries no valid descriptor. */
        const state = projections.stateOf(session, "subagent")
        /** The label, accepted only when it is a non-empty string. */
        const label = (state as { label?: unknown } | null | undefined)?.label
        return typeof label === "string" && label !== "" ? label : undefined
      } catch {
        // A projection failure is a miss, never a spawn failure: the caller is a FILTER.
        return undefined
      }
    },

    /** Apply one tool restriction to ONE agent's own scope, mirroring the harness's own call. */
    restrictAgentTools(agent: unknown, filter: { allow?: readonly string[]; deny?: readonly string[] }): () => void {
      // Thin delegation: the rules live in ONE module-level applier, shared with the retained
      // tolerant form so the two can never drift on the "receiver is the agent's own tools" rule.
      return applyScopedRestriction(agent, filter)
    },

    /** Apply a deny to one agent's own scope, pruning the host's unknown names and KEEPING it. */
    restrictAgentToolsRetained(agent: unknown, names: readonly string[]): { applied: string[]; pruned: string[] } {
      return restrictAgentToolsRetained(agent, names)
    },

    /** Register the DEPLOYMENT PERSONA slot on one agent's own prompt. */
    applyPersonaSection(agent: unknown, text: string): () => void {
      // The section name and order are the HOST's own `PERSONA_PREFIX_SECTION` and
      // `SECTION_ORDERS.DEPLOYMENT_PERSONA_PREFIX`, spelled here because this repository may not
      // import the host package by bare specifier. Naming the same slot is what makes this a
      // REPLACEMENT of the deployment persona rather than a second one beside it.
      // `interpolate: false` keeps the persona literal: interpolation defaults ON and an unknown
      // `{{…}}` reference throws on every assembly, which would break the child's first step.
      return registerAgentSection(agent, { name: "deployment:persona-prefix", order: 0, text, interpolate: false })
    },

    /** Start an agent's next turn through `followup`, THROWING so a rejected submission stays loud. */
    startAgentTurn(agent: unknown, message: unknown): void {
      /** The agent's own turn seam, probed before it is called with the agent as receiver. */
      const followup = (agent as { followup?: unknown } | undefined)?.followup
      // THROWING on purpose (contract D9): the adopted plugin's own call site relies on
      // this throw inside its try/catch. `submitUserTurn` below stays the swallowing
      // boolean seam for callers that want one.
      if (typeof followup !== "function") throw new Error("mpd-dsh-adapter: the agent exposes no followup() — cannot start its next turn")
      ;(followup as (input: unknown) => unknown).call(agent, message)
    },

    /** Cancel an agent's turn or parked work, forwarding both arguments verbatim. */
    cancelAgentTurn(agent: unknown, cause: unknown, options?: unknown): void {
      /** The agent's own cancel seam, probed before it is called with the agent as receiver. */
      const cancel = (agent as { cancel?: unknown } | undefined)?.cancel
      if (typeof cancel !== "function") throw new Error("mpd-dsh-adapter: the agent exposes no cancel() — cannot cancel its turn")
      // Receiver-bound, both arguments verbatim; the agent's own error propagates.
      ;(cancel as (cause: unknown, options?: unknown) => unknown).call(agent, cause, options)
    },

    /** Steer an agent's nearest step, distinct from `followup`'s own new turn. */
    steerAgentTurn(agent: unknown, message: unknown): void {
      /** The agent's own steer seam, probed before it is called with the agent as receiver. */
      const steer = (agent as { steer?: unknown } | undefined)?.steer
      // Same THROWING discipline as startAgentTurn (contract D9): the adopted call sites
      // run inside their own try/catch and rely on the throw, so this seam must never
      // swallow a rejected steer into a boolean.
      if (typeof steer !== "function") throw new Error("mpd-dsh-adapter: the agent exposes no steer() — cannot steer its turn")
      ;(steer as (input: unknown) => unknown).call(agent, message)
    },

    /** Queue one message into an agent's inbox — the AGENT's `inject`, not cordis dependency injection. */
    injectAgentMessage(agent: unknown, message: unknown): void {
      // NOTE the two `inject` spellings: this is the AGENT's inject(message), not the
      // cordis ctx.inject(deps, callback) seam (which the facade passes through).
      const inject = (agent as { inject?: unknown } | undefined)?.inject
      if (typeof inject !== "function") throw new Error("mpd-dsh-adapter: the agent exposes no inject() — cannot queue a message for it")
      ;(inject as (input: unknown) => unknown).call(agent, message)
    },

    // ── turn plane ──────────────────────────────────────────────────────────
    submitUserTurn(agent: unknown, message: DshUserMessage): boolean {
      /** The agent's own turn seam; absent means the submission is reported as not delivered. */
      const followup = (agent as { followup?: unknown } | undefined)?.followup
      if (typeof followup !== "function") return false
      try {
        // Bound to the agent: the host's method reads `this`.
        ;(followup as (input: DshUserMessage) => unknown).call(agent, message)
        return true
      } catch {
        // A rejected submission must never escape into the caller (a command handler
        // or a pre-step listener) — the boolean is the whole contract.
        return false
      }
    },
  }

  return adapter
}

/** Service name other rows resolve with `ctx.get("mpdDsh")`. */
export const SERVICE_NAME = "mpdDsh"

/**
 * The mounted adapter when this composition provides one, else a row-private fallback.
 *
 * THE ONE RESOLUTION EVERY ROW USES. It replaces the expression each row used to carry
 * inline (`(typeof ctx.get === "function" ? ctx.get("mpdDsh") : undefined) ??
 * createDshAdapter(ctx)`, copy-pasted into sixteen rows) so the row-order contract and
 * the standalone-unit-test fallback are stated once.
 *
 * This is the EAGER read: the answer is sampled when the row's `apply` runs. A row that
 * needs the T-50 behaviour — re-probe on every use, so a transient "provider not ACTIVE
 * yet" miss is not locked in for the session — calls {@link createLazyDshAdapter}
 * instead.
 *
 * The fallback is LOUD (S3): a strict miss is followed by a NON-STRICT probe, and the one
 * diagnostic line names which miss it was (registered-but-not-ACTIVE, or no adapter in this
 * composition) before the row-private instance is built. Silently serving a second contact
 * surface beside the mounted one is exactly what this line exists to prevent; the fallback
 * itself is unchanged, because a composition without the service must still work.
 */
export function resolveDshAdapter(ctx: any, options: EagerAdapterOptions = {}): DshAdapter {
  /** The mounted adapter when one is provided and ACTIVE, else undefined. */
  const mounted = probeMpdDsh(ctx, true)
  if (mounted.value !== undefined) return mounted.value as DshAdapter
  /** The one diagnostic sink: the caller's, or this row's own file log (never a terminal, R5). */
  const warn = options.warn ?? ((line: string): void => rowLogLine("mpd-dsh-adapter", line))
  // A FALLBACK IS NEVER SILENT (S3). The non-strict probe names WHICH miss this is — a provider
  // that is registered but not ACTIVE yet, or a composition that carries no adapter at all — and
  // both still fall back (the standalone-unit-test contract), but the second one builds a SECOND
  // contact surface beside the mounted adapter, so it says so exactly like the lazy twin does.
  warn(probeMpdDsh(ctx, false).missing ? adapterFallbackWarning() : adapterPendingWarning())
  return createDshAdapter(ctx)
}

/** Options for {@link resolveDshAdapter}: where its one fallback diagnostic goes. */
export interface EagerAdapterOptions {
  /**
   * Warning sink; defaults to this row's own file log (`rowLogLine`), because AGENTS.md §6's R5 rule
   * forbids an MPD diagnostic on a terminal. A test injects a capture sink here.
   */
  warn?: (line: string) => void
}

/** The row is using the REAL mounted adapter (an ACTIVE strict read). */
export const ADAPTER_IDENTITY_MOUNTED = "mounted:mpdDsh"
/**
 * The service IS registered in this composition but its providing fiber is not ACTIVE yet, so a
 * strict read returns `undefined`. This is the transient miss T-50 is about: it must never be
 * reported as a missing row, and it must not be cached as a fallback for the session.
 */
export const ADAPTER_IDENTITY_PENDING = "pending:provider-not-active"
/** The service is not provided in this composition at all — the ONLY case where a row-order fix is provable. */
export const ADAPTER_IDENTITY_FALLBACK = "fallback:createDshAdapter"

/** Which of the three adapter resolutions a call is using; see the three constants above. */
export type AdapterIdentity = typeof ADAPTER_IDENTITY_MOUNTED | typeof ADAPTER_IDENTITY_PENDING | typeof ADAPTER_IDENTITY_FALLBACK

/**
 * The ONE wording of the "provider registered but not ACTIVE yet" diagnostic.
 *
 * Shared by BOTH resolutions (eager {@link resolveDshAdapter} and {@link createLazyDshAdapter}) so
 * the two cannot drift: a boot that resolves the adapter twice must not describe the same miss two
 * different ways.
 */
function adapterPendingWarning(): string {
  return "ADAPTER NOT YET ACTIVE: " + SERVICE_NAME + " is registered in this composition but its provider fiber"
    + " is not ACTIVE yet (the loader applies sibling rows concurrently; cordis answers undefined for a non-ACTIVE"
    + " provider). This call is served by a TEMPORARY adapter and every later call re-probes, so the mounted"
    + " adapter is picked up as soon as it activates — this transient miss needs NO row-order change (T-50)."
}

/**
 * The ONE wording of the "no adapter in this composition" diagnostic (S3).
 *
 * A row that reaches this branch builds its OWN adapter beside the tree's, which is exactly what the
 * one-contact-surface rule (AGENTS.md §6) exists to prevent — so both resolutions emit THIS line
 * rather than one of them falling back in silence.
 */
function adapterFallbackWarning(): string {
  return "ADAPTER FALLBACK (adapterIdentity=" + ADAPTER_IDENTITY_FALLBACK + "): " + SERVICE_NAME + " is not provided"
    + " in this composition, so this row built its OWN adapter beside the tree's: it bypasses the mounted adapter"
    + " (the one-contact-surface rule, AGENTS.md §6), it does NOT inherit the adapter row's config (defaultTimeoutMs)"
    + " and it keeps its own per-instance caches (the per-agent compaction-engine memo). This boot keeps working,"
    + " which is exactly why the branch is loud — fix the ROW ORDER (this row must sit BELOW mpd-dsh-adapter); the"
    + " canonical note lives in packages/mpd-ext-plugin/src/index.ts (resolveAdapter)."
}

/** Options for {@link createLazyDshAdapter}: the row label and an optional warning sink. */
export interface LazyAdapterOptions {
  /** Row label used in the one-line warning (e.g. "mpd-ext"). */
  label: string
  /** Warning sink; defaults to console.log, because a headless boot has no logger sink. */
  warn?: (line: string) => void
}

/**
 * One contained service probe. `strict: true` asks cordis for an ACTIVE provider only
 * (`get(name, strict = true)` drops a provider whose fiber state is not ACTIVE); `strict: false`
 * sees the registration regardless of fiber state, which is what makes the two miss modes
 * distinguishable. A probe NEVER throws out of here: a ctx that cannot answer (a scoped cordis
 * proxy, an inject-filtered ctx, a test double) is reported as a miss, never as a crash.
 */
function probeMpdDsh(ctx: unknown, strict: boolean): { value?: unknown; missing: boolean } {
  /** The ctx's own `get`, probed before it is called with the ctx as receiver. */
  const get = (ctx as { get?: unknown } | undefined)?.get
  if (typeof get !== "function") return { missing: true }
  try {
    /** The service the strict or non-strict read returned. */
    const value = (get as (name: string, strict?: boolean) => unknown).call(ctx, SERVICE_NAME, strict)
    return value === undefined || value === null ? { missing: true } : { value, missing: false }
  } catch {
    return { missing: true }
  }
}

/**
 * How THIS call reaches the shared adapter. Read it at surface/read time, never as an apply-time
 * snapshot: with a lazy resolution the answer legitimately changes during the boot.
 */
export function dshAdapterIdentity(ctx: unknown): AdapterIdentity {
  if (!probeMpdDsh(ctx, true).missing) return ADAPTER_IDENTITY_MOUNTED
  if (!probeMpdDsh(ctx, false).missing) return ADAPTER_IDENTITY_PENDING
  return ADAPTER_IDENTITY_FALLBACK
}

/**
 * The T-50 fix: resolve `mpdDsh` LAZILY on every use instead of once at apply.
 *
 * WHY: the loader applies sibling rows CONCURRENTLY and cordis returns `undefined` — never a throw —
 * for a provider whose fiber is not ACTIVE, so `ctx.get("mpdDsh")` can miss TRANSIENTLY even on a
 * correctly ordered tree. The previous `ctx.get("mpdDsh") ?? createDshAdapter(ctx)` resolved once at
 * apply, so such a miss handed that row a PRIVATE adapter for the whole session and said "row
 * missing / fix the ROW ORDER", which was the wrong diagnosis for a provider that was merely still
 * starting.
 *
 * HOW: the returned object is ONE stable facade whose property access resolves through
 * {@link probeMpdDsh} until a STRICT read succeeds; only that success is cached. A miss serves the
 * call through a temporary adapter and the NEXT access re-probes, so the mounted adapter is picked up
 * automatically the moment its fiber activates — no row-order change is required for a transient miss.
 * (This is the "lazy on first use" option of the register's fix; the alternative bounded retry is
 * unnecessary because every access already retries, including the tool handlers a row registered
 * during apply.)
 *
 * HONEST BOUND (T-50): six consecutive clean boots on the correctly ordered tree never observed the
 * window opening (evidence/wave2 t24, 6/6 `adapterIdentity=mounted:mpdDsh`, zero fallback lines). The
 * change is therefore justified by the CODE PATH — the loader's concurrent sibling apply and cordis's
 * non-ACTIVE `undefined` — not by an observed failure; the unit tests drive the miss shape directly.
 */
export function createLazyDshAdapter(ctx: unknown, options: LazyAdapterOptions): DshAdapter {
  /** Emit one diagnostic line, contained so a hostile sink cannot take the row down. */
  const warning = (line: string): void => {
    try {
      ;(options.warn ?? ((text: string) => rowLogLine("mpd-dsh-adapter", "[" + options.label + "] " + text)))(line)
    } catch { /* logging must never take a row down */ }
  }
  /** The adapter cached after the first STRICT hit; a miss is never cached. */
  let mounted: DshAdapter | undefined
  /** The fallback adapter serving calls until a strict read succeeds. */
  let temporary: DshAdapter | undefined
  /** Set after the one pending-provider warning, so it is emitted at most once. */
  let warnedPending = false
  /** Set after the one fallback warning, so it is emitted at most once. */
  let warnedMissing = false

  /** The adapter for this access: the mounted one when ACTIVE, else the temporary fallback. */
  const resolve = (): DshAdapter => {
    if (mounted !== undefined) return mounted
    /** The strict probe, which only an ACTIVE provider answers. */
    const active = probeMpdDsh(ctx, true)
    if (active.value !== undefined) {
      mounted = active.value as DshAdapter
      return mounted
    }
    temporary ??= createDshAdapter(ctx)
    // Distinguish the two miss modes: a non-strict hit proves the service IS registered (the
    // provider is starting), while a strict+non-strict miss proves it is absent from this
    // composition — only the latter earns the row-order hint.
    if (!probeMpdDsh(ctx, false).missing) {
      if (!warnedPending) {
        warnedPending = true
        warning(adapterPendingWarning())
      }
      return temporary
    }
    if (!warnedMissing) {
      warnedMissing = true
      warning(adapterFallbackWarning())
    }
    return temporary
  }

  return new Proxy({} as DshAdapter, {
    /** Resolve one member through the current adapter, binding methods so their receiver stays correct. */
    get(_target: DshAdapter, property: string | symbol): unknown {
      /** The resolved adapter viewed as a plain record for the member read. */
      const impl = resolve() as unknown as Record<PropertyKey, unknown>
      /** The member at that key, bound below when it is a method. */
      const value = impl[property as keyof typeof impl]
      return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(impl) : value
    },
    /** Report a member as present only when the current adapter actually carries it. */
    has(_target: DshAdapter, property: string | symbol): boolean {
      return property in (resolve() as unknown as Record<PropertyKey, unknown>)
    },
  })
}

/** Provide the adapter as the `mpdDsh` service and log the one boot line unless quiet. */
export function apply(ctx: any, config: { defaultTimeoutMs?: number; quiet?: boolean } = {}): void {
  /** The adapter instance every later `ctx.get("mpdDsh")` resolves. */
  const adapter = createDshAdapter(ctx, { ...(config.defaultTimeoutMs === undefined ? {} : { defaultTimeoutMs: config.defaultTimeoutMs }) })
  ctx.provide(SERVICE_NAME, adapter)
  // The loader applies sibling rows concurrently, so a capability snapshot taken
  // here would under-report. The row logs a stable line and callers read
  // capabilities() at use time (the QA probe prints them from a real boot).
  if (config.quiet !== true) {
    rowLogLine("mpd-dsh-adapter", "[mpd-dsh-adapter] " + SERVICE_NAME + " provided (harness seams resolved lazily, inject-free)")
  }
}
