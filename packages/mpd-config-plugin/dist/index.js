// packages/mpd-config-plugin/src/index.ts
import { existsSync as existsSync2, mkdirSync as mkdirSync3, readFileSync as readFileSync2, watch, writeFileSync as writeFileSync2 } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname as dirname3, join as join3, resolve as resolve5 } from "node:path";

// packages/mpd-dsh-adapter-plugin/src/index.ts
import { randomUUID } from "node:crypto";

// packages/mpd-dsh-adapter-plugin/src/scoped-helper.ts
import { realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
function helperTarget(checkout, value) {
  try {
    const root = realpathSync(checkout);
    const path = resolve(root, value);
    const local = relative(root, path);
    if (local === "" || local === ".." || local.startsWith(`..${sep}`) || isAbsolute(local) || local.split(sep).some((item) => item === ".mpd" || item === ".git"))
      return;
    let probe = path;
    while (probe !== root) {
      try {
        if (realpathSync(probe) !== probe)
          return;
      } catch (error) {
        if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT")
          throw error;
      }
      probe = dirname(probe);
    }
    return local.split(sep).join("/");
  } catch (error) {
    if (error instanceof Error)
      return;
    throw error;
  }
}
function helperFileRefusal(scope, name, args) {
  if (name === "structured_output")
    return;
  if (scope.current?.() === false)
    return "The original assignment no longer authorizes this helper.";
  const path = typeof args === "object" && args !== null && "file_path" in args && typeof args.file_path === "string" ? helperTarget(scope.checkout, args.file_path) : undefined;
  const allowed = path !== undefined && (name === "read" ? scope.read.includes(path) || scope.write.includes(path) : (name === "write" || name === "edit") && scope.write.includes(path));
  return allowed ? undefined : "This one-shot can use only the exact file tools and paths its owner delegated.";
}
// packages/mpd-dsh-adapter-plugin/src/index.ts
import { resolve as resolve3, sep as sep3 } from "node:path";

// packages/mpd-dsh-adapter-plugin/src/shared.ts
function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

// packages/mpd-mcp-shared/log-sink.ts
import { closeSync, mkdirSync, openSync, renameSync, rmSync, statSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute as isAbsolute2, join, relative as relative2, resolve as resolve2, sep as sep2 } from "node:path";
var LOG_SUBDIR = join(".mpd", "logs");
var DEFAULT_MAX_BYTES = 1024 * 1024;
var DEFAULT_MAX_LINE_BYTES = 8192;
var DEFAULT_RING_LINES = 64;
function truncationMarker(droppedBytes) {
  return ` … [mpd log sink: ${droppedBytes} more byte(s) truncated]`;
}
function resolveLogRoots(env = process.env, cwd) {
  let working = cwd;
  if (working === undefined) {
    try {
      working = process.cwd();
    } catch {
      working = undefined;
    }
  }
  const raw = [env.MPD_MCP_LOG_DIR, env.DSH_WORKSPACE_ROOT, working, tmpdir()];
  const roots = [];
  const seen = new Set;
  for (const candidate of raw) {
    if (typeof candidate !== "string" || candidate.trim().length === 0)
      continue;
    let absolute;
    try {
      absolute = resolve2(candidate);
    } catch {
      continue;
    }
    if (seen.has(absolute))
      continue;
    seen.add(absolute);
    roots.push(absolute);
  }
  return roots;
}
function tryOpenRoot(root, name) {
  try {
    const dir = join(root, LOG_SUBDIR);
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `${name}.log`);
    return { fd: openSync(file, "a"), file };
  } catch {
    return null;
  }
}
function owningRoot(roots, file) {
  for (const root of roots) {
    if (file === root)
      return root;
    const rel = relative2(root, file);
    if (rel !== "" && rel !== ".." && !rel.startsWith(`..${sep2}`) && !isAbsolute2(rel))
      return root;
  }
  return null;
}
var captured = null;
function openLogSink(name, options = {}) {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxLineBytes = options.maxLineBytes ?? DEFAULT_MAX_LINE_BYTES;
  const ringLines = options.ringLines ?? DEFAULT_RING_LINES;
  const timestamps = options.timestamps ?? true;
  const roots = options.roots ?? resolveLogRoots(options.env ?? process.env);
  let open = null;
  for (const root of roots) {
    const attempt = tryOpenRoot(root, name);
    if (attempt !== null) {
      open = attempt;
      break;
    }
  }
  let size = 0;
  if (open !== null) {
    try {
      size = statSync(open.file).size;
    } catch {
      size = 0;
    }
  }
  let accepted = 0;
  let droppedCount = 0;
  let rotations = 0;
  const ring = [];
  let undoCapture = null;
  let rebindOutcome = "skipped";
  let rebind = null;
  const remember = (record) => {
    if (ring.length >= ringLines) {
      ring.shift();
      droppedCount += 1;
    }
    ring.push(record);
  };
  const rotate = () => {
    if (open === null)
      return;
    try {
      closeSync(open.fd);
      rmSync(`${open.file}.1`, { force: true });
      renameSync(open.file, `${open.file}.1`);
      open = { fd: openSync(open.file, "a"), file: open.file };
      size = 0;
      rotations += 1;
      sink.rebindNow();
    } catch {
      try {
        open = { fd: openSync(open.file, "a"), file: open.file };
      } catch {
        open = null;
      }
    }
  };
  const append = (record) => {
    if (open === null) {
      remember(record);
      return;
    }
    const bytes = Buffer.byteLength(record, "utf8");
    if (size > 0 && size + bytes > maxBytes)
      rotate();
    if (open === null) {
      remember(record);
      return;
    }
    try {
      writeSync(open.fd, record);
      size += bytes;
    } catch {
      remember(record);
    }
  };
  const acceptedRoot = open === null ? null : owningRoot(roots, open.file);
  const sink = {
    name,
    file: open?.file ?? null,
    root: acceptedRoot,
    write(line) {
      try {
        const body = line.endsWith(`
`) ? line.slice(0, -1) : line;
        const capped = Buffer.byteLength(body, "utf8") > maxLineBytes ? capLine(body, maxLineBytes) : body;
        const record = `${timestamps ? `[${new Date().toISOString()}] ` : ""}${capped}
`;
        accepted += 1;
        append(record);
      } catch {}
    },
    fd() {
      return open?.fd ?? null;
    },
    written() {
      return accepted;
    },
    dropped() {
      return droppedCount;
    },
    rotations() {
      return rotations;
    },
    ring() {
      return [...ring];
    },
    stderrRebind() {
      return rebindOutcome;
    },
    restore() {
      if (undoCapture === null)
        return;
      undoCapture();
      undoCapture = null;
      if (captured === sink)
        captured = null;
    }
  };
  sink.attachCapture = (undo, onRebind) => {
    undoCapture = undo;
    rebind = onRebind;
  };
  sink.rebindNow = () => {
    if (rebind === null)
      return;
    rebindOutcome = rebind();
  };
  sink.setRebindOutcome = (outcome) => {
    rebindOutcome = outcome;
  };
  return sink;
}
function capLine(body, maxLineBytes) {
  const kept = Buffer.from(body, "utf8").subarray(0, maxLineBytes).toString("utf8");
  return kept + truncationMarker(Buffer.byteLength(body, "utf8") - Buffer.byteLength(kept, "utf8"));
}
// packages/mpd-dsh-adapter-plugin/src/index.ts
var DSH_SEAM_TOOLS = "tools";
var DSH_SEAM_WEB_SERVER = "webServer";
function hostWebRequestRejection(ctx, request) {
  try {
    const connection = ctx?.get?.("connection", false);
    if (!connection)
      return 401;
    const req = request;
    const headers = typeof req?.headers === "object" && req.headers !== null ? req.headers : {};
    if (typeof connection.requestRejection === "function")
      return connection.requestRejection({ headers }) ?? undefined;
    const server = ctx.get?.(DSH_SEAM_WEB_SERVER, false);
    if (!server || typeof ctx.bail !== "function")
      return 401;
    const admission = ctx.bail(server, "webserver/authorize", {
      headers,
      method: req.method,
      url: new URL(req.url ?? "/", "http://x"),
      transport: "http",
      socket: req.socket
    }, "required");
    if (admission?.kind === "allow" && admission.peer?.signal?.aborted === false)
      return;
    return admission?.kind === "deny" && admission.status === 403 ? 403 : 401;
  } catch {
    return 401;
  }
}
function dshSeamInject(...names) {
  return [...names];
}
var OBJECT_SCHEMA = { type: "object", properties: {} };
var DEFAULT_TOOL_TIMEOUT_MS = 120000;
var TEAM_TASK_METHODS = ["createTask", "getTask", "listTasks", "updateTask"];
function modelDeclaresNoEffort(catalog, provider, model) {
  const entry = catalog.providers.find((p) => p.id === provider)?.models.find((m) => m.id === model);
  return entry !== undefined && Array.isArray(entry.efforts) && entry.efforts.length === 0;
}
function routePositivelyListed(catalog, provider, model) {
  return catalog.providers.some((p) => p.id === provider && p.models.some((m) => m.id === model));
}
function adaptEffortWithCatalog(catalog, route) {
  const effort = typeof route.reasoningEffort === "string" ? route.reasoningEffort : "";
  if (effort === "")
    return route;
  if (!modelDeclaresNoEffort(catalog, route.provider, route.model))
    return route;
  const adapted = { ...route };
  delete adapted.reasoningEffort;
  rowLogLine("mpd-dsh-adapter", `mpd-dsh-adapter: ${route.provider}/${route.model} declares no reasoning efforts — the "${effort}" effort is omitted (a keyword this model cannot take fails the call)`);
  return adapted;
}
async function resolveRunRoute(dsh, primary, fallbacks = []) {
  const wellFormed = [];
  let dropped = 0;
  for (const entry of Array.isArray(fallbacks) ? fallbacks : []) {
    if (entry === null || typeof entry !== "object") {
      dropped += 1;
      continue;
    }
    const candidate = entry;
    if (typeof candidate.provider !== "string" || candidate.provider.trim() === "" || typeof candidate.model !== "string" || candidate.model.trim() === "" || candidate.reasoningEffort !== undefined && candidate.reasoningEffort !== null && typeof candidate.reasoningEffort !== "string") {
      dropped += 1;
      continue;
    }
    const effort = typeof candidate.reasoningEffort === "string" ? candidate.reasoningEffort.trim() : "";
    wellFormed.push({ provider: candidate.provider.trim(), model: candidate.model.trim(), ...effort === "" ? {} : { reasoningEffort: effort } });
  }
  let catalog;
  if (typeof dsh?.llmCatalog === "function") {
    try {
      catalog = await dsh.llmCatalog();
    } catch {
      catalog = undefined;
    }
  }
  let index = 0;
  if (catalog !== undefined && !routePositivelyListed(catalog, primary.provider, primary.model)) {
    const found = wellFormed.findIndex((candidate) => routePositivelyListed(catalog, candidate.provider, candidate.model));
    if (found >= 0)
      index = found + 1;
  }
  const winner = index === 0 ? primary : wellFormed[index - 1];
  if (index > 0) {
    rowLogLine("mpd-dsh-adapter", `mpd-dsh-adapter: ${primary.provider}/${primary.model} is not listed by the model catalog — agent-route fallback #${index} (${winner.provider}/${winner.model}) wins for this run`);
  }
  if (dropped > 0) {
    rowLogLine("mpd-dsh-adapter", `mpd-dsh-adapter: ${dropped} malformed fallback entr${dropped === 1 ? "y was" : "ies were"} dropped from the agent route's chain (never fatal — the run proceeds)`);
  }
  const route = catalog === undefined ? winner : adaptEffortWithCatalog(catalog, winner);
  return { route, index, fallback: index > 0, dropped };
}
var AGENT_UNCONFIGURED_CODE = "AGENT_UNCONFIGURED";
function agentUnconfiguredMessage(agent, detail) {
  return AGENT_UNCONFIGURED_CODE + ": " + agent + " is not usable — " + detail + "; nothing was written and no child was started. Configure it with /mpd-model, or set agentRoutes." + agent + " in .mpd/mpd.jsonc.";
}
function rosterNameHead(label) {
  if (typeof label !== "string")
    return "";
  return label.split(/[—–:|]|\s-\s/)[0]?.trim() ?? "";
}
function memberIdentityCandidates(identity) {
  const candidates = [];
  if (typeof identity?.role === "string" && identity.role.trim() !== "")
    candidates.push(identity.role.trim());
  const head = rosterNameHead(identity?.description);
  if (head !== "")
    candidates.push(head);
  if (typeof identity?.name === "string" && identity.name.trim() !== "")
    candidates.push(identity.name.trim());
  const seen = new Set;
  const unique = [];
  for (const candidate of candidates) {
    const key = candidate.toLowerCase();
    if (seen.has(key))
      continue;
    seen.add(key);
    unique.push(candidate);
  }
  return unique;
}
function resolveTeamMemberRoute(identity, agentRouteResolutionOf) {
  if (typeof agentRouteResolutionOf !== "function")
    return { status: "no-config-service" };
  for (const candidate of memberIdentityCandidates(identity)) {
    let answer;
    try {
      answer = agentRouteResolutionOf(candidate);
    } catch {
      continue;
    }
    if (answer === null || typeof answer !== "object")
      continue;
    const routeAnswer = answer;
    const agentName = typeof routeAnswer.agent === "string" && routeAnswer.agent !== "" ? routeAnswer.agent : candidate;
    if (routeAnswer.ok === true) {
      const provider = typeof routeAnswer.route?.provider === "string" ? routeAnswer.route.provider.trim() : "";
      const model = typeof routeAnswer.route?.model === "string" ? routeAnswer.route.model.trim() : "";
      if (provider === "" || model === "") {
        return {
          status: "unusable",
          member: candidate,
          reason: "invalid",
          detail: agentUnconfiguredMessage(agentName, "the mpdConfig service reported a usable agent route but returned no provider/model")
        };
      }
      const effort = typeof routeAnswer.route?.reasoningEffort === "string" ? routeAnswer.route.reasoningEffort.trim() : "";
      return {
        status: "routed",
        member: candidate,
        route: { provider, model, ...effort === "" ? {} : { reasoningEffort: effort } },
        fallbacks: Array.isArray(routeAnswer.route?.fallbacks) ? routeAnswer.route.fallbacks : []
      };
    }
    if (routeAnswer.ok === false) {
      if (routeAnswer.reason === "unrouted")
        continue;
      if (routeAnswer.reason === "unconfigured" || routeAnswer.reason === "invalid") {
        const detail = routeAnswer.reason === "invalid" ? String(routeAnswer.problem ?? "agentRoutes." + agentName) + " must be a string" : "missing " + (Array.isArray(routeAnswer.missing) && routeAnswer.missing.length > 0 ? routeAnswer.missing.map(String).join(", ") : "agentRoutes." + agentName + ".provider, agentRoutes." + agentName + ".model");
        return {
          status: "unusable",
          member: candidate,
          reason: routeAnswer.reason,
          detail: agentUnconfiguredMessage(agentName, detail)
        };
      }
    }
  }
  return { status: "unmatched" };
}
function textBlock(content) {
  return [{ type: "text", text: typeof content === "string" ? content : String(content ?? "") }];
}
function userMessage(input) {
  const content = textBlock(input?.text);
  for (const block of content)
    Object.freeze(block);
  Object.freeze(content);
  const source = { kind: "user", ...input?.source ?? {} };
  Object.freeze(source);
  const message = { id: randomUUID(), role: "user", content, source };
  return Object.freeze(message);
}
function sessionCwdOf(agent) {
  try {
    const cwd = agent?.session?.header?.cwd;
    return typeof cwd === "string" && cwd.length > 0 ? cwd : undefined;
  } catch {
    return;
  }
}
function workspaceRootOfAgent(agent) {
  const session = sessionCwdOf(agent);
  if (session !== undefined)
    return resolve3(session);
  const override = process.env.DSH_WORKSPACE_ROOT;
  if (typeof override === "string" && override.length > 0)
    return resolve3(override);
  return process.cwd();
}
function workspaceRootOf(exec) {
  if (exec?.agent !== undefined && exec?.agent !== null)
    return workspaceRootOfAgent(exec.agent);
  const override = process.env.DSH_WORKSPACE_ROOT;
  if (typeof override === "string" && override.length > 0)
    return resolve3(override);
  return process.cwd();
}
var rowLogSinks = new Map;
function rowLogLine(name, line) {
  try {
    const root = workspaceRootOf(undefined);
    let entry = rowLogSinks.get(name);
    if (entry === undefined || entry.root !== root) {
      entry = { root, sink: openLogSink(name, { roots: [root] }) };
      rowLogSinks.set(name, entry);
    }
    entry.sink.write(line);
  } catch {}
}
function unknownRestrictedNames(error) {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (!/names unknown global tool/.test(message))
    return;
  const head = message.split("; known global tools:")[0] ?? "";
  const names = [...head.matchAll(/"([^"]+)"/g)].map((match) => String(match[1] ?? "")).filter((name) => name !== "");
  return names.length > 0 ? names : undefined;
}
function applyScopedRestriction(agent, filter) {
  const context = scopeContextOf(agent);
  const tools = context?.tools;
  if (typeof tools?.restrict !== "function") {
    throw new Error("mpd-dsh-adapter: the agent's own scope exposes no tools.restrict() — cannot apply a tool restriction to it");
  }
  const applied = tools.restrict(filter);
  return typeof applied === "function" ? applied : noop;
}
function restrictAgentToolsRetained(agent, names) {
  let candidate = [...names];
  const pruned = [];
  for (let attempt = 0;; attempt += 1) {
    if (candidate.length === 0) {
      throw new Error("every name in the read-only deny was rejected as unknown, so nothing would be denied");
    }
    try {
      applyScopedRestriction(agent, { deny: candidate });
      return { applied: [...candidate], pruned };
    } catch (error) {
      const unknown = attempt === 0 ? unknownRestrictedNames(error) : undefined;
      if (unknown === undefined)
        throw error;
      const next = candidate.filter((name) => !unknown.includes(name));
      if (next.length === candidate.length)
        throw error;
      pruned.push(...candidate.filter((name) => unknown.includes(name)));
      candidate = next;
    }
  }
}
function workspaceRootsOf(agents) {
  if (agents === undefined || agents === null || typeof agents.list !== "function")
    return [];
  try {
    const list = agents.list();
    if (!Array.isArray(list))
      return [];
    const roots = new Set;
    for (const agent of list) {
      const cwd = sessionCwdOf(agent);
      if (cwd !== undefined)
        roots.add(resolve3(cwd));
    }
    return [...roots];
  } catch {
    return [];
  }
}
function workspaceRootForSessionOf(agents, sessionId) {
  if (typeof sessionId !== "string" || sessionId === "")
    return;
  if (agents === undefined || agents === null || typeof agents.list !== "function")
    return;
  try {
    const list = agents.list();
    if (!Array.isArray(list))
      return;
    for (const agent of list) {
      const id = agent?.session?.id;
      if (typeof id === "string" && id === sessionId) {
        return workspaceRootOfAgent(agent);
      }
    }
  } catch {
    return;
  }
  return;
}
function noop() {}
var GOAL_TOOL_NAMES = ["get_goal", "create_goal", "update_goal"];
function goalSnapshotOf(view) {
  if (view === null || view === undefined || typeof view !== "object")
    return;
  const raw = view;
  if (typeof raw.id !== "string" || raw.id === "")
    return;
  const snapshot = {
    id: raw.id,
    revision: typeof raw.revision === "number" ? raw.revision : 0,
    objective: typeof raw.objective === "string" ? raw.objective : "",
    phase: raw.phase === "paused" || raw.phase === "blocked" || raw.phase === "complete" ? raw.phase : "active",
    maxGoalRounds: typeof raw.maxGoalRounds === "number" ? raw.maxGoalRounds : 0
  };
  if (typeof raw.roundsStarted === "number")
    snapshot.roundsStarted = raw.roundsStarted;
  if (raw.activation === "armed" || raw.activation === "disarmed")
    snapshot.activation = raw.activation;
  const reason = raw.blockedReason;
  if (reason !== null && typeof reason === "object") {
    const code = reason.code;
    const message = reason.message;
    if (typeof code === "string" && code !== "" && typeof message === "string" && message !== "") {
      snapshot.blockedReason = { code, message };
    }
  }
  return snapshot;
}
function goalValueOf(value) {
  if (value === null || value === undefined || typeof value !== "object")
    return { goal: null };
  const raw = value;
  const activation = raw.activation === "armed" || raw.activation === "disarmed" ? raw.activation : undefined;
  const goal = goalSnapshotOf(raw.goal);
  if (goal === undefined)
    return activation === undefined ? { goal: null } : { goal: null, activation };
  if (activation !== undefined)
    goal.activation = activation;
  return activation === undefined ? { goal } : { goal, activation };
}
function scopeOfAgentContext(agent) {
  let context;
  try {
    context = agent?.ctx;
  } catch {
    return;
  }
  if (context === undefined || context === null)
    return;
  const kind = typeof context;
  if (kind !== "object" && kind !== "function")
    return;
  let on;
  let effect;
  let restrict;
  try {
    const scoped = context;
    on = scoped.on;
    effect = scoped.effect;
    restrict = scoped.tools?.restrict;
  } catch {
    return;
  }
  if (typeof on !== "function" || typeof effect !== "function" || typeof restrict !== "function")
    return;
  const tools = context.tools;
  return {
    context,
    tools: { restrict: (filter) => restrict.call(tools, filter) },
    on: (event, handler) => on.call(context, event, handler),
    effect: (fn, label) => effect.call(context, fn, label)
  };
}
function teamContextOf(raw) {
  return raw === "fresh" || raw === "fork" ? raw : undefined;
}
function teamStatusOf(raw) {
  return raw === "running" || raw === "provisioning" || raw === "failed" ? raw : "inactive";
}
function teamTaskStatusOf(raw) {
  return raw === "in_progress" || raw === "completed" || raw === "deleted" ? raw : "pending";
}
function teamStrings(raw) {
  return Array.isArray(raw) ? raw.filter((entry) => typeof entry === "string") : [];
}
function projectMembership(membership) {
  if (membership === undefined || membership === null)
    return;
  const role = membership.role;
  if (role !== "lead" && role !== "teammate")
    return;
  return { teamId: String(membership.id ?? membership.teamId ?? ""), role, name: String(membership.name ?? "") };
}
function teamMemberView(raw) {
  const row = raw ?? {};
  const context = teamContextOf(row.context);
  return {
    id: String(row.id ?? ""),
    name: String(row.name ?? ""),
    role: row.role === "lead" ? "lead" : "teammate",
    status: teamStatusOf(row.status),
    ...typeof row.description === "string" ? { description: row.description } : {},
    ...typeof row.provider === "string" ? { provider: row.provider } : {},
    ...context === undefined ? {} : { context },
    ...typeof row.model === "string" ? { model: row.model } : {},
    diagnostics: teamStrings(row.diagnostics)
  };
}
function teamTaskView(raw) {
  const row = raw ?? {};
  return {
    id: String(row.id ?? ""),
    revision: typeof row.revision === "number" ? row.revision : 0,
    subject: String(row.subject ?? ""),
    description: String(row.description ?? ""),
    status: teamTaskStatusOf(row.status),
    blockedBy: teamStrings(row.blockedBy),
    writeScopes: teamStrings(row.writeScopes),
    ...typeof row.ownerName === "string" ? { ownerName: row.ownerName } : {},
    ready: row.ready === true,
    writeScopeWarnings: teamStrings(row.writeScopeWarnings)
  };
}
function teamRows(teams, method, agent, project) {
  try {
    const rows = teams[method].call(teams, agent);
    return Array.isArray(rows) ? rows.map(project) : [];
  } catch {
    return [];
  }
}
function scopeContextOf(agent) {
  try {
    return agent?.ctx;
  } catch {
    return;
  }
}
function preStepWrapper(listener) {
  return async (payload, next) => {
    const fallback = { kind: "enter", messages: payload?.messages ?? [] };
    const downstream = typeof next === "function" ? await next() ?? fallback : fallback;
    try {
      const decided = await listener(payload ?? {}, downstream);
      return decided ?? downstream;
    } catch {
      return downstream;
    }
  };
}
function agentSystemPromptOf(agent) {
  const context = scopeContextOf(agent);
  if (context === undefined || context === null)
    return;
  try {
    const systemPrompt = context.systemPrompt;
    return typeof systemPrompt?.section === "function" ? systemPrompt : undefined;
  } catch {
    return;
  }
}
function registerAgentSection(agent, section) {
  const systemPrompt = agentSystemPromptOf(agent);
  if (systemPrompt === undefined) {
    throw new Error(`mpd-dsh-adapter: the agent's own scope exposes no systemPrompt.section() — cannot register prompt section "` + String(section?.name) + '" for it');
  }
  const registered = systemPrompt.section(section);
  return typeof registered === "function" ? registered : noop;
}
function normalizeSpawnResult(settled) {
  const value = settled ?? {};
  return {
    output: textOfOutput(value.output),
    structured: value.structured,
    stopReason: typeof value.stopReason === "string" ? value.stopReason : null
  };
}
function activationHandleOf(raw, subagents, parent) {
  const id = typeof raw?.childId === "string" ? raw.childId : typeof raw?.id === "string" ? raw.id : "";
  let disposed = false;
  let interrupted = false;
  const disposeOnce = async () => {
    if (disposed)
      return;
    disposed = true;
    await releaseActivation(raw);
  };
  const result = Promise.resolve(raw?.result).then(async (settled) => {
    await disposeOnce();
    return normalizeSpawnResult(settled);
  }, async (error) => {
    await disposeOnce();
    throw error;
  });
  return {
    id,
    result,
    interrupt() {
      if (interrupted)
        return;
      interrupted = true;
      const abortRaw = () => {
        try {
          if (typeof raw?.abort === "function")
            raw.abort();
        } catch {}
      };
      try {
        if (id !== "" && typeof subagents?.interrupt === "function") {
          const outcome = subagents.interrupt.call(subagents, id, { kind: "ancestor", agent: parent });
          if (outcome !== null && typeof outcome === "object" && typeof outcome.then === "function") {
            Promise.resolve(outcome).catch(abortRaw);
          }
        } else {
          abortRaw();
        }
      } catch {
        abortRaw();
      }
    }
  };
}
var CONTINUABLE_START_MEMBERS = ["startActivation", "startContinuable"];
function hasOneShotSpawn(subagents) {
  return typeof subagents?.startActivation === "function" || typeof subagents?.start === "function";
}
function hasSubagentSendMessage(subagents) {
  return typeof subagents?.sendMessage === "function";
}
function continuableStartMember(subagents) {
  for (const member of CONTINUABLE_START_MEMBERS)
    if (typeof subagents?.[member] === "function")
      return member;
  return;
}
function teamServiceSurfaceOf(service) {
  const bag = service ?? undefined;
  const has = (method) => {
    try {
      return bag !== undefined && bag !== null && typeof bag[method] === "function";
    } catch {
      return false;
    }
  };
  const send = has("sendMessage");
  const wait = has("waitForChange");
  const present = bag !== undefined && bag !== null;
  return {
    present,
    identity: has("tryMembership"),
    roster: has("listMembers"),
    taskBoard: TEAM_TASK_METHODS.every((method) => has(method)),
    createTask: has("createTask"),
    getTask: has("getTask"),
    listTasks: has("listTasks"),
    updateTask: has("updateTask"),
    send,
    wait,
    spawn: has("spawnTeammate"),
    interrupt: has("interrupt"),
    enableSwitch: has("isEnabled") && has("setEnabled"),
    messaging: send && wait
  };
}
function missingOfficialExecutorMethods(surface) {
  const missing = [];
  if (!surface.spawn)
    missing.push("spawnTeammate");
  if (!surface.send)
    missing.push("sendMessage");
  if (!surface.interrupt)
    missing.push("interrupt");
  if (!surface.wait)
    missing.push("waitForChange");
  return missing;
}
function officialTeamExecutable(surface) {
  return missingOfficialExecutorMethods(surface).length === 0;
}
function teamGenerationOf(surface) {
  if (!surface.present)
    return "absent";
  if (surface.taskBoard && !surface.identity && !surface.roster && !surface.send && !surface.wait && !surface.spawn && !surface.interrupt)
    return "task-board-only";
  return "partial";
}
var TEAM_UNSUPPORTED_GUIDANCE = {
  identity: "teamMembership() answers from the NATIVE executor's handle map, or undefined when that backend does not know the agent; gate on capabilities().teamRoster",
  roster: "roster reads answer [] with an `unsupported` marker; gate on capabilities().teamRoster, or use the NATIVE team executor (mpd's default) for member identity",
  "task-board": "board reads answer an empty result with an `unsupported` marker; gate on capabilities().teamTasks",
  send: "teamSendMessage() answers status `unsupported` and nothing is queued; gate on capabilities().teamMessaging",
  wait: "teamWaitForChange() answers `timedOut: true` immediately; gate on capabilities().teamWait",
  spawn: "teamSpawnTeammate() answers an empty member row; gate on capabilities().teamSpawn or use teamExecutor()",
  interrupt: "teamInterrupt() answers `inactive`; gate on capabilities().teamInterrupt or use teamExecutor()",
  "enable-switch": "teamEnabled() answers undefined (UNKNOWN) and setTeamEnabled() is a no-op returning undefined; gate on capabilities().teamEnableSwitch"
};
var reportedTeamCapabilities = new Set;
function unsupportedTeamAnswer(capability, surface) {
  const generation = teamGenerationOf(surface);
  const where = generation === "task-board-only" ? "0.2.2-rc.2 removed the roster/mailbox/spawn API (the service is task-board only)" : generation === "absent" ? "no agentTeams service is mounted in this composition" : "this host exposes only part of the official team surface";
  const reason = "the " + capability + " part of the official team surface is unavailable: " + where + " — " + TEAM_UNSUPPORTED_GUIDANCE[capability];
  if (!reportedTeamCapabilities.has(capability)) {
    reportedTeamCapabilities.add(capability);
    rowLogLine("mpd-dsh-adapter", "mpd-dsh-adapter: " + reason);
  }
  return { unsupported: true, capability, generation, reason };
}
function markedTeamRows(capability, surface) {
  const rows = [];
  Object.defineProperty(rows, "unsupported", { value: unsupportedTeamAnswer(capability, surface), enumerable: false, configurable: false, writable: false });
  return rows;
}
var officialExecutorFallbackReported = false;
function reportOfficialExecutorFallback(missing) {
  if (officialExecutorFallbackReported)
    return;
  officialExecutorFallbackReported = true;
  rowLogLine("mpd-dsh-adapter", "mpd-dsh-adapter: the mounted agentTeams service cannot execute the team roster (missing " + missing.join(", ") + ") — teamExecutor() falls through to the NATIVE backend. 0.2.2-rc.2's service is TASK-BOARD ONLY: the roster/mailbox API was removed, so presence is not servability");
}
function dualShapeActivationSpec(head, request) {
  return { ...head, ...request, request };
}
async function startContinuableChild(subagents, spec, action) {
  const member = continuableStartMember(subagents);
  if (member === undefined) {
    throw new Error(`mpd-dsh-adapter: the harness subagents service exposes neither startActivation() nor startContinuable() — ${action}`);
  }
  const argument = member === "startActivation" ? { ...spec, delivery: "parent" } : spec;
  return subagents[member].call(subagents, argument);
}
async function releaseActivation(activation) {
  const dispose = activation?.dispose;
  if (typeof dispose !== "function")
    return;
  try {
    await dispose.call(activation);
  } catch {}
}
var REPORTED_RETIRED_SPAWN_FIELDS = new Set;
function warnRetiredSpawnFields(spec) {
  for (const field of ["persona", "toolFilter"]) {
    if (spec[field] === undefined || REPORTED_RETIRED_SPAWN_FIELDS.has(field))
      continue;
    REPORTED_RETIRED_SPAWN_FIELDS.add(field);
    try {
      rowLogLine("mpd-dsh-adapter", `mpd-dsh-adapter: spawnAgent was given "${field}", which harness 0.2.1-rc.2 removed from the start request — it is NOT forwarded, so the child runs without it (the selected preset owns persona and tool composition now)`);
    } catch {}
  }
}
function textOfOutput(output) {
  if (typeof output === "string")
    return output;
  if (!Array.isArray(output))
    return "";
  const parts = [];
  for (const block of output) {
    const candidate = block;
    if (candidate?.type === "text" && typeof candidate.text === "string")
      parts.push(candidate.text);
  }
  return parts.join("");
}
function questionItemOf(raw) {
  if (raw === null || typeof raw !== "object")
    return;
  const fields = raw;
  if (typeof fields.id !== "string" || typeof fields.question !== "string")
    return;
  const options = questionOptionsOf(fields.options);
  return {
    id: fields.id,
    question: fields.question,
    ...typeof fields.header === "string" ? { header: fields.header } : {},
    ...options === undefined ? {} : { options },
    ...typeof fields.multiSelect === "boolean" ? { multiSelect: fields.multiSelect } : {}
  };
}
function questionOptionsOf(raw) {
  if (!Array.isArray(raw))
    return;
  const options = [];
  for (const entry of raw) {
    if (entry === null || typeof entry !== "object")
      continue;
    const fields = entry;
    if (typeof fields.label !== "string")
      continue;
    options.push({
      label: fields.label,
      ...typeof fields.description === "string" ? { description: fields.description } : {}
    });
  }
  return options;
}
function questionItemsOf(raw) {
  if (!Array.isArray(raw))
    return [];
  const items = [];
  for (const entry of raw) {
    const item = questionItemOf(entry);
    if (item !== undefined)
      items.push(item);
  }
  return items;
}
function questionAnswersOf(raw) {
  if (raw === null || typeof raw !== "object")
    return [];
  const items = raw.answers;
  if (!Array.isArray(items))
    return [];
  const answers = [];
  for (const entry of items) {
    if (entry === null || typeof entry !== "object")
      continue;
    const fields = entry;
    if (typeof fields.id !== "string")
      continue;
    const selected = Array.isArray(fields.selected) ? fields.selected.filter((label) => typeof label === "string") : [];
    answers.push({
      id: fields.id,
      selected,
      ...typeof fields.custom === "string" ? { custom: fields.custom } : {}
    });
  }
  return answers;
}
function errorCodeOf(error) {
  if (error === null || typeof error !== "object")
    return;
  const code = error.code;
  return typeof code === "string" && code.length > 0 ? code : undefined;
}
function errorTextOf(error) {
  if (error !== null && typeof error === "object") {
    const message = error.message;
    if (typeof message === "string" && message.length > 0)
      return message;
  }
  return String(error);
}
function abortSignalOf(raw) {
  return raw !== null && typeof raw === "object" && typeof raw.aborted === "boolean" ? raw : undefined;
}
function requestSessionIdOf(raw) {
  if (raw === null || typeof raw !== "object")
    return;
  const id = raw.id;
  return typeof id === "string" && id.length > 0 ? id : undefined;
}
function userQuestionRequestOf(raw) {
  const fields = raw !== null && typeof raw === "object" ? raw : undefined;
  const sessionId = requestSessionIdOf(fields?.agent);
  const signal = abortSignalOf(fields?.signal);
  return {
    questions: questionItemsOf(fields?.questions),
    ...sessionId === undefined ? {} : { sessionId },
    ...signal === undefined ? {} : { signal }
  };
}
function createDshAdapter(ctx, config = {}) {
  const defaultTimeoutMs = config.defaultTimeoutMs ?? DEFAULT_TOOL_TIMEOUT_MS;
  let scopedSettings;
  const settingsService = () => scopedSettings ?? service("settings");
  const service = (serviceName) => {
    if (typeof ctx?.get === "function") {
      try {
        const viaGet = ctx.get(serviceName);
        if (viaGet !== undefined && viaGet !== null)
          return viaGet;
      } catch {}
    }
    try {
      return ctx?.[serviceName];
    } catch {
      return;
    }
  };
  let scopedDshGo;
  const dshGoService = () => scopedDshGo ?? service("dshGo");
  const dshGoBoundCallbacks = new Set;
  const notifyDshGoBound = () => {
    for (const callback of [...dshGoBoundCallbacks]) {
      try {
        callback("dshGo");
      } catch {}
    }
  };
  const bindDshGoBridge = () => {
    if (typeof ctx?.inject !== "function")
      return;
    try {
      ctx.inject(["dshGo"], (scoped) => {
        let bound;
        try {
          bound = scoped?.dshGo;
        } catch {}
        if (bound === undefined || bound === null) {
          try {
            bound = typeof scoped?.get === "function" ? scoped.get("dshGo", false) : undefined;
          } catch {}
        }
        if (bound === undefined || bound === null)
          return;
        scopedDshGo = bound;
        notifyDshGoBound();
        return () => {
          if (scopedDshGo === bound)
            scopedDshGo = undefined;
        };
      });
    } catch {}
  };
  bindDshGoBridge();
  const configAgentRouteResolver = (workspace) => {
    const config2 = service("mpdConfig");
    if (config2 === undefined || config2 === null)
      return;
    if (typeof config2.agentRouteResolutionOf !== "function")
      return;
    return (member) => {
      try {
        const answer = config2.agentRouteResolutionOf.call(config2, member, workspace);
        return answer !== null && typeof answer === "object" && typeof answer.ok === "boolean" ? answer : undefined;
      } catch {
        return;
      }
    };
  };
  function requireService(serviceName, needed) {
    const found = service(serviceName);
    if (found === undefined || found === null) {
      throw new Error(`mpd-dsh-adapter: harness service "${serviceName}" is unavailable — ${needed}`);
    }
    return found;
  }
  const workspaceRoot = (exec) => workspaceRootOf(exec);
  const workspaceRootsAll = () => workspaceRootsOf(service("agents"));
  const workspaceRootForSession = (sessionId) => {
    try {
      return workspaceRootForSessionOf(service("agents"), sessionId);
    } catch {
      return;
    }
  };
  const rowLog = (name, line) => rowLogLine(name, line);
  function liveAgents() {
    const agents = service("agents");
    if (agents === undefined || typeof agents.list !== "function")
      return [];
    try {
      const list = agents.list();
      return Array.isArray(list) ? list.filter((entry) => entry !== undefined && entry !== null) : [];
    } catch {
      return [];
    }
  }
  function liveAgent(agentId) {
    const id = String(agentId ?? "");
    if (id === "")
      return;
    const agents = service("agents");
    if (agents !== undefined && typeof agents.get === "function") {
      try {
        const found = agents.get(id);
        if (found !== undefined && found !== null)
          return found;
      } catch {}
    }
    return liveAgents().find((candidate) => candidate.id === id);
  }
  function liveAgentExact(agentId) {
    const id = String(agentId ?? "");
    if (id === "")
      return;
    const agents = service("agents");
    if (agents === undefined || agents === null || typeof agents.get !== "function")
      return;
    try {
      const found = agents.get(id);
      return found === undefined || found === null ? undefined : found;
    } catch {
      return;
    }
  }
  const engineCache = new WeakMap;
  function presetEngineOf(handle) {
    const presets = service("agentPresets");
    if (presets === undefined || presets === null || typeof presets.serviceFor !== "function")
      return;
    try {
      const engine = presets.serviceFor(handle, "compaction");
      return engine === undefined || engine === null ? undefined : engine;
    } catch {
      return;
    }
  }
  function engineOfLiveHandle(agent) {
    if (agent === undefined || agent === null || typeof agent !== "object")
      return;
    const handle = agent;
    const cached = engineCache.get(handle);
    if (cached !== undefined)
      return cached;
    const isolated = presetEngineOf(handle);
    if (isolated !== undefined) {
      engineCache.set(handle, isolated);
      return isolated;
    }
    const scoped = handle.ctx;
    if (scoped === undefined || scoped === null)
      return;
    let engine;
    try {
      engine = typeof scoped.get === "function" ? scoped.get("compaction") : undefined;
    } catch {
      return;
    }
    if (engine === undefined || engine === null)
      return;
    engineCache.set(handle, engine);
    return engine;
  }
  function compactionEngineForAgent(agentId) {
    const id = String(agentId ?? "");
    if (id === "")
      return;
    const agent = liveAgent(id);
    if (agent === undefined || agent === null)
      return;
    return engineOfLiveHandle(agent);
  }
  function compactionEngineForLiveAgent(agent) {
    return engineOfLiveHandle(agent);
  }
  function contextPressureSession(target) {
    if (typeof target === "string") {
      const id = target.trim();
      if (id === "")
        return;
      const sessions = service("sessions");
      if (sessions !== undefined && sessions !== null && typeof sessions.get === "function") {
        try {
          const found = sessions.get(id);
          if (found !== undefined && found !== null)
            return found;
        } catch {}
      }
      return liveAgent(id)?.session;
    }
    if (target === undefined || target === null || typeof target !== "object")
      return;
    const session = target.session;
    if (session !== undefined && session !== null)
      return session;
    return target;
  }
  function finiteNumberOrNull(value) {
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  }
  function contextPressure(target) {
    const session = contextPressureSession(target);
    if (session === undefined)
      return { usedTokens: null, windowTokens: null, ratio: null, provenance: "unavailable" };
    const projections = service("sessionProjections");
    if (projections === undefined || projections === null || typeof projections.stateOf !== "function") {
      return { usedTokens: null, windowTokens: null, ratio: null, provenance: "unavailable" };
    }
    let state;
    try {
      state = projections.stateOf(session, "contextPressure");
    } catch {
      return { usedTokens: null, windowTokens: null, ratio: null, provenance: "unavailable" };
    }
    if (state === undefined || state === null || typeof state !== "object") {
      return { usedTokens: null, windowTokens: null, ratio: null, provenance: "unavailable" };
    }
    const stateFields = state;
    let snapshot;
    try {
      snapshot = typeof projections.snapshot === "function" ? projections.snapshot(session, ["contextPressure"]) : undefined;
    } catch {
      snapshot = undefined;
    }
    const snapshotValues = snapshot !== undefined && snapshot !== null && typeof snapshot === "object" ? snapshot.values : undefined;
    const view = snapshotValues !== undefined && snapshotValues !== null && typeof snapshotValues === "object" ? snapshotValues.contextPressure : undefined;
    const viewFields = view !== undefined && view !== null && typeof view === "object" ? view : undefined;
    const projectedTokens = finiteNumberOrNull(viewFields?.projectedTokens);
    const pressureTokens = finiteNumberOrNull(viewFields?.pressureTokens) ?? finiteNumberOrNull(stateFields.pressureTokens);
    const usedTokens = projectedTokens ?? pressureTokens;
    const windowTokens = finiteNumberOrNull(stateFields.contextWindow);
    if (windowTokens === null)
      return { usedTokens, windowTokens: null, ratio: null, provenance: "no-window" };
    const ratio = usedTokens !== null && usedTokens > 0 && windowTokens > 0 ? usedTokens / windowTokens : null;
    return { usedTokens, windowTokens, ratio, provenance: "observed" };
  }
  function onEvent(event, handler) {
    if (typeof ctx?.on !== "function")
      return;
    try {
      const disposer = ctx.on(event, handler);
      return typeof disposer === "function" ? disposer : () => {};
    } catch {
      return;
    }
  }
  function warnDshGo(detail) {
    try {
      rowLogLine("mpd-dsh-adapter", "mpd-dsh-adapter: dshGo degraded — " + detail);
    } catch {}
  }
  function callableMember(target, member) {
    if (typeof target !== "object" || target === null)
      return;
    const value = target[member];
    return typeof value === "function" ? value.bind(target) : undefined;
  }
  function capsPropertyOf(bridge) {
    if (typeof bridge !== "object" || bridge === null)
      return;
    const fields = bridge;
    return fields.caps !== undefined ? fields.caps : fields.capabilities;
  }
  function dshGoCapsOf(raw) {
    if (typeof raw !== "object" || raw === null)
      return null;
    const source = raw;
    const caps = {};
    if (typeof source.app === "string")
      caps.app = source.app;
    if (typeof source.locale === "string")
      caps.locale = source.locale;
    if (Array.isArray(source.components)) {
      const components = source.components.filter((name) => typeof name === "string");
      if (components.length > 0)
        caps.components = components;
    }
    if (Array.isArray(source.surfaces)) {
      const surfaces = source.surfaces.filter((name) => typeof name === "string");
      if (surfaces.length > 0)
        caps.surfaces = surfaces;
    }
    return caps;
  }
  const LLM_CATALOG_METHODS = ["listProviders", "listModels", "resolveModelInfo"];
  let llmCatalogWarned = false;
  function warnLlmCatalogOnce(detail) {
    if (llmCatalogWarned)
      return;
    llmCatalogWarned = true;
    try {
      rowLogLine("mpd-dsh-adapter", "mpd-dsh-adapter: llmCatalog degraded — " + detail);
    } catch {}
  }
  function catalogLabel(value, id) {
    return typeof value === "string" && value.length > 0 ? value : id;
  }
  async function llmCatalog() {
    const llm = service("llm");
    if (llm === undefined || llm === null) {
      warnLlmCatalogOnce("the harness llm service is unavailable");
      return { providers: [], degraded: true };
    }
    const missing = LLM_CATALOG_METHODS.filter((method) => typeof llm?.[method] !== "function");
    if (missing.length > 0) {
      warnLlmCatalogOnce("the harness llm service lacks " + missing.join(", "));
      return { providers: [], degraded: true };
    }
    let providers;
    try {
      providers = await llm.listProviders();
    } catch (error) {
      warnLlmCatalogOnce("listProviders() failed: " + errorMessage(error));
      return { providers: [], degraded: true };
    }
    if (!Array.isArray(providers)) {
      warnLlmCatalogOnce("listProviders() did not return an array");
      return { providers: [], degraded: true };
    }
    let degraded = false;
    const catalog = [];
    for (const rawProvider of providers) {
      const providerId = typeof rawProvider?.id === "string" ? rawProvider.id : undefined;
      if (providerId === undefined) {
        degraded = true;
        continue;
      }
      try {
        const models = await llm.listModels(providerId);
        if (!Array.isArray(models))
          throw new Error("listModels(" + providerId + ") did not return an array");
        const entries = [];
        for (const rawModel of models) {
          const modelId = typeof rawModel?.id === "string" ? rawModel.id : undefined;
          if (modelId === undefined) {
            degraded = true;
            continue;
          }
          let resolved;
          try {
            resolved = await llm.resolveModelInfo(providerId, modelId);
          } catch {
            degraded = true;
            continue;
          }
          const reasoning = resolved?.reasoning;
          const efforts = [];
          const rawEfforts = Array.isArray(reasoning?.efforts) ? reasoning.efforts : [];
          for (const rawEffort of rawEfforts) {
            const effortId = typeof rawEffort?.id === "string" ? rawEffort.id : undefined;
            if (effortId === undefined)
              continue;
            efforts.push({
              id: effortId,
              name: catalogLabel(rawEffort?.name, effortId),
              ...typeof rawEffort?.description === "string" ? { description: rawEffort.description } : {}
            });
          }
          const defaultEffort = typeof reasoning?.defaultEffort === "string" ? reasoning.defaultEffort : undefined;
          const contextWindow = finiteNumberOrNull(resolved?.context?.contextWindow);
          const maxOutputTokens = finiteNumberOrNull(resolved?.defaultMaxTokens);
          entries.push({
            id: modelId,
            name: catalogLabel(rawModel?.name, modelId),
            ...typeof rawModel?.description === "string" ? { description: rawModel.description } : {},
            efforts,
            ...defaultEffort === undefined ? {} : { defaultEffort },
            contextWindow,
            maxOutputTokens
          });
        }
        catalog.push({ id: providerId, name: catalogLabel(rawProvider?.name, providerId), models: entries });
      } catch {
        degraded = true;
        continue;
      }
    }
    return { providers: catalog, degraded };
  }
  function timeoutSignal(timeoutMs) {
    try {
      if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function")
        return AbortSignal.timeout(timeoutMs);
    } catch {}
    return;
  }
  const nativeMembers = new Map;
  const worktreeActivations = new Map;
  const officialMembers = new Map;
  const neverAborted = () => new AbortController().signal;
  const sessionIdOfAgent = (agent) => {
    const session = agent?.session;
    return typeof session?.id === "string" ? session.id : "";
  };
  function nativeTeamExecutor(reason, ready) {
    const subagentsOf = () => service("subagents");
    return {
      kind: "native",
      reason,
      providers: () => {
        const subagents = subagentsOf();
        const list = subagents?.list;
        if (typeof list !== "function")
          return [];
        try {
          const names = list.call(subagents);
          return Array.isArray(names) ? names.filter((entry) => typeof entry === "string") : [];
        } catch {
          return [];
        }
      },
      async spawn(caller, request) {
        if (!ready)
          throw new Error(`mpd-dsh-adapter: no team executor is available — ${reason}`);
        const subagents = requireService("subagents", `cannot raise team member "${request.name}"`);
        let agentOptions = request.agentOptions;
        if (agentOptions === undefined) {
          const outcome = resolveTeamMemberRoute({ role: request.role, description: request.description, name: request.name }, configAgentRouteResolver(workspaceRootOfAgent(caller)));
          if (outcome.status === "routed") {
            const resolved = await resolveRunRoute({ llmCatalog }, outcome.route, outcome.fallbacks);
            agentOptions = resolved.route;
          } else {
            const line = outcome.status === "unusable" ? `mpd-dsh-adapter: team member "${request.name}" inherits the staging session's route — its agent route is unusable: ${outcome.detail}` : outcome.status === "no-config-service" ? `mpd-dsh-adapter: team member "${request.name}" inherits the staging session's route — no mpdConfig service is mounted (is the mpd-config row present?)` : `mpd-dsh-adapter: team member "${request.name}" inherits the staging session's route — its role, description head and name name no roster member`;
            rowLogLine("mpd-dsh-adapter", line);
          }
        }
        const activationRequest = {
          prompt: textBlock(request.prompt),
          parent: caller,
          ...request.cwd === undefined ? {} : { cwd: request.cwd },
          ...agentOptions === undefined ? {} : { agentOptions },
          ...request.maxDepth === undefined ? {} : { maxDepth: request.maxDepth }
        };
        const provider = typeof request.provider === "string" && request.provider !== "" ? request.provider : "spawn";
        const childId = request.onOpening !== undefined && provider === "spawn" && typeof subagents.startActivation === "function" && typeof subagents.prompt === "function" ? randomUUID() : undefined;
        if (childId !== undefined)
          request.onOpening?.(childId);
        const spec = dualShapeActivationSpec({
          provider,
          ...childId === undefined ? {} : { childId },
          label: `${request.name} · ${request.teamId}`,
          signal: request.signal ?? neverAborted()
        }, activationRequest);
        const started = await startContinuableChild(subagents, spec, `cannot raise team member "${request.name}"`);
        const handle = String(started?.childId ?? started?.id ?? "");
        if (handle === "") {
          await releaseActivation(started);
          throw new Error(`mpd-dsh-adapter: the native backend raised "${request.name}" but reported no child id — the activation was RELEASED, so no slot is held`);
        }
        nativeMembers.set(handle, { teamId: request.teamId, memberId: request.memberId, name: request.name, description: request.description });
        if (request.cwd !== undefined && provider === "spawn" && typeof started.dispose === "function" && typeof started.result?.then === "function") {
          worktreeActivations.set(handle, started);
          const forget = () => {
            if (worktreeActivations.get(handle) === started)
              worktreeActivations.delete(handle);
          };
          Promise.resolve(started.result).then(forget, forget);
        }
        return { handle, executor: "native" };
      },
      async send(caller, handle, content, signal) {
        if (!ready)
          throw new Error(`mpd-dsh-adapter: no team executor is available — ${reason}`);
        const subagents = requireService("subagents", `cannot deliver a message to team member "${handle}"`);
        if (!hasSubagentSendMessage(subagents)) {
          throw new Error("mpd-dsh-adapter: the harness subagents service exposes no sendMessage() — cannot deliver to a team member");
        }
        await subagents.sendMessage.call(subagents, caller, handle, textBlock(content), { signal: signal ?? neverAborted() });
      },
      async interrupt(caller, handle) {
        if (!ready)
          throw new Error(`mpd-dsh-adapter: no team executor is available — ${reason}`);
        const subagents = requireService("subagents", `cannot interrupt team member "${handle}"`);
        if (typeof subagents.interrupt !== "function") {
          throw new Error("mpd-dsh-adapter: the harness subagents service exposes no interrupt() — cannot interrupt a team member");
        }
        subagents.interrupt.call(subagents, handle, { kind: "ancestor", agent: caller });
      },
      async releaseWorktreeActivation(teamId, memberId, handle) {
        const owner = nativeMembers.get(handle);
        if (owner?.teamId !== teamId || owner.memberId !== memberId)
          return;
        const agent = liveAgentExact(handle);
        if (agent?.status !== "idle" || !Array.isArray(agent.inbox?.nextTurn) || agent.inbox.nextTurn.length > 0 || !Array.isArray(agent.inbox.nextStep) || agent.inbox.nextStep.length > 0)
          return;
        await worktreeActivations.get(handle)?.dispose();
      },
      membership(agent) {
        const id = sessionIdOfAgent(agent);
        if (id === "")
          return;
        const entry = nativeMembers.get(id);
        return entry === undefined ? undefined : { teamId: entry.teamId, role: "teammate", name: entry.name };
      },
      members: () => [...nativeMembers.entries()].map(([handle, entry]) => ({ handle, teamId: entry.teamId, memberId: entry.memberId, name: entry.name }))
    };
  }
  function officialTeamExecutor() {
    return {
      kind: "official",
      reason: "official: the native seams are unavailable, so the mounted Agent Teams service executes the team",
      providers: () => [],
      async spawn(caller, request) {
        const teams = requireService("agentTeams", `cannot raise team member "${request.name}"`);
        if (typeof teams.spawnTeammate !== "function") {
          throw new Error("mpd-dsh-adapter: the Agent Teams service exposes no spawnTeammate() — cannot raise a team member");
        }
        if (request.cwd !== undefined) {
          rowLogLine("mpd-dsh-adapter", `mpd-dsh-adapter: the official executor cannot set cwd — team member "${request.name}" runs in the shared checkout instead of ${request.cwd}`);
        }
        const spawned = await teams.spawnTeammate.call(teams, caller, {
          name: request.name,
          description: request.description === "" ? request.name : request.description,
          prompt: request.prompt,
          ...request.signal === undefined ? {} : { signal: request.signal }
        });
        const handle = String(spawned?.id ?? spawned?.sessionId ?? spawned?.member?.id ?? "");
        if (handle === "")
          throw new Error(`mpd-dsh-adapter: the official backend raised "${request.name}" but reported no id`);
        officialMembers.set(handle, { teamId: request.teamId, memberId: request.memberId, name: request.name });
        return { handle, executor: "official" };
      },
      async send(caller, handle, content, signal) {
        const teams = requireService("agentTeams", `cannot deliver a message to team member "${handle}"`);
        if (typeof teams.sendMessage !== "function") {
          throw new Error("mpd-dsh-adapter: the Agent Teams service exposes no sendMessage() — cannot deliver to a team member");
        }
        await teams.sendMessage.call(teams, caller, { target: handle, content: textBlock(content), ...signal === undefined ? {} : { signal } });
      },
      async interrupt(caller, handle) {
        const teams = requireService("agentTeams", `cannot interrupt team member "${handle}"`);
        if (typeof teams.interrupt !== "function") {
          throw new Error("mpd-dsh-adapter: the Agent Teams service exposes no interrupt() — cannot interrupt a team member");
        }
        const target = officialMembers.get(handle)?.name ?? handle;
        teams.interrupt.call(teams, caller, target);
      },
      membership: (agent) => {
        const teams = service("agentTeams");
        const tryMembership = teams?.tryMembership;
        if (typeof tryMembership !== "function")
          return;
        try {
          const membership = tryMembership.call(teams, agent);
          if (membership === undefined || membership === null)
            return;
          const role = membership.role;
          if (role !== "lead" && role !== "teammate")
            return;
          return { teamId: String(membership.id ?? ""), role, name: String(membership.name ?? "") };
        } catch {
          return;
        }
      },
      members: () => [...officialMembers.entries()].map(([handle, entry]) => ({ handle, teamId: entry.teamId, memberId: entry.memberId, name: entry.name }))
    };
  }
  function scopedToolRegistry(agent) {
    const scope = scopeOfAgentContext(agent);
    if (scope === undefined)
      return;
    try {
      const tools = scope.context?.tools;
      return typeof tools?.execute === "function" ? tools : undefined;
    } catch {
      return;
    }
  }
  function hostToolDefinition(name) {
    try {
      const hostView = service("tools");
      return typeof hostView?.get === "function" ? hostView.get(name) : undefined;
    } catch {
      return;
    }
  }
  function toolDefinitionFor(name, agent) {
    if (agent === undefined)
      return hostToolDefinition(name);
    const scoped = scopedToolRegistry(agent);
    if (scoped === undefined)
      return hostToolDefinition(name);
    try {
      return scoped.get(name, agent);
    } catch {
      return;
    }
  }
  function toolReachable(name) {
    if (hostToolDefinition(name) !== undefined)
      return true;
    return liveAgents().some((candidate) => toolDefinitionFor(name, candidate) !== undefined);
  }
  function projectToolResult(raw) {
    const record = raw;
    if (record?.isError === true) {
      const error = record.error;
      return { ok: false, isError: true, error: error?.message ?? error ?? "tool error", raw };
    }
    return { ok: true, isError: false, value: record?.value, raw };
  }
  function toolRegistrySpeaksBatch(registry) {
    const candidate = registry;
    return typeof candidate?.setRoot === "function" || typeof candidate?.executable === "function" || typeof candidate?.resolve === "function";
  }
  async function executeToolCall(registry, input) {
    const rawArguments = input.arguments === undefined ? "{}" : typeof input.arguments === "string" ? input.arguments : JSON.stringify(input.arguments);
    const common = {
      ...input.agent === undefined ? {} : { agent: input.agent }
    };
    if (!toolRegistrySpeaksBatch(registry)) {
      return await registry.execute({
        name: input.name,
        arguments: input.arguments ?? {},
        callId: input.callId,
        ...input.signal === undefined ? {} : { signal: input.signal },
        ...common
      });
    }
    const batch = await registry.execute({
      calls: [{ type: "tool-call", id: input.callId, name: input.name, arguments: rawArguments }],
      signal: input.signal ?? new AbortController().signal,
      ...common
    });
    return batch?.results?.[0]?.result;
  }
  async function executeToolForAgent(input) {
    const callId = input.callId ?? "mpd-" + Math.random().toString(36).slice(2, 10);
    const signal = input.signal ?? timeoutSignal(input.timeoutMs ?? defaultTimeoutMs);
    const scoped = input.agent === undefined ? undefined : scopedToolRegistry(input.agent);
    if (scoped !== undefined) {
      try {
        const raw = await executeToolCall(scoped, {
          name: input.name,
          arguments: input.arguments ?? {},
          callId,
          ...signal === undefined ? {} : { signal },
          ...input.agent === undefined ? {} : { agent: input.agent }
        });
        return { result: projectToolResult(raw), via: "agent-scope" };
      } catch (error) {
        return { result: { ok: false, isError: true, error: errorMessage(error) }, via: "agent-scope" };
      }
    }
    const result = await adapter.executeTool({
      name: input.name,
      arguments: input.arguments ?? {},
      callId,
      ...signal === undefined ? {} : { signal },
      ...input.agent === undefined ? {} : { agent: input.agent },
      ...input.timeoutMs === undefined ? {} : { timeoutMs: input.timeoutMs }
    });
    return { result, via: "host-plane" };
  }
  const adapter = {
    capabilities() {
      const tools = service("tools");
      const subagents = service("subagents");
      const skills = service("skills");
      const presets = service("agentPresets");
      const commands = service("commands");
      const agents = service("agents");
      const compaction = service("compaction");
      const llmService = service("llm");
      const systemPrompt = service("systemPrompt");
      const agentTeams = service("agentTeams");
      const teamSurface = teamServiceSurfaceOf(agentTeams);
      const goalService = service("goals");
      const questionService = service("userQuestions");
      const dshGoBridge = dshGoService();
      const sample = liveAgents()[0];
      const sampleScoped = sample?.ctx;
      let scopedCompaction = false;
      try {
        scopedCompaction = sampleScoped !== undefined && typeof sampleScoped.get === "function" && sampleScoped.get("compaction") !== undefined;
      } catch {
        scopedCompaction = false;
      }
      return {
        tools: tools !== undefined,
        toolsRegister: typeof tools?.register === "function",
        toolsGuard: typeof tools?.guard === "function",
        toolsGet: typeof tools?.get === "function",
        toolsExecute: typeof tools?.execute === "function",
        toolsPreExecute: typeof ctx?.on === "function",
        toolsPostExecute: typeof ctx?.on === "function",
        subagents: subagents !== undefined,
        subagentsSpawn: hasOneShotSpawn(subagents),
        skills: skills !== undefined,
        skillsProvider: typeof skills?.registerProvider === "function",
        agentPresets: typeof presets?.resolve === "function",
        commands: commands !== undefined,
        commandsRegister: typeof commands?.register === "function",
        turnSubmit: liveAgents().some((candidate) => typeof candidate?.followup === "function"),
        agents: agents !== undefined && typeof agents?.list === "function",
        compaction: typeof compaction?.compactNow === "function",
        compactionForAgent: scopedCompaction,
        events: typeof ctx?.on === "function",
        llmCatalog: LLM_CATALOG_METHODS.every((method) => typeof service("llm")?.[method] === "function"),
        toolsRegisterHost: typeof tools?.register === "function",
        subagentsProvider: typeof subagents?.getProvider === "function" && typeof subagents?.list === "function",
        subagentsContinuable: continuableStartMember(subagents) !== undefined,
        teamExecutorNative: continuableStartMember(subagents) !== undefined,
        teamExecutorOfficial: officialTeamExecutable(teamSurface),
        subagentsInterrupt: typeof subagents?.interrupt === "function",
        llmListModels: typeof llmService?.listModels === "function",
        llmResolveCallConfig: typeof llmService?.resolveCallConfig === "function",
        systemPromptSection: typeof systemPrompt?.section === "function",
        agentScope: liveAgents().some((candidate) => scopeOfAgentContext(candidate) !== undefined),
        agentTurnStart: liveAgents().some((candidate) => typeof candidate?.followup === "function"),
        agentTurnCancel: liveAgents().some((candidate) => typeof candidate?.cancel === "function"),
        agentTurnSteer: liveAgents().some((candidate) => typeof candidate?.steer === "function"),
        agentTurnInject: liveAgents().some((candidate) => typeof candidate?.inject === "function"),
        agentPromptSection: liveAgents().some((candidate) => agentSystemPromptOf(candidate) !== undefined),
        agentPreStep: typeof ctx?.on === "function",
        agentPreStepScope: liveAgents().some((candidate) => typeof scopeContextOf(candidate)?.on === "function"),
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
        subagentsSendMessage: hasSubagentSendMessage(subagents),
        goals: typeof goalService?.get === "function",
        goalTools: GOAL_TOOL_NAMES.every((goalToolName) => toolReachable(goalToolName)),
        askUser: questionService !== undefined && questionService !== null,
        dshGo: dshGoBridge !== undefined && dshGoBridge !== null
      };
    },
    workspaceRoot,
    workspaceRootsAll,
    workspaceRootForSession,
    rowLog,
    liveAgents,
    agentWorkingDirectory: (agent) => {
      const directory = service("workingDirectory");
      if (typeof directory?.get !== "function" || agent.session === undefined)
        return;
      const cwd = directory.get(agent.session);
      return typeof cwd === "string" ? cwd : undefined;
    },
    holdColdTeamSession: async (sessionId) => {
      const persistence = service("sessionPersistence");
      if (typeof persistence?.open !== "function" || typeof persistence.stat !== "function")
        return;
      try {
        const options = { signal: AbortSignal.timeout(1000) };
        const stored = await persistence.stat(sessionId, options);
        if (stored?.formatStatus !== "current" || stored.header?.id !== sessionId || stored.location?.kind !== "jsonl")
          return;
        const handle = await persistence.open(sessionId, "write", options);
        if (typeof handle?.close !== "function")
          return;
        if (handle.id !== sessionId || handle.header?.id !== sessionId || handle.access !== "write") {
          await handle.close();
          return;
        }
        return async () => {
          await handle.close?.();
        };
      } catch {
        return;
      }
    },
    liveAgent,
    liveAgentExact,
    contextPressure,
    compactionEngineForAgent,
    compactionEngineForLiveAgent,
    onEvent,
    llmCatalog,
    goalState(agent) {
      const goals = service("goals");
      if (goals === undefined || typeof goals.get !== "function")
        return;
      try {
        const view = goals.get(agent);
        return goalSnapshotOf(view) ?? null;
      } catch {
        return;
      }
    },
    webRequestRejection(request) {
      return hostWebRequestRejection(ctx, request);
    },
    async goalControl(input) {
      if (input === null || typeof input !== "object" || typeof input.action !== "string") {
        return { ok: false, isError: true, error: "goalControl requires an action" };
      }
      if (input.agent === undefined)
        return { ok: false, isError: true, error: "goal tools require a calling agent" };
      let goalId = input.goalId;
      let revision = input.revision;
      const needsRef = input.action !== "create" && input.action !== "read";
      if (needsRef && (goalId === undefined || revision === undefined)) {
        const current = await executeToolForAgent({ name: "get_goal", agent: input.agent, callId: input.callId, signal: input.signal, timeoutMs: input.timeoutMs });
        if (!current.result.ok)
          return { ok: false, isError: true, error: current.result.error, via: current.via, raw: current.result.raw };
        const read = goalValueOf(current.result.value);
        if (read.goal === null)
          return { ok: false, isError: true, error: "no current goal", via: current.via, raw: current.result.raw };
        goalId = goalId ?? read.goal.id;
        revision = revision ?? read.goal.revision;
      }
      const toolName = input.action === "read" ? "get_goal" : input.action === "create" ? "create_goal" : "update_goal";
      const toolArguments = input.action === "read" ? {} : input.action === "create" ? { objective: input.objective, ...input.maxGoalRounds === undefined ? {} : { max_goal_rounds: input.maxGoalRounds } } : {
        goal_id: goalId,
        revision,
        action: input.action,
        ...input.objective === undefined ? {} : { objective: input.objective },
        ...input.maxGoalRounds === undefined ? {} : { max_goal_rounds: input.maxGoalRounds },
        ...input.blockedReason === undefined ? {} : { blocked_reason: input.blockedReason }
      };
      if (input.action === "create" && (typeof input.objective !== "string" || input.objective.trim() === "")) {
        return { ok: false, isError: true, error: "goalControl create requires a non-empty objective" };
      }
      if (needsRef && (goalId === undefined || revision === undefined)) {
        return { ok: false, isError: true, error: "goalControl " + input.action + " requires an exact goal id and revision" };
      }
      const call = await executeToolForAgent({
        name: toolName,
        arguments: toolArguments,
        agent: input.agent,
        callId: input.callId,
        signal: input.signal,
        timeoutMs: input.timeoutMs
      });
      if (!call.result.ok)
        return { ok: false, isError: call.result.isError, error: call.result.error, via: call.via, raw: call.result.raw };
      const value = goalValueOf(call.result.value);
      return {
        ok: true,
        isError: false,
        goal: value.goal,
        ...value.activation === undefined ? {} : { activation: value.activation },
        via: call.via,
        raw: call.result.raw
      };
    },
    llmListModels(provider) {
      const llm = requireService("llm", 'cannot list the models of provider "' + provider + '"');
      if (typeof llm.listModels !== "function")
        throw new Error("mpd-dsh-adapter: the harness llm service exposes no listModels()");
      return llm.listModels.call(llm, provider);
    },
    llmResolveCallConfig(config2, signal) {
      const llm = requireService("llm", "cannot resolve a call config");
      if (typeof llm.resolveCallConfig !== "function")
        throw new Error("mpd-dsh-adapter: the harness llm service exposes no resolveCallConfig()");
      return llm.resolveCallConfig.call(llm, config2, signal);
    },
    registerHostTool(definition) {
      const tools = requireService("tools", 'cannot register host tool "' + String(definition?.name) + '"');
      if (typeof tools.register !== "function")
        throw new Error("mpd-dsh-adapter: the harness tools service exposes no register()");
      const registered = tools.register(definition);
      return typeof registered === "function" ? registered : noop;
    },
    registerTool(definition) {
      const tools = requireService("tools", 'cannot register tool "' + String(definition?.name) + '"');
      if (typeof tools.register !== "function")
        throw new Error("mpd-dsh-adapter: the harness tools service exposes no register()");
      const output = definition.output ?? {};
      const render = typeof output.render === "function" ? output.render : (_args, value) => textBlock(value);
      const schema = output.schema ?? OBJECT_SCHEMA;
      return tools.register({
        name: definition.name,
        description: definition.description,
        parameters: definition.parameters ?? OBJECT_SCHEMA,
        output: { ...output, schema, render },
        ...definition.timeoutMs === undefined ? {} : { timeoutMs: definition.timeoutMs },
        execute: async (args, exec) => definition.execute(args ?? {}, exec ?? {})
      });
    },
    registerTools(definitions) {
      const disposers = definitions.map((definition) => adapter.registerTool(definition));
      return () => {
        for (const dispose of disposers)
          dispose();
      };
    },
    registerCommand(definition) {
      const commands = service("commands");
      if (commands === undefined || commands === null || typeof commands.register !== "function")
        return noop;
      const registered = commands.register({
        name: definition?.name,
        description: definition?.description,
        ...definition?.input === undefined ? {} : { input: definition.input },
        handler: (invocation) => {
          const host = invocation ?? { rawInput: "" };
          return definition.handler({
            ...host,
            submit: (message) => adapter.submitUserTurn(host.agent, message)
          });
        }
      });
      return typeof registered === "function" ? registered : noop;
    },
    registerPromptSection(section) {
      const systemPrompt = requireService("systemPrompt", 'cannot register prompt section "' + String(section?.name) + '"');
      if (typeof systemPrompt.section !== "function")
        throw new Error("mpd-dsh-adapter: the harness systemPrompt service exposes no section()");
      const registered = systemPrompt.section(section);
      return typeof registered === "function" ? registered : noop;
    },
    registerPromptContext(context) {
      const systemPrompt = service("systemPrompt");
      if (typeof systemPrompt?.context !== "function")
        return;
      const registered = systemPrompt.context(context);
      return typeof registered === "function" ? registered : noop;
    },
    guardTool(guard) {
      const tools = requireService("tools", "cannot install a tool guard");
      if (typeof tools.guard !== "function")
        throw new Error("mpd-dsh-adapter: the harness tools service exposes no guard()");
      return tools.guard((exec) => guard(exec ?? {}));
    },
    onPreToolExecute(listener) {
      if (typeof ctx?.on !== "function")
        return noop;
      return ctx.on("tools/pre-execute", async (exec, next) => {
        const downstream = typeof next === "function" ? await next() : undefined;
        try {
          listener(Object.freeze({ ...exec ?? {} }), downstream);
        } catch {}
        return downstream;
      });
    },
    onPostToolExecute(listener) {
      if (typeof ctx?.on !== "function")
        return noop;
      return ctx.on("tools/post-execute", async (exec, result, next) => {
        const downstream = typeof next === "function" ? await next() ?? { kind: "accept" } : { kind: "accept" };
        const decided = await listener(exec ?? {}, result ?? {}, downstream);
        return decided ?? downstream;
      });
    },
    onAgentPreStep(listener) {
      if (typeof ctx?.on !== "function")
        return noop;
      return ctx.on("agent/pre-step", preStepWrapper(listener));
    },
    registerAgentPreStep(agent, listener) {
      const context = scopeContextOf(agent);
      if (typeof context?.on !== "function") {
        throw new Error("mpd-dsh-adapter: the agent's own scope exposes no on() — cannot register its agent/pre-step listener");
      }
      return context.on("agent/pre-step", preStepWrapper(listener));
    },
    webServerOf() {
      try {
        if (typeof ctx?.get !== "function")
          return;
        return ctx.get("webServer", false) ?? ctx.get("httpServer", false);
      } catch {
        return;
      }
    },
    onServiceBound(names, callback) {
      const tracksDshGo = names.includes("dshGo");
      if (tracksDshGo)
        dshGoBoundCallbacks.add(callback);
      const release = () => {
        if (tracksDshGo)
          dshGoBoundCallbacks.delete(callback);
      };
      if (typeof ctx?.on !== "function")
        return release;
      const off = ctx.on("internal/service", (name) => {
        try {
          if (typeof name === "string" && names.includes(name))
            callback(name);
        } catch {}
      });
      const offBus = typeof off === "function" ? off : () => {};
      return () => {
        release();
        offBus();
      };
    },
    async askUserQuestion(request) {
      const questionService = service("userQuestions");
      if (questionService === undefined || questionService === null || typeof questionService.ask !== "function") {
        throw new Error("ask_user_question failed: no user-questions service");
      }
      let raw;
      try {
        raw = await questionService.ask({
          questions: request.questions,
          ...request.signal === undefined ? {} : { signal: request.signal }
        });
      } catch (error) {
        const code = errorCodeOf(error);
        const failure = Object.assign(new Error("ask_user_question failed: " + errorTextOf(error)), code === undefined ? {} : { code });
        throw failure;
      }
      return questionAnswersOf(raw);
    },
    onUserQuestionRequest(handler, label) {
      const off = onEvent("user-questions/request", (...args) => {
        const request = userQuestionRequestOf(args[0]);
        const next = args[args.length - 1];
        const nextEnvelope = async () => {
          if (typeof next !== "function") {
            throw new Error("ask_user_question failed: the user-questions waterfall supplied no next()");
          }
          return await next();
        };
        return handler(request, nextEnvelope);
      });
      if (off === undefined) {
        try {
          rowLogLine("mpd-dsh-adapter", `mpd-dsh-adapter: onUserQuestionRequest(${label ?? "anonymous"}) degraded — the harness event bus is unavailable (ctx.on), so no question will be routed to this answerer`);
        } catch {}
        return noop;
      }
      return off;
    },
    dshGoPresent() {
      const bridge = dshGoService();
      return bridge !== undefined && bridge !== null;
    },
    dshGoPanel(id, spec) {
      const bridge = dshGoService();
      if (bridge === undefined || bridge === null || typeof bridge.panel !== "function") {
        warnDshGo(`panel "${id}" not published — the bridge service is absent or exposes no panel()`);
        return false;
      }
      try {
        bridge.panel(id, spec);
        return true;
      } catch (error) {
        warnDshGo(`panel "${id}" not published — the bridge threw: ${errorTextOf(error)}`);
        return false;
      }
    },
    dshGoRefresh(id) {
      const bridge = dshGoService();
      if (bridge === undefined || bridge === null || typeof bridge.refresh !== "function")
        return;
      try {
        bridge.refresh(id);
      } catch {}
    },
    dshGoOn(id, handler) {
      const on = callableMember(dshGoService(), "on");
      if (on === undefined) {
        warnDshGo(`action "${id}" not registered — the bridge service is absent or exposes no on()`);
        return false;
      }
      try {
        on(id, handler);
        return true;
      } catch (error) {
        warnDshGo(`action "${id}" not registered — the bridge threw: ${errorTextOf(error)}`);
        return false;
      }
    },
    dshGoStrip(id, dataFn) {
      const strip = callableMember(dshGoService(), "strip");
      if (strip === undefined) {
        warnDshGo(`strip "${id}" not published — the bridge service is absent or exposes no strip()`);
        return false;
      }
      try {
        strip(id, dataFn);
        return true;
      } catch (error) {
        warnDshGo(`strip "${id}" not published — the bridge threw: ${errorTextOf(error)}`);
        return false;
      }
    },
    dshGoCaps() {
      const bridge = dshGoService();
      if (bridge === undefined || bridge === null) {
        warnDshGo("capabilities are unavailable — the bridge service is absent");
        return null;
      }
      let raw;
      try {
        const read = callableMember(bridge, "caps");
        raw = read !== undefined ? read() : capsPropertyOf(bridge);
      } catch (error) {
        warnDshGo(`capabilities are unavailable — the bridge threw: ${errorTextOf(error)}`);
        return null;
      }
      const caps = dshGoCapsOf(raw);
      if (caps === null) {
        warnDshGo("capabilities are unavailable — the bridge exposes neither caps() nor a caps object");
        return null;
      }
      return caps;
    },
    hasTool(toolName, agent) {
      return toolDefinitionFor(toolName, agent) !== undefined;
    },
    toolRuntime() {
      return {
        get: (toolName, agent) => toolDefinitionFor(toolName, agent),
        execute: (input) => adapter.executeTool({ ...input, timeoutMs: defaultTimeoutMs }).then((result) => result.raw)
      };
    },
    async executeTool(input) {
      const tools = service("tools");
      if (tools === undefined || typeof tools.execute !== "function") {
        return { ok: false, isError: true, error: "the harness tool runtime has no execute()" };
      }
      const callId = input.callId ?? "mpd-" + Math.random().toString(36).slice(2, 10);
      const signal = input.signal ?? timeoutSignal(input.timeoutMs ?? defaultTimeoutMs);
      try {
        const raw = await executeToolCall(tools, {
          name: input.name,
          arguments: input.arguments ?? {},
          callId,
          ...signal === undefined ? {} : { signal },
          ...input.agent === undefined ? {} : { agent: input.agent }
        });
        return projectToolResult(raw);
      } catch (error) {
        return { ok: false, isError: true, error: errorMessage(error) };
      }
    },
    async spawnAgentAsync(spec) {
      const subagents = requireService("subagents", 'cannot spawn subagent "' + String(spec?.label) + '"');
      const route = {
        ...spec.provider === undefined ? {} : { provider: spec.provider },
        ...spec.model === undefined ? {} : { model: spec.model },
        ...spec.agentOptions ?? {}
      };
      const provider = spec.mode ?? "spawn";
      const prompt = typeof spec.prompt === "string" ? textBlock(spec.prompt) : spec.prompt;
      const signal = spec.signal ?? neverAborted();
      if (typeof subagents.startActivation === "function") {
        warnRetiredSpawnFields(spec);
        const activationRequest = {
          prompt,
          parent: spec.parent,
          ...spec.cwd === undefined ? {} : { cwd: spec.cwd },
          ...Object.keys(route).length === 0 ? {} : { agentOptions: route },
          ...spec.agentPreset === undefined ? {} : { agentPreset: spec.agentPreset },
          ...spec.outputSchema === undefined ? {} : { outputSchema: spec.outputSchema },
          ...spec.maxDepth === undefined ? {} : { maxDepth: spec.maxDepth }
        };
        const files = spec.helperFiles;
        if (files === undefined) {
          const activation = await subagents.startActivation.call(subagents, dualShapeActivationSpec({ provider, label: spec.label, signal, delivery: "parent" }, activationRequest));
          return activationHandleOf(activation, subagents, spec.parent);
        }
        if (provider !== "spawn" || typeof service("tools")?.guard !== "function")
          throw new Error("scoped one-shot requires native child and tool-guard support");
        if (files.current?.() === false)
          throw new Error("the original helper assignment changed before admission");
        const childId = randomUUID();
        const offGuard = adapter.guardTool((exec) => sessionIdOfAgent(exec.agent) === childId ? helperFileRefusal(files, exec.name, exec.arguments) : undefined);
        let installed = false;
        const offCreated = onEvent("agent/created", (payload) => {
          const child = payload?.agent;
          if (sessionIdOfAgent(child) !== childId)
            return;
          const allow = files.write.length > 0 ? ["read", "write", "edit"] : files.read.length > 0 ? ["read"] : [];
          applyScopedRestriction(child, { allow });
          installed = true;
        });
        try {
          if (offCreated === undefined)
            throw new Error("scoped one-shot requires the native agent creation hook");
          const activation = await subagents.startActivation.call(subagents, dualShapeActivationSpec({ provider, label: spec.label, signal, delivery: "caller", childId }, { ...activationRequest, cwd: files.checkout }));
          if (!installed) {
            await releaseActivation(activation);
            throw new Error("the host did not publish the reserved scoped helper");
          }
          const handle = activationHandleOf(activation, subagents, spec.parent);
          return { ...handle, result: handle.result.finally(offGuard) };
        } catch (error) {
          offGuard();
          throw error;
        } finally {
          offCreated?.();
        }
      }
      if (spec.helperFiles !== undefined)
        throw new Error("scoped one-shot requires native child start support");
      if (typeof subagents.start !== "function")
        throw new Error("mpd-dsh-adapter: the harness subagent service exposes neither startActivation() nor start()");
      const run = await subagents.start(provider, {
        label: spec.label,
        prompt,
        ...spec.parent === undefined ? {} : { parent: spec.parent },
        signal,
        ...spec.cwd === undefined ? {} : { cwd: spec.cwd },
        ...Object.keys(route).length === 0 ? {} : { agentOptions: route },
        ...spec.persona === undefined ? {} : { persona: spec.persona },
        ...spec.outputSchema === undefined ? {} : { outputSchema: spec.outputSchema },
        ...spec.toolFilter === undefined ? {} : { toolFilter: spec.toolFilter },
        ...spec.maxDepth === undefined ? {} : { maxDepth: spec.maxDepth }
      });
      return activationHandleOf(run, subagents, spec.parent);
    },
    async spawnAgent(spec) {
      return (await adapter.spawnAgentAsync(spec)).result;
    },
    subagentRuntime() {
      return service("subagents");
    },
    subagentProvider(name) {
      const subagents = service("subagents");
      const getProvider = subagents?.getProvider;
      if (typeof getProvider !== "function")
        return;
      return getProvider.call(subagents, name);
    },
    subagentProviders() {
      const subagents = service("subagents");
      const list = subagents?.list;
      if (typeof list !== "function")
        return [];
      const names = list.call(subagents);
      return Array.isArray(names) ? names.filter((entry) => typeof entry === "string") : [];
    },
    startContinuableAgent(spec) {
      const subagents = requireService("subagents", "cannot start a continuable agent");
      if (continuableStartMember(subagents) === undefined) {
        throw new Error("mpd-dsh-adapter: the harness subagents service exposes neither startActivation() nor startContinuable()");
      }
      return startContinuableChild(subagents, spec, "cannot start a continuable agent");
    },
    registerSubagentProvider(provider) {
      const subagents = requireService("subagents", "cannot register a subagent provider");
      if (typeof subagents.registerProvider !== "function")
        throw new Error("mpd-dsh-adapter: the harness subagents service exposes no registerProvider()");
      const registered = subagents.registerProvider(provider);
      return typeof registered === "function" ? registered : noop;
    },
    interruptAgent(targetSessionId, authority) {
      const subagents = requireService("subagents", 'cannot interrupt subagent session "' + String(targetSessionId) + '"');
      if (typeof subagents.interrupt !== "function")
        throw new Error("mpd-dsh-adapter: the harness subagents service exposes no interrupt()");
      subagents.interrupt.call(subagents, targetSessionId, authority);
    },
    teamExecutor() {
      const override = (() => {
        try {
          const raw = typeof process !== "undefined" && process.env ? process.env.MPD_DSH_TEAM_EXECUTOR : undefined;
          return typeof raw === "string" && raw.trim() !== "" ? raw.trim().toLowerCase() : undefined;
        } catch {
          return;
        }
      })();
      const nativeMember = continuableStartMember(service("subagents"));
      const nativeReady = nativeMember !== undefined;
      const officialService = service("agentTeams");
      const officialSurface = teamServiceSurfaceOf(officialService);
      const officialMissing = missingOfficialExecutorMethods(officialSurface);
      const officialReady = officialMissing.length === 0;
      if (officialService !== undefined && !officialReady)
        reportOfficialExecutorFallback(officialMissing);
      const chosen = override === "official" && officialReady ? "official" : override === "native" && nativeReady ? "native" : nativeReady ? "native" : officialReady ? "official" : "native";
      if (chosen === "official")
        return officialTeamExecutor();
      return nativeTeamExecutor(nativeReady ? override === undefined ? `native: the default backend — bound ${String(nativeMember)}() on the harness subagent seam, and it needs nothing from the official plugin` : `native: chosen by MPD_DSH_TEAM_EXECUTOR=native, bound ${String(nativeMember)}() on the harness subagent seam` : "native UNAVAILABLE: the harness subagents service exposes neither startActivation() nor startContinuable(), and no EXECUTABLE team service is mounted either (a task-board-only service does not count) — every team call will refuse", nativeReady);
    },
    teamService() {
      const teams = service("agentTeams");
      return teams === undefined || teams === null ? undefined : teams;
    },
    teamMembership(agent) {
      const teams = service("agentTeams");
      const surface = teamServiceSurfaceOf(teams);
      if (surface.identity) {
        let membership;
        try {
          membership = teams.tryMembership.call(teams, agent);
        } catch {
          return;
        }
        return projectMembership(membership);
      }
      if (surface.present)
        unsupportedTeamAnswer("identity", surface);
      try {
        const viaExecutor = adapter.teamExecutor().membership(agent);
        if (viaExecutor !== undefined)
          return viaExecutor;
      } catch {}
      return;
    },
    teamListMembers(agent) {
      const teams = requireService("agentTeams", "cannot list the team roster of an agent");
      const surface = teamServiceSurfaceOf(teams);
      if (!surface.roster)
        return markedTeamRows("roster", surface);
      const rows = teams.listMembers.call(teams, agent);
      return Array.isArray(rows) ? rows.map(teamMemberView) : [];
    },
    teamListTasks(agent) {
      const teams = requireService("agentTeams", "cannot list the shared task board of an agent");
      const surface = teamServiceSurfaceOf(teams);
      if (!surface.listTasks)
        throw new Error("mpd-dsh-adapter: the harness agentTeams service exposes no listTasks()");
      const rows = teams.listTasks.call(teams, agent);
      return Array.isArray(rows) ? rows.map(teamTaskView) : [];
    },
    async teamCreateTask(caller, request, signal = undefined) {
      const teams = requireService("agentTeams", 'cannot create team task "' + String(request?.subject) + '"');
      const surface = teamServiceSurfaceOf(teams);
      if (!surface.createTask)
        throw new Error("mpd-dsh-adapter: the harness agentTeams service exposes no createTask()");
      const created = signal === undefined ? await teams.createTask.call(teams, caller, request) : await teams.createTask.call(teams, caller, request, signal);
      return teamTaskView(created);
    },
    teamGetTask(caller, id) {
      const teams = requireService("agentTeams", 'cannot read team task "' + String(id) + '"');
      const surface = teamServiceSurfaceOf(teams);
      if (!surface.getTask)
        throw new Error("mpd-dsh-adapter: the harness agentTeams service exposes no getTask()");
      return teamTaskView(teams.getTask.call(teams, caller, id));
    },
    async teamUpdateTask(caller, request, signal = undefined) {
      const teams = requireService("agentTeams", 'cannot update team task "' + String(request?.taskId) + '"');
      const surface = teamServiceSurfaceOf(teams);
      if (!surface.updateTask)
        throw new Error("mpd-dsh-adapter: the harness agentTeams service exposes no updateTask()");
      const updated = signal === undefined ? await teams.updateTask.call(teams, caller, request) : await teams.updateTask.call(teams, caller, request, signal);
      return teamTaskView(updated);
    },
    async teamSendMessage(caller, request) {
      const teams = requireService("agentTeams", 'cannot send a team message to "' + String(request?.target) + '"');
      const surface = teamServiceSurfaceOf(teams);
      if (!surface.send)
        return { messageId: "", status: "unsupported", unsupported: unsupportedTeamAnswer("send", surface) };
      const result = await teams.sendMessage.call(teams, caller, request);
      return {
        messageId: String(result?.messageId ?? ""),
        status: result?.status === "queued" ? "queued" : "accepted"
      };
    },
    async teamSpawnTeammate(caller, request) {
      const teams = requireService("agentTeams", 'cannot spawn team member "' + String(request?.name) + '"');
      const surface = teamServiceSurfaceOf(teams);
      if (!surface.spawn) {
        return {
          member: { id: "", name: String(request?.name ?? ""), role: "teammate", status: "inactive", diagnostics: [] },
          unsupported: unsupportedTeamAnswer("spawn", surface)
        };
      }
      const result = await teams.spawnTeammate.call(teams, caller, request);
      return { member: teamMemberView(result?.member) };
    },
    teamInterrupt(caller, targetName) {
      const teams = requireService("agentTeams", 'cannot interrupt team member "' + String(targetName) + '"');
      const surface = teamServiceSurfaceOf(teams);
      if (!surface.interrupt)
        return { previousStatus: "inactive", unsupported: unsupportedTeamAnswer("interrupt", surface) };
      const result = teams.interrupt.call(teams, caller, targetName);
      return { previousStatus: result?.previousStatus === "running" ? "running" : "inactive" };
    },
    async teamWaitForChange(caller, timeoutMs, signal) {
      const teams = requireService("agentTeams", "cannot wait for team activity");
      const surface = teamServiceSurfaceOf(teams);
      if (!surface.wait)
        return { timedOut: true, unsupported: unsupportedTeamAnswer("wait", surface) };
      const result = await teams.waitForChange.call(teams, caller, timeoutMs, signal);
      return { timedOut: result?.timedOut === true };
    },
    teamEnabled(agent) {
      const teams = service("agentTeams");
      const surface = teamServiceSurfaceOf(teams);
      if (!surface.enableSwitch) {
        unsupportedTeamAnswer("enable-switch", surface);
        return;
      }
      return teams.isEnabled.call(teams, agent) === true;
    },
    async setTeamEnabled(agent, enabled, signal = undefined) {
      const teams = service("agentTeams");
      const surface = teamServiceSurfaceOf(teams);
      if (!surface.enableSwitch) {
        unsupportedTeamAnswer("enable-switch", surface);
        return;
      }
      const setEnabled = teams.setEnabled;
      await (signal === undefined ? setEnabled.call(teams, agent, enabled) : setEnabled.call(teams, agent, enabled, signal));
      return teams.isEnabled.call(teams, agent) === true;
    },
    teamLiveTeams() {
      const teams = service("agentTeams");
      const surface = teamServiceSurfaceOf(teams);
      if (!surface.present)
        return [];
      if (!surface.identity || !surface.roster) {
        unsupportedTeamAnswer("roster", surface);
        return [];
      }
      if (typeof service("agents")?.list !== "function")
        return [];
      const views = [];
      for (const agent of liveAgents()) {
        let membership;
        try {
          membership = teams.tryMembership.call(teams, agent);
        } catch {
          continue;
        }
        if (membership?.role !== "lead")
          continue;
        views.push({
          teamId: String(membership.id ?? ""),
          leadName: String(membership.name ?? ""),
          leadSessionId: String(agent?.id ?? ""),
          members: teamRows(teams, "listMembers", agent, teamMemberView),
          tasks: surface.listTasks ? teamRows(teams, "listTasks", agent, teamTaskView) : markedTeamRows("task-board", surface)
        });
      }
      return views;
    },
    registerSkillProvider(provider) {
      const skills = requireService("skills", "cannot register a skill provider");
      if (typeof skills.registerProvider !== "function")
        throw new Error("mpd-dsh-adapter: the harness skills service exposes no registerProvider()");
      return skills.registerProvider(provider);
    },
    async listSkills(options = {}) {
      const skills = requireService("skills", "cannot list skills");
      if (typeof skills.list !== "function")
        throw new Error("mpd-dsh-adapter: the harness skills service exposes no list()");
      return await skills.list(options) ?? [];
    },
    async loadSkill(skillName, options = {}) {
      const skills = requireService("skills", 'cannot load skill "' + skillName + '"');
      if (typeof skills.get !== "function")
        throw new Error("mpd-dsh-adapter: the harness skills service exposes no get()");
      return skills.get(skillName, options);
    },
    selectedAgentPreset(agent) {
      const session = agent?.session;
      if (session === undefined || session === null)
        return;
      try {
        const presets = service("agentPresets");
        if (typeof presets?.presetForSession !== "function")
          return;
        const selected = presets.presetForSession(session);
        return selected === null || typeof selected === "string" && selected.length > 0 ? selected : undefined;
      } catch {
        return;
      }
    },
    async resolvePreset(presetId) {
      const presets = requireService("agentPresets", 'cannot resolve preset "' + presetId + '"');
      if (typeof presets.resolve !== "function")
        throw new Error("mpd-dsh-adapter: the harness agentPresets service exposes no resolve()");
      const preset = await presets.resolve(presetId);
      return {
        id: String(preset?.id ?? presetId),
        ...preset?.path === undefined ? {} : { path: String(preset.path) },
        ...preset?.trust === undefined ? {} : { trust: String(preset.trust) },
        ...preset?.broken === undefined ? {} : { broken: String(preset.broken) }
      };
    },
    settingsReader(namespace) {
      const settings = settingsService();
      if (settings === undefined || settings === null)
        return;
      return {
        get() {
          try {
            return typeof settings.get === "function" ? settings.get(namespace) : undefined;
          } catch {
            return;
          }
        },
        describe() {
          try {
            if (typeof settings.describe !== "function")
              return;
            const list = settings.describe();
            if (!Array.isArray(list))
              return;
            const found = list.find((entry) => entry?.ns === namespace);
            if (found === undefined)
              return;
            return {
              value: found.value,
              revision: typeof found.revision === "number" ? found.revision : undefined,
              user: found.user,
              base: found.base,
              applies: typeof found.applies === "string" ? found.applies : undefined
            };
          } catch {
            return;
          }
        }
      };
    },
    onSettingsDocumentUpdated(namespace, listener) {
      let pendingRevision;
      let pendingSource;
      let hasPending = false;
      let scheduled = false;
      const flush = () => {
        scheduled = false;
        if (!hasPending)
          return;
        const revision = pendingRevision;
        const source = pendingSource;
        pendingRevision = undefined;
        pendingSource = undefined;
        hasPending = false;
        try {
          listener(revision, source);
        } catch {}
      };
      const offUpdated = adapter.onEvent("settings/updated", (ns, _next, _prev, from) => {
        if (String(ns) !== namespace)
          return;
        pendingSource = from === undefined ? undefined : String(from);
        return;
      });
      const offDocument = adapter.onEvent("settings/document-updated", (ns, revision) => {
        if (String(ns) !== namespace)
          return;
        pendingRevision = typeof revision === "number" ? revision : undefined;
        hasPending = true;
        if (!scheduled) {
          scheduled = true;
          Promise.resolve().then(flush);
        }
        return;
      });
      return () => {
        try {
          offUpdated?.();
        } catch {}
        try {
          offDocument?.();
        } catch {}
      };
    },
    whenSettingsAvailable(callback) {
      if (typeof ctx?.inject !== "function") {
        rowLogLine("mpd-dsh-adapter", "[mpd-dsh-adapter] no ctx.inject seam: the settings registration runs immediately (the settings provider may not be mounted yet)");
        try {
          callback();
        } catch {}
        return;
      }
      try {
        ctx.inject(["settings"], (scoped) => {
          try {
            try {
              if (scopedSettings === undefined || scopedSettings === null)
                scopedSettings = scoped?.settings;
            } catch {}
            if (scopedSettings === undefined || scopedSettings === null) {
              try {
                scopedSettings = typeof scoped?.get === "function" ? scoped.get("settings") : undefined;
              } catch {}
            }
            if (scopedSettings === undefined || scopedSettings === null) {
              rowLogLine("mpd-dsh-adapter", "[mpd-dsh-adapter] the settings inject fired but the SCOPED ctx yielded no settings service (property and get both empty) — the registration will fail as unavailable; this is the TUI-profile shape measured 2026-09-27");
            }
            callback();
          } catch {}
        });
      } catch {}
    },
    settingsRegister(namespace, schema, options) {
      const settings = settingsService();
      if (settings === undefined || settings === null) {
        return { ok: false, error: "settings service is unavailable" };
      }
      if (typeof settings.register !== "function") {
        return {
          ok: false,
          error: "the settings service is present but exposes no register() — harness 0.1.7-rc.2 replaced the namespace-registry model with the Cordis patch editor, where a plugin declares its editable fields in its own row Config with .volatile() (keys: " + Object.keys(settings).slice(0, 8).join(",") + ")"
        };
      }
      try {
        settings.register(namespace, schema, { ...options?.base === undefined ? {} : { base: options.base }, ...options?.applies === undefined ? {} : { applies: options.applies } });
        return { ok: true };
      } catch (error) {
        return { ok: false, error: String(error?.message ?? error) };
      }
    },
    async settingsMutate(namespace, ops, expectedRevision) {
      const settings = settingsService();
      if (settings === undefined || settings === null || typeof settings.mutate !== "function") {
        return { ok: false, error: "settings service is unavailable" };
      }
      try {
        await settings.mutate(namespace, ops.map((op) => op.op === "unset" ? { op: "unset", path: [...op.path] } : { op: "set", path: [...op.path], value: op.value }), expectedRevision);
        return { ok: true };
      } catch (error) {
        const name = String(error?.name ?? "");
        const conflict = name === "SettingsConflictError" || /conflict/i.test(String(error?.message ?? ""));
        return { ok: false, error: String(error?.message ?? error), ...conflict ? { conflict: true } : {} };
      }
    },
    text: textBlock,
    userMessage,
    agentScope(agent) {
      return scopeOfAgentContext(agent);
    },
    agentPromptSection(agent, section) {
      return registerAgentSection(agent, section);
    },
    subagentLabelOf(agent) {
      const session = agent?.session;
      if (session === undefined || session === null)
        return;
      try {
        const events = typeof session.ownEvents === "function" ? session.ownEvents() : undefined;
        if (Array.isArray(events)) {
          for (const event of events) {
            const candidate = event;
            if (candidate?.type !== "subagent/descriptor")
              continue;
            const label = candidate.data?.label;
            return typeof label === "string" && label !== "" ? label : undefined;
          }
        }
      } catch {}
      const projections = service("sessionProjections");
      if (typeof projections?.stateOf !== "function")
        return;
      try {
        const state = projections.stateOf(session, "subagent");
        const label = state?.label;
        return typeof label === "string" && label !== "" ? label : undefined;
      } catch {
        return;
      }
    },
    restrictAgentTools(agent, filter) {
      return applyScopedRestriction(agent, filter);
    },
    restrictAgentToolsRetained(agent, names) {
      return restrictAgentToolsRetained(agent, names);
    },
    applyPersonaSection(agent, text) {
      return registerAgentSection(agent, { name: "deployment:persona-prefix", order: 0, text, interpolate: false });
    },
    startAgentTurn(agent, message) {
      const followup = agent?.followup;
      if (typeof followup !== "function")
        throw new Error("mpd-dsh-adapter: the agent exposes no followup() — cannot start its next turn");
      followup.call(agent, message);
    },
    cancelAgentTurn(agent, cause, options) {
      const cancel = agent?.cancel;
      if (typeof cancel !== "function")
        throw new Error("mpd-dsh-adapter: the agent exposes no cancel() — cannot cancel its turn");
      cancel.call(agent, cause, options);
    },
    steerAgentTurn(agent, message) {
      const steer = agent?.steer;
      if (typeof steer !== "function")
        throw new Error("mpd-dsh-adapter: the agent exposes no steer() — cannot steer its turn");
      steer.call(agent, message);
    },
    injectAgentMessage(agent, message) {
      const inject = agent?.inject;
      if (typeof inject !== "function")
        throw new Error("mpd-dsh-adapter: the agent exposes no inject() — cannot queue a message for it");
      inject.call(agent, message);
    },
    submitUserTurn(agent, message) {
      const followup = agent?.followup;
      if (typeof followup !== "function")
        return false;
      try {
        followup.call(agent, message);
        return true;
      } catch {
        return false;
      }
    }
  };
  return adapter;
}
var SERVICE_NAME = "mpdDsh";
function resolveDshAdapter(ctx, options = {}) {
  const mounted = probeMpdDsh(ctx, true);
  if (mounted.value !== undefined)
    return mounted.value;
  const warn = options.warn ?? ((line) => rowLogLine("mpd-dsh-adapter", line));
  warn(probeMpdDsh(ctx, false).missing ? adapterFallbackWarning() : adapterPendingWarning());
  return createDshAdapter(ctx);
}
var ADAPTER_IDENTITY_FALLBACK = "fallback:createDshAdapter";
function adapterPendingWarning() {
  return "ADAPTER NOT YET ACTIVE: " + SERVICE_NAME + " is registered in this composition but its provider fiber" + " is not ACTIVE yet (the loader applies sibling rows concurrently; cordis answers undefined for a non-ACTIVE" + " provider). This call is served by a TEMPORARY adapter and every later call re-probes, so the mounted" + " adapter is picked up as soon as it activates — this transient miss needs NO row-order change (T-50).";
}
function adapterFallbackWarning() {
  return "ADAPTER FALLBACK (adapterIdentity=" + ADAPTER_IDENTITY_FALLBACK + "): " + SERVICE_NAME + " is not provided" + " in this composition, so this row built its OWN adapter beside the tree's: it bypasses the mounted adapter" + " (the one-contact-surface rule, AGENTS.md §6), it does NOT inherit the adapter row's config (defaultTimeoutMs)" + " and it keeps its own per-instance caches (the per-agent compaction-engine memo). This boot keeps working," + " which is exactly why the branch is loud — fix the ROW ORDER (this row must sit BELOW mpd-dsh-adapter); the" + " canonical note lives in packages/mpd-ext-plugin/src/index.ts (resolveAdapter).";
}
function probeMpdDsh(ctx, strict) {
  const get = ctx?.get;
  if (typeof get !== "function")
    return { missing: true };
  try {
    const value = get.call(ctx, SERVICE_NAME, strict);
    return value === undefined || value === null ? { missing: true } : { value, missing: false };
  } catch {
    return { missing: true };
  }
}

