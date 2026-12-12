// packages/mpd-verify-plugin/src/index.ts
import { existsSync as existsSync3 } from "node:fs";
import { join as join6 } from "node:path";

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
function createLazyDshAdapter(ctx, options) {
  const warning = (line) => {
    try {
      (options.warn ?? ((text) => rowLogLine("mpd-dsh-adapter", "[" + options.label + "] " + text)))(line);
    } catch {}
  };
  let mounted;
  let temporary;
  let warnedPending = false;
  let warnedMissing = false;
  const resolve4 = () => {
    if (mounted !== undefined)
      return mounted;
    const active = probeMpdDsh(ctx, true);
    if (active.value !== undefined) {
      mounted = active.value;
      return mounted;
    }
    temporary ??= createDshAdapter(ctx);
    if (!probeMpdDsh(ctx, false).missing) {
      if (!warnedPending) {
        warnedPending = true;
        warning(adapterPendingWarning());
      }
      return temporary;
    }
    if (!warnedMissing) {
      warnedMissing = true;
      warning(adapterFallbackWarning());
    }
    return temporary;
  };
  return new Proxy({}, {
    get(_target, property) {
      const impl = resolve4();
      const value = impl[property];
      return typeof value === "function" ? value.bind(impl) : value;
    },
    has(_target, property) {
      return property in resolve4();
    }
  });
}

// packages/mpd-verify-plugin/src/service.ts
var VERIFY_SERVICE = "mpdVerify";

// packages/mpd-verify-plugin/src/law.ts
var GATED_WRITE_TOOLS = [
  "write",
  "edit",
  "mpd_hashline_edit",
  "mcp__ast_grep__rewrite",
  "mcp__ast_grep__scan"
];
var DEFAULT_CODE_EXTENSIONS = [
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".json",
  ".jsonc",
  ".yml",
  ".yaml",
  ".toml",
  ".sh",
  ".bash",
  ".zsh",
  ".ps1",
  ".cmd",
  ".bat",
  ".py",
  ".rs",
  ".go",
  ".css",
  ".html",
  ".vue",
  ".sql"
];
var CODE_BASENAMES = ["Dockerfile", "Makefile"];
var ALWAYS_WRITABLE_PREFIXES = [".mpd/", "docs/", "evidence/", "agent-references/"];
var VERIFIER_DOC_PREFIXES = [".mpd/plans/", "docs/", "agent-references/", ".mpd/verify/", "evidence/"];
var VERIFIER_README_PATTERN = /^packages\/[^/]+\/README(?:\.zh-CN)?\.md$/;
var DEFAULT_CONTRACT_PATH = "AGENTS.md";
function loopContractPath(loop) {
  const named = normalizeContractPath(loop?.contract);
  return named === undefined ? DEFAULT_CONTRACT_PATH : named;
}
function normalizeContractPath(raw) {
  if (typeof raw !== "string")
    return;
  const normalized = stripLeadingDot(toPosix(raw.trim())).replace(/\/+$/, "");
  return normalized === "" || normalized === "." ? undefined : normalized;
}
var VERIFIER_WRITE_PREFIX = ".mpd/verify/";
var VERIFIER_DENIED_TOOLS = [
  "bash",
  "powershell",
  "pwsh",
  "mcp__ast_grep__rewrite",
  "mcp__ast_grep__scan",
  "mcp__lsp__rename_symbol",
  "mcp__lsp__rename_symbol_strict",
  "mcp__codegraph__codegraph_explore",
  "mcp__lsp__find_definition",
  "mcp__lsp__find_references",
  "mcp__lsp__find_implementation",
  "mcp__lsp__get_diagnostics",
  "mcp__lsp__get_hover",
  "mcp__lsp__find_workspace_symbols",
  "mcp__lsp__prepare_call_hierarchy",
  "mcp__lsp__get_incoming_calls",
  "mcp__lsp__get_outgoing_calls"
];
var VERIFIER_DENIED_PREFIXES = ["agent_teams_", "mpd_", "spawn_teammate", "team_task_", "team_"];
var VERIFY_TOOL_PREFIX = "mpd_verify_";
var PATH_ARG_KEYS = ["file_path", "path", "filePath", "target"];
var PATH_LIST_TOOLS = ["mcp__ast_grep__rewrite", "mcp__ast_grep__search"];
function readTargetPath(toolName, args) {
  if (PATH_LIST_TOOLS.includes(toolName)) {
    const paths = args?.paths;
    if (Array.isArray(paths) && typeof paths[0] === "string")
      return paths[0];
  }
  for (const key of PATH_ARG_KEYS) {
    const value = args?.[key];
    if (typeof value === "string" && value !== "")
      return value;
  }
  return;
}
function classifyWriteTarget(workspaceRoot, raw, extensions = DEFAULT_CODE_EXTENSIONS) {
  if (typeof raw !== "string" || raw === "")
    return { kind: "pass", raw: String(raw ?? "") };
  const root = toPosix(workspaceRoot).replace(/\/+$/, "");
  const absolute = raw.startsWith("/") || /^[a-zA-Z]:[\\/]/.test(raw);
  const posixRaw = toPosix(raw);
  let rel;
  if (!absolute)
    rel = stripLeadingDot(posixRaw);
  else if (root !== "" && posixRaw.startsWith(root + "/"))
    rel = posixRaw.slice(root.length + 1);
  if (rel === undefined)
    return { kind: "code", raw, outside: true };
  const base = rel.slice(rel.lastIndexOf("/") + 1);
  if (ALWAYS_WRITABLE_PREFIXES.some((prefix) => rel.startsWith(prefix)))
    return { kind: "always", raw, rel };
  if (ALWAYS_WRITABLE_PREFIXES.some((prefix) => rel === prefix.replace(/\/$/, "")))
    return { kind: "always", raw, rel };
  if (/\.mdx?$/i.test(base) || /^LICENSE/i.test(base))
    return { kind: "always", raw, rel };
  if (anyAlwaysWritableSegment(rel))
    return { kind: "always", raw, rel };
  if (CODE_BASENAMES.includes(base))
    return { kind: "code", raw, rel };
  const dot = base.lastIndexOf(".");
  const ext = dot <= 0 ? "" : base.slice(dot).toLowerCase();
  return { kind: "code", raw, rel, ...ext !== "" && extensions.includes(ext) ? { declared: true } : {} };
}
function anyAlwaysWritableSegment(rel) {
  const segments = rel.split("/");
  return segments.some((segment) => ["docs", "evidence", "agent-references", ".mpd"].includes(segment));
}
function toPosix(value) {
  return String(value ?? "").replace(/\\/g, "/");
}
function stripLeadingDot(value) {
  return value.startsWith("./") ? value.slice(2) : value;
}
function verifierEnvelopeDecision(input) {
  const seat = input.seat;
  if (seat === undefined)
    return {};
  const tool = String(input.toolName ?? "");
  if (VERIFIER_DENIED_TOOLS.includes(tool)) {
    return { deny: "verification law: a bound VERIFIER seat may not call `" + tool + "`. The verifier works from the" + " frozen contract and the documentation and proves its verdict with mpd_verify_evidence" + " (a whitelisted gate runner and a content-free artifact probe). Shell access, source-returning" + " tools and every board/team mutation are outside the envelope." };
  }
  if (VERIFIER_DENIED_PREFIXES.some((prefix) => tool.startsWith(prefix)) && !tool.startsWith(VERIFY_TOOL_PREFIX)) {
    return { deny: "verification law: a bound VERIFIER seat may not call `" + tool + "` — staging, dispatching or" + " mutating a team is not verification. Use mpd_verify_evidence / mpd_verify_record." };
  }
  const raw = readTargetPath(tool, input.args);
  const isRead = tool === "read" || tool === "glob" || tool === "grep";
  const isWrite = tool === "write" || tool === "edit" || tool === "mpd_hashline_edit";
  if (isWrite) {
    const target2 = classifyWriteTarget(input.workspaceRoot, raw);
    if (target2.kind !== "pass" && target2.rel !== undefined && target2.rel.startsWith(VERIFIER_WRITE_PREFIX) && target2.outside !== true)
      return {};
    return { deny: "verification law: a bound VERIFIER seat may only write under `" + VERIFIER_WRITE_PREFIX + "` (the tool" + " writes the verification record itself). A verifier never fixes what it found — record the finding and a" + " FAIL bounces the work back to a writer as a repair task." };
  }
  if (!isRead)
    return {};
  if (raw === undefined) {
    return { deny: "verification law: a bound VERIFIER seat must NAME the path it reads while it is blind — a bare" + " `" + tool + "` would search the whole workspace, implementation included. Name one of the frozen docs or a" + " path under " + VERIFIER_DOC_PREFIXES.map((prefix) => "`" + prefix + "`").join(", ") + ". After a recorded FAIL" + " the ratchet unlocks implementation reading for diagnosis only." };
  }
  if (tool === "read" && seat.canonicalCellworkDoc !== undefined && toPosix(raw) === toPosix(seat.canonicalCellworkDoc))
    return {};
  const target = classifyWriteTarget(input.workspaceRoot, raw);
  if (target.kind === "pass")
    return {};
  if (isAllowedVerifierRead(target, seat))
    return seat.unlocked ? { countedRead: true } : {};
  if (seat.unlocked)
    return { countedRead: true };
  return { deny: "verification law: a bound VERIFIER seat may not read " + JSON.stringify(target.rel ?? target.raw) + " while it is BLIND. Record your verdict with mpd_verify_record first, from the frozen contract and the docs:" + " the blindness requirement is that the verdict precedes any implementation read, and reading first makes the" + " verification unprovable. A recorded FAIL unlocks implementation reading for diagnosis, counted." };
}
function isAllowedVerifierRead(target, seat) {
  if (target.rel === undefined || target.outside === true)
    return false;
  if (target.rel.split("/").includes(".."))
    return false;
  if (VERIFIER_DOC_PREFIXES.some((prefix) => target.rel.startsWith(prefix) || target.rel === prefix.replace(/\/$/, "")))
    return true;
  if (VERIFIER_README_PATTERN.test(target.rel))
    return true;
  return seat.docPaths.some((doc) => {
    const normalized = stripLeadingDot(toPosix(String(doc ?? "")));
    return normalized !== "" && target.rel === normalized;
  });
}
function sessionKeyOf(agent) {
  const view = agent;
  const candidates = [view?.session?.id, view?.sessionId, view?.id];
  for (const candidate of candidates)
    if (typeof candidate === "string" && candidate !== "")
      return candidate;
  return "workspace";
}
function resolveVerifyMode(raw) {
  const value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (value === "off")
    return "off";
  if (value === "advisory")
    return "advisory";
  return "hard";
}
function resolveEvidenceBy(raw) {
  const value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return value === "any" ? "any" : "verifier";
}
function isMpdCaptainSession(agent) {
  const header = agent?.session?.header;
  if (header === undefined || header === null)
    return false;
  if (header.origin === "subagent")
    return false;
  const depth = Number(header.delegationDepth);
  if (depth >= 1)
    return false;
  return header.agentPreset === "mpd";
}
function resolvePositiveInt(raw, fallback) {
  const value = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : Number.NaN;
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

// packages/mpd-verify-plugin/src/cellwork-contract.ts
import { readFileSync as readFileSync2, realpathSync as realpathSync2, statSync as statSync3 } from "node:fs";
import { isAbsolute as isAbsolute4, relative as relative4, resolve as resolve4, sep as sep5 } from "node:path";

// packages/mpd-verify-plugin/src/ledger.ts
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync as mkdirSync2, readFileSync, readdirSync, renameSync as renameSync2, statSync as statSync2, writeFileSync } from "node:fs";
import { isAbsolute as isAbsolute3, join as join2, relative as relative3, sep as sep4 } from "node:path";
function verifyRoot(workspace) {
  return join2(workspace, ".mpd", "verify");
}
function loopsDir(workspace) {
  return join2(verifyRoot(workspace), "loops");
}
function recordsDir(workspace) {
  return join2(verifyRoot(workspace), "records");
}
function evidenceDir(workspace) {
  return join2(verifyRoot(workspace), "evidence");
}
function repairsDir(workspace) {
  return join2(verifyRoot(workspace), "repairs");
}
function seatsPath(workspace) {
  return join2(verifyRoot(workspace), "seats.json");
}
function escapePath(workspace) {
  return join2(verifyRoot(workspace), "escape.jsonl");
}
function ensureDir(dir) {
  try {
    mkdirSync2(dir, { recursive: true });
    return true;
  } catch {
    return false;
  }
}
function readJson(path) {
  try {
    if (!existsSync(path))
      return;
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return;
  }
}
function writeJsonAtomic(path, value) {
  try {
    ensureDir(join2(path, ".."));
    const tmp = path + ".tmp-" + randomBytes(4).toString("hex");
    writeFileSync(tmp, JSON.stringify(value, null, 2) + `
`, "utf8");
    renameSync2(tmp, path);
    return true;
  } catch {
    return false;
  }
}
function listJson(dir) {
  const values = [];
  try {
    if (!existsSync(dir))
      return values;
    for (const name of readdirSync(dir).filter((entry) => entry.endsWith(".json")).sort()) {
      const value = readJson(join2(dir, name));
      if (value !== undefined)
        values.push(value);
    }
  } catch {}
  return values;
}
function mintId(prefix) {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z").replace("Z", "");
  return prefix + "-" + stamp + "-" + randomBytes(3).toString("hex");
}
function sha256File(path) {
  try {
    if (!existsSync(path) || !statSync2(path).isFile())
      return "";
    return createHash("sha256").update(readFileSync(path)).digest("hex");
  } catch {
    return "";
  }
}
function sha256Text(text) {
  return createHash("sha256").update(String(text ?? ""), "utf8").digest("hex");
}
function hashDoc(workspace, path) {
  const digest = sha256File(path);
  if (digest === "")
    return;
  const rel = relative3(workspace, path);
  const inside = rel !== "" && rel !== ".." && !rel.startsWith(".." + sep4) && !isAbsolute3(rel);
  if (!inside)
    return { path, sha256: digest };
  return { path: toPosixRelative(rel), sha256: digest };
}
function toPosixRelative(rel, separator = sep4) {
  return separator === "/" ? rel : rel.split(separator).join("/");
}
function readLoops(workspace) {
  return listJson(loopsDir(workspace));
}
function writeLoop(workspace, loop) {
  return writeJsonAtomic(join2(loopsDir(workspace), loop.loopId + ".json"), loop);
}
function readRecords(workspace) {
  return listJson(recordsDir(workspace));
}
function writeRecord(workspace, record) {
  return writeJsonAtomic(join2(recordsDir(workspace), record.recordId + ".json"), record);
}
function writeEvidence(workspace, meta, log) {
  const wroteLog = log === undefined ? true : (() => {
    try {
      ensureDir(evidenceDir(workspace));
      writeFileSync(join2(evidenceDir(workspace), meta.evidenceId + ".log"), log, "utf8");
      return true;
    } catch {
      return false;
    }
  })();
  return writeJsonAtomic(join2(evidenceDir(workspace), meta.evidenceId + ".json"), meta) && wroteLog;
}
function readEvidence(workspace) {
  return listJson(evidenceDir(workspace));
}
function writeRepair(workspace, repair) {
  return writeJsonAtomic(join2(repairsDir(workspace), repair.repairId + ".json"), repair);
}
function readSeats(workspace) {
  return readJson(seatsPath(workspace)) ?? { version: 1, seats: {} };
}
function writeSeats(workspace, seats) {
  return writeJsonAtomic(seatsPath(workspace), seats);
}
function appendEscape(workspace, sessionId, reason, path) {
  const prior = readEscapes(workspace).filter((row2) => row2.sessionId === sessionId).length;
  const row = {
    version: 1,
    at: new Date().toISOString(),
    sessionId,
    reason,
    count: prior + 1,
    ...path === undefined ? {} : { path }
  };
  try {
    ensureDir(verifyRoot(workspace));
    writeFileSync(escapePath(workspace), JSON.stringify(row) + `
`, { encoding: "utf8", flag: "a" });
    return row;
  } catch {
    return;
  }
}
function readEscapes(workspace) {
  const rows = [];
  try {
    if (!existsSync(escapePath(workspace)))
      return rows;
    for (const line of readFileSync(escapePath(workspace), "utf8").split(`
`)) {
      if (line.trim() === "")
        continue;
      try {
        rows.push(JSON.parse(line));
      } catch {}
    }
  } catch {}
  return rows;
}

