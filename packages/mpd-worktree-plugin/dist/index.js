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

// packages/mpd-worktree-plugin/src/config.ts
var DEFAULT_PROTECTED_BRANCHES = ["master", "dev"];
var DEFAULT_BRANCH_PREFIX = "agent/";
var DEFAULT_MAX = 32;
function nonEmpty(value) {
  if (typeof value !== "string")
    return;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}
function resolveConfig(config = {}) {
  const floored = typeof config.max === "number" && Number.isFinite(config.max) && config.max > 0 ? Math.floor(config.max) : DEFAULT_MAX;
  const max = floored >= 1 ? floored : DEFAULT_MAX;
  const prefix = nonEmpty(config.branchPrefix) ?? DEFAULT_BRANCH_PREFIX;
  const protectedBranches = Array.isArray(config.protectedBranches) ? config.protectedBranches.filter((branch) => typeof branch === "string" && branch.trim() !== "") : [...DEFAULT_PROTECTED_BRANCHES];
  return {
    enabled: config.enabled !== false,
    dir: nonEmpty(config.dir),
    repo: nonEmpty(config.repo),
    base: nonEmpty(config.base),
    branchPrefix: prefix,
    protectedBranches,
    max
  };
}
function effectiveConfig(ctx, config) {
  let service;
  try {
    service = ctx?.get?.("mpdConfig");
  } catch {
    service = undefined;
  }
  if (service === undefined || typeof service.get !== "function")
    return resolveConfig(config);
  const leaf = (key) => {
    try {
      return service.get("worktree." + key);
    } catch {
      return;
    }
  };
  const merged = {
    ...config,
    enabled: typeof leaf("enabled") === "boolean" ? leaf("enabled") : config.enabled,
    dir: typeof leaf("dir") === "string" ? leaf("dir") : config.dir,
    repo: typeof leaf("repo") === "string" ? leaf("repo") : config.repo,
    base: typeof leaf("base") === "string" ? leaf("base") : config.base,
    branchPrefix: typeof leaf("branchPrefix") === "string" ? leaf("branchPrefix") : config.branchPrefix,
    protectedBranches: Array.isArray(leaf("protectedBranches")) ? leaf("protectedBranches") : config.protectedBranches,
    max: typeof leaf("max") === "number" ? leaf("max") : config.max
  };
  return resolveConfig(merged);
}

// packages/mpd-worktree-plugin/src/copy-git.ts
import { lstatSync as lstatSync7, readdirSync as readdirSync2, realpathSync as realpathSync4 } from "node:fs";
import { join as join8, matchesGlob } from "node:path";

// packages/mpd-worktree-plugin/src/git.ts
import { spawnSync } from "node:child_process";
var GIT_TIMEOUT_MS = 30000;
var GIT_TIMEOUT_CODE = -2;
function runGit(cwd, args, timeoutMs = GIT_TIMEOUT_MS, env, maxBuffer, input) {
  const result = spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8", timeout: timeoutMs, killSignal: "SIGKILL", env, ...maxBuffer === undefined ? {} : { maxBuffer }, ...input === undefined ? {} : { input } });
  const timedOut = result.error?.code === "ETIMEDOUT";
  return {
    code: timedOut ? GIT_TIMEOUT_CODE : result.status ?? -1,
    ...result.pid > 0 && result.signal != null ? { reapedSignal: result.signal } : {},
    stdout: result.stdout ?? "",
    stderr: timedOut ? `git timed out after ${timeoutMs}ms` : result.stderr ?? ""
  };
}
function firstLine(text) {
  for (const line of text.split(`
`)) {
    const trimmed = line.trim();
    if (trimmed !== "")
      return trimmed;
  }
  return "";
}
function repoTopLevel(dir) {
  const result = runGit(dir, ["rev-parse", "--show-toplevel"]);
  if (result.code !== 0)
    return;
  const top = result.stdout.trim();
  return top === "" ? undefined : top;
}
function headOf(repo) {
  const branch = runGit(repo, ["rev-parse", "--abbrev-ref", "HEAD"]);
  if (branch.code !== 0)
    return;
  const symbolic = branch.stdout.trim();
  if (symbolic === "HEAD") {
    const sha = runGit(repo, ["rev-parse", "HEAD"]);
    if (sha.code !== 0)
      return;
    const detachedSha = sha.stdout.trim();
    return detachedSha === "" ? undefined : { ref: detachedSha, detached: true };
  }
  return symbolic === "" ? undefined : { ref: symbolic, detached: false };
}
function checkedOutBranch(dir) {
  const symbolic = runGit(dir, ["symbolic-ref", "--quiet", "HEAD"]);
  if (symbolic.code === 0) {
    const full = symbolic.stdout.trim();
    if (full === "")
      return;
    return full.startsWith("refs/heads/") ? full.slice("refs/heads/".length) : full;
  }
  const head = runGit(dir, ["rev-parse", "--verify", "--quiet", "HEAD"]);
  return head.code === 0 ? "HEAD" : undefined;
}
function headSha(repo) {
  const result = runGit(repo, ["rev-parse", "HEAD"]);
  const sha = result.stdout.trim();
  return result.code === 0 && sha !== "" ? sha : undefined;
}
function isValidBranch(repo, branch) {
  if (branch.trim() === "" || branch.startsWith("-"))
    return false;
  return runGit(repo, ["check-ref-format", "--branch", branch]).code === 0;
}
function branchRef(branch) {
  return "refs/heads/" + branch;
}
function branchExists(repo, branch) {
  return runGit(repo, ["rev-parse", "--verify", "--quiet", "refs/heads/" + branch]).code === 0;
}
function resolvesToCommit(repo, rev) {
  return runGit(repo, ["rev-parse", "--verify", "--quiet", rev + "^{commit}"]).code === 0;
}
function isAncestor(repo, branch, main) {
  return runGit(repo, ["merge-base", "--is-ancestor", branch, main]).code === 0;
}
function revCount(repo, branch, main) {
  const result = runGit(repo, ["rev-list", "--left-right", "--count", branch + "..." + main]);
  if (result.code !== 0)
    return;
  const parts = result.stdout.trim().split(/\s+/);
  if (parts.length < 2)
    return;
  return { ahead: Number(parts[0]) || 0, behind: Number(parts[1]) || 0 };
}
function isDirty(dir) {
  const result = runGit(dir, ["status", "--porcelain"]);
  return result.code === 0 && result.stdout.trim() !== "";
}
function trackedDirty(repo) {
  const result = runGit(repo, ["status", "--porcelain", "--untracked-files=no"]);
  return result.code === 0 && result.stdout.trim() !== "";
}
function worktreePaths(repo) {
  const result = runGit(repo, ["worktree", "list", "--porcelain"]);
  if (result.code !== 0)
    return [];
  const paths = [];
  for (const line of result.stdout.split(`
`)) {
    if (line.startsWith("worktree "))
      paths.push(line.slice("worktree ".length).trim());
  }
  return paths;
}
function addWorktree(repo, path, branch, base) {
  const result = runGit(repo, ["worktree", "add", path, "-b", branch, base]);
  return result.code === 0 ? undefined : firstLine(result.stderr) || firstLine(result.stdout) || "git worktree add exited " + result.code;
}
function attachWorktree(repo, path, branch) {
  const result = runGit(repo, ["worktree", "add", path, branch]);
  return result.code === 0 ? undefined : firstLine(result.stderr) || firstLine(result.stdout) || "git worktree add exited " + result.code;
}
function removeWorktreePath(repo, path, force) {
  const result = runGit(repo, ["worktree", "remove", ...force ? ["--force"] : [], path]);
  return result.code === 0 ? undefined : firstLine(result.stderr) || firstLine(result.stdout) || "git worktree remove exited " + result.code;
}
function pruneWorktrees(repo) {
  runGit(repo, ["worktree", "prune"]);
}
function deleteBranch(repo, branch, force) {
  const result = runGit(repo, ["branch", force ? "-D" : "-d", branch]);
  return result.code === 0 ? undefined : firstLine(result.stderr) || firstLine(result.stdout) || "git branch delete exited " + result.code;
}
function mergeBranch(repo, branch, message) {
  const result = runGit(repo, ["merge", "--no-ff", branch, "-m", message]);
  if (result.code === 0)
    return { ok: true, conflicts: [] };
  const started = runGit(repo, ["rev-parse", "--verify", "--quiet", "MERGE_HEAD"]).code === 0;
  if (!started) {
    return { ok: false, conflicts: [], reason: firstLine(result.stderr) || firstLine(result.stdout) || "git merge exited " + result.code };
  }
  const conflicts = runGit(repo, ["diff", "--name-only", "--diff-filter=U"]).stdout.split(`
`).map((line) => line.trim()).filter((line) => line !== "");
  const abort = runGit(repo, ["merge", "--abort"]);
  return abort.code === 0 ? { ok: false, conflicts } : { ok: false, conflicts, reason: "git merge --abort failed: " + (firstLine(abort.stderr) || "exit " + abort.code) };
}

// packages/mpd-worktree-plugin/src/ops.ts
import { existsSync as existsSync3, lstatSync as lstatSync6 } from "node:fs";
import { dirname as dirname8, join as join7, resolve as resolve7 } from "node:path";

// packages/mpd-worktree-plugin/src/paths.ts
import { existsSync, realpathSync as realpathSync2 } from "node:fs";
import { basename, dirname as dirname2, isAbsolute as isAbsolute3, join as join2, relative as relative3, resolve as resolve4, sep as sep4 } from "node:path";
var NAME_PATTERN = /^[a-z0-9][a-z0-9._-]{0,79}$/;
function isValidName(name) {
  return NAME_PATTERN.test(name);
}
function canonicalPath(target) {
  let probe = resolve4(target);
  const tail = [];
  while (!existsSync(probe)) {
    const parent = dirname2(probe);
    if (parent === probe)
      return resolve4(target);
    tail.unshift(basename(probe));
    probe = parent;
  }
  const real = realpathSync2(probe);
  return tail.length === 0 ? real : join2(real, ...tail);
}
function isUnderRoot(root, target) {
  const base = canonicalPath(root);
  const path = canonicalPath(target);
  const rel = relative3(base, path);
  return rel === "" || rel !== ".." && !rel.startsWith(".." + sep4) && !isAbsolute3(rel);
}
function slugify(raw) {
  const slug = raw.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^[^a-z0-9]+/, "").replace(/-+$/, "").slice(0, 80);
  return slug === "" ? "member" : slug;
}

// packages/mpd-worktree-plugin/src/retirement.ts
import { lstatSync as lstatSync5, realpathSync as realpathSync3 } from "node:fs";
import { dirname as dirname7, join as join6, resolve as resolve6 } from "node:path";
import { setImmediate } from "node:timers/promises";