// packages/mpd-schemastery/lib/cosmokit.ts
function isNullable(value) {
  return value === null || value === undefined;
}
function isPlainObject(data) {
  return data && typeof data === "object" && !Array.isArray(data);
}
function filterKeys(object, filter) {
  return Object.fromEntries(Object.entries(object).filter(([key, value]) => filter(key, value)));
}
function mapValues(object, transform) {
  return Object.fromEntries(Object.entries(object).map(([key, value]) => [key, transform(value, key)]));
}
function pick(source, keys, forced) {
  if (!keys)
    return { ...source };
  const result = {};
  for (const key of keys)
    if (forced || source[key] !== undefined)
      result[key] = source[key];
  return result;
}
function is(type, value) {
  if (arguments.length === 1)
    return (value2) => is(type, value2);
  return type in globalThis && value instanceof globalThis[type] || Object.prototype.toString.call(value).slice(8, -1) === type;
}
function isArrayBufferLike(value) {
  return is("ArrayBuffer", value) || is("SharedArrayBuffer", value);
}
function isArrayBufferSource(value) {
  return isArrayBufferLike(value) || ArrayBuffer.isView(value);
}
var Binary;
(function(Binary2) {
  Binary2.is = isArrayBufferLike;
  Binary2.isSource = isArrayBufferSource;
  function fromSource(source) {
    if (ArrayBuffer.isView(source))
      return source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
    else
      return source;
  }
  Binary2.fromSource = fromSource;
  function toBase64(source) {
    source = fromSource(source);
    if (typeof Buffer !== "undefined")
      return Buffer.from(source).toString("base64");
    let binary = "";
    const bytes = new Uint8Array(source);
    for (let i = 0;i < bytes.byteLength; i++)
      binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }
  Binary2.toBase64 = toBase64;
  function fromBase64(source) {
    if (typeof Buffer !== "undefined")
      return fromSource(Buffer.from(source, "base64"));
    return Uint8Array.from(atob(source), (c) => c.charCodeAt(0));
  }
  Binary2.fromBase64 = fromBase64;
  function toHex(source) {
    source = fromSource(source);
    if (typeof Buffer !== "undefined")
      return Buffer.from(source).toString("hex");
    return Array.from(new Uint8Array(source), (byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  Binary2.toHex = toHex;
  function fromHex(source) {
    if (typeof Buffer !== "undefined")
      return fromSource(Buffer.from(source, "hex"));
    const hex = source.length % 2 === 0 ? source : source.slice(0, source.length - 1);
    const buffer = [];
    for (let i = 0;i < hex.length; i += 2)
      buffer.push(parseInt(`${hex[i]}${hex[i + 1]}`, 16));
    return Uint8Array.from(buffer).buffer;
  }
  Binary2.fromHex = fromHex;
})(Binary || (Binary = {}));
var base64ToArrayBuffer = Binary.fromBase64;
var arrayBufferToBase64 = Binary.toBase64;
var hexToArrayBuffer = Binary.fromHex;
var arrayBufferToHex = Binary.toHex;
function clone(source, refs = /* @__PURE__ */ new Map) {
  if (!source || typeof source !== "object")
    return source;
  if (is("Date", source))
    return new Date(source.valueOf());
  if (is("RegExp", source))
    return new RegExp(source.source, source.flags);
  if (isArrayBufferLike(source))
    return source.slice(0);
  if (ArrayBuffer.isView(source))
    return source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
  const cached = refs.get(source);
  if (cached)
    return cached;
  if (Array.isArray(source)) {
    const result2 = [];
    refs.set(source, result2);
    source.forEach((value, index) => {
      result2[index] = Reflect.apply(clone, null, [value, refs]);
    });
    return result2;
  }
  const result = Object.create(Object.getPrototypeOf(source));
  refs.set(source, result);
  for (const key of Reflect.ownKeys(source)) {
    const descriptor = { ...Reflect.getOwnPropertyDescriptor(source, key) };
    if ("value" in descriptor)
      descriptor.value = Reflect.apply(clone, null, [descriptor.value, refs]);
    Reflect.defineProperty(result, key, descriptor);
  }
  return result;
}
function deepEqual(a, b, strict) {
  if (a === b)
    return true;
  if (!strict && isNullable(a) && isNullable(b))
    return true;
  if (typeof a !== typeof b)
    return false;
  if (typeof a !== "object")
    return false;
  if (!a || !b)
    return false;
  function check(test, then) {
    return test(a) ? test(b) ? then(a, b) : false : test(b) ? false : undefined;
  }
  return check(Array.isArray, (a2, b2) => a2.length === b2.length && a2.every((item, index) => deepEqual(item, b2[index]))) ?? check(is("Date"), (a2, b2) => a2.valueOf() === b2.valueOf()) ?? check(is("RegExp"), (a2, b2) => a2.source === b2.source && a2.flags === b2.flags) ?? check(isArrayBufferLike, (a2, b2) => {
    if (a2.byteLength !== b2.byteLength)
      return false;
    const viewA = new Uint8Array(a2);
    const viewB = new Uint8Array(b2);
    for (let i = 0;i < viewA.length; i++)
      if (viewA[i] !== viewB[i])
        return false;
    return true;
  }) ?? Object.keys({
    ...a,
    ...b
  }).every((key) => deepEqual(a[key], b[key], strict));
}
var Time;
(function(Time2) {
  Time2.millisecond = 1;
  Time2.second = 1000;
  Time2.minute = Time2.second * 60;
  Time2.hour = Time2.minute * 60;
  Time2.day = Time2.hour * 24;
  Time2.week = Time2.day * 7;
  let timezoneOffset = (/* @__PURE__ */ new Date()).getTimezoneOffset();
  function setTimezoneOffset(offset) {
    timezoneOffset = offset;
  }
  Time2.setTimezoneOffset = setTimezoneOffset;
  function getTimezoneOffset() {
    return timezoneOffset;
  }
  Time2.getTimezoneOffset = getTimezoneOffset;
  function getDateNumber(date = /* @__PURE__ */ new Date, offset) {
    if (typeof date === "number")
      date = new Date(date);
    if (offset === undefined)
      offset = timezoneOffset;
    return Math.floor((date.valueOf() / Time2.minute - offset) / 1440);
  }
  Time2.getDateNumber = getDateNumber;
  function fromDateNumber(value, offset) {
    const date = new Date(value * Time2.day);
    if (offset === undefined)
      offset = timezoneOffset;
    return new Date(+date + offset * Time2.minute);
  }
  Time2.fromDateNumber = fromDateNumber;
  const numeric = /\d+(?:\.\d+)?/.source;
  const timeRegExp = new RegExp(`^${[
    "w(?:eek(?:s)?)?",
    "d(?:ay(?:s)?)?",
    "h(?:our(?:s)?)?",
    "m(?:in(?:ute)?(?:s)?)?",
    "s(?:ec(?:ond)?(?:s)?)?"
  ].map((unit) => `(${numeric}${unit})?`).join("")}$`);
  function parseTime(source) {
    const capture = timeRegExp.exec(source);
    if (!capture)
      return 0;
    return (parseFloat(capture[1]) * Time2.week || 0) + (parseFloat(capture[2]) * Time2.day || 0) + (parseFloat(capture[3]) * Time2.hour || 0) + (parseFloat(capture[4]) * Time2.minute || 0) + (parseFloat(capture[5]) * Time2.second || 0);
  }
  Time2.parseTime = parseTime;
  function parseDate(date) {
    const parsed = parseTime(date);
    if (parsed)
      date = Date.now() + parsed;
    else if (/^\d{1,2}(:\d{1,2}){1,2}$/.test(date))
      date = `${(/* @__PURE__ */ new Date()).toLocaleDateString()}-${date}`;
    else if (/^\d{1,2}-\d{1,2}-\d{1,2}(:\d{1,2}){1,2}$/.test(date))
      date = `${(/* @__PURE__ */ new Date()).getFullYear()}-${date}`;
    return date ? new Date(date) : /* @__PURE__ */ new Date;
  }
  Time2.parseDate = parseDate;
  function format(ms) {
    const abs = Math.abs(ms);
    if (abs >= Time2.day - Time2.hour / 2)
      return Math.round(ms / Time2.day) + "d";
    else if (abs >= Time2.hour - Time2.minute / 2)
      return Math.round(ms / Time2.hour) + "h";
    else if (abs >= Time2.minute - Time2.second / 2)
      return Math.round(ms / Time2.minute) + "m";
    else if (abs >= Time2.second)
      return Math.round(ms / Time2.second) + "s";
    return ms + "ms";
  }
  Time2.format = format;
  function toDigits(source, length = 2) {
    return source.toString().padStart(length, "0");
  }
  Time2.toDigits = toDigits;
  function template(template2, time = /* @__PURE__ */ new Date) {
    return template2.replace("yyyy", time.getFullYear().toString()).replace("yy", time.getFullYear().toString().slice(2)).replace("MM", toDigits(time.getMonth() + 1)).replace("dd", toDigits(time.getDate())).replace("hh", toDigits(time.getHours())).replace("mm", toDigits(time.getMinutes())).replace("ss", toDigits(time.getSeconds())).replace("SSS", toDigits(time.getMilliseconds(), 3));
  }
  Time2.template = template;
})(Time || (Time = {}));

// packages/mpd-schemastery/lib/index.ts
var kSchema = Symbol.for("schemastery");
var kValidationError = Symbol.for("ValidationError");
globalThis.__schemastery_index__ ??= 0;
globalThis.__schemastery_refs__ = undefined;
var ValidationError = class extends TypeError {
  options;
  name = "ValidationError";
  constructor(message, options) {
    let prefix = "$";
    for (const segment of options.path || [])
      if (typeof segment === "string")
        prefix += "." + segment;
      else if (typeof segment === "number")
        prefix += "[" + segment + "]";
      else if (typeof segment === "symbol")
        prefix += `[Symbol(${segment.toString()})]`;
    if (prefix.startsWith("."))
      prefix = prefix.slice(1);
    super((prefix === "$" ? "" : `${prefix} `) + message);
    this.options = options;
  }
  static is(error) {
    return !!error?.[kValidationError];
  }
};
Object.defineProperty(ValidationError.prototype, kValidationError, { value: true });
var Schema = function(options) {
  const schema = function(data, options2 = {}) {
    return Schema.resolve(data, schema, options2)[0];
  };
  if (options.refs) {
    const refs = mapValues(options.refs, (options2) => new Schema(options2));
    const getRef = (uid) => refs[uid];
    for (const key in refs) {
      const options2 = refs[key];
      options2.sKey = getRef(options2.sKey);
      options2.inner = getRef(options2.inner);
      options2.list = options2.list && options2.list.map(getRef);
      options2.dict = options2.dict && mapValues(options2.dict, getRef);
    }
    return refs[options.uid];
  }
  Object.assign(schema, options);
  if (typeof schema.callback === "string")
    try {
      schema.callback = new Function("return " + schema.callback)();
    } catch {}
  Object.defineProperty(schema, "uid", { value: globalThis.__schemastery_index__++ });
  Object.setPrototypeOf(schema, Schema.prototype);
  schema.meta ||= {};
  schema.toString = schema.toString.bind(schema);
  return schema;
};
Schema.prototype = Object.create(Function.prototype);
Schema.prototype[kSchema] = true;
Object.defineProperty(Schema.prototype, "~standard", { get() {
  return {
    version: 1,
    vendor: "schemastery",
    validate: (value) => {
      try {
        return { value: Schema.resolve(value, this, {})[0] };
      } catch (error) {
        if (ValidationError.is(error))
          return { issues: [{
            message: error.message,
            path: error.options.path
          }] };
        throw error;
      }
    }
  };
} });
Schema.ValidationError = ValidationError;
Schema.prototype.toJSON = function toJSON() {
  if (globalThis.__schemastery_refs__) {
    globalThis.__schemastery_refs__[this.uid] ??= JSON.parse(JSON.stringify({ ...this }));
    return this.uid;
  }
  globalThis.__schemastery_refs__ = { [this.uid]: { ...this } };
  globalThis.__schemastery_refs__[this.uid] = JSON.parse(JSON.stringify({ ...this }));
  const result = {
    uid: this.uid,
    refs: globalThis.__schemastery_refs__
  };
  globalThis.__schemastery_refs__ = undefined;
  return result;
};
Schema.prototype.set = function set(key, value) {
  this.dict[key] = value;
  return this;
};
Schema.prototype.push = function push(value) {
  this.list.push(value);
  return this;
};
function mergeDesc(original, messages) {
  const result = typeof original === "string" ? { "": original } : { ...original };
  for (const locale in messages) {
    const value = messages[locale];
    if (value?.$description || value?.$desc)
      result[locale] = value.$description || value.$desc;
    else if (typeof value === "string")
      result[locale] = value;
  }
  return result;
}
function getInner(value) {
  return value?.$value ?? value?.$inner;
}
function extractKeys(data) {
  return filterKeys(data ?? {}, (key) => !key.startsWith("$"));
}
Schema.prototype.i18n = function i18n(messages) {
  const schema = Schema(this);
  const desc = mergeDesc(schema.meta.description, messages);
  if (Object.keys(desc).length)
    schema.meta.description = desc;
  if (schema.dict)
    schema.dict = mapValues(schema.dict, (inner, key) => {
      return inner.i18n(mapValues(messages, (data) => getInner(data)?.[key] ?? data?.[key]));
    });
  if (schema.list)
    schema.list = schema.list.map((inner, index) => {
      return inner.i18n(mapValues(messages, (data = {}) => {
        if (Array.isArray(getInner(data)))
          return getInner(data)[index];
        if (Array.isArray(data))
          return data[index];
        return extractKeys(data);
      }));
    });
  if (schema.inner)
    schema.inner = schema.inner.i18n(mapValues(messages, (data) => {
      if (getInner(data))
        return getInner(data);
      return extractKeys(data);
    }));
  if (schema.sKey)
    schema.sKey = schema.sKey.i18n(mapValues(messages, (data) => data?.$key));
  return schema;
};
Schema.prototype.extra = function extra(key, value) {
  const schema = Schema(this);
  schema.meta = {
    ...schema.meta,
    [key]: value
  };
  return schema;
};
for (const key of [
  "required",
  "disabled",
  "collapse",
  "hidden",
  "loose"
])
  Object.assign(Schema.prototype, { [key](value = true) {
    const schema = Schema(this);
    schema.meta = {
      ...schema.meta,
      [key]: value
    };
    return schema;
  } });
Schema.prototype.deprecated = function deprecated() {
  const schema = Schema(this);
  schema.meta.badges ||= [];
  schema.meta.badges.push({
    text: "deprecated",
    type: "danger"
  });
  return schema;
};
Schema.prototype.experimental = function experimental() {
  const schema = Schema(this);
  schema.meta.badges ||= [];
  schema.meta.badges.push({
    text: "experimental",
    type: "warning"
  });
  return schema;
};
Schema.prototype.pattern = function pattern(regexp) {
  const schema = Schema(this);
  const pattern2 = pick(regexp, ["source", "flags"]);
  schema.meta = {
    ...schema.meta,
    pattern: pattern2
  };
  return schema;
};
Schema.prototype.simplify = function simplify(value) {
  if (deepEqual(value, this.meta.default, this.type === "dict"))
    return null;
  if (isNullable(value))
    return value;
  if (this.type === "object" || this.type === "dict") {
    const result = {};
    for (const key in value) {
      const item = (this.type === "object" ? this.dict[key] : this.inner)?.simplify(value[key]);
      if (this.type === "dict" || !isNullable(item))
        result[key] = item;
    }
    if (deepEqual(result, this.meta.default, this.type === "dict"))
      return null;
    return result;
  } else if (this.type === "array" || this.type === "tuple") {
    const result = [];
    value.forEach((value2, index) => {
      const schema = this.type === "array" ? this.inner : this.list[index];
      const item = schema ? schema.simplify(value2) : value2;
      result.push(item);
    });
    return result;
  } else if (this.type === "intersect") {
    const result = {};
    for (const item of this.list)
      Object.assign(result, item.simplify(value));
    return result;
  } else if (this.type === "union")
    for (const schema of this.list)
      try {
        Schema.resolve(value, schema, {});
        return schema.simplify(value);
      } catch {}
  return value;
};
Schema.prototype.toString = function toString(inline) {
  return formatters[this.type]?.(this, inline) ?? `Schema<${this.type}>`;
};
Schema.prototype.role = function role(role, extra2) {
  const schema = Schema(this);
  schema.meta = {
    ...schema.meta,
    role,
    extra: extra2
  };
  return schema;
};
for (const key of [
  "default",
  "link",
  "comment",
  "description",
  "max",
  "min",
  "step"
])
  Object.assign(Schema.prototype, { [key](value) {
    const schema = Schema(this);
    schema.meta = {
      ...schema.meta,
      [key]: value
    };
    return schema;
  } });
var resolvers = {};
Schema.extend = function extend(type, resolve4) {
  resolvers[type] = resolve4;
};
Schema.resolve = function resolve4(data, schema, options = {}, strict = false) {
  if (!schema)
    return [data];
  if (options.ignore?.(data, schema))
    return [data];
  if (isNullable(data) && schema.type !== "lazy") {
    if (schema.meta.required)
      throw new ValidationError(`missing required value`, options);
    let current = schema;
    let fallback = schema.meta.default;
    while (current?.type === "intersect" && isNullable(fallback)) {
      current = current.list[0];
      fallback = current?.meta.default;
    }
    if (isNullable(fallback))
      return [data];
    data = clone(fallback);
  }
  const callback = resolvers[schema.type];
  if (!callback)
    throw new ValidationError(`unsupported type "${schema.type}"`, options);
  try {
    return callback(data, schema, options, strict);
  } catch (error) {
    if (!schema.meta.loose)
      throw error;
    return [schema.meta.default];
  }
};
Schema.from = function from(source) {
  if (isNullable(source))
    return Schema.any();
  else if ([
    "string",
    "number",
    "boolean"
  ].includes(typeof source))
    return Schema.const(source).required();
  else if (source[kSchema])
    return source;
  else if (typeof source === "function")
    switch (source) {
      case String:
        return Schema.string().required();
      case Number:
        return Schema.number().required();
      case Boolean:
        return Schema.boolean().required();
      case Function:
        return Schema.function().required();
      default:
        return Schema.is(source).required();
    }
  else
    throw new TypeError(`cannot infer schema from ${source}`);
};
Schema.lazy = function lazy(builder) {
  const toJSON2 = () => {
    if (!schema.inner[kSchema]) {
      schema.inner = schema.builder();
      schema.inner.meta = {
        ...schema.meta,
        ...schema.inner.meta
      };
    }
    return schema.inner.toJSON();
  };
  const schema = new Schema({
    type: "lazy",
    builder,
    inner: { toJSON: toJSON2 }
  });
  return schema;
};
Schema.natural = function natural() {
  return Schema.number().step(1).min(0);
};
Schema.percent = function percent() {
  return Schema.number().step(0.01).min(0).max(1).role("slider");
};
Schema.date = function date() {
  return Schema.union([Schema.is(Date), Schema.transform(Schema.string().role("datetime"), (value, options) => {
    const date2 = new Date(value);
    if (isNaN(+date2))
      throw new ValidationError(`invalid date "${value}"`, options);
    return date2;
  }, true)]);
};
Schema.regExp = function regExp(flag = "") {
  return Schema.union([Schema.is(RegExp), Schema.transform(Schema.string().role("regexp", { flag }), (value, options) => {
    try {
      return new RegExp(value, flag);
    } catch (e) {
      throw new ValidationError(e.message, options);
    }
  }, true)]);
};
Schema.arrayBuffer = function arrayBuffer(encoding) {
  return Schema.union([
    Schema.is(ArrayBuffer),
    Schema.is(SharedArrayBuffer),
    Schema.transform(Schema.any(), (value, options) => {
      if (Binary.isSource(value))
        return Binary.fromSource(value);
      throw new ValidationError(`expected ArrayBufferSource but got ${value}`, options);
    }, true),
    ...encoding ? [Schema.transform(Schema.string(), (value, options) => {
      try {
        return encoding === "base64" ? Binary.fromBase64(value) : Binary.fromHex(value);
      } catch (e) {
        throw new ValidationError(e.message, options);
      }
    }, true)] : []
  ]);
};
Schema.extend("lazy", (data, schema, options, strict) => {
  if (!schema.inner[kSchema]) {
    schema.inner = schema.builder();
    schema.inner.meta = {
      ...schema.meta,
      ...schema.inner.meta
    };
  }
  return Schema.resolve(data, schema.inner, options, strict);
});
Schema.extend("any", (data) => {
  return [data];
});
Schema.extend("never", (data, _, options) => {
  throw new ValidationError(`expected nullable but got ${data}`, options);
});
Schema.extend("const", (data, { value }, options) => {
  if (deepEqual(data, value))
    return [value];
  throw new ValidationError(`expected ${value} but got ${data}`, options);
});
function checkWithinRange(data, meta, description, options, skipMin = false) {
  const { max = Infinity, min = -Infinity } = meta;
  if (data > max)
    throw new ValidationError(`expected ${description} <= ${max} but got ${data}`, options);
  if (data < min && !skipMin)
    throw new ValidationError(`expected ${description} >= ${min} but got ${data}`, options);
}
Schema.extend("string", (data, { meta }, options) => {
  if (typeof data !== "string")
    throw new ValidationError(`expected string but got ${data}`, options);
  if (meta.pattern) {
    const regexp = new RegExp(meta.pattern.source, meta.pattern.flags);
    if (!regexp.test(data))
      throw new ValidationError(`expect string to match regexp ${regexp}`, options);
  }
  checkWithinRange(data.length, meta, "string length", options);
  return [data];
});
function decimalShift(data, digits) {
  const str = data.toString();
  if (str.includes("e"))
    return data * Math.pow(10, digits);
  const index = str.indexOf(".");
  if (index === -1)
    return data * Math.pow(10, digits);
  const frac = str.slice(index + 1);
  const integer = str.slice(0, index);
  if (frac.length <= digits)
    return +(integer + frac.padEnd(digits, "0"));
  return +(integer + frac.slice(0, digits) + "." + frac.slice(digits));
}
function isMultipleOf(data, min, step) {
  step = Math.abs(step);
  if (!/^\d+\.\d+$/.test(step.toString()))
    return (data - min) % step === 0;
  const index = step.toString().indexOf(".");
  const digits = step.toString().slice(index + 1).length;
  return Math.abs(decimalShift(data, digits) - decimalShift(min, digits)) % decimalShift(step, digits) === 0;
}
Schema.extend("number", (data, { meta }, options) => {
  if (typeof data !== "number")
    throw new ValidationError(`expected number but got ${data}`, options);
  checkWithinRange(data, meta, "number", options);
  const { step } = meta;
  if (step && !isMultipleOf(data, meta.min ?? 0, step))
    throw new ValidationError(`expected number multiple of ${step} but got ${data}`, options);
  return [data];
});
Schema.extend("boolean", (data, _, options) => {
  if (typeof data === "boolean")
    return [data];
  throw new ValidationError(`expected boolean but got ${data}`, options);
});
Schema.extend("bitset", (data, { bits, meta }, options) => {
  let value = 0, keys = [];
  if (typeof data === "number") {
    value = data;
    for (const key in bits)
      if (data & bits[key])
        keys.push(key);
  } else if (Array.isArray(data)) {
    keys = data;
    for (const key of keys) {
      if (typeof key !== "string")
        throw new ValidationError(`expected string but got ${key}`, options);
      if (key in bits)
        value |= bits[key];
    }
  } else
    throw new ValidationError(`expected number or array but got ${data}`, options);
  if (value === meta.default)
    return [value];
  return [value, keys];
});
Schema.extend("function", (data, _, options) => {
  if (typeof data === "function")
    return [data];
  throw new ValidationError(`expected function but got ${data}`, options);
});
Schema.extend("is", (data, { constructor }, options) => {
  if (typeof constructor === "function") {
    if (data instanceof constructor)
      return [data];
    throw new ValidationError(`expected ${constructor.name} but got ${data}`, options);
  } else {
    if (isNullable(data))
      throw new ValidationError(`expected ${constructor} but got ${data}`, options);
    let prototype = Object.getPrototypeOf(data);
    while (prototype) {
      if (prototype.constructor?.name === constructor)
        return [data];
      prototype = Object.getPrototypeOf(prototype);
    }
    throw new ValidationError(`expected ${constructor} but got ${data}`, options);
  }
});
function property(data, key, schema, options) {
  try {
    const [value, adapted] = Schema.resolve(data[key], schema, {
      ...options,
      path: [...options.path || [], key]
    });
    if (adapted !== undefined)
      data[key] = adapted;
    return value;
  } catch (e) {
    if (!options?.autofix)
      throw e;
    delete data[key];
    return schema.meta.default;
  }
}
Schema.extend("array", (data, { inner, meta }, options) => {
  if (!Array.isArray(data))
    throw new ValidationError(`expected array but got ${data}`, options);
  checkWithinRange(data.length, meta, "array length", options, !isNullable(inner.meta.default));
  return [data.map((_, index) => property(data, index, inner, options))];
});
Schema.extend("dict", (data, { inner, sKey }, options, strict) => {
  if (!isPlainObject(data))
    throw new ValidationError(`expected object but got ${data}`, options);
  const result = {};
  for (const key in data) {
    let rKey;
    try {
      rKey = Schema.resolve(key, sKey, options)[0];
    } catch (error) {
      if (strict)
        continue;
      throw error;
    }
    result[rKey] = property(data, key, inner, options);
    data[rKey] = data[key];
    if (key !== rKey)
      delete data[key];
  }
  return [result];
});
Schema.extend("tuple", (data, { list }, options, strict) => {
  if (!Array.isArray(data))
    throw new ValidationError(`expected array but got ${data}`, options);
  const result = list.map((inner, index) => property(data, index, inner, options));
  if (strict)
    return [result];
  result.push(...data.slice(list.length));
  return [result];
});
function merge(result, data) {
  for (const key in data) {
    if (key in result)
      continue;
    result[key] = data[key];
  }
}
Schema.extend("object", (data, { dict }, options, strict) => {
  if (!isPlainObject(data))
    throw new ValidationError(`expected object but got ${data}`, options);
  const result = {};
  for (const key in dict) {
    const value = property(data, key, dict[key], options);
    if (!isNullable(value) || key in data)
      result[key] = value;
  }
  if (!strict)
    merge(result, data);
  return [result];
});
Schema.extend("union", (data, { list, toString: toString2 }, options, strict) => {
  const messages = [];
  for (const inner of list)
    try {
      return Schema.resolve(data, inner, options, strict);
    } catch (error) {
      messages.push(error);
    }
  throw new ValidationError(`expected ${toString2()} but got ${JSON.stringify(data)}`, options);
});
Schema.extend("intersect", (data, { list, toString: toString2 }, options, strict) => {
  if (!list.length)
    return [data];
  let result;
  for (const inner of list) {
    const value = Schema.resolve(data, inner, options, true)[0];
    if (isNullable(value))
      continue;
    if (isNullable(result))
      result = value;
    else if (typeof result !== typeof value)
      throw new ValidationError(`expected ${toString2()} but got ${JSON.stringify(data)}`, options);
    else if (typeof value === "object")
      merge(result ??= {}, value);
    else if (result !== value)
      throw new ValidationError(`expected ${toString2()} but got ${JSON.stringify(data)}`, options);
  }
  if (!strict && isPlainObject(data))
    merge(result, data);
  return [result];
});
Schema.extend("transform", (data, { inner, callback, preserve }, options) => {
  const [result, adapted = data] = Schema.resolve(data, inner, options, true);
  if (preserve)
    return [callback(result)];
  else
    return [callback(result), callback(adapted)];
});
var formatters = {};
function defineMethod(name, keys, format) {
  formatters[name] = format;
  Object.assign(Schema, { [name](...args) {
    const schema = new Schema({ type: name });
    keys.forEach((key, index) => {
      switch (key) {
        case "sKey":
          schema.sKey = args[index] ?? Schema.string();
          break;
        case "inner":
          schema.inner = Schema.from(args[index]);
          break;
        case "list":
          schema.list = args[index].map(Schema.from);
          break;
        case "dict":
          schema.dict = mapValues(args[index], Schema.from);
          break;
        case "bits":
          schema.bits = {};
          for (const key2 in args[index]) {
            if (typeof args[index][key2] !== "number")
              continue;
            schema.bits[key2] = args[index][key2];
          }
          break;
        case "callback": {
          const callback = schema.callback = args[index];
          callback["toJSON"] ||= () => callback.toString();
          break;
        }
        case "constructor": {
          const constructor = schema.constructor = args[index];
          if (typeof constructor === "function")
            constructor["toJSON"] ||= () => constructor["name"];
          break;
        }
        default:
          schema[key] = args[index];
      }
    });
    if (name === "object" || name === "dict")
      schema.meta.default = {};
    else if (name === "array" || name === "tuple")
      schema.meta.default = [];
    else if (name === "bitset")
      schema.meta.default = 0;
    return schema;
  } });
}
defineMethod("is", ["constructor"], ({ constructor }) => {
  if (typeof constructor === "function")
    return constructor.name;
  else
    return constructor;
});
defineMethod("any", [], () => "any");
defineMethod("never", [], () => "never");
defineMethod("const", ["value"], ({ value }) => typeof value === "string" ? JSON.stringify(value) : value);
defineMethod("string", [], () => "string");
defineMethod("number", [], () => "number");
defineMethod("boolean", [], () => "boolean");
defineMethod("bitset", ["bits"], () => "bitset");
defineMethod("function", [], () => "function");
defineMethod("array", ["inner"], ({ inner }) => `${inner.toString(true)}[]`);
defineMethod("dict", ["inner", "sKey"], ({ inner, sKey }) => `{ [key: ${sKey.toString()}]: ${inner.toString()} }`);
defineMethod("tuple", ["list"], ({ list }) => `[${list.map((inner) => inner.toString()).join(", ")}]`);
defineMethod("object", ["dict"], ({ dict }) => {
  if (Object.keys(dict).length === 0)
    return "{}";
  return `{ ${Object.entries(dict).map(([key, inner]) => {
    return `${key}${inner.meta.required ? "" : "?"}: ${inner.toString()}`;
  }).join(", ")} }`;
});
defineMethod("union", ["list"], ({ list }, inline) => {
  const result = list.map(({ toString: format }) => format()).join(" | ");
  return inline ? `(${result})` : result;
});
defineMethod("intersect", ["list"], ({ list }) => {
  return `${list.map((inner) => inner.toString(true)).join(" & ")}`;
});
defineMethod("transform", [
  "inner",
  "callback",
  "preserve"
], ({ inner }, isInner) => inner.toString(isInner));

// packages/mpd-config-plugin/src/settings-schema.ts
var SETTINGS_NS = "mpd";
var TEAM_MODEL_SLOTS = ["slot1", "slot2", "slot3", "slot4"];
var TEAM_MODEL_FALLBACK_OPTIONS = {
  provider: ["deepseek-official"],
  model: ["deepseek-v4-flash", "deepseek-v4-flash-vision-exp", "deepseek-v4-pro", "deepseek-flash"],
  reasoningEffort: ["off", "low", "high", "max"]
};
function agentRouteEntrySchema() {
  return Schema.object({
    provider: Schema.string().required(false),
    model: Schema.string().required(false),
    reasoningEffort: Schema.string().required(false)
  });
}
var TEAM_MODEL_SLOT_GROUPS = {
  slot1: { zh: "重推理成员", en: "heavy members", members: ["Architect", "Planner", "Reviewer", "Lead", "Senior Engineer"] },
  slot2: { zh: "分析型成员", en: "analysis members", members: ["Researcher", "Explorer", "Plan Reviewer"] },
  slot3: { zh: "执行型成员", en: "execution members", members: ["Deep Worker", "Junior Engineer"] },
  slot4: { zh: "视觉成员", en: "vision member", members: ["Vision Analyst"] }
};
var ROSTER_AGENT_NAMES = TEAM_MODEL_SLOTS.flatMap((slot) => TEAM_MODEL_SLOT_GROUPS[slot].members);
var AGENT_ROUTES_SCHEMA = Schema.object(Object.fromEntries(ROSTER_AGENT_NAMES.map((agent) => [agent, agentRouteEntrySchema()])));
function agentNameKey(value) {
  return String(value).toLowerCase().replace(/[^a-z0-9]+/g, "");
}
function rosterAgentNameOf(member) {
  const key = agentNameKey(member);
  if (key === "")
    return;
  return ROSTER_AGENT_NAMES.find((name) => agentNameKey(name) === key);
}
function teamModelSlotOfMember(member) {
  const agent = rosterAgentNameOf(member);
  if (agent === undefined)
    return;
  return TEAM_MODEL_SLOTS.find((slot) => TEAM_MODEL_SLOT_GROUPS[slot].members.includes(agent));
}
var SettingsSchema = Schema.object({
  hashline: Schema.object({ maxDiffChars: Schema.number().default(20000) }),
  commentChecker: Schema.object({ autoCheck: Schema.boolean().default(false) }),
  autoproject: Schema.object({ maxRounds: Schema.number().default(6) }),
  memory: Schema.object({ vcs: Schema.union([Schema.const("git"), Schema.const("svn"), Schema.const("both")]).default("git") }),
  team: Schema.object({ stateDir: Schema.string().default(".mpd/team") }),
  boulder: Schema.object({ dir: Schema.string().required(false) }),
  agentRoutes: AGENT_ROUTES_SCHEMA,
  teamModels: Schema.any(),
  watchdog: Schema.object({
    enabled: Schema.boolean().default(true),
    warnSilenceMs: Schema.number().default(600000),
    tickIntervalMs: Schema.number().default(15000),
    warnStreakToEscalate: Schema.number().default(6),
    actionOnEscalate: Schema.union([Schema.const("pause"), Schema.const("warn-only")]).default("warn-only"),
    toolInFlightMaxMs: Schema.number().default(900000),
    holdTtlMs: Schema.number().default(900000),
    forceAfterMs: Schema.number().default(900000),
    maxTaskAgeMs: Schema.number().default(0),
    graceMs: Schema.number().default(90000)
  }),
  consult: Schema.object({ forceAfterMs: Schema.number().default(900000) }),
  tui: Schema.object({ dashboardKey: Schema.boolean().default(true) })
});
var BRIDGE_DISCLOSURE = "a save from this form persists in the HOST's settings document and writes NO .mpd/mpd.jsonc — the host owns that store and this row re-reads it on every save; a <workspace>/.mpd/mpd.jsonc write happens only on a host that still serves the RETIRED legacy `mpd` namespace, where each save's changed leaves go to the live session workspace(s). The config service re-resolves on every settings save and on a watched edit of the project file, and WHICH knobs take the new value in the RUNNING process — no restart — depends on how each one reads it: agentRoutes.*, modelchain.*, team.stateDir, team.gate, team.sensitivity, captain.investigation and delegation.gate are read per use, and tui.dashboardKey is live ONE WAY (a saved false disables the Ctrl+A takeover at once; a saved true cannot arm a takeover the row config disabled). EXCEPTION: the watchdog's knobs are re-read every tick from the row config and the .mpd/mpd.jsonc FILE layer, so a hand edit reaches them and a save from this form never does (the legacy `mpd` namespace they also read is unserved on this host)";
var BRIDGE_RESTART_LIMIT = "the other half of that list, so nobody reads it as a blanket: hashline.*, commentChecker.*, autoproject.*, memory.*, boulder.dir and goal.* are captured by their plugins at mount instead of reading the live config service per use, so a new value for any of them waits for the next dsh boot (the settings document receives it at once, and the file does too only on a host that still serves the legacy `mpd` namespace; each row names the key it writes)";
var BRIDGE_NOT_LOST = "the value is never lost: it is stored in the host settings document and the config layer applies it to every workspace immediately — and because this path writes no file, it never waits for a live session";
function markVolatile(schema) {
  const node = schema;
  const kind = typeof node;
  if (node === null || kind !== "object" && kind !== "function")
    return schema;
  try {
    node.meta = { ...node.meta ?? {}, volatile: true };
  } catch {}
  if (node.dict !== undefined && typeof node.dict === "object")
    for (const child of Object.values(node.dict))
      markVolatile(child);
  if (node.inner !== undefined)
    markVolatile(node.inner);
  if (Array.isArray(node.list))
    for (const child of node.list)
      markVolatile(child);
  return schema;
}
function knobHint(key, semantics) {
  const pointer = `mpd.jsonc ${key}`;
  return semantics === undefined || semantics.length === 0 ? pointer : `${semantics} (${pointer})`;
}
var BRIDGE_SECTION_NOTICE = `${BRIDGE_DISCLOSURE} ${BRIDGE_RESTART_LIMIT} ${BRIDGE_NOT_LOST}`;
var AGENT_ROUTE_LEAF_TEMPLATES = {
  provider: {
    en: "{agent}'s own provider. Every roster agent has its OWN persisted route, so this row belongs to {agent} and changing it touches no other agent. What changing it does: {agent}'s next spawn (a one-shot consult, a workmate consult or a team member) runs on the new route; an entry missing `provider` or `model` makes that spawn REFUSE loudly with `AGENT_UNCONFIGURED`, naming the agent and the missing leaves — it never silently substitutes another model.",
    zh: "{agent} 自己的提供商。每个 roster 成员都有各自持久化的路由，本行只属于 {agent}，改它不会影响其他成员。改它的影响：{agent} 下一次被 spawn（一次性咨询、workmate 咨询或 team 成员）即走新路由；条目缺少 `provider` 或 `model` 会让该次 spawn 直接失败（`AGENT_UNCONFIGURED`），点名该成员与缺失项，绝不静默换模型。"
  },
  model: {
    en: "{agent}'s own model. Together with the provider above it decides the model {agent} runs on; other agents keep their own routes. What changing it does: {agent}'s next spawn uses the new model, and a model the provider does not offer makes that spawn fail with the agent and the offending leaf named.",
    zh: "{agent} 自己的模型。与上面的提供商共同决定 {agent} 使用的模型，其他成员保持各自的路由。改它的影响：{agent} 下一次 spawn 使用新模型；模型与提供商不匹配、或该提供商没有这个模型时，该次 spawn 会点名成员与出错的字段失败。"
  },
  reasoningEffort: {
    en: "{agent}'s own reasoning effort (off / low / high / max): how much {agent} thinks on each call. max is the strongest, high the usual balance, low cheaper, off disables reasoning. What changing it does: {agent}'s next spawn uses it; an effort the chosen model does not support fails that spawn and names this leaf. EXCEPTION: a model whose catalog entry declares no reasoning efforts at all is sent none — its call still runs.",
    zh: "{agent} 自己的推理强度（off / low / high / max），决定 {agent} 每次调用的思考深度：max 最强、high 是常规平衡、low 更省、off 关闭思考。改它的影响：{agent} 下一次 spawn 即使用它；该模型不支持的等级会让该次 spawn 报错并点名本字段。例外：若该模型的目录条目完全没有推理等级，则不发送任何等级——调用照常。"
  }
};
var AGENT_ROUTE_LEAF_OVERRIDES = {
  "Vision Analyst": {
    provider: {
      en: "Vision Analyst's own provider — the one roster member that reads images, diagrams and screenshots. The model paired with it MUST accept image input (for example deepseek-v4-flash-vision-exp): a text-only model breaks its image analysis. What changing it does: its next spawn runs on the new route, and an unusable value REFUSES that spawn loudly with `AGENT_UNCONFIGURED`, naming the agent and the missing leaves.",
      zh: "Vision Analyst 自己的提供商——它是 roster 中唯一负责看图、读图、分析截图的成员。与它配对的模型必须支持图像输入（例如 deepseek-v4-flash-vision-exp）：纯文本模型会让看图任务失败。改它的影响：它下一次 spawn 即走新路由；填成不可用会让该次 spawn 直接失败（`AGENT_UNCONFIGURED`）并点名成员与缺失项。"
    },
    model: {
      en: "Vision Analyst's own model. It MUST accept image input: reading images is its whole value, and a text-only model makes its image tasks fail. What changing it does: effective at its next spawn.",
      zh: "Vision Analyst 自己的模型。必须选支持图像输入的模型：读图是它的全部价值，纯文本模型会让读图任务直接失败。改它的影响：下次 spawn 生效。"
    }
  }
};
function agentRouteLeafSentence(agent, leaf, lang) {
  const name = rosterAgentNameOf(agent) ?? agent;
  const group = teamModelSlotOfMember(name);
  const template = AGENT_ROUTE_LEAF_OVERRIDES[name]?.[leaf] ?? AGENT_ROUTE_LEAF_TEMPLATES[leaf];
  return template[lang].split("{agent}").join(name).split("{group}").join(group === undefined ? "" : TEAM_MODEL_SLOT_GROUPS[group][lang]);
}
var AGENT_ROUTE_KNOBS = ROSTER_AGENT_NAMES.flatMap((agent) => {
  const slot = teamModelSlotOfMember(agent);
  const group = slot === undefined ? undefined : TEAM_MODEL_SLOT_GROUPS[slot];
  const leaves = [
    { leaf: "provider", label: "provider", zh: "提供商" },
    { leaf: "model", label: "model", zh: "模型" },
    { leaf: "reasoningEffort", label: "reasoning effort", zh: "推理强度" }
  ];
  return leaves.map(({ leaf, label, zh }) => ({
    path: ["agentRoutes", agent, leaf],
    label: group === undefined ? `${agent} ${label}` : `${agent} ${label} (${group.en})`,
    zh: group === undefined ? `${agent} ${zh}` : `${agent} ${zh}（${group.zh}）`,
    kind: "select",
    options: TEAM_MODEL_FALLBACK_OPTIONS[leaf],
    semantics: agentRouteLeafSentence(agent, leaf, "en"),
    semanticsZh: agentRouteLeafSentence(agent, leaf, "zh"),
    hint: knobHint(`agentRoutes.${agent}.${leaf}`, agentRouteLeafSentence(agent, leaf, "en"))
  }));
});
var SETTINGS_KNOBS = [
  { path: ["hashline", "maxDiffChars"], label: "Inline diff limit", zh: "行内 diff 上限", kind: "number" },
  { path: ["commentChecker", "autoCheck"], label: "Comment checker", zh: "注释检查", kind: "boolean" },
  { path: ["autoproject", "maxRounds"], label: "Autoproject rounds", zh: "Autoproject 轮数", kind: "number" },
  { path: ["memory", "vcs"], label: "Memory backend", zh: "记忆后端", kind: "select", options: ["git", "svn", "both"] },
  { path: ["team", "stateDir"], label: "Team state directory", zh: "团队状态目录", kind: "text" },
  { path: ["boulder", "dir"], label: "Boulder directory", zh: "Boulder 目录", kind: "text" },
  { path: ["watchdog", "enabled"], label: "Watchdog enabled", zh: "看门狗启用", kind: "boolean" },
  { path: ["watchdog", "warnSilenceMs"], label: "Silence warning threshold (ms)", zh: "静默告警阈值（毫秒）", kind: "number" },
  { path: ["watchdog", "tickIntervalMs"], label: "Watchdog tick interval (ms)", zh: "看门狗轮询间隔（毫秒）", kind: "number" },
  { path: ["watchdog", "warnStreakToEscalate"], label: "Warn streak before escalation", zh: "升级前连续告警次数", kind: "number" },
  { path: ["watchdog", "actionOnEscalate"], label: "Action on escalation", zh: "升级时的动作", kind: "select", options: ["pause", "warn-only"] },
  { path: ["watchdog", "toolInFlightMaxMs"], label: "Tool-in-flight bound (ms, 0 = no bound)", zh: "工具在飞上限（毫秒，0 表示不设上限）", kind: "number", hint: "how long ONE tool call may run before it stops explaining a silent member: past this bound the call is reported ONCE as a `tool-expired` incident (a warning — never a scene, never a hold, never an escalation), and `0` disables the bound" },
  { path: ["watchdog", "holdTtlMs"], label: "Hold TTL (ms, 0 = no expiry)", zh: "暂停持有有效期（毫秒，0 表示不设有效期）", kind: "number", hint: "how long a watchdog hold may stay latched before it auto-releases: past this bound the hold releases itself and changes ZERO team bytes, and activity newer than the hold releases it sooner — `0` disables the expiry" },
  { path: ["watchdog", "forceAfterMs"], label: "Force bound — silence (ms, 0 = off)", zh: "强制阈值——静默（毫秒，0 表示关闭）", kind: "number", hint: "how long a member may produce NO observable activity before the force supervisor acts: this is SILENCE, not task age, so a task running for hours with fresh tool stamps is never forced; `0` disables the rule" },
  { path: ["watchdog", "graceMs"], label: "Handoff grace (ms)", zh: "交接宽限期（毫秒）", kind: "number", hint: "the GRACE phase between the watchdog's ONE handoff directive and the kill: the member is told to write its handoff and end its turn, and it is interrupted only when this window expires with it still running" },
  { path: ["watchdog", "maxTaskAgeMs"], label: "Task-age ceiling (ms, 0 = never)", zh: "任务年龄上限（毫秒，0 表示从不）", kind: "number", hint: "an OPTIONAL hard ceiling on task AGE, `0` by default: age alone never forces a task, and turning this on reintroduces the 2026-11-06 failure mode in which members working for ~15 minutes were killed" },
  ...AGENT_ROUTE_KNOBS,
  { path: ["tui", "dashboardKey"], label: "Ctrl+A dependency view (old dsh-tui builds)", zh: "Ctrl+A 依赖视图（旧版 dsh-tui）", kind: "boolean", hint: "applies to hosts WITHOUT the sidebar panel seam (dsh-tui before 0.13.0) only: while MPD's team projection has a team with at least one task, Ctrl+A opens MPD's merged dependency view instead of the host's subagent dashboard, and with no team Ctrl+A keeps opening the host dashboard — on a host that offers the panel seam, Ctrl+A always keeps its host dashboard meaning and the merged view opens through alt+a and /mpd panel" }
];

// packages/mpd-config-plugin/src/jsonc-edit.ts
var DELETE = Symbol.for("mpd.jsonc.delete");
function isWs(ch) {
  return ch === " " || ch === "\t" || ch === `
` || ch === "\r";
}
function skipTrivia(src, pos) {
  let i = pos;
  for (;; ) {
    while (i < src.length && isWs(src[i]))
      i++;
    if (src[i] === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== `
`)
        i++;
      continue;
    }
    if (src[i] === "/" && src[i + 1] === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/"))
        i++;
      i = Math.min(src.length, i + 2);
      continue;
    }
    return i;
  }
}
function scanString(src, pos) {
  let i = pos + 1;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === '"')
      return i + 1;
    i++;
  }
  return src.length;
}
function scanValue(src, pos) {
  const start = pos;
  const ch = src[pos];
  if (ch === '"') {
    const end = scanString(src, pos);
    return { start, end };
  }
  let i = pos;
  while (i < src.length && !/[\s,}\]]/.test(src[i]))
    i++;
  return { start, end: i };
}
function parseContainer(src, open) {
  const kind = src[open] === "{" ? "object" : "array";
  const closeCh = kind === "object" ? "}" : "]";
  const entries = [];
  let i = skipTrivia(src, open + 1);
  let trailingComma = false;
  for (;; ) {
    if (i >= src.length)
      return;
    if (src[i] === closeCh) {
      return { kind, open, close: i, entries };
    }
    if (kind === "array") {
      let end2;
      if (src[i] === "{" || src[i] === "[") {
        const nested = parseContainer(src, i);
        if (nested === undefined)
          return;
        end2 = nested.close + 1;
      } else {
        end2 = scanValue(src, i).end;
      }
      entries.push({ valueStart: i, valueEnd: end2 });
      i = skipTrivia(src, end2);
      if (src[i] === ",") {
        i = skipTrivia(src, i + 1);
        trailingComma = src[i] === closeCh;
        continue;
      }
      if (src[i] === closeCh)
        continue;
      return;
    }
    if (src[i] !== '"')
      return;
    const keyStart = i;
    const keyEnd = scanString(src, i);
    const keyRaw = src.slice(keyStart, keyEnd);
    let key;
    try {
      key = JSON.parse(keyRaw);
    } catch {
      return;
    }
    i = skipTrivia(src, keyEnd);
    if (src[i] !== ":")
      return;
    i = skipTrivia(src, i + 1);
    if (i >= src.length)
      return;
    let end;
    if (src[i] === "{" || src[i] === "[") {
      const nested = parseContainer(src, i);
      if (nested === undefined)
        return;
      end = nested.close + 1;
    } else if (src[i] === '"') {
      end = scanString(src, i);
    } else {
      end = scanValue(src, i).end;
    }
    entries.push({ keyRaw, key, keyStart, keyEnd, valueStart: i, valueEnd: end });
    i = skipTrivia(src, end);
    if (src[i] === ",") {
      i = skipTrivia(src, i + 1);
      if (src[i] === closeCh)
        trailingComma = true;
      continue;
    }
    if (src[i] === closeCh)
      continue;
    return;
  }
}
function detectStyle(raw) {
  const crlf = (raw.match(/\r\n/g) ?? []).length;
  const lf = (raw.match(/(?<!\r)\n/g) ?? []).length;
  const indentMatch = raw.match(/\n([ \t]+)(?=")/);
  return {
    eol: crlf > lf ? `\r
` : `
`,
    trailingComma: /,\s*[}\]]/.test(raw.replace(/"(?:[^"\\]|\\.)*"/g, '""')),
    indent: indentMatch === null ? "  " : indentMatch[1]
  };
}
function stripJsoncText(src) {
  let out = "";
  let inString = false;
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (inString) {
      out += ch;
      if (ch === "\\") {
        out += src[i + 1] ?? "";
        i += 2;
        continue;
      }
      if (ch === '"')
        inString = false;
      i++;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      i++;
      continue;
    }
    if (ch === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== `
`)
        i++;
      continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/"))
        i++;
      i += 2;
      continue;
    }
    if (ch === ",") {
      const j = skipTrivia(src, i + 1);
      if (src[j] === "}" || src[j] === "]") {
        i++;
        continue;
      }
    }
    out += ch;
    i++;
  }
  return out;
}
function indentFor(src, open, style) {
  let depth = 0;
  let inString = false;
  for (let i = 0;i < open; i++) {
    const ch = src[i];
    if (inString) {
      if (ch === "\\")
        i++;
      else if (ch === '"')
        inString = false;
      continue;
    }
    if (ch === '"')
      inString = true;
    else if (ch === "{" || ch === "[")
      depth++;
    else if (ch === "}" || ch === "]")
      depth--;
  }
  return style.indent.repeat(Math.max(depth, 0));
}
function lineAt(src, offset) {
  let line = 1;
  for (let i = 0;i < offset && i < src.length; i++)
    if (src[i] === `
`)
      line++;
  return line;
}
function locate(src, root, path, allowMaterialise, parentOnly = false) {
  let container = root;
  for (let index = 0;index < path.length; index++) {
    const segment = path[index];
    const last = index === path.length - 1;
    if (container.kind === "array") {
      const at = Number(segment);
      if (!Number.isInteger(at) || at < 0 || at >= container.entries.length) {
        if (last)
          return { container, ok: true };
        if (allowMaterialise)
          return { container, missingFrom: index, ok: true };
        return { ok: false, reason: "span-not-proven", detail: `array index ${segment} out of range` };
      }
      const entry2 = container.entries[at];
      if (last)
        return { container, ...parentOnly ? {} : { entry: entry2 }, ok: true };
      const nested2 = parseContainer(src, entry2.valueStart);
      if (nested2 === undefined)
        return { ok: false, reason: "unsupported-shape", detail: "array element is not a container" };
      container = nested2;
      continue;
    }
    const matches = container.entries.filter((e) => e.key === segment);
    if (matches.length === 0) {
      if (last)
        return { container, ok: true };
      if (allowMaterialise)
        return { container, missingFrom: index, ok: true };
      return { ok: false, reason: "span-not-proven", detail: `missing intermediate "${segment}"` };
    }
    if (matches.length > 1) {
      const lines = matches.map((m) => lineAt(src, m.keyStart ?? m.valueStart)).join(", ");
      if (!last) {
        return { ok: false, reason: "ambiguous-intermediate", detail: `key "${segment}" appears ${matches.length} times (lines ${lines})` };
      }
      const chosen = matches[matches.length - 1];
      const duplicate = { lines: matches.map((m) => lineAt(src, m.keyStart ?? m.valueStart)) };
      return { container, entry: chosen, ok: true, ...duplicate };
    }
    const entry = matches[0];
    if (last)
      return { container, ...parentOnly ? {} : { entry }, ok: true };
    const nested = parseContainer(src, entry.valueStart);
    if (nested === undefined) {
      return { ok: false, reason: "unsupported-shape", detail: `"${segment}" is not an object` };
    }
    container = nested;
  }
  return { container, ok: true };
}
function surgicalEdit(raw, path, value, options = {}) {
  if (value === DELETE)
    return surgicalDelete(raw, path);
  const style = detectStyle(raw);
  let parsed;
  try {
    parsed = JSON.parse(stripJsoncText(raw));
  } catch (error) {
    return { ok: false, reason: "unparsable", detail: String(error?.message ?? error) };
  }
  let serialised;
  try {
    serialised = JSON.stringify(value, null, 2);
  } catch {
    return { ok: false, reason: "unsupported-shape", detail: "the value is not representable as JSON" };
  }
  if (serialised === undefined)
    return { ok: false, reason: "unsupported-shape", detail: "the value is not representable as JSON" };
  const open = skipTrivia(raw, 0);
  const root = parseContainer(raw, open);
  if (root === undefined)
    return { ok: false, reason: "unparsable", detail: "the scanner could not tokenise the document" };
  const found = locate(raw, root, path, options.insert === true);
  if (found.ok !== true)
    return found;
  if (found.entry !== undefined) {
    const existing = raw.slice(found.entry.valueStart, found.entry.valueEnd);
    if (existing === serialised)
      return { ok: true, text: raw, style, changed: false };
    const note = duplicateNote(found.lines, path, "updated");
    return {
      ok: true,
      text: raw.slice(0, found.entry.valueStart) + serialised + raw.slice(found.entry.valueEnd),
      style,
      changed: true,
      ...note === undefined ? {} : { notes: [note] }
    };
  }
  if (options.insert !== true)
    return { ok: false, reason: "span-not-proven", detail: path.join(".") };
  const eol = style.eol;
  const missingFrom = found.missingFrom ?? path.length - 1;
  const leafKey = path[missingFrom];
  const rest = path.slice(missingFrom + 1);
  let subtree = value;
  for (let i = rest.length - 1;i >= 0; i--) {
    const segment = rest[i];
    subtree = /^\d+$/.test(segment) ? [subtree] : { [segment]: subtree };
  }
  const serialisedSubtree = JSON.stringify(subtree, null, 2);
  const container = found.container;
  if (container.kind === "object") {
    const indent2 = indentFor(raw, container.open, style);
    const inner2 = indent2 + style.indent;
    const memberText = `${JSON.stringify(leafKey)}: ${serialisedSubtree.split(`
`).join(eol + inner2)}`;
    const entries2 = container.entries;
    if (entries2.length === 0) {
      const text = raw.slice(0, container.open + 1) + eol + inner2 + memberText + eol + indent2 + raw.slice(container.close);
      return { ok: true, text, style, changed: true };
    }
    const lastEntry2 = entries2[entries2.length - 1];
    const afterLast2 = skipTrivia(raw, lastEntry2.valueEnd);
    if (raw[afterLast2] === ",") {
      const insertAt = afterLast2 + 1;
      const tail = style.trailingComma ? "," : "";
      return { ok: true, text: raw.slice(0, insertAt) + eol + inner2 + memberText + tail + raw.slice(insertAt), style, changed: true };
    }
    return { ok: true, text: raw.slice(0, lastEntry2.valueEnd) + "," + eol + inner2 + memberText + raw.slice(lastEntry2.valueEnd), style, changed: true };
  }
  const indent = indentFor(raw, container.open, style);
  const inner = indent + style.indent;
  const entries = container.entries;
  const item = serialisedSubtree.split(`
`).join(eol + inner);
  if (entries.length === 0) {
    const text = raw.slice(0, container.open + 1) + eol + inner + item + eol + indent + raw.slice(container.close);
    return { ok: true, text, style, changed: true };
  }
  const lastEntry = entries[entries.length - 1];
  const afterLast = skipTrivia(raw, lastEntry.valueEnd);
  if (raw[afterLast] === ",") {
    const insertAt = afterLast + 1;
    const tail = style.trailingComma ? "," : "";
    return { ok: true, text: raw.slice(0, insertAt) + eol + inner + item + tail + raw.slice(insertAt), style, changed: true };
  }
  return { ok: true, text: raw.slice(0, lastEntry.valueEnd) + "," + eol + inner + item + raw.slice(lastEntry.valueEnd), style, changed: true };
}
function surgicalDelete(raw, path) {
  const style = detectStyle(raw);
  try {
    JSON.parse(stripJsoncText(raw));
  } catch (error) {
    return { ok: false, reason: "unparsable", detail: String(error?.message ?? error) };
  }
  const open = skipTrivia(raw, 0);
  const root = parseContainer(raw, open);
  if (root === undefined)
    return { ok: false, reason: "unparsable", detail: "the scanner could not tokenise the document" };
  const all = locateAllLeaves(raw, root, path);
  if (all.ok !== true)
    return all;
  const spans = all.entries.map((entry) => {
    const start = entry.keyStart ?? entry.valueStart;
    const end = entry.valueEnd;
    let from2 = start;
    let to = end;
    const tail = raw.slice(end);
    const commaAfter = /^\s*,/.exec(tail);
    if (commaAfter !== null) {
      to = end + commaAfter[0].length;
    } else {
      const head = raw.slice(0, start);
      const commaBefore = /,\s*$/.exec(head);
      if (commaBefore !== null)
        from2 = start - commaBefore[0].length;
    }
    return { from: from2, to };
  }).sort((a, b) => b.from - a.from);
  let text = raw;
  for (const span of spans)
    text = text.slice(0, span.from) + text.slice(span.to);
  const note = duplicateNote(all.lines, path, "removed");
  let reparsed;
  try {
    reparsed = JSON.parse(stripJsoncText(text));
  } catch (error) {
    return { ok: false, reason: "unsupported-shape", detail: `deletion would leave invalid JSONC: ${String(error?.message ?? error)}` };
  }
  return { ok: true, text, style, changed: true, ...note === undefined ? {} : { notes: [note] } };
}
function duplicateNote(lines, path, action) {
  if (lines === undefined || lines.length < 2)
    return;
  return {
    reason: "duplicate-key",
    lines: [...lines],
    detail: `key "${path.join(".")}" appears ${lines.length} times at lines ${lines.join(", ")}; ${action === "updated" ? "the last occurrence is the effective value and was updated" : "every occurrence was removed, so the key is unset at runtime too"}`
  };
}
function locateAllLeaves(src, root, path) {
  if (path.length === 0)
    return { ok: false, reason: "span-not-proven", detail: "the document root has no leaf span" };
  const parent = locate(src, root, path, false, true);
  if (parent.ok !== true)
    return parent;
  const last = path[path.length - 1];
  const entries = parent.container.kind === "array" ? parent.container.entries.filter((_entry, index) => String(index) === last) : parent.container.entries.filter((entry) => entry.key === last);
  if (entries.length === 0)
    return { ok: false, reason: "span-not-proven", detail: path.join(".") };
  const allProven = entries.every((entry) => entry.valueStart <= entry.valueEnd);
  if (!allProven)
    return { ok: false, reason: "span-not-proven", detail: path.join(".") };
  return { ok: true, entries, lines: entries.map((entry) => lineAt(src, entry.keyStart ?? entry.valueStart)) };
}
function readJsonc(raw) {
  try {
    return { ok: true, value: JSON.parse(stripJsoncText(raw)) };
  } catch (error) {
    return { ok: false, reason: "unparsable", detail: String(error?.message ?? error) };
  }
}

