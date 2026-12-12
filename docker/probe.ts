// docker/probe.ts — the MOUNTING-BOOT instrumentation plugin of the Docker client-install E2E.
//
// WHY THIS FILE EXISTS (§4/§7, "provability"): `dsh --profile web --dump-config` only COMPOSES
// rows and never executes plugin code, so it cannot witness a registered tool or an apply abort
// that takes the plugin tree down. The entrypoint therefore boots the installed profile with this
// plugin inserted through `--patch` and reads the lines below out of the boot log. This is a real
// MOUNT: the plugin's `apply` runs inside the booted process, next to the bundle's own rows, and
// it can only print a tool name after that name was actually registered.
//
// It is QA-only instrumentation and lives in the IMAGE (/opt/mpd-e2e/probe.ts), not in the tree
// under test: the repository copy can never supply its own verdict. Like the repository's own
// `packages/mpd-qa-roles-probe`, it reads the tool registry through the harness seam directly,
// because that is the seam under observation.
//
// Output contract (one line per fact; the entrypoint greps these exact prefixes):
//   [docker-probe] APPLIED=ok
//   [docker-probe] CORE_TOOLS=<present>/<total>
//   [docker-probe] CORE_TOOLS_MISSING=<csv|empty>
//   [docker-probe] TEAM_TOOLS_ROOT=<present>/<total>|absent generation=<generation>  (observation: the
//                                                  root plane is correctly empty for the graded set)
//   [docker-probe] AGENTS_AT_APPLY=<n>
//   [docker-probe] AGENT_TEAM_TOOLS=<present>/<total>|absent agent=<label> [MISSING=<csv>] generation=<generation>
//   [docker-probe] AGENT_TEAM_TOOLS=fail:<reason>   (fixture or restoration failed)
//                                                  (graded set follows `TEAM_GENERATION`: 9 roster/mailbox
//                                                  tools on roster-capable, 4 team_task_* on task-board-only)
//   [docker-probe] RETIRED_TOOLS_PRESENT=<csv|empty>
//   [docker-probe] ADAPTER_SERVICE=present|absent
//   [docker-probe] ADAPTER_CAPS=<csv>
//   [docker-probe] ADAPTER_TOOL_CALL=ok|fail:<reason>
//   [docker-probe] MCP_TOOLS=<present>/<total>
//   [docker-probe] MCP_TOOLS_MISSING=<csv|empty>
//   [docker-probe] MCP_REGISTERED=<csv of every mcp__<server>__<tool> name in the root registry>
//   [docker-probe] MCP_SERVER_COUNTS=<server>:<count>,…          (the server SET, not one name each)
//   [docker-probe] MCP_LIVE_SEARCH=ok:<n>|fail:<reason>          (a REAL mcp__ast_grep__search call)
//   [docker-probe] MCP_LIVE_SEARCH_CONTROL=ok:<n>|fail:<reason>  (negative control: 0 matches expected)
//   [docker-probe] MCP_LIVE_SEARCH_SHAPE=<keys/ok/isError/value keys>  (the envelope itself, so a
//                                                                     verdict is read from a
//                                                                     MEASURED shape rather than a
//                                                                     guess about one)
//   [docker-probe] AGENT_TEAMS=MOUNTED|ABSENT serviceName=<class>
//   [docker-probe] AGENT_TEAMS_METHODS=<csv>
//   [docker-probe] DONE=1

import { writeFileSync } from "node:fs"

/** The cordis plugin name this instrumentation registers under inside the booted harness. */
export const name: string = "mpd-docker-e2e-probe"
// An agent-scoped cordis ctx throws on any property not declared here, so `tools` must be injected
// to read the registry (measured lesson recorded in packages/mpd-qa-roles-probe/src/index.ts).
// `agents` is injected because the official team tools are AGENT-scoped: `agent/created` is where
// they become visible, and without this service the listener would not be mounted in time.
export const inject: readonly string[] = ["tools", "agents"]

/** One tool-registry read: `true`/`false` when the registry answered, `null` when it cannot answer. */
type ToolAnswer = boolean | null

/**
 * The tool-registry seam this probe reads. Every member stays optional because a compatible host
 * may expose only one of the two lookup spellings; a missing member is a `null` answer, never a crash.
 */
interface ToolRegistry {
  /** Scope-aware presence read (`get(name, scope)`); the harness resolves an agent's tools this way. */
  get?: (name: string, scope?: unknown) => unknown
  /** Scope-less presence read kept as the fallback spelling (`tools.get(name) !== undefined`). */
  has?: (name: string) => unknown
  /** The tool list visible in a scope — the count printed as `AGENT_VISIBLE_TOOLS`. */
  schemas?: (scope?: unknown) => readonly unknown[]
  /** DSH 0.3 lists definitions from its selected root registry. */
  getAll?: (scope?: unknown) => readonly unknown[]
}

/** An agent as observed at `apply` time and on `agent/created`; only identity fields are read. */
interface AgentLike {
  /** Stable agent id (preferred label source). */
  id?: unknown
  /** Human-facing label (second label source). */
  label?: unknown
  /** Name (last label source before the `?` placeholder). */
  name?: unknown
  /** The agent's OWN scoped ctx, where the official team tools are registered. */
  ctx?: { tools?: ToolRegistry }
}