// packages/mpd-verify-plugin/src/cellwork-contract.ts
function authorizedCellworkContract(service, site, input) {
  if (!isAbsolute4(input) || typeof service !== "object" || service === null || !("resolveSeat" in service) || typeof service.resolveSeat !== "function")
    return;
  const binding = service.resolveSeat({ checkoutRoot: site.workspace, sessionId: site.sessionId });
  if (typeof binding !== "object" || binding === null || !("kind" in binding) || binding.kind !== "member" || !("projectRoot" in binding) || typeof binding.projectRoot !== "string" || !("projectId" in binding) || typeof binding.projectId !== "string")
    return;
  try {
    const path = resolve4(input);
    const [state, plane, cellId, documents, filename, ...rest] = relative4(binding.projectRoot, path).split(sep5);
    if (state !== ".mpd" || plane !== "cellwork" || !/^cell-[\w.-]+$/.test(cellId ?? "") || documents !== "contracts" || !/^[\w.-]+(?:@r[1-9]\d*)?\.md$/.test(filename ?? "") || rest.length > 0)
      return;
    if (realpathSync2(path) !== path || !statSync3(path).isFile())
      return;
    const cell = readJson(resolve4(binding.projectRoot, ".mpd", "cellwork", cellId, "state.json"));
    return cell?.captainSessionId === site.sessionId && cell.phase !== "stopped" ? { path, projectId: binding.projectId } : undefined;
  } catch (error) {
    if (error instanceof Error)
      return;
    throw error;
  }
}
function cellworkContractDigest(contract) {
  try {
    return realpathSync2(contract.path) === contract.path && statSync3(contract.path).isFile() ? sha256File(contract.path) : "";
  } catch (error) {
    if (error instanceof Error)
      return "";
    throw error;
  }
}
function checkCellworkContract(loop) {
  const contract = loop.cellworkContract;
  if (contract === undefined)
    return;
  if (!contract.sha256)
    return { reason: "frozen-contract-unsealed", detail: "the originating cell has not sealed its producer contract yet" };
  const actual = cellworkContractDigest(contract);
  if (actual === "")
    return { reason: "frozen-contract-missing", detail: `cannot read sealed producer contract ${contract.path}` };
  if (actual !== contract.sha256)
    return { reason: "frozen-contract-drift", detail: `the sealed producer contract changed (${contract.path})` };
  return;
}
function sealCellworkContract(site, loopId) {
  const loop = readLoops(site.workspace).find((candidate) => candidate.loopId === loopId);
  const pending = loop?.cellworkContract;
  if (loop === undefined || pending === undefined || loop.sessionId !== site.sessionId || loop.status !== "armed")
    return { refused: "no pending Cellwork contract for this originating session and loop" };
  if (pending.sha256 !== undefined) {
    const refusal = checkCellworkContract(loop);
    return refusal === undefined ? { sha256: pending.sha256 } : { refused: refusal.detail };
  }
  const sha256 = cellworkContractDigest(pending);
  if (sha256 === "")
    return { refused: "cannot read the original prepared Cellwork contract" };
  try {
    if (!readFileSync2(pending.path, "utf8").includes(`mpd_verify_seat {loop_id:"${loopId}"}`) || cellworkContractDigest(pending) !== sha256)
      return { refused: "the prepared contract does not stably name its actual new verification loop" };
  } catch (error) {
    if (error instanceof Error)
      return { refused: error.message };
    throw error;
  }
  return writeLoop(site.workspace, { ...loop, cellworkContract: { ...pending, sha256 } }) ? { sha256 } : { refused: "could not persist the sealed Cellwork contract" };
}
function cellworkContractPending(site, path) {
  return readLoops(site.workspace).some((loop) => loop.sessionId === site.sessionId && loop.cellworkContract?.path === path && loop.cellworkContract.sha256 === undefined && loop.status === "armed");
}

// packages/mpd-verify-plugin/src/observe.ts
import { join as join4 } from "node:path";