// packages/mpd-config-plugin/src/bridge.ts
import { existsSync, linkSync, mkdirSync as mkdirSync2, readFileSync, renameSync as renameSync2, statSync as statSync2, unlinkSync, writeFileSync } from "node:fs";
import { dirname as dirname2, join as join2 } from "node:path";
var DEFAULT_BRIDGE_OPTIONS = { writeBack: true, retries: 3 };
function createdFileHeader(now = new Date) {
  return `// mpd.jsonc — written by the mpd settings bridge (${now.toISOString()})
// Comments and key order are preserved: the bridge rewrites only the values it is asked to change.
`;
}
function resolveTargets(roots, projectFile) {
  const distinct = [...new Set(roots.filter((root) => typeof root === "string" && root.length > 0))];
  if (distinct.length === 0)
    return { kind: "refuse", reason: "no-live-session", candidates: [] };
  if (distinct.length > 1)
    return { kind: "refuse", reason: "ambiguous-multi-root", candidates: distinct };
  return { kind: "write", targets: targetFiles(distinct, projectFile) };
}
function sectionLeaves(section, prefix = []) {
  if (section === null || typeof section !== "object" || Array.isArray(section)) {
    return prefix.length === 0 ? [] : [{ path: prefix, value: section }];
  }
  const out = [];
  for (const [key, value] of Object.entries(section)) {
    if (value !== null && typeof value === "object" && !Array.isArray(value))
      out.push(...sectionLeaves(value, [...prefix, key]));
    else
      out.push({ path: [...prefix, key], value });
  }
  return out;
}
function changedLeaves(prev, next) {
  const key = (leaf) => leaf.path.join("\x00");
  const before = new Map(sectionLeaves(prev).map((leaf) => [key(leaf), leaf.value]));
  const after = sectionLeaves(next);
  const written = [];
  for (const leaf of after) {
    if (!before.has(key(leaf)) || JSON.stringify(before.get(key(leaf))) !== JSON.stringify(leaf.value))
      written.push(leaf);
  }
  const afterKeys = new Set(after.map(key));
  const removed = sectionLeaves(prev).filter((leaf) => !afterKeys.has(key(leaf)));
  return { written, removed };
}
function targetFiles(roots, projectFile) {
  const seen = new Set;
  const out = [];
  for (const root of roots) {
    const file = projectFile !== undefined && roots.length === 1 ? projectFile : join2(root, ".mpd", "mpd.jsonc");
    if (seen.has(file))
      continue;
    seen.add(file);
    out.push({ root, file });
  }
  return out;
}
function errnoOf(error) {
  const code = error?.code;
  return typeof code === "string" ? code : undefined;
}
function isWritableFile(file) {
  try {
    const info = statSync2(file);
    const mode = info.mode;
    if ((mode & 146) === 0)
      return { ok: false, reason: "EACCES", detail: "the target file has no write bit set" };
    return { ok: true };
  } catch (error) {
    if (existsSync(file))
      return { ok: false, reason: errnoOf(error) ?? "EACCES", detail: String(error?.message ?? error) };
    const dir = dirname2(file);
    try {
      if (!existsSync(dir))
        mkdirSync2(dir, { recursive: true });
      return { ok: true };
    } catch (error2) {
      return { ok: false, reason: errnoOf(error2) ?? "EACCES", detail: `cannot create ${dir}: ${String(error2?.message ?? error2)}` };
    }
  }
}
function writeBackLeaves(targets, leaves, options = DEFAULT_BRIDGE_OPTIONS) {
  if (!options.writeBack)
    return { writtenTo: [], results: [], skipped: "disabled", applies: "live" };
  if (leaves.length === 0)
    return { writtenTo: [], results: [], skipped: "no-changes", applies: "live" };
  if (targets.length === 0)
    return { writtenTo: [], results: [], skipped: "no-live-session", applies: "live" };
  const results = [];
  const writtenTo = [];
  for (const target of targets) {
    let attempt = 0;
    let settled = false;
    while (!settled && attempt <= options.retries) {
      attempt += 1;
      const existed = existsSync(target.file);
      let raw;
      if (existed) {
        const writable = isWritableFile(target.file);
        if (!writable.ok) {
          results.push({ root: target.root, file: target.file, outcome: "denied", reason: writable.reason === "EACCES" || writable.reason === "EPERM" ? "read-only" : writable.reason, detail: writable.detail });
          settled = true;
          break;
        }
        try {
          raw = readFileSync(target.file, "utf8");
        } catch (error) {
          results.push({ root: target.root, file: target.file, outcome: "denied", reason: errnoOf(error) ?? "EACCES", detail: String(error?.message ?? error) });
          settled = true;
          break;
        }
        const parsed = readJsonc(raw);
        if (parsed.ok !== true) {
          results.push({ root: target.root, file: target.file, outcome: "unparsable", reason: "unparsable", detail: parsed.detail ?? "the file is not valid JSONC" });
          settled = true;
          break;
        }
      } else {
        raw = createdFileHeader() + `{
}
`;
      }
      if (options.expectedText !== undefined && options.expectedText !== (existed ? raw : null)) {
        results.push({ root: target.root, file: target.file, outcome: "conflict", reason: "conflict", detail: "the project file changed before the edit" });
        break;
      }
      let text = raw;
      let refused;
      const notes = [];
      for (const leaf of leaves) {
        const edited = surgicalEdit(text, leaf.path, leaf.value, { insert: true });
        if (edited.ok !== true) {
          refused = { reason: edited.reason, detail: edited.detail };
          break;
        }
        if (edited.notes !== undefined)
          notes.push(...edited.notes.map((note) => ({ reason: note.reason, detail: note.detail, lines: note.lines })));
        text = edited.text;
      }
      if (refused !== undefined) {
        results.push({ root: target.root, file: target.file, outcome: "refused", reason: refused.reason, detail: refused.detail });
        settled = true;
        break;
      }
      if (text === raw) {
        results.push({ root: target.root, file: target.file, outcome: "unchanged" });
        settled = true;
        break;
      }
      try {
        options.hooks?.beforeCas?.(target.file);
      } catch {}
      if (existed) {
        let current;
        try {
          current = readFileSync(target.file, "utf8");
        } catch {
          current = undefined;
        }
        if (current !== raw) {
          if (attempt > options.retries) {
            results.push({ root: target.root, file: target.file, outcome: "conflict", reason: "conflict", detail: `the file changed under the bridge ${attempt} times; left untouched` });
            settled = true;
          }
          continue;
        }
      }
      const temp = `${target.file}.mpd-bridge-${process.pid}-${attempt}.tmp`;
      try {
        writeFileSync(temp, text, "utf8");
        if (existed)
          renameSync2(temp, target.file);
        else
          linkSync(temp, target.file);
      } catch (error) {
        const code = errnoOf(error);
        if (!existed && code === "EEXIST" && attempt <= options.retries)
          continue;
        results.push({
          root: target.root,
          file: target.file,
          outcome: code === "EEXIST" ? "conflict" : code === "EACCES" || code === "EPERM" ? "denied" : "refused",
          reason: code === "EEXIST" ? "conflict" : code ?? "unwritable",
          detail: String(error?.message ?? error)
        });
        settled = true;
        break;
      } finally {
        try {
          if (existsSync(temp))
            unlinkSync(temp);
        } catch {}
      }
      results.push({ root: target.root, file: target.file, outcome: existed ? "written" : "created", ...notes.length === 0 ? {} : { notes } });
      writtenTo.push(target.file);
      settled = true;
    }
  }
  return { writtenTo, results, applies: "live" };
}