/** The scoped ctx a cordis plugin's `apply` receives, narrowed to the seams this probe reads. */
interface ProbeContext {
  /** Root-plane tool registry; injected above, and allowed to be absent on an odd host. */
  tools?: ToolRegistry
  /** Live agent registry, used to enumerate the agents that already exist at apply time. */
  agents?: { list?: () => readonly AgentLike[] }
  /**
   * Event subscription. Declared REQUIRED on purpose: the probe calls it unguarded inside its own
   * try/catch, so a host without the seam must still throw into that catch exactly as before.
   */
  on: (event: string, listener: (payload: { agent: AgentLike }) => void) => unknown
  /** Cordis service lookup; guarded with `typeof === "function"` before every call. */
  get?: (name: string) => unknown
}

/** The outcome of waiting for a tool set: how many answered present, out of how many, and the rest. */
interface SettleResult {
  /** Number of names the registry answered present for. */
  present: number
  /** Number of names asked about. */
  total: number
  /** The names that were still missing when the budget expired. */
  missing: readonly string[]
}

// The bundle's own host-plane tools. These rows live in the bundle patch (host composition), so
// they are visible to a root-level registry read regardless of the agent-preset plane; they are
// the working set every mpd session is expected to have.
const CORE_TOOLS: readonly string[] = [
  "mpd_roles_list",
  "mpd_config_get",
  "mpd_workmate_list",
  "mpd_autoproject",
  "mpd_hashline_read",
  "mpd_memory_status",
]

// The three ACTIVE `@deepseek-ai/dsh-mcp-client` rows this bundle mounts, named by the tool each
// server exposes. The row's `serverName` is the MIDDLE segment of its tool names
// (`mcp__<serverName>__<tool>`), so these three are the row→capability proof: a server whose child
// process fails to spawn leaves the session without the tool while every composition assertion stays
// green, which is the gap this arm closes. `mcp-git`/`mcp-shell` are deliberately absent: those rows
// ship `disabled: true`, so they register no tools.
const MCP_TOOLS: readonly string[] = [
  "mcp__ast_grep__search",
  "mcp__lsp__get_diagnostics",
  "mcp__codegraph__codegraph_explore",
]

// The three ENABLED `@deepseek-ai/dsh-mcp-client` rows, by the `serverName` that becomes the MIDDLE
// segment of every tool they publish (`mcp__<serverName>__<tool>`). The naming arm below grades the
// WHOLE registered `mcp__*` surface against this set, which is what turns "three names answered" into
// "the row set that is switched on is exactly the row set that registered" — a disabled row that
// leaked tools (or an enabled one that registered under a different server name) is invisible to a
// presence check but not to this comparison.
const MCP_SERVERS: readonly string[] = ["ast_grep", "lsp", "codegraph"]

// The tool names the ast-grep server itself declares (`AST_GREP_MCP_TOOLS`), used to grade the
// smallest enabled surface exactly rather than by a count.
const AST_GREP_TOOLS: readonly string[] = ["search", "rewrite", "scan"]

// The pattern the LIVE search (§7 item 5) must find in the bundle's own ast-grep sources, and the
// negative control that must find NOTHING. The live arm exists because registering a name is not
// running a server: the engine (`sg`) is resolved PER CALL, so only a real call can prove the
// `BINARY_NOT_FOUND` class is closed on this machine.
const LIVE_SEARCH_PATTERN: string = "export const SEARCH_TOOL_NAME"
// A pattern no C-family source can contain, so a server that answered the same way twice is a stub.
const LIVE_SEARCH_CONTROL: string = "zzzNoSuchSymbolZzzMpdE2e"
// The language of the searched sources; `paths` has no implicit "." default, so it is always explicit.
const LIVE_SEARCH_LANGUAGE: string = "typescript"
// The env key the entrypoint fills with the directory to search; absent, the boot's cwd is used.
const LIVE_SEARCH_DIR_ENV: string = "MPD_E2E_PROBE_SEARCH_DIR"

// The OFFICIAL agent-team tool surface (docs/plan-0.1.7-adaptation.md §2.2), mounted by the official
// team-tools row for the host generation (`mpd-tool-agent-team` on harness 0.2.2-rc.1,
// `mpd-tool-agent-team-rc2` on 0.2.2-rc.2 — §4 D3/D4).
//
// MEASURED PLANE (2026-09-27, first Docker run): these names are registered in ONE EXACT AGENT
// SCOPE — the official team-tools plugin calls `scoped.tools.register(...)` on `agent.ctx` inside
// `install(agent, ctx, config)`, which the plugin runs per agent (`ctx.agents.list()`
// plus the `agent/created` event). A ROOT-level `ctx.tools.get("spawn_teammate")` therefore answers
// undefined BY DESIGN, and asserting them there would report a passing tree as broken. The probe
// measures them where they live — in the agent scope — and reports the root read separately so the
// distinction is visible in the evidence instead of being silently dropped.
//
// THE 0.2.2-rc.1 (ROSTER-CAPABLE) SET — graded only when the mounted service still exposes the
// roster/mailbox methods. `TEAM_TASK_BOARD_TOOLS` below is the 0.2.2-rc.2 set, and `readTeamSurface`
// decides which of the two is expected; neither list is ever used as a claim about the OTHER host.
const TEAM_TOOLS: readonly string[] = [
  "spawn_teammate",
  "send_message",
  "list_agents",
  "wait_agent",
  "interrupt_agent",
  "team_task_create",
  "team_task_list",
  "team_task_get",
  "team_task_update",
]