// packages/mpd-verify-plugin/src/gates.ts
import { spawnSync } from "node:child_process";
import { existsSync as existsSync2, readFileSync as readFileSync3, statSync as statSync4 } from "node:fs";
import { basename, isAbsolute as isAbsolute5, join as join3, relative as relative5 } from "node:path";
var GATE_TABLE = [
  { id: "gates", cmd: "bun run verify:gates", runner: "bun", argv: ["run", "verify:gates"] },
  { id: "tests", cmd: "bun test packages", runner: "bun", argv: ["test", "packages"] },
  { id: "typecheck", cmd: "bun run typecheck", runner: "bun", argv: ["run", "typecheck"] },
  { id: "docs", cmd: "bun run verify:docs", runner: "bun", argv: ["run", "verify:docs"] },
  { id: "manifest", cmd: "bun run verify:manifest", runner: "bun", argv: ["run", "verify:manifest"] },
  { id: "comments", cmd: "bun run verify:comments", runner: "bun", argv: ["run", "verify:comments"] },
  { id: "rows", cmd: "bun run verify:rows", runner: "bun", argv: ["run", "verify:rows"] },
  { id: "vendor", cmd: "node scripts/verify-vendor.ts", runner: "node", argv: ["scripts/verify-vendor.ts"] },
  { id: "dist", cmd: "node scripts/verify-dist-fresh.ts", runner: "node", argv: ["scripts/verify-dist-fresh.ts"] },
  { id: "pack", cmd: "node scripts/pack-mpd.ts", runner: "node", argv: ["scripts/pack-mpd.ts"] }
];
var PROBE_PATH_LIMIT = 64;
var TAIL_CHARS = 4096;
function gateById(id) {
  return GATE_TABLE.find((entry) => entry.id === id);
}
var PROJECT_GATE_FILE = "mpd-gates.json";
var PROJECT_GATE_LIMIT = 32;
var PROJECT_GATE_ID_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;
var PROJECT_GATE_ARGV_LIMIT = 32;
var PROJECT_GATE_ARG_LIMIT = 4096;
function describeError(error) {
  return error instanceof Error ? error.message : String(error);
}
function refuseProjectFile(problem) {
  return {
    ok: false,
    refused: PROJECT_GATE_FILE + " at the workspace root is invalid (" + problem + "), so the gate call is refused instead of falling back to the frozen table"
  };
}
function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function loadProjectGates(workspace) {
  const file = join3(workspace, PROJECT_GATE_FILE);
  if (!existsSync2(file))
    return { ok: true, specs: [] };
  let text = "";
  try {
    text = readFileSync3(file, "utf8");
  } catch (error) {
    return refuseProjectFile("it cannot be read (" + describeError(error) + ")");
  }
  let parsed = undefined;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return refuseProjectFile("it is not valid JSON (" + describeError(error) + ")");
  }
  if (!isPlainObject(parsed))
    return refuseProjectFile("the top level must be an object");
  const allowedTopLevel = new Set(["version", "gates"]);
  for (const key of Object.keys(parsed)) {
    if (!allowedTopLevel.has(key))
      return refuseProjectFile("unknown top-level key " + JSON.stringify(key));
  }
  if (parsed.version !== undefined && parsed.version !== 1) {
    return refuseProjectFile("version must be 1, got " + JSON.stringify(parsed.version));
  }
  if (!("gates" in parsed))
    return refuseProjectFile("`gates` is missing");
  const gates = parsed.gates;
  if (!isPlainObject(gates))
    return refuseProjectFile("`gates` must be an object of gate entries");
  const ids = Object.keys(gates);
  if (ids.length > PROJECT_GATE_LIMIT) {
    return refuseProjectFile(ids.length + " gates are declared, and the limit is " + PROJECT_GATE_LIMIT);
  }
  const specs = [];
  for (const id of ids) {
    if (!PROJECT_GATE_ID_PATTERN.test(id)) {
      return refuseProjectFile("gate id " + JSON.stringify(id) + " must match " + PROJECT_GATE_ID_PATTERN.source);
    }
    const entry = gates[id];
    if (!isPlainObject(entry))
      return refuseProjectFile("gate " + JSON.stringify(id) + " must be an object with `argv`");
    for (const key of Object.keys(entry)) {
      if (key !== "cmd" && key !== "argv") {
        return refuseProjectFile("gate " + JSON.stringify(id) + " declares unknown key " + JSON.stringify(key));
      }
    }
    const declared = entry.argv;
    if (!Array.isArray(declared)) {
      return refuseProjectFile("gate " + JSON.stringify(id) + " needs `argv` to be an array of 1.." + PROJECT_GATE_ARGV_LIMIT + " strings");
    }
    if (declared.length < 1 || declared.length > PROJECT_GATE_ARGV_LIMIT) {
      return refuseProjectFile("gate " + JSON.stringify(id) + " declares " + declared.length + " argument(s), and `argv` must carry 1.." + PROJECT_GATE_ARGV_LIMIT);
    }
    const argv = [];
    for (let index = 0;index < declared.length; index += 1) {
      const argument = declared[index];
      if (typeof argument !== "string" || argument === "") {
        return refuseProjectFile("gate " + JSON.stringify(id) + " argv[" + index + "] must be a non-empty string");
      }
      if (argument.length > PROJECT_GATE_ARG_LIMIT) {
        return refuseProjectFile("gate " + JSON.stringify(id) + " argv[" + index + "] is " + argument.length + " characters long, and the limit is " + PROJECT_GATE_ARG_LIMIT);
      }
      argv.push(argument);
    }
    let cmd = argv.join(" ");
    if (entry.cmd !== undefined) {
      if (typeof entry.cmd !== "string" || entry.cmd.trim() === "") {
        return refuseProjectFile("gate " + JSON.stringify(id) + " `cmd` must be a non-empty string");
      }
      if (entry.cmd.length > PROJECT_GATE_ARG_LIMIT) {
        return refuseProjectFile("gate " + JSON.stringify(id) + " `cmd` is " + entry.cmd.length + " characters long, and the limit is " + PROJECT_GATE_ARG_LIMIT);
      }
      cmd = entry.cmd;
    }
    specs.push({ id, cmd, runner: "argv", argv });
  }
  return { ok: true, specs };
}
function resolveGate(workspace, id) {
  const project = loadProjectGates(workspace);
  if (!project.ok)
    return { ok: false, refused: project.refused };
  const declared = project.specs.find((entry) => entry.id === id);
  if (declared !== undefined)
    return { ok: true, spec: declared };
  const frozen = gateById(id);
  if (frozen !== undefined)
    return { ok: true, spec: frozen };
  return {
    ok: false,
    refused: "unknown-gate: " + JSON.stringify(id) + " is not on the fixed table. The ids are: " + [...project.specs.map((entry) => entry.id), ...GATE_TABLE.map((entry) => entry.id)].join(", ")
  };
}
function headerValue(value) {
  const json = JSON.stringify(value) ?? "null";
  return json.replace(/[\u007f-\u009f\u2028\u2029]/g, (character) => "\\u" + (character.codePointAt(0) ?? 0).toString(16).padStart(4, "0"));
}
function projectGateIdentity(workspace) {
  const file = join3(workspace, PROJECT_GATE_FILE);
  if (!existsSync2(file))
    return { state: "absent", sha256: "" };
  return { state: "present", sha256: sha256File(file) };
}
function runnerPath(runner) {
  if (runner === "node")
    return process.execPath;
  if (basename(process.execPath).startsWith("bun"))
    return process.execPath;
  for (const dir of String(process.env.PATH ?? "").split(":")) {
    const candidate = join3(dir, "bun");
    if (dir !== "" && existsSync2(candidate))
      return candidate;
  }
  return "bun";
}
function runGate(workspace, spec, timeoutMs) {
  const program = spec.runner === "argv" ? String(spec.argv[0] ?? "") : runnerPath(spec.runner);
  const argv = spec.runner === "argv" ? spec.argv.slice(1) : spec.argv;
  const child = spawnSync(program, [...argv], {
    cwd: workspace,
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: 64 * 1024 * 1024,
    shell: false
  });
  const spawnFailure = child.error === undefined ? "" : `
[spawn-error] ` + describeError(child.error) + `
`;
  const output = String(child.stdout ?? "") + String(child.stderr ?? "") + spawnFailure;
  const exit = typeof child.status === "number" ? child.status : child.signal !== null && child.signal !== undefined ? 124 : -1;
  const log = "# gate " + spec.id + " cmd: " + headerValue(spec.cmd) + " program: " + headerValue(program) + " argv: " + headerValue([...argv]) + `
` + output;
  return {
    spec,
    exit,
    output,
    log,
    tail: output.length > TAIL_CHARS ? output.slice(output.length - TAIL_CHARS) : output,
    outputSha256: sha256Text(log)
  };
}
function probeArtifacts(workspace, paths) {
  const readings = [];
  for (const raw of paths.slice(0, PROBE_PATH_LIMIT)) {
    const absolute = isAbsolute5(raw) ? raw : join3(workspace, raw);
    const rel = relative5(workspace, absolute);
    if (rel.startsWith("..") || isAbsolute5(rel)) {
      readings.push({ path: raw, exists: false, kind: "absent", bytes: 0, sha256: "", mtime: "" });
      continue;
    }
    try {
      if (!existsSync2(absolute)) {
        readings.push({ path: rel, exists: false, kind: "absent", bytes: 0, sha256: "", mtime: "" });
        continue;
      }
      const stat = statSync4(absolute);
      if (stat.isDirectory()) {
        readings.push({ path: rel, exists: true, kind: "dir", bytes: 0, sha256: "", mtime: stat.mtime.toISOString() });
        continue;
      }
      readings.push({
        path: rel,
        exists: true,
        kind: "file",
        bytes: stat.size,
        sha256: sha256File(absolute),
        mtime: stat.mtime.toISOString()
      });
    } catch {
      readings.push({ path: raw, exists: false, kind: "absent", bytes: 0, sha256: "", mtime: "" });
    }
  }
  return readings;
}

// packages/mpd-verify-plugin/src/observe.ts
var DELEGATION_TOOLS = [
  "spawn_teammate",
  "team_task_create",
  "team_task_update",
  "mpd_role_spawn",
  "mpd_workmate_spawn",
  "mpd_autoproject",
  "subagent",
  "subagent_fork",
  "workflow",
  "ralph",
  "agent_teams_plan",
  "agent_teams_dispatch"
];
function createVerifyRuntime(options) {
  const calls = [];
  const codeReads = new Map;
  const escapes = new Map;
  const counted = new Map;
  const delegations = [];
  const countedOf = (sessionId) => {
    const existing = counted.get(sessionId);
    if (existing !== undefined)
      return existing;
    const created = new Map;
    counted.set(sessionId, created);
    return created;
  };
  const seatOf = (workspace, sessionId) => {
    try {
      const seat = readSeats(workspace).seats?.[sessionId];
      if (seat === undefined)
        return;
      return {
        loopId: String(seat.loopId ?? ""),
        verifierId: String(seat.verifierId ?? sessionId),
        unlocked: seat.unlocked === true,
        docPaths: Array.isArray(seat.docPaths) ? seat.docPaths.map(String) : []
      };
    } catch {
      return;
    }
  };
  const recordImplementationRead = (sessionId, path, admitted, at) => {
    const entries = codeReads.get(sessionId) ?? [];
    const existing = entries.find((entry) => entry.path === path);
    if (existing !== undefined) {
      if (admitted)
        existing.admitted = true;
      return;
    }
    entries.push({ path, admitted, at });
    codeReads.set(sessionId, entries);
  };
  return {
    keyOf(agent) {
      return sessionKeyOf(agent);
    },
    noteCall(exec) {
      try {
        const toolName = String(exec?.name ?? "");
        if (toolName === "")
          return;
        const sessionId = sessionKeyOf(exec?.agent);
        const args = exec?.arguments;
        const workspace = options.dsh.workspaceRoot(exec);
        const raw = readTargetPath(toolName, args);
        const target = raw === undefined ? undefined : classifyWriteTarget(workspace, raw);
        const code = target?.kind === "code";
        calls.push({ sessionId, toolName, ...target?.rel === undefined ? {} : { path: target.rel }, code, at: new Date().toISOString() });
        if (code && !GATED_WRITE_TOOLS.includes(toolName)) {
          const named = target?.rel ?? String(raw ?? "");
          const mode = resolveVerifyMode(options.configValue("verify.mode"));
          const seat = seatOf(workspace, sessionId);
          const refused = mode === "hard" && seat !== undefined && verifierEnvelopeDecision({ toolName, args, workspaceRoot: workspace, seat }).deny !== undefined;
          if (named !== "")
            recordImplementationRead(sessionId, named, !refused, new Date().toISOString());
        }
        if (code && !GATED_WRITE_TOOLS.includes(toolName) && counted.has(sessionId)) {
          const reads = countedOf(sessionId);
          reads.set(target?.rel ?? String(raw ?? ""), (reads.get(target?.rel ?? String(raw ?? "")) ?? 0) + 1);
        }
      } catch {}
    },
    observedCodeRead(sessionId) {
      return (codeReads.get(sessionId) ?? []).some((entry) => entry.admitted);
    },
    observedImplementationReads(sessionId) {
      return (codeReads.get(sessionId) ?? []).filter((entry) => entry.admitted).map((entry) => entry.path);
    },
    escapeUses(sessionId) {
      return escapes.get(sessionId) ?? 0;
    },
    grantEscape(sessionId, uses) {
      escapes.set(sessionId, (escapes.get(sessionId) ?? 0) + uses);
    },
    consumeEscape(sessionId) {
      const held = escapes.get(sessionId) ?? 0;
      if (held <= 0)
        return false;
      escapes.set(sessionId, held - 1);
      return true;
    },
    countRead(sessionId, path) {
      try {
        const reads = countedOf(sessionId);
        reads.set(path, (reads.get(path) ?? 0) + 1);
      } catch {}
    },
    drainReads(sessionId) {
      const reads = countedOf(sessionId);
      const drained = [...reads.entries()].map(([path, count]) => ({ path, count }));
      reads.clear();
      return drained;
    },
    armedLoops(workspace) {
      try {
        return readLoops(workspace).map((loop) => ({
          loopId: loop.loopId,
          sessionId: loop.sessionId,
          status: loop.status,
          writerKind: loop.writer?.kind === "delegate" ? "delegate" : "self",
          writerId: String(loop.writer?.id ?? ""),
          verifierId: String(loop.verifier?.id ?? "unbound"),
          scope: Array.isArray(loop.scope) ? loop.scope.map(String) : [],
          expiresAt: String(loop.expiresAt ?? "")
        }));
      } catch {
        return [];
      }
    },
    seatFor(workspace, sessionId) {
      return seatOf(workspace, sessionId);
    },
    observedDelegations() {
      return [...delegations];
    },
    observedCount() {
      return calls.length;
    }
  };
}
function armDelegateLoop(workspace, sessionId, toolName, ttlMs) {
  const existing = readLoops(workspace).find((loop2) => loop2.sessionId === sessionId && loop2.status === "armed" && loop2.openedVia === "observer");
  if (existing !== undefined) {
    if (existing.gateFile === undefined) {
      const adopted = { ...existing, gateFile: projectGateIdentity(workspace) };
      writeJsonAtomic(join4(loopsDir(workspace), existing.loopId + ".json"), adopted);
    }
    return existing.loopId;
  }
  const now = new Date;
  const loopId = mintId("loop");
  const loop = {
    version: 1,
    loopId,
    taskId: null,
    gateFile: projectGateIdentity(workspace),
    workspace,
    sessionId,
    writer: { kind: "delegate", id: "delegate:" + toolName },
    verifier: { id: "unbound" },
    scope: [],
    status: "armed",
    openedVia: "observer",
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + ttlMs).toISOString()
  };
  return writeJsonAtomic(join4(loopsDir(workspace), loopId + ".json"), loop) ? loopId : undefined;
}
function installDelegationObserver(dsh, options) {
  try {
    return dsh.onPostToolExecute((exec) => {
      try {
        const toolName = String(exec?.name ?? "");
        if (!DELEGATION_TOOLS.includes(toolName))
          return;
        const sessionId = sessionKeyOf(exec?.agent);
        const workspace = dsh.workspaceRoot(exec);
        const loopId = armDelegateLoop(workspace, sessionId, toolName, options.loopTtlMs);
        if (loopId === undefined)
          options.warn("could not record the delegated loop for " + toolName + " — the loop will not appear in the ledger");
      } catch {}
      return;
    });
  } catch {
    options.warn("the delegation observer could not be installed — delegated loops will not be auto-armed");
    return () => {};
  }
}