// packages/mpd-config-plugin/src/index.ts
var name = "mpd-config";
var inject = dshSeamInject(DSH_SEAM_TOOLS);
var ENTRY_CONFIG_ID = "mpd-config";
var MARKER_PATH = ["bridge", "migratedRevision"];
function stripJsonc(src) {
  let out = "";
  let inString = false;
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (inString) {
      out += ch;
      if (ch === "\\") {
        out += src[i + 1] ?? "";
        i += 2;
        continue;
      }
      if (ch === '"')
        inString = false;
      i++;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      i++;
      continue;
    }
    if (ch === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== `
`)
        i++;
      continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/"))
        i++;
      i += 2;
      continue;
    }
    if (ch === ",") {
      let j = i + 1;
      for (;; ) {
        while (j < src.length && /\s/.test(src[j]))
          j++;
        if (src[j] === "/" && src[j + 1] === "/") {
          while (j < src.length && src[j] !== `
`)
            j++;
          continue;
        }
        if (src[j] === "/" && src[j + 1] === "*") {
          j += 2;
          while (j < src.length && !(src[j] === "*" && src[j + 1] === "/"))
            j++;
          j += 2;
          continue;
        }
        break;
      }
      if (src[j] === "}" || src[j] === "]") {
        i++;
        continue;
      }
    }
    out += ch;
    i++;
  }
  return out;
}
function parseJsonc(src) {
  return JSON.parse(stripJsonc(src));
}
function isPlainObject2(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}
var RESERVED_KEYS = new Set(["__proto__", "prototype", "constructor"]);
function deepMerge(base, over) {
  const out = {};
  const bkeys = isPlainObject2(base) ? Object.keys(base) : [];
  const okeys = isPlainObject2(over) ? Object.keys(over) : [];
  for (const key of new Set([...bkeys, ...okeys])) {
    if (RESERVED_KEYS.has(key))
      continue;
    const bv = isPlainObject2(base) ? base[key] : undefined;
    const ov = isPlainObject2(over) ? over[key] : undefined;
    if (isPlainObject2(bv) && isPlainObject2(ov))
      out[key] = deepMerge(bv, ov);
    else if (isPlainObject2(bv) && ov === undefined)
      out[key] = deepMerge(bv, {});
    else
      out[key] = ov !== undefined ? ov : bv;
  }
  return out;
}
function withoutMarker(section) {
  if (!isPlainObject2(section) || !isPlainObject2(section.bridge))
    return section;
  const rest = { ...section };
  const bridge = { ...section.bridge };
  delete bridge.migratedRevision;
  if (Object.keys(bridge).length === 0)
    delete rest.bridge;
  else
    rest.bridge = bridge;
  return rest;
}
var ROUTING_KEYS = ["projectFile", "userFile", "writeBack", "settingsBridge"];
function withoutEmptyEntries(block) {
  if (!isPlainObject2(block))
    return;
  const kept = {};
  for (const [entry, value] of Object.entries(block)) {
    if (isPlainObject2(value) && Object.keys(value).length === 0)
      continue;
    if (value === undefined)
      continue;
    kept[entry] = value;
  }
  return Object.keys(kept).length === 0 ? undefined : kept;
}
function rowKnobLayer(config) {
  const source = config;
  const layer = {};
  for (const [key, value] of Object.entries(source)) {
    if (ROUTING_KEYS.includes(key))
      continue;
    if (value === undefined)
      continue;
    if (key === "agentRoutes" || key === "teamModels") {
      const kept = withoutEmptyEntries(value);
      if (kept !== undefined)
        layer[key] = kept;
      continue;
    }
    layer[key] = value;
  }
  return layer;
}
function userFileFor(config) {
  const dshHome = process.env.DSH_HOME ?? join3(homedir(), ".dsh");
  return config.userFile ? resolve5(config.userFile) : join3(dshHome, "mpd.jsonc");
}
function loadConfig(config, root, settingsSection, rowKnobsOverride) {
  const userFile = userFileFor(config);
  const projectFile = config.projectFile ? resolve5(config.projectFile) : join3(root, ".mpd", "mpd.jsonc");
  const files = [userFile, projectFile];
  let merged = {};
  let project;
  const errors = [];
  for (const f of files) {
    if (!existsSync2(f))
      continue;
    try {
      const layer = parseJsonc(readFileSync2(f, "utf8"));
      if (f === projectFile)
        project = layer;
      merged = deepMerge(merged, layer);
    } catch (error) {
      errors.push(f + ": " + (error instanceof Error ? error.message : String(error)));
    }
  }
  const section = withoutMarker(settingsSection);
  const settingsApplied = isPlainObject2(section) && Object.keys(section).length > 0;
  if (settingsApplied)
    merged = deepMerge(merged, section);
  const rowKnobs = rowKnobsOverride ?? rowKnobLayer(config);
  if (Object.keys(rowKnobs).length > 0)
    merged = deepMerge(merged, rowKnobs);
  return { config: merged, project, files: files.filter((f) => existsSync2(f)), errors, settingsApplied };
}
function configValueAt(value, path) {
  return path.reduce((current, key) => current !== null && typeof current === "object" && Object.hasOwn(current, key) ? current[key] : undefined, value);
}
var AGENT_UNCONFIGURED_CODE2 = "AGENT_UNCONFIGURED";
var ROUTE_FORM_LEAVES = ["provider", "model", "reasoningEffort"];
function routeFormValuesOf(config) {
  const values = {};
  for (const agent of ROSTER_AGENT_NAMES) {
    const entry = agentRouteEntryOfMember(agent, config);
    if (!isPlainObject2(entry))
      continue;
    const fields = {};
    for (const leaf of ROUTE_FORM_LEAVES) {
      if (typeof entry[leaf] === "string")
        fields[leaf] = entry[leaf];
    }
    values[agent] = fields;
  }
  return values;
}
function missingLeavesOf(declared) {
  const missing = [];
  for (const leaf of ["provider", "model"]) {
    const value = declared[leaf];
    if (typeof value !== "string" || value.trim() === "")
      missing.push(leaf);
  }
  return missing;
}
function agentUnconfiguredMessage2(agent, detail) {
  return AGENT_UNCONFIGURED_CODE2 + ": " + agent + " is not usable — " + detail + "; nothing was written and no child was started. Configure it with /mpd-model, or set agentRoutes." + agent + " in .mpd/mpd.jsonc.";
}
function sanitizeFallbacks(raw) {
  const fallbacks = [];
  let dropped = 0;
  if (raw === undefined || raw === null)
    return { fallbacks, dropped };
  if (!Array.isArray(raw))
    return { fallbacks, dropped: 1 };
  for (const entry of raw) {
    if (!isPlainObject2(entry) || typeof entry.provider !== "string" || typeof entry.model !== "string" || entry.provider.trim() === "" || entry.model.trim() === "" || entry.reasoningEffort !== undefined && entry.reasoningEffort !== null && typeof entry.reasoningEffort !== "string") {
      dropped += 1;
      continue;
    }
    const effort = typeof entry.reasoningEffort === "string" ? entry.reasoningEffort.trim() : "";
    fallbacks.push({ provider: entry.provider.trim(), model: entry.model.trim(), ...effort === "" ? {} : { reasoningEffort: effort } });
  }
  return { fallbacks, dropped };
}
function agentRoutePath(agent, leaf) {
  return leaf === undefined ? "agentRoutes." + agent : "agentRoutes." + agent + "." + leaf;
}
function agentRouteEntryOfMember(member, config) {
  const agent = rosterAgentNameOf(member);
  if (agent === undefined)
    return;
  const table = config?.agentRoutes;
  if (!isPlainObject2(table))
    return;
  const key = agentNameKey(agent);
  for (const [declaredKey, value] of Object.entries(table)) {
    if (agentNameKey(declaredKey) === key)
      return value;
  }
  return;
}
function resolveAgentRoute(member, config) {
  const agent = rosterAgentNameOf(member);
  if (agent === undefined)
    return { ok: false, reason: "unrouted" };
  const declared = agentRouteEntryOfMember(agent, config);
  const missingAll = ["provider", "model"].map((leaf) => agentRoutePath(agent, leaf));
  if (declared === undefined || declared === null)
    return { ok: false, reason: "unconfigured", agent, missing: missingAll };
  if (!isPlainObject2(declared))
    return { ok: false, reason: "invalid", agent, problem: agentRoutePath(agent) };
  for (const leaf of ["provider", "model", "reasoningEffort"]) {
    const value = declared[leaf];
    if (value === undefined || value === null)
      continue;
    if (typeof value !== "string")
      return { ok: false, reason: "invalid", agent, problem: agentRoutePath(agent, leaf) };
  }
  const missing = missingLeavesOf(declared);
  if (missing.length > 0)
    return { ok: false, reason: "unconfigured", agent, missing: missing.map((leaf) => agentRoutePath(agent, leaf)) };
  const provider = String(declared.provider).trim();
  const model = String(declared.model).trim();
  const effort = typeof declared.reasoningEffort === "string" ? declared.reasoningEffort.trim() : "";
  const { fallbacks } = sanitizeFallbacks(declared.fallbacks);
  return {
    ok: true,
    agent,
    route: { provider, model, ...effort === "" ? {} : { reasoningEffort: effort }, ...fallbacks.length === 0 ? {} : { fallbacks } }
  };
}
function droppedFallbacksOf(member, config) {
  const agent = rosterAgentNameOf(member);
  if (agent === undefined)
    return 0;
  const declared = agentRouteEntryOfMember(agent, config);
  if (!isPlainObject2(declared))
    return 0;
  return sanitizeFallbacks(declared.fallbacks).dropped;
}
function agentRouteOfMember(member, config) {
  const resolution = resolveAgentRoute(member, config);
  return resolution.ok ? resolution.route : undefined;
}
var knobDict = SettingsSchema.dict ?? {};
var Config = markVolatile(Schema.object({
  projectFile: Schema.string(),
  userFile: Schema.string(),
  writeBack: Schema.boolean().default(true),
  settingsBridge: Schema.object({ writeBack: Schema.boolean().default(true) }),
  ...knobDict
}));
apply.Config = Config;
var SEED_MODEL_ID = "deepseek-flash";
var SEED_MARKER_VERSION = 2;
var SEED_MARKER_FILE = "model-config-seed.json";
function seedMarkerFor(root) {
  return join3(root, ".mpd", SEED_MARKER_FILE);
}
function chooseSeedRoute(catalog) {
  const pairs = [];
  for (const provider of catalog?.providers ?? []) {
    if (typeof provider?.id !== "string" || provider.id.trim() === "")
      continue;
    for (const model of provider.models ?? []) {
      if (typeof model?.id !== "string" || model.id.trim() === "")
        continue;
      pairs.push({ provider: provider.id.trim(), model: model.id.trim() });
    }
  }
  const exact = pairs.find((pair) => pair.model === SEED_MODEL_ID);
  if (exact !== undefined)
    return exact;
  return pairs.find((pair) => pair.model.toLowerCase().includes("flash"));
}
function buildAgentRoutesSeedBlock(route) {
  const entries = {};
  for (const agent of ROSTER_AGENT_NAMES) {
    const slot = teamModelSlotOfMember(agent);
    entries[agent] = { provider: route.provider, model: route.model, reasoningEffort: slot === "slot1" ? "max" : "high" };
  }
  return entries;
}
function agentRouteEntriesFromTeamModels(teamModels) {
  const legacy = isPlainObject2(teamModels) ? teamModels : {};
  const entries = {};
  for (const agent of ROSTER_AGENT_NAMES) {
    const slot = teamModelSlotOfMember(agent);
    const declared = slot === undefined ? undefined : legacy[slot];
    const entry = {};
    if (isPlainObject2(declared)) {
      for (const leaf of ["provider", "model", "reasoningEffort"]) {
        const value = declared[leaf];
        if (typeof value === "string")
          entry[leaf] = value;
      }
      if (Array.isArray(declared.fallbacks))
        entry.fallbacks = declared.fallbacks;
    }
    entries[agent] = entry;
  }
  return entries;
}
function hasLegacyTeamModels(teamModels) {
  if (!isPlainObject2(teamModels))
    return false;
  return TEAM_MODEL_SLOTS.some((slot) => Object.prototype.hasOwnProperty.call(teamModels, slot));
}
function seedAgentRoutesFile(file, entries) {
  const raw = existsSync2(file) ? readFileSync2(file, "utf8") : undefined;
  if (raw !== undefined) {
    const parsed = parseJsoncChecked(raw);
    if (parsed.ok !== true)
      return { outcome: "unreadable", detail: parsed.detail };
    const root = isPlainObject2(parsed.value) ? parsed.value : {};
    if (Object.prototype.hasOwnProperty.call(root, "agentRoutes"))
      return { outcome: "declared" };
  }
  const base = raw ?? `{}
`;
  const edited = surgicalEdit(base, ["agentRoutes"], entries, { insert: true });
  if (edited.ok !== true)
    return { outcome: "unreadable", detail: edited.reason };
  if (!edited.changed)
    return { outcome: "declared" };
  mkdirSync3(dirname3(file), { recursive: true });
  writeFileSync2(file, edited.text, "utf8");
  return { outcome: "seeded" };
}
function agentRoutesDeclaredIn(file) {
  if (!existsSync2(file))
    return "absent";
  const parsed = parseJsoncChecked(readFileSync2(file, "utf8"));
  if (parsed.ok !== true)
    return "unreadable";
  const root = isPlainObject2(parsed.value) ? parsed.value : {};
  return Object.prototype.hasOwnProperty.call(root, "agentRoutes") ? "declared" : "absent";
}
function teamModelsDeclaredIn(file) {
  if (!existsSync2(file))
    return "absent";
  const parsed = parseJsoncChecked(readFileSync2(file, "utf8"));
  if (parsed.ok !== true)
    return "unreadable";
  const root = isPlainObject2(parsed.value) ? parsed.value : {};
  return Object.prototype.hasOwnProperty.call(root, "teamModels") ? "declared" : "absent";
}
function seedMarkerVersionOf(markerFile) {
  if (!existsSync2(markerFile))
    return;
  try {
    const parsed = JSON.parse(readFileSync2(markerFile, "utf8"));
    if (!isPlainObject2(parsed))
      return;
    const version = parsed.version;
    return typeof version === "number" && Number.isFinite(version) ? version : undefined;
  } catch {
    return;
  }
}
function writeSeedMarker(markerFile, payload) {
  mkdirSync3(dirname3(markerFile), { recursive: true });
  writeFileSync2(markerFile, JSON.stringify({ version: SEED_MARKER_VERSION, ...payload, seededAt: new Date().toISOString() }, null, 2) + `
`, "utf8");
}
function seedAgentRoutesOnce(projectFile, markerFile, catalog, options = {}) {
  if ((seedMarkerVersionOf(markerFile) ?? 0) >= SEED_MARKER_VERSION)
    return { status: "marked" };
  if (options.agentRoutesDeclared === true) {
    writeSeedMarker(markerFile, { source: "declared" });
    return { status: "upgraded" };
  }
  if (hasLegacyTeamModels(options.legacyTeamModels)) {
    const entries2 = agentRouteEntriesFromTeamModels(options.legacyTeamModels);
    const written2 = seedAgentRoutesFile(projectFile, entries2);
    if (written2.outcome === "unreadable")
      return { status: "unreadable", detail: written2.detail };
    writeSeedMarker(markerFile, { source: "migration" });
    return written2.outcome === "seeded" ? { status: "migrated", entries: Object.keys(entries2).length } : { status: "declared", entries: Object.keys(entries2).length };
  }
  const route = chooseSeedRoute(catalog);
  if (route === undefined)
    return { status: "no-catalog", detail: "the catalog lists no deepseek-flash model" };
  const entries = buildAgentRoutesSeedBlock(route);
  const written = seedAgentRoutesFile(projectFile, entries);
  if (written.outcome === "unreadable")
    return { status: "unreadable", detail: written.detail };
  writeSeedMarker(markerFile, { source: "catalog", provider: route.provider, model: route.model });
  return written.outcome === "seeded" ? { status: "seeded", route, entries: Object.keys(entries).length } : { status: "declared", route, entries: Object.keys(entries).length };
}
function parseJsoncChecked(text) {
  try {
    const value = parseJsonc(text);
    return { ok: true, value };
  } catch (error) {
    return { ok: false, detail: String(error?.message ?? error) };
  }
}
function apply(ctx, config = {}) {
  markVolatile(Config);
  const dsh = resolveDshAdapter(ctx);
  const warn = (message) => {
    try {
      rowLogLine("mpd-config", message);
      if (ctx.logger && typeof ctx.logger.warn === "function")
        ctx.logger.warn(message);
    } catch {}
  };
  const bridge = {
    section: undefined,
    serviceReady: false,
    served: false,
    revision: undefined,
    report: undefined,
    migration: "not-attempted",
    degraded: undefined,
    namespaceRegistration: undefined,
    baseReason: undefined,
    baseCandidates: undefined,
    cleared: [],
    recorded: undefined
  };
  const pathKey = (path) => path.join("\x00");
  const isMarker = (path) => path[0] === MARKER_PATH[0];
  const bridgeOptions = () => ({
    writeBack: config.writeBack !== false && config.settingsBridge?.writeBack !== false && process.env.MPD_DSH_TUI_SETTINGS_BRIDGE !== "off",
    retries: DEFAULT_BRIDGE_OPTIONS.retries
  });
  const projectFileOverride = () => config.projectFile ? resolve5(config.projectFile) : undefined;
  const projectFileFor = (root) => projectFileOverride() ?? join3(root, ".mpd", "mpd.jsonc");
  const readRoot = () => {
    const roots = dsh.workspaceRootsAll();
    return roots.length === 1 ? roots[0] : dsh.workspaceRoot();
  };
  const readSection = () => {
    if (typeof dsh.settingsReader !== "function") {
      bridge.serviceReady = false;
      bridge.served = false;
      bridge.section = undefined;
      bridge.degraded = "adapter has no settingsReader seam (rebuild packages/mpd-dsh-adapter-plugin/dist)";
      return;
    }
    const reader = dsh.settingsReader(SETTINGS_NS);
    if (reader === undefined) {
      bridge.serviceReady = false;
      bridge.served = false;
      bridge.section = undefined;
      return;
    }
    bridge.serviceReady = true;
    const described = reader.describe();
    if (described === undefined) {
      bridge.served = false;
      bridge.section = undefined;
      return;
    }
    bridge.served = true;
    bridge.revision = described.revision;
    bridge.section = described.user;
    return described.user;
  };
  const snapshots = new Map;
  readSection();
  let entryKnobs;
  const readEntryConfig = () => {
    if (typeof dsh.settingsReader !== "function")
      return;
    const described = dsh.settingsReader(ENTRY_CONFIG_ID)?.describe();
    if (described === undefined)
      return;
    return isPlainObject2(described.user) ? described.user : undefined;
  };
  const stateFor = (workspace) => {
    const root = resolve5(workspace ?? readRoot());
    watchRoot(root);
    const cached = watchers.has(projectFileFor(root)) ? snapshots.get(root) : undefined;
    if (cached !== undefined)
      return cached;
    const loaded = loadConfig(config, root, bridge.section, entryKnobs);
    snapshots.set(root, loaded);
    return loaded;
  };
  const invalidateProjectFile = (root) => {
    if (projectFileOverride() !== undefined)
      snapshots.clear();
    else
      snapshots.delete(resolve5(root));
  };
  const reloadAt = (root) => {
    const previous = bridge.section;
    if (readSection() !== previous)
      snapshots.clear();
    invalidateProjectFile(root);
    reconcile(root);
    seedRoots([root]);
    return stateFor(root);
  };
  function reload(exec) {
    return reloadAt(dsh.workspaceRoot(exec)).config;
  }
  const reportLine = (report, note) => `[mpd-config] settings bridge${note ? " " + note : ""}: ` + JSON.stringify({ writtenTo: report.writtenTo, skipped: report.skipped ?? null, candidates: report.candidates ?? [], results: report.results, applies: report.applies, source: report.source ?? null, revision: report.revision ?? null });
  const warnRefusal = (reason, candidates) => {
    if (reason === "no-live-session") {
      warn(`[mpd-config] settings bridge: saved to settings — not yet written to any .mpd/mpd.jsonc (no live session). Start a session in the intended workspace to persist it.`);
      return;
    }
    if (reason === "ambiguous-multi-root") {
      warn(`[mpd-config] settings bridge: saved to settings — NOT written to any file: ${candidates.length} live workspaces, so the target is ambiguous. Candidates: ${candidates.join(", ")}. Keep one session live, or edit that workspace's .mpd/mpd.jsonc directly.`);
      return;
    }
    if (reason === "disabled") {
      warn(`[mpd-config] settings bridge: write-back is DISABLED by config (settingsBridge.writeBack=false or MPD_DSH_TUI_SETTINGS_BRIDGE=off) — the settings value took effect, no file was written.`);
      return;
    }
    warn(`[mpd-config] settings bridge: no file written (${reason}).`);
  };
  const reconcile = (root) => {
    const baseline = bridge.recorded;
    const target = resolveTargets(dsh.workspaceRootsAll(), projectFileOverride());
    if (baseline === undefined || target.kind !== "write" || target.targets[0]?.file !== baseline.file)
      return;
    const file = projectFileFor(root);
    if (baseline.file !== file || !existsSync2(file))
      return;
    let leaves;
    try {
      leaves = sectionLeaves(parseJsonc(readFileSync2(file, "utf8")));
    } catch {
      return;
    }
    const onDisk = new Map(leaves.filter((leaf) => !isMarker(leaf.path)).map((leaf) => [pathKey(leaf.path), leaf.value]));
    const section = bridge.section;
    const sectionKeys = new Set(sectionLeaves(section).map((leaf) => pathKey(leaf.path)));
    const unsetPaths = [];
    for (const [key, recorded] of baseline.leaves) {
      const current = onDisk.get(key);
      if (JSON.stringify(current) === JSON.stringify(recorded))
        continue;
      baseline.leaves.set(key, current);
      if (current === undefined)
        continue;
      if (!sectionKeys.has(key))
        continue;
      unsetPaths.push(key.split("\x00"));
    }
    if (unsetPaths.length === 0)
      return;
    if (settingsModelRetired)
      return;
    dsh.settingsMutate(SETTINGS_NS, unsetPaths.map((path) => ({ op: "unset", path })), bridge.revision).then((result) => {
      if (result.ok) {
        bridge.cleared.push(...unsetPaths.map((path) => path.join(".")));
        warn(`[mpd-config] settings bridge: a file edit won — cleared the overlapping settings override(s) ${unsetPaths.map((p) => p.join(".")).join(", ")} so the file's new value applies.`);
      } else {
        warn(`[mpd-config] settings bridge: could not clear the overlapping override(s) ${unsetPaths.map((p) => p.join(".")).join(", ")}: ${result.error}`);
      }
    });
  };
  const rememberFileValues = (file) => {
    try {
      const leaves = new Map(sectionLeaves(parseJsonc(readFileSync2(file, "utf8"))).filter((leaf) => !isMarker(leaf.path)).map((leaf) => [pathKey(leaf.path), leaf.value]));
      bridge.recorded = { file, leaves };
    } catch {}
  };
  const writeBack = (leaves, source, revision) => {
    if (leaves.length === 0)
      return;
    const options = bridgeOptions();
    if (!options.writeBack) {
      const disabled = { writtenTo: [], results: [], skipped: "disabled", applies: "live", source, revision, at: new Date().toISOString() };
      bridge.report = disabled;
      warnRefusal("disabled", []);
      warn(reportLine(disabled, "DISABLED"));
      return;
    }
    const decision = resolveTargets(dsh.workspaceRootsAll(), projectFileOverride());
    if (decision.kind === "refuse") {
      const refused = { writtenTo: [], results: [], skipped: decision.reason, candidates: decision.candidates, applies: "live", source, revision, at: new Date().toISOString() };
      bridge.report = refused;
      warnRefusal(decision.reason, decision.candidates);
      warn(reportLine(refused, decision.reason));
      return;
    }
    const report = writeBackLeaves(decision.targets, leaves, options);
    bridge.report = { ...report, source, revision, at: new Date().toISOString() };
    for (const target of decision.targets)
      if (report.writtenTo.includes(target.file))
        rememberFileValues(target.file);
    for (const result of report.results) {
      for (const note of result.notes ?? []) {
        warn(`[mpd-config] settings bridge: ${note.detail}${note.lines === undefined ? "" : " (occurrence lines: " + note.lines.join(", ") + ")"} [${result.file}]`);
      }
      if (result.outcome === "written" || result.outcome === "created" || result.outcome === "unchanged")
        continue;
      warn(`[mpd-config] settings bridge: ${result.outcome} for ${result.file}${result.reason ? " (" + result.reason + ")" : ""}${result.detail ? " — " + result.detail : ""} — the file is byte-untouched and the settings value still applies in the RUNNING process (no restart: the config service re-resolves on every save, and the model-config knobs are read per use); only a knob some plugin captured at its own mount keeps its captured value until the next dsh boot.`);
    }
    warn(reportLine(bridge.report, report.writtenTo.length > 0 ? "WROTE" : "OK"));
    watchRoot(decision.targets[0].root);
  };
  const watchers = new Map;
  function watchRoot(root) {
    const file = projectFileFor(root);
    if (watchers.has(file))
      return;
    try {
      const dir = dirname3(file);
      if (!existsSync2(dir))
        return;
      const name2 = basename(file);
      let timer;
      const listener = (_event, changed) => {
        if (changed !== null && changed !== undefined && String(changed) !== name2)
          return;
        if (timer !== undefined)
          clearTimeout(timer);
        timer = setTimeout(() => {
          reloadAt(root);
        }, 150);
        if (typeof timer.unref === "function")
          timer.unref();
      };
      const watcher = watch(dir, listener);
      const dispose = () => {
        if (timer !== undefined)
          clearTimeout(timer);
        try {
          watcher.close();
        } catch {}
      };
      watchers.set(file, dispose);
      if (typeof ctx.effect === "function")
        ctx.effect(() => dispose, "mpd-config: project-file watcher " + file);
    } catch {}
  }
  const migrate = () => {
    if (typeof dsh.settingsReader !== "function") {
      bridge.migration = "not-attempted-adapter-seam-absent";
      return;
    }
    const reader = dsh.settingsReader(SETTINGS_NS);
    const described = reader?.describe();
    if (described === undefined) {
      bridge.migration = "not-served";
      return;
    }
    const leaves = changedLeaves({}, withoutMarker(described.user)).written.filter((leaf) => !isMarker(leaf.path));
    if (leaves.length === 0) {
      bridge.migration = "nothing-to-migrate";
      return;
    }
    const migratedRevision = described.user?.bridge?.migratedRevision;
    if (described.revision !== undefined && migratedRevision === described.revision) {
      bridge.migration = "already-migrated";
      return;
    }
    const decision = resolveTargets(dsh.workspaceRootsAll(), projectFileOverride());
    if (decision.kind === "refuse") {
      bridge.migration = decision.reason === "no-live-session" ? "deferred-no-workspace" : `deferred-${decision.reason}`;
      if (decision.reason === "no-live-session")
        warn("[mpd-config] settings bridge: migration deferred — no live session workspace to migrate into (nothing was written to process.cwd()).");
      else
        warnRefusal(decision.reason, decision.candidates);
      return;
    }
    const report = writeBackLeaves(decision.targets, leaves, bridgeOptions());
    if (report.skipped !== undefined) {
      bridge.migration = `deferred-${report.skipped}`;
      return;
    }
    const bad = report.results.find((result) => result.outcome !== "written" && result.outcome !== "created" && result.outcome !== "unchanged");
    if (bad !== undefined) {
      bridge.migration = "writeback-failed";
      warn(`[mpd-config] settings bridge: migration did NOT complete (${bad.outcome}${bad.reason ? " " + bad.reason : ""} for ${bad.file}); the settings document is left untouched so nothing is lost.`);
      return;
    }
    for (const target of decision.targets)
      rememberFileValues(target.file);
    if (described.revision === undefined) {
      bridge.migration = "migrated-no-marker";
      return;
    }
    const revision = described.revision;
    const markerValue = revision + 1;
    dsh.settingsMutate(SETTINGS_NS, [{ op: "set", path: [...MARKER_PATH], value: markerValue }], revision).then((result) => {
      if (result.ok) {
        bridge.migration = "migrated";
        warn(`[mpd-config] settings bridge: migrated ${leaves.length} saved settings value(s) into ${decision.targets[0].file} (marker bridge.migratedRevision=${markerValue}).`);
      } else {
        bridge.migration = "marker-unavailable";
        warn(`[mpd-config] settings bridge: migrated the values but could not record the idempotence marker: ${result.error} — a later boot re-runs an idempotent no-op write.`);
      }
    });
  };
  if (typeof dsh.onSettingsDocumentUpdated === "function")
    dsh.onSettingsDocumentUpdated(ENTRY_CONFIG_ID, () => {
      const doc = readEntryConfig();
      if (doc === undefined)
        return;
      entryKnobs = rowKnobLayer(doc);
      snapshots.clear();
      warn(`[mpd-config] entry-config update: state re-loaded from the "${ENTRY_CONFIG_ID}" document (${Object.keys(entryKnobs).length} knob(s) in force) — no restart needed`);
    });
  if (typeof dsh.onSettingsDocumentUpdated !== "function") {
    bridge.degraded = bridge.degraded ?? "adapter has no onSettingsDocumentUpdated seam";
  } else
    dsh.onSettingsDocumentUpdated(SETTINGS_NS, (revision, source) => {
      const previous = bridge.section;
      const next = readSection();
      snapshots.clear();
      if (source === "provider")
        return;
      const delta = changedLeaves(previous, next);
      writeBack(delta.written.filter((leaf) => !isMarker(leaf.path)), source, revision);
    });
  if (typeof dsh.settingsMutate !== "function" && bridge.degraded === undefined)
    bridge.degraded = "adapter has no settingsMutate seam (the §1.2 override clearing is unavailable)";
  watchRoot(readRoot());
  for (const root of dsh.workspaceRootsAll())
    watchRoot(root);
  const baseForNamespace = () => {
    const roots = dsh.workspaceRootsAll();
    if (roots.length === 1)
      return { base: loadConfig(config, roots[0]).config, reason: "one-live-root" };
    if (roots.length === 0)
      return { base: loadConfig(config, readRoot()).config, reason: "mount-time-root" };
    warn(`[mpd-config] settings bridge: ${roots.length} live workspaces (${roots.join(", ")}) — the namespace base is NOT derived from a file, because the file is per-workspace and the namespace is host-global; both front doors will show the schema defaults until exactly one workspace is live.`);
    return { base: undefined, reason: "ambiguous-multi-root", candidates: roots };
  };
  let settingsModelRetired = false;
  const registerNamespace = (base) => {
    if (typeof dsh.settingsRegister !== "function") {
      bridge.degraded = "adapter has no settingsRegister seam (rebuild packages/mpd-dsh-adapter-plugin/dist)";
      return;
    }
    const result = dsh.settingsRegister(SETTINGS_NS, SettingsSchema, { base, applies: "restart" });
    if (result.ok !== true) {
      bridge.namespaceRegistration = result.error;
      settingsModelRetired = true;
      bridge.degraded = `the namespace-registry model is retired in this harness (${result.error}); the knobs are served as this row's config under the entry "mpd-config"`;
      warn(`[mpd-config] settings bridge: the namespace-registry model is RETIRED in this harness — the mpd knobs are served as this row's config (entry "mpd-config") and edited through the harness's own form. The legacy file write-back and override clearing are dormant.`);
      return;
    }
    bridge.namespaceRegistration = "registered";
    warn(`[mpd-config] settings bridge: registered the "${SETTINGS_NS}" namespace with the file-derived base (applies:'restart', design §10.1)`);
  };
  const registerWithFileBase = () => {
    const decision = baseForNamespace();
    bridge.baseReason = decision.reason;
    if (decision.candidates !== undefined)
      bridge.baseCandidates = decision.candidates;
    registerNamespace(decision.base);
  };
  if (typeof dsh.whenSettingsAvailable === "function")
    dsh.whenSettingsAvailable(registerWithFileBase);
  else
    registerWithFileBase();
  migrate();
  if (bridge.degraded !== undefined)
    warn("[mpd-config] settings bridge: degraded — " + bridge.degraded);
  const editWorkspaceAgentRoutes = (workspace, edits) => {
    if (projectFileOverride() !== undefined)
      return { ok: false, reason: "This profile points to a shared projectFile. Edit the shared file to change its routes." };
    const file = projectFileFor(workspace);
    try {
      const expectedText = existsSync2(file) ? readFileSync2(file, "utf8") : null;
      const parsed = readJsonc(expectedText ?? "{}");
      if (!parsed.ok)
        return { ok: false, reason: "The workspace's mpd.jsonc could not be parsed." };
      const table = configValueAt(parsed.value, ["agentRoutes"]);
      const globalRoutes = configValueAt(deepMerge(withoutMarker(bridge.section), entryKnobs ?? rowKnobLayer(config)), ["agentRoutes"]);
      const effectiveRoutes = loadConfig(config, workspace, bridge.section, entryKnobs).config.agentRoutes;
      const changes = [];
      for (const { agent, leaf, value } of edits) {
        if (rosterAgentNameOf(agent) !== agent || !ROUTE_FORM_LEAVES.includes(leaf))
          return { ok: false, reason: "Unknown roster route field." };
        const isAgentKey = (key2) => agentNameKey(key2) === agentNameKey(agent);
        const matches = isPlainObject2(table) ? Object.keys(table).filter(isAgentKey) : [];
        if (matches.length > 1)
          return { ok: false, reason: `The workspace declares multiple spellings of ${agent}. Keep one entry before editing its route.` };
        const active = isPlainObject2(effectiveRoutes) ? Object.keys(effectiveRoutes).find(isAgentKey) : undefined;
        if (value !== undefined && matches[0] !== undefined && active !== undefined && matches[0] !== active) {
          return { ok: false, reason: `The workspace uses ${matches[0]} but an inherited route uses ${active}. Use the same spelling before editing this field.` };
        }
        const key = matches[0] ?? active ?? agent;
        const globalEntry = configValueAt(globalRoutes, [key]);
        const shared = configValueAt(globalEntry, [leaf]);
        if (value !== undefined && (globalRoutes !== undefined && !isPlainObject2(globalRoutes) || globalEntry !== undefined && !isPlainObject2(globalEntry) || shared !== undefined && shared !== value)) {
          return { ok: false, reason: `A profile-wide setting overrides ${agentRoutePath(agent, leaf)}. Clear that setting before saving a different workspace value.` };
        }
        const path = ["agentRoutes", key, leaf];
        if (value === undefined && configValueAt(parsed.value, path) === undefined)
          continue;
        changes.push({ path, value: value === undefined ? DELETE : value });
      }
      if (changes.length === 0)
        return { ok: true };
      mkdirSync3(dirname3(file), { recursive: true });
      const [result] = writeBackLeaves([{ root: workspace, file }], changes, { ...DEFAULT_BRIDGE_OPTIONS, expectedText }).results;
      if (result === undefined || !["written", "created", "unchanged"].includes(result.outcome)) {
        return { ok: false, reason: `Could not save the workspace's mpd.jsonc (${result?.reason ?? result?.outcome ?? "no result"}).` };
      }
      for (const note of result.notes ?? [])
        warn(`[mpd-config] ${note.detail} [${file}]`);
      invalidateProjectFile(workspace);
      return { ok: true };
    } catch (error) {
      warn(`[mpd-config] workspace route edit failed for ${file}: ${error instanceof Error ? error.message : String(error)}`);
      return { ok: false, reason: "Could not read or write the workspace's mpd.jsonc." };
    }
  };
  ctx.provide("mpdConfig", {
    get: (key, workspace) => {
      const resolved = stateFor(workspace).config;
      return key === undefined ? resolved : configValueAt(resolved, key.split("."));
    },
    agentRouteResolutionOf: (member, workspace) => {
      const resolved = stateFor(workspace).config;
      const resolution = resolveAgentRoute(member, resolved);
      const dropped = droppedFallbacksOf(member, resolved);
      if (dropped > 0)
        warn("[mpd-config] agentRoutes for " + (resolution.ok ? resolution.agent : member) + ": dropped " + dropped + " malformed fallback entr" + (dropped === 1 ? "y" : "ies"));
      return resolution;
    },
    agentRouteOf: (member, workspace) => agentRouteOfMember(member, stateFor(workspace).config),
    workspaceAgentRoutes: (workspace) => {
      const state = stateFor(workspace);
      return { values: routeFormValuesOf(state.config), local: routeFormValuesOf(state.project) };
    },
    editWorkspaceAgentRoutes,
    reload,
    states: (workspace) => {
      const state = stateFor(workspace);
      return {
        files: state.files,
        errors: state.errors,
        settings: { namespace: SETTINGS_NS, serviceReady: bridge.serviceReady, served: bridge.served, revision: bridge.revision ?? null, applied: state.settingsApplied, degraded: bridge.degraded ?? null, writeBackEnabled: bridgeOptions().writeBack, registration: bridge.namespaceRegistration ?? null, baseFromFiles: bridge.baseReason === "one-live-root" || bridge.baseReason === "mount-time-root", baseReason: bridge.baseReason ?? null, baseCandidates: bridge.baseCandidates ?? [] },
        writeback: bridge.report ?? null,
        migration: bridge.migration,
        cleared: bridge.cleared,
        applies: "restart"
      };
    }
  });
  dsh.registerTool({
    name: "mpd_config_get",
    description: "Read the resolved mpd.jsonc runtime config (project .mpd/mpd.jsonc merged over user $DSH_HOME/mpd.jsonc). Consumed keys: memory.vcs/memory.dir/memory.agentSlug/memory.reflectionEvery, team.gate/team.stateDir/team.sensitivity, captain.investigation, delegation.gate, hashline.guardEditTools/hashline.maxDiffChars/hashline.registryFile, commentChecker.autoCheck/commentChecker.bin/commentChecker.timeoutMs/commentChecker.maxMessageChars, modelchain.<chainKey>, boulder.dir, autoproject.maxRounds/autoproject.planDir/autoproject.stateDir/autoproject.provider/autoproject.model/autoproject.reviewerModel/autoproject.maxReReviews, goal.enabled/goal.autoAnchor/goal.autoRounds, agentRoutes.<Agent>.provider/model/reasoningEffort/fallbacks (one route per roster agent, including an absent entry). The legacy teamModels block is answerable verbatim but is NOT a routing input.",
    parameters: { type: "object", properties: { key: { type: "string", description: "Optional dot-path to a single key, e.g. memory.vcs" } }, additionalProperties: false },
    output: { schema: { type: "object", properties: { config: { type: "object" }, key: { type: "string" }, value: {} }, required: ["config"] }, render: (_a, v) => textBlock(v.key ? "mpd config " + v.key + ": " + JSON.stringify(v.value, null, 1) : "mpd config: " + JSON.stringify(v.config, null, 1)) },
    execute: async (args, exec) => {
      const resolved = reload(exec);
      const key = args?.key ? String(args.key) : undefined;
      const value = key ? configValueAt(resolved, key.split(".")) ?? null : null;
      return key === undefined ? { config: resolved } : { config: resolved, key, value };
    }
  });
  dsh.registerTool({
    name: "mpd_config_reload",
    description: "Re-read the mpd.jsonc layers and refresh the resolved config (returns files found and any parse errors).",
    parameters: { type: "object", properties: {} },
    output: { schema: { type: "object", properties: { files: { type: "array", items: { type: "string" } }, errors: { type: "array", items: { type: "string" } } }, required: ["files", "errors"] }, render: (_a, v) => textBlock("mpd config reloaded: " + v.files.join(", ") + (v.errors.length ? " ERRORS: " + v.errors.join("; ") : "")) },
    execute: async (_args, exec) => {
      const { files, errors, config: resolved } = reloadAt(dsh.workspaceRoot(exec));
      return { files, errors, config: resolved };
    }
  });
  const seedStates = new Map;
  const seedStateOf = (root) => {
    const existing = seedStates.get(root);
    if (existing !== undefined)
      return existing;
    const fresh = { state: "pending", warned: false };
    seedStates.set(root, fresh);
    return fresh;
  };
  const legacyTeamModelsSourceOf = (root) => {
    const rowKnobs = entryKnobs ?? rowKnobLayer(config);
    if (isPlainObject2(rowKnobs) && Object.prototype.hasOwnProperty.call(rowKnobs, "teamModels"))
      return "the row config";
    if (isPlainObject2(bridge.section) && Object.prototype.hasOwnProperty.call(bridge.section, "teamModels"))
      return "the settings document";
    const file = projectFileFor(root);
    if (teamModelsDeclaredIn(file) === "declared")
      return file;
    const userFile = userFileFor(config);
    if (teamModelsDeclaredIn(userFile) === "declared")
      return userFile;
    return "the merged config";
  };
  const effectiveConfigFor = (root) => loadConfig(config, root, readSection(), entryKnobs);
  const seedRoots = (roots) => {
    const pending = [...new Set(roots.filter((root) => typeof root === "string" && root !== ""))].filter((root) => seedStateOf(root).state === "pending");
    if (pending.length === 0)
      return;
    const warnOnceFor = (root, line) => {
      const record = seedStateOf(root);
      if (record.warned)
        return;
      record.warned = true;
      warn(line);
    };
    const toAttempt = [];
    for (const root of pending) {
      const file = projectFileFor(root);
      const marker = seedMarkerFor(root);
      if ((seedMarkerVersionOf(marker) ?? 0) >= SEED_MARKER_VERSION) {
        seedStateOf(root).state = "done";
        continue;
      }
      const declared = agentRoutesDeclaredIn(file);
      if (declared === "unreadable") {
        seedStateOf(root).state = "done";
        warnOnceFor(root, "[mpd-config] could not initialize agentRoutes in " + file + ": the project file does not parse — nothing was written");
        continue;
      }
      const effective = effectiveConfigFor(root);
      if (effective.errors.length > 0) {
        seedStateOf(root).state = "done";
        warnOnceFor(root, "[mpd-config] could not initialize agentRoutes for " + root + ": a config layer does not parse (" + effective.errors.join("; ") + ") — nothing was written");
        continue;
      }
      if (declared === "declared" || Object.prototype.hasOwnProperty.call(effective.config, "agentRoutes")) {
        seedStateOf(root).state = "done";
        seedAgentRoutesOnce(file, marker, undefined, { agentRoutesDeclared: true });
        continue;
      }
      if (hasLegacyTeamModels(effective.config.teamModels)) {
        seedStateOf(root).state = "done";
        const migrated = seedAgentRoutesOnce(file, marker, undefined, { legacyTeamModels: effective.config.teamModels });
        if (migrated.status === "migrated") {
          warn("[mpd-config] migrated the legacy teamModels block from " + legacyTeamModelsSourceOf(root) + " into " + (migrated.entries ?? 0) + " agentRoutes entries in " + file + " — marked once at version " + SEED_MARKER_VERSION + " in " + marker);
          reloadAt(root);
        } else if (migrated.status === "unreadable") {
          warnOnceFor(root, "[mpd-config] could not migrate teamModels into " + file + ": " + (migrated.detail ?? "unreadable") + " — nothing was written");
        }
        continue;
      }
      toAttempt.push(root);
    }
    if (toAttempt.length === 0)
      return;
    if (typeof dsh.llmCatalog !== "function") {
      for (const root of toAttempt) {
        seedStateOf(root).state = "done";
        warnOnceFor(root, "[mpd-config] agentRoutes is not configured for " + root + " and the adapter has no catalog seam — nothing was written; a spawn for a roster agent reports AGENT_UNCONFIGURED");
      }
      return;
    }
    Promise.resolve(dsh.llmCatalog()).then((catalog) => {
      for (const root of toAttempt) {
        if (seedStateOf(root).state !== "pending")
          continue;
        const file = projectFileFor(root);
        const marker = seedMarkerFor(root);
        const result = seedAgentRoutesOnce(file, marker, catalog);
        if (result.status === "no-catalog") {
          warnOnceFor(root, "[mpd-config] agentRoutes is not configured for " + root + " and the model catalog lists no deepseek-flash model — nothing was written; a spawn for a roster agent reports AGENT_UNCONFIGURED");
          continue;
        }
        seedStateOf(root).state = "done";
        if (result.status === "seeded") {
          warn("[mpd-config] seeded " + file + " with all " + (result.entries ?? 0) + " agentRoutes entries (provider=" + (result.route?.provider ?? "?") + ", model=" + (result.route?.model ?? "?") + "; slot-1 group=max, the rest=high) from the configured catalog — marked at version " + SEED_MARKER_VERSION + " in " + marker);
          reloadAt(root);
        } else if (result.status === "unreadable") {
          warnOnceFor(root, "[mpd-config] could not initialize " + file + ": " + (result.detail ?? "unreadable") + " — nothing was written");
        }
      }
    }).catch((error) => {
      for (const root of toAttempt) {
        warnOnceFor(root, "[mpd-config] the model catalog read failed, so the one-time agentRoutes seed wrote nothing for " + root + ": " + String(error?.message ?? error));
      }
    });
  };
  seedRoots(dsh.workspaceRootsAll());
}
export {
  AGENT_UNCONFIGURED_CODE2 as AGENT_UNCONFIGURED_CODE,
  Config,
  ENTRY_CONFIG_ID,
  SEED_MARKER_FILE,
  SEED_MARKER_VERSION,
  SEED_MODEL_ID,
  SETTINGS_NS,
  agentRouteEntriesFromTeamModels,
  agentRouteEntryOfMember,
  agentRouteOfMember,
  agentRoutesDeclaredIn,
  agentUnconfiguredMessage2 as agentUnconfiguredMessage,
  apply,
  buildAgentRoutesSeedBlock,
  chooseSeedRoute,
  deepMerge,
  droppedFallbacksOf,
  hasLegacyTeamModels,
  inject,
  loadConfig,
  name,
  parseJsonc,
  resolveAgentRoute,
  seedAgentRoutesFile,
  seedAgentRoutesOnce,
  seedMarkerFor,
  seedMarkerVersionOf,
  stripJsonc,
  teamModelSlotOfMember,
  teamModelsDeclaredIn,
  userFileFor
};