// THE 0.2.2-rc.2 (TASK-BOARD-ONLY) SET. The roster API was removed from `ctx.agentTeams`, so the
// renamed tool plugin ships ONLY these four names — a host that registers the roster tools on this
// generation, or loses one of these, fails the same grading.
const TEAM_TASK_BOARD_TOOLS: readonly string[] = [
  "team_task_create",
  "team_task_list",
  "team_task_get",
  "team_task_update",
]

// The vendored agent-teams tool names retired by §4 D5. Recorded as an OBSERVATION, never as a
// gate: their absence is the migration's property, not this lane's acceptance.
const RETIRED_TOOLS: readonly string[] = [
  "agent_teams_create",
  "agent_teams_send_message",
  "agent_teams_delete",
]

/**
 * The probe's message extractor, matching `String(error?.message ?? error)` exactly: an object
 * carrying a defined `message` is reported by that message, everything else by `String()`.
 *
 * @param error - The caught value (typed `unknown` because a `catch` binding has no static shape).
 * @returns The message text the probe prints after a `fail:` prefix.
 */
function messageOf(error: unknown): string {
  if (error !== null && typeof error === "object" && "message" in error) {
    // A cast is used because `in` narrows the KEY, not the property type: the read has no static shape.
    const message = (error as { message?: unknown }).message
    if (message !== undefined) return String(message)
  }
  return String(error)
}

/**
 * View an unknown service as a string-keyed bag, so dynamically probed members can be read at all.
 * Functions are accepted too, because `Object.entries` enumerates their own properties as well.
 *
 * @param value - The value read out of the service registry.
 * @returns The same value viewed as a bag, or `undefined` for a primitive.
 */
function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (value === null) return undefined
  /** The value's own type tag, tested against the two kinds that can carry properties. */
  const kind = typeof value
  // A cast is unavoidable: the service arrives from the harness registry as `unknown`, and every
  // member read below stays optional rather than restating a harness type that does not exist here.
  return kind === "object" || kind === "function" ? (value as Record<string, unknown>) : undefined
}

/** Tool-registry presence, using the adapter's own semantics (`tools.get(name) !== undefined`). */
function toolLookup(ctx: ProbeContext): (n: string) => ToolAnswer {
  // The root-plane registry, read once: the closures below keep answering from the SAME registry.
  const tools = ctx.tools
  if (tools === undefined || tools === null) return () => null
  // Optional CALLS (`tools.get?.(…)`) rather than re-binding the method: the receiver is preserved,
  // so a `this`-sensitive registry behaves exactly as it did before this conversion.
  if (typeof tools.get === "function") return (n: string): ToolAnswer => { try { return tools.get?.(n) !== undefined } catch { return false } }
  if (typeof tools.has === "function") return (n: string): ToolAnswer => { try { return tools.has?.(n) === true } catch { return false } }
  return () => null
}

/**
 * Every registered `mcp__<server>__<tool>` name, read from the registry's own model-facing schema
 * projection (`getAll()` or legacy `schemas()`, the same accessor `AGENT_VISIBLE_TOOLS` counts).
 *
 * @param ctx - The booted ctx whose root tool registry is read.
 * @returns The sorted `mcp__*` names, or `[]` when the host offers no enumeration seam — an empty
 *   answer is reported as a missing read by the entrypoint, never mistaken for "no MCP row".
 */
function mcpRegisteredNames(ctx: ProbeContext): readonly string[] {
  /** The root-plane registry; without an enumeration seam there is nothing to list. */
  const tools = ctx.tools
  if (!tools) return []
  // The projection, or `[]` when the accessor throws: an enumeration failure must not take the boot
  // down, because the entrypoint grades this line and a crash would hide the real state.
  let schemas: readonly unknown[] = []
  try { schemas = tools.getAll?.() ?? tools.schemas?.() ?? [] } catch { return [] }
  return schemas
    .map((entry) => asRecord(entry)?.name)
    .filter((name): name is string => typeof name === "string" && name.startsWith("mcp__"))
    .sort()
}

/**
 * The `<server>:<count>` pairs of a registered-name list, so the entrypoint can compare the SERVER
 * SET against the rows that ship enabled instead of trusting one name per server.
 *
 * @param names - The registered `mcp__<server>__<tool>` names.
 * @returns Comma-joined `server:count` pairs, sorted by server name.
 */
function mcpServerCounts(names: readonly string[]): string {
  /** How many tools each server publishes, keyed by its `serverName` segment. */
  const counts = new Map<string, number>()
  for (const name of names) {
    // `mcp__<server>__<tool>`: the middle segment is the row's `serverName` (a tool part may itself
    // contain underscores, which is why the split takes the segment by INDEX rather than the tail).
    const server = name.split("__")[1] ?? "?"
    counts.set(server, (counts.get(server) ?? 0) + 1)
  }
  return [...counts.entries()].sort().map(([server, count]) => server + ":" + count).join(",")
}

/**
 * The outcome of one `mcp__ast_grep__search` call: either a readable match count or the classified
 * reason it produced none.
 *
 * THE ORDER IS THE POINT, and it was arrived at by being wrong twice. A match LIST is positive evidence
 * that the server answered, so it wins over every marker — including `isError`, which the first version
 * of this arm believed was a pure failure flag and which the second version therefore let overrule a
 * perfectly readable result (measured: the source lane regressed from `ok:1` to `unreadable-result` the
 * moment that assumption entered the code). Only when no match list is readable does a classified
 * `error` object decide, because an MCP-level failure travels INSIDE a successful tool call as
 * `{"ok":false,"error":{"code":"BINARY_NOT_FOUND"}}` — the shape the very first version printed as
 * `unreadable-result`, hiding the one word a reader needs. `MCP_LIVE_SHAPE` is printed beside this
 * verdict so the next reader MEASURES the envelope instead of inferring it.
 *
 * @param call - The `executeTool` result to read.
 * @returns `{count}` on a readable match list, otherwise `{failure}` naming the classified cause.
 */