// packages/mpd-dsh-adapter-plugin/src/dshgo-view.ts
var V1_COMPONENTS = Object.freeze([
  "stack",
  "row",
  "text",
  "metric",
  "chart",
  "compare",
  "steps",
  "callout",
  "options",
  "confirm",
  "list",
  "keyValue",
  "progress",
  "table",
  "actions",
  "image"
]);
var V2_ONLY_COMPONENTS = Object.freeze([
  "textField",
  "number",
  "stepper",
  "toggle",
  "slider",
  "select",
  "segmented",
  "chips",
  "date",
  "time",
  "rating",
  "form",
  "tabs",
  "collapsible",
  "accordion",
  "carousel",
  "timeline",
  "grid",
  "badge",
  "tag",
  "avatar",
  "codeBlock",
  "divider",
  "spacer",
  "emptyState",
  "gallery"
]);
var VIEW_KEY = "dsh-go/view";
var BUDGETS = Object.freeze({
  toolCard: Object.freeze({ bytes: 8192, nodes: 40, depth: 6 }),
  panel: Object.freeze({ bytes: 32768, nodes: 120, depth: 8 }),
  strip: Object.freeze({ bytes: 2048, nodes: 8, depth: 3 })
});
function isRecord2(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isBinding(value) {
  if (!isRecord2(value))
    return false;
  const keys = Object.keys(value);
  return keys.length === 1 && keys[0] === "$" && typeof value.$ === "string";
}
function isNode(value) {
  return isRecord2(value) && typeof value.type === "string";
}
function refuse(builder, detail) {
  throw new RangeError(`dsh-go view: ${builder} ${detail}`);
}
function choice(builder, field, value, allowed) {
  if (typeof value !== "string" || !allowed.includes(value)) {
    refuse(builder, `needs ${field} to be one of ${allowed.join(" / ")}, got ${JSON.stringify(value)}`);
  }
  return value;
}
function assertList(builder, field, value, max) {
  if (!Array.isArray(value))
    refuse(builder, `needs ${field} to be an array`);
  if (value.length > max)
    refuse(builder, `accepts at most ${max} ${field}, got ${value.length}`);
  return value;
}
var MAX_CHILDREN = 32;
function node(type, props) {
  const out = { type };
  for (const [key, value] of Object.entries(props))
    if (value !== undefined)
      out[key] = value;
  return out;
}
function style(input) {
  const known = ["card", "padding", "gap", "align", "columns", "dividers", "size", "weight", "color", "maxLines"];
  for (const key of Object.keys(input)) {
    if (!known.includes(key))
      refuse("style", `does not know the key "${key}" (decoration is the app's)`);
  }
  const out = {};
  if (input.card !== undefined)
    out.card = choice("style", "card", input.card, ["plain", "surface", "tinted", "outlined"]);
  if (input.padding !== undefined)
    out.padding = choice("style", "padding", input.padding, ["S", "M", "L"]);
  if (input.gap !== undefined)
    out.gap = choice("style", "gap", input.gap, ["S", "M", "L"]);
  if (input.align !== undefined)
    out.align = choice("style", "align", input.align, ["start", "center", "end"]);
  if (input.dividers !== undefined) {
    if (typeof input.dividers !== "boolean")
      refuse("style", "needs dividers to be a boolean");
    out.dividers = input.dividers;
  }
  if (input.size !== undefined)
    out.size = choice("style", "size", input.size, ["display", "title", "subtitle", "body", "caption", "mono"]);
  if (input.weight !== undefined)
    out.weight = choice("style", "weight", input.weight, ["regular", "medium", "semibold", "bold"]);
  if (input.maxLines !== undefined) {
    if (!Number.isInteger(input.maxLines) || input.maxLines < 1 || input.maxLines > 20) {
      refuse("style", "needs maxLines to be an integer 1–20");
    }
    out.maxLines = input.maxLines;
  }
  if (input.color !== undefined)
    out.color = choice("style", "color", input.color, ["accent"]);
  if (input.columns !== undefined) {
    if (input.columns === "equal")
      out.columns = "equal";
    else if (Array.isArray(input.columns) && input.columns.length > 0 && input.columns.length <= 8 && input.columns.every((weight) => Number.isInteger(weight) && weight >= 1 && weight <= 12)) {
      out.columns = [...input.columns];
    } else
      refuse("style", 'needs columns to be "equal" or 1–8 integer weights of 1–12');
  }
  return out;
}
function styleOf(input) {
  return input === undefined ? undefined : style(input);
}
function* componentNodes(view, depth = 1) {
  if (!isNode(view))
    return;
  yield { node: view, depth };
  for (const child of childrenOf(view))
    yield* componentNodes(child, depth + 1);
}
function childrenOf(node2) {
  const out = [];
  if (Array.isArray(node2.children))
    out.push(...node2.children);
  if (Array.isArray(node2.items)) {
    for (const item of node2.items)
      if (isRecord2(item) && Array.isArray(item.children))
        out.push(...item.children);
  }
  return out;
}
function stack(children, props = {}) {
  assertList("stack", "children", children, MAX_CHILDREN);
  return node("stack", { children, title: props.title, style: styleOf(props.style) });
}
function row(children, props = {}) {
  assertList("row", "children", children, MAX_CHILDREN);
  return node("row", { children, title: props.title, style: styleOf(props.style) });
}
function metric(props) {
  return node("metric", { label: props.label, value: props.value, tone: props.tone, caption: props.caption, style: styleOf(props.style) });
}
function table(props) {
  assertList("table", "columns", props.columns, 8);
  const rows = assertList("table", "rows", props.rows, 50);
  for (const cells of rows)
    assertList("table", "row cells", cells, props.columns.length);
  return node("table", { columns: props.columns, rows });
}
function keyValue(items, props = {}) {
  assertList("keyValue", "items", items, 24);
  return node("keyValue", { items, title: props.title, style: styleOf(props.style) });
}
function callout(value, props = {}) {
  return node("callout", { text: value, tone: props.tone, style: styleOf(props.style) });
}
function countViewNodes(view) {
  let nodes = 0;
  for (const _found of componentNodes(view))
    nodes += 1;
  return nodes;
}
function viewDepth(view) {
  let depth = 0;
  for (const found of componentNodes(view))
    depth = Math.max(depth, found.depth);
  return depth;
}
function measureView(view) {
  const encoded = JSON.stringify(view);
  const bytes = encoded === undefined ? 0 : new TextEncoder().encode(encoded).length;
  return { bytes, nodes: countViewNodes(view), depth: viewDepth(view) };
}
function fitsBudget(view, budget) {
  const target = typeof budget === "string" ? BUDGETS[budget] : budget;
  const measured = measureView(view);
  return measured.bytes <= target.bytes && measured.nodes <= target.nodes && measured.depth <= target.depth;
}
var NAMED_COLOURS = Object.freeze([
  "red",
  "orange",
  "amber",
  "green",
  "teal",
  "blue",
  "indigo",
  "violet",
  "pink",
  "gray"
]);
var COLOUR_KEYS = Object.freeze(["accent", "color", "background"]);
var BANNED_STYLE_KEYS = Object.freeze([
  "radius",
  "borderRadius",
  "position",
  "left",
  "right",
  "top",
  "bottom",
  "width",
  "height",
  "fontSize",
  "lineHeight",
  "fontFamily",
  "opacity",
  "gradient",
  "transform",
  "zIndex",
  "elevation",
  "shadow"
]);
var SPACING_STEPS = Object.freeze(["S", "M", "L"]);
var DATA_COMPONENTS = Object.freeze([
  "metric",
  "table",
  "keyValue",
  "list",
  "chart",
  "progress",
  "steps",
  "compare",
  "timeline",
  "options",
  "codeBlock",
  "gallery",
  "image"
]);
function losslessJson(value) {
  try {
    const encoded = JSON.stringify(value);
    return encoded === undefined ? undefined : JSON.parse(encoded);
  } catch {
    return;
  }
}
function hasBinding(value) {
  if (isBinding(value))
    return true;
  if (Array.isArray(value))
    return value.some(hasBinding);
  if (isRecord2(value))
    return Object.values(value).some(hasBinding);
  return false;
}
function hasV2Component(value) {
  for (const found of componentNodes(value)) {
    if (V2_ONLY_COMPONENTS.includes(found.node.type))
      return true;
  }
  return false;
}
function toolCard(build) {
  return (args, value) => {
    try {
      const built = losslessJson(build(args, value));
      if (!isNode(built))
        return {};
      const view = built;
      if (view.accent !== undefined)
        return {};
      if (view.v === 2 || hasV2Component(view))
        return {};
      if (hasBinding(view))
        return {};
      if (!fitsBudget(view, "toolCard"))
        return {};
      return { [VIEW_KEY]: view };
    } catch {
      return {};
    }
  };
}

// packages/mpd-verify-plugin/src/dshgo-cards.ts
function isRecord3(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function recordOf(value) {
  return isRecord3(value) ? value : {};
}
function recordsAt(source, key) {
  const raw = source[key];
  return Array.isArray(raw) ? raw.filter(isRecord3) : [];
}
function stringOf(value, fallback) {
  return typeof value === "string" && value !== "" ? value : fallback;
}
function numberOf(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
function clip(value, max) {
  return value.length <= max ? value : value.slice(0, max - 1) + "…";
}
function tail(value, max) {
  return value.length <= max ? value : "…" + value.slice(value.length - (max - 1));
}
function buildVerifyEvidenceCard(_args, value) {
  const v = recordOf(value);
  const refused = typeof v.refused === "string" ? v.refused : "";
  if (refused !== "") {
    return stack([callout(clip(refused, 600), { tone: "bad" })], { title: "Verify evidence" });
  }
  const probes = recordsAt(v, "probe");
  const evidenceId = stringOf(v.evidenceId, "(unknown)");
  if (probes.length > 0) {
    return stack([
      row([
        metric({ label: "Probed", value: probes.length }),
        metric({ label: "Evidence", value: clip(evidenceId, 24) })
      ]),
      table({
        columns: ["Path", "Bytes", "SHA-256"],
        rows: probes.slice(0, 20).map((probe) => [clip(stringOf(probe.path, "?"), 48), numberOf(probe.bytes), clip(stringOf(probe.sha256, "—"), 12)])
      })
    ], { title: "Verify evidence" });
  }
  const exit = numberOf(v.exit);
  return stack([
    row([
      metric({ label: "Exit", value: exit, tone: exit === 0 ? "good" : "bad" }),
      metric({ label: "Freeze", value: stringOf(v.gateFreeze, "unfrozen") })
    ]),
    keyValue([
      ["Gate", stringOf(v.gate, "(unknown)")],
      ["Evidence", clip(evidenceId, 24)],
      ["Log", tail(stringOf(v.logPath, "(none)"), 72)]
    ])
  ], { title: "Verify evidence" });
}
function buildVerifyRecordCard(_args, value) {
  const v = recordOf(value);
  const refused = recordOf(v.refused);
  if (Object.keys(refused).length > 0) {
    const reason = stringOf(refused.reason, "refused");
    const detail = stringOf(refused.detail, "");
    return stack([callout(clip("refused [" + reason + "]: " + detail, 600), { tone: "bad" })], { title: "Verify record" });
  }
  const verdict = stringOf(v.verdict, "(unknown)");
  const sources = numberOf(v.sources);
  const gateEvidenceCount = numberOf(v.gateEvidence);
  const children = [
    row([
      metric({ label: "Verdict", value: verdict, tone: verdict === "PASS" ? "good" : verdict === "FAIL" ? "bad" : "muted" }),
      metric({ label: "Gate evidence", value: gateEvidenceCount }),
      metric({ label: "Sources", value: sources })
    ]),
    keyValue([
      ["Record", stringOf(v.recordId, "(unknown)")],
      ["Basis", stringOf(v.basis, "(unproven)")],
      ["Record path", tail(stringOf(v.recordPath, "(none)"), 72)]
    ])
  ];
  const repair = recordOf(v.repair);
  if (Object.keys(repair).length > 0) {
    children.push(callout("repair opened: " + clip(stringOf(repair.repairId, "(unknown)"), 60), { tone: "warn" }));
  }
  return stack(children, { title: "Verify record" });
}
var VERIFY_EVIDENCE_CARD = toolCard(buildVerifyEvidenceCard);
var VERIFY_RECORD_CARD = toolCard(buildVerifyRecordCard);

// packages/mpd-verify-plugin/src/record.ts
var REFUSAL = {
  sameAgent: "same-agent",
  noDocSources: "no-doc-sources",
  noGateEvidence: "no-gate-evidence",
  forgedEvidence: "forged-evidence",
  bindUnproven: "bind-unproven",
  failWithoutFindings: "fail-without-findings",
  findingWithoutBasis: "finding-without-basis",
  blindSpent: "blind-spent",
  unknownLoop: "unknown-loop",
  missingSeats: "missing-seats",
  prePluginUnlocked: "pre-plugin-unlocked",
  prePluginUnattested: "pre-plugin-unattested",
  postInstallClaim: "post-install-claim"
};
function validateVerificationRecord(record, context) {
  const refuse2 = (reason, detail) => ({ ok: false, reason, detail });
  if (record.basis.kind !== "pre-plugin" && !context.loopKnown) {
    return refuse2(REFUSAL.unknownLoop, "loop " + JSON.stringify(record.loopId) + " is not in this workspace's ledger — open it with mpd_verify_open first");
  }
  if (record.writerId === "" || record.verifierId === "") {
    return refuse2(REFUSAL.missingSeats, "the record must name both seats: a writer (the agent that wrote the code) and a verifier (the agent that checked it)");
  }
  if (record.verifierId === record.writerId) {
    return refuse2(REFUSAL.sameAgent, "the verifier and the writer are the same agent (" + JSON.stringify(record.writerId) + "): the law requires code written by A to be verified by a DIFFERENT agent B");
  }
  if (record.basis.kind === "pre-plugin") {
    if (record.unlockedReads.length > 0) {
      return refuse2(REFUSAL.prePluginUnlocked, "a pre-plugin record may not carry unlockedReads: the exemption exists for records authored" + " before the observing plugin was live, and a diagnosis window is something the live law opens");
    }
    if (String(record.basis.attestation ?? "") !== "no-guard-in-process" || record.basis.frozenContract.sha256 !== context.frozenContractSha) {
      return refuse2(REFUSAL.prePluginUnattested, 'a pre-plugin record must carry basis.attestation "no-guard-in-process" and a' + " basis.frozenContract.sha256 that still matches the file on disk (expected " + JSON.stringify(String(context.frozenContractSha ?? "")) + ", got " + JSON.stringify(String(record.basis.frozenContract.sha256 ?? "")) + ") — an unattestable contract is not an attested one");
    }
    if (context.bootInstalledAt !== undefined && Date.parse(record.createdAt) >= Date.parse(context.bootInstalledAt)) {
      return refuse2(REFUSAL.postInstallClaim, "this record claims the pre-plugin basis but was created at " + JSON.stringify(record.createdAt) + ", which does not precede the law's first boot marker (" + JSON.stringify(context.bootInstalledAt) + "): the exemption closes the moment the guard is live");
    }
  }
  if (record.verdict === "PASS") {
    const spent = context.loggedImplementationReads ?? [];
    if (spent.length > 0) {
      return refuse2(REFUSAL.blindSpent, "this seat's blindness is SPENT: the plugin's own observation log recorded " + spent.map((path) => JSON.stringify(path)).join(", ") + " as path(s) this verifier read" + (context.seatUnlocked ? ", inside a diagnosis window an earlier FAIL unlocked" : "") + ", so a PASS cannot rest on its blindness. A PASS must come from a fresh verifier that has read nothing;" + " from this seat a FAIL is still admissible, which is what keeps its diagnosis window open.");
    }
  }
  if (record.verdict === "FAIL") {
    if (record.findings.length === 0) {
      return refuse2(REFUSAL.failWithoutFindings, "a FAIL must carry at least one finding (with severity, symptom, expected behaviour and the docSource that proves it)");
    }
    const unsupported = record.findings.find((finding) => String(finding.docSource ?? "") === "");
    if (unsupported !== undefined) {
      return refuse2(REFUSAL.findingWithoutBasis, "finding " + JSON.stringify(String(unsupported.id ?? "")) + " cites no docSource: every finding must rest on a document, because the verifier works from the docs and never from the implementation");
    }
    return { ok: true };
  }
  if (record.basis.kind === "unproven") {
    return refuse2(REFUSAL.bindUnproven, 'the basis is "unproven": blindness is DECLARED, never observed, and no shipped' + " composition writes the read-observation log that could establish it, so a PASS cannot be justified." + " Record a FAIL, or re-verify from a fresh agent");
  }
  if (record.sources.length === 0) {
    return refuse2(REFUSAL.noDocSources, "a PASS must cite at least one document it worked from (sources[] is empty); the verifier's basis is the frozen contract and the docs");
  }
  if (record.gateEvidence.length === 0) {
    return refuse2(REFUSAL.noGateEvidence, 'a PASS must carry at least one piece of gate evidence (run it with mpd_verify_evidence {kind:"gate"}); gateEvidence[] is empty');
  }
  const forged = record.gateEvidence.find((evidence) => {
    const id = String(evidence.evidenceId ?? "");
    if (id === "")
      return record.basis.kind !== "pre-plugin";
    return !context.producedEvidenceIds.includes(id);
  });
  if (forged !== undefined) {
    return refuse2(REFUSAL.forgedEvidence, "gateEvidence cites " + JSON.stringify(String(forged.evidenceId ?? "(no evidenceId)")) + ", which mpd_verify_evidence did not produce for loop " + JSON.stringify(record.loopId) + " — evidence cannot be asserted, only run" + (forged.evidenceId === undefined ? " (an id-less entry is admissible only on a pre-plugin basis)" : ""));
  }
  return { ok: true };
}
function buildRecord(input, identity) {
  return {
    version: 1,
    recordId: identity.recordId,
    loopId: input.loopId,
    taskId: input.taskId ?? null,
    workspace: input.workspace,
    writerId: input.writerId,
    verifierId: input.verifierId,
    basis: input.basis,
    sources: input.sources,
    gateEvidence: input.gateEvidence,
    verdict: input.verdict,
    findings: input.findings,
    unlockedReads: input.unlockedReads,
    createdAt: identity.createdAt
  };
}

// packages/mpd-verify-plugin/src/tools.ts
import { isAbsolute as isAbsolute6, join as join5, resolve as resolve5 } from "node:path";
var DEFAULT_LOOP_TTL_MS = 24 * 60 * 60 * 1000;
var DEFAULT_GATE_TIMEOUT_MS = 15 * 60 * 1000;
var BOOT_MARKER_FILE = "boot.json";
function where(deps, exec) {
  return { workspace: deps.dsh.workspaceRoot(exec), sessionId: sessionKeyOf(exec?.agent) };
}
function readBootMarker(workspace) {
  const marker = readJson(join5(verifyRoot(workspace), BOOT_MARKER_FILE));
  return typeof marker?.installedAt === "string" && marker.installedAt !== "" ? marker.installedAt : undefined;
}
function writeBootMarker(workspace, installedAt) {
  ensureDir(verifyRoot(workspace));
  return writeJsonAtomic(join5(verifyRoot(workspace), BOOT_MARKER_FILE), { version: 1, installedAt });
}
function sourceDoc(workspace, path) {
  return hashDoc(workspace, isAbsolute6(path) ? path : join5(workspace, path));
}
function registerVerifyTools(dsh, deps) {
  const definitions = [
    openTool(deps),
    escapeTool(deps),
    seatTool(deps),
    evidenceTool(deps),
    recordTool(deps)
  ];
  return dsh.registerTools(definitions);
}
function openTool(deps) {
  return {
    name: "mpd_verify_open",
    description: 'Open a delegation+verification LOOP. `writer:"self"` lets THIS agent write code inside `scope` — it is the counted, visible path and REQUIRES `self_write_reason` plus a `verifier` that is a different agent. `writer:"delegate"` records a loop whose writer is a member: `writer_id` names its AGENT IDENTITY (the member\'s session id) and `writer_reason` records the human name (`member: <name>`), so the record\'s same-agent refusal compares real identities instead of a placeholder; both are refused with `writer:"self"`. `contract` is the document THIS wave\'s verifier is handed (a workspace-relative path, e.g. `.mpd/plans/<wave>.md`); with none the loop falls back to the declared `' + DEFAULT_CONTRACT_PATH + "`. The loop also FREEZES the workspace's `mpd-gates.json` (absent counts as frozen too), so a later edit cannot change what this loop's gate evidence certifies. A loop authorises nothing after `expiresAt`.",
    parameters: {
      type: "object",
      properties: {
        verifier: { type: "string", description: 'The agent that will verify (a member name or session id). Required for writer:"self", and must not be the caller.' },
        self_write_reason: { type: "string", description: 'writer:"self" only: why this agent writes its own code. Required, echoed in the report.' },
        writer: { type: "string", enum: ["self", "delegate"], description: "Who writes. Defaults to `self`." },
        writer_id: { type: "string", description: 'writer:"delegate" only: the loop\'s WRITER identity — the member\'s session id (an agent key, not a display name), trimmed to 1..200 characters. Absent records the `delegate:pending` placeholder. Refused with writer:"self".' },
        writer_reason: { type: "string", description: 'writer:"delegate" only: text stored on the loop\'s `writer.reason`, e.g. `member: <name>` when `writer_id` is a session id; trimmed to 1..200 characters. Refused with writer:"self".' },
        scope: { type: "array", items: { type: "string" }, description: "The paths this loop covers, relative to the workspace. EMPTY means the whole workspace." },
        contract: { type: "string", description: "Frozen document path relative to the caller's workspace. A native Cellwork captain can use its authorized canonical absolute contract. Omit for `" + DEFAULT_CONTRACT_PATH + "`." },
        task_id: { type: "string", description: "The board task this loop verifies, when it verifies one." },
        ttl_ms: { type: "number", description: "Loop lifetime in ms; defaults to 24h (verify.loopTtlMs)." }
      },
      required: [],
      additionalProperties: false
    },
    output: {
      render: (_args, value) => textBlock(value?.refused !== undefined ? "refused: " + value.refused : "loop " + value.loopId + " (" + value.writer?.kind + " writer, verifier " + value.verifier?.id + ", scope " + ((value.scope?.length ?? 0) === 0 ? "the whole workspace" : value.scope.join(", ")) + ") expires " + value.expiresAt)
    },
    execute: (args, exec) => {
      const { workspace, sessionId } = where(deps, exec);
      const writerKind = String(args?.writer ?? "self") === "delegate" ? "delegate" : "self";
      const reason = String(args?.self_write_reason ?? "");
      const verifier = String(args?.verifier ?? "");
      const writerId = args?.writer_id === undefined ? undefined : String(args.writer_id).trim();
      const writerReason = args?.writer_reason === undefined ? undefined : String(args.writer_reason).trim();
      if (writerId !== undefined && (writerId === "" || writerId.length > 200)) {
        return { refused: "`writer_id` must be a non-empty identity of at most 200 characters after trimming — it is the AGENT KEY (the member's session id) a record's same-agent refusal compares" };
      }
      if (writerReason !== undefined && (writerReason === "" || writerReason.length > 200)) {
        return { refused: "`writer_reason` must be non-empty text of at most 200 characters after trimming — it is the human label stored beside `writer_id`, e.g. `member: <name>`" };
      }
      if (writerKind === "self" && (writerId !== undefined || writerReason !== undefined)) {
        return { refused: '`writer_id` and `writer_reason` are refused with writer:"self" because both describe a DELEGATED loop — this loop\'s writer is the calling session (' + sessionId + '), so omit both or open the loop with writer:"delegate"' };
      }
      if (writerKind === "self" && reason.trim() === "") {
        return { refused: 'a writer:"self" loop requires `self_write_reason` — the captain writing its own code is the COUNTED path, and an uncounted one is indistinguishable from the defect this law removes. Pass a reason, or delegate the write (writer:"delegate") and let a member do it.' };
      }
      if (writerKind === "self" && verifier.trim() === "") {
        return { refused: 'a writer:"self" loop requires `verifier` — an agent that is NOT the caller. The law is that code written by A is verified by a DIFFERENT agent B; a self-writer loop with no verifier would authorise writes nobody checks.' };
      }
      const ttlMs = resolvePositiveInt(args?.ttl_ms, resolvePositiveInt(deps.configValue("verify.loopTtlMs"), DEFAULT_LOOP_TTL_MS));
      const contract = normalizeContractPath(args?.contract);
      const cellworkContract = contract !== undefined && isAbsolute6(contract) ? authorizedCellworkContract(deps.projectIdentity?.(), { workspace, sessionId }, contract) : undefined;
      if (contract !== undefined && isAbsolute6(contract) && cellworkContract === undefined)
        return { refused: "absolute contract is outside the calling captain's active Cellwork scope" };
      if (cellworkContract !== undefined && (writerKind !== "delegate" || writerId === undefined || typeof args?.task_id !== "string" || args.task_id === ""))
        return { refused: "a Cellwork producer loop needs its actual delegated writer and board task" };
      const previous = cellworkContract === undefined ? undefined : readLoops(workspace).find((loop2) => loop2.cellworkContract?.path === cellworkContract.path && loop2.cellworkContract.projectId === cellworkContract.projectId && loop2.taskId === args?.task_id && loop2.sessionId === sessionId && loop2.status === "armed");
      if (previous !== undefined) {
        if (previous.writer.id !== writerId || verifier !== "" && previous.verifier.id !== verifier)
          return { refused: "the original Cellwork verification loop belongs to a different writer or verifier" };
        const refusal = previous.cellworkContract?.sha256 === undefined ? undefined : checkCellworkContract(previous);
        if (refusal !== undefined)
          return { refused: refusal.detail };
        return openReply(previous);
      }
      const now = new Date;
      const loopId = mintId("loop");
      const loop = {
        version: 1,
        loopId,
        taskId: args?.task_id === undefined ? null : String(args.task_id),
        ...contract === undefined ? {} : { contract },
        ...cellworkContract === undefined ? {} : { cellworkContract },
        gateFile: projectGateIdentity(workspace),
        workspace,
        sessionId,
        writer: {
          kind: writerKind,
          id: writerKind === "self" ? sessionId : writerId ?? "delegate:pending",
          reason: writerKind === "self" ? reason : writerReason
        },
        verifier: { id: verifier === "" ? "unbound" : verifier },
        scope: Array.isArray(args?.scope) ? args.scope.map(String) : [],
        status: "armed",
        openedVia: "tool",
        createdAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + ttlMs).toISOString()
      };
      if (!writeLoop(workspace, loop))
        return { refused: "the loop could not be written to " + join5(loopsDir(workspace), loopId + ".json") };
      deps.log("opened loop " + loopId + " writer=" + loop.writer.kind + " verifier=" + loop.verifier.id + " contract=" + loopContractPath(loop));
      return openReply(loop);
    }
  };
}
function openReply(loop) {
  const writer = { kind: loop.writer.kind, id: loop.writer.id, ...loop.writer.reason === undefined ? {} : { reason: loop.writer.reason } };
  return { loopId: loop.loopId, writer, verifier: loop.verifier, scope: loop.scope, contract: loopContractPath(loop), gateFile: loop.gateFile ?? null, status: loop.status, expiresAt: loop.expiresAt, ...loop.cellworkContract?.sha256 === undefined ? {} : { contractSha256: loop.cellworkContract.sha256 } };
}
function escapeTool(deps) {
  return {
    name: "mpd_verify_escape",
    description: "Take the COUNTED escape: log one row and allow ONE write on a code path for this agent. Use it when delegating and looping are genuinely impossible — every use is a JSONL row, a boot-log line and a number you will be asked about.",
    parameters: {
      type: "object",
      properties: {
        reason: { type: "string", description: "Why the write could not be delegated or looped. Required: an unexplained escape is indistinguishable from a bug." },
        path: { type: "string", description: "The code path you need to write, when you already know it." }
      },
      required: ["reason"],
      additionalProperties: false
    },
    output: {
      render: (_args, value) => textBlock(value?.refused !== undefined ? "refused: " + value.refused : "escape " + value.count + " logged (" + value.uses + " write(s) allowed) — " + value.reason)
    },
    execute: (args, exec) => {
      const { workspace, sessionId } = where(deps, exec);
      const reason = String(args?.reason ?? "");
      if (reason.trim() === "") {
        return { refused: "`reason` is required: an escape that does not say why is a silent bypass. State what made delegating and looping impossible." };
      }
      const row2 = appendEscape(workspace, sessionId, reason, args?.path === undefined ? undefined : String(args.path));
      if (row2 === undefined)
        return { refused: "the escape could not be logged (the workspace's .mpd/verify/escape.jsonl is not writable), so no allowance was granted — an escape that is not recorded is not the counted path." };
      const uses = resolvePositiveInt(deps.configValue("verify.escapeUses"), 1);
      deps.runtime.grantEscape(sessionId, uses);
      deps.log("escape " + row2.count + " reason=" + JSON.stringify(reason) + (row2.path === undefined ? "" : " path=" + row2.path));
      return { count: row2.count, at: row2.at, reason, uses, sessionId, ...row2.path === undefined ? {} : { path: row2.path } };
    }
  };
}
function seatTool(deps) {
  return {
    name: "mpd_verify_seat",
    description: "Bind THIS session as a loop's VERIFIER seat. Idempotent and authoritative. The envelope is a CONTRACT, not a fence: nothing in the shipped tree refuses a seat's shell call, source read or board mutation, and no installed hook observes read order or blindness, so an unproven basis is UNVERIFIED. A recorded FAIL is what unlocks diagnosis reading.",
    parameters: {
      type: "object",
      properties: {
        loop_id: { type: "string", description: "The loop to verify." },
        role: { type: "string", enum: ["verifier"], description: "Only `verifier` exists; the parameter is a guard against typos." }
      },
      required: ["loop_id"],
      additionalProperties: false
    },
    output: {
      render: (_args, value) => textBlock(value?.refused !== undefined ? "refused: " + value.refused : "seat bound: " + value.verifierId + " verifies loop " + value.loopId + " (" + value.docs.length + " frozen doc(s))" + (value.contractSha256 === undefined ? "" : `
FROZEN CONTRACT: ` + value.docs[0] + `
SHA-256: ` + value.contractSha256))
    },
    execute: (args, exec) => {
      const { workspace, sessionId } = where(deps, exec);
      const loop = readLoops(workspace).find((candidate) => candidate.loopId === String(args?.loop_id ?? ""));
      if (loop === undefined)
        return { refused: "no loop " + JSON.stringify(String(args?.loop_id ?? "")) + " in this workspace — open it with mpd_verify_open first" };
      if (String(loop.writer?.id ?? "") === sessionId) {
        return { refused: "this session (" + sessionId + ") is loop " + loop.loopId + "'s WRITER — a writer cannot verify its own work. Ask a different agent to take the seat." };
      }
      const contractFailure = checkCellworkContract(loop);
      if (contractFailure !== undefined)
        return { refused: `${contractFailure.reason}: ${contractFailure.detail}` };
      if (loop.cellworkContract !== undefined && loop.verifier.id !== "unbound" && loop.verifier.id !== sessionId)
        return { refused: "this Cellwork loop belongs to a different original verifier" };
      const seats = readSeats(workspace);
      const contract = loopContractPath(loop);
      const docPaths = [...new Set([contract])];
      const seat = { loopId: loop.loopId, verifierId: sessionId, unlocked: seats.seats?.[sessionId]?.unlocked === true, docPaths, ...loop.cellworkContract === undefined ? {} : { canonicalCellworkDoc: contract } };
      seats.version = 1;
      seats.seats = { ...seats.seats ?? {}, [sessionId]: seat };
      if (!writeSeats(workspace, seats))
        return { refused: "the seat could not be written to " + seatsPath(workspace) };
      if (String(loop.verifier?.id ?? "unbound") === "unbound") {
        writeLoop(workspace, { ...loop, verifier: { id: sessionId, boundAt: new Date().toISOString() } });
      }
      deps.log("seat bound loop=" + loop.loopId + " verifier=" + sessionId);
      const membership = deps.dsh.teamMembership(exec?.agent);
      return { loopId: loop.loopId, verifierId: sessionId, role: "verifier", blind: !seat.unlocked, docs: docPaths, verifiedWriter: String(loop.writer?.id ?? ""), ...loop.cellworkContract?.sha256 === undefined ? {} : { contractSha256: loop.cellworkContract.sha256 }, ...membership === undefined ? {} : { teamName: membership.name } };
    }
  };
}
function evidenceTool(deps) {
  return {
    name: "mpd_verify_evidence",
    description: 'Produce black-box evidence. `kind:"gate"` runs ONE id from the EFFECTIVE gate table — the workspace\'s `mpd-gates.json` entries first, then the frozen ids (`gates`, `tests`, `typecheck`, `docs`, `manifest`, `comments`, `rows`, `vendor`, `dist`, `pack`) — and writes its log, whose one-line header names the label, the program AND the argv that really ran; a `kind:"gate"` run bound to a loop is REFUSED when `mpd-gates.json` no longer matches the file that loop froze at open, and also when the loop carries NO freeze at all (open a new loop to certify gates), while `gateFreeze` on the result and the evidence row declares which guarantee the run carries. `kind:"probe"` returns what exists, its size, its sha256 and its mtime for each path — never content. No free-form command is accepted: `argv` comes from the project file or the frozen table, and is spawned with `shell:false`.',
    parameters: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["gate", "probe"], description: "What to produce." },
        gate: { type: "string", description: 'kind:"gate": the table id, exactly as listed.' },
        paths: { type: "array", items: { type: "string" }, description: 'kind:"probe": up to 64 paths inside the workspace.' },
        loop_id: { type: "string", description: "The loop this evidence belongs to. Defaults to the seat's loop." }
      },
      required: ["kind"],
      additionalProperties: false
    },
    output: {
      presentationMeta: VERIFY_EVIDENCE_CARD,
      render: (_args, value) => textBlock(value?.refused !== undefined ? "refused: " + value.refused : value?.probe !== undefined ? value.probe.length + " artifact(s) probed" : "gate " + value.gate + " exit " + value.exit + " -> " + value.logPath)
    },
    execute: (args, exec) => {
      const { workspace, sessionId } = where(deps, exec);
      if (String(args?.kind ?? "") === "gate" && resolveEvidenceBy(deps.configValue("verify.evidenceBy")) === "verifier" && isMpdCaptainSession(exec.agent)) {
        return { refused: `[mpd-verify] captain gate evidence: REFUSED — running a gate is verification, and verification is not the captain's job (verify.evidenceBy="verifier"). Delegate it: mpd_role_spawn {role:"Reviewer", task:"run mpd_verify_evidence {kind:\\"gate\\", gate:\\"<id>\\"} and report the outcome"}, or bind a verifier seat with mpd_verify_seat. kind:"probe" stays open to you (content-free: size/sha256/mtime), and verify.evidenceBy:"any" in mpd.jsonc is the configuration opt-out.` };
      }
      const seat = readSeats(workspace).seats?.[sessionId];
      const loopId = seat?.loopId ?? (args?.loop_id === undefined ? null : String(args.loop_id));
      const evidenceId = mintId("ev");
      if (String(args?.kind ?? "") === "gate") {
        const boundLoop = loopId === null ? undefined : readLoops(workspace).find((candidate) => candidate.loopId === loopId);
        const freezeRefusal = gateFreezeRefusal(workspace, loopId, boundLoop);
        if (freezeRefusal !== undefined)
          return { refused: freezeRefusal };
        const gateFreeze = boundLoop?.gateFile === undefined ? "unfrozen" : "frozen";
        const resolved = resolveGate(workspace, String(args?.gate ?? ""));
        if (!resolved.ok)
          return { refused: resolved.refused };
        const spec = resolved.spec;
        const timeoutMs = resolvePositiveInt(deps.configValue("verify.gateTimeoutMs"), DEFAULT_GATE_TIMEOUT_MS);
        const result = runGate(workspace, spec, timeoutMs);
        const wrote2 = writeEvidence(workspace, {
          version: 1,
          evidenceId,
          loopId,
          kind: "gate",
          cmd: spec.cmd,
          exit: result.exit,
          gateFreeze,
          at: new Date().toISOString(),
          logPath: ".mpd/verify/evidence/" + evidenceId + ".log",
          logSha256: result.outputSha256
        }, result.log);
        if (!wrote2)
          return { refused: "the gate ran (exit " + result.exit + ") but its evidence could not be written under " + evidenceDir(workspace) + " — evidence that is not on disk cannot be cited, so it is not reported as produced" };
        deps.log("gate " + spec.id + " exit=" + result.exit + " freeze=" + gateFreeze + " evidence=" + evidenceId);
        return { evidenceId, gate: spec.id, cmd: spec.cmd, exit: result.exit, logPath: ".mpd/verify/evidence/" + evidenceId + ".log", logSha256: result.outputSha256, tail: result.tail, gateFreeze };
      }
      const paths = Array.isArray(args?.paths) ? args.paths.map(String) : [];
      if (paths.length === 0)
        return { refused: 'kind:"probe" needs `paths`: a probe reports on the paths it is given, and a bare probe would be a directory walk.' };
      const readings = probeArtifacts(workspace, paths);
      const probe = readings.map((reading) => ({ path: reading.path, bytes: reading.bytes, sha256: reading.sha256, mtime: reading.mtime }));
      const wrote = writeEvidence(workspace, { version: 1, evidenceId, loopId, kind: "probe", at: new Date().toISOString(), probe }, undefined);
      if (!wrote)
        return { refused: "the probe readings could not be written under " + evidenceDir(workspace) };
      deps.log("probe " + readings.length + " path(s) evidence=" + evidenceId);
      return { evidenceId, probe, readings };
    }
  };
}
function gateFreezeRefusal(workspace, loopId, loop) {
  if (loop === undefined)
    return;
  if (loop.gateFile === undefined) {
    return "gate-freeze: loop " + JSON.stringify(loop.loopId) + " carries NO frozen " + PROJECT_GATE_FILE + " (it was opened before the freeze existed), so a gate run under it cannot name the gates it certified — open a NEW loop and run the gate under that one, so its evidence carries the frozen file";
  }
  const current = projectGateIdentity(workspace);
  if (current.state === loop.gateFile.state && current.sha256 === loop.gateFile.sha256)
    return;
  const frozen = loop.gateFile.state === "absent" ? "absent" : "sha256 " + loop.gateFile.sha256;
  const now = current.state === "absent" ? "absent" : "sha256 " + current.sha256;
  return "gate-freeze: " + PROJECT_GATE_FILE + " changed after loop " + JSON.stringify(String(loopId)) + " was opened (frozen " + frozen + ", now " + now + "), so a gate run for that loop would certify a command the loop never froze — restore the file, or open a new loop over the gates you mean to prove";
}
function recordTool(deps) {
  return {
    name: "mpd_verify_record",
    description: "Record a VERDICT through the validator. A PASS needs the docs it cites (`sources`), at least one gate (`evidence_ids`) and a basis that is not `unproven` — blindness is DECLARED, never observed, so an unproven basis is UNVERIFIED; a FAIL needs findings, each with the `doc_source` that proves it, and it opens a repair task and unlocks diagnosis reading. Refusals name the rule: same-agent, no-doc-sources, no-gate-evidence, forged-evidence, bind-unproven, fail-without-findings, finding-without-basis, blind-spent, unknown-loop, pre-plugin-*.",
    parameters: {
      type: "object",
      properties: {
        loop_id: { type: "string", description: "The loop verified. A `pre-plugin` record uses `waveloop-<lane-slug>` instead." },
        verdict: { type: "string", enum: ["PASS", "FAIL"], description: "The verdict. Record it BEFORE reading any implementation." },
        writer: { type: "string", description: "The agent that wrote the code. Defaults to the loop's writer." },
        sources: { type: "array", items: { type: "string" }, description: "The documents the verdict rests on (paths). A PASS with none is refused." },
        evidence_ids: { type: "array", items: { type: "string" }, description: "The `mpd_verify_evidence` gate ids this verdict rests on." },
        findings: { type: "array", items: { type: "object" }, description: "FAIL only: {id, severity, symptom, expected, doc_source}." },
        probe_paths: { type: "array", items: { type: "string" }, description: "Paths to probe (content-free) as the record's basis." },
        notes: { type: "array", items: { type: "string" }, description: "Optional free-form notes, e.g. a declared bound." },
        basis_kind: { type: "string", enum: ["blind", "unproven", "pre-plugin"], description: "Override the derived basis. `pre-plugin` is for records authored before the law was installed." },
        task_id: { type: "string", description: "The board task this verification answers." }
      },
      required: ["loop_id", "verdict"],
      additionalProperties: false
    },
    output: {
      presentationMeta: VERIFY_RECORD_CARD,
      render: (_args, value) => textBlock(value?.refused !== undefined ? "refused [" + value.refused.reason + "]: " + value.refused.detail : "record " + value.recordId + " " + value.verdict + (value.repair === undefined ? "" : " -> repair " + value.repair.repairId))
    },
    execute: (args, exec) => {
      const { workspace, sessionId } = where(deps, exec);
      const verdict = String(args?.verdict ?? "") === "FAIL" ? "FAIL" : String(args?.verdict ?? "") === "PASS" ? "PASS" : undefined;
      if (verdict === undefined)
        return { refused: { reason: "bad-verdict", detail: '`verdict` must be "PASS" or "FAIL".' } };
      const loopId = String(args?.loop_id ?? "");
      const loop = readLoops(workspace).find((candidate) => candidate.loopId === loopId);
      const explicitBasis = typeof args?.basis_kind === "string" ? String(args.basis_kind) : "";
      const basisKind = explicitBasis === "pre-plugin" ? "pre-plugin" : explicitBasis === "unproven" ? "unproven" : explicitBasis === "blind" ? "blind" : deps.runtime.observedCodeRead(sessionId) ? "unproven" : "blind";
      const contractPath = loopContractPath(loop);
      const contractSha = loop?.cellworkContract?.sha256 ?? sha256File(resolve5(workspace, contractPath));
      if (loop?.cellworkContract !== undefined) {
        const refusal = checkCellworkContract(loop);
        if (refusal !== undefined)
          return { refused: refusal };
        if (loop.verifier.id !== sessionId || readSeats(workspace).seats?.[sessionId]?.loopId !== loopId)
          return { refused: { reason: "bind-unproven", detail: "bind this original Cellwork verifier to the sealed loop before recording a verdict" } };
        if (args?.writer !== undefined && String(args.writer) !== loop.writer.id)
          return { refused: { reason: "writer-mismatch", detail: "the sealed Cellwork loop already records its original writer" } };
      }
      const sources = (Array.isArray(args?.sources) ? args.sources.map(String) : []).map((path) => sourceDoc(workspace, path)).filter((doc) => doc !== undefined);
      const produced = readEvidence(workspace).filter((row2) => row2.kind === "gate" && row2.loopId === loopId);
      const cited = Array.isArray(args?.evidence_ids) ? args.evidence_ids.map(String) : [];
      const gateEvidence = cited.map((id) => {
        const row2 = produced.find((candidate) => candidate.evidenceId === id);
        return row2 === undefined ? { evidenceId: id, cmd: "(asserted)", exit: -1, logPath: "", logSha256: "" } : { evidenceId: id, cmd: String(row2.cmd ?? ""), exit: Number(row2.exit ?? -1), logPath: String(row2.logPath ?? ""), logSha256: String(row2.logSha256 ?? "") };
      });
      const findings = (Array.isArray(args?.findings) ? args.findings : []).map((raw, index) => ({
        id: String(raw?.id ?? "F" + (index + 1)),
        severity: raw?.severity === "blocker" || raw?.severity === "major" ? raw.severity : "minor",
        symptom: String(raw?.symptom ?? ""),
        expected: String(raw?.expected ?? ""),
        docSource: String(raw?.doc_source ?? raw?.docSource ?? "")
      }));
      const probe = (Array.isArray(args?.probe_paths) ? args.probe_paths.map(String) : []).flatMap((path) => probeArtifacts(workspace, [path])).map((reading) => ({
        path: reading.path,
        bytes: reading.bytes,
        sha256: reading.sha256,
        mtime: reading.mtime
      }));
      const seats = readSeats(workspace);
      const seat = seats.seats?.[sessionId];
      const drained = deps.runtime.drainReads(sessionId);
      const openedBy = readRecords(workspace).filter((row2) => row2.verifierId === sessionId && row2.verdict === "FAIL").at(-1)?.recordId ?? "";
      const record = buildRecord({
        loopId,
        taskId: args?.task_id === undefined ? loop?.taskId ?? null : String(args.task_id),
        workspace,
        writerId: args?.writer === undefined ? String(loop?.writer?.id ?? "") : String(args.writer),
        verifierId: sessionId,
        basis: {
          kind: basisKind,
          ...basisKind === "pre-plugin" ? { attestation: "no-guard-in-process" } : {},
          frozenContract: { path: contractPath, sha256: contractSha },
          docs: [...new Set([contractPath, ...seat?.docPaths ?? []])].map((path) => sourceDoc(workspace, path)).filter((doc) => doc !== undefined),
          probe
        },
        sources,
        gateEvidence,
        verdict,
        findings,
        unlockedReads: basisKind === "pre-plugin" ? [] : drained.map((read) => ({ path: read.path, count: read.count, afterRecordId: openedBy }))
      }, { recordId: mintId("rec"), createdAt: new Date().toISOString() });
      if (Array.isArray(args?.notes))
        record.notes = args.notes.map(String);
      const outcome = validateVerificationRecord(record, {
        producedEvidenceIds: produced.map((row2) => String(row2.evidenceId)),
        seatUnlocked: seat?.unlocked === true,
        loggedImplementationReads: deps.runtime.observedImplementationReads(sessionId),
        loopKnown: loop !== undefined,
        ...readBootMarker(workspace) === undefined ? {} : { bootInstalledAt: readBootMarker(workspace) },
        ...contractSha === "" ? {} : { frozenContractSha: contractSha }
      });
      if (!outcome.ok) {
        deps.log("record refused reason=" + outcome.reason);
        return { refused: { reason: outcome.reason, detail: outcome.detail } };
      }
      if (loop?.cellworkContract !== undefined) {
        const refusal = checkCellworkContract(loop);
        if (refusal !== undefined)
          return { refused: refusal };
        if ([...sources, ...record.basis.docs].some((doc) => resolve5(workspace, doc.path) === contractPath && doc.sha256 !== contractSha))
          return { refused: { reason: "frozen-contract-drift", detail: "a producer contract citation changed during verification record assembly" } };
      }
      if (!writeRecord(workspace, record))
        return { refused: { reason: "write-failed", detail: "the record could not be written under " + recordsDir(workspace) } };
      let repair;
      if (verdict === "FAIL") {
        const repairId = mintId("rep");
        const summary = "repair " + loopId + " after " + record.recordId + ": " + (findings[0]?.symptom ?? "a FAIL was recorded");
        repair = { repairId, sourceTaskId: record.taskId, sourceFindingIds: findings.map((finding) => finding.id), summary };
        writeRepair(workspace, {
          version: 1,
          repairId,
          sourceRecordId: record.recordId,
          sourceTaskId: record.taskId,
          sourceFindingIds: findings.map((finding) => finding.id),
          summary,
          writerId: record.writerId,
          status: "open",
          createdAt: new Date().toISOString()
        });
        if (seat !== undefined) {
          seats.seats = { ...seats.seats ?? {}, [sessionId]: { ...seat, unlocked: true, unlockedAt: new Date().toISOString(), unlockedBy: record.recordId } };
          writeSeats(workspace, seats);
        }
        deps.log("record " + record.recordId + " FAIL -> repair " + repairId);
      } else {
        deps.log("record " + record.recordId + " PASS");
      }
      return {
        recordId: record.recordId,
        verdict,
        basis: basisKind,
        writerId: record.writerId,
        verifierId: record.verifierId,
        sources: record.sources.length,
        gateEvidence: record.gateEvidence.length,
        unlockedReads: record.unlockedReads,
        ...repair === undefined ? {} : { repair },
        recordPath: ".mpd/verify/records/" + record.recordId + ".json",
        bound: "gate output (tail) may print source frames; nothing observes a seat's read order (`verifyGate` is absent), so this bounds what the gate proved, not what the verifier read"
      };
    }
  };
}