// packages/mpd-worktree-plugin/src/retirement-files.ts
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync, readlinkSync, rmdirSync, symlinkSync, unlinkSync } from "node:fs";
import { dirname as dirname3, join as join3 } from "node:path";
import { pathToFileURL } from "node:url";
var CACHE_FILES = new Set(["codegraph.db", "init.cooldown", ".gitignore"]);
function isCodeGraphDatabase(path) {
  const sqlite = process.getBuiltinModule?.("node:sqlite");
  if (sqlite === undefined)
    return false;
  const url = pathToFileURL(path);
  url.searchParams.set("immutable", "1");
  try {
    const db = new sqlite.DatabaseSync(url, { readOnly: true });
    try {
      const schema = db.prepare("SELECT count(*) AS count FROM sqlite_schema WHERE type = 'table' AND name IN ('schema_versions', 'project_metadata', 'files', 'nodes', 'edges', 'unresolved_refs')").get();
      const metadata = db.prepare("SELECT key, value FROM project_metadata WHERE key IN ('indexed_with_version', 'indexed_with_extraction_version', 'index_state')").all();
      return schema?.count === 6 && metadata.some(({ key, value }) => key === "index_state" && value === "complete") && metadata.some(({ key, value }) => key === "indexed_with_version" && typeof value === "string" && /^1\.[0-5]\.\d+$/.test(value)) && metadata.some(({ key, value }) => key === "indexed_with_extraction_version" && typeof value === "string" && /^\d+$/.test(value));
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
}
var CODEGRAPH_IGNORE = "47c0dacebca9f56c9020b68584470dfc51f07650a3719904e98f4b447a5dd003";
function knownCacheFile(path, name) {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.nlink !== 1)
    return false;
  if (name === ".gitignore") {
    return stat.size <= 1024 && createHash("sha256").update(readFileSync(path, "utf8").replaceAll(`\r
`, `
`)).digest("hex") === CODEGRAPH_IGNORE;
  }
  if (name === "init.cooldown")
    return stat.size <= 20 && /^\d{13}$/.test(readFileSync(path, "utf8"));
  return CACHE_FILES.has(name);
}
function retirementFiles(root, index) {
  const directories = new Set(["."]);
  const tracked = new Set;
  for (const record of index.split("\x00")) {
    if (record === "")
      continue;
    const match = /^H (100644|100755|120000) [0-9a-f]+ 0\t([^\0]+)$/.exec(record);
    if (match === null)
      return { reason: "Git index has unmerged, hidden or submodule entries" };
    const path = match[2];
    if (path === undefined || path.includes("�"))
      return { reason: "Git index contains an unreadable path" };
    tracked.add(path);
    for (let dir = dirname3(path);!directories.has(dir); dir = dirname3(dir))
      directories.add(dir);
  }
  const pending = ["."];
  let files = [];
  for (const dir of pending) {
    for (const entry of readdirSync(join3(root, dir), { withFileTypes: true })) {
      const path = join3(dir, entry.name);
      if (path === ".git" && entry.isFile())
        continue;
      if (tracked.has(path) && !entry.isDirectory())
        continue;
      if (entry.isDirectory() && directories.has(path) && (path !== ".codegraph" || tracked.has(join3(path, "codegraph.db")) || lstatSync(join3(root, path, "codegraph.db"), { throwIfNoEntry: false }) === undefined)) {
        pending.push(path);
        continue;
      }
      if (path !== ".codegraph" || !entry.isDirectory())
        return { reason: "untracked or ignored user data exists" };
      const cache = readdirSync(join3(root, path));
      if (!cache.includes("codegraph.db") || !cache.every((name) => knownCacheFile(join3(root, path, name), name)) || tracked.has(join3(path, "init.cooldown")) || !isCodeGraphDatabase(join3(root, path, "codegraph.db")))
        return { reason: "CodeGraph ownership is unknown or a producer lock is present" };
      files = cache.filter((name) => !tracked.has(join3(path, name)));
      files.sort((a, b) => Number(a === "codegraph.db") - Number(b === "codegraph.db"));
    }
  }
  return { files };
}
function releaseRetirementCache(cache, token) {
  const lock = join3(cache, "init.lock");
  if (lstatSync(lock, { throwIfNoEntry: false })?.isSymbolicLink() === true && readlinkSync(lock) === `mpd-retire-${token}`)
    unlinkSync(lock);
  if (readdirSync(cache).length === 0)
    rmdirSync(cache);
}
function clearRetirementCache(cache, files, token) {
  const lock = join3(cache, "init.lock");
  try {
    symlinkSync(`mpd-retire-${token}`, lock);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EEXIST")
      return false;
    throw error;
  }
  try {
    const found = readdirSync(cache).filter((name) => name !== "init.lock");
    if (!found.every((name) => (files.includes(name) || name === ".gitignore") && knownCacheFile(join3(cache, name), name)) || !files.every((name) => found.includes(name)) || !isCodeGraphDatabase(join3(cache, "codegraph.db")))
      return false;
    for (const name of files)
      unlinkSync(join3(cache, name));
    return true;
  } finally {
    releaseRetirementCache(cache, token);
  }
}

// packages/mpd-worktree-plugin/src/retirement-identity.ts
import { randomUUID as randomUUID2 } from "node:crypto";
import { lstatSync as lstatSync3, readFileSync as readFileSync3, writeFileSync as writeFileSync2 } from "node:fs";
import { dirname as dirname5, join as join4, relative as relative4, resolve as resolve5 } from "node:path";

// packages/mpd-worktree-plugin/src/store.ts
import { existsSync as existsSync2, lstatSync as lstatSync2, mkdirSync as mkdirSync2, readFileSync as readFileSync2, renameSync as renameSync2, writeFileSync } from "node:fs";
import { dirname as dirname4 } from "node:path";
function isToken(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
}
function isAllocation(value) {
  return value !== null && typeof value === "object" && "admin" in value && typeof value.admin === "string" && "token" in value && isToken(value.token);
}
function isStage(value) {
  return value !== null && typeof value === "object" && "token" in value && isToken(value.token) && "admin" in value && typeof value.admin === "string" && (!("checkout" in value) || typeof value.checkout === "string") && (!("recoveryCheckout" in value) || typeof value.recoveryCheckout === "string" && ("checkout" in value) && ("indexHash" in value)) && (!("cache" in value) || typeof value.cache === "string") && (!("indexHash" in value) || typeof value.indexHash === "string");
}
function emptyIndex() {
  return { version: 1, worktrees: [] };
}
function isEntry(value) {
  if (value === null || typeof value !== "object")
    return false;
  const record = value;
  const statuses = ["active", "merged", "removed"];
  return typeof record.key === "string" && typeof record.name === "string" && typeof record.repo === "string" && typeof record.path === "string" && typeof record.branch === "string" && typeof record.base === "string" && typeof record.createdAt === "string" && typeof record.status === "string" && statuses.includes(record.status) && (record.teamId === undefined || typeof record.teamId === "string") && (record.member === undefined || typeof record.member === "string") && (record.branchPending === undefined || typeof record.branchPending === "boolean") && (record.retired === undefined || record.retired === true) && (record.retirementReason === undefined || typeof record.retirementReason === "string") && (record.allocation === undefined || record.allocation === null || isAllocation(record.allocation)) && (record.retiringGitDir === undefined || typeof record.retiringGitDir === "string") && (record.retirementStage === undefined || typeof record.retiringGitDir === "string" && isStage(record.retirementStage));
}
function readIndex(file) {
  return loadIndex(file, false) ?? emptyIndex();
}
function readRetirementIndex(file) {
  return loadIndex(file, true);
}
function loadIndex(file, strict) {
  try {
    const text = readFileSync2(file, "utf8");
    const parsed = JSON.parse(text);
    if (parsed === null || typeof parsed !== "object")
      return;
    const { version, worktrees, retirementCursor } = parsed;
    if (!Array.isArray(worktrees))
      return;
    const entries = worktrees.filter(isEntry);
    if (strict && (version !== 1 || entries.length !== worktrees.length || retirementCursor !== undefined && typeof retirementCursor !== "string"))
      return;
    return { version: 1, worktrees: entries, ...typeof retirementCursor === "string" ? { retirementCursor } : {} };
  } catch {
    return;
  }
}
function writeIndex(file, index) {
  mkdirSync2(dirname4(file), { recursive: true });
  const temp = file + "." + process.pid + "." + Date.now() + ".tmp";
  writeFileSync(temp, JSON.stringify(index, null, 2) + `
`, "utf8");
  renameSync2(temp, file);
}
var heldLocks = new Set;
function withLock(file, body, requireProcessLock = false) {
  if (heldLocks.has(file))
    throw new Error("[mpd-worktree] internal: re-entrant worktree state mutation for " + file);
  heldLocks.add(file);
  try {
    const sqlite = process.getBuiltinModule?.("node:sqlite");
    if (sqlite === undefined) {
      if (requireProcessLock)
        throw new Error("index lock unavailable on this host");
      return body();
    }
    mkdirSync2(dirname4(file), { recursive: true });
    const lock = file + ".lock.sqlite";
    const stat = lstatSync2(lock, { throwIfNoEntry: false });
    if (stat !== undefined && (!stat.isFile() || stat.nlink !== 1))
      throw new Error("unsafe worktree index lock path");
    const db = new sqlite.DatabaseSync(lock);
    try {
      db.exec("PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE");
      return body();
    } finally {
      db.close();
    }
  } finally {
    heldLocks.delete(file);
  }
}

// packages/mpd-worktree-plugin/src/retirement-identity.ts
var ALLOCATION_MARKER = "mpd-allocation";
function isLinkedAdmin(common, admin) {
  return dirname5(admin) === join4(common, "worktrees") && canonicalPath(admin) === admin && lstatSync3(admin, { throwIfNoEntry: false })?.isDirectory() === true;
}
function pointerText(file) {
  const stat = lstatSync3(file, { throwIfNoEntry: false });
  if (stat?.isFile() !== true || stat.nlink !== 1 || stat.size > 65536)
    return;
  return readFileSync3(file, "utf8").replace(/\r?\n$/, "");
}
function pointerTarget(dir, raw) {
  if (!raw || raw.includes("\x00") || raw.includes("�"))
    return;
  const target = resolve5(dir, raw);
  const local = relative4(dir, target);
  return raw === target || raw === local || raw === `./${local}` ? target : undefined;
}
function backlink(admin) {
  return pointerTarget(admin, pointerText(join4(admin, "gitdir")));
}
function matchesMarker(path, admin) {
  const raw = pointerText(join4(path, ".git"));
  return raw?.startsWith("gitdir: ") === true && pointerTarget(path, raw.slice(8)) === admin;
}
function partialPointer(raw, dir, prefix, spellings) {
  if (raw === undefined)
    return false;
  const target = raw.startsWith(prefix) ? pointerTarget(dir, raw.slice(prefix.length)) : undefined;
  return (target === undefined || lstatSync3(target, { throwIfNoEntry: false }) === undefined) && spellings.some((value) => raw.length < value.length && value.startsWith(raw));
}
function tornBacklink(admin, publicMarker, stagedMarker) {
  const spellings = [publicMarker, stagedMarker, relative4(admin, publicMarker), relative4(admin, stagedMarker)];
  return partialPointer(pointerText(join4(admin, "gitdir")), admin, "", spellings);
}
function recoverableMarker(path, other, admin) {
  const raw = pointerText(join4(path, ".git"));
  const old = `gitdir: ${relative4(other, admin)}`;
  if (raw === old) {
    const target = pointerTarget(path, raw.slice(8));
    return target === undefined || lstatSync3(target, { throwIfNoEntry: false }) === undefined;
  }
  return partialPointer(raw, path, "gitdir: ", [admin, relative4(path, admin), relative4(other, admin)].map((value) => `gitdir: ${value}`));
}
function allocationToken(admin) {
  const file = join4(admin, ALLOCATION_MARKER);
  const stat = lstatSync3(file, { throwIfNoEntry: false });
  if (stat?.isFile() !== true || stat.nlink !== 1 || stat.size !== 36)
    return;
  const token = readFileSync3(file, "utf8");
  return isToken(token) ? token : undefined;
}
function createAllocation(common, admin, path, adopt = false) {
  if (!isLinkedAdmin(common, admin) || !matchesMarker(path, admin) || backlink(admin) !== join4(path, ".git"))
    return null;
  const existing = adopt ? allocationToken(admin) : undefined;
  if (existing !== undefined)
    return { admin, token: existing };
  const token = randomUUID2();
  writeFileSync2(join4(admin, ALLOCATION_MARKER), token, { flag: "wx", mode: 384 });
  return { admin, token };
}
function ownsAdmin(entry, common, admin) {
  return entry.allocation != null && admin === entry.allocation.admin && isLinkedAdmin(common, admin) && allocationToken(admin) === entry.allocation.token;
}
function directoryIdentity(path) {
  const stat = lstatSync3(path, { bigint: true, throwIfNoEntry: false });
  return stat?.isDirectory() === true ? `${stat.dev}:${stat.ino}:${stat.birthtimeNs}` : undefined;
}

// packages/mpd-worktree-plugin/src/retirement-stage.ts
import { createHash as createHash2, randomUUID as randomUUID3 } from "node:crypto";
import { constants, copyFileSync, lstatSync as lstatSync4, mkdirSync as mkdirSync3, opendirSync, readFileSync as readFileSync4, renameSync as renameSync3, rmdirSync as rmdirSync2, unlinkSync as unlinkSync2, writeFileSync as writeFileSync3 } from "node:fs";
import { basename as basename2, dirname as dirname6, join as join5 } from "node:path";
function stageDir(entry) {
  return join5(dirname6(entry.path), `.mpd-retire-${entry.retirementStage?.token ?? basename2(entry.path)}`);
}
function privateReservation(dir) {
  const stat = lstatSync4(dir, { throwIfNoEntry: false });
  if (!stat?.isDirectory() || stat.uid !== process.getuid?.() || (stat.mode & 511) !== 448)
    return;
  return directoryIdentity(dir);
}
function regularLockIdentity(path) {
  const stat = lstatSync4(path, { bigint: true, throwIfNoEntry: false });
  return stat?.isFile() === true && stat.nlink === 1n ? `${stat.dev}:${stat.ino}:${stat.birthtimeNs}` : undefined;
}
function indexHash(admin) {
  const file = join5(admin, "index");
  const stat = lstatSync4(file, { throwIfNoEntry: false });
  return stat?.isFile() === true && stat.nlink === 1 ? createHash2("sha256").update(readFileSync4(file)).digest("hex") : undefined;
}
function removeRegular(path) {
  const stat = lstatSync4(path, { throwIfNoEntry: false });
  if (stat?.isFile() === true && stat.nlink === 1)
    unlinkSync2(path);
}
function replacePointer(file, temp, contents) {
  removeRegular(temp);
  writeFileSync3(temp, contents, { flag: "wx", mode: 384 });
  renameSync3(temp, file);
}
function backlinkTemp(entry, admin) {
  return join5(admin, `gitdir.mpd-retire-${entry.retirementStage?.token ?? "legacy"}`);
}
function setBacklink(entry, admin, path) {
  replacePointer(join5(admin, "gitdir"), backlinkTemp(entry, admin), `${join5(path, ".git")}
`);
}
function removeStageDir(dir) {
  for (const name of ["tracked.index", "git-marker"])
    removeRegular(join5(dir, name));
  rmdirSync2(dir);
}
function branchStillRetirable(git, entry, admin) {
  const head = git(entry.repo, ["--git-dir", admin, "symbolic-ref", "--quiet", "HEAD"]);
  return head.code === 0 && head.stdout.trimEnd() === branchRef(entry.branch) && !["locked", "index.lock", "MERGE_HEAD", "REBASE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "BISECT_START", "rebase-merge", "rebase-apply", "sequencer"].some((name) => lstatSync4(join5(admin, name), { throwIfNoEntry: false }) !== undefined) && git(entry.repo, ["--git-dir", admin, "diff-index", "--cached", "--quiet", "HEAD", "--"]).code === 0 && git(entry.repo, ["merge-base", "--is-ancestor", branchRef(entry.branch), "HEAD"]).code === 0;
}
function repairMarker(path, other, dir, admin, allowMissing) {
  if (matchesMarker(path, admin))
    return true;
  const marker = join5(path, ".git");
  if (!(allowMissing && lstatSync4(marker, { throwIfNoEntry: false }) === undefined) && !recoverableMarker(path, other, admin))
    return false;
  replacePointer(marker, join5(dir, "git-marker"), `gitdir: ${admin}
`);
  return true;
}
function pathNeedsRestore(root, path) {
  const parts = path.split("/");
  if (parts.some((part) => part === "" || part === "." || part === "..") || path.includes("�"))
    throw new Error("unreadable tracked path in retirement index");
  let current = root;
  for (const part of parts) {
    current = join5(current, part);
    const state = lstatSync4(current, { throwIfNoEntry: false });
    if (state === undefined)
      return true;
    if (!state.isDirectory())
      return false;
  }
  return false;
}
function restoreMissing(git, staged) {
  const tracks = git(staged, ["ls-files", "-z"]);
  if (tracks.code !== 0)
    return false;
  const missing = tracks.stdout.split("\x00").filter((path) => path !== "" && pathNeedsRestore(staged, path));
  return missing.length === 0 || git(staged, ["checkout-index", "--quiet", "-z", "--stdin"], undefined, missing.join("\x00") + "\x00").code === 0 || !missing.some((path) => pathNeedsRestore(staged, path));
}
function restoreStage(git, entry, admin, staged, run) {
  const snapshot = entry.retirementStage?.indexHash;
  const dir = dirname6(staged);
  if (entry.retirementStage === undefined && (!matchesMarker(staged, admin) || lstatSync4(join5(dir, "tracked.index"), { throwIfNoEntry: false }) !== undefined))
    return false;
  if (lstatSync4(join5(admin, "index.lock"), { throwIfNoEntry: false }) !== undefined || snapshot !== undefined && indexHash(admin) !== snapshot)
    return false;
  const lock = join5(dir, "tracked.index.lock");
  if (lstatSync4(lock, { throwIfNoEntry: false }) !== undefined) {
    if (snapshot === undefined || run?.reapedLock === undefined || run.reservation !== privateReservation(dir) || run.reapedLock !== regularLockIdentity(lock))
      return false;
    unlinkSync2(lock);
  }
  if (!repairMarker(staged, entry.path, dir, admin, snapshot !== undefined))
    return false;
  const cache = join5(staged, ".codegraph");
  const intent = entry.retirementStage;
  if (intent?.cache !== undefined && directoryIdentity(cache) === intent.cache)
    releaseRetirementCache(cache, intent.token);
  if (backlink(admin) !== join5(staged, ".git"))
    setBacklink(entry, admin, staged);
  if (snapshot !== undefined && !restoreMissing(git, staged))
    return false;
  return git(entry.repo, ["worktree", "move", "--", staged, entry.path]).code === 0;
}
function emptyDirectoryIdentity(path) {
  const identity = directoryIdentity(path);
  if (identity === undefined)
    return;
  const contents = opendirSync(path);
  try {
    return contents.readSync() === null ? identity : undefined;
  } finally {
    contents.closeSync();
  }
}
function rebuildStage(git, entry, intent, admin, staged, prepared, persist) {
  const reservation = privateReservation(dirname6(staged));
  if (reservation === undefined || intent.indexHash === undefined || indexHash(admin) !== intent.indexHash || lstatSync4(join5(admin, "index.lock"), { throwIfNoEntry: false }) !== undefined)
    return false;
  const head = git(entry.repo, ["--git-dir", admin, "symbolic-ref", "--quiet", "HEAD"]);
  if (head.code !== 0 || head.stdout.trimEnd() !== branchRef(entry.branch))
    return false;
  if (lstatSync4(entry.path, { throwIfNoEntry: false }) !== undefined)
    return false;
  if (intent.recoveryCheckout === undefined) {
    if (lstatSync4(prepared, { throwIfNoEntry: false }) !== undefined) {
      if (emptyDirectoryIdentity(prepared) === undefined)
        return false;
      rmdirSync2(prepared);
    }
    mkdirSync3(prepared);
    const recovered = emptyDirectoryIdentity(prepared);
    if (recovered === undefined)
      return false;
    intent.recoveryCheckout = recovered;
    persist();
  }
  if (privateReservation(dirname6(staged)) !== reservation || emptyDirectoryIdentity(prepared) !== intent.recoveryCheckout || lstatSync4(staged, { throwIfNoEntry: false }) !== undefined || lstatSync4(entry.path, { throwIfNoEntry: false }) !== undefined)
    return false;
  renameSync3(prepared, staged);
  return true;
}
function recoverStage(git, entry, common, persist, run) {
  const admin = entry.retiringGitDir;
  if (admin === undefined)
    return;
  const intent = entry.retirementStage;
  const dir = stageDir(entry);
  const staged = join5(dir, "checkout");
  const prepared = join5(dir, "recovery-checkout");
  if (dirname6(admin) !== join5(common, "worktrees") || canonicalPath(admin) !== admin || canonicalPath(dir) !== dir)
    return "retirement recovery has mismatched Git metadata";
  if (lstatSync4(dir, { throwIfNoEntry: false }) === undefined) {
    if (intent?.checkout !== undefined && lstatSync4(entry.path, { throwIfNoEntry: false }) === undefined && lstatSync4(admin, { throwIfNoEntry: false }) !== undefined) {
      return `restore the retained checkout at ${staged}: private reservation is missing`;
    }
    return;
  }
  if (directoryIdentity(dir) === undefined)
    return "retirement reservation is not a directory";
  const publicExists = lstatSync4(entry.path, { throwIfNoEntry: false }) !== undefined;
  const stagedExists = lstatSync4(staged, { throwIfNoEntry: false }) !== undefined;
  const privateLock = join5(dir, "tracked.index.lock");
  const privateLockRefusal = `restore the retained checkout at ${staged}: unresolved private Git index lock at ${privateLock}`;
  if (publicExists && stagedExists)
    return `restore the retained checkout at ${staged}`;
  if (!stagedExists && lstatSync4(privateLock, { throwIfNoEntry: false }) !== undefined)
    return privateLockRefusal;
  const adminExists = lstatSync4(admin, { throwIfNoEntry: false }) !== undefined;
  if ((publicExists || stagedExists || !adminExists || intent?.checkout === undefined) && lstatSync4(prepared, { throwIfNoEntry: false }) !== undefined)
    return `restore the retained checkout at ${prepared}`;
  if (!adminExists && !stagedExists) {
    removeStageDir(dir);
    return;
  }
  const checkout = stagedExists ? staged : publicExists ? entry.path : undefined;
  if (!isLinkedAdmin(common, admin) || (intent === undefined ? !ownsAdmin(entry, common, admin) : directoryIdentity(admin) !== intent.admin || entry.allocation != null && !ownsAdmin(entry, common, admin)))
    return "retirement recovery has mismatched Git metadata";
  const checkoutMatches = checkout !== undefined && canonicalPath(checkout) === checkout && directoryIdentity(checkout) !== undefined && (intent === undefined || directoryIdentity(checkout) === (intent.recoveryCheckout ?? intent.checkout));
  const publicMarker = join5(entry.path, ".git");
  const stagedMarker = join5(staged, ".git");
  const link = backlink(admin);
  if (link !== publicMarker && link !== stagedMarker && !(intent !== undefined && checkoutMatches && tornBacklink(admin, publicMarker, stagedMarker)))
    return "retirement recovery has mismatched Git backlink";
  if (!publicExists && !stagedExists && intent?.checkout !== undefined) {
    if (!rebuildStage(git, entry, intent, admin, staged, prepared, persist))
      return `restore the retained checkout at ${staged}: original Git index or private reservation cannot be verified`;
    return recoverStage(git, entry, common, persist, run);
  }
  if (publicExists && !stagedExists && intent !== undefined && intent.checkout === undefined) {
    if (link === stagedMarker) {
      if (canonicalPath(entry.path) !== entry.path || lstatSync4(publicMarker, { throwIfNoEntry: false }) !== undefined && !matchesMarker(entry.path, admin))
        return "checkout reappeared with different Git metadata";
      setBacklink(entry, admin, entry.path);
    }
  } else if (checkout !== undefined && !checkoutMatches)
    return `restore the retained checkout at ${staged}`;
  else if (stagedExists) {
    if (!restoreStage(git, entry, admin, staged, run)) {
      return lstatSync4(privateLock, { throwIfNoEntry: false }) === undefined ? `restore the retained checkout at ${staged}` : privateLockRefusal;
    }
  } else {
    if (publicExists && !matchesMarker(entry.path, admin) && (intent === undefined || !repairMarker(entry.path, staged, dir, admin, false)))
      return "retirement recovery has mismatched Gitfile";
    if (link !== publicMarker)
      setBacklink(entry, admin, entry.path);
  }
  removeRegular(backlinkTemp(entry, admin));
  removeStageDir(dir);
  return;
}
function emptyCheckout(git, entry, admin, staged, intent, persist, run) {
  const tracks = git(staged, ["ls-files", "-v", "--stage", "-z"]);
  if (tracks.code !== 0)
    return "Git index is unavailable after worktree move";
  const status = git(staged, ["status", "--porcelain=v1", "-z", "--ignore-submodules=none", "--untracked-files=no"]);
  if (status.code !== 0 || status.stdout !== "")
    return "tracked files changed during retirement";
  const inventory = retirementFiles(staged, tracks.stdout);
  if ("reason" in inventory)
    return inventory.reason;
  if (inventory.files.length > 0) {
    const cache = join5(staged, ".codegraph");
    intent.cache = directoryIdentity(cache);
    if (intent.cache === undefined)
      return "CodeGraph changed during inspection";
    persist();
    if (!clearRetirementCache(cache, inventory.files, intent.token))
      return "CodeGraph changed during inspection";
  }
  intent.indexHash = indexHash(admin);
  if (intent.indexHash === undefined)
    return "Git index changed during retirement";
  persist();
  if (tracks.stdout !== "") {
    const alternate = join5(dirname6(staged), "tracked.index");
    copyFileSync(join5(admin, "index"), alternate, constants.COPYFILE_EXCL);
    const lock = `${alternate}.lock`;
    if (lstatSync4(lock, { throwIfNoEntry: false }) !== undefined)
      return "private Git index lock already exists";
    const ownsReservation = run.reservation !== undefined && run.reservation === privateReservation(dirname6(staged));
    const result = git(staged, ["rm", "-r", "-q", "--", "."], alternate);
    if (result.reapedSignal !== undefined && ownsReservation && run.reservation === privateReservation(dirname6(staged))) {
      run.reapedLock = regularLockIdentity(lock);
    }
    if (result.code !== 0)
      return "tracked files changed during retirement";
  }
  if (!branchStillRetirable(git, entry, admin))
    return "Git registration or branch changed";
  unlinkSync2(join5(staged, ".git"));
  try {
    rmdirSync2(staged);
  } catch {
    return "additional files appeared during retirement";
  }
  return;
}
function stageRetirement(git, entry, admin, persist, missing = false) {
  const checkout = directoryIdentity(entry.path);
  const identity = directoryIdentity(admin);
  if (identity === undefined || checkout === undefined !== missing || backlink(admin) !== join5(entry.path, ".git"))
    return "Git registration or branch changed";
  if (missing && !branchStillRetirable(git, entry, admin))
    return "Git registration has a changed branch or staged data";
  const common = dirname6(dirname6(admin));
  const intent = { token: randomUUID3(), admin: identity, ...checkout === undefined ? {} : { checkout } };
  entry.retiringGitDir = admin;
  entry.retirementStage = intent;
  persist();
  const dir = stageDir(entry);
  const staged = join5(dir, "checkout");
  mkdirSync3(dir, { mode: 448 });
  const run = { reservation: privateReservation(dir) };
  try {
    if (missing) {
      if (lstatSync4(entry.path, { throwIfNoEntry: false }) !== undefined)
        return "checkout reappeared during retirement";
      setBacklink(entry, admin, staged);
    } else {
      if (git(entry.repo, ["worktree", "move", "--", entry.path, staged]).code !== 0)
        return "Git refused to stage this checkout";
      if (directoryIdentity(staged) !== checkout || !matchesMarker(staged, admin) || backlink(admin) !== join5(staged, ".git") || !branchStillRetirable(git, entry, admin))
        return "Git registration or branch changed";
      const refusal = emptyCheckout(git, entry, admin, staged, intent, persist, run);
      if (refusal !== undefined)
        return refusal;
    }
    if (!branchStillRetirable(git, entry, admin))
      return "Git registration or branch changed";
    if (missing && lstatSync4(entry.path, { throwIfNoEntry: false }) !== undefined)
      return "checkout reappeared during retirement";
    return git(entry.repo, ["worktree", "remove", "--", staged]).code === 0 ? undefined : "Git refused to remove the empty staged registration";
  } finally {
    const recovery = recoverStage(git, entry, common, persist, run);
    if (recovery !== undefined)
      throw new Error(recovery);
    delete entry.retiringGitDir;
    delete entry.retirementStage;
    persist();
  }
}

// packages/mpd-worktree-plugin/src/retirement.ts
var BATCH = 8;
var INTERVAL_MS = 30000;
var GIT_INVENTORY_BYTES = 32 * 1024 * 1024;
var GIT_LOCAL_ENV = ["GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_COMMON_DIR", "GIT_DIR", "GIT_GRAFT_FILE", "GIT_IMPLICIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_NAMESPACE", "GIT_NO_REPLACE_OBJECTS", "GIT_OBJECT_DIRECTORY", "GIT_PREFIX", "GIT_QUARANTINE_PATH", "GIT_REPLACE_REF_BASE", "GIT_SHALLOW_FILE", "GIT_WORK_TREE"];
function git(dir, ...args) {
  return runRetirementGit(dir, args);
}
var runRetirementGit = (dir, args, index, input) => {
  const env = { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" };
  for (const key of GIT_LOCAL_ENV)
    if (key !== "GIT_NO_REPLACE_OBJECTS")
      delete env[key];
  if (index !== undefined)
    env.GIT_INDEX_FILE = index;
  return runGit(dir, ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.untrackedCache=false", ...args], 1e4, env, GIT_INVENTORY_BYTES, input);
};
function teamTree(entry) {
  return entry.status !== "removed" && entry.branchPending !== true && !!entry.teamId && !!entry.member && entry.teamId !== "manual" && entry.key === `${entry.teamId}/${entry.member}` && entry.name === `${slugify(entry.teamId)}/${slugify(entry.member)}`;
}
function layoutReason(root, dir, entry) {
  if (entry.path !== join6(dir, entry.name) || !isUnderRoot(root, entry.path) || canonicalPath(entry.path) !== entry.path || !isUnderRoot(root, entry.repo) || realpathSync3(entry.repo) !== entry.repo || isUnderRoot(entry.path, entry.repo)) {
    return "index path or repository does not match the MPD worktree layout";
  }
  if (lstatSync5(dirname7(entry.path), { throwIfNoEntry: false })?.isSymbolicLink() === true)
    return "worktree path has a symlinked parent";
  return;
}
function policyReason(entry, config) {
  if (config.protectedBranches.includes(entry.branch))
    return "branch is protected";
  if (entry.branch !== config.branchPrefix + entry.name)
    return "index branch does not match the MPD worktree layout";
  return;
}
function commonDirectory(repo) {
  const source = git(repo, "rev-parse", "--path-format=absolute", "--show-toplevel", "--git-common-dir");
  const [top, common] = source.stdout.trimEnd().split(`
`);
  return source.code === 0 && top === repo && common && realpathSync3(common) === common ? common : undefined;
}
function linkedCheckoutAdmin(entry, common) {
  const linked = git(entry.path, "rev-parse", "--path-format=absolute", "--show-toplevel", "--git-common-dir", "--absolute-git-dir");
  const [top, linkedCommon, admin] = linked.stdout.trimEnd().split(`
`);
  if (linked.code !== 0 || top !== entry.path || linkedCommon !== common || !admin || !isLinkedAdmin(common, admin))
    return;
  return matchesMarker(entry.path, admin) && backlink(admin) === join6(entry.path, ".git") && git(entry.path, "symbolic-ref", "--quiet", "HEAD").stdout.trim() === branchRef(entry.branch) ? admin : undefined;
}
function retireCheckout(entry, config, persist) {
  const common = commonDirectory(entry.repo);
  if (common === undefined)
    return "Git common directory is unavailable";
  if (entry.retiringGitDir !== undefined) {
    const recovery = recoverStage(runRetirementGit, entry, common, persist);
    if (recovery !== undefined)
      return recovery;
    delete entry.retiringGitDir;
    delete entry.retirementStage;
    persist();
  }
  const policy = policyReason(entry, config);
  if (policy !== undefined)
    return policy;
  const listed = git(entry.repo, "worktree", "list", "--porcelain", "-z");
  if (listed.code !== 0)
    return "Git repository or registration is unavailable";
  const registrations = listed.stdout.split("\x00\x00").filter(Boolean).map((row2) => row2.split("\x00"));
  const pathState = lstatSync5(entry.path, { throwIfNoEntry: false });
  const target = `worktree ${entry.path}`;
  const ref = branchRef(entry.branch);
  const matching = registrations.filter((row2) => row2[0] === target || row2.includes(`branch ${ref}`));
  const row = matching[0];
  if (matching.length > 1 || row === registrations[0] || row !== undefined && (row[0] !== target || !row.includes(`branch ${ref}`)) || pathState !== undefined && (!pathState.isDirectory() || row === undefined))
    return "Git registration or branch changed";
  if (row?.some((field) => field === "locked" || field.startsWith("locked ")))
    return "Git worktree is locked";
  if (pathState !== undefined && row?.some((field) => field.startsWith("prunable ")))
    return "Git registration or branch changed";
  const tip = git(entry.repo, "rev-parse", "--verify", ref);
  if (tip.code !== 0 || row !== undefined && !row.includes(`HEAD ${tip.stdout.trim()}`))
    return "Git branch tip is unavailable or changed";
  const ancestor = git(entry.repo, "merge-base", "--is-ancestor", tip.stdout.trim(), "HEAD").code;
  if (ancestor !== 0)
    return ancestor === 1 ? "branch has unmerged commits" : "Git ancestry is unavailable";
  if (pathState !== undefined) {
    const admin2 = linkedCheckoutAdmin(entry, common);
    if (admin2 === undefined)
      return "Git registration or branch changed";
    if (!ownsAdmin(entry, common, admin2))
      return "Git allocation ownership cannot be proved";
    if (["index.lock", "MERGE_HEAD", "REBASE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "BISECT_START", "rebase-merge", "rebase-apply", "sequencer"].some((name) => lstatSync5(join6(admin2, name), { throwIfNoEntry: false }) !== undefined))
      return "Git operation is still in progress";
    const status = git(entry.path, "status", "--porcelain=v1", "-z", "--ignore-submodules=none", "--untracked-files=no");
    if (status.code !== 0 || status.stdout !== "")
      return status.code === 0 ? "tracked changes exist" : "Git status is unavailable";
    const tracked = git(entry.path, "ls-files", "-v", "--stage", "-z");
    if (tracked.code !== 0)
      return "Git index is unavailable";
    const verdict = retirementFiles(entry.path, tracked.stdout);
    if ("reason" in verdict)
      return verdict.reason;
    return stageRetirement(runRetirementGit, entry, admin2, persist);
  }
  if (row === undefined)
    return;
  const admin = entry.allocation?.admin;
  if (admin === undefined || !ownsAdmin(entry, common, admin) || backlink(admin) !== join6(entry.path, ".git"))
    return "Git allocation ownership cannot be proved";
  return stageRetirement(runRetirementGit, entry, admin, persist, true);
}
function createRetirement(config, log) {
  const nextPass = new Map;
  const active = new Set;
  const indexFailures = new Set;
  return async (request) => {
    const workspace = resolve6(request.workspace);
    const now = Date.now();
    if (active.has(workspace) || request.periodic === true && now < (nextPass.get(workspace) ?? 0))
      return;
    nextPass.set(workspace, now + INTERVAL_MS);
    active.add(workspace);
    try {
      const root = realpathSync3(workspace);
      const dir = resolve6(root, config.dir ?? ".mpd/worktrees");
      const file = join6(dir, "index.json");
      if (canonicalPath(dir) !== dir || dir === root || !isUnderRoot(root, dir))
        return;
      const indexStat = lstatSync5(file, { throwIfNoEntry: false });
      if (!indexStat?.isFile() || indexStat.nlink !== 1)
        return;
      const snapshot = readRetirementIndex(file);
      if (snapshot === undefined)
        return;
      const candidates = snapshot.worktrees.filter(teamTree).filter((row) => request.teamId === undefined || request.teamId === row.teamId);
      candidates.sort((left, right) => left.key < right.key ? -1 : left.key > right.key ? 1 : 0);
      const start = request.teamId !== undefined ? 0 : Math.max(0, candidates.findIndex((row) => row.key > (snapshot.retirementCursor ?? "")));
      const batch = [...candidates.slice(start), ...candidates.slice(0, start)].slice(0, request.teamId === undefined ? BATCH : config.max);
      const notices = [];
      let retired = 0;
      for (const candidate of batch) {
        await setImmediate();
        const grant = await request.decision(candidate, candidate.path);
        try {
          if (grant === "skip" && (request.teamId !== undefined || candidates.length <= BATCH))
            continue;
          withLock(file, () => {
            const index = readRetirementIndex(file);
            if (index === undefined)
              return;
            const entry = index.worktrees.find((row) => row.key === candidate.key && row.path === candidate.path && row.createdAt === candidate.createdAt && row.repo === candidate.repo && row.branch === candidate.branch && row.allocation?.token === candidate.allocation?.token && row.retirementStage?.token === candidate.retirementStage?.token);
            if (entry === undefined || !teamTree(entry))
              return;
            const advance = request.teamId === undefined && candidates.length > BATCH && index.retirementCursor !== entry.key;
            if (advance)
              index.retirementCursor = entry.key;
            if (grant === "skip") {
              if (advance)
                writeIndex(file, index);
              return;
            }
            let reason = typeof grant === "function" ? undefined : grant;
            if (reason === undefined) {
              try {
                reason = index.worktrees.some((row) => row !== entry && row.status !== "removed" && (row.key === entry.key || row.path === entry.path)) ? "index has conflicting ownership" : layoutReason(root, dir, entry) ?? retireCheckout(entry, config, () => writeIndex(file, index));
              } catch (error) {
                reason = error instanceof Error && error.message.startsWith("restore the retained checkout at ") ? error.message : "checkout or cache state is unavailable";
              }
            }
            if (reason === undefined) {
              entry.status = "removed";
              entry.retired = true;
              delete entry.retirementReason;
              delete entry.retiringGitDir;
              delete entry.retirementStage;
              writeIndex(file, index);
              retired += 1;
            } else if (entry.retirementReason !== reason) {
              entry.retirementReason = reason;
              writeIndex(file, index);
              notices.push(`${JSON.stringify(entry.key)} (${reason})`);
            } else if (advance)
              writeIndex(file, index);
          }, true);
        } finally {
          if (typeof grant === "function")
            await grant();
        }
      }
      if (retired > 0 || notices.length > 0) {
        log(`[mpd-worktree] retired ${retired} team checkout(s), kept branch tips${notices.length === 0 ? "" : `; retained ${notices.slice(0, BATCH).join(", ")}${notices.length > BATCH ? ` and ${notices.length - BATCH} more` : ""}`}`);
      }
      indexFailures.delete(workspace);
    } catch (error) {
      if (!indexFailures.has(workspace)) {
        indexFailures.add(workspace);
        log(`[mpd-worktree] team checkout retirement deferred: ${error instanceof Error ? error.name : "index unavailable"}`);
      }
    } finally {
      active.delete(workspace);
    }
  };
}

// packages/mpd-worktree-plugin/src/ops.ts
class WorktreeError extends Error {
  code;
  constructor(code, message) {
    super("[mpd-worktree] " + code + ": " + message);
    this.code = code;
    this.name = "WorktreeError";
  }
}
function worktreeDir(deps) {
  return deps.config.dir === undefined ? join7(deps.root, ".mpd", "worktrees") : resolve7(deps.root, deps.config.dir);
}
function indexFile(deps) {
  return join7(worktreeDir(deps), "index.json");
}
function assertRepoInWorkspace(deps, repo) {
  if (!isUnderRoot(deps.root, repo)) {
    throw new WorktreeError("repo-outside-workspace", `repository "${repo}" is outside the workspace root "${deps.root}"; select a repository contained in this workspace`);
  }
}
function resolveRepo(deps, override) {
  const candidate = override ?? deps.config.repo;
  const dir = candidate === undefined ? deps.root : resolve7(deps.root, candidate);
  const top = repoTopLevel(dir);
  if (top === undefined) {
    throw new WorktreeError("not-a-repo", `"${dir}" is not a git repository (git rev-parse --show-toplevel failed); pass repo or configure worktree.repo`);
  }
  assertRepoInWorkspace(deps, top);
  return top;
}
function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}
function findEntry(index, name) {
  const entry = index.worktrees.find((candidate) => candidate.name === name || candidate.key === name);
  if (entry === undefined) {
    const known = index.worktrees.map((candidate) => candidate.name).sort();
    throw new WorktreeError("unknown-worktree", `no worktree named "${name}"` + (known.length === 0 ? "; the index is empty" : "; known: " + known.join(", ")));
  }
  return entry;
}
function mutationIndex(file) {
  const stat = lstatSync6(file, { throwIfNoEntry: false });
  if (stat === undefined)
    return emptyIndex();
  const index = stat.isFile() && stat.nlink === 1 ? readRetirementIndex(file) : undefined;
  if (index === undefined)
    throw new WorktreeError("invalid-index", `cannot read the complete worktree index at ${file}; restore or repair it before retrying`);
  return index;
}
function pendingRetirement() {
  return new WorktreeError("retirement-pending", "automatic retirement recovery needs the checkout's existing Git registration; retry after the next top-level turn");
}
function pruneForMutation(repo, index) {
  if (index.worktrees.some((row) => row.retiringGitDir !== undefined)) {
    const common = runGit(repo, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
    if (common.code !== 0)
      throw new WorktreeError("git-failed", "cannot identify Git common directory before pruning");
    const registrations = join7(canonicalPath(common.stdout.trimEnd()), "worktrees");
    if (index.worktrees.some((row) => row.retiringGitDir !== undefined && dirname8(row.retiringGitDir) === registrations))
      throw pendingRetirement();
  }
  pruneWorktrees(repo);
}
function matchesCreate(row, key, name, path) {
  return row.key === key || row.name === name || canonicalPath(row.path) === canonicalPath(path);
}
function createEntry(deps, plan, locked) {
  const repo = resolveRepo(deps, plan.repo);
  if (!isUnderRoot(deps.root, plan.path)) {
    throw new WorktreeError("outside-workspace", `worktree path "${plan.path}" is outside the workspace root "${deps.root}" ` + "(D2: a member's sandbox fence is the parent workspace, so an outside-root worktree is unwritable)");
  }
  const key = plan.teamId !== undefined && plan.member !== undefined ? plan.teamId + "/" + plan.member : "manual/" + plan.name;
  const file = indexFile(deps);
  const create = (index) => {
    if (index.worktrees.some((row) => row.retiringGitDir !== undefined && matchesCreate(row, key, plan.name, plan.path)))
      throw pendingRetirement();
    const clash = index.worktrees.find((candidate) => candidate.status === "active" && candidate.key !== plan.replaceKey && matchesCreate(candidate, key, plan.name, plan.path));
    if (clash !== undefined) {
      throw new WorktreeError("name-registered", `"${plan.name}" is already registered as ${clash.key} (status ${clash.status}, branch ${clash.branch}); ` + "remove it first or pick another name");
    }
    if (existsSync3(plan.path)) {
      throw new WorktreeError("path-exists", `"${plan.path}" already exists on disk; remove it or pick another name`);
    }
    if (plan.recoverRepo !== undefined)
      pruneForMutation(plan.recoverRepo, index);
    const active = index.worktrees.filter((candidate) => candidate.status === "active" && candidate.key !== plan.replaceKey);
    if (active.length >= deps.config.max) {
      throw new WorktreeError("limit-reached", `${active.length} worktrees are active and worktree.max is ${deps.config.max}; remove one first`);
    }
    if (!isValidBranch(repo, plan.branch)) {
      throw new WorktreeError("invalid-branch", `"${plan.branch}" is not a valid branch name (git check-ref-format --branch failed)`);
    }
    if (plan.branch.startsWith("refs/")) {
      throw new WorktreeError("invalid-branch", `"${plan.branch}" is a full ref name; pass a short branch name such as "dev" instead of "refs/heads/dev"`);
    }
    if (deps.config.protectedBranches.includes(plan.branch)) {
      throw new WorktreeError("protected-branch", `branch "${plan.branch}" is a protected branch (worktree.protectedBranches); refusing to create a worktree on it — ` + "pick another branch or remove the name from the protected list");
    }
    const branchPresent = branchExists(repo, plan.branch);
    const reattach = branchPresent && plan.reattachBranch === true;
    if (branchPresent && !reattach) {
      throw new WorktreeError("branch-exists", `branch "${plan.branch}" already exists in ${repo}; pass a different branch`);
    }
    const head = headOf(repo);
    if (head === undefined) {
      throw new WorktreeError("git-failed", `cannot read HEAD of ${repo} (an unborn repository has no base commit)`);
    }
    const base = plan.base ?? deps.config.base ?? head.ref;
    if (!reattach && !resolvesToCommit(repo, base)) {
      throw new WorktreeError("invalid-base", `"${base}" does not resolve to a commit in ${repo}`);
    }
    const failure = reattach ? attachWorktree(repo, plan.path, plan.branch) : addWorktree(repo, plan.path, plan.branch, base);
    if (failure !== undefined)
      throw new WorktreeError("git-failed", `git worktree add failed: ${failure}`);
    let allocation;
    if (plan.name.includes("/")) {
      const linked = runGit(plan.path, ["rev-parse", "--path-format=absolute", "--absolute-git-dir", "--git-common-dir"]);
      const [admin, common] = linked.stdout.trimEnd().split(`
`);
      allocation = null;
      try {
        if (linked.code === 0 && admin && common)
          allocation = createAllocation(common, admin, plan.path);
      } catch (error) {
        deps.log(`[mpd-worktree] allocation cannot be proved for automatic retirement: ${error instanceof Error ? error.name : "unknown error"}`);
      }
    }
    const entry = {
      key,
      name: plan.name,
      ...plan.teamId === undefined ? {} : { teamId: plan.teamId },
      ...plan.member === undefined ? {} : { member: plan.member },
      repo,
      path: plan.path,
      branch: plan.branch,
      base,
      createdAt: new Date().toISOString(),
      status: "active",
      ...allocation === undefined ? {} : { allocation }
    };
    const kept = index.worktrees.filter((candidate) => !matchesCreate(candidate, key, plan.name, plan.path));
    try {
      writeIndex(file, { ...index, worktrees: [...kept, entry] });
    } catch (error) {
      const rollbackRemoval = removeWorktreePath(repo, plan.path, true);
      if (rollbackRemoval !== undefined) {
        deps.log(`[mpd-worktree] rollback after an index write failure could not remove ${plan.path}: ${rollbackRemoval}`);
      }
      if (!reattach) {
        const rollbackBranch = deleteBranch(repo, plan.branch, true);
        if (rollbackBranch !== undefined) {
          deps.log(`[mpd-worktree] rollback after an index write failure could not delete ${plan.branch}: ${rollbackBranch}`);
        }
      }
      throw error;
    }
    return { name: plan.name, path: plan.path, branch: plan.branch, base, repo };
  };
  return locked === undefined ? withLock(file, () => create(mutationIndex(file))) : create(locked);
}
function createWorktree(deps, args) {
  const name = typeof args.name === "string" ? args.name.trim() : "";
  if (!isValidName(name)) {
    throw new WorktreeError("invalid-name", `"${name}" must match [a-z0-9][a-z0-9._-]{0,79}`);
  }
  const teamId = typeof args.teamId === "string" && args.teamId.trim() !== "" ? args.teamId.trim() : undefined;
  const member = typeof args.member === "string" && args.member.trim() !== "" ? args.member.trim() : undefined;
  const branch = typeof args.branch === "string" && args.branch.trim() !== "" ? args.branch.trim() : deps.config.branchPrefix + name;
  const base = typeof args.base === "string" && args.base.trim() !== "" ? args.base.trim() : undefined;
  const repo = typeof args.repo === "string" && args.repo.trim() !== "" ? args.repo.trim() : undefined;
  return createEntry(deps, {
    name,
    path: resolve7(worktreeDir(deps), name),
    branch,
    ...teamId === undefined ? {} : { teamId },
    ...member === undefined ? {} : { member },
    ...base === undefined ? {} : { base },
    ...repo === undefined ? {} : { repo }
  });
}
function adoptWorktree(deps, args) {
  const file = indexFile(deps);
  return withLock(file, () => {
    const index = mutationIndex(file);
    const rows = index.worktrees.filter((row) => row.key === args.key);
    const entry = rows[0];
    if (rows.length !== 1 || entry === undefined || !teamTree(entry) || entry.path !== args.path || entry.branch !== args.branch) {
      throw new WorktreeError("adoption-mismatch", "confirm the exact key, absolute path and branch of one recorded team checkout");
    }
    if (entry.retiringGitDir !== undefined)
      throw pendingRetirement();
    if (index.worktrees.some((row) => row !== entry && row.status !== "removed" && row.path === entry.path)) {
      throw new WorktreeError("adoption-mismatch", "more than one live record claims this checkout path");
    }
    const blocked = layoutReason(deps.root, worktreeDir(deps), entry) ?? policyReason(entry, deps.config);
    if (blocked !== undefined)
      throw new WorktreeError("adoption-refused", blocked);
    const common = commonDirectory(entry.repo);
    const admin = common === undefined ? undefined : linkedCheckoutAdmin(entry, common);
    if (common === undefined || admin === undefined || !isGitManaged(entry)) {
      throw new WorktreeError("adoption-refused", "the recorded branch and checkout are not a live two-way Git registration");
    }
    if (entry.allocation != null) {
      if (!ownsAdmin(entry, common, admin))
        throw new WorktreeError("adoption-refused", "the live checkout differs from the recorded Git allocation");
      return { adopted: true };
    }
    const allocation = createAllocation(common, admin, entry.path, true);
    if (allocation === null)
      throw new WorktreeError("adoption-refused", "Git registration changed during adoption");
    entry.allocation = allocation;
    delete entry.retirementReason;
    writeIndex(file, index);
    return { adopted: true };
  });
}
function isGitManaged(entry) {
  const target = canonicalPath(entry.path);
  return worktreePaths(entry.repo).some((path) => canonicalPath(path) === target);
}
function revalidateRecordedBranch(deps, entry, repo, operation, branchOnly = false) {
  const record = `"${entry.name}" (${entry.key})`;
  if (!isValidBranch(repo, entry.branch)) {
    throw new WorktreeError("invalid-branch", `record ${record} names branch "${entry.branch}", which git check-ref-format --branch refuses; fix or delete the record before a ${operation}`);
  }
  const pathPresent = !branchOnly && existsSync3(entry.path);
  const managed = pathPresent && isGitManaged(entry);
  const reported = managed ? checkedOutBranch(entry.path) : undefined;
  const gitSays = reported === undefined ? pathPresent ? "git cannot report a branch for that path" : "the worktree directory is gone" : `git reports "${reported}"`;
  if (deps.config.protectedBranches.includes(entry.branch)) {
    throw new WorktreeError("protected-branch", `record ${record} names protected branch "${entry.branch}" (worktree.protectedBranches); remove and merge refuse it even with force:true (${gitSays})`);
  }
  if (!pathPresent) {
    if (operation === "merge") {
      throw new WorktreeError("unregistered-worktree", `record ${record} points at "${entry.path}", which is gone; nothing is checked out there to merge (${gitSays})`);
    }
    return;
  }
  if (!branchExists(repo, entry.branch)) {
    throw new WorktreeError("branch-missing", `record ${record} names branch "${entry.branch}", which does not exist in ${repo}; refusing a ${operation} (${gitSays})`);
  }
  if (!managed) {
    throw new WorktreeError("unregistered-worktree", `record ${record} points at "${entry.path}", which git does not list as a worktree of ${repo}; refusing a ${operation}`);
  }
  if (reported === undefined) {
    throw new WorktreeError("branch-mismatch", `record ${record} names branch "${entry.branch}", but git could not report the branch of "${entry.path}" (git symbolic-ref --quiet HEAD failed); refusing a ${operation}`);
  }
  if (reported === "HEAD") {
    throw new WorktreeError("branch-mismatch", `record ${record} names branch "${entry.branch}", but the worktree "${entry.path}" is detached (git reports "HEAD"); refusing a ${operation}`);
  }
  if (reported !== entry.branch) {
    throw new WorktreeError("branch-mismatch", `record ${record} names branch "${entry.branch}", but git reports "${reported}" for "${entry.path}" (git symbolic-ref --quiet HEAD); refusing a ${operation}`);
  }
}
function recordOf(entry) {
  const exists = existsSync3(entry.path);
  const managed = isGitManaged(entry);
  const head = headOf(entry.repo);
  const counts = head === undefined ? undefined : revCount(entry.repo, branchRef(entry.branch), head.ref);
  return {
    name: entry.name,
    path: entry.path,
    branch: entry.branch,
    repo: entry.repo,
    exists,
    dirty: exists && managed && isDirty(entry.path),
    ahead: counts?.ahead ?? 0,
    behind: counts?.behind ?? 0,
    merged: head !== undefined && branchExists(entry.repo, entry.branch) && isAncestor(entry.repo, branchRef(entry.branch), head.ref)
  };
}
function listWorktrees(deps) {
  const index = readIndex(indexFile(deps));
  return index.worktrees.filter((entry) => entry.status !== "removed").map((entry) => recordOf(entry));
}
function worktreeStatus(deps, name) {
  const entry = findEntry(readIndex(indexFile(deps)), typeof name === "string" ? name.trim() : "");
  return recordOf(entry);
}
function mergeWorktree(deps, args) {
  const file = indexFile(deps);
  return withLock(file, () => mergeRecordedWorktree(deps, args, file));
}
function mergeRecordedWorktree(deps, args, file) {
  const index = mutationIndex(file);
  const entry = findEntry(index, typeof args.name === "string" ? args.name.trim() : "");
  if (entry.retiringGitDir !== undefined)
    throw pendingRetirement();
  if (entry.status !== "active") {
    throw new WorktreeError("not-active", `"${entry.name}" is ${entry.status}, not active; nothing to merge`);
  }
  const repo = repoTopLevel(entry.repo);
  if (repo === undefined) {
    throw new WorktreeError("not-a-repo", `repository "${entry.repo}" is not a git checkout any more; refusing to merge`);
  }
  assertRepoInWorkspace(deps, repo);
  revalidateRecordedBranch(deps, entry, repo, "merge");
  const head = headOf(repo);
  if (head === undefined)
    throw new WorktreeError("git-failed", `cannot read HEAD of ${repo}`);
  if (head.detached) {
    throw new WorktreeError("detached-main", `the main checkout of ${repo} is detached at ${head.ref}; check out a branch before merging`);
  }
  const into = typeof args.into === "string" && args.into.trim() !== "" ? args.into.trim() : head.ref;
  if (into !== head.ref) {
    throw new WorktreeError("into-not-checked-out", `"${into}" is not checked out in the main worktree (it is on "${head.ref}"); a --no-ff merge runs in the checked-out branch`);
  }
  if (deps.config.protectedBranches.includes(into) && args.force !== true) {
    throw new WorktreeError("protected-branch", `"${into}" is a protected branch (worktree.protectedBranches); pass force:true to merge into it deliberately`);
  }
  if (trackedDirty(repo)) {
    throw new WorktreeError("dirty-main", `the main checkout of ${repo} has uncommitted TRACKED changes; commit or stash them first`);
  }
  const outcome = mergeBranch(repo, branchRef(entry.branch), `merge(${entry.key}): ${entry.branch}`);
  if (!outcome.ok) {
    deps.log(`[mpd-worktree] merge of ${entry.branch} into ${into} refused: ` + (outcome.conflicts.length > 0 ? outcome.conflicts.join(", ") : outcome.reason ?? "unknown"));
    return {
      merged: false,
      conflicts: outcome.conflicts,
      ...outcome.reason === undefined ? {} : { reason: outcome.reason }
    };
  }
  const commit = headSha(repo) ?? "";
  entry.status = "merged";
  writeIndex(file, index);
  return { merged: true, branch: entry.branch, into, commit };
}
function removeWorktree(deps, args) {
  const file = indexFile(deps);
  return withLock(file, () => removeRecordedWorktree(deps, args, file));
}
function removeRecordedWorktree(deps, args, file) {
  const index = mutationIndex(file);
  const entry = findEntry(index, typeof args.name === "string" ? args.name.trim() : "");
  if (entry.retiringGitDir !== undefined)
    throw pendingRetirement();
  if (entry.status === "removed" && entry.branchPending !== true && entry.retired !== true) {
    return { removed: true, name: entry.name, path: entry.path, branch: entry.branch, branchDeleted: false };
  }
  const repo = repoTopLevel(entry.repo);
  if (repo === undefined) {
    throw new WorktreeError("not-a-repo", `repository "${entry.repo}" is not a git checkout any more; refusing to touch it`);
  }
  assertRepoInWorkspace(deps, repo);
  const branchOnly = entry.status === "removed";
  const treeRoot = worktreeDir(deps);
  if (!branchOnly && !isUnderRoot(treeRoot, entry.path)) {
    throw new WorktreeError("outside-workspace", `recorded path "${entry.path}" is outside the worktree root "${treeRoot}"; refusing to remove it`);
  }
  revalidateRecordedBranch(deps, entry, repo, "remove", branchOnly);
  const dirty = !branchOnly && existsSync3(entry.path) && isDirty(entry.path);
  const head = headOf(repo);
  const unmerged = head !== undefined && branchExists(repo, entry.branch) && !isAncestor(repo, branchRef(entry.branch), head.ref);
  const force = args.force === true;
  if ((dirty || unmerged) && !force) {
    throw new WorktreeError(dirty ? "dirty-worktree" : "unmerged", `"${entry.name}" is ${dirty ? "dirty (uncommitted changes)" : "unmerged (commits the main checkout does not have)"}; pass force:true to discard it`);
  }
  if (!branchOnly && existsSync3(entry.path)) {
    const registered = worktreePaths(repo).some((path) => canonicalPath(path) === canonicalPath(entry.path));
    if (!registered) {
      throw new WorktreeError("unregistered-worktree", `recorded path "${entry.path}" exists but git does not list it as a worktree of ${repo}; refusing to remove it`);
    }
    const failure = removeWorktreePath(repo, entry.path, force);
    if (failure !== undefined)
      throw new WorktreeError("git-failed", `git worktree remove failed: ${failure}`);
  } else if (!branchOnly) {
    pruneForMutation(repo, index);
  }
  const branchPresent = branchExists(repo, entry.branch);
  const branchFailure = branchPresent ? deleteBranch(repo, entry.branch, force) : undefined;
  entry.status = "removed";
  if (branchFailure === undefined) {
    delete entry.retired;
    delete entry.branchPending;
  } else {
    entry.branchPending = true;
  }
  delete entry.retirementReason;
  writeIndex(file, index);
  return {
    removed: true,
    name: entry.name,
    path: entry.path,
    branch: entry.branch,
    branchDeleted: branchPresent && branchFailure === undefined,
    ...branchFailure === undefined ? {} : { branchError: branchFailure }
  };
}
function createForMember(deps, ref) {
  const teamSlug = slugify(ref.teamId);
  const memberSlug = slugify(ref.member);
  const key = ref.teamId + "/" + ref.member;
  const file = indexFile(deps);
  return withLock(file, () => {
    const index = mutationIndex(file);
    const name = teamSlug + "/" + memberSlug;
    const path = join7(worktreeDir(deps), teamSlug, memberSlug);
    if (index.worktrees.some((row) => row.retiringGitDir !== undefined && matchesCreate(row, key, name, path)))
      throw pendingRetirement();
    const existing = index.worktrees.find((candidate) => candidate.key === key && candidate.status === "active");
    if (existing !== undefined && existsSync3(existing.path) && isGitManaged(existing)) {
      return { path: existing.path, branch: existing.branch };
    }
    const recoverRepo = existing === undefined ? undefined : repoTopLevel(existing.repo);
    if (recoverRepo !== undefined)
      assertRepoInWorkspace(deps, recoverRepo);
    const recoveredBase = existing !== undefined && recoverRepo !== undefined && resolvesToCommit(recoverRepo, existing.base) ? existing.base : undefined;
    const result = createEntry(deps, {
      name,
      path,
      branch: deps.config.branchPrefix + name,
      teamId: ref.teamId,
      member: ref.member,
      ...recoverRepo === undefined ? {} : { recoverRepo },
      ...recoveredBase === undefined ? {} : { base: recoveredBase },
      reattachBranch: existing !== undefined,
      ...existing === undefined ? {} : { replaceKey: existing.key }
    }, index);
    return { path: result.path, branch: result.branch };
  });
}
function cwdForMember(deps, ref) {
  try {
    const entry = readIndex(indexFile(deps)).worktrees.find((candidate) => candidate.key === ref.teamId + "/" + ref.member && candidate.status === "active");
    return entry !== undefined && entry.retiringGitDir === undefined && existsSync3(entry.path) && isGitManaged(entry) ? entry.path : undefined;
  } catch {
    return;
  }
}
function createWorktreeService(options) {
  const depsFor = (exec) => ({ root: options.rootOf(exec), config: options.config, log: options.log });
  return {
    retireTeamWorktrees: createRetirement(options.config, options.log),
    createForMember: (exec, ref) => {
      try {
        return createForMember(depsFor(exec), ref);
      } catch (error) {
        options.log(`[mpd-worktree] member worktree unavailable for ${ref?.teamId}/${ref?.member}: ${messageOf(error)} ` + "(the member spawns in the shared checkout)");
        return;
      }
    },
    cwdForMember: (exec, ref) => {
      try {
        return cwdForMember(depsFor(exec), ref);
      } catch {
        return;
      }
    }
  };
}

// packages/mpd-worktree-plugin/src/copy-git.ts
var OBJECT_ID = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;
function directoryId(path) {
  const stat = lstatSync7(path, { bigint: true });
  if (!stat.isDirectory() || realpathSync4(path) !== path) {
    throw new WorktreeError("copy-path-changed", `expected a canonical directory at ${path}`);
  }
  return `${stat.dev}:${stat.ino}`;
}
function pathExists(path) {
  try {
    lstatSync7(path);
    return true;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return false;
    throw error;
  }
}
function gitEnvironment() {
  return {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_"))),
    GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0"
  };
}
function localGit(cwd, args) {
  const nullDevice = process.platform === "win32" ? "NUL" : "/dev/null";
  return runGit(cwd, [
    "--no-replace-objects",
    "-c",
    "protocol.allow=never",
    "-c",
    "protocol.file.allow=always",
    "-c",
    `core.hooksPath=${nullDevice}`,
    "-c",
    "core.fsmonitor=false",
    "-c",
    "submodule.recurse=false",
    ...args
  ], GIT_TIMEOUT_MS, gitEnvironment());
}
function git2(cwd, args) {
  const result = localGit(cwd, args);
  if (result.code !== 0) {
    throw new WorktreeError("copy-git", `git ${args[0]} exited ${result.code}: ${firstLine(result.stderr)}`);
  }
  return result.stdout;
}
function exactCommit(repo, sha) {
  if (!OBJECT_ID.test(sha) || git2(repo, ["rev-parse", "--verify", `${sha}^{commit}`]).trim() !== sha) {
    throw new WorktreeError("copy-exact-commit", "provide a full Git commit object ID");
  }
  return sha;
}
function checkSource(repo, base) {
  if (git2(repo, ["rev-parse", "--show-toplevel"]).trim() !== repo || git2(repo, ["rev-parse", "--is-shallow-repository"]).trim() !== "false") {
    throw new WorktreeError("copy-source", "use the canonical project Git checkout with full history");
  }
  exactCommit(repo, base);
  if (git2(repo, ["ls-tree", "--name-only", "-z", base, "--", ".mpd"]) !== "") {
    throw new WorktreeError("copy-runtime-state", "the approved commit includes a tracked .mpd path");
  }
}
function createCopy(repo, copy, base) {
  const format = git2(repo, ["rev-parse", "--show-object-format"]).trim();
  git2(copy, ["init", "--template=", `--object-format=${format}`]);
  fetchCopyCommit(copy, repo, base);
  git2(copy, ["switch", "--create", "development", base]);
}
function fetchCopyCommit(target, source, sha) {
  git2(target, ["fetch", "--no-tags", "--no-recurse-submodules", "--no-write-fetch-head", "--no-auto-gc", "--", source, sha]);
  exactCommit(target, sha);
}
function independentGitId(repo, copy) {
  const gitDir = join8(copy, ".git");
  const id = directoryId(gitDir);
  directoryId(join8(gitDir, "objects"));
  if (git2(copy, ["rev-parse", "--show-toplevel"]).trim() !== copy || canonicalPath(git2(copy, ["rev-parse", "--path-format=absolute", "--git-common-dir"]).trim()) !== gitDir || canonicalPath(git2(repo, ["rev-parse", "--path-format=absolute", "--git-common-dir"]).trim()) === gitDir || ["objects/info/alternates", "objects/info/http-alternates", "commondir", "shallow", "worktrees", "modules"].some((entry) => pathExists(join8(gitDir, entry)))) {
    throw new WorktreeError("copy-not-independent", "the copy must use its own complete Git directory without alternates or attached worktrees/submodules");
  }
  return id;
}
function isAncestor2(repo, ancestor, later) {
  const result = localGit(repo, ["merge-base", "--is-ancestor", ancestor, later]);
  if (result.code === 0 || result.code === 1)
    return result.code === 0;
  throw new WorktreeError("copy-unmerged", `Git could not prove ${ancestor} is integrated`);
}
function pinCandidate(copy, base, sha, scopes) {
  exactCommit(copy, sha);
  if (!isAncestor2(copy, base, sha))
    throw new WorktreeError("copy-base", "the candidate must descend from the approved base");
  const paths = git2(copy, ["log", "--format=", "--name-only", "-z", "-m", "--no-renames", "--no-ext-diff", "--no-textconv", `${base}..${sha}`, "--"]).split("\x00").filter(Boolean);
  for (const path of paths) {
    if (path === ".mpd" || path.startsWith(".mpd/") || !scopes.some((scope) => scope === "." || path === scope || path.startsWith(`${scope}/`) || matchesGlob(path, scope))) {
      throw new WorktreeError("copy-scope", `candidate changes an unauthorized path: ${path}`);
    }
  }
  git2(copy, ["update-ref", `refs/mpd/candidates/${sha}`, sha]);
}
function checkGitIdle(repo) {
  const gitDir = git2(repo, ["rev-parse", "--absolute-git-dir"]).trim();
  if (["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "REBASE_HEAD", "rebase-apply", "rebase-merge", "sequencer", "index.lock"].some((entry) => pathExists(join8(gitDir, entry)))) {
    throw new WorktreeError("copy-git-in-progress", "finish the checkout's current Git operation before proceeding");
  }
}
function checkClean(repo, disposal) {
  checkGitIdle(repo);
  if (git2(repo, [
    "status",
    "--porcelain=v1",
    "-z",
    "--ignore-submodules=none",
    ...disposal ? ["--untracked-files=all", "--ignored=matching"] : ["--untracked-files=no"]
  ]) !== "") {
    throw new WorktreeError("copy-dirty", "preserve or clean the checkout's local changes and files first");
  }
}
function integrateCandidate(repo, copy, sha, into) {
  checkClean(repo, false);
  checkBranch(repo, into);
  fetchCopyCommit(repo, copy, sha);
  const identity = runGit(repo, ["var", "GIT_COMMITTER_IDENT"]);
  const author = identity.code === 0 ? /^(.*) <([^<>]+)> \d+ [+-]\d{4}$/.exec(identity.stdout.trim()) : null;
  const identityArgs = author === null ? [] : ["-c", `user.name=${author[1]}`, "-c", `user.email=${author[2]}`];
  const result = localGit(repo, [...identityArgs, "merge", "--no-ff", "--no-autostash", "-m", `Merge verified development copy ${sha}`, sha]);
  if (result.code === 0)
    return { merged: true, conflicts: [] };
  if (localGit(repo, ["rev-parse", "--verify", "--quiet", "MERGE_HEAD"]).code !== 0) {
    throw new WorktreeError("copy-merge", firstLine(result.stderr) || `git merge exited ${result.code}`);
  }
  const conflicts = localGit(repo, ["diff", "--name-only", "-z", "--diff-filter=U"]);
  git2(repo, ["merge", "--abort"]);
  return { merged: false, conflicts: conflicts.stdout.split("\x00").filter(Boolean) };
}
function checkBranch(repo, into) {
  if (git2(repo, ["symbolic-ref", "HEAD"]).trim() !== `refs/heads/${into}`) {
    throw new WorktreeError("copy-integration-branch", "check out the named integration branch first");
  }
}
function checkDisposable(repo, copy, integrated, branch) {
  checkClean(copy, true);
  const tracked = git2(copy, ["ls-files", "-v", "-z"]).split("\x00");
  if (tracked.some((line) => /^[a-zS] /.test(line))) {
    throw new WorktreeError("copy-hidden-changes", "clear assume-unchanged and skip-worktree flags before disposal");
  }
  const target = `refs/heads/${branch}`;
  if (!isAncestor2(repo, integrated, target))
    throw new WorktreeError("copy-integration-lost", "the integration branch no longer contains the verified commit");
  const refs = git2(copy, ["for-each-ref", "--format=%(objectname) %(objecttype) %(refname)"]).trim();
  for (const line of refs.split(`
`).filter(Boolean)) {
    const [sha, type, ref] = line.split(" ");
    if (sha === undefined || ref === undefined)
      throw new WorktreeError("copy-ref", "an unreadable local ref prevents disposal");
    if (type === "commit" && (ref.startsWith("refs/heads/") || ref.startsWith("refs/mpd/candidates/"))) {
      if (isAncestor2(repo, sha, target))
        continue;
    } else if (localGit(repo, ["show-ref", "--verify", "--hash", ref]).stdout.trim() === sha) {
      continue;
    }
    throw new WorktreeError("copy-private-ref", `preserve private ref ${ref} before disposal`);
  }
  const localHistory = git2(copy, ["reflog", "show", "--all", "--format=%H"]).trim().split(`
`).filter(Boolean);
  for (const sha of new Set([git2(copy, ["rev-parse", "HEAD"]).trim(), ...localHistory])) {
    if (!isAncestor2(repo, sha, target))
      throw new WorktreeError("copy-unmerged", `local history ${sha} is outside the integration branch`);
  }
}
function allocatedCopyBytes(path, device) {
  const stat = lstatSync7(path, { bigint: true });
  if (device !== undefined && stat.dev !== device) {
    throw new WorktreeError("copy-filesystem", "unmount the nested filesystem before measuring or disposing of the copy");
  }
  const own = stat.blocks * 512n;
  return stat.isDirectory() ? readdirSync2(path).reduce((size, entry) => size + allocatedCopyBytes(join8(path, entry), stat.dev), own) : own;
}

// packages/mpd-worktree-plugin/src/copy-authority.ts
function callerSession(exec) {
  const agent = exec.agent;
  const id = agent?.session?.id ?? agent?.sessionId ?? agent?.id;
  return typeof id === "string" && id !== "" ? id : undefined;
}
function authorizeCopy(ctx, checkoutRoot, exec) {
  const context = ctx;
  const identity = context?.get?.("mpdProjectIdentity", false);
  const teams = context?.get?.("mpdTeams", false);
  if (typeof identity?.resolveSeat !== "function" || typeof identity.bindCheckout !== "function" || typeof identity.unbindCheckout !== "function" || typeof teams?.get !== "function") {
    throw new WorktreeError("copy-unavailable", "native project identity or the native board is unavailable; use a linked worktree");
  }
  const session = callerSession(exec);
  if (session === undefined)
    throw new WorktreeError("copy-forbidden", "a live project session is required");
  const seat = identity.resolveSeat({ checkoutRoot, sessionId: session });
  if (seat.kind !== "member")
    throw new WorktreeError("copy-forbidden", "this session has no authorized project seat");
  directoryId(seat.projectRoot);
  return { seat, session, identity, teams };
}
function activeCopyTask(authority, teamId, taskId, memberName, writerSession) {
  const team = authority.teams.get(authority.seat.projectRoot, teamId);
  const member = team?.members.find((row) => row.name === memberName && row.executorRef === writerSession);
  const task = team?.tasks.find((row) => row.id === taskId);
  if (team?.phase !== "active" || member === undefined || member.fenced || member.mode === "checkpoint" || task === undefined || !["work", "repair", "integration"].includes(task.kind) || task.status !== "claimed" && task.status !== "in_progress" || task.owner !== member.name && task.owner !== member.id && task.owner !== writerSession) {
    throw new WorktreeError("copy-stale-assignment", "the original writer must still own an active write assignment");
  }
  return task;
}
function requireCaptain(authority) {
  if (authority.seat.seat !== "captain" || authority.seat.checkoutRoot !== authority.seat.projectRoot) {
    throw new WorktreeError("copy-forbidden", "the authorized project captain must call from the project checkout");
  }
}
function requireGrantCaptain(authority, record) {
  requireCaptain(authority);
  const visited = new Set;
  let id = record.teamId;
  while (id !== undefined && !visited.has(id)) {
    visited.add(id);
    const team = authority.teams.get(authority.seat.projectRoot, id);
    if (team === undefined || team.phase === "staged" || team.phase === "ended")
      break;
    if (authority.seat.teamId === id && (team.leadSessionId === authority.session || team.leadHistory?.includes(authority.session)))
      return;
    id = team.parentTeamId;
  }
  throw new WorktreeError("copy-forbidden", "the project captain does not own this active board");
}
function ownCopy(authority, record) {
  return authority.seat.projectId === record.projectId && (authority.seat.seat === "captain" || authority.seat.memberId === record.memberId && authority.session === record.writerSession);
}
function checkCopyAssignment(authority, record) {
  const task = activeCopyTask(authority, record.teamId, record.taskId, record.memberName, record.writerSession);
  if ((task.attempt ?? 0) !== record.attempt || !record.scope.every((scope) => task.writeScopes.includes(scope))) {
    throw new WorktreeError("copy-stale-assignment", "the task attempt or its write scope changed");
  }
}

// packages/mpd-worktree-plugin/src/copy-integration.ts
import { renameSync as renameSync6, rmSync as rmSync2 } from "node:fs";

// packages/mpd-worktree-plugin/src/copy-lifecycle.ts
import { randomUUID as randomUUID5 } from "node:crypto";
import { mkdirSync as mkdirSync5, renameSync as renameSync5 } from "node:fs";
import { resolve as resolve8 } from "node:path";

// packages/mpd-worktree-plugin/src/copy-store.ts
import { randomUUID as randomUUID4 } from "node:crypto";
import { mkdirSync as mkdirSync4, readdirSync as readdirSync3, readFileSync as readFileSync5, renameSync as renameSync4, rmdirSync as rmdirSync3, statfsSync, lstatSync as lstatSync8, writeFileSync as writeFileSync4 } from "node:fs";
import { join as join9 } from "node:path";
var COPY_APPROVAL_MS = 24 * 60 * 60 * 1000;
var COPY_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
var FILE_ID = /^\d+:\d+$/;
var PHASES = ["requested", "approved", "declined", "creating", "ready", "integrated", "disposing", "disposed"];
function copyDirectory(root) {
  const path = join9(root, ".mpd", "copies");
  if (canonicalPath(path) !== path)
    throw new WorktreeError("copy-path-changed", "the copy state path contains a symlink");
  return path;
}
function copyPath(dir, destination) {
  if (!isValidName(destination))
    throw new WorktreeError("copy-destination", "destination must be a lowercase name inside .mpd/copies/checkouts");
  const path = join9(dir, "checkouts", destination);
  if (canonicalPath(path) !== path)
    throw new WorktreeError("copy-path-changed", "the destination contains a symlink");
  return path;
}
function stagePath(dir, id) {
  if (!COPY_ID.test(id))
    throw new WorktreeError("copy-id", "invalid copy request id");
  const path = join9(dir, "staging", id);
  if (canonicalPath(path) !== path)
    throw new WorktreeError("copy-path-changed", "the staging path contains a symlink");
  return path;
}
function availableBytes(path) {
  const stat = statfsSync(path, { bigint: true });
  return stat.bavail * stat.bsize;
}
function prepareCopyDirectories(dir, destination, stage) {
  for (const path of [join9(dir, "requests"), join9(dir, "checkouts"), join9(dir, "staging")]) {
    mkdirSync4(path, { recursive: true, mode: 448 });
    directoryId(path);
  }
  const device = lstatSync8(dir, { bigint: true }).dev;
  if ([destination, stage].some((path) => lstatSync8(join9(path, ".."), { bigint: true }).dev !== device)) {
    throw new WorktreeError("copy-filesystem", "staging and checkouts must use the reservation ledger's filesystem");
  }
}
function objectOf(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : {};
}
function isRecord2(record) {
  const requiredText = [
    "id",
    "projectId",
    "teamId",
    "taskId",
    "memberId",
    "memberName",
    "writerSession",
    "source",
    "base",
    "destination",
    "reason",
    "setup",
    "availableAtRequest",
    "requestedAt",
    "status"
  ];
  const optionalText = ["captainSession", "decidedAt", "decisionReason", "submittedAt", "verifiedRecord", "integrationBranch"];
  const bytes = ["allocatedBytes", "availableAtApproval", "freeBeforeDisposal", "freeAfterDisposal", "releasedBytes"];
  return requiredText.every((key) => typeof record[key] === "string" && record[key] !== "") && optionalText.every((key) => record[key] === undefined || typeof record[key] === "string") && bytes.every((key) => record[key] === undefined || /^\d+$/.test(String(record[key]))) && ["rootId", "gitId"].every((key) => record[key] === undefined || FILE_ID.test(String(record[key]))) && COPY_ID.test(String(record.id)) && isValidName(String(record.destination)) && OBJECT_ID.test(String(record.base)) && (record.candidate === undefined || OBJECT_ID.test(String(record.candidate))) && PHASES.some((phase) => phase === record.status) && Number.isSafeInteger(record.attempt) && Number(record.attempt) >= 0 && Number.isSafeInteger(record.estimatedBytes) && Number(record.estimatedBytes) > 0 && Array.isArray(record.scope) && record.scope.length > 0 && record.scope.every((scope) => typeof scope === "string");
}
function readCopies(dir) {
  const requests = join9(dir, "requests");
  if (!pathExists(requests))
    return [];
  directoryId(requests);
  return readdirSync3(requests).filter((file) => COPY_ID.test(file.slice(0, -5)) && file.endsWith(".json")).map((file) => {
    const path = join9(requests, file);
    if (!lstatSync8(path).isFile())
      throw new WorktreeError("copy-ledger", `expected a regular request file at ${file}`);
    const record = objectOf(JSON.parse(readFileSync5(path, "utf8")));
    if (isRecord2(record) && `${record.id}.json` === file)
      return record;
    throw new WorktreeError("copy-ledger", `invalid copy request ${file}`);
  });
}
function writeCopy(dir, record) {
  const temp = join9(dir, "requests", `${randomUUID4()}.tmp`);
  writeFileSync4(temp, `${JSON.stringify(record, null, 2)}
`, { flag: "wx", mode: 384, flush: true });
  renameSync4(temp, join9(dir, "requests", `${record.id}.json`));
  return record;
}
function withCopyLock(dir, operation) {
  mkdirSync4(dir, { recursive: true, mode: 448 });
  directoryId(dir);
  const lock = join9(dir, "lock");
  try {
    mkdirSync4(lock, { mode: 448 });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EEXIST") {
      throw new WorktreeError("copy-busy", "another process holds the project copy lock; retry after it finishes");
    }
    throw error;
  }
  try {
    return operation();
  } finally {
    rmdirSync3(lock);
  }
}
function reservedBytes(records, except) {
  return records.reduce((total, record) => {
    if (record.id === except || record.status === "requested" || record.status === "declined" || record.status === "disposed" || record.status === "approved" && Date.now() >= Date.parse(record.requestedAt) + COPY_APPROVAL_MS)
      return total;
    const unspent = BigInt(record.estimatedBytes) - BigInt(record.allocatedBytes ?? 0);
    return total + (unspent > 0n ? unspent : 0n);
  }, 0n);
}

// packages/mpd-worktree-plugin/src/copy-lifecycle.ts
function checkFresh(record) {
  if (!(Date.now() < Date.parse(record.requestedAt) + COPY_APPROVAL_MS)) {
    throw new WorktreeError("copy-expired", "the request is older than 24 hours; have the writer send a fresh request");
  }
}
function listCopies(authority) {
  return readCopies(copyDirectory(authority.seat.projectRoot)).filter((record) => ownCopy(authority, record));
}
function requestCopy(authority, request) {
  if (authority.seat.seat !== "member")
    throw new WorktreeError("copy-forbidden", "only the assigned member may request a copy");
  const root = authority.seat.projectRoot;
  if (resolve8(root, request.source) !== root)
    throw new WorktreeError("copy-source", "the source must be the admitted project checkout");
  checkSource(root, request.base);
  const teamId = authority.seat.teamId;
  const task = activeCopyTask(authority, teamId, request.taskId, authority.seat.memberName, authority.session);
  if (!request.scope.every((scope) => task.writeScopes.includes(scope))) {
    throw new WorktreeError("copy-scope", "request only write scopes declared on the assigned board task");
  }
  const dir = copyDirectory(root);
  const destination = copyPath(dir, request.destination);
  return withCopyLock(dir, () => {
    const records = readCopies(dir);
    const previous = records.find((row) => row.teamId === teamId && row.taskId === task.id && row.attempt === (task.attempt ?? 0) && row.status !== "declined" && (row.status !== "requested" && row.status !== "approved" || Date.now() < Date.parse(row.requestedAt) + COPY_APPROVAL_MS));
    if (previous !== undefined) {
      if (ownCopy(authority, previous) && previous.base === request.base && previous.destination === request.destination && previous.reason === request.reason && previous.setup === request.setup && previous.estimatedBytes === request.estimatedBytes && JSON.stringify(previous.scope) === JSON.stringify(request.scope))
        return previous;
      throw new WorktreeError("copy-already-requested", "this task attempt already has a copy request");
    }
    if (pathExists(destination))
      throw new WorktreeError("copy-destination-exists", "choose an unused copy destination");
    const id = randomUUID5();
    prepareCopyDirectories(dir, destination, stagePath(dir, id));
    return writeCopy(dir, {
      ...request,
      id,
      teamId,
      attempt: task.attempt ?? 0,
      source: root,
      memberId: authority.seat.memberId,
      memberName: authority.seat.memberName,
      writerSession: authority.session,
      projectId: authority.seat.projectId,
      availableAtRequest: String(availableBytes(dir)),
      requestedAt: new Date().toISOString(),
      status: "requested"
    });
  });
}
function changeCopy(authority, id, operation) {
  const dir = copyDirectory(authority.seat.projectRoot);
  return withCopyLock(dir, () => {
    const records = readCopies(dir);
    const record = records.find((row) => row.id === id && ownCopy(authority, row));
    if (record === undefined || record.source !== authority.seat.projectRoot) {
      throw new WorktreeError("copy-unknown", "no accessible copy request has this id");
    }
    const path = copyPath(dir, record.destination);
    const stage = stagePath(dir, record.id);
    prepareCopyDirectories(dir, path, stage);
    return operation({ authority, record, records, dir, path, stage });
  });
}
function checkCapacity(copy) {
  const available = availableBytes(copy.dir);
  if (available - reservedBytes(copy.records, copy.record.id) < BigInt(copy.record.estimatedBytes)) {
    throw new WorktreeError("copy-insufficient-space", "available bytes after other copy reservations are below this request's estimate");
  }
  return String(available);
}
function decideCopy(copy, approved, reason) {
  const { authority, record, dir, path } = copy;
  requireGrantCaptain(authority, record);
  if (!approved) {
    if (record.status === "declined")
      return record;
    if (record.status !== "requested" && record.status !== "approved")
      throw new WorktreeError("copy-state", "an allocated copy cannot be declined");
    const { decisionReason: _previousReason, ...pending } = record;
    return writeCopy(dir, {
      ...pending,
      status: "declined",
      captainSession: authority.session,
      decidedAt: new Date().toISOString(),
      ...reason === undefined ? {} : { decisionReason: reason }
    });
  }
  if (["creating", "ready", "integrated", "disposed"].includes(record.status))
    return record;
  if (record.status !== "requested" && record.status !== "approved")
    throw new WorktreeError("copy-state", "only a pending request can be approved");
  checkFresh(record);
  checkCopyAssignment(authority, record);
  checkSource(record.source, record.base);
  if (pathExists(path) || copy.records.some((row) => row.id !== record.id && row.destination === record.destination && !["declined", "disposed", "requested"].includes(row.status) && (row.status !== "approved" || Date.now() < Date.parse(row.requestedAt) + COPY_APPROVAL_MS))) {
    throw new WorktreeError("copy-destination-exists", "this destination is already allocated or reserved");
  }
  if (record.status === "approved")
    return record;
  return writeCopy(dir, {
    ...record,
    status: "approved",
    captainSession: authority.session,
    decidedAt: new Date().toISOString(),
    availableAtApproval: checkCapacity(copy),
    ...reason === undefined ? {} : { decisionReason: reason }
  });
}
function requireWriter(authority, record) {
  if (authority.seat.seat !== "member" || !ownCopy(authority, record)) {
    throw new WorktreeError("copy-forbidden", "only the assigned writer can allocate or submit this copy");
  }
  checkCopyAssignment(authority, record);
}
function checkCheckout(record, path) {
  if (directoryId(path) !== record.rootId || independentGitId(record.source, path) !== record.gitId) {
    throw new WorktreeError("copy-path-changed", "the recorded checkout or Git directory was replaced");
  }
}
function allocateCopy(copy) {
  const { authority, record, dir, path, stage } = copy;
  requireWriter(authority, record);
  if (record.status === "ready") {
    checkCheckout(record, path);
    return record;
  }
  if (record.status !== "approved" && record.status !== "creating" || !record.captainSession || !record.decidedAt) {
    throw new WorktreeError("copy-approval-required", "the project captain must approve this request first");
  }
  let preparing = record;
  if (record.status === "approved") {
    checkFresh(record);
    checkCapacity(copy);
    checkSource(record.source, record.base);
    if (pathExists(path) || pathExists(stage))
      throw new WorktreeError("copy-destination-exists", "the checkout or staging path is already occupied");
    mkdirSync5(stage, { mode: 448 });
    preparing = writeCopy(dir, { ...record, status: "creating", rootId: directoryId(stage) });
    createCopy(record.source, stage, record.base);
    preparing = writeCopy(dir, { ...preparing, gitId: independentGitId(record.source, stage), allocatedBytes: String(allocatedCopyBytes(stage)) });
  }
  if (preparing.gitId === undefined) {
    throw new WorktreeError("copy-incomplete", "the interrupted staging copy is retained for recovery; no second allocation was made");
  }
  checkCopyAssignment(authority, preparing);
  if (!pathExists(path)) {
    checkCheckout(preparing, stage);
    renameSync5(stage, path);
  }
  checkCheckout(preparing, path);
  authority.identity.bindCheckout({ projectRoot: record.source, checkoutRoot: path, memberId: record.memberId });
  return writeCopy(dir, { ...preparing, status: "ready" });
}

// packages/mpd-worktree-plugin/src/copy-verification.ts
import { lstatSync as lstatSync9, readdirSync as readdirSync4, readFileSync as readFileSync6 } from "node:fs";
import { join as join10 } from "node:path";
var RECORD_ID = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,199}$/;
function readProof(dir, id) {
  const path = join10(dir, `${id}.json`);
  if (!pathExists(path) || !lstatSync9(path).isFile()) {
    throw new WorktreeError("copy-verification", "the verification record must exist as a regular file");
  }
  return objectOf(JSON.parse(readFileSync6(path, "utf8")));
}
function verifyCopyCandidate(root, copy, id) {
  if (!RECORD_ID.test(id) || copy.candidate === undefined || copy.submittedAt === undefined) {
    throw new WorktreeError("copy-verification", "submit a candidate and provide its verification record id");
  }
  const dir = join10(root, ".mpd", "verify", "records");
  if (!pathExists(dir))
    throw new WorktreeError("copy-verification", "the project has no recorded verification");
  directoryId(dir);
  const record = readProof(dir, id);
  const binding = `git-copy:${copy.id}:${copy.candidate}`;
  const gates = Array.isArray(record.gateEvidence) ? record.gateEvidence.map(objectOf) : [];
  if (record.version !== 1 || record.recordId !== id || record.workspace !== root || record.taskId !== copy.taskId || record.writerId !== copy.writerSession || typeof record.verifierId !== "string" || !record.verifierId || record.verifierId === copy.writerSession || record.verdict !== "PASS" || objectOf(record.basis).kind !== "blind" || typeof record.loopId !== "string" || !record.loopId || typeof record.createdAt !== "string" || !(Date.parse(record.createdAt) >= Date.parse(copy.submittedAt)) || !Array.isArray(record.sources) || !record.sources.length || !gates.some((gate) => gate.exit === 0 && typeof gate.evidenceId === "string" && gate.evidenceId !== "") || !Array.isArray(record.notes) || !record.notes.includes(binding)) {
    throw new WorktreeError("copy-verification", `an independent PASS after submission must name the assigned writer, task and ${binding}`);
  }
  const loopId = record.loopId;
  if (!RECORD_ID.test(loopId))
    throw new WorktreeError("copy-verification", "invalid verification loop ID");
  const loops = join10(root, ".mpd", "verify", "loops");
  directoryId(loops);
  const loop = readProof(loops, loopId);
  if (loop.version !== 1 || loop.loopId !== loopId || loop.workspace !== root || loop.taskId !== copy.taskId || objectOf(loop.writer).id !== copy.writerSession || objectOf(loop.verifier).id !== record.verifierId || objectOf(loop.writer).kind !== "delegate") {
    throw new WorktreeError("copy-verification", "the verification loop must bind the project, task, writer and independent verifier");
  }
  for (const file of readdirSync4(dir)) {
    const otherId = file.slice(0, -5);
    if (!file.endsWith(".json") || otherId === id || !RECORD_ID.test(otherId))
      continue;
    const other = readProof(dir, otherId);
    if (other.loopId === record.loopId && other.verdict === "FAIL" && typeof other.createdAt === "string" && Date.parse(other.createdAt) >= Date.parse(record.createdAt)) {
      throw new WorktreeError("copy-verification", "the verification loop has a later FAIL");
    }
  }
}

// packages/mpd-worktree-plugin/src/copy-integration.ts
function submitCopy(copy, commit) {
  const { authority, record, dir, path } = copy;
  requireWriter(authority, record);
  if (record.status !== "ready")
    throw new WorktreeError("copy-state", "only a ready copy can submit a candidate");
  checkCheckout(record, path);
  if (record.candidate === commit)
    return record;
  pinCandidate(path, record.base, commit, record.scope);
  return writeCopy(dir, { ...record, candidate: commit, submittedAt: new Date().toISOString() });
}
function mergeCopy(copy, into, verification, protectedBranches) {
  const { authority, record, dir, path } = copy;
  requireCaptain(authority);
  if (record.status === "integrated" && record.integrationBranch === into && record.verifiedRecord === verification) {
    return { merged: true, conflicts: [], record };
  }
  if (record.status !== "ready" || record.candidate === undefined) {
    throw new WorktreeError("copy-state", "only a ready copy with a submitted candidate can integrate");
  }
  if (!isValidBranch(record.source, into) || protectedBranches.includes(into)) {
    throw new WorktreeError("copy-integration-branch", "use the repository's unprotected integration branch");
  }
  checkCheckout(record, path);
  verifyCopyCandidate(record.source, record, verification);
  const result = integrateCandidate(record.source, path, record.candidate, into);
  return { ...result, record: result.merged ? writeCopy(dir, {
    ...record,
    status: "integrated",
    verifiedRecord: verification,
    integrationBranch: into
  }) : record };
}
function checkWriterFinished(copy) {
  const team = copy.authority.teams.get(copy.record.source, copy.record.teamId);
  const task = team?.tasks.find((row) => row.id === copy.record.taskId);
  if (task === undefined || !["completed", "failed", "cancelled"].includes(task.status)) {
    throw new WorktreeError("copy-writer-active", "close the original board assignment before disposing of the copy");
  }
}
function disposeCopy(copy) {
  const { authority, record, dir, path, stage } = copy;
  requireCaptain(authority);
  if (record.status === "disposed")
    return record;
  if (record.status !== "integrated" && record.status !== "disposing" || !record.integrationBranch || !record.candidate) {
    throw new WorktreeError("copy-state", "successful integration must precede disposal");
  }
  checkWriterFinished(copy);
  let disposing = record;
  if (record.status === "integrated") {
    checkCheckout(record, path);
    checkDisposable(record.source, path, record.candidate, record.integrationBranch);
    if (pathExists(stage))
      throw new WorktreeError("copy-path-changed", "the cleanup quarantine is occupied");
    disposing = writeCopy(dir, {
      ...record,
      status: "disposing",
      releasedBytes: String(allocatedCopyBytes(path)),
      freeBeforeDisposal: String(availableBytes(dir))
    });
  }
  if (pathExists(path)) {
    checkCheckout(disposing, path);
    checkDisposable(record.source, path, record.candidate, record.integrationBranch);
    if (pathExists(stage))
      throw new WorktreeError("copy-path-changed", "the cleanup quarantine is occupied");
    authority.identity.unbindCheckout({ projectRoot: record.source, checkoutRoot: path, memberId: record.memberId });
    renameSync6(path, stage);
  }
  if (pathExists(stage)) {
    checkCheckout(disposing, stage);
    checkDisposable(record.source, stage, record.candidate, record.integrationBranch);
    allocatedCopyBytes(stage);
    rmSync2(stage, { recursive: true });
  }
  return writeCopy(dir, { ...disposing, status: "disposed", freeAfterDisposal: String(availableBytes(dir)) });
}

// packages/mpd-worktree-plugin/src/copy-tool.ts
var COPY_TOOL_NAME = "mpd_worktree_copy";
var ACTIONS = ["request", "list", "approve", "decline", "create", "submit", "integrate", "dispose"];
function text(args, key) {
  const value = args[key];
  if (typeof value !== "string" || !value.trim() || value.length > 4096 || value.includes("\x00")) {
    throw new WorktreeError("copy-arguments", `provide a valid ${key}`);
  }
  return value.trim();
}
function parseRequest(args) {
  const scope = args.scope;
  const estimatedBytes = args.estimatedBytes;
  if (typeof estimatedBytes !== "number" || !Number.isSafeInteger(estimatedBytes) || estimatedBytes <= 0 || !Array.isArray(scope) || !scope.length || scope.length > 64 || !scope.every((path) => typeof path === "string" && path.length > 0 && path.length <= 1024 && !/^[\/\\]|[\0\\]/.test(path) && !path.split("/").includes("..") && !path.startsWith(".mpd/"))) {
    throw new WorktreeError("copy-arguments", "provide a positive estimatedBytes value and project-relative scope entries");
  }
  return {
    taskId: text(args, "taskId"),
    source: text(args, "source"),
    base: text(args, "base"),
    destination: text(args, "destination"),
    reason: text(args, "reason"),
    setup: text(args, "setup"),
    scope,
    estimatedBytes
  };
}
function viewCopy(record) {
  return { ...record, path: copyPath(copyDirectory(record.source), record.destination) };
}
function copyTool(ctx, dsh, protectedBranches) {
  return {
    name: COPY_TOOL_NAME,
    description: "Request and manage one independent local Git copy for an assigned task. The project captain approves or declines the durable request. Its owner creates and submits, then the captain integrates an independently verified exact commit and disposes of a clean, fully integrated copy. A linked worktree is the default.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        action: { type: "string", enum: [...ACTIONS] },
        id: { type: "string", description: "Request ID for approve, decline, create, submit, integrate or dispose; optional on list to show only that request." },
        taskId: { type: "string", description: "request: the writer's active board task ID." },
        source: { type: "string", description: "request: canonical project checkout or '.' relative to that checkout." },
        base: { type: "string", description: "request: full object ID of the committed source base." },
        destination: { type: "string", description: "request: a unique lowercase name under project .mpd/copies/checkouts." },
        scope: { type: "array", items: { type: "string" }, description: "request: a subset of the exact write scopes on the active task." },
        reason: { type: "string", description: "request: why a linked worktree is unsuitable. Decline/approve: optional decision note." },
        setup: { type: "string", description: "request: known build and setup needs in the estimate. Identify any needed dirty or untracked inputs for separate authorization." },
        estimatedBytes: { type: "integer", minimum: 1, description: "request: estimated peak bytes for objects, checkout, temporary packs and known setup/build data." },
        commit: { type: "string", description: "submit: full commit object ID in the registered copy." },
        verification: { type: "string", description: "integrate: independent mpd_verify_record PASS id for this request and submitted SHA." },
        into: { type: "string", description: "integrate: currently checked-out unprotected integration branch in the project." }
      },
      required: ["action"]
    },
    output: {
      render: (_args, value) => textBlock(JSON.stringify(value, null, 2))
    },
    execute: (raw, exec) => {
      const authority = authorizeCopy(ctx, dsh.workspaceRoot(exec), exec);
      const args = objectOf(raw);
      const action = args.action;
      if (action === "list") {
        const id = args.id === undefined ? undefined : text(args, "id");
        return { copies: listCopies(authority).filter((record) => id === undefined || record.id === id).map(viewCopy) };
      }
      if (action === "request")
        return viewCopy(requestCopy(authority, parseRequest(args)));
      return changeCopy(authority, text(args, "id"), (copy) => {
        switch (action) {
          case "approve":
          case "decline":
            return viewCopy(decideCopy(copy, action === "approve", args.reason === undefined ? undefined : text(args, "reason")));
          case "create":
            return viewCopy(allocateCopy(copy));
          case "submit":
            return viewCopy(submitCopy(copy, text(args, "commit")));
          case "integrate": {
            const result = mergeCopy(copy, text(args, "into"), text(args, "verification"), protectedBranches);
            return { ...result, record: viewCopy(result.record) };
          }
          case "dispose":
            return viewCopy(disposeCopy(copy));
          default:
            throw new WorktreeError("copy-arguments", "choose a supported copy action");
        }
      });
    }
  };
}

// packages/mpd-worktree-plugin/src/index.ts
var name = "mpd-worktree";
var inject = dshSeamInject(DSH_SEAM_TOOLS);
var LOG_ROW = "mpd-worktree";
var WORKTREE_SERVICE = "mpdWorktree";
var TOOL_NAMES = [
  "mpd_worktree_create",
  "mpd_worktree_list",
  "mpd_worktree_status",
  "mpd_worktree_merge",
  "mpd_worktree_remove",
  "mpd_worktree_adopt",
  COPY_TOOL_NAME
];
function messageOf2(error) {
  return error instanceof Error ? error.message : String(error);
}
function apply(ctx, config = {}) {
  const dsh = resolveDshAdapter(ctx);
  const resolved = effectiveConfig(ctx, config);
  const log = (line) => {
    try {
      dsh.rowLog(LOG_ROW, line);
    } catch {}
  };
  if (!resolved.enabled) {
    log("[mpd-worktree] disabled by config (worktree.enabled=false): no tools and no mpdWorktree service");
    return;
  }
  const rootOf = (exec) => {
    try {
      return dsh.workspaceRoot(exec);
    } catch {
      return process.cwd();
    }
  };
  const depsFor = (exec) => ({ root: rootOf(exec), config: resolved, log });
  const register = (definition) => {
    try {
      dsh.registerTool(definition);
    } catch (error) {
      log(`[mpd-worktree] tool "${definition.name}" not registered: ` + messageOf2(error));
    }
  };
  register({
    name: "mpd_worktree_create",
    description: "Create a git worktree for an agent under <workspace>/.mpd/worktrees on a new branch (default agent/<name>). " + "The path MUST stay inside the workspace (D2: a member's sandbox fence is the parent workspace). " + "Refuses an existing path, a registered name, a branch that already exists and a protected branch name " + "(worktree.protectedBranches).",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Worktree name: [a-z0-9][a-z0-9._-]{0,79}; also the directory segment." },
        teamId: { type: "string", description: "Optional team id; with member it forms the record key <teamId>/<member>." },
        member: { type: "string", description: "Optional member name; with teamId it forms the record key <teamId>/<member>." },
        base: { type: "string", description: "Base ref/SHA; default is the row config's base, then the main checkout's HEAD." },
        branch: { type: "string", description: "Branch to create; default <branchPrefix><name>." },
        repo: { type: "string", description: "Repository directory; default the row config's repo, then the workspace root." }
      },
      required: ["name"]
    },
    execute: (args, exec) => createWorktree(depsFor(exec), args)
  });
  register({
    name: "mpd_worktree_list",
    description: "List the worktrees this row recorded, joined with `git worktree list --porcelain`: name, path, branch, repo, " + "exists, dirty, ahead/behind against the main checkout's current branch, and merged.",
    parameters: { type: "object", properties: {} },
    execute: (_args, exec) => listWorktrees(depsFor(exec))
  });
  register({
    name: "mpd_worktree_status",
    description: "The same enriched record as mpd_worktree_list, for ONE recorded worktree; an unknown name is a refusal listing the known ones.",
    parameters: {
      type: "object",
      properties: { name: { type: "string", description: "The recorded worktree name or its key." } },
      required: ["name"]
    },
    execute: (args, exec) => worktreeStatus(depsFor(exec), args?.name)
  });
  register({
    name: "mpd_worktree_merge",
    description: "Merge a worktree branch into the main checkout's CURRENT branch with `git merge --no-ff`. Refuses a detached or " + "tracked-dirty main checkout, a target that is not checked out there, and a protected branch without force:true. " + "A conflict aborts the merge and returns { merged:false, conflicts }, changing nothing.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "The recorded worktree name or its key." },
        into: { type: "string", description: "Target branch; default the main checkout's current branch (it must already be checked out there)." },
        force: { type: "boolean", description: "Merge into a protected branch deliberately (worktree.protectedBranches)." }
      },
      required: ["name"]
    },
    execute: (args, exec) => mergeWorktree(depsFor(exec), args)
  });
  register({
    name: "mpd_worktree_remove",
    description: "Remove a recorded worktree directory and delete its branch. Refuses a dirty or unmerged worktree without force:true. " + "A missing directory is pruned (not an error); the record is marked removed.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "The recorded worktree name or its key." },
        force: { type: "boolean", description: "Discard uncommitted changes and unmerged commits." }
      },
      required: ["name"]
    },
    execute: (args, exec) => removeWorktree(depsFor(exec), args)
  });
  register({
    name: "mpd_worktree_adopt",
    description: "Record the present identity of one legacy linked team worktree for later automatic retirement. " + "Use only after the operator explicitly confirms the exact key, checkout path and branch. This call keeps the checkout and branch.",
    parameters: {
      type: "object",
      properties: {
        key: { type: "string", description: "Exact recorded team/member key, preserving spelling and case." },
        path: { type: "string", description: "Exact absolute checkout path confirmed by the operator." },
        branch: { type: "string", description: "Exact checked-out branch confirmed by the operator." }
      },
      required: ["key", "path", "branch"],
      additionalProperties: false
    },
    execute: (args, exec) => adoptWorktree(depsFor(exec), args)
  });
  register(copyTool(ctx, dsh, resolved.protectedBranches));
  try {
    const service = createWorktreeService({ rootOf, config: resolved, log });
    const provide = ctx?.provide;
    if (typeof provide === "function")
      provide(WORKTREE_SERVICE, service);
    else
      log("[mpd-worktree] ctx.provide is unavailable: the mpdWorktree service was NOT published (tools still work)");
  } catch (error) {
    log("[mpd-worktree] publishing the mpdWorktree service failed: " + messageOf2(error));
  }
  log(`[mpd-worktree] ready: ${TOOL_NAMES.join(", ")}; state <workspace>/.mpd/worktrees/index.json`);
}
export {
  WORKTREE_SERVICE,
  apply,
  inject,
  name
};