function searchOutcome(call: unknown): { readonly count: number } | { readonly failure: string } {
  /** The call result viewed as a bag, so the adapter's own markers can be read. */
  const bag = asRecord(call)
  /** The MCP payload, from the projected `value` or from the raw content part it travels in. */
  const payload = mcpPayload(bag)
  /** The payload's match list, when it carried one. */
  const matches = payload?.matches
  // A readable match list is the strongest evidence available and is accepted FIRST: whatever a marker
  // says, a server that returned matches ran.
  if (Array.isArray(matches)) return { count: matches.length }
  /** The classified error object a failed ast-grep call publishes. */
  const error = asRecord(payload?.error)
  if (error !== undefined) return { failure: failureText(error) }
  if (bag?.ok !== true || bag?.isError === true) return { failure: failureText(bag?.error) }
  return { failure: "unreadable-result" }
}

/**
 * A bounded, key-level description of a tool-call result: which members carried what, so a reader can
 * see the ENVELOPE the verdict came from without a raw dump of the payload.
 *
 * @param call - The `executeTool` result to describe.
 * @returns A one-line shape report, e.g. `keys=ok,isError,value,raw valueKeys=matches,truncated`.
 */
function callShape(call: unknown): string {
  /** The call result viewed as a bag; a non-object is named by its type. */
  const bag = asRecord(call)
  if (bag === undefined) return "type=" + typeof call
  /** The members actually present on the result itself. */
  const keys = Object.keys(bag).sort().join(",")
  /** The projected value viewed as a bag, when the adapter projected one. */
  const value = asRecord(bag.value)
  /** The shape of the projected value, or its own type when it is not an object. */
  const valueShape = value === undefined ? "type=" + typeof bag.value : "keys=" + Object.keys(value).sort().join(",") + " matches=" + (Array.isArray(value.matches) ? value.matches.length : "none")
  return "keys=" + keys + " ok=" + String(bag.ok) + " isError=" + String(bag.isError) + " value(" + valueShape + ")"
}

/**
 * The MCP payload of a tool-call result: the adapter's projected `value`, the MCP envelope nested in
 * that value, or the JSON document inside a content part of either the raw result or the value.
 *
 * @param bag - The call result viewed as a bag.
 * @returns The payload as a bag, or `undefined` when no shape carried one.
 */
function mcpPayload(bag: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  /** The projected value, when the adapter parsed the payload for us. */
  const projected = asRecord(bag?.value)
  // A payload that already carries `matches` is the searched document itself.
  if (projected !== undefined && Array.isArray(projected.matches)) return projected
  // THREE MORE PLACES THE DOCUMENT CAN SIT, tried rather than assumed: the MCP envelope nested in the
  // projected `value`, the harness's own raw result, and the raw result's nested `value`. The search
  // document is a JSON TEXT part in every one of them.
  /** Every content array this result could carry, outermost first. */
  const contentArrays: readonly unknown[] = [projected?.content, asRecord(bag?.raw)?.content, asRecord(asRecord(bag?.raw)?.value)?.content]
  for (const content of contentArrays) {
    if (!Array.isArray(content)) continue
    for (const part of content) {
      /** The text of one content part, the only member an MCP payload travels in. */
      const text = asRecord(part)?.text
      if (typeof text !== "string") continue
      try {
        /** The parsed payload, still untyped until the bag check below. */
        const parsed = asRecord(JSON.parse(text))
        if (parsed !== undefined) return parsed
      } catch {
        // A non-JSON content part is not the payload this arm reads; the next part is tried.
      }
    }
  }
  // Last resort: the projected value itself, even without a `matches` list — a classified `error`
  // object arrives exactly this way, and that is the branch a missing engine needs to be readable in.
  return projected
}

/**
 * The most informative text a failure value carries: a classified `{code, message}` object is named
 * by BOTH, because `String({code:"BINARY_NOT_FOUND"})` is `[object Object]` and loses the only part a
 * reader can act on.
 *
 * @param failure - The `error` member of a tool-call result.
 * @returns The classification and message, or `String(failure)` for a primitive.
 */
function failureText(failure: unknown): string {
  /** The failure viewed as a bag; a primitive is reported by `String()` below. */
  const bag = asRecord(failure)
  if (bag === undefined) return String(failure)
  /** The classified error code the ast-grep server publishes (`BINARY_NOT_FOUND`, …). */
  const code = typeof bag.code === "string" ? bag.code : ""
  /** The server's own message, which names what the code means for this machine. */
  const message = typeof bag.message === "string" ? bag.message : ""
  if (code !== "" || message !== "") return [code, message].filter((part) => part !== "").join(": ")
  return String(failure)
}

/**
 * Poll for a tool set instead of racing the loader: rows apply concurrently, so a sibling plugin
 * may register its tools after this one runs. A single immediate read would make the
 * instrumentation flaky — and therefore worthless as evidence.
 */