// packages/mpd-verify-plugin/src/index.ts
var name = "mpd-verify";
var inject = dshSeamInject(DSH_SEAM_TOOLS);
function apply(ctx, config = {}) {
  const log = (line) => {
    try {
      rowLogLine("mpd-verify", "[mpd-verify] " + line);
    } catch {}
  };
  const dsh = createLazyDshAdapter(ctx, { label: "mpd-verify" });
  const configValue = (key) => {
    const live = (() => {
      try {
        return ctx.get?.("mpdConfig", false);
      } catch {
        return;
      }
    })();
    const fromLayer = (() => {
      try {
        return live?.get?.(key);
      } catch {
        return;
      }
    })();
    if (fromLayer !== undefined)
      return fromLayer;
    return config[key.slice("verify.".length)];
  };
  const runtime = createVerifyRuntime({
    dsh,
    warn: (line) => log("warning: " + line),
    configValue,
    defaultEscapeUses: 1,
    loopTtlMs: resolvePositiveInt(configValue("verify.loopTtlMs"), DEFAULT_LOOP_TTL_MS)
  });
  const seal = (exec, loopId) => sealCellworkContract({ workspace: dsh.workspaceRoot(exec), sessionId: sessionKeyOf(exec.agent) }, loopId);
  const pending = (exec, path) => cellworkContractPending({ workspace: dsh.workspaceRoot(exec), sessionId: sessionKeyOf(exec.agent) }, path);
  try {
    ctx.provide(VERIFY_SERVICE, { ...runtime, sealCellworkContract: seal, cellworkContractPending: pending });
  } catch (error) {
    log("could not publish the " + VERIFY_SERVICE + " service (" + (error instanceof Error ? error.message : String(error)) + ") — the guard will read an empty law");
  }
  const outcome = [];
  try {
    installDelegationObserver(dsh, {
      runtime,
      loopTtlMs: resolvePositiveInt(configValue("verify.loopTtlMs"), DEFAULT_LOOP_TTL_MS),
      warn: (line) => log("warning: " + line)
    });
    outcome.push("delegationObserver=installed");
  } catch {
    outcome.push("delegationObserver=absent");
  }
  try {
    registerVerifyTools(dsh, {
      runtime,
      configValue,
      dsh,
      projectIdentity: () => ctx.get?.("mpdProjectIdentity", false),
      log: (line) => log(line)
    });
    outcome.push("tools=5");
  } catch (error) {
    outcome.push("tools=absent");
    log("the verification tools could not be registered (" + (error instanceof Error ? error.message : String(error)) + ")");
  }
  const mode = resolveVerifyMode(configValue("verify.mode"));
  outcome.push("mode=" + mode);
  outcome.push("evidenceBy=" + resolveEvidenceBy(configValue("verify.evidenceBy")));
  const guardSeam = dsh.capabilities().toolsGuard === true;
  outcome.push("guard=" + (guardSeam ? "seam-present" : "no-guard-seam"));
  const installedAt = new Date().toISOString();
  if (guardSeam) {
    try {
      const root = dsh.workspaceRoot();
      if (root !== "" && writeBootMarker(root, installedAt))
        outcome.push("bootMarker=written");
      else
        outcome.push("bootMarker=unwritten");
    } catch {
      outcome.push("bootMarker=unwritten");
    }
  } else {
    outcome.push("bootMarker=skipped");
  }
  let loopCount = 0;
  try {
    loopCount = readLoops(dsh.workspaceRoot()).length;
  } catch {
    loopCount = 0;
  }
  log("verifySeam=" + (guardSeam ? "present" : "absent") + " (the harness tools.guard SEAM — NOT an installed gate: the write guard is WITHDRAWN; the mpd-roles" + " row reports its own state) loops=" + loopCount + " installedAt=" + installedAt + " " + outcome.join(" "));
}
function hasBootMarker(workspace) {
  return existsSync3(join6(verifyRoot(workspace), "boot.json"));
}
export {
  apply,
  hasBootMarker,
  inject,
  name
};