async function settle(has: (n: string) => ToolAnswer, names: readonly string[], budgetMs: number): Promise<SettleResult> {
  // The instant the poll gives up: ONE shared deadline, so the wall-clock cost stays the budget.
  const deadline = Date.now() + budgetMs
  while (Date.now() < deadline && !names.every((n) => has(n))) {
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  // The names still unanswered at the deadline — reported, never fatal.
  const missing = names.filter((n) => !has(n))
  return { present: names.length - missing.length, total: names.length, missing }
}

/**
 * What the OFFICIAL team service looks like from inside the booted process: the members that decide
 * which host generation is running. Read ONCE per probe, so every consumer of the generation — the
 * tool-set grading, the per-agent lines and the `TEAM_GENERATION=` line — reports the same answer.
 */
interface TeamSurface {
  /** Whether `ctx.get("agentTeams")` answered a non-null value at all. */
  mounted: boolean
  /** The service's own class name (`TeamService` for the real one), "" when nothing mounted. */
  serviceName: string
  /** The probed method names that answered as functions, in probe order. */
  methods: readonly string[]
  /** The lineage the method surface implies: roster API present, task board only, or nothing at all. */
  generation: "roster-capable" | "task-board-only" | "absent"
}

/** The roster/mailbox methods harness 0.2.2-rc.2 REMOVED; one present means the 0.2.2-rc.1 lineage. */
const ROSTER_METHODS: readonly string[] = ["listMembers", "spawnTeammate", "sendMessage", "waitForChange", "interrupt", "tryMembership"]

/** Every team-service member this probe tests for, listed once so no two lines can disagree. */
const TEAM_SERVICE_METHODS: readonly string[] = ["listMembers", "spawnTeammate", "sendMessage", "createTask", "getTask", "listTasks", "updateTask", "waitForChange", "interrupt", "tryMembership"]

/**
 * Read the official team service and derive the generation from its OWN method surface, never from a
 * package name: a name would be an assumption about the composition, the surface is the observation.
 *
 * @param ctx - The booted profile's scoped ctx, used only for `ctx.get("agentTeams")`.
 * @returns The mounted flag, class name, answered methods and the generation they imply.
 */
function readTeamSurface(ctx: ProbeContext): TeamSurface {
  /** The raw service value, kept untyped so a non-object still reads as MOUNTED. */
  const agentTeams: unknown = typeof ctx.get === "function" ? ctx.get("agentTeams") : undefined
  /** Mountedness is decided on the RAW value, so a non-object service still reads as MOUNTED. */
  const mounted = agentTeams !== undefined && agentTeams !== null
  /** The service viewed as a bag, so the dynamically probed methods can be read at all. */
  const bag = asRecord(agentTeams)
  /** The members that really answered as functions. */
  const methods: readonly string[] = mounted ? TEAM_SERVICE_METHODS.filter((method) => typeof bag?.[method] === "function") : []
  /** The generation: any roster method -> the rc.1 lineage; task board only -> the rc.2 lineage. */
  const generation: TeamSurface["generation"] = !mounted
    ? "absent"
    : ROSTER_METHODS.some((method) => methods.includes(method)) ? "roster-capable" : "task-board-only"
  return { mounted, serviceName: mounted ? String(bag?.constructor?.name ?? typeof agentTeams) : "", methods, generation }
}

/**
 * Wait for the official team service to appear, then read its surface ONCE. Rows apply concurrently,
 * so a single immediate read would report a healthy tree as `absent`; the wait is the same discipline
 * `settle` applies to the tool registry.
 *
 * @param ctx - The booted profile's scoped ctx.
 * @param budgetMs - How long to poll before accepting an `absent` answer.
 * @returns The first surface whose generation is not `absent`, else the last read (never throws).
 */
async function observeTeamSurface(ctx: ProbeContext, budgetMs: number): Promise<TeamSurface> {
  /** The instant the poll gives up: ONE shared deadline, so the wall-clock cost stays the budget. */
  const deadline = Date.now() + budgetMs
  /** The most recent read; `absent` until a row provides the service. */
  let surface = readTeamSurface(ctx)
  while (Date.now() < deadline && surface.generation === "absent") {
    await new Promise((resolve) => setTimeout(resolve, 250))
    surface = readTeamSurface(ctx)
  }
  return surface
}

/**
 * Exercise the mounted AST tool on a fixture with one known match and one known miss.
 * @param ctx - The running profile's scoped plugin context.
 * @param resultPath - A fresh file in the smoke test's isolated profile sandbox.
 * @returns A promise that settles after the evidence file is written.
 */
async function probeReleaseSearch(ctx: ProbeContext, resultPath: string): Promise<void> {
  try {
    /** The tool is deferred until the MCP stdio server completes discovery. */
    const readiness = await settle(toolLookup(ctx), ["mcp__ast_grep__search"], 60_000)
    /** The mounted adapter executes the actual registered MCP tool. */
    const adapter: unknown = ctx.get?.("mpdDsh")
    if (readiness.present !== 1 || typeof adapter !== "object" || adapter === null ||
        !("executeTool" in adapter) || typeof adapter.executeTool !== "function") {
      throw new Error("AST tool or mounted adapter unavailable")
    }
    /** The build-independent fixture under the smoke test's working directory. */
    const paths = [process.cwd()]
    /** The two calls share a path and differ only in the pattern. */
    const results: unknown[] = []
    for (const pattern of [LIVE_SEARCH_PATTERN, LIVE_SEARCH_CONTROL]) {
      /** The result carries engine success, match count or a classified failure. */
      const answer: unknown = await adapter.executeTool({
        name: "mcp__ast_grep__search", arguments: { pattern, language: LIVE_SEARCH_LANGUAGE, paths }, timeoutMs: 30_000,
      })
      results.push(searchOutcome(answer))
    }
    writeFileSync(resultPath, JSON.stringify(results) + "\n", { flag: "wx" })
  } catch (error) {
    writeFileSync(resultPath, JSON.stringify({ error: messageOf(error) }) + "\n", { flag: "wx" })
  }
}

/**
 * The plugin entry point: read the live tool registry, the adapter service and the official
 * agent-teams service from inside the booted process, and print one line per fact.
 *
 * @param ctx - The booted profile's scoped ctx (only the seams declared on `ProbeContext` are read).
 * @returns A promise that settles after every line was printed; it never rejects.
 */
export async function apply(ctx: ProbeContext): Promise<void> {
  /** The release lane asks only for the installed AST tool's result. */
  const releaseResult = process.env.MPD_RELEASE_PROBE_RESULT
  if (releaseResult !== undefined) {
    await probeReleaseSearch(ctx, releaseResult)
    return
  }
  try {
    console.log("[docker-probe] APPLIED=ok")
    // The registry reader every presence question below goes through (or a `null`-answering stub).
    const has = toolLookup(ctx)

    // The bundle's host-plane tools, waited for so a concurrent row cannot make the read flaky.
    const core = await settle(has, CORE_TOOLS, 30000)
    console.log("[docker-probe] CORE_TOOLS=" + core.present + "/" + core.total)
    console.log("[docker-probe] CORE_TOOLS_MISSING=" + core.missing.join(","))

    // The MCP capability surface. Waited for longer than the core rows on purpose: each MCP tool
    // appears only after its stdio child has spawned AND completed the MCP handshake, so a short
    // budget would report a slow-but-healthy server as missing.
    const mcp = await settle(has, MCP_TOOLS, 60000)
    console.log("[docker-probe] MCP_TOOLS=" + mcp.present + "/" + mcp.total)
    console.log("[docker-probe] MCP_TOOLS_MISSING=" + mcp.missing.join(","))

    // THE NAMING SURFACE (§7 item 2). Every registered `mcp__*` name is listed so the entrypoint can
    // grade the SHAPE (`mcp__<server>__<tool>`) and the SERVER SET (exactly the enabled rows) — a
    // check no presence probe can make, because it asks what the registry holds rather than whether
    // three names it already knew about answered.
    const registered = mcpRegisteredNames(ctx)
    console.log("[docker-probe] MCP_REGISTERED=" + registered.join(","))
    console.log("[docker-probe] MCP_SERVER_COUNTS=" + mcpServerCounts(registered))

    // WHICH TEAM GENERATION THIS HOST RUNS — read ONCE here, and every line below is derived from THIS
    // object: the expected tool set, the counts, the per-agent lines and the final `TEAM_GENERATION=`
    // line. A per-agent line therefore cannot grade one set while the generation line claims the other.
    const teamSurface = await observeTeamSurface(ctx, 5000)
    // The tool names the official plugin must register on THIS generation; EMPTY means `absent`, which
    // is reported as absent and never as a vacuous 0/0.
    const expectedTeamTools: readonly string[] = teamSurface.generation === "roster-capable"
      ? TEAM_TOOLS
      : teamSurface.generation === "task-board-only" ? TEAM_TASK_BOARD_TOOLS : []
    // The ROOT-plane read of those tools, reported as an OBSERVATION: the official plugin registers
    // them per agent, so a 0/N root read is the documented shape, not a failure.
    const teamRoot = await settle(has, expectedTeamTools, expectedTeamTools.length === 0 ? 0 : 5000)
    console.log("[docker-probe] TEAM_TOOLS_ROOT=" + (expectedTeamTools.length === 0 ? "absent" : teamRoot.present + "/" + teamRoot.total) + " generation=" + teamSurface.generation)

    // The AGENT-plane read: where those tools actually appear. ONE line per agent (label + count),
    // emitted for every agent that already exists and for every one created afterwards — the
    // entrypoint creates one through POST /api/session/create, which is what makes this reachable
    // without a live model turn.
    //
    // THE SCOPE KEY IS THE AGENT, and this is the second measured trap of this instrumentation:
    // `tools.get(name)` reads the GLOBAL view (`view(undefined)`), so a scope-local registration is
    // invisible to it — the first agent-scoped attempt reported 0/9 for a healthy tree. The harness
    // resolves an agent's tools as `ctx.tools.get(name, agent)` (see `dsh-file-reference-local`'s
    // `agent.ctx.tools.get("read", agent)` and `dsh-tool-call-timeout-policy`'s
    // `ctx.tools.get(exec.name, exec.agent)`), so that is what is graded here; the scope-less read is
    // printed alongside it so the difference is visible in the evidence instead of being guessed at.
    const rootTools = ctx.tools
    // Capture while Team mode is active. Nothing is publishable until the fixture is restored.
    const readScoped = (agent: AgentLike | undefined, label: string): readonly string[] => {
      if (agent === undefined || agent === null) {
        return [`AGENT_TEAM_TOOLS=unreadable agent=${label}`]
      }
      // `absent` IS NOT A PASS: with no official team service there is no generation whose tool set
      // could be graded, so the line SAYS so instead of printing a 0/0 a reader could read as a match.
      if (expectedTeamTools.length === 0) {
        return [`AGENT_TEAM_TOOLS=absent agent=${label} generation=absent`]
      }
      // The graded read: the harness's own scope-keyed lookup (`get(name, agent)`).
      const viaScope = (name: string): boolean => { try { return rootTools?.get?.(name, agent) !== undefined } catch { return false } }
      // The contrast read: the agent's OWN scoped ctx, whose global view is known to miss these names.
      const viaScopedCtx = (name: string): boolean => { try { return agent.ctx?.tools?.get?.(name) !== undefined } catch { return false } }
      // Team tools of THIS generation's expected set that the scope-keyed lookup could not see.
      const missing = expectedTeamTools.filter((name) => !viaScope(name))
      // …and the ones the scope-less lookup could not see (printed to make the plane difference explicit).
      const scopelessMissing = expectedTeamTools.filter((name) => !viaScopedCtx(name))
      // Scoped registry length, or -1 when the list accessor itself is unavailable.
      let visible = -1
      try {
        /** The tool schemas the live registry exposes to this agent, or undefined when it exposes none. */
        const schemas = rootTools?.getAll?.(agent) ?? rootTools?.schemas?.(agent)
        visible = schemas === undefined ? -1 : schemas.length
      } catch { visible = -1 }
      return [
        `AGENT_TEAM_TOOLS=${expectedTeamTools.length - missing.length}/${expectedTeamTools.length} agent=${label}${missing.length > 0 ? " MISSING=" + missing.join(",") : ""} generation=${teamSurface.generation} scopelessRead=${expectedTeamTools.length - scopelessMissing.length}/${expectedTeamTools.length}`,
        `AGENT_VISIBLE_TOOLS=${visible} agent=${label}`,
      ]
    }
    /** Keep unrelated agents visible without allowing them to supply the fixture's verdict. */
    const publishScoped = (lines: readonly string[], fixture: boolean): void => {
      for (const line of lines) console.log((fixture ? "[docker-probe] " : "[docker-probe:other] ") + line)
    }
    // The label printed beside every per-agent line: id, then label, then name, then `?`, capped at 40.
    const agentLabel = (agent: AgentLike | undefined): string => String(agent?.id ?? agent?.label ?? agent?.name ?? "?").slice(0, 40)
    try {
      // The agents that already exist when this plugin applies (usually none on a fresh boot).
      const existing = ctx.agents?.list?.() ?? []
      console.log("[docker-probe] AGENTS_AT_APPLY=" + existing.length)
      for (const agent of existing) publishScoped(readScoped(agent, agentLabel(agent)), false)
    } catch (error) {
      console.log("[docker-probe] AGENTS_AT_APPLY=fail:" + messageOf(error))
    }
    try {
      /** Only the first scratch session is a test fixture. Leave later sessions and children alone. */
      let firstSession = true
      ctx.on("agent/created", async ({ agent }) => {
        /** Reserve the fixture before any host call can trigger another creation. */
        const fixture = firstSession
        firstSession = false
        try {
          /** Newer hosts expose task tools only while Team mode is on. Exercise the real switch. */
          const adapter = ctx.get?.("mpdDsh") as {
            teamEnabled?: (agent: AgentLike) => boolean | undefined
            setTeamEnabled?: (agent: AgentLike, enabled: boolean) => Promise<boolean | undefined>
          } | undefined
          /** Restore the initial selection before returning the session to the test driver. */
          const enable = fixture && teamSurface.generation === "task-board-only" && adapter?.teamEnabled?.(agent) === false
          /** Discard both counts if activation, observation or restoration fails. */
          let lines: readonly string[]
          try {
            if (enable && await adapter?.setTeamEnabled?.(agent, true) !== true) throw new Error("Team mode did not activate")
            lines = readScoped(agent, agentLabel(agent))
          } finally {
            if (enable && await adapter?.setTeamEnabled?.(agent, false) !== false) throw new Error("Team mode did not reset")
          }
          publishScoped(lines, fixture)
        } catch (error) {
          publishScoped(["AGENT_TEAM_TOOLS=fail:" + messageOf(error)], fixture)
        }
      })
    } catch (error) {
      console.log("[docker-probe] AGENT_TEAM_TOOLS=trap-fail:" + messageOf(error))
    }

    console.log("[docker-probe] RETIRED_TOOLS_PRESENT=" + RETIRED_TOOLS.filter((n) => has(n) === true).join(","))

    // The adapter is the bundle's single contact surface with the harness seams (§6). A boot that
    // registered the bundle's rows but never mounted the adapter is a broken tree, so read the
    // mounted service and make ONE real internal tool call through it — the strongest
    // credential-free proof that the tool plane is live.
    // The RAW service, kept untyped: the presence line below reports on THIS value, and the two
    // member calls are made through it so their receivers are the service itself.
    const service: unknown = typeof ctx.get === "function" ? ctx.get("mpdDsh") : undefined
    console.log("[docker-probe] ADAPTER_SERVICE=" + (service === undefined || service === null ? "absent" : "present"))
    if (service !== undefined && service !== null) {
      // The capability accessor, narrowed by a cast to the one member being called (see the comment
      // on the call below for why the read is not optional-chained).
      const capabilityAccess = service as { capabilities?: () => unknown }
      // The capability bag, replaced by `{}` whenever the accessor is absent or throws.
      let caps: Record<string, unknown> = {}
      try { caps = typeof capabilityAccess.capabilities === "function" ? asRecord(capabilityAccess.capabilities()) ?? {} : {} } catch { caps = {} }
      console.log("[docker-probe] ADAPTER_CAPS=" + Object.entries(caps).filter(([, v]) => v === true).map(([k]) => k).join(","))
      // The internal tool call, UNGUARDED on purpose: a service without `executeTool` must throw
      // into the catch below exactly as the previous expression did. The cast is unavoidable —
      // the adapter service has no static type inside this image — and the call keeps the service
      // as its receiver, so `this`-dependent adapters are unaffected. It is declared OUTSIDE the try
      // so the live-MCP arm below drives the same receiver through one binding.
      /** The adapter viewed as the one member both tool arms call. */
      const callable = service as { executeTool: (input: { name: string; arguments: Record<string, unknown>; timeoutMs?: number }) => Promise<unknown> }
      try {
        // The adapter's own `{ok, error}` envelope: only those two members are read below.
        const call = await callable.executeTool({ name: "mpd_config_get", arguments: {} })
        // The envelope viewed as a bag, or `undefined` when the call produced no object at all.
        const callRecord = asRecord(call)
        console.log("[docker-probe] ADAPTER_TOOL_CALL=" + (callRecord?.ok === true ? "ok" : "fail:" + String(callRecord?.error ?? "no-result")))
      } catch (error) {
        console.log("[docker-probe] ADAPTER_TOOL_CALL=fail:" + messageOf(error))
      }
      // THE LIVE MCP CALL (§7 item 5). The naming arm proves a NAME is registered; THIS arm proves
      // the SERVER runs. ast-grep resolves its `sg` engine PER CALL, so a registered name with no
      // engine answers `BINARY_NOT_FOUND` — the class the developer host cannot settle because it
      // has no `sg` binary. Two calls are made: the graded one over the copy of the bundle's own
      // ast-grep sources, and a NEGATIVE control whose pattern no source file can contain, so a
      // server that echoed the same answer twice is reported as broken rather than as green.
      /** The tree the graded search runs over, set by the entrypoint before the boot. */
      const searchDir = process.env[LIVE_SEARCH_DIR_ENV] ?? process.cwd()
      /** Run one search and print its classified outcome under `label`. */
      const runSearch = async (pattern: string, label: string): Promise<void> => {
        try {
          /** The adapter's answer for this pattern, read for both its verdict and its match count. */
          const answer = await callable.executeTool({
            name: "mcp__ast_grep__search",
            arguments: { pattern, language: LIVE_SEARCH_LANGUAGE, paths: [searchDir] },
            timeoutMs: 120000,
          })
          // The one reader that decides between a match count and a classified failure.
          const outcome = searchOutcome(answer)
          if ("count" in outcome) console.log("[docker-probe] " + label + "=ok:" + outcome.count)
          else console.log("[docker-probe] " + label + "=fail:" + outcome.failure)
          // THE ENVELOPE, printed beside the verdict: this arm has been wrong twice about the shape a
          // result takes, and a reader who can see the members cannot repeat that.
          console.log("[docker-probe] " + label + "_SHAPE=" + callShape(answer))
        } catch (error) {
          console.log("[docker-probe] " + label + "=fail:" + messageOf(error))
        }
      }
      await runSearch(LIVE_SEARCH_PATTERN, "MCP_LIVE_SEARCH")
      await runSearch(LIVE_SEARCH_CONTROL, "MCP_LIVE_SEARCH_CONTROL")
    } else {
      console.log("[docker-probe] ADAPTER_CAPS=")
      console.log("[docker-probe] ADAPTER_TOOL_CALL=fail:adapter-service-absent")
      console.log("[docker-probe] MCP_LIVE_SEARCH=fail:adapter-service-absent")
      console.log("[docker-probe] MCP_LIVE_SEARCH_CONTROL=fail:adapter-service-absent")
      console.log("[docker-probe] MCP_LIVE_SEARCH_SHAPE=adapter-service-absent")
    }

    // THE OFFICIAL AGENT-TEAMS SERVICE, WHICHEVER GENERATION THIS HOST RUNS, printed from the ONE
    // observation taken before the tool grading (`teamSurface`). The ENABLED row mounts the team plugin
    // for the host generation (`@deepseek-ai/dsh-agent-team` on 0.2.2-rc.2, the earlier spelling
    // `@deepseek-ai/dsh-experimental-agent-team` on 0.2.2-rc.1), and both provide `ctx.agentTeams` as
    // `TeamService`. A COMPOSED row proves nothing about a load — this read is taken inside the running
    // process, and the class name plus the method set are the witness that the official service (not
    // some stub) answered. Reusing the stored surface is what makes these three lines and the per-agent
    // tool lines physically unable to disagree.
    console.log("[docker-probe] AGENT_TEAMS=" + (teamSurface.mounted ? "MOUNTED" : "ABSENT") + " serviceName=" + (teamSurface.serviceName || "unknown"))
    console.log("[docker-probe] AGENT_TEAMS_METHODS=" + teamSurface.methods.join(","))
    console.log("[docker-probe] TEAM_GENERATION=" + teamSurface.generation)
    console.log("[docker-probe] DONE=1")
  } catch (error) {
    // Never take the boot down: a probe that throws would turn an instrumentation failure into a
    // product failure and hide the real state of the tree under test.
    console.log("[docker-probe] ERROR=" + messageOf(error))
    console.log("[docker-probe] DONE=1")
  }
}
