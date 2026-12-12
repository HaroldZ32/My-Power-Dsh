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
var DSH_SEAM_COMMANDS = "commands";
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

// packages/mpd-cellwork-plugin/src/state.ts
import { appendFileSync, existsSync, mkdirSync as mkdirSync2, readFileSync, readdirSync, renameSync as renameSync2, statSync as statSync2, unlinkSync, writeFileSync } from "node:fs";
import { dirname as dirname2, join as join2 } from "node:path";
var CELLWORK_STATE_VERSION = 1;
var CELLWORK_ROOT_SEGMENTS = [".mpd", "cellwork"];
var CELL_STATE_FILE = "state.json";
var CELL_JOURNAL_FILE = "journal.jsonl";
var CELL_REQUIREMENTS_FILE = "requirements.md";
var CELL_SPLIT_DIR = "split";
var CELL_CONTRACTS_DIR = "contracts";
var CELL_HANDOFF_DIR = "handoff";
var CELL_PHASES = ["requirements", "split", "executing", "stopped"];
var CELL_MEMBER_MODES = ["member", "verifier", "checkpoint", "subcaptain"];
function cellworkRoot(workspace) {
  return join2(workspace, ...CELLWORK_ROOT_SEGMENTS);
}
function cellDir(workspace, cellId) {
  return join2(cellworkRoot(workspace), cellId);
}
function statePath(workspace, cellId) {
  return join2(cellDir(workspace, cellId), CELL_STATE_FILE);
}
function journalPath(workspace, cellId) {
  return join2(cellDir(workspace, cellId), CELL_JOURNAL_FILE);
}
function requirementsPath(workspace, cellId) {
  return join2(cellDir(workspace, cellId), CELL_REQUIREMENTS_FILE);
}
function splitPath(workspace, cellId, revision) {
  return join2(cellDir(workspace, cellId), CELL_SPLIT_DIR, String(revision) + ".json");
}
function refusedSplitPath(workspace, cellId, revision) {
  return join2(cellDir(workspace, cellId), CELL_SPLIT_DIR, String(revision) + ".refused.json");
}
function contractPath(workspace, cellId, taskKey) {
  return join2(cellDir(workspace, cellId), CELL_CONTRACTS_DIR, taskKey + ".md");
}
function handoffPath(workspace, cellId, member, ordinal) {
  return join2(cellDir(workspace, cellId), CELL_HANDOFF_DIR, member + "-" + String(ordinal) + ".md");
}
function cellIdAt(now) {
  return "cell-" + now.toISOString().replace(/[-:.]/g, "");
}
function freeCellId(workspace, now) {
  let instant = now.getTime();
  for (let attempt = 0;attempt < 1000; attempt++) {
    const candidate = cellIdAt(new Date(instant));
    if (!existsSync(cellDir(workspace, candidate)))
      return candidate;
    instant += 1;
  }
  return cellIdAt(new Date(now.getTime())) + "-" + Math.random().toString(36).slice(2, 8);
}
function newCellState(input) {
  const stamp = input.now.toISOString();
  return {
    version: CELLWORK_STATE_VERSION,
    cellId: input.cellId,
    phase: "requirements",
    archived: false,
    objective: input.objective,
    createdAt: stamp,
    updatedAt: stamp,
    captainSessionId: input.captainSessionId,
    depth: input.depth ?? 0,
    parentCellId: input.parentCellId ?? null,
    teamId: "",
    planningTeamId: "",
    parentTeamId: "",
    subcellIds: [],
    requirementsRevision: 0,
    splitRevision: null,
    splitTaskId: "",
    activatedRevision: null,
    activatedTasks: {},
    activatedLoops: {},
    activationInFlight: null,
    mintedTeamId: "",
    cancelledTasks: {},
    splitStale: false,
    startedAt: "",
    stopReason: "",
    members: {},
    checkpoints: [],
    journalCursor: 0
  };
}
function listCellIds(workspace) {
  const root = cellworkRoot(workspace);
  if (!existsSync(root))
    return [];
  try {
    return readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory() && entry.name.startsWith("cell-")).map((entry) => entry.name).sort();
  } catch {
    return [];
  }
}
function readCell(workspace, cellId) {
  const path = statePath(workspace, cellId);
  if (!existsSync(path))
    return { ok: false, reason: "missing", path, detail: "no state file at this path" };
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    return { ok: false, reason: "unreadable", path, detail: errorText(error) };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { ok: false, reason: "corrupt", path, detail: "not valid JSON: " + errorText(error) };
  }
  const declaredVersion = isRecord2(parsed) ? parsed.version : undefined;
  if (typeof declaredVersion === "number" && declaredVersion !== CELLWORK_STATE_VERSION) {
    return {
      ok: false,
      reason: "version",
      path,
      detail: "state version " + String(declaredVersion) + " is not the version this build reads (" + String(CELLWORK_STATE_VERSION) + ")"
    };
  }
  const state = normalizeCellState(parsed);
  if (state === null)
    return { ok: false, reason: "corrupt", path, detail: "the record does not have the shape of a cell state" };
  return { ok: true, state, path };
}
function writeCell(workspace, state) {
  const dir = cellDir(workspace, state.cellId);
  for (const sub of ["", CELL_SPLIT_DIR, CELL_CONTRACTS_DIR, CELL_HANDOFF_DIR]) {
    mkdirSync2(sub === "" ? dir : join2(dir, sub), { recursive: true });
  }
  const stamped = { ...state, version: CELLWORK_STATE_VERSION, updatedAt: new Date().toISOString() };
  atomicWriteText(statePath(workspace, state.cellId), JSON.stringify(stamped, null, 2) + `
`);
  return stamped;
}
var journalCursors = new Map;
function journalSize(path) {
  try {
    return statSync2(path).size;
  } catch {
    return 0;
  }
}
function appendJournal(workspace, cellId, entry, now) {
  const path = journalPath(workspace, cellId);
  const line = JSON.stringify({ at: now.toISOString(), ...entry }) + `
`;
  try {
    mkdirSync2(dirname2(path), { recursive: true });
    const before = journalSize(path);
    appendFileSync(path, line, "utf8");
    const after = journalSize(path);
    const cached = journalCursors.get(path);
    const lineBytes = Buffer.byteLength(line, "utf8");
    if (cached !== undefined && cached.size === before && after === before + lineBytes) {
      const lines2 = cached.lines + (cached.endsWithNewline ? 1 : 0);
      journalCursors.set(path, { size: after, lines: lines2, endsWithNewline: true });
      return lines2;
    }
    const text = readFileSync(path, "utf8");
    const lines = text.split(`
`).filter((row) => row.trim() !== "").length;
    journalCursors.set(path, { size: after, lines, endsWithNewline: text.endsWith(`
`) });
    return lines;
  } catch {
    return 0;
  }
}
var LIVE_CELL_TEAM_PHASES = ["staged", "active", "idle"];
var KNOWN_TEAM_PHASES = [...LIVE_CELL_TEAM_PHASES, "ended", "archived"];
function isTerminalTeamRecord(record) {
  if ("endedAt" in record && record.endedAt !== undefined)
    return true;
  const phase = "phase" in record && typeof record.phase === "string" && record.phase !== "" ? record.phase : "active";
  if (!KNOWN_TEAM_PHASES.includes(phase))
    return false;
  return !LIVE_CELL_TEAM_PHASES.includes(phase);
}
function teamRecordOf(deps, teamId) {
  if (teamId === "")
    return;
  let record;
  try {
    record = deps.recordFor?.(teamId);
  } catch {
    record = undefined;
  }
  if (record === undefined) {
    try {
      record = deps.teams?.get?.(deps.workspace, teamId);
    } catch {
      record = undefined;
    }
  }
  return typeof record === "object" && record !== null && !Array.isArray(record) ? record : undefined;
}
function teamTaskRows(record) {
  if (record === undefined || !Array.isArray(record.tasks))
    return [];
  return record.tasks.filter((row) => typeof row === "object" && row !== null);
}
function holdsActivatedTask(record, activatedIds) {
  if (activatedIds.size === 0)
    return true;
  return teamTaskRows(record).some((task) => typeof task.id === "string" && activatedIds.has(task.id));
}
function resolveCellTeam(deps) {
  const recorded = typeof deps.cell.teamId === "string" ? deps.cell.teamId : "";
  const minted = typeof deps.cell.mintedTeamId === "string" ? deps.cell.mintedTeamId : "";
  const planning = typeof deps.cell.planningTeamId === "string" ? deps.cell.planningTeamId : "";
  const activatedIds = new Set(Object.values(deps.cell.activatedTasks ?? {}).filter((id) => typeof id === "string" && id !== ""));
  const mintedRecord = minted === "" ? undefined : teamRecordOf(deps, minted);
  const recordedRecord = teamRecordOf(deps, recorded);
  const recordedTerminal = recordedRecord !== undefined && isTerminalTeamRecord(recordedRecord);
  let planeId = "";
  let planeRecord;
  let chosen;
  if (minted !== "")
    chosen = { id: minted, record: mintedRecord, source: "minted" };
  if (chosen === undefined && recordedRecord !== undefined && !recordedTerminal && holdsActivatedTask(recordedRecord, activatedIds)) {
    chosen = { id: recorded, record: recordedRecord, source: "state.teamId" };
  }
  const recordedRejected = recordedRecord !== undefined && chosen === undefined;
  if (chosen === undefined) {
    let answer;
    try {
      answer = deps.teams?.active?.(deps.workspace, deps.cell.captainSessionId);
    } catch {
      answer = undefined;
    }
    if (typeof answer === "object" && answer !== null && !Array.isArray(answer)) {
      const plane = answer;
      planeId = typeof plane.teamId === "string" ? plane.teamId : "";
      planeRecord = Array.isArray(plane.tasks) ? plane : teamRecordOf(deps, planeId);
    }
    if (planeId !== "" && planeRecord !== undefined && !isTerminalTeamRecord(planeRecord) && holdsActivatedTask(planeRecord, activatedIds)) {
      chosen = { id: planeId, record: planeRecord, source: "plane" };
    }
  }
  if (chosen === undefined && activatedIds.size > 0) {
    let rows;
    try {
      rows = deps.teams?.list?.(deps.workspace);
    } catch {
      rows = undefined;
    }
    let best;
    let bestCount = 0;
    for (const row of Array.isArray(rows) ? rows : []) {
      if (typeof row !== "object" || row === null || Array.isArray(row))
        continue;
      const record = row;
      const id = typeof record.teamId === "string" ? record.teamId : "";
      if (id === "" || id === recorded && recordedRejected)
        continue;
      if (isTerminalTeamRecord(record))
        continue;
      const count = teamTaskRows(record).filter((task) => typeof task.id === "string" && activatedIds.has(task.id)).length;
      if (count > bestCount) {
        best = { id, record };
        bestCount = count;
      }
    }
    if (best !== undefined)
      chosen = { id: best.id, record: best.record, source: "activated-tasks" };
  }
  if (chosen === undefined && planning !== "" && planning !== recorded) {
    const planningRecord = teamRecordOf(deps, planning);
    if (planningRecord !== undefined && !isTerminalTeamRecord(planningRecord) && holdsActivatedTask(planningRecord, activatedIds))
      chosen = { id: planning, record: planningRecord, source: "planningTeamId" };
  }
  const resolvedId = chosen?.id ?? "";
  const disagreement = resolvedId !== "" && recorded !== "" && resolvedId !== recorded || planeId !== "" && recorded !== "" && planeId !== recorded;
  let note;
  if (disagreement) {
    note = "the cell record names team " + JSON.stringify(recorded) + " while the " + (chosen?.source ?? "none") + " resolution names " + JSON.stringify(resolvedId === "" ? planeId : resolvedId) + (resolvedId === "" ? " (no team could be verified)" : " — the " + (chosen?.source ?? "none") + " board is reported");
    if (recordedRejected)
      note += recordedTerminal ? "; the recorded team is TERMINAL (an `endedAt` stamp or a non-live phase), so it is never a landing target" : "; the recorded team's board holds none of this cell's activated tasks (" + [...activatedIds].join(", ") + ")";
  } else if (recordedRejected && chosen === undefined) {
    note = recordedTerminal ? "the cell record names team " + JSON.stringify(recorded) + " which is TERMINAL (an `endedAt` stamp or a terminal phase), so it is never a landing target, and no live team could be verified — no board is reported" : "the cell record names team " + JSON.stringify(recorded) + " whose board holds none of this cell's activated tasks (" + [...activatedIds].join(", ") + "), and no live team holds them — no board is reported";
  }
  return {
    teamId: resolvedId,
    ...chosen?.record === undefined ? {} : { record: chosen.record },
    resolution: chosen?.source ?? "none",
    recordedTeamId: recorded,
    recordedTerminal,
    planningTeamId: planning,
    planeTeamId: planeId,
    disagreement,
    ...note === undefined ? {} : { note }
  };
}
function readActiveCell(workspace) {
  for (const cellId of listCellIds(workspace)) {
    const read = readCell(workspace, cellId);
    if (!read.ok) {
      return read;
    }
    if (read.state.phase !== "stopped")
      return { ok: true, cell: { state: read.state, dir: cellDir(workspace, cellId) } };
  }
  return { ok: true, cell: null };
}
function recordTransition(workspace, next, entry, now) {
  const lines = appendJournal(workspace, next.cellId, entry, now);
  const stamped = { ...next, journalCursor: lines > 0 ? lines : next.journalCursor };
  return writeCell(workspace, stamped);
}
function atomicWriteText(file, text) {
  const tmp = join2(dirname2(file), "." + file.split("/").pop() + ".tmp-" + String(process.pid) + "-" + String(tempCounter++));
  mkdirSync2(dirname2(file), { recursive: true });
  try {
    writeFileSync(tmp, text, "utf8");
    renameSync2(tmp, file);
  } catch (error) {
    try {
      unlinkSync(tmp);
    } catch {}
    throw error;
  }
}
var tempCounter = 0;
function isRecord2(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function errorText(error) {
  return error instanceof Error ? error.message : String(error);
}
function textField(value) {
  return typeof value === "string" && value !== "" ? value : undefined;
}
function normalizeMember(name, raw) {
  if (!isRecord2(raw))
    return null;
  const mode = CELL_MEMBER_MODES.find((candidate) => candidate === raw.mode) ?? "member";
  return {
    name: textField(raw.name) ?? name,
    role: typeof raw.role === "string" ? raw.role : "",
    sessionId: typeof raw.sessionId === "string" ? raw.sessionId : "",
    executorRef: typeof raw.executorRef === "string" ? raw.executorRef : "",
    mode,
    handoffReady: raw.handoffReady === true,
    handoffs: typeof raw.handoffs === "number" ? raw.handoffs : 0,
    ...raw.fenced === true ? { fenced: true } : {},
    ...typeof raw.fencedReason === "string" ? { fencedReason: raw.fencedReason } : {},
    ...textField(raw.checkpointSince) === undefined ? {} : { checkpointSince: raw.checkpointSince },
    ...typeof raw.barrierFailures === "number" && Number.isFinite(raw.barrierFailures) && raw.barrierFailures > 0 ? { barrierFailures: Math.floor(raw.barrierFailures) } : {},
    joinedAt: typeof raw.joinedAt === "string" ? raw.joinedAt : "",
    ...raw.adopted === true ? { adopted: true } : {},
    ...raw.grown === true ? { grown: true } : {}
  };
}
function stringMap(value) {
  const kept = {};
  if (!isRecord2(value))
    return kept;
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string")
      kept[key] = entry;
  }
  return kept;
}
function normalizeCellState(raw) {
  if (!isRecord2(raw))
    return null;
  const cellId = textField(raw.cellId);
  const phase = CELL_PHASES.find((candidate) => candidate === raw.phase);
  const captainSessionId = textField(raw.captainSessionId);
  if (cellId === undefined || phase === undefined || captainSessionId === undefined)
    return null;
  if (typeof raw.version !== "number")
    return null;
  const members = {};
  if (isRecord2(raw.members)) {
    for (const [name, value] of Object.entries(raw.members)) {
      const member = normalizeMember(name, value);
      if (member !== null)
        members[name] = member;
    }
  }
  const checkpoints = Array.isArray(raw.checkpoints) ? raw.checkpoints.filter(isRecord2).map((entry) => ({
    sessionId: typeof entry.sessionId === "string" ? entry.sessionId : "",
    at: typeof entry.at === "string" ? entry.at : "",
    usedTokens: typeof entry.usedTokens === "number" ? entry.usedTokens : null,
    contextWindow: typeof entry.contextWindow === "number" ? entry.contextWindow : null,
    turn: typeof entry.turn === "number" ? entry.turn : 0
  })) : [];
  return {
    version: CELLWORK_STATE_VERSION,
    cellId,
    phase,
    archived: raw.archived === true,
    objective: typeof raw.objective === "string" ? raw.objective : "",
    ...typeof raw.mandateRunId === "string" && raw.mandateRunId !== "" ? { mandateRunId: raw.mandateRunId } : {},
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
    captainSessionId,
    depth: typeof raw.depth === "number" ? raw.depth : 0,
    parentCellId: typeof raw.parentCellId === "string" ? raw.parentCellId : null,
    teamId: typeof raw.teamId === "string" ? raw.teamId : "",
    planningTeamId: typeof raw.planningTeamId === "string" ? raw.planningTeamId : "",
    parentTeamId: typeof raw.parentTeamId === "string" ? raw.parentTeamId : "",
    subcellIds: Array.isArray(raw.subcellIds) ? raw.subcellIds.map(String) : [],
    requirementsRevision: typeof raw.requirementsRevision === "number" ? raw.requirementsRevision : 0,
    ...typeof raw.requirementsBaseHash === "string" ? { requirementsBaseHash: raw.requirementsBaseHash } : {},
    ...typeof raw.requirementsUpdateHash === "string" ? { requirementsUpdateHash: raw.requirementsUpdateHash } : {},
    splitRevision: typeof raw.splitRevision === "number" ? raw.splitRevision : null,
    splitTaskId: typeof raw.splitTaskId === "string" ? raw.splitTaskId : "",
    activatedRevision: typeof raw.activatedRevision === "number" ? raw.activatedRevision : null,
    activatedTasks: stringMap(raw.activatedTasks),
    activatedLoops: stringMap(raw.activatedLoops),
    activationInFlight: typeof raw.activationInFlight === "number" ? raw.activationInFlight : null,
    mintedTeamId: typeof raw.mintedTeamId === "string" ? raw.mintedTeamId : "",
    cancelledTasks: stringMap(raw.cancelledTasks),
    splitStale: raw.splitStale === true,
    startedAt: typeof raw.startedAt === "string" ? raw.startedAt : "",
    stopReason: typeof raw.stopReason === "string" ? raw.stopReason : "",
    members,
    checkpoints,
    journalCursor: typeof raw.journalCursor === "number" ? raw.journalCursor : 0
  };
}

// packages/mpd-cellwork-plugin/src/caller.ts
function sessionIdOf(agent) {
  const handle = typeof agent === "object" && agent !== null ? agent : undefined;
  if (handle === undefined)
    return "";
  const session = typeof handle.session === "object" && handle.session !== null ? handle.session : undefined;
  for (const candidate of [session?.id, handle.sessionId, handle.id]) {
    if (typeof candidate === "string" && candidate !== "")
      return candidate;
  }
  return "";
}
function callerContext(dsh, exec, deps = {}) {
  const sessionId = sessionIdOf(exec?.agent);
  let workspace = "";
  try {
    const checkout = dsh.workspaceRoot(exec);
    workspace = deps.teams?.()?.stateWorkspace?.(checkout, sessionId) ?? checkout;
  } catch {
    workspace = "";
  }
  if (workspace === "")
    return { workspace, sessionId, member: "", seat: undefined, cell: null, refusal: null };
  const scan = liveTree(workspace);
  if (scan.refusal !== null)
    return { workspace, sessionId, member: "", seat: undefined, cell: null, refusal: scan.refusal };
  if (scan.cells.length === 0)
    return { workspace, sessionId, member: "", seat: undefined, cell: null, refusal: null };
  const ordered = [...scan.cells].sort((left, right) => right.depth - left.depth || compareIds(right.state.cellId, left.state.cellId));
  for (const candidate of ordered) {
    const held = seatIn(candidate.state, workspace, sessionId, deps);
    if (held !== undefined) {
      const state = held.adopt === undefined || deps.adopt === false ? { state: candidate.state } : adoptSeat(workspace, candidate.state, held.adopt);
      return { workspace, sessionId, member: held.member, seat: held.seat, cell: state.state, refusal: null, ...state.failure === undefined ? {} : { adoptionFailure: state.failure } };
    }
  }
  const oldest = [...scan.cells].sort((left, right) => compareIds(left.state.cellId, right.state.cellId))[0];
  return { workspace, sessionId, member: "", seat: undefined, cell: oldest.state, refusal: null };
}
function liveTree(workspace) {
  const live = [];
  for (const cellId of listCellIds(workspace)) {
    const read = readCell(workspace, cellId);
    if (!read.ok)
      return { cells: [], refusal: read };
    if (read.state.phase !== "stopped")
      live.push(read.state);
  }
  const byId = new Map(live.map((cell) => [cell.cellId, cell]));
  return { cells: live.map((cell) => ({ state: cell, depth: depthOf(cell, byId) })), refusal: null };
}
function depthOf(cell, live) {
  let depth = 0;
  let cursor = cell.parentCellId;
  const seen = new Set([cell.cellId]);
  while (cursor !== null && cursor !== "" && !seen.has(cursor)) {
    seen.add(cursor);
    const parent = live.get(cursor);
    if (parent === undefined)
      break;
    depth += 1;
    cursor = parent.parentCellId;
  }
  return depth;
}
function compareIds(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}
function seatIn(cell, workspace, sessionId, deps) {
  if (sessionId === "")
    return;
  if (sessionId === cell.captainSessionId)
    return { member: "captain", seat: { cellId: cell.cellId, name: "captain", mode: "captain" } };
  const board = resolveCellTeam({ workspace, cell, teams: deps.teams?.() });
  const rawRecord = board.record;
  const record = typeof rawRecord === "object" && rawRecord !== null ? rawRecord : undefined;
  const rows = record !== undefined && Array.isArray(record.members) ? record.members.filter((row) => typeof row === "object" && row !== null) : [];
  const planeFence = (name) => {
    const row = rows.find((candidate) => candidate.name === name || typeof candidate.id === "string" && candidate.id === name);
    if (row === undefined)
      return;
    return row.mode === "checkpoint" || row.fenced === true ? "checkpoint" : undefined;
  };
  for (const member of Object.values(cell.members)) {
    if (member.sessionId === sessionId)
      return { member: member.name, seat: { cellId: cell.cellId, name: member.name, mode: memberMode(planeFence(member.name) ?? member.mode) } };
  }
  if (record === undefined)
    return;
  for (const row of rows) {
    if (row.executorRef !== sessionId)
      continue;
    const name = typeof row.name === "string" && row.name !== "" ? row.name : "member";
    const known = cell.members[name];
    return {
      member: name,
      seat: { cellId: cell.cellId, name, mode: memberMode(planeFence(name) ?? known?.mode) },
      ...known === undefined ? { adopt: adoptedSeat(name, row, sessionId) } : {}
    };
  }
  return;
}
function adoptedSeat(name, row, sessionId) {
  return {
    name,
    role: typeof row.role === "string" ? row.role : "",
    sessionId,
    executorRef: sessionId,
    mode: "member",
    handoffReady: false,
    handoffs: 0,
    joinedAt: new Date().toISOString(),
    adopted: true
  };
}
function adoptSeat(workspace, cell, row) {
  const fresh = readCell(workspace, cell.cellId);
  if (!fresh.ok)
    return { state: withMember(cell, row), failure: { kind: "read", detail: "the cell record at " + fresh.path + " could not be read (" + fresh.detail + ")" } };
  if (fresh.state.members[row.name] !== undefined)
    return { state: fresh.state };
  const next = withMember(fresh.state, row);
  try {
    const written = writeCell(workspace, next);
    const lines = appendJournal(workspace, cell.cellId, { event: "member-adopted", member: row.name, role: row.role, sessionId: row.sessionId }, new Date);
    return { state: lines > 0 ? { ...written, journalCursor: lines } : written };
  } catch (error) {
    return { state: next, failure: { kind: "write", detail: "writing " + statePath(workspace, cell.cellId) + " failed (" + (error instanceof Error ? error.message : String(error)) + ")" } };
  }
}
function withMember(cell, row) {
  return { ...cell, members: { ...cell.members, [row.name]: row } };
}
function memberMode(mode) {
  return mode ?? "member";
}

// packages/mpd-cellwork-plugin/src/config.ts
var DEFAULT_CELLWORK_CONFIG = {
  depthMax: 3,
  checkpointRatio: 0.5,
  windowFraction: 0.25,
  fixedOverheadTokens: 32000,
  fixedOverheadByRoute: {},
  toolSchemaChars: 0,
  contractGates: [],
  outputReserveTokens: 8192,
  compactionHeadroomTokens: 65536,
  compactionRetries: 3,
  idleBarrierDelayMs: 200,
  checkpointPendingMaxMs: 900000,
  asciiCharsPerToken: 3,
  cjkCharsPerToken: 1,
  windowOverride: null,
  seatsMaxPerRole: 8,
  seatsMax: 32,
  consultMax: 32,
  planningAnalysts: 2,
  delegateMaxTasks: 32,
  reconMaxQuestions: 16
};
var CELLWORK_CONFIG_PREFIX = "cellwork.";
var KNOB_RULES = {
  depthMax: { integer: true, min: 1, max: 8 },
  checkpointRatio: { integer: false, min: 0.01, max: 1 },
  windowFraction: { integer: false, min: 0.01, max: 1 },
  fixedOverheadTokens: { integer: true, min: 0, max: 1e7 },
  toolSchemaChars: { integer: true, min: 0, max: 1e8 },
  outputReserveTokens: { integer: true, min: 0, max: 1e6 },
  compactionHeadroomTokens: { integer: true, min: 0, max: 1e7 },
  compactionRetries: { integer: true, min: 1, max: 10 },
  checkpointPendingMaxMs: { integer: true, min: 0, max: 86400000 },
  idleBarrierDelayMs: { integer: true, min: 0, max: 1e4 },
  asciiCharsPerToken: { integer: false, min: 0.5, max: 16 },
  cjkCharsPerToken: { integer: false, min: 0.5, max: 16 },
  seatsMaxPerRole: { integer: true, min: 1, max: 32 },
  seatsMax: { integer: true, min: 1, max: 64 },
  consultMax: { integer: true, min: 1, max: 256 },
  planningAnalysts: { integer: true, min: 0, max: 8 },
  delegateMaxTasks: { integer: true, min: 1, max: 64 },
  reconMaxQuestions: { integer: true, min: 1, max: 64 }
};
var KNOB_PATHS = {
  seatsMaxPerRole: "seats.maxPerRole",
  seatsMax: "seats.max",
  planningAnalysts: "planning.analysts",
  delegateMaxTasks: "delegate.maxTasks",
  reconMaxQuestions: "recon.maxQuestions"
};
function readRowPath(row, path) {
  let current = row;
  for (const segment of path.split(".")) {
    if (typeof current !== "object" || current === null || Array.isArray(current))
      return;
    current = current[segment];
  }
  return current;
}
function numberKnob(key, row, readFile, warn) {
  const fallback = DEFAULT_CELLWORK_CONFIG[key];
  if (typeof fallback !== "number") {
    throw new Error("cellwork config: " + String(key) + " has no numeric default");
  }
  const rule = KNOB_RULES[String(key)];
  if (rule === undefined)
    throw new Error("cellwork config: no rule for " + String(key));
  const path = KNOB_PATHS[String(key)] ?? String(key);
  const declared = readFile(CELLWORK_CONFIG_PREFIX + path) ?? readRowPath(row, path) ?? row[path];
  if (declared === undefined || declared === null)
    return fallback;
  if (typeof declared !== "number" || !Number.isFinite(declared)) {
    warn("[mpd-cellwork] " + CELLWORK_CONFIG_PREFIX + path + " = " + JSON.stringify(declared) + " is not a finite number; using the default " + String(fallback));
    return fallback;
  }
  if (rule.integer && !Number.isInteger(declared)) {
    warn("[mpd-cellwork] " + CELLWORK_CONFIG_PREFIX + path + " = " + String(declared) + " must be a whole number; using the default " + String(fallback));
    return fallback;
  }
  if (declared < rule.min || declared > rule.max) {
    warn("[mpd-cellwork] " + CELLWORK_CONFIG_PREFIX + path + " = " + String(declared) + " is outside [" + String(rule.min) + ", " + String(rule.max) + "]; using the default " + String(fallback));
    return fallback;
  }
  return declared;
}
function liveNumericKnob(key, cached, readFile, warn) {
  const path = KNOB_PATHS[String(key)] ?? String(key);
  return numberKnob(key, { [path]: cached[key] }, readFile, warn);
}
function overheadMapKnob(row, readFile, warn) {
  const declared = readFile(CELLWORK_CONFIG_PREFIX + "fixedOverheadByRoute") ?? row.fixedOverheadByRoute;
  if (typeof declared !== "object" || declared === null || Array.isArray(declared))
    return {};
  const accepted = {};
  for (const [route, value] of Object.entries(declared)) {
    if (route.trim() !== "" && typeof value === "number" && Number.isInteger(value) && value >= 0) {
      accepted[route.trim()] = value;
    } else {
      warn("[mpd-cellwork] " + CELLWORK_CONFIG_PREFIX + "fixedOverheadByRoute[" + JSON.stringify(route) + "] = " + JSON.stringify(value) + " is not a non-negative whole token count; it is ignored");
    }
  }
  return accepted;
}
function gateListKnob(row, readFile, warn) {
  const declared = readFile(CELLWORK_CONFIG_PREFIX + "contractGates") ?? row.contractGates;
  if (declared === undefined || declared === null)
    return [];
  if (!Array.isArray(declared)) {
    warn("[mpd-cellwork] " + CELLWORK_CONFIG_PREFIX + "contractGates = " + JSON.stringify(declared) + " is not an array of commands; the frozen contracts will name the repository's own gates instead");
    return [];
  }
  return declared.filter((entry) => typeof entry === "string" && entry.trim() !== "").map((entry) => entry.trim());
}
function resolveCellworkConfig(rowConfig, readFile, warn) {
  const row = typeof rowConfig === "object" && rowConfig !== null && !Array.isArray(rowConfig) ? rowConfig : {};
  const declaredOverride = readFile(CELLWORK_CONFIG_PREFIX + "windowOverride") ?? row.windowOverride;
  let windowOverride = null;
  if (declaredOverride !== undefined && declaredOverride !== null) {
    if (typeof declaredOverride === "number" && Number.isInteger(declaredOverride) && declaredOverride > 0) {
      windowOverride = declaredOverride;
    } else {
      warn("[mpd-cellwork] " + CELLWORK_CONFIG_PREFIX + "windowOverride = " + JSON.stringify(declaredOverride) + " is not a positive whole number; no route will be certified from an override");
    }
  }
  return {
    depthMax: numberKnob("depthMax", row, readFile, warn),
    checkpointRatio: numberKnob("checkpointRatio", row, readFile, warn),
    windowFraction: numberKnob("windowFraction", row, readFile, warn),
    fixedOverheadTokens: numberKnob("fixedOverheadTokens", row, readFile, warn),
    fixedOverheadByRoute: overheadMapKnob(row, readFile, warn),
    toolSchemaChars: numberKnob("toolSchemaChars", row, readFile, warn),
    contractGates: gateListKnob(row, readFile, warn),
    outputReserveTokens: numberKnob("outputReserveTokens", row, readFile, warn),
    compactionHeadroomTokens: numberKnob("compactionHeadroomTokens", row, readFile, warn),
    compactionRetries: numberKnob("compactionRetries", row, readFile, warn),
    idleBarrierDelayMs: numberKnob("idleBarrierDelayMs", row, readFile, warn),
    checkpointPendingMaxMs: numberKnob("checkpointPendingMaxMs", row, readFile, warn),
    asciiCharsPerToken: numberKnob("asciiCharsPerToken", row, readFile, warn),
    cjkCharsPerToken: numberKnob("cjkCharsPerToken", row, readFile, warn),
    windowOverride,
    seatsMaxPerRole: numberKnob("seatsMaxPerRole", row, readFile, warn),
    seatsMax: numberKnob("seatsMax", row, readFile, warn),
    consultMax: numberKnob("consultMax", row, readFile, warn),
    planningAnalysts: numberKnob("planningAnalysts", row, readFile, warn),
    delegateMaxTasks: numberKnob("delegateMaxTasks", row, readFile, warn),
    reconMaxQuestions: numberKnob("reconMaxQuestions", row, readFile, warn)
  };
}

// packages/mpd-cellwork-plugin/src/guard.ts
var CAPTAIN_TOOL_PREFIXES = ["cellwork_", "agent_teams_", "mpd_memory_"];
var CAPTAIN_TOOL_NAMES = ["ask_user_question", "todo_write", "mpd_verify_open"];
var CAPTAIN_FORBIDDEN_NAMES = ["cellwork_handoff", "cellwork_delegate", "cellwork_consult"];
var VERIFIER_DENY_TOOLS = [
  "write",
  "edit",
  "mpd_hashline_edit",
  "mcp__ast_grep__rewrite",
  "mcp__ast_grep__scan",
  "mcp__lsp__rename_symbol",
  "mcp__lsp__rename_symbol_strict",
  "mpd_role_spawn_async",
  "mpd_role_consult",
  "cellwork_delegate",
  "cellwork_consult"
];
var CHECKPOINT_ALLOW_TOOLS = ["cellwork_handoff", "cellwork_context", "cellwork_status"];
var PLANNER_READABLE_PREFIXES = [".mpd/", "docs/", "evidence/", "agent-references/"];
var PLANNER_READABLE_ROOT_FILES = [
  "AGENTS.md",
  "AGENT.md",
  "CLAUDE.md",
  "README.md",
  "README.zh-CN.md",
  "CHANGELOG.md"
];
var PLANNER_INSTRUCTION_BASENAMES = ["AGENT.md", "AGENTS.md", "CLAUDE.md"];
var PLANNER_LICENSE_PATTERN = /^LICENSE.*\.md$/i;
var PLANNER_RECON_TOOLS = ["read", "grep", "glob"];
var VERIFIER_NO_DELEGATION = ["mpd_role_spawn", "mpd_role_spawn_async", "mpd_role_consult", "mpd_workmate_spawn", "cellwork_delegate", "cellwork_consult"];
var PLANNER_SEAT_NAME = "cell-planner";
var SUBCAPTAIN_FORBIDDEN_NAMES = ["cellwork_start", "cellwork_stop"];
var SUBCAPTAIN_TOOL_NAMES = ["cellwork_subteam", "cellwork_activate", "cellwork_dispatch", "cellwork_supervise", "cellwork_delegate", "cellwork_consult"];
function isCaptainAllowed(toolName) {
  if (CAPTAIN_FORBIDDEN_NAMES.includes(toolName))
    return false;
  if (CAPTAIN_TOOL_NAMES.includes(toolName))
    return true;
  return CAPTAIN_TOOL_PREFIXES.some((prefix) => toolName.startsWith(prefix));
}
function isSubcaptainAllowed(toolName) {
  if (SUBCAPTAIN_FORBIDDEN_NAMES.includes(toolName))
    return false;
  if (SUBCAPTAIN_TOOL_NAMES.includes(toolName))
    return true;
  return isCaptainAllowed(toolName);
}
function captainRefusal(toolName) {
  return "cellwork: `" + toolName + "` is refused — while a cell is running the CAPTAIN DISPATCHES ONLY " + "(user clause 1): it edits no file, runs no shell, does no reconnaissance and verifies nothing. " + "Allowed here: `cellwork_*` except `cellwork_handoff`, `cellwork_delegate` and `cellwork_consult` " + "(`cellwork_status`, `cellwork_start`, " + "`cellwork_dispatch`, `cellwork_supervise`, `cellwork_activate`, `cellwork_send`, `cellwork_inbox`), " + "`agent_teams_*` (`agent_teams_plan`, `agent_teams_task`, `agent_teams_dispatch`, `agent_teams_mail`), " + "`mpd_verify_open` (opening a loop only — binding, evidence and verdict stay refused), " + "`ask_user_question`, `todo_write` and `mpd_memory_*`. Put the work on the team: stage or extend it " + "with `agent_teams_plan`, then DISPATCH WITH `cellwork_dispatch` — owner-only, and a busy or absent " + "owner is REPORTED and the task left pending, never substituted. (`agent_teams_dispatch` stays allowed " + "but it is NOT the verb for this board: it is OWNER-ONLY by default, and only the explicit " + 'mode:"roster" asks for the positional fallback, which can hand review work to its own writer.) ' + "Background side-work is a MEMBER's or a SUBCAPTAIN's call: they run " + "`cellwork_delegate` and collect with `cellwork_consult`. " + "Relay the planner's questions with `ask_user_question`. To leave the mode and get " + "every tool back, call `cellwork_stop`.";
}
function verifierRefusal(toolName) {
  return "cellwork: `" + toolName + "` is refused — this session is a VERIFIER of the cell, so it never " + "fixes what it judges. Read the frozen contract and the documentation (not the implementation), run " + "the gates, then record the verdict with `mpd_verify_record` (a PASS needs the documents it cites " + "and its gate evidence ids); reading, `bash`, `grep`, `glob` and `mpd_verify_*` stay available. A " + "FAIL bounces the work back to its writer as a repair task, and only a RECORDED FAIL makes " + "implementation reading legitimate, for diagnosis.";
}
function verifierDelegationRefusal(toolName) {
  return "cellwork: `" + toolName + "` is refused — this session is a VERIFIER of the cell, and A VERIFIER " + "NEVER DELEGATES: the verdict is the seat's OWN work, so handing the question to another agent would " + "put its report inside a judgement you sign. Reading, `bash`, `grep`, `glob`, the gates and the five " + "`mpd_verify_*` calls stay available — read the frozen contract and the documentation (never the " + "implementation), run the gates, and record the verdict with `mpd_verify_record` (a PASS needs the " + "documents it cites and its gate evidence ids). If the evidence to judge is not there, a FAIL bounces " + "the work back to its writer as a repair task: that is the channel, not a consult.";
}
function checkpointRefusal(toolName) {
  return "cellwork: `" + toolName + "` is refused — this session reached its CONTEXT CHECKPOINT, so the " + "work stops at this boundary. Call `cellwork_handoff` now with the task, the current state, the " + "decisions (and why), the artifacts, the verified facts, the open questions and the single next " + "step, then END YOUR TURN. The plugin compacts this agent's context and promotes it (or reseeds it " + "from that handoff), so anything you did not write down is lost. `cellwork_send` and " + "`cellwork_inbox` are refused here too, so a structured `question` cannot be asked or answered at a " + "checkpoint — the handoff's OPEN QUESTIONS are the channel. `cellwork_status` and " + "`cellwork_context` stay readable meanwhile.";
}
function subcaptainRefusal(toolName) {
  return "cellwork: `" + toolName + "` is refused — this session is a SUBCAPTAIN of the cell: it builds and " + "dispatches the next-level team under the SAME rules as the captain, so it dispatches rather than works, " + "and it never edits a file, runs a shell, does reconnaissance or verifies. Allowed here: `cellwork_*` " + "except `cellwork_handoff`, `cellwork_start` and `cellwork_stop` (stage the sub-cell with " + "`cellwork_subteam`, materialise an accepted split with `cellwork_activate`, dispatch with " + "`cellwork_dispatch` and sweep with `cellwork_supervise`), `agent_teams_*`, `ask_user_question`, " + "`todo_write` and `mpd_memory_*`. Only the CAPTAIN opens or closes a cell: if this cell needs that, " + "send the request with `cellwork_send` and end your turn.";
}
function plannerRefusal(toolName, target) {
  return "cellwork: `" + toolName + "` on " + target + " is refused — this session is the CELL PLANNER, so" + " its reconnaissance is DELEGATED, never run itself: its context has to carry the interview and the" + " requirements document, and a source tree spent here is context the interview then lacks. Two" + ' read-only routes, both one-shot: `cellwork_recon` {role:"Explorer"|"Researcher", task} — its' + " report comes straight back, and the roster places the child one level below you as a leaf, so it is" + " never refused by the host's nesting default — or `mpd_role_spawn` with a read-only roster role" + " (Explorer, Researcher, Architect) when the cellwork tool is not mounted. The band stays open to" + " you: `.mpd/**`, `docs/**`," + " `evidence/**`, `agent-references/**`; any `AGENT.md`, `AGENTS.md` or `CLAUDE.md` at any depth, inside" + " this workspace or outside its root; and at the workspace root only `README.md`, `README.zh-CN.md`," + " `CHANGELOG.md` and `LICENSE*.md`.";
}
function plannerReadablePath(workspaceRoot, raw) {
  const posix = String(raw ?? "").replace(/\\/g, "/");
  if (posix === "")
    return false;
  if (isPlannerInstructionFile(posix))
    return true;
  const root = workspaceRoot.replace(/\\/g, "/").replace(/\/+$/, "");
  const absolute = posix.startsWith("/") || /^[a-zA-Z]:[\\/]/.test(posix);
  let rel;
  if (!absolute)
    rel = posix.startsWith("./") ? posix.slice(2) : posix;
  else if (root !== "" && posix.startsWith(root + "/"))
    rel = posix.slice(root.length + 1);
  if (rel === undefined || rel === "")
    return false;
  if (rel.split("/").includes(".."))
    return false;
  const inBand = PLANNER_READABLE_PREFIXES.some((prefix) => rel.startsWith(prefix) || rel === prefix.replace(/\/$/, ""));
  if (inBand)
    return true;
  if (PLANNER_READABLE_ROOT_FILES.includes(rel))
    return true;
  return rel.indexOf("/") === -1 && PLANNER_LICENSE_PATTERN.test(rel);
}
function isPlannerInstructionFile(path) {
  const base = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
  if (base === "")
    return false;
  return PLANNER_INSTRUCTION_BASENAMES.some((name) => name.toLowerCase() === base);
}
var PLANNER_PATH_ARG_KEYS = ["file_path", "path", "filePath", "target"];
function plannerTargetPath(args) {
  for (const key of PLANNER_PATH_ARG_KEYS) {
    const value = args?.[key];
    if (typeof value === "string" && value !== "")
      return value;
  }
  return;
}
function isPlannerSeat(seat) {
  return seat.name.trim().toLowerCase() === PLANNER_SEAT_NAME;
}
function cellworkGuardDecision(seat, toolName, call) {
  if (seat === undefined)
    return;
  if (toolName === "")
    return;
  if (seat.mode === "captain")
    return isCaptainAllowed(toolName) ? undefined : captainRefusal(toolName);
  if (seat.mode === "verifier") {
    if (VERIFIER_DENY_TOOLS.includes(toolName) && !VERIFIER_NO_DELEGATION.includes(toolName))
      return verifierRefusal(toolName);
    if (VERIFIER_NO_DELEGATION.includes(toolName))
      return verifierDelegationRefusal(toolName);
    return;
  }
  if (seat.mode === "checkpoint")
    return CHECKPOINT_ALLOW_TOOLS.includes(toolName) ? undefined : checkpointRefusal(toolName);
  if (seat.mode === "subcaptain")
    return isSubcaptainAllowed(toolName) ? undefined : subcaptainRefusal(toolName);
  if (seat.mode === "member" && isPlannerSeat(seat)) {
    if (!PLANNER_RECON_TOOLS.includes(toolName))
      return;
    const raw = plannerTargetPath(call?.args);
    if (raw === undefined)
      return plannerRefusal(toolName, "(no path argument — a bare call searches the whole workspace)");
    if (plannerReadablePath(call?.workspaceRoot ?? "", raw))
      return;
    return plannerRefusal(toolName, JSON.stringify(raw));
  }
  return;
}
function installCellworkGuard(dsh, options) {
  try {
    if (dsh.capabilities().toolsGuard !== true) {
      options.warn("[mpd-cellwork] the harness exposes no tools.guard seam — the captain/verifier/checkpoint guard is NOT installed; the mode still records and its tools still refuse, but the dispatch fence is absent");
      return { installed: false, reason: "no-guard-seam" };
    }
    const dispose = dsh.guardTool((exec) => {
      try {
        const toolName = String(exec?.name ?? "");
        const seat = options.seatOf(exec);
        return cellworkGuardDecision(seat, toolName, {
          args: exec?.arguments,
          workspaceRoot: pathBandRootOf(dsh, seat, toolName, exec)
        });
      } catch {
        return;
      }
    });
    return { installed: true, ...typeof dispose === "function" ? { dispose } : {} };
  } catch (error) {
    options.warn("[mpd-cellwork] installing the guard failed (" + (error instanceof Error ? error.message : String(error)) + ")");
    return { installed: false, reason: "install-failed" };
  }
}
function pathBandRootOf(dsh, seat, toolName, exec) {
  if (seat === undefined || seat.mode !== "member" || !isPlannerSeat(seat) || !PLANNER_RECON_TOOLS.includes(toolName))
    return "";
  try {
    return dsh.workspaceRoot(exec);
  } catch {
    return "";
  }
}

// packages/mpd-cellwork-plugin/src/prompts.ts
var CELLWORK_USAGE = "usage: /cellwork <objective> — starts cell-work for that objective: a dedicated " + "planner runs a Socratic requirements interview through you, the requirements are split into tasks whose " + "context cost the plugin MEASURES against the executing model's own window, and the team works, hands off, " + "compacts and promotes itself. `/cellwork` is the only way to start the mode.";
var PLANNER_RECON_LINES = [
  "",
  "RECONNAISSANCE IS DELEGATED, NEVER RUN BY YOU: do not `read`, `grep` or `glob` the project's source",
  "yourself — the cellwork guard refuses exactly that (its refusal names the two routes below), and with",
  "reason. Your context is spent on the interview and the requirements document: a source tree read here is",
  "context the interview then lacks, while the REPORT you actually need is a hundred lines, not ten thousand.",
  "",
  "THE ROUTES, all one-shot and READ-ONLY unless stated, and you consume the report rather than deriving it:",
  '1. `cellwork_recon` {role:"Explorer"|"Researcher", task} — the in-cell route. Its report comes straight',
  "   back to you and is journaled, and the roster places the child one level below you as a leaf, so the",
  "   host's nesting default never refuses it. `Explorer` finds the file and the code; `Researcher` collects",
  "   evidence.",
  "   BATCH: pass `questions:[q1, q2, …]` (1..8) instead of `task` and they run CONCURRENTLY — the call",
  "   returns when all are settled, one report per question, so an interview's fact-finding costs one call.",
  "2. `cellwork_delegate` {tasks:[{role, task, context?}, …]} — BACKGROUND, a BATCH at once (the per-call",
  "   bound is `cellwork.delegate.maxTasks`), ANY roster role",
  "   (writers included). It returns the `consultId`s immediately and the children keep working while you",
  '   do; settle them with `cellwork_consult {action:"list"|"wait"|"collect"|"cancel"}`. Use it when',
  "   the work is side-work you do not have to read before the next question.",
  '3. `mpd_role_spawn` {role:"Explorer"|"Researcher"|"Architect", task} — the roster route, for a',
  "   composition where the cellwork tools are not mounted. Same discipline: ONE bounded question, one report.",
  "",
  "THE BAND YOU MAY READ YOURSELF: `.mpd/**` (the cell record, the requirements file, the contracts),",
  "`docs/**`, `evidence/**`, `agent-references/**`; any `AGENT.md`, `AGENTS.md` or `CLAUDE.md` at any depth,",
  "inside this workspace or outside its root; and at the workspace root `README.md`, `README.zh-CN.md`,",
  "`CHANGELOG.md` and `LICENSE*.md`.",
  ""
];
function activationDirective(input) {
  const state = input.state;
  const dir = cellDir(input.workspace, state.cellId);
  return [
    "[mpd-cellwork] CELLWORK MODE IS ACTIVE — cell " + state.cellId,
    "",
    "The user started cell-work for this objective:",
    "  " + state.objective,
    "",
    "You are the CAPTAIN of this cell. From now on you DISPATCH ONLY: you do not edit files, run a shell,",
    "do reconnaissance or verify work. That is not advice — the cellwork guard refuses every other tool at",
    "the dispatch boundary with a message that names what you may call instead. Stage the work on the team,",
    "relay questions, and record what you learn with `mpd_memory_*`.",
    "",
    "PHASES (v1):",
    "1. requirements — `cellwork_start` stages the planner, the splitter and the analysis lanes",
    "   (`cell-analyst-1 … K`, `cellwork.planning.analysts`), one task each; the split waits for the",
    "   interview AND every analysis lane. The planner runs the Socratic interview: it mails you ONE question",
    "   at a time, you put it to the user with",
    "   `ask_user_question`, and you mail the answer straight back. You author nothing and you answer nothing",
    "   yourself.",
    "2. split — when the requirements document is finalized, the splitter submits the task graph. The plugin",
    "   MEASURES every task (declared input bytes, the model's own window) and REFUSES an over-budget split",
    "   with a per-task breakdown that says what to cut. Nothing is guessed from a literal window.",
    "3. executing — `cellwork_activate` materialises the accepted split on the LIVE team record, writes one",
    "   frozen contract per code task and opens one verification loop per code task BEFORE dispatch. Dispatch",
    "   with `cellwork_dispatch`; ONLY the declared owner is paired, and a busy owner is reported, never",
    "   substituted.",
    "4. supervise — on every wake-up call `cellwork_status` / `cellwork_supervise`. A requirements change goes",
    "   to the planner, which bumps the revision and marks the current split STALE; the splitter re-submits.",
    "5. stop — `cellwork_stop` archives the cell and gives every tool back. Nothing is deleted.",
    "",
    "YOUR TOOLS IN THIS MODE: `cellwork_*` except `cellwork_handoff`, `cellwork_delegate` and",
    "`cellwork_consult` (background delegation is a MEMBER's or a SUBCAPTAIN's call, not yours),",
    "`agent_teams_*`, `ask_user_question`,",
    "`todo_write`, `mpd_memory_*`. Everything else is refused, and `cellwork_stop` is how you leave.",
    "",
    "STATE ON DISK (this is the record, not a suggestion): " + dir,
    "  " + CELL_STATE_FILE + " · " + CELL_JOURNAL_FILE + " · " + CELL_REQUIREMENTS_FILE,
    "",
    "FIRST STEP: call `cellwork_start` now, then wait for the planner's first question."
  ].join(`
`);
}

// packages/mpd-cellwork-plugin/src/open.ts
import { existsSync as existsSync2 } from "node:fs";
import { join as join3 } from "node:path";
function mandateArtifact(workspace, mandate) {
  const runId = mandate.trim();
  if (runId === "")
    return { refusal: "cellwork_open: `mandate` names no run id — omit it, or pass the autoproject run whose escalation.json should authorise this cell" };
  if (runId.includes("/") || runId.includes("\\") || runId === "." || runId === "..") {
    return { refusal: "cellwork_open: `mandate` " + JSON.stringify(mandate) + " is not a run id — it must be ONE path segment under .mpd/autoproject" };
  }
  const path = join3(workspace, ".mpd", "autoproject", runId, "escalation.json");
  return existsSync2(path) ? { path } : { refusal: "cellwork_open: no escalation artifact at " + path + " — a mandated cell is opened ONLY from a real autoproject escalation, so nothing was written" };
}
function openCell(input) {
  const objective = input.objective.trim();
  if (objective === "")
    return { ok: false, error: "cellwork_open: `objective` is required — it is the user's own words for what the cell must build" };
  if (input.captainSessionId === "")
    return { ok: false, error: "cellwork_open refused: the caller carries no session id, so no captain can be recorded — nothing was written" };
  const runId = input.mandate?.trim();
  if (runId !== undefined) {
    const mandate = mandateArtifact(input.workspace, runId);
    if ("refusal" in mandate)
      return { ok: false, error: mandate.refusal };
  }
  if (input.admission === undefined)
    return openAt(input, objective, runId);
  try {
    return input.admission.admitCell({ checkoutRoot: input.workspace, sessionId: input.captainSessionId }, (workspace) => openAt({ ...input, workspace }, objective, runId));
  } catch (error) {
    if (error instanceof Error)
      return { ok: false, error: error.message };
    throw error;
  }
}
function openAt(input, objective, runId) {
  const active = readActiveCell(input.workspace);
  if (!active.ok)
    return { ok: false, error: "cellwork_open refused: " + readFailureText(active), path: active.path };
  if (active.cell !== null) {
    const prior = active.cell.state;
    if ((runId !== undefined || input.admission !== undefined) && prior.mandateRunId === runId && prior.captainSessionId === input.captainSessionId && prior.objective === objective) {
      const outcome2 = openOutcome(input.workspace, prior);
      if (outcome2.needsDirective && input.submit !== undefined && input.submit(outcome2.directive) !== true) {
        return { ok: false, error: "cellwork could not resume " + prior.cellId + ": no live agent turn surface accepted the activation directive" };
      }
      return { ...outcome2, replayed: true };
    }
    return {
      ok: false,
      error: "cellwork_open refused: cell " + active.cell.state.cellId + " is still active in this workspace (phase " + active.cell.state.phase + ") — one cell at a time, and a second one would fight the first for the same team board. Read it with `cellwork_status`, finish it, or end it with `cellwork_stop` first."
    };
  }
  if (runId !== undefined) {
    for (const cellId of listCellIds(input.workspace)) {
      const previous = readCell(input.workspace, cellId);
      if (!previous.ok)
        return { ok: false, error: "cellwork_open refused: " + readFailureText(previous), path: previous.path };
      if (previous.state.mandateRunId === runId) {
        return { ok: false, error: "cellwork_open refused: mandate " + runId + " already opened archived cell " + cellId + ". Use a new escalation or `/cellwork` to start new work." };
      }
    }
  }
  const created = {
    ...newCellState({ cellId: freeCellId(input.workspace, input.now), objective, captainSessionId: input.captainSessionId, now: input.now }),
    ...runId === undefined ? {} : { mandateRunId: runId }
  };
  writeCell(input.workspace, created);
  recordTransition(input.workspace, created, { event: "start", phase: created.phase, objective, captainSessionId: created.captainSessionId }, input.now);
  const outcome = openOutcome(input.workspace, created);
  if (input.submit === undefined) {
    return outcome;
  }
  if (input.submit(outcome.directive) !== true) {
    recordTransition(input.workspace, { ...created, phase: "stopped", archived: true, stopReason: "no-live-turn-surface" }, { event: "stop", reason: "no-live-turn-surface", forced: false }, input.now);
    return { ok: false, error: "cellwork could not start: no live agent turn surface to submit the activation directive, so cell " + created.cellId + " was archived immediately and no mode is active" };
  }
  return outcome;
}
function openOutcome(workspace, state) {
  const needsDirective = state.phase === "requirements" && state.startedAt === "";
  return {
    ok: true,
    cellId: state.cellId,
    phase: state.phase,
    statePath: join3(workspace, ".mpd", "cellwork", state.cellId, "state.json"),
    directive: needsDirective ? activationDirective({ state, workspace }) : "Cell " + state.cellId + " is already running. Use `cellwork_status` to continue from its current phase.",
    needsDirective
  };
}
function readFailureText(failure) {
  return "the cell record at " + failure.path + " cannot be read (" + failure.reason + ": " + failure.detail + ") — nothing was changed; repair or archive that file first";
}

// packages/mpd-cellwork-plugin/src/worker-pressure-authority.ts
function recordOf(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value : undefined;
}
function recordsOf(value) {
  return Array.isArray(value) ? value.map(recordOf).filter((row) => row !== undefined) : [];
}
function writerBinding(deps, agent) {
  const { caller, board: raw } = deps.inspect(agent);
  const member = caller.cell?.members[caller.member];
  if (caller.cell === null || caller.seat?.mode !== "member" || member?.mode !== "member" || member.fenced === true || member.handoffReady || member.sessionId !== caller.sessionId)
    return;
  const board = recordOf(raw);
  if (typeof board?.teamId !== "string" || board.phase === "ended" || board.endedAt !== undefined)
    return;
  const row = recordsOf(board.members).find((candidate) => candidate.executorRef === caller.sessionId && candidate.name === caller.member);
  if (typeof row?.projectMemberId !== "string" || row.status === "failed" || row.fenced === true || row.mode === "checkpoint")
    return;
  const roles = recordOf(deps.ctx.get?.("mpdRoles", false));
  if (typeof row.role === "string" && typeof roles?.get === "function" && recordOf(roles.get(row.role))?.readonly === true)
    return;
  const service = recordOf(deps.ctx.get?.("mpdProjectIdentity", false));
  if (typeof service?.resolveSeat !== "function")
    return;
  const identity = recordOf(service.resolveSeat({ checkoutRoot: deps.dsh.workspaceRoot({ agent }), sessionId: caller.sessionId }));
  if (identity?.kind !== "member" || typeof identity.projectId !== "string" || identity.seat !== "member" || identity.teamId !== board.teamId || identity.memberId !== row.projectMemberId || identity.projectRoot !== caller.workspace)
    return;
  return { projectId: identity.projectId, workspace: caller.workspace, cellId: caller.cell.cellId, teamId: board.teamId, memberId: row.projectMemberId, sessionId: caller.sessionId, tasks: recordsOf(board.tasks) };
}
function writerTask(binding) {
  const { tasks, projectId, workspace, cellId, teamId, memberId, sessionId } = binding;
  const eligible = tasks.filter((task2) => (task2.status === "claimed" || task2.status === "in_progress") && task2.owner === sessionId && (task2.kind === "work" || task2.kind === "repair" || task2.kind === "integration") && Array.isArray(task2.writeScopes) && task2.writeScopes.length > 0 && Array.isArray(task2.blockedBy) && task2.blockedBy.every((id) => tasks.some((blocker) => blocker.id === id && (blocker.status === "completed" || blocker.status === "failed" || blocker.status === "cancelled"))));
  const task = eligible.length === 1 ? eligible[0] : undefined;
  if (typeof task?.id !== "string" || typeof task.attempt !== "number" || typeof task.revision !== "number")
    return;
  const attemptKey = JSON.stringify([projectId, cellId, teamId, memberId, sessionId, task.id, task.attempt]);
  return { key: `${attemptKey}:${task.revision}`, attemptKey, workspace, cellId, teamId, memberId, sessionId, taskId: task.id, attempt: task.attempt, revision: task.revision };
}

// packages/mpd-cellwork-plugin/src/project-helper.ts
function scopedPaths(checkout, value) {
  if (value === undefined)
    return [];
  if (!Array.isArray(value) || value.length > 12)
    throw new Error("helper scope needs up to 12 literal paths per mode");
  return [...new Set(value.map((path) => {
    const target = typeof path === "string" && path.length <= 180 ? helperTarget(checkout, path) : undefined;
    if (target === undefined)
      throw new Error("helper path is outside the assigned checkout");
    return target;
  }))];
}
function helperAssignment(deps, agent, caller) {
  if (caller.seat?.mode !== "member" || typeof agent !== "object" || agent === null)
    return;
  const service = recordOf(deps.ctx.get?.("mpdProjectIdentity", false));
  if (typeof service?.resolveSeat !== "function")
    return;
  const checkoutRoot = deps.dsh.workspaceRoot({ agent });
  const identity = recordOf(service.resolveSeat({ checkoutRoot, sessionId: caller.sessionId }));
  if (identity?.kind === "unbound")
    return;
  const binding = writerBinding(deps, agent);
  const active = binding === undefined ? undefined : writerTask(binding);
  if (active === undefined || binding === undefined || typeof identity?.checkoutRoot !== "string")
    throw new Error("a scoped helper requires this original worker's current writable assignment");
  const worktrees = recordOf(deps.ctx.get?.("mpdWorktree", false));
  const assigned = typeof worktrees?.cwdForMember === "function" ? worktrees.cwdForMember({ agent }, { teamId: active.teamId, member: caller.member }) : undefined;
  const assignedIdentity = typeof assigned === "string" && identity.checkoutRoot === identity.projectRoot ? recordOf(service.resolveSeat({ checkoutRoot: assigned, sessionId: caller.sessionId })) : undefined;
  const checkout = assignedIdentity !== undefined && assignedIdentity.projectId === identity.projectId && assignedIdentity.memberId === identity.memberId && typeof assignedIdentity.checkoutRoot === "string" ? assignedIdentity.checkoutRoot : identity.checkoutRoot;
  const scopes = binding.tasks.find((task) => task.id === active.taskId)?.writeScopes;
  return {
    owner: active.attemptKey,
    teamId: active.teamId,
    helperFiles: (raw) => {
      const scope = raw === undefined ? {} : recordOf(raw);
      if (scope === undefined || Object.keys(scope).some((key) => key !== "read" && key !== "write"))
        throw new Error("helper scope is {read?: paths, write?: paths}");
      const read = scopedPaths(checkout, scope.read);
      const write = scopedPaths(checkout, scope.write);
      if (write.some((target) => !Array.isArray(scopes) || !scopes.some((value) => {
        if (typeof value !== "string")
          return false;
        const parent = helperTarget(checkout, value.replace(/\/\*\*$/, ""));
        return parent !== undefined && (target === parent || (value.endsWith("/**") || value.endsWith("/")) && target.startsWith(`${parent}/`));
      })))
        throw new Error("helper write path exceeds this assignment's scope");
      return { checkout, read, write, current: () => {
        const fresh = writerBinding(deps, agent);
        return fresh !== undefined && writerTask(fresh)?.attemptKey === active.attemptKey;
      } };
    }
  };
}

// packages/mpd-cellwork-plugin/src/requirements.ts
import { createHash } from "node:crypto";
import { existsSync as existsSync3, readFileSync as readFileSync2 } from "node:fs";
var REQUIREMENT_SECTIONS = [
  { key: "goal", title: "Goal", aliases: ["goal", "objective", "aim"] },
  { key: "nonGoals", title: "Non-goals", aliases: ["non-goals", "non goals", "non-goal", "non goal"] },
  { key: "users", title: "Users / consumers", aliases: ["users", "users / consumers", "users and consumers", "consumers", "audience"] },
  { key: "constraints", title: "Constraints", aliases: ["constraints", "constraints and assumptions"] },
  { key: "acceptance", title: "Acceptance criteria", aliases: ["acceptance criteria", "acceptance", "definition of done", "done criteria"] },
  { key: "openQuestions", title: "Open questions", aliases: ["open questions", "open question", "questions", "unresolved questions"] }
];
function normalizeHeading(heading) {
  return heading.replace(/[*_`]/g, "").replace(/[:：]\s*$/, "").toLowerCase().replace(/\s+/g, " ").trim();
}
function parseSections(text) {
  const sections = new Map;
  const lines = text.split(`
`);
  const headings = [];
  for (let index = 0;index < lines.length; index += 1) {
    const match = /^(#{1,4})\s+(.+?)\s*$/.exec(lines[index]);
    if (match !== null)
      headings.push({ line: index, level: match[1].length, key: normalizeHeading(match[2]) });
  }
  for (let position = 0;position < headings.length; position += 1) {
    const heading = headings[position];
    const closing = headings.slice(position + 1).find((candidate) => candidate.level <= heading.level);
    const body = lines.slice(heading.line + 1, closing === undefined ? lines.length : closing.line).join(`
`).trim();
    if (!sections.has(heading.key))
      sections.set(heading.key, body);
  }
  return sections;
}
function headingSatisfies(heading, section) {
  for (const alias of section.aliases) {
    if (heading === alias)
      return true;
    if (heading.startsWith(alias) && /[ /(.-]/.test(heading.charAt(alias.length)))
      return true;
  }
  return false;
}
function validateRequirementsText(text) {
  const sections = parseSections(text);
  const readings = [];
  const missing = [];
  for (const section of REQUIREMENT_SECTIONS) {
    let matched;
    for (const heading of sections.keys()) {
      if (headingSatisfies(heading, section)) {
        matched = heading;
        break;
      }
    }
    const body = matched === undefined ? "" : sections.get(matched) ?? "";
    const chars = body.replace(/\s+/g, "").length;
    readings.push({ key: section.key, title: section.title, present: matched !== undefined, chars });
    if (matched === undefined || chars === 0)
      missing.push(section.title);
  }
  return { ok: missing.length === 0, missing, sections: readings };
}
function readRequirements(workspace, cellId) {
  const path = requirementsPath(workspace, cellId);
  if (!existsSync3(path))
    return null;
  return readFileSync2(path, "utf8");
}
function storedRequirementsText(text) {
  return text.endsWith(`
`) ? text : text + `
`;
}
function writeRequirements(workspace, cellId, text) {
  atomicWriteText(requirementsPath(workspace, cellId), storedRequirementsText(text));
}
function requirementsHash(document) {
  return createHash("sha256").update(document).digest("hex");
}
function acceptedRequirementsMatch(workspace, cell) {
  const hash = cell.requirementsUpdateHash ?? cell.requirementsBaseHash;
  if (hash === undefined)
    return true;
  try {
    const document = readRequirements(workspace, cell.cellId);
    return document !== null && requirementsHash(document) === hash;
  } catch {
    return false;
  }
}

// packages/mpd-cellwork-plugin/src/split.ts
import { existsSync as existsSync4, readdirSync as readdirSync2, readFileSync as readFileSync3 } from "node:fs";
import { dirname as dirname3 } from "node:path";

// packages/mpd-cellwork-plugin/src/budget.ts
import { closeSync as closeSync2, openSync as openSync2, readSync, statSync as statSync3 } from "node:fs";
import { isAbsolute as isAbsolute3, join as join4, relative as relative3, resolve as resolve4 } from "node:path";
var CJK_BYTES_PER_CHAR = 3;
var SAMPLE_BYTES = 16384;
var CONTENT_BLOCKS = 1;
var STRUCTURAL_FRAMING_TOKENS = 4;
var PER_BLOCK_FRAMING_TOKENS = 4;
var PER_INPUT_FRAMING_TOKENS = 4;
function isCjkCodePoint(codePoint) {
  return codePoint >= 11904 && codePoint <= 12031 || codePoint >= 12288 && codePoint <= 12351 || codePoint >= 12352 && codePoint <= 12543 || codePoint >= 12544 && codePoint <= 12591 || codePoint >= 13312 && codePoint <= 19903 || codePoint >= 19968 && codePoint <= 40959 || codePoint >= 44032 && codePoint <= 55215 || codePoint >= 63744 && codePoint <= 64255 || codePoint >= 65072 && codePoint <= 65103 || codePoint >= 65280 && codePoint <= 65519 || codePoint >= 131072 && codePoint <= 195103;
}
function countChars(text) {
  const counts = { ascii: 0, cjk: 0 };
  for (const character of text) {
    if (isCjkCodePoint(character.codePointAt(0) ?? 0))
      counts.cjk += 1;
    else
      counts.ascii += 1;
  }
  return counts;
}
function resolveInputPath(workspace, declared) {
  const trimmed = declared.trim();
  if (trimmed === "")
    return { path: "", error: "an input path is empty" };
  const absolute = isAbsolute3(trimmed) ? resolve4(trimmed) : resolve4(join4(workspace, trimmed));
  const rel = relative3(workspace, absolute);
  if (rel.startsWith("..") || isAbsolute3(rel))
    return { path: absolute, error: "the input path is outside the workspace" };
  return { path: absolute };
}
function measureInput(workspace, declared, config) {
  const resolvedPath = resolveInputPath(workspace, declared);
  if (resolvedPath.error !== undefined || resolvedPath.path === "") {
    return { path: declared, resolved: resolvedPath.path, bytes: 0, sampledBytes: 0, cjkRatio: 0, tokens: 0, error: resolvedPath.error ?? "the path could not be resolved" };
  }
  const absolute = resolvedPath.path;
  let bytes = 0;
  try {
    const info = statSync3(absolute);
    if (!info.isFile())
      return { path: declared, resolved: absolute, bytes: 0, sampledBytes: 0, cjkRatio: 0, tokens: 0, error: "the declared input is not a regular file" };
    bytes = info.size;
  } catch (error) {
    return { path: declared, resolved: absolute, bytes: 0, sampledBytes: 0, cjkRatio: 0, tokens: 0, error: "the declared input cannot be read (" + errorText2(error) + ")" };
  }
  const wanted = Math.min(bytes, SAMPLE_BYTES);
  const buffer = Buffer.alloc(wanted);
  let filled = 0;
  if (wanted > 0) {
    try {
      const fd = openSync2(absolute, "r");
      try {
        filled = readSync(fd, buffer, 0, wanted, 0);
      } finally {
        closeSync2(fd);
      }
    } catch (error) {
      return { path: declared, resolved: absolute, bytes, sampledBytes: 0, cjkRatio: 0, tokens: 0, error: "the declared input cannot be sampled (" + errorText2(error) + ")" };
    }
  }
  const cjkRatio = cjkByteRatio(buffer.subarray(0, filled));
  const asciiBytes = bytes * (1 - cjkRatio);
  const cjkBytes = bytes * cjkRatio;
  const tokens = Math.ceil(asciiBytes / config.asciiCharsPerToken) + Math.ceil(cjkBytes / CJK_BYTES_PER_CHAR / config.cjkCharsPerToken) + PER_INPUT_FRAMING_TOKENS;
  return { path: declared, resolved: absolute, bytes, sampledBytes: filled, cjkRatio, tokens };
}
function cjkByteRatio(sample) {
  if (sample.length === 0)
    return 0;
  const text = sample.toString("utf8");
  let cjkBytes = 0;
  let totalBytes = 0;
  for (const character of text) {
    const size = Buffer.byteLength(character, "utf8");
    totalBytes += size;
    if (isCjkCodePoint(character.codePointAt(0) ?? 0))
      cjkBytes += size;
  }
  if (totalBytes === 0)
    return 0;
  return Math.min(1, Math.max(0, cjkBytes / totalBytes));
}
function estimateTask(input) {
  const text = input.subject + `
` + input.description;
  const textChars = countChars(text);
  const textTokens = Math.ceil(textChars.ascii / input.config.asciiCharsPerToken) + Math.ceil(textChars.cjk / input.config.cjkCharsPerToken);
  const fixedOverheadTokens = input.config.fixedOverheadByRoute[input.routeKey] ?? input.config.fixedOverheadTokens;
  const measuredInputsTokens = input.inputs.reduce((sum, entry) => sum + (entry.error === undefined ? entry.tokens : 0), 0);
  const toolSchemaTokens = Math.ceil(input.config.toolSchemaChars / input.config.asciiCharsPerToken) + STRUCTURAL_FRAMING_TOKENS;
  const outputReserveTokens = input.modelMaxTokens !== null && input.modelMaxTokens > 0 ? Math.min(input.config.outputReserveTokens, input.modelMaxTokens) : input.config.outputReserveTokens;
  const framingTokens = PER_BLOCK_FRAMING_TOKENS * CONTENT_BLOCKS + STRUCTURAL_FRAMING_TOKENS;
  return {
    routeKey: input.routeKey,
    textChars,
    textTokens,
    contentBlocks: CONTENT_BLOCKS,
    framingTokens,
    fixedOverheadTokens,
    inputs: [...input.inputs],
    measuredInputsTokens,
    toolSchemaTokens,
    outputReserveTokens,
    estimate: fixedOverheadTokens + textTokens + framingTokens + measuredInputsTokens + toolSchemaTokens + outputReserveTokens
  };
}
async function resolveTaskWindow(deps, role) {
  const resolution = deps.routeOf(role);
  if (resolution === undefined) {
    return { provider: "", model: "", window: null, provenance: "uncertified", maxOutputTokens: null, reason: "the route service is absent in this composition, so no window is readable for role " + JSON.stringify(role) };
  }
  if (resolution.ok !== true) {
    const missing = resolution.missing === undefined ? "" : " (missing " + resolution.missing.join(", ") + ")";
    return { provider: "", model: "", window: null, provenance: "uncertified", maxOutputTokens: null, reason: "role " + JSON.stringify(role) + " has no usable route" + missing + (resolution.reason === undefined ? "" : "; " + resolution.reason) };
  }
  const provider = typeof resolution.route?.provider === "string" ? resolution.route.provider : "";
  const model = typeof resolution.route?.model === "string" ? resolution.route.model : "";
  if (provider === "" || model === "") {
    return { provider, model, window: null, provenance: "uncertified", maxOutputTokens: null, reason: "role " + JSON.stringify(role) + " resolved to an incomplete route (provider " + JSON.stringify(provider) + ", model " + JSON.stringify(model) + ")" };
  }
  let catalog;
  try {
    catalog = await deps.catalog();
  } catch {
    catalog = undefined;
  }
  if (catalog === undefined) {
    return overrideOrUncertified(provider, model, null, deps.config, "the model catalog could not be read");
  }
  const providerRow = catalog.providers.find((row) => row.id === provider);
  const modelRow = providerRow?.models.find((row) => row.id === model);
  if (modelRow === undefined) {
    return overrideOrUncertified(provider, model, null, deps.config, "the model catalog lists no model " + JSON.stringify(model) + " for provider " + JSON.stringify(provider));
  }
  const maxOutputTokens = typeof modelRow.maxOutputTokens === "number" && modelRow.maxOutputTokens > 0 ? modelRow.maxOutputTokens : null;
  const window = typeof modelRow.contextWindow === "number" && modelRow.contextWindow > 0 ? modelRow.contextWindow : null;
  if (window !== null)
    return { provider, model, window, provenance: "catalog", maxOutputTokens };
  return overrideOrUncertified(provider, model, maxOutputTokens, deps.config, "the catalog reports no context window for " + provider + "/" + model);
}
function overrideOrUncertified(provider, model, maxOutputTokens, config, reason) {
  if (config.windowOverride !== null) {
    return { provider, model, window: config.windowOverride, provenance: "override", maxOutputTokens };
  }
  return { provider, model, window: null, provenance: "uncertified", maxOutputTokens, reason: reason + "; set cellwork.windowOverride to certify this route" };
}
function applyBudget(estimate, reading, config) {
  if (reading.window === null) {
    return {
      window: null,
      provenance: "uncertified",
      budget: null,
      modelMaxTokens: estimate.outputReserveTokens,
      compactionHeadroom: config.compactionHeadroomTokens,
      accepted: false,
      excess: null,
      reason: "uncertified: " + (reading.reason ?? "no readable context window")
    };
  }
  const budget = Math.floor(reading.window * config.windowFraction);
  const modelMaxTokens = reading.maxOutputTokens !== null ? reading.maxOutputTokens : estimate.outputReserveTokens;
  const reserveRoom = estimate.estimate + modelMaxTokens + config.compactionHeadroomTokens;
  if (estimate.estimate > budget) {
    return { window: reading.window, provenance: reading.provenance, budget, modelMaxTokens, compactionHeadroom: config.compactionHeadroomTokens, accepted: false, excess: estimate.estimate - budget, reason: "the estimate exceeds the per-task budget" };
  }
  if (reserveRoom > reading.window) {
    return { window: reading.window, provenance: reading.provenance, budget, modelMaxTokens, compactionHeadroom: config.compactionHeadroomTokens, accepted: false, excess: reserveRoom - reading.window, reason: "the estimate plus the model's max output and the compaction headroom exceeds the whole window" };
  }
  return { window: reading.window, provenance: reading.provenance, budget, modelMaxTokens, compactionHeadroom: config.compactionHeadroomTokens, accepted: true, excess: null };
}
function errorText2(error) {
  return error instanceof Error ? error.message : String(error);
}

// packages/mpd-cellwork-plugin/src/split.ts
var SPLIT_KINDS = ["requirement", "work", "review", "repair", "integration"];
var CELL_ROLES = ["cell-planner", "cell-splitter"];
function roleKey(role) {
  return role.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
}
var MEMBER_NAME_MAX_CHARS = 64;
function memberProblem(member) {
  const name = member.trim();
  if (name === "")
    return "member is empty — name the board member this task is raised for, or omit `member` to use the owner role";
  if (name.length > MEMBER_NAME_MAX_CHARS)
    return "member " + JSON.stringify(name) + " is longer than " + String(MEMBER_NAME_MAX_CHARS) + " characters";
  if (/[\u0000-\u001f\u007f/\\]/.test(name))
    return "member " + JSON.stringify(name) + " contains a control character or a path separator";
  if (roleKey(name) === "")
    return "member " + JSON.stringify(name) + " has no identity: the activation key (letters and digits, in any script) is empty, so it would collapse into ONE seat with every other such name — include at least one letter or digit";
  return null;
}
function resolvedMember(task) {
  return (task.member ?? task.ownerRole).trim();
}
function isSafeTaskKey(key) {
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(key) && key !== "." && key !== "..";
}
function scopesOverlap(left, right) {
  const normalize = (scope) => scope.trim().replace(/^\.\//, "").replace(/\/+$/, "");
  const a = normalize(left);
  const b = normalize(right);
  if (a === "" || b === "")
    return a === b;
  return a === b || a.startsWith(b + "/") || b.startsWith(a + "/");
}
var SCOPE_REQUIRED_KINDS = ["work", "repair", "integration"];
function writeScopeWarnings(tasks) {
  const warnings = [];
  for (const task of tasks) {
    if (!SCOPE_REQUIRED_KINDS.includes(task.kind ?? "work"))
      continue;
    if (task.writeScopes.some((scope) => scope.trim() !== ""))
      continue;
    warnings.push({
      taskKey: task.key,
      code: "write-scopes-empty",
      detail: "task " + JSON.stringify(task.key) + " (" + (task.kind ?? "work") + ") declares NO write scope, so its frozen contract allows no path and its writer must stop at the first edit — declare `writeScopes` now, or ask the captain for a scope extension BEFORE the first write"
    });
  }
  return warnings;
}
function dependencyMatrix(tasks) {
  const positionOf = new Map;
  tasks.forEach((task, index) => {
    if (!positionOf.has(task.key))
      positionOf.set(task.key, index);
  });
  const depends = tasks.map(() => tasks.map(() => false));
  const close = (from) => {
    const row = depends[from];
    if (row === undefined)
      return;
    const stack = [];
    for (const blocker of tasks[from]?.blockedBy ?? []) {
      const target = positionOf.get(blocker);
      if (target !== undefined && target !== from)
        stack.push(target);
    }
    while (stack.length > 0) {
      const next = stack.pop();
      if (row[next] === true)
        continue;
      row[next] = true;
      for (const blocker of tasks[next]?.blockedBy ?? []) {
        const deeper = positionOf.get(blocker);
        if (deeper !== undefined && deeper !== from)
          stack.push(deeper);
      }
    }
  };
  for (let index = 0;index < tasks.length; index += 1)
    close(index);
  return depends;
}
function widestAntichain(group, depends) {
  const matchedBy = new Array(group.length).fill(-1);
  const augment = (left, seen) => {
    for (let right = 0;right < group.length; right += 1) {
      if (right === left || seen[right] === true)
        continue;
      if (depends[group[left]]?.[group[right]] !== true)
        continue;
      seen[right] = true;
      if (matchedBy[right] === -1 || augment(matchedBy[right], seen)) {
        matchedBy[right] = left;
        return true;
      }
    }
    return false;
  };
  let matching = 0;
  for (let left = 0;left < group.length; left += 1) {
    if (augment(left, new Array(group.length).fill(false)))
      matching += 1;
  }
  return group.length - matching;
}
function seatWidthReadings(tasks) {
  const depends = dependencyMatrix(tasks);
  const groups = new Map;
  tasks.forEach((task, index) => {
    const key = roleKey(task.ownerRole);
    if (key === "")
      return;
    const group = groups.get(key) ?? { role: task.ownerRole, positions: [], members: [], memberKeys: new Set };
    group.positions.push(index);
    const member = resolvedMember(task);
    const memberKey = roleKey(member);
    if (!group.memberKeys.has(memberKey)) {
      group.memberKeys.add(memberKey);
      group.members.push(member);
    }
    groups.set(key, group);
  });
  return [...groups.values()].map((group) => ({ role: group.role, width: widestAntichain(group.positions, depends), members: [...group.members] }));
}
function seatWidthWarnings(tasks) {
  const warnings = [];
  for (const reading of seatWidthReadings(tasks)) {
    if (reading.width <= reading.members.length)
      continue;
    const fix = "declare `member` names " + [reading.role + "-2", reading.role + "-3"].map((name) => JSON.stringify(name)).join(", ") + ", …";
    warnings.push({
      taskKey: reading.role,
      code: "seat-width-short",
      detail: "role " + JSON.stringify(reading.role) + " can have " + String(reading.width) + " task(s) ready at the SAME time, but its tasks declare only " + String(reading.members.length) + " board member name(s) (" + reading.members.join(", ") + ") — one seat per role serialises them; " + fix + " so each ready task runs on its OWN seat, or add dependency edges if they must not run together"
    });
  }
  return warnings;
}
function validateGraph(tasks, roster) {
  const findings = [];
  const seen = new Set;
  const roles = new Set([...roster, ...CELL_ROLES].map(roleKey));
  if (tasks.length === 0) {
    findings.push({ taskKey: "", code: "empty-split", detail: "the split is empty: submit at least one task" });
    return findings;
  }
  const keys = new Set;
  for (const task of tasks)
    if (isSafeTaskKey(task.key))
      keys.add(task.key);
  for (const task of tasks) {
    if (!isSafeTaskKey(task.key)) {
      findings.push({ taskKey: task.key, code: "bad-key", detail: "task key " + JSON.stringify(task.key) + " is not usable as a graph reference and a contract file name (allowed: letters, digits, dot, dash, underscore; no path separators)" });
    } else if (seen.has(task.key)) {
      findings.push({ taskKey: task.key, code: "duplicate-key", detail: "task key " + JSON.stringify(task.key) + " is declared more than once" });
    }
    seen.add(task.key);
    if (task.subject.trim() === "")
      findings.push({ taskKey: task.key, code: "empty-subject", detail: "the task needs a non-empty subject" });
    if (task.description.trim() === "")
      findings.push({ taskKey: task.key, code: "empty-description", detail: "the task needs a non-empty description (it is the owner's acceptance text)" });
    if (!SPLIT_KINDS.includes(task.kind ?? "work"))
      findings.push({ taskKey: task.key, code: "unknown-kind", detail: "kind " + JSON.stringify(task.kind) + " is not one of " + SPLIT_KINDS.join(", ") });
    if (task.ownerRole.trim() === "") {
      findings.push({ taskKey: task.key, code: "missing-owner", detail: "the task needs an ownerRole" });
    } else if (!roles.has(roleKey(task.ownerRole))) {
      findings.push({ taskKey: task.key, code: "unknown-owner-role", detail: "ownerRole " + JSON.stringify(task.ownerRole) + " is neither a roster role nor a cell role (" + CELL_ROLES.join(", ") + ")" });
    }
    if (task.member !== undefined) {
      const memberReason = memberProblem(task.member);
      if (memberReason !== null)
        findings.push({ taskKey: task.key, code: "member-invalid", detail: memberReason });
    }
    if (task.blockedBy === undefined && task.independent !== true) {
      findings.push({ taskKey: task.key, code: "no-dependency-answer", detail: "the task declares no dependency answer: pass blockedBy (an array; [] is an explicit root) or independent: true" });
    }
    if (task.kind === "review" && (task.blockedBy ?? []).length === 0) {
      findings.push({ taskKey: task.key, code: "review-without-target", detail: "a review task must be blocked by the task it reviews" });
    }
    if (task.kind === "review" && task.verify === true) {
      findings.push({ taskKey: task.key, code: "review-of-review", detail: "a review task cannot itself carry verify: true — the review IS the verification" });
    }
    for (const reference of task.blockedBy ?? []) {
      if (!keys.has(reference))
        findings.push({ taskKey: task.key, code: "unknown-blocker", detail: "blockedBy names " + JSON.stringify(reference) + ", which is not a task key in this split" });
    }
  }
  const memberRoles = new Map;
  for (const task of tasks) {
    if (task.member !== undefined && memberProblem(task.member) !== null)
      continue;
    const name = resolvedMember(task);
    const identity = roleKey(name);
    const entry = memberRoles.get(identity);
    if (entry === undefined) {
      memberRoles.set(identity, { roles: new Map([[roleKey(task.ownerRole), task.ownerRole]]), keys: [task.key], display: name });
    } else {
      entry.roles.set(roleKey(task.ownerRole), task.ownerRole);
      entry.keys.push(task.key);
    }
  }
  for (const entry of memberRoles.values()) {
    if (entry.roles.size <= 1)
      continue;
    findings.push({ taskKey: entry.keys[0], code: "member-role-conflict", detail: "tasks " + entry.keys.map((key) => JSON.stringify(key)).join(", ") + " all resolve to ONE board member (" + JSON.stringify(entry.display) + ") but declare DIFFERENT owner roles (" + [...entry.roles.values()].map((role) => JSON.stringify(role)).join(", ") + ") — one member has one role; declare a separate member per role, or align the owner roles" });
  }
  const visiting = new Set;
  const done = new Set;
  const byKey = new Map(tasks.map((task) => [task.key, task]));
  const walk = (key) => {
    if (visiting.has(key))
      return key;
    if (done.has(key))
      return;
    visiting.add(key);
    for (const reference of byKey.get(key)?.blockedBy ?? []) {
      const cyclic = walk(reference);
      if (cyclic !== undefined)
        return cyclic;
    }
    visiting.delete(key);
    done.add(key);
    return;
  };
  for (const task of tasks) {
    const cyclic = walk(task.key);
    if (cyclic !== undefined) {
      findings.push({ taskKey: cyclic, code: "cycle", detail: "blockedBy edges form a cycle through " + JSON.stringify(cyclic) + " — a cycle makes every task in it permanently unready" });
      break;
    }
  }
  const reaches = (from, target) => {
    const queue = [from];
    const walked = new Set;
    while (queue.length > 0) {
      const key = queue.pop();
      if (key === target)
        return true;
      if (walked.has(key))
        continue;
      walked.add(key);
      for (const reference of byKey.get(key)?.blockedBy ?? [])
        queue.push(reference);
    }
    return false;
  };
  for (let i = 0;i < tasks.length; i += 1) {
    for (let j = i + 1;j < tasks.length; j += 1) {
      const left = tasks[i];
      const right = tasks[j];
      const overlap = left.writeScopes.some((a) => right.writeScopes.some((b) => scopesOverlap(a, b)));
      if (!overlap)
        continue;
      if (reaches(left.key, right.key) || reaches(right.key, left.key))
        continue;
      findings.push({ taskKey: left.key, code: "write-scope-overlap", detail: "tasks " + JSON.stringify(left.key) + " and " + JSON.stringify(right.key) + " declare overlapping write scopes with NO dependency path between them — add an edge or make the scopes disjoint" });
    }
  }
  for (const task of tasks) {
    if (task.verify !== true || task.kind === "review")
      continue;
    const reviews = tasks.filter((candidate) => candidate.kind === "review" && (candidate.blockedBy ?? []).includes(task.key));
    if (reviews.length !== 1) {
      findings.push({ taskKey: task.key, code: "review-count", detail: "verify: true requires EXACTLY one review task blocked by " + JSON.stringify(task.key) + "; this split declares " + String(reviews.length) });
      continue;
    }
    if (task.member !== undefined || reviews[0].member !== undefined) {
      const workIdentity = roleKey(resolvedMember(task));
      const reviewIdentity = roleKey(resolvedMember(reviews[0]));
      if (workIdentity === reviewIdentity) {
        findings.push({ taskKey: task.key, code: "self-review", detail: "the review task " + JSON.stringify(reviews[0].key) + " resolves to the SAME board member as the work it reviews (" + JSON.stringify(resolvedMember(task)) + ", identity " + JSON.stringify(workIdentity) + ") — the verifier must be a different member" });
      }
    } else if (roleKey(reviews[0].ownerRole) === roleKey(task.ownerRole)) {
      findings.push({ taskKey: task.key, code: "self-review", detail: "the review task " + JSON.stringify(reviews[0].key) + " is owned by the SAME role as the work it reviews (" + JSON.stringify(task.ownerRole) + ") — the verifier must be a different declared role" });
    }
  }
  return findings;
}
async function submitSplit(deps, submission) {
  const findings = validateGraph(submission.tasks, deps.roster);
  const warnings = writeScopeWarnings(submission.tasks);
  const seatWarnings = seatWidthWarnings(submission.tasks);
  warnings.push(...seatWarnings);
  const readings = new Map;
  for (const task of submission.tasks) {
    const key = roleKey(task.ownerRole);
    if (key === "" || readings.has(key))
      continue;
    readings.set(key, await deps.window(task.ownerRole));
  }
  const tasks = [];
  for (const task of submission.tasks) {
    const inputs = task.inputs.map((declared) => measureInput(deps.checkout ?? deps.workspace, declared, deps.config));
    const reading = readings.get(roleKey(task.ownerRole)) ?? { provider: "", model: "", window: null, provenance: "uncertified", maxOutputTokens: null, reason: "the owner role resolved no window" };
    const routeKey = reading.provider === "" || reading.model === "" ? "" : reading.provider + "/" + reading.model;
    const estimate = estimateTask({ subject: task.subject, description: task.description, inputs, config: deps.config, routeKey, modelMaxTokens: reading.maxOutputTokens });
    const budget = applyBudget(estimate, reading, deps.config);
    const unreadable = inputs.filter((entry) => entry.error !== undefined);
    for (const entry of unreadable) {
      findings.push({ taskKey: task.key, code: "input-unreadable", detail: "declared input " + JSON.stringify(entry.path) + " could not be measured: " + String(entry.error) });
    }
    tasks.push({
      key: task.key,
      subject: task.subject,
      description: task.description,
      kind: task.kind ?? "work",
      ownerRole: task.ownerRole,
      member: resolvedMember(task),
      writeScopes: [...task.writeScopes],
      blockedBy: [...task.blockedBy ?? []],
      inputs,
      verify: task.verify === true,
      estimate,
      budget,
      accepted: budget.accepted && unreadable.length === 0
    });
  }
  const roles = [];
  const recorded = new Set;
  for (const task of submission.tasks) {
    const key = roleKey(task.ownerRole);
    if (recorded.has(key))
      continue;
    recorded.add(key);
    const reading = readings.get(key);
    if (reading === undefined)
      continue;
    roles.push({ role: task.ownerRole, provider: reading.provider, model: reading.model, window: reading.window, provenance: reading.provenance, ...reading.reason === undefined ? {} : { reason: reading.reason } });
  }
  const accepted = findings.length === 0 && tasks.every((task) => task.accepted);
  const totalEstimate = tasks.reduce((sum, task) => sum + task.estimate.estimate, 0);
  const verdict = {
    version: 1,
    cellId: deps.cellId,
    revision: submission.revision,
    submittedAt: deps.now.toISOString(),
    accepted,
    findings,
    warnings,
    roles,
    tasks,
    totals: {
      estimate: totalEstimate,
      taskCount: tasks.length,
      acceptedCount: tasks.filter((task) => task.accepted).length,
      refusedCount: tasks.filter((task) => !task.accepted).length
    }
  };
  const canonical = splitPath(deps.workspace, deps.cellId, submission.revision);
  const file = accepted ? canonical : refusedSplitPath(deps.workspace, deps.cellId, submission.revision);
  const persisted = { ...verdict, file };
  atomicWriteText(file, JSON.stringify(persisted, null, 2) + `
`);
  if (seatWarnings.length > 0) {
    appendJournal(deps.workspace, deps.cellId, {
      event: "split-seat-width-warning",
      revision: submission.revision,
      accepted,
      warnings: seatWarnings.map((warning) => ({ role: warning.taskKey, detail: warning.detail }))
    }, deps.now);
  }
  return persisted;
}
function readVerdictFile(path) {
  let text;
  try {
    text = readFileSync3(path, "utf8");
  } catch (error) {
    return { ok: false, path, detail: "the split verdict cannot be read (" + errorText3(error) + ")" };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { ok: false, path, detail: "the split verdict is not valid JSON (" + errorText3(error) + ")" };
  }
  if (typeof parsed !== "object" || parsed === null || parsed.version !== 1) {
    return { ok: false, path, detail: "the split verdict is not a version-1 record" };
  }
  const verdict = parsed;
  if (!Array.isArray(verdict.tasks) || typeof verdict.accepted !== "boolean" || typeof verdict.revision !== "number") {
    return { ok: false, path, detail: "the split verdict does not have the shape of a verdict" };
  }
  if (!Array.isArray(verdict.warnings))
    verdict.warnings = [];
  return { ok: true, verdict };
}
function readSplit(workspace, cellId, revision) {
  return readVerdictFile(splitPath(workspace, cellId, revision));
}
function latestSplit(workspace, cellId) {
  const dir = dirname3(splitPath(workspace, cellId, 0));
  let entries = [];
  try {
    entries = readdirSync2(dir);
  } catch {
    return null;
  }
  let latest = 0;
  for (const entry of entries) {
    const match = /^(\d+)(?:\.refused)?\.json$/.exec(entry);
    if (match === null)
      continue;
    const revision = Number(match[1]);
    if (Number.isInteger(revision) && revision > latest)
      latest = revision;
  }
  if (latest === 0)
    return null;
  const canonical = splitPath(workspace, cellId, latest);
  return { revision: latest, read: readVerdictFile(existsSync4(canonical) ? canonical : refusedSplitPath(workspace, cellId, latest)) };
}
function errorText3(error) {
  return error instanceof Error ? error.message : String(error);
}

// packages/mpd-cellwork-plugin/src/consults.ts
var DELEGATE_MAX_TASKS = 32;
var CONSULT_WAIT_DEFAULT_MS = 30000;
var CONSULT_WAIT_MAX_MS = 60000;
var JOURNAL_TASK_CHARS = 400;
var CONSULT_TASK_CHARS = 200;
var CONSULT_ACTIONS = ["list", "wait", "collect", "cancel"];
function createConsultBook() {
  return new Map;
}
function consultSeatRefusal(toolName, seat) {
  if (seat === undefined) {
    return "cellwork: `" + toolName + "` is refused — this session is not a recorded member of the running" + " cell. The two consult verbs belong to the cell PLANNER (seat `cell-planner`), a promoted" + " SUBCAPTAIN, and an ordinary recorded MEMBER of the cell; the captain dispatches instead, and a" + " session the cell record never learned has no channel here. Read `cellwork_status` to see whether" + " this session holds a seat.";
  }
  if (seat.mode === "captain")
    return captainRefusal(toolName);
  if (seat.mode === "verifier")
    return verifierDelegationRefusal(toolName);
  if (seat.mode === "checkpoint")
    return checkpointRefusal(toolName);
  return;
}
function consultRowOf(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return;
  const record = value;
  const consultId = typeof record.consultId === "string" ? record.consultId : "";
  if (consultId === "")
    return;
  const state = typeof record.state === "string" ? record.state : typeof record.status === "string" ? record.status : "running";
  const report = reportRowOf(record.report);
  return {
    consultId,
    role: typeof record.role === "string" ? record.role : "",
    state,
    startedAt: wholeNumber(record.startedAt),
    elapsedMs: wholeNumber(record.elapsedMs),
    ...typeof record.handoff === "string" && record.handoff !== "" ? { handoff: record.handoff } : {},
    ...report === undefined ? {} : { report },
    ...typeof record.error === "string" && record.error !== "" ? { error: record.error } : {},
    ...typeof record.hostRetries === "number" && Number.isFinite(record.hostRetries) && record.hostRetries > 0 ? { hostRetries: wholeNumber(record.hostRetries) } : {}
  };
}
function reportRowOf(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return;
  const record = value;
  return {
    role: typeof record.role === "string" ? record.role : "",
    status: typeof record.status === "string" ? record.status : "complete",
    summary: typeof record.summary === "string" ? record.summary : "",
    recommendation: typeof record.recommendation === "string" ? record.recommendation : "",
    details: typeof record.details === "string" ? record.details : "",
    evidence: Array.isArray(record.evidence) ? record.evidence.map((entry) => String(entry)) : [],
    stopReason: typeof record.stopReason === "string" ? record.stopReason : null,
    consultId: typeof record.consultId === "string" ? record.consultId : "",
    elapsedMs: wholeNumber(record.elapsedMs),
    ...typeof record.handoff === "string" && record.handoff !== "" ? { handoff: record.handoff } : {},
    ...typeof record.lastActivity === "string" && record.lastActivity !== "" ? { lastActivity: record.lastActivity } : {}
  };
}
function wholeNumber(value) {
  const parsed = typeof value === "number" ? value : Number.NaN;
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : 0;
}
function missingConsultsServiceRefusal(toolName) {
  return "cellwork: `" + toolName + "` is refused — the `mpdConsults` service is ABSENT from this" + " composition, so no supervised consult can be started or settled. It is provided by the" + " `mpd-roles` row over that row's ONE consult supervisor (the shared `MPD_DSH_CONSULT_MAX` cap and" + " the silence deadman live there); mount that row — there is no unsupervised fallback. The BLOCKING" + " `cellwork_recon` route needs it too, and `mpd_role_spawn` stays available for a one-shot consult.";
}
function missingRosterRefusal() {
  return "cellwork: the roster service (`mpdRoles`) is absent or empty in this composition, so a role" + " spelling cannot be canonicalised — mount the `mpd-roles` row and resubmit.";
}
function readDelegateTasks(raw, maxTasks = DELEGATE_MAX_TASKS) {
  if (!Array.isArray(raw))
    return { ok: false, error: "cellwork_delegate: `tasks` must be an array of 1.." + String(maxTasks) + " `{role, task}` objects — nothing was started" };
  if (raw.length === 0)
    return { ok: false, error: "cellwork_delegate: `tasks` is empty — name at least one `{role, task}` to start; nothing was started" };
  if (raw.length > maxTasks)
    return { ok: false, error: "cellwork_delegate: `tasks` carries " + String(raw.length) + " entries, more than the " + String(maxTasks) + " this call starts — split it into batches; nothing was started" };
  const tasks = [];
  for (let index = 0;index < raw.length; index += 1) {
    const entry = raw[index];
    if (typeof entry !== "object" || entry === null || Array.isArray(entry))
      return { ok: false, error: "cellwork_delegate: tasks[" + String(index) + "] is not an object — every entry is `{role, task, context?}`; nothing was started" };
    const record = entry;
    const role = typeof record.role === "string" ? record.role.trim() : "";
    if (role === "")
      return { ok: false, error: "cellwork_delegate: tasks[" + String(index) + "].role is empty — name a roster role (see `mpd_roles_list`); nothing was started" };
    const task = typeof record.task === "string" ? record.task.trim() : "";
    if (task === "")
      return { ok: false, error: "cellwork_delegate: tasks[" + String(index) + "].task is empty — one consult answers one concrete assignment; nothing was started" };
    if (record.context !== undefined && typeof record.context !== "string")
      return { ok: false, error: "cellwork_delegate: tasks[" + String(index) + "].context must be a string when present; nothing was started" };
    tasks.push({ role, task, ...record.scope === undefined ? {} : { scope: record.scope }, ...typeof record.context === "string" && record.context !== "" ? { context: record.context } : {} });
  }
  return { tasks };
}
function consultStateOf(value) {
  return value === "complete" || value === "interrupted" || value === "failed" || value === "cancelled" || value === "running" ? value : "running";
}
function consultFinishedAtOf(row) {
  if (Number.isFinite(row.elapsedMs) && row.elapsedMs > 0 && Number.isFinite(row.startedAt) && row.startedAt > 0)
    return row.startedAt + row.elapsedMs;
  return Date.now();
}
async function recordConsultRow(deps, row, task) {
  if (deps.teamId === "") {
    appendJournal(deps.workspace, deps.cellId, { event: "consult-unattached", consultId: row.consultId, role: row.role }, deps.now);
    return;
  }
  const plane = deps.teamActions();
  if (plane?.upsertConsult === undefined) {
    appendJournal(deps.workspace, deps.cellId, { event: "consult-unrecorded", consultId: row.consultId, reason: "this composition exposes no mpdTeamActions.upsertConsult seam" }, deps.now);
    return;
  }
  try {
    const answer = await Promise.resolve(plane.upsertConsult({
      workspace: deps.workspace,
      teamId: deps.teamId,
      record: {
        consultId: row.consultId,
        role: row.role,
        task: task.slice(0, CONSULT_TASK_CHARS),
        cellId: deps.cellId,
        startedAt: row.startedAt,
        state: consultStateOf(row.state),
        ...row.state === "running" ? {} : { finishedAt: consultFinishedAtOf(row), elapsedMs: row.elapsedMs },
        ...row.handoff === undefined ? {} : { handoff: row.handoff }
      }
    }));
    const refusal = typeof answer === "object" && answer !== null && answer.ok === false ? String(answer.error ?? "unknown refusal") : "";
    if (refusal !== "")
      appendJournal(deps.workspace, deps.cellId, { event: "consult-unrecorded", consultId: row.consultId, reason: refusal }, deps.now);
  } catch (error) {
    appendJournal(deps.workspace, deps.cellId, { event: "consult-unrecorded", consultId: row.consultId, reason: error instanceof Error ? error.message : String(error) }, deps.now);
  }
}
function settlementObserverOf(deps) {
  return (outcome) => {
    const row = consultRowOf(outcome);
    if (row === undefined)
      return;
    if (!deps.book.has(deps.cellId)) {
      appendJournal(deps.workspace, deps.cellId, { event: "consult-late-settlement", consultId: row.consultId }, deps.now);
      return;
    }
    const task = ownedConsult(deps.book, deps.cellId, row.consultId)?.question ?? "";
    if (row.hostRetries !== undefined && row.hostRetries > 0) {
      appendJournal(deps.workspace, deps.cellId, { event: "consult-host-refused", consultId: row.consultId, hostRetries: row.hostRetries }, deps.now);
    }
    recordConsultRow(deps, row, task);
  };
}
async function startDelegation(deps, rawTasks) {
  const parsed = readDelegateTasks(rawTasks, deps.maxTasks ?? DELEGATE_MAX_TASKS);
  if ("ok" in parsed)
    return parsed;
  const service = deps.service();
  if (service?.start === undefined || typeof service.canonicalRole !== "function")
    return { ok: false, error: missingConsultsServiceRefusal("cellwork_delegate") };
  if (deps.rosterNames().length === 0)
    return { ok: false, error: missingRosterRefusal() };
  if (deps.helperFiles !== undefined && service.scopedFiles !== true)
    return { ok: false, error: "cellwork_delegate: native scoped helpers are unavailable" };
  let files;
  try {
    files = parsed.tasks.map((task) => {
      if (deps.helperFiles === undefined && task.scope !== undefined)
        throw new Error("explicit files require an active project assignment");
      if (deps.helperFiles !== undefined && (Buffer.byteLength(task.task) > 1400 || Buffer.byteLength(task.context ?? "") > 4000))
        throw new Error("project helper subtask or context exceeds its input limit");
      return deps.helperFiles?.(task.scope);
    });
  } catch (error) {
    return { ok: false, error: `cellwork_delegate: ${error instanceof Error ? error.message : String(error)}; nothing was started` };
  }
  const roles = [];
  for (let index = 0;index < parsed.tasks.length; index += 1) {
    const answer = (() => {
      try {
        return service.canonicalRole?.(parsed.tasks[index].role, deps.exec);
      } catch {
        return;
      }
    })();
    const canonical = typeof answer === "string" && answer !== "" ? answer : undefined;
    if (canonical === undefined)
      return { ok: false, error: "cellwork_delegate: tasks[" + String(index) + "].role " + JSON.stringify(parsed.tasks[index].role) + " names no roster role — use a roster NAME as `mpd_roles_list` spells it (any case, space, hyphen or underscore spelling); nothing was started" };
    roles.push(canonical);
  }
  const consults = [];
  for (let index = 0;index < parsed.tasks.length; index += 1) {
    const task = parsed.tasks[index];
    try {
      const answer = await service.start({
        role: roles[index],
        task: task.task,
        ...task.context === undefined ? {} : { context: task.context },
        ...files[index] === undefined ? {} : { helperFiles: files[index] },
        exec: deps.exec,
        ...deps.consultMax === undefined ? {} : { maxConcurrent: deps.consultMax },
        onSettled: settlementObserverOf(deps)
      });
      const row = consultRowOf(answer);
      if (row === undefined)
        return { ok: false, error: "cellwork_delegate: the `mpdConsults` service answered tasks[" + String(index) + "] without a consultId — " + String(consults.length) + " of " + String(parsed.tasks.length) + " consults were already started (" + consults.map((entry) => entry.consultId).join(", ") + "); collect them with `cellwork_consult`" };
      consults.push({ consultId: row.consultId, role: row.role === "" ? roles[index] : row.role, startedAt: row.startedAt });
      rememberConsult(deps.book, deps.cellId, { consultId: row.consultId, role: row.role === "" ? roles[index] : row.role, startedAt: row.startedAt, question: task.task, ...deps.owner === undefined ? {} : { owner: deps.owner } });
      appendJournal(deps.workspace, deps.cellId, {
        event: "delegate-start",
        role: row.role === "" ? roles[index] : row.role,
        consultId: row.consultId,
        question: task.task.slice(0, JOURNAL_TASK_CHARS)
      }, deps.now);
      await recordConsultRow(deps, { ...row, role: row.role === "" ? roles[index] : row.role }, task.task);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, error: "cellwork_delegate: starting tasks[" + String(index) + "] (" + roles[index] + ") failed: " + message + " — " + String(consults.length) + " of " + String(parsed.tasks.length) + " consults were already started" + (consults.length === 0 ? "" : " (" + consults.map((entry) => entry.consultId).join(", ") + "); collect them with `cellwork_consult`") };
    }
  }
  return { ok: true, started: consults.length, consults };
}
function rememberConsult(book, cellId, owned) {
  const own = book.get(cellId) ?? new Map;
  own.set(owned.consultId, owned);
  book.set(cellId, own);
}
function forgetConsult(book, cellId, consultId) {
  return book.get(cellId)?.delete(consultId) === true;
}
function ownedConsult(book, cellId, consultId) {
  return book.get(cellId)?.get(consultId);
}
function taskOfConsult(deps, consultId) {
  return ownedConsult(deps.book, deps.cellId, consultId)?.question ?? "";
}
async function clearCellConsults(deps) {
  const owned = [...deps.book.get(deps.cellId)?.keys() ?? []];
  deps.book.delete(deps.cellId);
  const service = deps.consults();
  for (const consultId of owned) {
    try {
      if (typeof service?.cancel !== "function") {
        appendJournal(deps.workspace, deps.cellId, { event: "consult-cancel-skipped", consultId, reason: "this composition exposes no mpdConsults.cancel seam" }, deps.now);
        continue;
      }
      await Promise.resolve(service.cancel(consultId));
      appendJournal(deps.workspace, deps.cellId, { event: "consult-cancelled", consultId, by: "stop" }, deps.now);
    } catch (error) {
      appendJournal(deps.workspace, deps.cellId, { event: "consult-cancel-skipped", consultId, reason: error instanceof Error ? error.message : String(error) }, deps.now);
    }
  }
  if (deps.teamId === "")
    return [];
  const plane = deps.teamActions();
  if (plane?.clearConsults === undefined) {
    if (owned.length > 0)
      appendJournal(deps.workspace, deps.cellId, { event: "consult-clear-skipped", reason: "this composition exposes no mpdTeamActions.clearConsults seam", count: owned.length }, deps.now);
    return [];
  }
  try {
    const answer = await Promise.resolve(plane.clearConsults({ workspace: deps.workspace, teamId: deps.teamId }));
    const cleared = Array.isArray(answer?.cleared) ? answer.cleared.map((id) => String(id)) : [];
    appendJournal(deps.workspace, deps.cellId, { event: "consult-cleared", count: cleared.length }, deps.now);
    return cleared;
  } catch (error) {
    appendJournal(deps.workspace, deps.cellId, { event: "consult-clear-skipped", reason: error instanceof Error ? error.message : String(error) }, deps.now);
    return [];
  }
}
function foreignConsultRefusal(toolName, consultId, cellId) {
  return "cellwork: `" + toolName + "` refused " + JSON.stringify(consultId) + " — this cell did not start" + " that consult, so it is not this cell's to settle. `cellwork_consult` answers only ids that" + " `cellwork_delegate` returned IN CELL " + cellId + " and that the consult supervisor still knows:" + " an id from `mpd_role_spawn_async` belongs to `mpd_role_consult`, a consult another cell started" + " belongs to that cell, and a process restart drops every in-memory handle — re-delegate the task" + " with `cellwork_delegate` when you need it again.";
}
function successOf(action, row, scoped = false) {
  const { error, report, ...rest } = row;
  const bounded = report === undefined || !scoped ? report : { ...report, summary: report.summary.slice(0, 1200), recommendation: report.recommendation.slice(0, 500), details: report.details.slice(0, 900), evidence: report.evidence.slice(0, 6).map((item) => item.slice(0, 160)) };
  return { ok: true, action, ...rest, ...bounded === undefined ? {} : { report: bounded }, ...error === undefined ? {} : { errorDetail: scoped ? error.slice(0, 320) : error } };
}
async function runConsultAction(deps, args) {
  const action = args.action.trim();
  if (!CONSULT_ACTIONS.includes(action))
    return { ok: false, error: "cellwork_consult: action must be `list`, `wait`, `collect` or `cancel` (got " + JSON.stringify(args.action) + ")" };
  const service = deps.service();
  if (service === undefined)
    return { ok: false, error: missingConsultsServiceRefusal("cellwork_consult") };
  if (action === "list") {
    if (typeof service.list !== "function")
      return { ok: false, error: missingConsultsServiceRefusal("cellwork_consult") };
    const answer = await Promise.resolve(service.list());
    const live = (Array.isArray(answer) ? answer : []).map((entry) => consultRowOf(entry)).filter((entry) => entry !== undefined);
    const own = deps.book.get(deps.cellId) ?? new Map;
    const consults = [];
    for (const owned2 of [...own.values()]) {
      if (owned2.owner !== undefined && owned2.owner !== deps.owner)
        continue;
      const row = live.find((entry) => entry.consultId === owned2.consultId);
      if (row === undefined) {
        forgetConsult(deps.book, deps.cellId, owned2.consultId);
        continue;
      }
      consults.push({ consultId: row.consultId, role: row.role === "" ? owned2.role : row.role, state: row.state, startedAt: row.startedAt, elapsedMs: row.elapsedMs, ...row.hostRetries === undefined ? {} : { hostRetries: row.hostRetries }, question: owned2.question });
    }
    return { ok: true, action, consults };
  }
  const consultId = args.consultId.trim();
  if (consultId === "")
    return { ok: false, error: 'cellwork_consult: `consultId` is required for action "' + action + '" — use the id `cellwork_delegate` returned, or action "list" to see this cell\'s ids' };
  const owned = ownedConsult(deps.book, deps.cellId, consultId);
  if (owned === undefined || owned.owner !== undefined && owned.owner !== deps.owner)
    return { ok: false, error: foreignConsultRefusal("cellwork_consult", consultId, deps.cellId) };
  try {
    if (action === "wait") {
      if (typeof service.wait !== "function")
        return { ok: false, error: missingConsultsServiceRefusal("cellwork_consult") };
      const bound = args.timeoutMs === undefined ? CONSULT_WAIT_DEFAULT_MS : Math.min(CONSULT_WAIT_MAX_MS, Math.max(1, Math.trunc(Number(args.timeoutMs)) || 1));
      const row2 = consultRowOf(await service.wait(consultId, bound));
      if (row2 === undefined)
        return { ok: false, error: "cellwork_consult: the `mpdConsults` service answered `wait` without a consult view for " + JSON.stringify(consultId) };
      await recordConsultRow(deps, row2, ownedConsult(deps.book, deps.cellId, consultId)?.question ?? "");
      return successOf(action, row2, owned.owner !== undefined);
    }
    if (action === "collect") {
      if (typeof service.collect !== "function")
        return { ok: false, error: missingConsultsServiceRefusal("cellwork_consult") };
      const row2 = consultRowOf(await Promise.resolve(service.collect(consultId)));
      if (row2 === undefined) {
        forgetConsult(deps.book, deps.cellId, consultId);
        return { ok: false, error: foreignConsultRefusal("cellwork_consult", consultId, deps.cellId) };
      }
      const remembered = taskOfConsult(deps, consultId);
      if (row2.state !== "running")
        forgetConsult(deps.book, deps.cellId, consultId);
      await recordConsultRow(deps, row2, remembered);
      return successOf(action, row2, owned.owner !== undefined);
    }
    if (typeof service.cancel !== "function")
      return { ok: false, error: missingConsultsServiceRefusal("cellwork_consult") };
    const row = consultRowOf(await Promise.resolve(service.cancel(consultId)));
    if (row === undefined)
      return { ok: false, error: "cellwork_consult: the `mpdConsults` service answered `cancel` without a consult view for " + JSON.stringify(consultId) };
    appendJournal(deps.workspace, deps.cellId, { event: "consult-cancelled", role: row.role, consultId }, deps.now);
    await recordConsultRow(deps, row, taskOfConsult(deps, consultId));
    return successOf(action, row, owned.owner !== undefined);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: "cellwork_consult: `" + action + "` on " + JSON.stringify(consultId) + " failed: " + message };
  }
}

// packages/mpd-cellwork-plugin/src/recon.ts
var RECON_ROLES = ["Explorer", "Researcher"];
var JOURNAL_REPORT_CHARS = 2000;
var RECON_MAX_QUESTIONS = 16;
function canonicalReconRole(role) {
  const wanted = role.trim().toLowerCase();
  return RECON_ROLES.find((candidate) => candidate.toLowerCase() === wanted);
}
function reconContext(deps) {
  return [
    "Cell " + deps.cell.cellId + " is in its planning phase. Answer the ONE question below from the repository",
    "itself: read files, search, and cite what you found by path. You cannot write, edit or run a shell;",
    "that is the point of this consult.",
    "",
    "RETURN: the evidence you found (paths and the few relevant excerpts), then a direct answer. If the",
    "question is unanswerable from the tree, say exactly what is missing rather than guessing."
  ].join(`
`);
}
function questionsOf(input, maxQuestions = RECON_MAX_QUESTIONS) {
  const hasTask = typeof input.task === "string";
  const hasQuestions = Array.isArray(input.questions);
  if (hasTask === hasQuestions)
    return { error: "cellwork_recon: supply EXACTLY ONE of `task` (one question) or `questions` (1.." + String(maxQuestions) + " questions)" };
  if (hasTask) {
    const task = String(input.task ?? "").trim();
    if (task === "")
      return { error: "cellwork_recon: the task/question is empty — one consult answers one concrete question" };
    return { questions: [task] };
  }
  const declared = Array.isArray(input.questions) ? input.questions : [];
  if (declared.length === 0)
    return { error: "cellwork_recon: `questions` is empty — ask at least one question" };
  if (declared.length > maxQuestions)
    return { error: "cellwork_recon: `questions` carries " + String(declared.length) + " entries, more than the " + String(maxQuestions) + " one call settles — split it into batches" };
  const questions = [];
  for (let index = 0;index < declared.length; index += 1) {
    const entry = declared[index];
    const text = typeof entry === "string" ? entry.trim() : "";
    if (text === "")
      return { error: "cellwork_recon: questions[" + String(index) + "] is empty — every question must be a non-empty string" };
    questions.push(text);
  }
  return { questions };
}
async function runRecon(deps, input) {
  if (deps.cell.phase === "stopped")
    return { ok: false, error: "cellwork_recon: cell " + deps.cell.cellId + " is stopped and archived — reconnaissance is refused after the mode ends" };
  const allowed = deps.caller.member === "cell-planner" || deps.caller.mode === "subcaptain";
  if (!allowed) {
    return { ok: false, error: "cellwork_recon is PLANNER/SUBCAPTAIN ONLY: this session is " + JSON.stringify(deps.caller.member === "" ? "not a cell member" : deps.caller.member) + " in mode " + JSON.stringify(deps.caller.mode) + ". Ask the planner to run the consult, or ask the captain to relay the question." };
  }
  const label = canonicalReconRole(input.role);
  if (label === undefined)
    return { ok: false, error: "cellwork_recon: role " + JSON.stringify(input.role) + " is not a read-only consult role — use exactly " + RECON_ROLES.join(" or ") };
  const asked = questionsOf(input, deps.maxQuestions ?? RECON_MAX_QUESTIONS);
  if ("error" in asked)
    return { ok: false, error: asked.error };
  const service = deps.consults;
  if (service?.start === undefined || service.settle === undefined || service.collect === undefined) {
    return { ok: false, error: missingConsultsServiceRefusal("cellwork_recon") };
  }
  const persona = deps.personaFor(label);
  const context = reconContext(deps);
  const starts = [];
  for (const question of asked.questions) {
    try {
      const answer = await service.start({
        role: label,
        task: question,
        context,
        exec: deps.exec,
        ...deps.consultMax === undefined ? {} : { maxConcurrent: deps.consultMax }
      });
      const view = consultRowOf(answer);
      if (view === undefined)
        starts.push({ question, failure: "the `mpdConsults` service answered without a consultId" });
      else
        starts.push({ question, consultId: view.consultId });
    } catch (error) {
      starts.push({ question, failure: error instanceof Error ? error.message : String(error) });
    }
  }
  const reports = await Promise.all(starts.map(async (start) => {
    if (start.consultId === undefined)
      return { question: start.question, report: "cellwork_recon: starting the " + label + " consult failed: " + String(start.failure ?? "unknown error"), stopReason: "failed" };
    try {
      await service.settle?.(start.consultId);
      const outcome = consultRowOf(await Promise.resolve(service.collect?.(start.consultId)));
      const report = reportRowOf(outcome?.report);
      if (report === undefined) {
        return { question: start.question, report: "cellwork_recon: the " + label + " consult for this question failed: " + String(outcome?.error ?? "the supervisor released no report"), stopReason: "failed" };
      }
      return {
        question: start.question,
        report: report.summary,
        stopReason: report.stopReason,
        ...report.status === "interrupted" ? { interrupted: true } : {},
        ...report.handoff === undefined ? {} : { handoff: report.handoff }
      };
    } catch (error) {
      return { question: start.question, report: "cellwork_recon: settling the " + label + " consult failed: " + (error instanceof Error ? error.message : String(error)), stopReason: "failed" };
    }
  }));
  for (const row of reports) {
    appendJournal(deps.workspace, deps.cell.cellId, {
      event: row.stopReason === "failed" ? "recon-failed" : "recon",
      role: label,
      question: row.question.slice(0, 400),
      reportChars: row.report.length,
      excerpt: row.report.slice(0, JOURNAL_REPORT_CHARS),
      stopReason: row.stopReason,
      personaInjected: persona !== null
    }, deps.now);
  }
  const single = reports.length === 1 ? reports[0] : undefined;
  const legacyOnly = input.task !== undefined && asked.questions.length === 1;
  return {
    ok: true,
    role: label.toLowerCase(),
    label,
    personaInjected: persona !== null,
    ...single === undefined ? { reports } : legacyOnly ? { report: single.report, stopReason: single.stopReason } : { reports, report: single.report, stopReason: single.stopReason }
  };
}

// packages/mpd-cellwork-plugin/src/fixed-roster.ts
function fixedSeat(value) {
  return typeof value === "object" && value !== null && "memberId" in value && typeof value.memberId === "string" && "name" in value && typeof value.name === "string" && (!("logicalName" in value) || typeof value.logicalName === "string") && (!("role" in value) || typeof value.role === "string");
}
function fixedRosterOf(ctx, checkoutRoot, sessionId) {
  const identity = ctx.get?.("mpdProjectIdentity", false);
  if (typeof identity !== "object" || identity === null || !("roster" in identity) || typeof identity.roster !== "function")
    return;
  const value = identity.roster({ checkoutRoot, sessionId });
  if (typeof value !== "object" || value === null || !("members" in value) || !Array.isArray(value.members) || !value.members.every(fixedSeat)) {
    throw new Error("project roster could not be read; no execution seats were raised");
  }
  return value.members;
}
function seatOf(owner, role, roster) {
  const exact = roster.filter((seat) => roleKey(seat.name) === roleKey(owner) || roleKey(seat.logicalName ?? seat.name) === roleKey(owner));
  const matches = exact.length === 0 && roleKey(owner) === roleKey(role) ? roster.filter((seat) => roleKey(seat.role ?? "") === roleKey(role)) : exact;
  return matches.length === 1 && roleKey(matches[0].role ?? "") === roleKey(role) ? matches[0] : undefined;
}
function fixedOwners(split, roster) {
  if (roster.length === 0)
    return split;
  const tasks = split.tasks.map((task) => {
    const owner = task.member.trim() || task.ownerRole.trim();
    const seat = seatOf(owner, task.ownerRole, roster);
    if (seat === undefined)
      throw new Error(`unresolved fixed owner ${JSON.stringify(owner)} for ${JSON.stringify(task.ownerRole)}; name a compatible declared member or ask the project captain to declare one via agent_teams_plan action roster, then resubmit the split`);
    return { ...task, member: seat.name };
  });
  for (const task of tasks) {
    if (task.kind === "review" && tasks.some((candidate) => candidate.kind !== "review" && task.blockedBy.includes(candidate.key) && task.member === candidate.member)) {
      throw new Error(`review ${JSON.stringify(task.key)} resolves to the same fixed seat as its writer; select an independent verifier and resubmit the split`);
    }
  }
  return { ...split, tasks };
}

// packages/mpd-cellwork-plugin/src/activate.ts
import { existsSync as existsSync5, readdirSync as readdirSync3, readFileSync as readFileSync5 } from "node:fs";
import { join as join6 } from "node:path";

// packages/mpd-team-core-plugin/src/team-store.ts
import { join as join5 } from "node:path";
function teamRoot(workspace) {
  return join5(workspace, ".mpd", "team");
}
function teamsDir(workspace) {
  return join5(teamRoot(workspace), "teams");
}
function teamRecordPath(workspace, teamId) {
  return join5(teamsDir(workspace), sanitizeId(teamId) + ".json");
}
function sanitizeId(value) {
  const cleaned = String(value).replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[.-]+/, "").replace(/-+$/, "");
  return cleaned === "" ? "unnamed" : cleaned;
}
var teamStateObservers = new Set;
var PROCESS_ID_TAG = Math.random().toString(36).slice(2, 6);

// packages/mpd-cellwork-plugin/src/dispatch.ts
function nameKey(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
function resolveMemberName(members, name) {
  const entries = Object.entries(members);
  const byKey = entries.find(([key2]) => key2 === name);
  if (byKey !== undefined)
    return { key: byKey[0], member: byKey[1] };
  const byName = entries.find(([, member]) => member.name === name);
  if (byName !== undefined)
    return { key: byName[0], member: byName[1] };
  const key = nameKey(name);
  if (key === "")
    return;
  const normalized = entries.filter(([entryKey, member]) => nameKey(entryKey) === key || nameKey(member.name) === key);
  return normalized.length === 1 ? { key: normalized[0][0], member: normalized[0][1] } : undefined;
}
function fenceReasonOf(member) {
  if (member === undefined)
    return;
  if (member.fenced === true) {
    return "the compaction barrier gave up and fenced it" + (typeof member.fencedReason === "string" && member.fencedReason !== "" ? " (" + member.fencedReason + ")" : "");
  }
  if (member.mode === "checkpoint")
    return "its mode is `checkpoint` — the seat is fenced to the handoff tools until the barrier compacts it";
  if (member.handoffReady === true)
    return "a handoff is already written and waiting for the compaction barrier";
  if (member.mode === "subcaptain")
    return "the compaction barrier reopened it onto a fresh child (`subcaptain`), so it counts as working only while that child is a live agent";
  return;
}
function contractRelativePath(cellId, boardId) {
  return [".mpd", "cellwork", cellId, "contracts", boardId + ".md"].join("/");
}
function sendThroughExecutor(executor, captainAgent) {
  if (executor === undefined || typeof executor.send !== "function")
    return;
  return async (handle, content) => {
    await executor.send(captainAgent, handle, content);
  };
}

// packages/mpd-cellwork-plugin/src/staging.ts
var PLANNER_MEMBER = "cell-planner";
var SPLITTER_MEMBER = "cell-splitter";
var PLANNER_ROLE = "Planner";
var SPLITTER_ROLE = "Lead";
var REQUIREMENTS_TASK_SUBJECT = "Requirements interview and agreed requirements document";
var SPLIT_TASK_SUBJECT = "Measured task split from the agreed requirements";
var ANALYST_MEMBER_PREFIX = "cell-analyst-";
var MAX_PLANNING_ANALYSTS = 8;
var ANALYST_ROLES = ["Explorer", "Researcher"];
function planningAnalystCount(config) {
  const declared = config.planningAnalysts;
  if (!Number.isInteger(declared) || declared < 0 || declared > MAX_PLANNING_ANALYSTS)
    return DEFAULT_CELLWORK_CONFIG.planningAnalysts;
  return declared;
}
function analystMemberName(index) {
  return ANALYST_MEMBER_PREFIX + String(index);
}
function analystRole(index) {
  return ANALYST_ROLES[(index - 1) % ANALYST_ROLES.length] ?? ANALYST_ROLES[0] ?? "Explorer";
}
function analysisTaskSubject(index) {
  return "analysis-" + String(index);
}
var REQUIRED_SECTION_NAMES = ["Goal", "Non-goals", "Users / consumers", "Constraints", "Acceptance criteria", "Open questions"];
function textField2(record, key) {
  const value = record?.[key];
  return typeof value === "string" ? value : "";
}
function createdMembers(value) {
  const created = typeof value.created === "object" && value.created !== null ? value.created : {};
  const rows = Array.isArray(created.members) ? created.members : [];
  return rows.filter((row) => typeof row === "object" && row !== null).map((row) => ({ name: textField2(row, "name"), id: textField2(row, "id") })).filter((row) => row.name !== "");
}
function createdTasks(value) {
  const created = typeof value.created === "object" && value.created !== null ? value.created : {};
  const rows = Array.isArray(created.tasks) ? created.tasks : [];
  return rows.filter((row) => typeof row === "object" && row !== null).map((row) => ({ subject: textField2(row, "subject"), id: textField2(row, "id") }));
}
function plannerPrompt(deps) {
  const persona = deps.personaFor(PLANNER_ROLE);
  return [
    ...persona === null ? [] : [persona, ""],
    "[mpd-cellwork] You are cell-planner, the requirements interviewer of cell " + deps.cell.cellId + ".",
    "",
    "OBJECTIVE (the user's own words):",
    deps.cell.objective,
    "",
    "YOUR JOB: run a SOCRATIC interview with the user and produce ONE agreed requirements document. You",
    "never implement, never split the work, and never answer a question that belongs to the user.",
    "",
    "THE PROTOCOL:",
    "1. Ask the USER ONE question at a time. Never bundle questions — this rule is about the interview ONLY;",
    "   it never limits how many AGENTS you consult, delegate to or mail at once (see MAXIMUM PARALLELISM).",
    "2. When the answer arrives, REFLECT IT BACK in one sentence and ask for confirmation when it changes scope.",
    "3. Surface EDGE CASES explicitly: failure modes, empty states, who is NOT served, what is out of scope.",
    "4. Agree a DEFINITION OF DONE (acceptance criteria a verifier could check), not adjectives.",
    "5. Close only when all six sections are filled: " + REQUIRED_SECTION_NAMES.join(" · ") + ".",
    "",
    "THE RELAY (you cannot talk to the user directly):",
    '- Ask the captain with ONE STRUCTURED question: `cellwork_send {to:"captain", subject, body, kind:"question",',
    '  options:[{label:"A. …"},{label:"B. …"}]}`. The offered labels are what the captain relays to the user,',
    "  so give every label its own ordinal (`A. …`, `B. …`) and state in `body` what you need decided.",
    "- Read the captain's reply with `cellwork_inbox`: it renders the `answer` block with the selected label(s)",
    '  VERBATIM. Answer the captain the same way: `kind:"answer", replyTo:<the question\'s message id>, selected:[…]`.',
    "- Then WAIT for the captain's answer. Do not invent an answer, do not proceed on an assumption.",
    "- If reconnaissance is needed before you can ask a good question, call `cellwork_recon`",
    '  {role:"Explorer"|"Researcher", task} — a one-shot READ-ONLY consult; you get its report back. Pass',
    "  `questions:[…]` (1..8) instead of `task` to settle several at once.",
    "  For side-work you do not have to read immediately, `cellwork_delegate` starts a BATCH of BACKGROUND",
    "  consults in one call (the per-call bound is `cellwork.delegate.maxTasks`) and returns their ids; collect",
    "  them with `cellwork_consult`.",
    ...PLANNER_RECON_LINES,
    "MAXIMUM PARALLELISM — MANY agents is the default, FEW is never the optimisation:",
    ...deps.planningSeats.length === 0 ? [] : [
      "- The analysis lanes " + deps.planningSeats.map((name) => "`" + name + "`").join(" · ") + " are ALREADY running for you and mail their findings",
      "  to you and to `cell-splitter`. Do not re-derive what they were sent for, and do not wait idle for them:",
      "  keep interviewing while they work."
    ],
    "- Fan the analysis OUT: `cellwork_recon` {role, questions:[…]} settles SEVERAL questions in one call, and",
    "  `cellwork_delegate` starts a BATCH of background consults in ONE call. Run INDEPENDENT investigations",
    "  CONCURRENTLY — never one-at-a-time — and start every lane the objective's unknowns justify.",
    "- DO NOT reduce the number of agents, lanes or consults to save tokens: MORE AGENTS IS THE DEFAULT, and",
    "  token economy is explicitly not a constraint of this mode. The only budget that binds you is the",
    "  per-TASK context measurement the splitter applies to the graph — never the number of agents you raise.",
    '- `cellwork_consult` {action:"list"|"wait"|"collect"|"cancel"} is how you settle them. A failed or',
    "  abandoned lane is REPORTED to the captain, who closes it — it is never a reason to start fewer lanes.",
    "",
    "THE DOCUMENT: write `<cell>/requirements.md` under the cell directory with these headings exactly:",
    "  ## Goal · ## Non-goals · ## Users / consumers · ## Constraints · ## Acceptance criteria · ## Open questions",
    "Every section must carry real content; an empty section will be refused.",
    'Then call `cellwork_requirements {action:"finalize"}` (pass `content` instead of writing the file if that',
    "is easier). A finalized revision unblocks the splitter.",
    "",
    "YOUR TOOLS: `cellwork_recon`, `cellwork_delegate`, `cellwork_consult`, `cellwork_requirements`,",
    "`cellwork_status`, `cellwork_send`/`agent_teams_mail`.",
    "Do NOT call `ask_user_question` (that is the captain's surface) and do NOT submit a split."
  ].join(`
`);
}
function splitterPrompt(deps) {
  const persona = deps.personaFor(SPLITTER_ROLE);
  const gates = deps.config.contractGates.length === 0 ? "(the repository's own declared gates)" : deps.config.contractGates.join(" · ");
  return [
    ...persona === null ? [] : [persona, ""],
    "[mpd-cellwork] You are cell-splitter, the task-graph designer of cell " + deps.cell.cellId + ".",
    "",
    "OBJECTIVE (the user's own words):",
    deps.cell.objective,
    "",
    "YOUR JOB: turn the FINALIZED requirements document into a task graph, submit it with `cellwork_split`,",
    "and fix whatever the plugin's measured refusal names. You never implement and never own a work task.",
    "",
    "READ FIRST: `<cell>/requirements.md` (the agreed scope) and `cellwork_status` (the current",
    "requirementsRevision — pass it as `revision`). If the document is still revision 0, the interview is not",
    "closed yet: wait for the captain's dispatch instead of inventing scope.",
    "",
    "THE GRAPH — one object per task, exactly these fields:",
    "  {key, subject, description, kind, ownerRole, member, writeScopes, blockedBy, inputs, verify}",
    "  · key: stable (`T1`, `auth-core`, …); it becomes the contract file name.",
    "  · kind: requirement | work | review | repair | integration (omitted means work).",
    "  · ownerRole: a ROSTER role name (Senior Engineer, Deep Worker, Junior Engineer, Reviewer, …) or a cell",
    "    role (cell-planner, cell-splitter). It is the role the executor routes the member by.",
    ...deps.fixedRoster && deps.fixedRoster.length > 0 ? [
      "FIXED EXECUTION MEMBERS: choose a compatible name from this list. Busy members queue tasks; do not invent extra names:",
      ...deps.fixedRoster.map((seat) => `  ${JSON.stringify(seat.name)} (${seat.role ?? "role unpinned"})`),
      "  Ask the project captain for an explicit roster change if no compatible member is available."
    ] : [],
    "  · member: the BOARD MEMBER the task is raised for — THE PARALLELISM SWITCH. Omit it and the role",
    "    spelling IS the member, so that role runs ONE seat and its tasks queue behind one another. Name it",
    "    (`Reviewer-2`, `Reviewer-3`, …) and THAT NAME is a separate seat, so several seats may share one",
    "    ownerRole and run at the same time. Tasks that can be ready at the SAME time on one ownerRole MUST",
    "    declare DIFFERENT member names; tasks that are ordered by the graph may share one.",
    "  · writeScopes: the paths the task will touch; code tasks MUST declare them.",
    "  · blockedBy: an array of task KEYS ([] is an explicit root) — or `independent: true`. A task that",
    "    answers neither is refused.",
    "  · inputs: workspace-relative file paths the owner must read. THE PLUGIN MEASURES THEM (`stat` + a",
    "    16 KiB sample), so a huge file is refused with real bytes instead of a guess.",
    "  · verify: true for every code-producing task. EACH verify:true TASK NEEDS EXACTLY ONE review task",
    '    whose `kind` is "review", whose `blockedBy` contains that task\'s key, and whose ownerRole is a',
    "    DIFFERENT role — the verifier must not be the writer.",
    "",
    "SEATS: at most `cellwork.seats.maxPerRole` (" + String(deps.config.seatsMaxPerRole) + ") seats per base role and `cellwork.seats.max` (" + String(deps.config.seatsMax) + ") execution",
    "seats per cell, planning seats excluded. Aim the graph BELOW both caps: a role whose ready tasks outnumber",
    "its declared members is serialised, and the plugin will say so as a NON-FATAL warning (role, width,",
    "declared names) on the verdict you get back — it never refuses the graph for it.",
    "",
    "NEVER reduce the number of agents or lanes to save tokens: a larger, more parallel graph is the GOAL,",
    "and graph size is not a cost here. The only thing the budget bounds is ONE task's size.",
    "",
    "TWO HARD GRAPH RULES: the dependency graph must be ACYCLIC, and two tasks may share a write scope only",
    "when a dependency edge orders them (otherwise one task must cut its scope or depend on the other).",
    "",
    "THE BUDGET (the plugin enforces it, you cannot argue with it): each task's measured estimate must fit",
    "`floor(window * " + String(deps.config.windowFraction) + ")` AND leave room for the model's max output plus " + String(deps.config.compactionHeadroomTokens) + " tokens of",
    "compaction headroom inside the model's own context window. The window is READ from the model catalog,",
    "never assumed. Tasks owned by the same role share that role's route.",
    "IT BOUNDS ONE TASK'S SIZE — never the task COUNT and never the number of seats or agents you declare.",
    "A REFUSAL RETURNS A PER-TASK BREAKDOWN (input bytes → tokens, budget, excess). Do not resubmit the same",
    "graph: SPLIT the task (into MORE parallel tasks, not fewer), cut the declared inputs, or move work to a",
    "larger-window owner role.",
    "",
    "FROZEN CONTRACTS: each code task's verification contract will list its write scopes and these gate",
    "commands for the verifier: " + gates + ".",
    "",
    'SUBMIT: `cellwork_split {action:"submit", revision:<requirementsRevision>, tasks:[…]}`; then read the',
    'verdict with `cellwork_split {action:"show"}`. On acceptance the captain materialises the graph.',
    "Ambiguity in the requirements goes back to the planner THROUGH THE CAPTAIN — mail the captain; do not",
    "invent scope."
  ].join(`
`);
}
function analystPrompt(deps, index) {
  const name = analystMemberName(index);
  const role = analystRole(index);
  const persona = deps.personaFor(role);
  return [
    ...persona === null ? [] : [persona, ""],
    "[mpd-cellwork] You are " + name + ", analysis lane " + String(index) + " of cell " + deps.cell.cellId + ".",
    "",
    "OBJECTIVE (the user's own words):",
    deps.cell.objective,
    "",
    "YOUR JOB: RECONNOITRE the workspace for the facts the requirements interview and the task split are",
    "missing, then REPORT them. You are a READ-ONLY lane: never write, edit, rename or move a file, never run",
    "a mutating command, and never own a code task. A finding is a path, the excerpt that matters and the",
    "conclusion — not a tour of the repository.",
    "",
    "WHAT TO ANSWER FIRST (then follow whatever the objective makes urgent):",
    "1. WHERE the objective's code already lives: the packages, entry points, tests and the file that would",
    "   change first, with line references.",
    "2. WHICH gates and tests already exist that a task's verifier must run, and where they are declared.",
    "3. WHAT must be EXTENDED rather than re-created, and which existing patterns the implementation follows.",
    "4. WHICH constraints would change the SPLIT itself: shared files, generated code, `dist/`, migrations,",
    "   lockfiles — anything two writers would collide on.",
    "",
    "MAIL THE FINDINGS — one message to EACH planning seat, never one message per fact:",
    '  `cellwork_send {to:"cell-planner", subject:"analysis-' + String(index) + ': <one line>", body:"<findings>"}`',
    '  `cellwork_send {to:"cell-splitter", subject:"analysis-' + String(index) + ': <one line>", body:"<findings>"}`',
    'Then close your own board task: `agent_teams_task {action:"complete", task_id:<this task\'s id>}`.',
    "If the objective is too wide for one lane, FAN OUT instead of narrowing your pass: `cellwork_delegate`",
    "starts background read-only consults (Explorer/Researcher) in ONE call, and independent consults run",
    "concurrently. More lanes is the default; token economy is not a constraint of this mode.",
    "",
    "YOUR TOOLS: `read`, `grep`, `glob`, `cellwork_send`, `cellwork_inbox`, `cellwork_delegate`,",
    "`agent_teams_task`. You cannot write files, you do not ask the user questions, and—because you are a",
    "READ-ONLY lane—you judge the tree as you find it rather than changing it."
  ].join(`
`);
}
function analystTaskDescription(cell, index) {
  return [
    "Analysis lane " + String(index) + " of cell " + cell.cellId + ": reconnoitre the objective and report the",
    "facts the requirements interview and the task split are missing.",
    "Answer, with paths and line references: where the existing code lives, which gates/tests already cover",
    "it, what must be extended rather than re-created, and which shared files constrain the split.",
    "MAIL the findings to `cell-planner` AND `cell-splitter` (`cellwork_send`) before you finish.",
    "You are READ-ONLY: write no file and own no code task.",
    'CLOSE THE TASK with `agent_teams_task {action:"complete", task_id:<this task>}` once both mails are sent.'
  ].join(`
`);
}
function analysisLaneOfSubject(subject) {
  const match = /^analysis-(\d+)$/.exec(subject.trim());
  return match === null ? 0 : Number(match[1] ?? 0);
}
function analysisLaneOfMember(name) {
  const match = new RegExp("^" + ANALYST_MEMBER_PREFIX + "(\\d+)$").exec(name.trim());
  return match === null ? 0 : Number(match[1] ?? 0);
}
function rowsOf(record, key) {
  if (typeof record !== "object" || record === null)
    return [];
  const rows = record[key];
  if (!Array.isArray(rows))
    return [];
  return rows.filter((row) => typeof row === "object" && row !== null);
}
function subjectsOf(rows) {
  return rows.map((row) => typeof row === "object" && row !== null ? textField2(row, "subject") : "");
}
function namesOfRows(rows) {
  return rows.map((row) => typeof row === "object" && row !== null ? textField2(row, "name") : "");
}
function carriedAnalysisLanes(subjects, members) {
  const lanes = new Set;
  for (const subject of subjects) {
    const lane = analysisLaneOfSubject(subject);
    if (lane > 0)
      lanes.add(lane);
  }
  for (const member of members) {
    const lane = analysisLaneOfMember(member);
    if (lane > 0)
      lanes.add(lane);
  }
  return [...lanes].sort((left, right) => left - right);
}
function convergedAnalysisLanes(configured, carried) {
  if (carried.length > 0)
    return [...carried].sort((left, right) => left - right);
  const lanes = [];
  for (let index = 1;index <= configured; index += 1)
    lanes.push(index);
  return lanes;
}
function planBlockersOf(row) {
  for (const key of ["blockedBy", "blocked_by"]) {
    const value = row[key];
    if (Array.isArray(value))
      return value.map((entry) => String(entry));
  }
  return;
}
function planningSeats(deps, lanes) {
  const seats = [
    { name: PLANNER_MEMBER, role: PLANNER_ROLE, prompt: plannerPrompt({ cell: deps.cell, personaFor: deps.personaFor, planningSeats: lanes.map((lane) => analystMemberName(lane)) }) },
    { name: SPLITTER_MEMBER, role: SPLITTER_ROLE, prompt: splitterPrompt(deps) }
  ];
  for (const lane of lanes) {
    seats.push({ name: analystMemberName(lane), role: analystRole(lane), prompt: analystPrompt(deps, lane) });
  }
  return seats;
}
async function stagePlanningTeam(deps) {
  const call = async (arguments_) => {
    const result = await deps.dsh.executeTool({ name: "agent_teams_plan", arguments: arguments_, agent: deps.captainAgent });
    if (!result.ok)
      return { ok: false, error: typeof result.error === "string" ? result.error : "the agent_teams_plan call failed" };
    return { ok: true, value: typeof result.value === "object" && result.value !== null ? result.value : {} };
  };
  const existingTeamId = deps.cell.teamId;
  const retryStatus = existingTeamId === "" || deps.cell.splitTaskId ? undefined : await call({ action: "status" });
  const retryPlan = retryStatus?.ok === true && typeof retryStatus.value.plan === "object" && retryStatus.value.plan !== null ? retryStatus.value.plan : undefined;
  const retryActivation = textField2(retryPlan, "name") === "cell " + deps.cell.cellId && typeof retryPlan?.activation === "object" && retryPlan.activation !== null ? retryPlan.activation : undefined;
  if (existingTeamId !== "" && textField2(retryActivation, "teamId") !== existingTeamId) {
    const record = deps.teams()?.get?.(deps.workspace, existingTeamId);
    const ticket2 = await resolveSplitTicket(deps, existingTeamId, "", false);
    if (ticket2.boardReadable && ticket2.splitTaskId === "")
      return { ok: false, error: "the planning team " + existingTeamId + " is on this cell's record but " + ticket2.repairError, teamId: existingTeamId, planName: "cell " + deps.cell.cellId, partial: true };
    return {
      ok: true,
      alreadyStaged: true,
      teamId: existingTeamId,
      tasks: { splitId: ticket2.splitTaskId },
      ...ticket2.ownerRepaired ? { ownerRepaired: true } : {},
      ...ticket2.repairError === "" ? {} : { ownerRepairError: ticket2.repairError },
      ...record === undefined ? {} : {
        members: Object.fromEntries(planningSeats(deps, resumedLanes(record)).map((seat) => [seat.name, planningMemberRow(seat.name, seat.role, deps.cell, deps.now)]))
      }
    };
  }
  const planName = "cell " + deps.cell.cellId;
  const status = retryStatus ?? await call({ action: "status" });
  if (!status.ok)
    return { ok: false, error: "cellwork could not read the session's team state: " + status.error };
  const staged = status.value.plan;
  const plan = typeof staged === "object" && staged !== null ? staged : undefined;
  const resumable = plan !== undefined && textField2(plan, "name") === planName;
  const approvedAlready = resumable && plan?.activation === undefined && textField2(plan, "approvedAt") !== "";
  if (plan !== undefined && !resumable) {
    if (textField2(plan, "approvedAt") !== "") {
      return { ok: false, error: "a team plan is already APPROVED in this session; cellwork needs the staging slot free — finish or archive that team first" };
    }
    const stagedRows = (Array.isArray(plan.members) ? plan.members.length : 0) + (Array.isArray(plan.tasks) ? plan.tasks.length : 0);
    if (stagedRows > 0) {
      return { ok: false, error: "a different team plan is already staged in this session (" + String(stagedRows) + " row(s)); approve or delete it before starting cellwork" };
    }
  }
  if (approvedAlready) {
    const liveTeam = typeof status.value.team === "object" && status.value.team !== null ? status.value.team : undefined;
    const recoveredId = textField2(liveTeam, "teamId");
    if (recoveredId === "") {
      return { ok: false, error: "the planning plan " + planName + ' is APPROVED but the session reports no team id — inspect `agent_teams_plan {action:"status"}` before retrying', planName, partial: true };
    }
    const roster = Array.isArray(liveTeam?.members) ? liveTeam.members.filter((row) => typeof row === "object" && row !== null) : [];
    const recoveredLanes = carriedAnalysisLanes(subjectsOf(rowsOf(liveTeam, "tasks")), namesOfRows(roster));
    const recovered = {};
    for (const seat of planningSeats(deps, recoveredLanes)) {
      const row = roster.find((candidate) => textField2(candidate, "name") === seat.name);
      if (row !== undefined) {
        recovered[seat.name] = livePlanningMemberRow(seat.name, seat.role, textField2(row, "executorRef") === "" ? textField2(row, "id") : textField2(row, "executorRef"), deps.cell, deps.now);
        continue;
      }
      const appended = await call({ action: "add_member", member: { name: seat.name, role: seat.role, scope: "run", description: seat.name + " (" + seat.role + ")", prompt: seat.prompt } });
      if (!appended.ok) {
        return { ok: false, error: "the planning team " + recoveredId + " is approved but " + seat.name + " could not be raised: " + appended.error, planName, teamId: recoveredId, partial: true };
      }
      recovered[seat.name] = livePlanningMemberRow(seat.name, seat.role, textField2(appended.value, "spawned"), deps.cell, deps.now);
    }
    const liveSubjects = new Set(subjectsOf(rowsOf(liveTeam, "tasks")));
    for (const lane of recoveredLanes) {
      const subject = analysisTaskSubject(lane);
      if (liveSubjects.has(subject))
        continue;
      const appendedTask = await call({ action: "create_task", task: { subject, description: analystTaskDescription(deps.cell, lane), kind: "work", owner: analystMemberName(lane), blocked_by: [] } });
      if (!appendedTask.ok) {
        return { ok: false, error: "the planning team " + recoveredId + " is approved but " + subject + " could not be staged for " + analystMemberName(lane) + ": " + appendedTask.error, planName, teamId: recoveredId, partial: true };
      }
    }
    const recoveredTicket = await resolveSplitTicket(deps, recoveredId, "", false);
    if (recoveredTicket.boardReadable && recoveredTicket.splitTaskId === "")
      return { ok: false, error: "the planning team " + recoveredId + " is approved but " + recoveredTicket.repairError, teamId: recoveredId, members: recovered, planName, partial: true };
    return { ok: true, alreadyStaged: true, teamId: recoveredId, members: recovered, tasks: { splitId: recoveredTicket.splitTaskId }, planName, ...recoveredTicket.ownerRepaired ? { ownerRepaired: true } : {}, ...recoveredTicket.repairError === "" ? {} : { ownerRepairError: recoveredTicket.repairError } };
  }
  if (!resumable) {
    if (typeof status.value.team === "object" && status.value.team !== null) {
      return { ok: false, error: "this session already drives team " + textField2(status.value.team, "teamId") + "; cellwork requires its own fresh team" };
    }
    const created = await call({ action: "create", name: planName, description: deps.cell.objective });
    if (!created.ok)
      return { ok: false, error: "cellwork could not stage the planning team: " + created.error, planName };
  }
  const presentMembers = new Set((Array.isArray(plan?.members) ? plan.members : []).map((row) => typeof row === "object" && row !== null ? textField2(row, "name") : ""));
  const stagedLanes = convergedAnalysisLanes(planningAnalystCount(deps.config), carriedAnalysisLanes(subjectsOf(rowsOf(plan, "tasks")), namesOfRows(rowsOf(plan, "members"))));
  const seats = planningSeats(deps, stagedLanes);
  const stagedSplit = rowsOf(plan, "tasks").find((row) => textField2(row, "subject") === SPLIT_TASK_SUBJECT);
  const declaredBlockers = stagedSplit === undefined ? undefined : planBlockersOf(stagedSplit);
  const unblockedLanes = declaredBlockers === undefined ? [] : stagedLanes.map(analysisTaskSubject).filter((subject) => !declaredBlockers.includes(subject));
  if (unblockedLanes.length > 0) {
    return { ok: false, error: "the plan slot's split row is not blocked by " + unblockedLanes.join(", ") + ', so the splitter could wake before those analysis lanes settle (§5.1) — a staged split row cannot be re-blocked in place; delete this cell\'s plan with `agent_teams_plan {action:"delete"}` and call `cellwork_start` again', planName, partial: true };
  }
  for (const seat of seats) {
    if (presentMembers.has(seat.name))
      continue;
    const appended = await call({ action: "add_member", member: { name: seat.name, role: seat.role, scope: "run", description: seat.name + " (" + seat.role + ")", prompt: seat.prompt } });
    if (!appended.ok)
      return { ok: false, error: "cellwork could not stage " + seat.name + ": " + appended.error, planName, partial: true };
  }
  const presentSubjects = new Set((Array.isArray(plan?.tasks) ? plan.tasks : []).map((row) => typeof row === "object" && row !== null ? textField2(row, "subject") : ""));
  if (!presentSubjects.has(REQUIREMENTS_TASK_SUBJECT)) {
    const requirements = await call({
      action: "create_task",
      task: { subject: REQUIREMENTS_TASK_SUBJECT, description: plannerTaskDescription(deps.cell), kind: "requirement", owner: PLANNER_MEMBER, blocked_by: [] }
    });
    if (!requirements.ok)
      return { ok: false, error: "cellwork could not stage the requirements task: " + requirements.error, planName, partial: true };
  }
  for (const lane of stagedLanes) {
    const subject = analysisTaskSubject(lane);
    if (presentSubjects.has(subject))
      continue;
    const analysis = await call({
      action: "create_task",
      task: { subject, description: analystTaskDescription(deps.cell, lane), kind: "work", owner: analystMemberName(lane), blocked_by: [] }
    });
    if (!analysis.ok)
      return { ok: false, error: "cellwork could not stage analysis task " + subject + ": " + analysis.error, planName, partial: true };
  }
  if (!presentSubjects.has(SPLIT_TASK_SUBJECT)) {
    const blockers = [REQUIREMENTS_TASK_SUBJECT, ...stagedLanes.map(analysisTaskSubject)];
    const split = await call({
      action: "create_task",
      task: { subject: SPLIT_TASK_SUBJECT, description: splitterTaskDescription(deps.cell), kind: "work", owner: SPLITTER_MEMBER, blocked_by: blockers }
    });
    if (!split.ok)
      return { ok: false, error: "cellwork could not stage the split task: " + split.error, planName, partial: true };
  }
  const approved = await call({ action: "approve" });
  if (!approved.ok)
    return { ok: false, error: "cellwork could not approve the planning team: " + approved.error, planName, partial: true };
  const team = typeof approved.value.team === "object" && approved.value.team !== null ? approved.value.team : undefined;
  const teamId = textField2(team, "teamId");
  const raised = createdMembers(approved.value);
  const posted = createdTasks(approved.value);
  const stoppedAt = textField2(approved.value, "stoppedAt");
  const members = {};
  for (const row of raised) {
    const seat = seats.find((candidate) => candidate.name === row.name);
    if (seat === undefined)
      continue;
    members[row.name] = {
      name: row.name,
      role: seat.role,
      sessionId: row.id,
      executorRef: row.id,
      mode: "member",
      handoffReady: false,
      handoffs: 0,
      joinedAt: deps.now.toISOString()
    };
  }
  if (teamId === "")
    return { ok: false, error: 'the planning team was approved but the answer carried no team id — inspect `agent_teams_plan {action:"status"}` before retrying', planName, partial: true };
  if (stoppedAt !== "") {
    return { ok: false, error: "the planning team " + teamId + " was approved but a member could not be raised (" + stoppedAt + '); the record exists — inspect `agent_teams_plan {action:"status"}` and repair it', teamId, members, planName, partial: true };
  }
  const postedId = (subject) => posted.find((row) => row.subject === subject)?.id ?? "";
  const answeredSplitId = postedId(SPLIT_TASK_SUBJECT) === "" ? posted[stagedLanes.length + 1]?.id ?? "" : postedId(SPLIT_TASK_SUBJECT);
  const ticket = await resolveSplitTicket(deps, teamId, answeredSplitId, true);
  const splitId = ticket.splitTaskId === "" ? answeredSplitId : ticket.splitTaskId;
  if (ticket.boardReadable && splitId === "")
    return { ok: false, error: "the planning team " + teamId + " was approved but " + ticket.repairError, teamId, members, planName, partial: true };
  if (ticket.repairError !== "") {
    return { ok: false, error: ticket.repairError, teamId, members, planName, tasks: { splitId }, ownerRepairError: ticket.repairError, partial: true };
  }
  return {
    ok: true,
    teamId,
    members,
    tasks: { requirementsId: postedId(REQUIREMENTS_TASK_SUBJECT), splitId },
    ...ticket.ownerRepaired ? { ownerRepaired: true } : {}
  };
}
function resumedLanes(record) {
  return carriedAnalysisLanes(subjectsOf(rowsOf(record, "tasks")), namesOfRows(rowsOf(record, "members")));
}
function livePlanningMemberRow(name, role, handle, cell, now) {
  const base = planningMemberRow(name, role, cell, now);
  return handle === "" ? base : { ...base, sessionId: handle, executorRef: handle };
}
function planningMemberRow(name, role, cell, now) {
  const known = cell.members[name];
  return { name, role, sessionId: known?.sessionId ?? "", executorRef: known?.executorRef ?? "", mode: "member", handoffReady: known?.handoffReady ?? false, handoffs: known?.handoffs ?? 0, joinedAt: known?.joinedAt ?? now.toISOString(), ...known?.adopted === true ? { adopted: true } : {} };
}
function plannerTaskDescription(cell) {
  return [
    "Run the Socratic requirements interview for cell " + cell.cellId + " and produce ONE agreed document.",
    "Ask the user through the captain, one question at a time; never answer for them.",
    "Required sections: " + REQUIRED_SECTION_NAMES.join(", ") + ".",
    'Write `<cell>/requirements.md`, then call `cellwork_requirements {action:"finalize"}`.',
    'CLOSE THE TASK with `agent_teams_task {action:"complete", task_id:<this task>}` when the revision is accepted.'
  ].join(`
`);
}
function splitterTaskDescription(cell) {
  return [
    "Turn the FINALIZED requirements document of cell " + cell.cellId + " into a measured task graph.",
    'Submit `cellwork_split {action:"submit", revision:<requirementsRevision>, tasks:[…]}` (shape in your prompt).',
    "Every verify:true task needs exactly one review task, blocked by it, owned by a DIFFERENT role.",
    "Fix every refusal the measured breakdown names; then close the task with",
    '`agent_teams_task {action:"complete", task_id:<this task>}` once a split revision is ACCEPTED.'
  ].join(`
`);
}
var TERMINAL_TICKET_STATUSES = ["completed", "failed", "cancelled"];
var SPLIT_TICKET_REPAIR = 'agent_teams_task {action:"claim", claimant:"cell-splitter"}';
function findSplitTicket(rows, splitTaskId, liveOnly) {
  const live = (row) => !TERMINAL_TICKET_STATUSES.includes(String(row.status ?? ""));
  const recorded = splitTaskId === "" ? undefined : rows.find((row) => String(row.id ?? "") === splitTaskId);
  if (recorded !== undefined && (!liveOnly || live(recorded)))
    return recorded;
  const owned = rows.filter((row) => roleKey(String(row.owner ?? "")) === roleKey(SPLITTER_MEMBER));
  return owned.find(live) ?? (liveOnly ? undefined : owned[0]);
}
async function resolveSplitTicket(deps, teamId, preferredId, liveOnly) {
  const record = deps.teams()?.get?.(deps.workspace, teamId);
  if (typeof record !== "object" || record === null) {
    return { splitTaskId: "", ownerRepaired: false, repairError: "", boardReadable: false };
  }
  const rows = Array.isArray(record.tasks) ? record.tasks.filter((row2) => typeof row2 === "object" && row2 !== null) : [];
  const recorded = (deps.cell.splitTaskId ?? "").trim();
  const preferred = preferredId.trim();
  const row = (recorded === "" ? undefined : findSplitTicket(rows, recorded, liveOnly)) ?? (preferred === "" ? undefined : findSplitTicket(rows, preferred, liveOnly)) ?? findSplitTicket(rows, "", liveOnly);
  if (row === undefined)
    return { splitTaskId: "", ownerRepaired: false, repairError: "no split ticket is on the board — repair it with `" + SPLIT_TICKET_REPAIR + "`", boardReadable: true };
  const splitTaskId = String(row.id ?? "");
  const owner = String(row.owner ?? "").trim();
  if (owner !== "" || splitTaskId === "")
    return { splitTaskId, ownerRepaired: false, repairError: "", boardReadable: true };
  try {
    const claimed = await deps.dsh.executeTool({ name: "agent_teams_task", arguments: { action: "claim", task_id: splitTaskId, claimant: SPLITTER_MEMBER }, agent: deps.captainAgent });
    if (!claimed.ok)
      return { splitTaskId, ownerRepaired: false, repairError: "the ownerless split ticket " + splitTaskId + " could not be claimed (" + String(claimed.error) + ") — repair it with `" + SPLIT_TICKET_REPAIR + "`", boardReadable: true };
    return { splitTaskId, ownerRepaired: true, repairError: "", boardReadable: true };
  } catch (error) {
    return { splitTaskId, ownerRepaired: false, repairError: "the ownerless split ticket " + splitTaskId + " could not be claimed (" + (error instanceof Error ? error.message : String(error)) + ") — repair it with `" + SPLIT_TICKET_REPAIR + "`", boardReadable: true };
  }
}

// packages/mpd-cellwork-plugin/src/elastic.ts
import { readFileSync as readFileSync4 } from "node:fs";
function seatCapsOf(config) {
  const perRole = Number.isFinite(config.seatsMaxPerRole) && config.seatsMaxPerRole >= 1 ? Math.floor(config.seatsMaxPerRole) : 1;
  const total = Number.isFinite(config.seatsMax) && config.seatsMax >= 1 ? Math.floor(config.seatsMax) : 1;
  return { perRole, total };
}
function isPlanningSeatName(name) {
  const key = roleKey(name);
  return key === "cell-planner" || key === "cell-splitter" || key.startsWith("cell-analyst");
}
function baseSeatName(name) {
  const trimmed = name.trim();
  const match = /^(.*\S)-([0-9]+)$/.exec(trimmed);
  if (match === null)
    return trimmed;
  const ordinal = Number(match[2]);
  return Number.isFinite(ordinal) && ordinal >= 2 ? match[1] : trimmed;
}
function rosterRoleFor(base, rosterRoles, recordedRoles, personaFor) {
  const key = roleKey(base);
  if (key === "")
    return;
  const canonical = rosterRoles.find((role) => roleKey(role) === key);
  if (canonical !== undefined)
    return canonical;
  if (rosterRoles.length > 0)
    return;
  const recorded = recordedRoles.find((role) => roleKey(role) === key);
  if (recorded === undefined)
    return;
  return personaFor(recorded) === null ? undefined : recorded;
}
function seatProjectionOf(cell, config) {
  const rows = Object.values(cell.members);
  const planning = rows.filter((member) => isPlanningSeatName(member.name)).length;
  const caps = seatCapsOf(config);
  return {
    execution: rows.length - planning,
    planning,
    cap: caps.total,
    capPerRole: caps.perRole,
    grown: rows.filter((member) => member.grown === true).length
  };
}
function seatCapReason(owner, cap, value) {
  const key = cap === "perRole" ? "cellwork.seats.maxPerRole" : "cellwork.seats.max";
  return "declared owner " + JSON.stringify(owner) + " is BUSY and the seat cap (" + key + "=" + String(value) + ") is reached";
}
function lastSeatGrowthRefusalOf(workspace, cellId) {
  let text;
  try {
    text = readFileSync4(journalPath(workspace, cellId), "utf8");
  } catch {
    return;
  }
  const lines = text.split(`
`);
  for (let index = lines.length - 1;index >= 0; index--) {
    const line = lines[index];
    if (line === undefined || line.trim() === "")
      continue;
    try {
      const row = JSON.parse(line);
      if (typeof row === "object" && row !== null && row.event === "seat-growth-refused" && typeof row.reason === "string")
        return row.reason;
    } catch {}
  }
  return;
}
function grownSeatPrompt(cell, name, role, persona) {
  return [
    ...persona === null ? [] : [persona, ""],
    "[mpd-cellwork] You are " + name + " (" + role + ") on cell " + cell.cellId + ".",
    "You are an EXECUTION SEAT raised at runtime because your role's earlier seat was busy.",
    "",
    "OBJECTIVE (the user's own words):",
    cell.objective,
    "",
    "PROTOCOL:",
    "1. WAIT for the dispatch message naming your task; the message names the paths you may write.",
    '2. CLAIM the row: agent_teams_task {action:"claim", task_id}.',
    "3. Read the frozen contract named in the message BEFORE you start; it is what your verifier judges.",
    '4. On completion: agent_teams_task {action:"complete", task_id, note:"<one line>"}.',
    "5. If you need a user decision, mail the captain; the captain relays the question. Do not guess.",
    "6. If the plugin tells you to CHECKPOINT, call cellwork_handoff and end your turn."
  ].join(`
`);
}
function rowName(row) {
  return typeof row.name === "string" ? row.name.trim() : "";
}
function addSeatNameKeys(set, name) {
  set.add(roleKey(name));
  set.add(nameKey(name));
}
function seatNameTaken(set, name) {
  return set.has(roleKey(name)) || set.has(nameKey(name));
}
function busyOwnerKeys(tasks) {
  const busy = new Set;
  for (const task of tasks) {
    if (task.status !== "claimed" && task.status !== "in_progress")
      continue;
    if (typeof task.owner === "string" && task.owner.trim() !== "")
      busy.add(nameKey(task.owner));
  }
  return busy;
}
function blockersSatisfied(tasks, blockedBy) {
  if (!Array.isArray(blockedBy) || blockedBy.length === 0)
    return true;
  for (const id of blockedBy) {
    const status = tasks.find((task) => task.id === id)?.status;
    if (status === "completed" || status === "cancelled")
      continue;
    return false;
  }
  return true;
}
function growthTaskRows(value) {
  if (!Array.isArray(value))
    return [];
  return value.filter((row) => typeof row === "object" && row !== null).filter((row) => typeof row.id === "string" && row.id !== "");
}
function growthMemberRows(value) {
  if (!Array.isArray(value))
    return [];
  return value.filter((row) => typeof row === "object" && row !== null).filter((row) => rowName(row) !== "");
}
function readAddMemberAnswer(result) {
  if (typeof result !== "object" || result === null)
    return { handle: "", error: "the add_member call returned no answer" };
  const value = result;
  if (value.ok === false)
    return { handle: "", error: typeof value.error === "string" ? value.error : "the add_member call failed" };
  const payload = typeof value.value === "object" && value.value !== null ? value.value : value;
  return { handle: typeof payload.spawned === "string" ? payload.spawned : "" };
}
async function growExecutionSeats(deps) {
  const caps = seatCapsOf(deps.config);
  const result = { members: {}, reassign: [], grown: [], reused: [], refused: [], warnings: [], caps: { perRole: caps.perRole, total: caps.total } };
  if (deps.record === undefined)
    return result;
  const fixedNames = new Set((deps.fixedRoster ?? []).map((seat) => roleKey(seat.name)));
  const tasks = growthTaskRows(deps.record.tasks);
  const roster = growthMemberRows(deps.record.members);
  const busy = busyOwnerKeys(tasks);
  const usedNames = new Set;
  for (const row of roster)
    addSeatNameKeys(usedNames, rowName(row));
  for (const name of Object.keys(deps.cell.members))
    addSeatNameKeys(usedNames, name);
  const allocated = new Set;
  const excluded = new Set(deps.excludeTaskIds ?? []);
  const recordedRoles = [...new Set([
    ...Object.values(deps.cell.members).map((member) => member.role),
    ...roster.map((row) => typeof row.role === "string" ? row.role : "")
  ].filter((role) => role.trim() !== ""))];
  const cellRowOf = (name) => deps.cell.members[name];
  const memberRoleOf = (row) => {
    const name = rowName(row);
    const spellings = [typeof row.role === "string" ? row.role : "", cellRowOf(name)?.role ?? "", baseSeatName(name)];
    for (const spelling of spellings) {
      if (spelling.trim() === "")
        continue;
      const canonical = rosterRoleFor(spelling, deps.rosterRoles, recordedRoles, deps.personaFor);
      if (canonical !== undefined)
        return canonical;
    }
    return;
  };
  const seatVerifierOnly = (row) => cellRowOf(rowName(row))?.mode === "verifier";
  const refuse = (taskId, subject, reason) => {
    result.refused.push({ taskId, subject, reason });
    appendSeatJournal(deps, { event: "seat-growth-refused", task: taskId, reason });
  };
  const seatClosed = (row) => {
    const cellRow = cellRowOf(rowName(row));
    if (cellRow !== undefined && fenceReasonOf(cellRow) !== undefined)
      return true;
    return fenceReasonOf({ name: rowName(row), ...typeof row.mode === "string" ? { mode: row.mode } : {}, ...row.fenced === true ? { fenced: true } : {}, ...typeof row.fencedReason === "string" ? { fencedReason: row.fencedReason } : {} }) !== undefined;
  };
  const seatIdle = (row) => {
    const name = rowName(row);
    if (allocated.has(roleKey(name)))
      return false;
    if (row.status === "failed" || row.status === "provisioning")
      return false;
    if (busy.has(nameKey(name)))
      return false;
    if (typeof row.executorRef === "string" && row.executorRef !== "" && busy.has(nameKey(row.executorRef)))
      return false;
    return !seatClosed(row);
  };
  for (const task of tasks) {
    const taskId = task.id;
    if (task.status !== "pending" || task.kind === "review")
      continue;
    if (!blockersSatisfied(tasks, task.blockedBy))
      continue;
    const owner = typeof task.owner === "string" ? task.owner.trim() : "";
    if (owner === "" || isPlanningSeatName(owner))
      continue;
    if (excluded.has(taskId))
      continue;
    if (nameKey(owner) === nameKey(deps.cell.captainSessionId) || nameKey(owner) === "captain")
      continue;
    const ownerRow = roster.find((row) => nameKey(rowName(row)) === nameKey(owner));
    if (ownerRow === undefined)
      continue;
    if (ownerRow.status === "failed" || ownerRow.status === "provisioning")
      continue;
    const ownerBusy = busy.has(nameKey(owner)) || typeof ownerRow.executorRef === "string" && ownerRow.executorRef !== "" && busy.has(nameKey(ownerRow.executorRef));
    if (!ownerBusy)
      continue;
    if (seatClosed(ownerRow))
      continue;
    const ownerCellRow = cellRowOf(ownerRow.name === undefined ? owner : ownerRow.name);
    if (ownerCellRow?.mode === "verifier")
      continue;
    const base = baseSeatName(owner);
    if (isPlanningSeatName(base))
      continue;
    let role = rosterRoleFor(base, deps.rosterRoles, recordedRoles, deps.personaFor);
    if (role === undefined) {
      const spellings = [typeof ownerRow.role === "string" ? ownerRow.role : "", ownerCellRow?.role ?? ""];
      for (const spelling of spellings) {
        if (spelling.trim() === "")
          continue;
        role = rosterRoleFor(spelling, deps.rosterRoles, recordedRoles, deps.personaFor);
        if (role !== undefined)
          break;
      }
    }
    if (role === undefined) {
      refuse(taskId, task.subject ?? "", "owner base " + JSON.stringify(base) + " is not a roster role");
      continue;
    }
    const roleK = roleKey(role);
    const reuse = roster.find((row) => (fixedNames.size === 0 || fixedNames.has(roleKey(rowName(row)))) && !isPlanningSeatName(rowName(row)) && roleKey(rowName(row)) !== roleKey(owner) && typeof row.executorRef === "string" && row.executorRef !== "" && roleKey(memberRoleOf(row) ?? "") === roleK && !seatVerifierOnly(row) && seatIdle(row));
    if (reuse !== undefined) {
      const name2 = rowName(reuse);
      allocated.add(roleKey(name2));
      result.reassign.push({ task_id: taskId, owner: name2 });
      result.reused.push({ name: name2, taskId });
      continue;
    }
    if (fixedNames.size > 0) {
      refuse(taskId, task.subject ?? "", `declared owner ${JSON.stringify(owner)} is BUSY and no compatible fixed seat is available; the task remains queued`);
      continue;
    }
    const perRoleCount = roster.filter((row) => !isPlanningSeatName(rowName(row)) && roleKey(memberRoleOf(row) ?? "") === roleK).length + result.grown.filter((seat) => roleKey(seat.role) === roleK).length;
    if (perRoleCount >= caps.perRole) {
      refuse(taskId, task.subject ?? "", seatCapReason(owner, "perRole", caps.perRole));
      continue;
    }
    const executionCount = roster.filter((row) => !isPlanningSeatName(rowName(row))).length + result.grown.length;
    if (executionCount >= caps.total) {
      refuse(taskId, task.subject ?? "", seatCapReason(owner, "total", caps.total));
      continue;
    }
    let name = "";
    for (let ordinal = 2;ordinal <= 64; ordinal++) {
      const candidate = role + "-" + String(ordinal);
      if (seatNameTaken(usedNames, candidate))
        continue;
      name = candidate;
      break;
    }
    if (name === "") {
      refuse(taskId, task.subject ?? "", "no free seat name is left for role " + JSON.stringify(role) + " (names <role>-2 … <role>-64 are all taken)");
      continue;
    }
    addSeatNameKeys(usedNames, name);
    let added;
    try {
      added = readAddMemberAnswer(await deps.dsh.executeTool({
        name: "agent_teams_plan",
        arguments: {
          action: "add_member",
          member: { name, role, scope: "run", description: name, prompt: grownSeatPrompt(deps.cell, name, role, deps.personaFor(role)) }
        },
        agent: deps.captainAgent
      }));
    } catch (error) {
      added = { handle: "", error: error instanceof Error ? error.message : String(error) };
    }
    if (added.error !== undefined && added.error.includes("is already on the roster")) {
      const refreshed2 = refreshOf(deps);
      const live2 = growthMemberRows(refreshed2?.members).find((row) => roleKey(rowName(row)) === roleKey(name));
      if (live2 === undefined) {
        refuse(taskId, task.subject ?? "", "could not adopt " + JSON.stringify(name) + ": the roster reports it already present but the row is not readable");
        continue;
      }
      recordGrownSeat(deps, result, live2, name, role, taskId, allocated);
      continue;
    }
    if (added.error !== undefined) {
      refuse(taskId, task.subject ?? "", "cellwork seat growth could not raise " + JSON.stringify(name) + ": " + added.error);
      continue;
    }
    const refreshed = refreshOf(deps);
    const live = growthMemberRows(refreshed?.members).find((row) => roleKey(rowName(row)) === roleKey(name));
    const rosterRole = live !== undefined && typeof live.role === "string" ? live.role : "";
    const handle = live !== undefined && typeof live.executorRef === "string" && live.executorRef !== "" ? live.executorRef : added.handle;
    recordGrownSeat(deps, result, { name, role: rosterRole, ...live?.status === undefined ? {} : { status: live.status }, executorRef: handle }, name, role, taskId, allocated, rosterRole);
  }
  return result;
}
function refreshOf(deps) {
  try {
    return deps.refreshRecord?.();
  } catch {
    return;
  }
}
function appendSeatJournal(deps, entry) {
  try {
    appendJournal(deps.workspace, deps.cell.cellId, entry, deps.now);
  } catch {}
}
var SEAT_GROWN_REASON = "seat base came from the seat's recorded role";
function recordGrownSeat(deps, result, live, name, role, taskId, allocated, observedRole) {
  const liveName = rowName(live) !== "" ? rowName(live) : name;
  const handle = typeof live.executorRef === "string" ? live.executorRef : "";
  const rosterRole = observedRole ?? (typeof live.role === "string" ? live.role : "");
  result.members[liveName] = {
    name: liveName,
    role,
    sessionId: handle,
    executorRef: handle,
    mode: "member",
    handoffReady: false,
    handoffs: 0,
    joinedAt: deps.now.toISOString(),
    grown: true
  };
  allocated.add(roleKey(liveName));
  if (rosterRole === "")
    result.warnings.push("the mid-run `add_member` arm recorded no `role` for " + JSON.stringify(liveName) + " (§7.1b) — routing falls back until the plan store persists it");
  appendSeatJournal(deps, { event: "seat-grown", task: taskId, name: liveName, role, rosterRole, reason: SEAT_GROWN_REASON });
  result.grown.push({ name: liveName, role, taskId, rosterRole, reason: "owner-busy" });
  if (handle === "") {
    result.refused.push({ taskId, subject: "", reason: "seat " + JSON.stringify(liveName) + " was raised but carries no executor handle yet, so the row stays pending for the next pass" });
    return;
  }
  result.reassign.push({ task_id: taskId, owner: liveName });
}

// packages/mpd-cellwork-plugin/src/activate.ts
var CONTRACT_LOOP_PLACEHOLDER = "The verification loop is opened at activation; its id is appended below before dispatch.";
function producerIdentity(cellId) {
  return "cellwork:" + cellId;
}
function topologicalOrder(tasks) {
  const ordered = [];
  const emitted = new Set;
  const byKey = new Map(tasks.map((task) => [task.key, task]));
  const emit = (key) => {
    if (emitted.has(key))
      return;
    const row = byKey.get(key);
    if (row === undefined) {
      emitted.add(key);
      return;
    }
    for (const blocker of row.blockedBy)
      emit(blocker);
    emitted.add(key);
    ordered.push(row);
  };
  for (const task of tasks)
    emit(task.key);
  return ordered;
}
function resolvedMemberName(task) {
  const declared = (task.member ?? "").trim();
  return declared === "" ? task.ownerRole.trim() : declared;
}
function memberPrompt(deps, memberName, ownerRole, owned) {
  const persona = deps.personaFor(ownerRole);
  const taskLines = owned.map((task) => "  · " + task.key + " — " + task.subject);
  const mayDelegate = owned.some((task) => (task.kind === "work" || task.kind === "repair" || task.kind === "integration") && task.writeScopes.length > 0);
  return [
    ...persona === null ? [] : [persona, ""],
    "[mpd-cellwork] You are " + memberName + " (" + ownerRole + ") on cell " + deps.cell.cellId + ".",
    "",
    "OBJECTIVE (the user's own words):",
    deps.cell.objective,
    "",
    "YOUR TASKS on this cell's board (one dispatch message per task will follow):",
    ...taskLines,
    "",
    "PROTOCOL:",
    '1. WAIT for the dispatch message naming your task, then CLAIM it: agent_teams_task {action:"claim", task_id}.',
    "2. The dispatch message names the paths you may write. Do not write outside them.",
    "3. Read the frozen contract named in the message before you start; it is what your verifier judges.",
    '4. On completion: agent_teams_task {action:"complete", task_id, note:"<one line>"}.',
    "5. If you need a user decision, mail the captain; the captain relays the question. Do not guess.",
    "6. If the plugin tells you to CHECKPOINT, call cellwork_handoff and end your turn.",
    ...mayDelegate ? ["For genuinely independent work, use cellwork_delegate for a bounded subtask when useful without captain approval, and retain responsibility for the result."] : []
  ].join(`
`);
}
function reviewTaskDescription(task, workTask, cellId, workspace, additional = [], contractKeys = new Map) {
  const pathOf = (key) => workspace === undefined ? contractRelativePath(cellId, contractKeys.get(key) ?? key) : contractPath(workspace, cellId, contractKeys.get(key) ?? key);
  if (workTask === undefined)
    return task.description;
  return [
    "VERIFY the work task " + JSON.stringify(workTask.key) + " (" + workTask.subject + ") as a BLIND reviewer.",
    "FROZEN CONTRACT: " + pathOf(workTask.key),
    ...additional.map((producer) => "Additional frozen producer contract (" + producer.key + "): " + pathOf(producer.key)),
    ...task.description.trim() === "" ? [] : ["Review requirements: " + task.description],
    "Read the supplied frozen contracts and repository documentation BEFORE the implementation.",
    "Each producer contract names its own loop to bind with `mpd_verify_seat`; the loop was opened at activation.",
    "Then run the gates it lists, and record the verdict with `mpd_verify_record`",
    "(a PASS cites the documents it rests on and the gate evidence ids; a FAIL names each finding and its",
    "document source). You never fix the work: a FAIL bounces it back to its writer as a repair task."
  ].join(`
`);
}
function legacyReviewDescription(task, work, cellId, workKey) {
  return [
    "VERIFY the work task " + JSON.stringify(work.key) + " (" + work.subject + ") as a BLIND reviewer.",
    "Frozen contract: " + contractRelativePath(cellId, workKey) + " — read it (and the repository documentation) BEFORE the implementation.",
    "It names the verification loop to bind with `mpd_verify_seat`; the loop was opened at activation.",
    "Then run the gates it lists, and record the verdict with `mpd_verify_record`",
    "(a PASS cites the documents it rests on and the gate evidence ids; a FAIL names each finding and its",
    "document source). You never fix the work: a FAIL bounces it back to its writer as a repair task."
  ].join(`
`);
}
function matchesFrozenAcceptance(frozen, original, cellId, boardId) {
  const recorded = frozen.replace(" · Board task: `" + boardId + "`", " · Board task: ``").split(`
## Gate commands
`)[0];
  const expected = original.split(`
## Gate commands
`)[0];
  return recorded === expected || recorded === expected.replace("producer: " + producerIdentity(cellId) + `
`, "");
}
function resplitNotice(keptCount, dispatched, rebuiltKept) {
  const exception = rebuiltKept.length === 0 ? "Stage-4 exception: a kept task whose loop was never recorded is the ONLY case where a kept contract is rebuilt, gaining its verify loop id." : "Stage-4 exception: " + String(rebuiltKept.length) + " kept task(s) had no recorded loop, so their frozen contracts WERE rebuilt with the loop id (" + rebuiltKept.join(", ") + ").";
  return "RE-SPLIT on the same team: " + String(keptCount) + " kept task(s) reuse their live board rows, and their frozen contracts are NOT rewritten — the bytes a verifier may already be reading stay as first frozen. Consequence: a scope expansion needs a manual re-freeze plus a new verify loop, so land it as a NEW split revision; editing the kept contract in place is not what this activation does. " + String(dispatched) + " owner-only pair(s) were dispatched by this activation. " + exception;
}
function buildContractDoc(deps, task, reviewer, boardId) {
  const gates = deps.config.contractGates.length === 0 ? ["the repository's own declared gates (read the project instruction file: AGENTS.md §4, or its equivalent)"] : [...deps.config.contractGates];
  const verifier = reviewer === undefined ? "NO REVIEW TASK — this task's verification is not armed" : reviewer.ownerRole;
  const memberName = resolvedMemberName(task);
  return [
    "# Acceptance contract — " + task.key + ": " + task.subject,
    "",
    "Cell: `" + deps.cell.cellId + "` · split revision " + String(deps.split.revision) + " · frozen " + deps.split.submittedAt,
    "producer: " + producerIdentity(deps.cell.cellId),
    "Owner: **" + task.ownerRole + "** (member `" + memberName + "`) · Verifier: **" + verifier + "** · Board task: `" + boardId + "`",
    "",
    "## Deliverable",
    task.description,
    "",
    "## Allowed write scopes",
    ...task.writeScopes.length === 0 ? ["(none declared — this task produces no code)", "", "If it DOES need to write, ask the captain for a scope extension BEFORE the first write: this contract allows no path, so any edit is outside it."] : task.writeScopes.map((scope) => "- `" + scope + "`"),
    "",
    "## Acceptance criteria",
    "1. The deliverable above exists, and every changed path is inside the allowed write scopes.",
    "2. The gate commands below pass, with their observed exit codes quoted.",
    "3. The BUILD's claims are re-checked from THIS contract and the documentation, never from the builder's reasoning.",
    "4. A DIFFERENT agent records the verdict (see the verification protocol), citing documents and gate evidence ids.",
    "",
    "## Gate commands",
    ...gates.map((gate) => "- `" + gate + "`"),
    "",
    "## Verification protocol",
    "1. Bind the seat: `mpd_verify_seat {loop_id:<id from this contract's Loop section>}`.",
    "2. Read the documentation band and this contract first; only a RECORDED FAIL makes reading the implementation legitimate.",
    '3. Produce gate evidence and record the verdict: `mpd_verify_record {loop_id, verdict:"PASS"|"FAIL", sources:[…], evidence_ids:[…]}`.',
    "4. On FAIL, name each finding with the document source that proves it and leave the repair to the writer.",
    "",
    "## Loop",
    CONTRACT_LOOP_PLACEHOLDER
  ].join(`
`);
}
function withLoopId(doc, loopId) {
  return doc.replace(CONTRACT_LOOP_PLACEHOLDER, "The verification loop is opened at activation; `" + loopId + '` (`mpd_verify_seat {loop_id:"' + loopId + '"}`).');
}
function contractAlreadyNamesLoop(deps, taskKey) {
  const path = contractPath(deps.workspace, deps.cell.cellId, taskKey);
  try {
    if (!existsSync5(path))
      return false;
    return !readFileSync5(path, "utf8").includes(CONTRACT_LOOP_PLACEHOLDER);
  } catch {
    return false;
  }
}
function isLiveTeamRecord(record) {
  return record !== undefined && !isTerminalTeamRecord(record);
}
function mintTriggerFor(workspace, teamId, record) {
  if (record !== undefined)
    return "ended";
  return existsSync5(teamRecordPath(workspace, teamId)) ? "unreadable" : "absent";
}
async function mintExecutionTeam(call, input) {
  const created = await call({ action: "create", name: input.planName, description: input.description });
  if (!created.ok)
    return { ok: false, error: "the mint plan could not be staged: " + created.error };
  const added = await call({ action: "add_member", member: { ...input.member } });
  if (!added.ok) {
    const cleaned = await call({ action: "delete" });
    return {
      ok: false,
      error: "the mint member could not be staged: " + added.error + (cleaned.ok ? " (the empty plan slot was deleted)" : " (AND the empty plan slot could NOT be deleted: " + cleaned.error + " — clear that staged plan before retrying)")
    };
  }
  return approveExecutionTeam(call);
}
async function approveExecutionTeam(call) {
  const approved = await call({ action: "approve" });
  if (!approved.ok)
    return { ok: false, error: "the mint plan could not be approved: " + approved.error };
  const team = typeof approved.value.team === "object" && approved.value.team !== null ? approved.value.team : {};
  const teamId = typeof team.teamId === "string" ? team.teamId : "";
  if (teamId === "")
    return { ok: false, error: 'the mint plan was approved but the answer carried no team id — inspect `agent_teams_plan {action:"status"}` before retrying' };
  const stoppedAt = typeof approved.value.stoppedAt === "string" ? approved.value.stoppedAt : undefined;
  return { ok: true, teamId, ...stoppedAt === undefined ? {} : { stoppedAt } };
}
function appendIntents(deps) {
  const intents = new Map;
  const dir = cellDir(deps.workspace, deps.cell.cellId);
  if (!existsSync5(dir))
    return intents;
  for (const entry of readdirSync3(dir)) {
    const revision = Number(/^activation-board-(\d+)\.txt$/.exec(entry)?.[1]);
    if (!Number.isSafeInteger(revision) || revision <= (deps.cell.activatedRevision ?? 0) || revision > deps.split.revision)
      continue;
    const teamId = readFileSync5(join6(dir, entry), "utf8");
    if (teamId === "")
      throw new Error("empty board intent at " + join6(dir, entry));
    intents.set(revision, teamId);
  }
  return new Map([...intents].sort(([left], [right]) => left - right));
}
function replacementContractKey(key, revision) {
  return key + "@r" + String(revision);
}
function taskMarker(cellId, revision, key) {
  return `
CELLWORK TASK: ` + JSON.stringify([cellId, revision, key]);
}
function boardContractKey(workspace, cellId, key, description) {
  const prefixes = [contractRelativePath(cellId, key + "@r"), contractPath(workspace, cellId, key + "@r")].map((path) => "FROZEN CONTRACT: " + path.slice(0, -3));
  const pointer = description?.split(`
`).at(-1);
  const prefix = prefixes.find((candidate) => pointer?.startsWith(candidate));
  if (pointer === undefined || prefix === undefined)
    return key;
  const suffix = pointer.slice(prefix.length);
  return /^[1-9]\d*\.md$/.test(suffix) ? replacementContractKey(key, Number(suffix.slice(0, -3))) : key;
}
function markedTaskRows(tasks, marker) {
  return tasks.filter((row) => typeof row.description === "string" && row.description.slice(row.description.lastIndexOf(`
CELLWORK TASK: `)).split(`
`, 2)[1] === marker.slice(1));
}
function frozenTaskShape(split, task) {
  const review = split.tasks.find((candidate) => candidate.kind === "review" && candidate.blockedBy.includes(task.key));
  return JSON.stringify([
    task.subject,
    task.description,
    task.kind,
    task.ownerRole,
    resolvedMemberName(task),
    task.writeScopes,
    task.blockedBy,
    task.verify,
    task.inputs.map((input) => input.path),
    review?.key,
    review?.ownerRole,
    review === undefined ? undefined : resolvedMemberName(review)
  ]);
}
function terminalTask(status) {
  return status === "cancelled" || status === "completed" || status === "failed";
}
function priorBoardTasks(deps, revisions, tasks) {
  const prior = new Map;
  const ambiguous = (key) => new Error("ambiguous board rows for split task " + JSON.stringify(key) + " — reconcile the rows before retrying");
  for (const revision of revisions) {
    const stored = readSplit(deps.workspace, deps.cell.cellId, revision);
    if (!stored.ok || !stored.verdict.accepted || stored.verdict.revision !== revision || stored.verdict.cellId !== deps.cell.cellId) {
      throw new Error("cannot read the accepted split for board intent revision " + String(revision));
    }
    for (const task of stored.verdict.tasks) {
      const marker = taskMarker(deps.cell.cellId, revision, task.key);
      const matches = markedTaskRows(tasks, marker);
      if (matches.length === 0)
        continue;
      const row = matches[0];
      const earlier = prior.get(task.key);
      const suffixes = [task.key, replacementContractKey(task.key, revision)].flatMap((key) => [
        marker + `
FROZEN CONTRACT: ` + contractRelativePath(deps.cell.cellId, key),
        marker + `
FROZEN CONTRACT: ` + contractPath(deps.workspace, deps.cell.cellId, key)
      ]);
      if (task.writeScopes.length === 0)
        suffixes.push(marker);
      if (matches.length !== 1 || row === undefined || typeof row.id !== "string" || row.id === "" || earlier !== undefined && (!terminalTask(earlier.row.status) || task.writeScopes.length > 0 && boardContractKey(deps.workspace, deps.cell.cellId, task.key, row.description) !== replacementContractKey(task.key, revision)))
        throw ambiguous(task.key);
      if (row.subject !== task.subject || row.kind !== task.kind || JSON.stringify(row.writeScopes ?? []) !== JSON.stringify(task.writeScopes) || !suffixes.some((suffix) => row.description?.endsWith(suffix)) || task.kind !== "review" && !suffixes.some((suffix) => row.description === task.description + `
` + suffix))
        throw ambiguous(task.key);
      prior.set(task.key, { row: { ...row, id: row.id }, task, split: stored.verdict });
    }
  }
  return prior;
}
async function materializeSplit(deps) {
  if (deps.fixedRoster !== undefined) {
    try {
      deps = { ...deps, split: fixedOwners(deps.split, deps.fixedRoster) };
    } catch (error) {
      if (error instanceof Error)
        return { ok: false, error: error.message };
      throw error;
    }
  }
  const recordedMinted = (deps.cell.mintedTeamId ?? "").trim();
  const resplit = recordedMinted !== "" || Object.values(deps.cell.activatedTasks ?? {}).some((id) => id !== "");
  let intents;
  try {
    intents = appendIntents(deps);
  } catch (error) {
    return { ok: false, error: "cellwork_activate could not read the board intents: " + (error instanceof Error ? error.message : String(error)) };
  }
  const intendedBoards = [...new Set(intents.values())];
  const intendedBoard = intendedBoards[0];
  if (intendedBoards.length > 1)
    return { ok: false, error: "cellwork_activate: unresolved appends targeted different boards — reconcile the board binding before retrying" };
  const resolved = resplit ? resolveCellTeam({ workspace: deps.workspace, cell: deps.cell, teams: deps.teams?.(), recordFor: deps.recordFor }) : undefined;
  const fallbackToRecorded = intendedBoard === undefined && resplit && (resolved?.teamId ?? "") === "" && deps.cell.teamId !== "";
  const terminalRecorded = fallbackToRecorded && resolved?.recordedTerminal === true;
  if (terminalRecorded) {
    return {
      ok: false,
      error: "cellwork_activate: the cell record names team " + JSON.stringify(deps.cell.teamId) + " which is TERMINAL (an `endedAt` stamp or a terminal phase) — a terminal record is never a landing target, so this re-split REFUSES to append to it and wrote nothing. Revision " + String(deps.split.revision) + " cannot land on it: this cell has already materialised a revision, so no shipped verb re-mints its execution board; `cellwork_stop` followed by `/cellwork` (a NEW cell, which does not inherit this board) is the path to a fresh live execution board."
    };
  }
  const unverified = fallbackToRecorded && resolved?.recordedTerminal !== true;
  const boardNote = unverified ? "the re-split resolved no live team for " + deps.cell.cellId + ", so this activation continues on the RECORDED team " + JSON.stringify(deps.cell.teamId) + " — the board resolution is UNVERIFIED" + (resolved?.note === undefined ? "" : " (" + resolved.note + ")") + "; work is appended to that record only." : undefined;
  const board = unverified ? { teamId: deps.cell.teamId } : resolved ?? { teamId: deps.cell.teamId };
  const planningTeamId = deps.cell.teamId;
  let teamId = intendedBoard ?? board.teamId;
  if (teamId === "")
    return { ok: false, error: "cellwork_activate: no team is recorded on " + deps.cell.cellId + " — run `cellwork_start` first (the planning team is the record activation appends to)" };
  if (intendedBoard !== undefined && resolved?.teamId && resolved.teamId !== intendedBoard) {
    return { ok: false, error: "cellwork_activate: the previous append targeted " + intendedBoard + " but the cell resolved " + resolved.teamId + " — reconcile the board binding before retrying" };
  }
  const appendIntent = join6(cellDir(deps.workspace, deps.cell.cellId), "activation-board-" + deps.split.revision + ".txt");
  const appendStarted = intents.has(deps.split.revision);
  const predecessorRevisions = [...intents.keys()].filter((revision) => revision < deps.split.revision);
  let live;
  try {
    live = deps.recordFor(teamId);
  } catch {
    live = undefined;
  }
  if (intendedBoard !== undefined && (!isLiveTeamRecord(live) || !Array.isArray(live?.tasks))) {
    return { ok: false, error: "cellwork_activate could not read a live task list on the intent board " + teamId + " — reconcile the board before retrying" };
  }
  const partial = { members: {}, boardIds: {}, loopIds: {}, contracts: {} };
  let mutated = false;
  let artifacts = 0;
  let total = 0;
  const progress = (stage, key) => {
    mutated = true;
    artifacts += 1;
    deps.progress({ stage, key, ordinal: artifacts, total });
  };
  const snapshot = () => ({
    members: { ...partial.members },
    boardIds: { ...partial.boardIds },
    loopIds: { ...partial.loopIds },
    contracts: { ...partial.contracts },
    ...partial.retired === undefined ? {} : { retired: { ...partial.retired } },
    ...partial.mintedTeamId === undefined ? {} : { mintedTeamId: partial.mintedTeamId },
    ...partial.minted === undefined ? {} : { minted: partial.minted },
    ...partial.mintTrigger === undefined ? {} : { mintTrigger: partial.mintTrigger }
  });
  const fail = (error) => ({ ok: false, error, ...mutated ? { partial: snapshot() } : {} });
  const errorText4 = (error) => error instanceof Error ? error.message : String(error);
  const call = async (arguments_) => {
    try {
      const result = await deps.dsh.executeTool({ name: "agent_teams_plan", arguments: arguments_, agent: deps.captainAgent });
      if (!result.ok)
        return { ok: false, error: typeof result.error === "string" ? result.error : "the agent_teams_plan call failed" };
      return { ok: true, value: typeof result.value === "object" && result.value !== null ? result.value : {} };
    } catch (error) {
      return { ok: false, error: errorText4(error) };
    }
  };
  const reviewerOf = (key) => deps.split.tasks.find((candidate) => candidate.kind === "review" && candidate.blockedBy.includes(key));
  const mode = deps.cell.activatedRevision === null && predecessorRevisions.length === 0 ? "initial" : "resplit";
  const previous = new Map(Object.entries(deps.cell.activatedTasks));
  const contractKeys = new Map;
  const recoveredContracts = new Map;
  const retiring = new Map;
  let prior;
  try {
    prior = priorBoardTasks(deps, predecessorRevisions, live?.tasks ?? []);
  } catch (error) {
    return fail("cellwork_activate on " + teamId + ": " + errorText4(error));
  }
  for (const [key, id] of previous) {
    const row = live?.tasks?.find((task) => task.id === id);
    contractKeys.set(key, boardContractKey(deps.workspace, deps.cell.cellId, key, row?.description));
  }
  for (const task of topologicalOrder(deps.split.tasks)) {
    const older = prior.get(task.key);
    if (older === undefined)
      continue;
    const current = markedTaskRows(live?.tasks ?? [], taskMarker(deps.cell.cellId, deps.split.revision, task.key));
    const replacementKey = replacementContractKey(task.key, deps.split.revision);
    const recordedId = previous.get(task.key);
    if (current.length > 1 || current.length === 1 && (!appendStarted || !terminalTask(older.row.status) || task.writeScopes.length > 0 && boardContractKey(deps.workspace, deps.cell.cellId, task.key, current[0]?.description) !== replacementKey) || recordedId !== undefined && recordedId !== older.row.id && (current[0]?.id !== recordedId || !terminalTask(older.row.status))) {
      return fail("cellwork_activate: ambiguous board rows for split task " + JSON.stringify(task.key) + " — reconcile the rows on " + teamId + " before retrying");
    }
    if (recordedId !== undefined && recordedId !== older.row.id)
      continue;
    const blockers = task.blockedBy.map((key) => previous.get(key));
    const reuse = current.length === 0 && older.row.status !== "cancelled" && deps.cell.cancelledTasks[task.key] !== older.row.id && blockers.every((id) => id !== undefined) && JSON.stringify(older.row.blockedBy ?? []) === JSON.stringify(blockers) && frozenTaskShape(older.split, older.task) === frozenTaskShape(deps.split, task);
    if (reuse && older.row.owner !== resolvedMemberName(task)) {
      return fail("cellwork_activate: recovered row " + older.row.id + " has a different owner — reconcile the row before retrying");
    }
    if (!reuse) {
      previous.delete(task.key);
      retiring.set(task.key, older.row.id);
      contractKeys.set(task.key, replacementContractKey(task.key, deps.split.revision));
      continue;
    }
    const contractKey = boardContractKey(deps.workspace, deps.cell.cellId, task.key, older.row.description);
    if (task.writeScopes.length > 0) {
      try {
        const frozen = readFileSync5(contractPath(deps.workspace, deps.cell.cellId, contractKey), "utf8");
        const reviewer = older.split.tasks.find((candidate) => candidate.kind === "review" && candidate.blockedBy.includes(task.key));
        const acceptance = buildContractDoc({ ...deps, split: older.split }, older.task, reviewer, "");
        if (!matchesFrozenAcceptance(frozen, acceptance, deps.cell.cellId, older.row.id)) {
          return fail("cellwork_activate: frozen contract does not match recovered task " + JSON.stringify(task.key));
        }
        recoveredContracts.set(task.key, frozen.trimEnd());
      } catch (error) {
        return fail("cellwork_activate could not read the frozen contract for " + JSON.stringify(task.key) + ": " + errorText4(error));
      }
    }
    if ([...previous.entries()].some(([key, id]) => key !== task.key && id === older.row.id)) {
      return fail("cellwork_activate: ambiguous split keys for recovered row " + older.row.id + " on " + teamId);
    }
    previous.set(task.key, older.row.id);
    partial.boardIds[task.key] = older.row.id;
    contractKeys.set(task.key, contractKey);
  }
  const keptKeys = new Set(deps.split.tasks.filter((task) => previous.has(task.key)).map((task) => task.key));
  for (const [key, older] of prior) {
    if (keptKeys.has(key) || retiring.has(key))
      continue;
    const recordedId = previous.get(key);
    if (recordedId !== undefined && recordedId !== older.row.id && !terminalTask(older.row.status)) {
      return fail("cellwork_activate: ambiguous board rows for dropped split task " + JSON.stringify(key) + " on " + teamId);
    }
    retiring.set(key, older.row.id);
  }
  for (const [key, id] of previous) {
    if (!keptKeys.has(key) && deps.cell.cancelledTasks[key] !== id)
      retiring.set(key, id);
  }
  for (const [key, id] of retiring) {
    const older = prior.get(key)?.row;
    if (older?.id === id && older.status !== "pending" && !terminalTask(older.status)) {
      return fail("cellwork_activate cannot retire " + id + " for " + JSON.stringify(key) + " (" + String(older.status ?? "unknown") + ") — let the task finish or release it before retrying");
    }
  }
  const fresh = deps.split.tasks.filter((task) => !keptKeys.has(task.key));
  for (const task of fresh) {
    if (!contractKeys.has(task.key) && deps.cell.cancelledTasks[task.key] !== undefined) {
      contractKeys.set(task.key, replacementContractKey(task.key, deps.split.revision));
    }
  }
  const freshCode = fresh.filter((task) => task.writeScopes.length > 0);
  const memberOrder = [];
  for (const task of fresh) {
    const name = resolvedMemberName(task);
    if (!memberOrder.some((seen) => roleKey(seen) === roleKey(name)))
      memberOrder.push(name);
  }
  const loopIds = new Map(Object.entries(deps.cell.activatedLoops ?? {}).filter(([key]) => keptKeys.has(key)));
  const codeTasks = deps.split.tasks.filter((task) => task.writeScopes.length > 0);
  const armedByContract = new Set;
  const loopTargets = [];
  for (const task of codeTasks) {
    if (loopIds.has(task.key))
      continue;
    const contractKey = contractKeys.get(task.key) ?? task.key;
    if (keptKeys.has(task.key) && contractAlreadyNamesLoop(deps, contractKey) && deps.contractPending?.(contractPath(deps.workspace, deps.cell.cellId, contractKey)) !== true) {
      armedByContract.add(task.key);
      continue;
    }
    loopTargets.push(task);
  }
  total = freshCode.length + memberOrder.length + fresh.length + loopTargets.length;
  let mintedTeamId = "";
  let mintTrigger;
  const executionPlanName = "cell " + deps.cell.cellId + " execution";
  if (live?.name === executionPlanName && typeof live.planId === "string" && intendedBoard === undefined && (deps.cell.activatedRevision ?? 0) === 0) {
    const status = await call({ action: "status" });
    if (!status.ok)
      return fail("cellwork_activate could not read the execution plan: " + status.error);
    const plan = typeof status.value.plan === "object" && status.value.plan !== null ? status.value.plan : undefined;
    if (plan?.planId === live.planId && plan.name === executionPlanName && plan.activation !== undefined) {
      const resumed = await approveExecutionTeam(call);
      if (!resumed.ok)
        return fail(resumed.error);
      if (resumed.teamId !== teamId)
        return fail("cellwork_activate: execution approval returned a different board " + resumed.teamId);
      if (resumed.stoppedAt !== undefined)
        return fail("cellwork_activate: the execution team approval is paused: " + resumed.stoppedAt);
      try {
        live = deps.recordFor(teamId);
      } catch {
        live = undefined;
      }
    }
  }
  if (intendedBoard === undefined && recordedMinted === "" && !resplit && !isLiveTeamRecord(live)) {
    const trigger = mintTriggerFor(deps.workspace, teamId, live);
    if (trigger === "unreadable") {
      return fail("cellwork_activate: the team record " + JSON.stringify(teamId) + " exists at " + teamRecordPath(deps.workspace, teamId) + " but could not be read (an unparsable body, a version this build does not read, or a transient read failure) — refusing to mint a second execution team; re-read that record (or repair it) before retrying");
    }
    const seedTask = deps.split.tasks[0];
    const seedMember = seedTask === undefined ? "" : resolvedMemberName(seedTask);
    if (seedMember === "")
      return fail("cellwork_activate: the planning team " + JSON.stringify(teamId) + " is no longer live, and the accepted split names no member to mint the execution team from — a split with no task cannot be activated");
    const seedOwned = deps.split.tasks.filter((task) => roleKey(resolvedMemberName(task)) === roleKey(seedMember));
    const seedRole = (seedOwned[0]?.ownerRole ?? seedMember).trim();
    const minted = await mintExecutionTeam(call, {
      planName: executionPlanName,
      description: deps.cell.objective,
      member: { name: seedMember, role: seedRole, description: seedMember, prompt: memberPrompt(deps, seedMember, seedRole, seedOwned), ...deps.fixedRoster?.length === 0 ? { scope: "run" } : {} }
    });
    if (!minted.ok)
      return fail("cellwork_activate could not mint the execution team after the planning team " + JSON.stringify(teamId) + " ended: " + minted.error);
    mintedTeamId = minted.teamId;
    mintTrigger = trigger;
    teamId = minted.teamId;
    partial.mintedTeamId = minted.teamId;
    partial.minted = true;
    partial.mintTrigger = trigger;
    mutated = true;
    if (minted.stoppedAt !== undefined)
      return fail("cellwork_activate: the execution team approval is paused: " + minted.stoppedAt);
    try {
      live = deps.recordFor(teamId);
    } catch {
      live = undefined;
    }
  }
  const liveRoster = new Map;
  for (const row of live?.members ?? [])
    if (typeof row.name === "string" && row.name !== "")
      liveRoster.set(roleKey(row.name), row);
  const existingMembers = new Map(Object.values(deps.cell.members).map((member) => [roleKey(member.name), member]));
  for (const [key, row] of liveRoster) {
    const remembered = existingMembers.get(key);
    const executorRef = typeof row.executorRef === "string" ? row.executorRef : "";
    const name = typeof row.name === "string" ? row.name : key;
    const owned = deps.split.tasks.filter((task) => roleKey(resolvedMemberName(task)) === key);
    existingMembers.set(key, remembered === undefined ? { name, role: typeof row.role === "string" ? row.role : "", sessionId: executorRef, executorRef, mode: owned.length > 0 && owned.every((task) => task.kind === "review") ? "verifier" : "member", handoffReady: false, handoffs: 0, joinedAt: deps.now.toISOString() } : { ...remembered, sessionId: executorRef === "" ? remembered.sessionId : executorRef, executorRef: executorRef === "" ? remembered.executorRef : executorRef });
  }
  const cancelled = [...retiring].map(([key, boardId]) => ({ key, boardId }));
  if (cancelled.length > 0) {
    const cancelTasks = deps.teamActions()?.cancelTasks;
    if (cancelTasks === undefined)
      return fail("cellwork_activate cannot retire rows without mpdTeamActions.cancelTasks — activation can be resumed");
    const taskIds = cancelled.map(({ boardId }) => boardId);
    let reply;
    try {
      reply = await cancelTasks({ workspace: deps.workspace, teamId, taskIds, note: "the accepted split retired this task" });
    } catch (error) {
      return fail("cellwork_activate could not close the dropped row(s): " + errorText4(error));
    }
    if (typeof reply !== "object" || reply === null || !("ok" in reply) || reply.ok !== true) {
      return fail("cellwork_activate could not close the dropped row(s): " + (typeof reply === "object" && reply !== null && "error" in reply ? String(reply.error) : "the team plane did not acknowledge cancellation"));
    }
    const closed = new Set("cancelled" in reply && Array.isArray(reply.cancelled) ? reply.cancelled : []);
    const explanations = new Map;
    for (const row of "skipped" in reply && Array.isArray(reply.skipped) ? reply.skipped : []) {
      if (typeof row?.taskId !== "string")
        continue;
      if (terminalTask(row.status))
        closed.add(row.taskId);
      else
        explanations.set(row.taskId, String(row.status ?? "unknown") + ": " + String(row.reason ?? "the plane skipped it"));
    }
    const unclosed = taskIds.filter((id) => !closed.has(id));
    if (unclosed.length > 0)
      return fail("cellwork_activate could not close dropped row(s) on " + teamId + ": " + unclosed.map((id) => id + " (" + (explanations.get(id) ?? "not acknowledged") + ")").join(", ") + " — activation can be resumed");
    partial.retired = Object.fromEntries(retiring);
    mutated = true;
    for (const { key, boardId } of cancelled) {
      if (deps.cell.cancelledTasks[key] === boardId)
        continue;
      appendJournal(deps.workspace, deps.cell.cellId, { event: "task-cancelled", key, boardId, revision: deps.split.revision, reason: "the accepted split retired this task" }, deps.now);
    }
  }
  if (Object.keys(partial.boardIds).length > 0)
    mutated = true;
  for (const task of freshCode) {
    const reviewer = reviewerOf(task.key);
    const doc = buildContractDoc(deps, task, reviewer, "");
    const path = contractPath(deps.workspace, deps.cell.cellId, contractKeys.get(task.key) ?? task.key);
    try {
      const marker = taskMarker(deps.cell.cellId, deps.split.revision, task.key);
      const published = markedTaskRows(live?.tasks ?? [], marker)[0];
      if (published?.id === undefined)
        atomicWriteText(path, doc + `
`);
      else {
        const frozen = readFileSync5(path, "utf8");
        if (!matchesFrozenAcceptance(frozen, doc, deps.cell.cellId, published.id)) {
          return fail("cellwork_activate: frozen contract does not match recovered task " + JSON.stringify(task.key));
        }
        recoveredContracts.set(task.key, frozen.trimEnd());
      }
    } catch (error) {
      return fail("cellwork_activate could not write the contract for " + JSON.stringify(task.key) + ": " + errorText4(error));
    }
    partial.contracts[task.key] = path;
    progress("contract", task.key);
  }
  const handledMembers = new Set;
  const newMembers = {};
  const reused = [];
  for (const memberName of memberOrder) {
    const key = roleKey(memberName);
    if (handledMembers.has(key))
      continue;
    handledMembers.add(key);
    const owned = deps.split.tasks.filter((candidate) => roleKey(resolvedMemberName(candidate)) === key);
    const ownerRole = (owned[0]?.ownerRole ?? memberName).trim();
    const existing = existingMembers.get(key);
    if (existing !== undefined) {
      reused.push(existing.name);
      if (deps.cell.members[existing.name] === undefined) {
        newMembers[existing.name] = existing;
        partial.members = { ...partial.members, ...newMembers };
        progress("member", existing.name);
      }
      continue;
    }
    const pureVerifier = owned.every((candidate) => candidate.kind === "review");
    const added = await call({
      action: "add_member",
      member: { name: memberName, role: ownerRole, description: memberName + (pureVerifier ? " (verifier)" : ""), prompt: memberPrompt(deps, memberName, ownerRole, owned), ...deps.fixedRoster?.length === 0 ? { scope: "run" } : {} }
    });
    if (!added.ok) {
      if (added.error.includes("is already on the roster")) {
        let refreshed;
        try {
          refreshed = deps.recordFor(teamId);
        } catch {
          refreshed = undefined;
        }
        const row = (refreshed?.members ?? []).find((candidate) => roleKey(String(candidate.name ?? "")) === key);
        if (row !== undefined) {
          const executorRef = typeof row.executorRef === "string" ? row.executorRef : "";
          const liveName = String(row.name);
          newMembers[liveName] = { name: liveName, role: ownerRole, sessionId: executorRef, executorRef, mode: pureVerifier ? "verifier" : "member", handoffReady: false, handoffs: 0, joinedAt: deps.now.toISOString() };
          reused.push(liveName);
          partial.members = { ...partial.members, ...newMembers };
          progress("member", liveName);
          continue;
        }
      }
      return fail("cellwork_activate could not raise " + JSON.stringify(memberName) + ": " + added.error);
    }
    const handle = typeof added.value.spawned === "string" ? added.value.spawned : "";
    if (handle === "")
      return fail("cellwork_activate raised " + JSON.stringify(memberName) + " but the answer carried no executor handle");
    newMembers[memberName] = { name: memberName, role: ownerRole, sessionId: handle, executorRef: handle, mode: pureVerifier ? "verifier" : "member", handoffReady: false, handoffs: 0, joinedAt: deps.now.toISOString() };
    partial.members = { ...partial.members, ...newMembers };
    progress("member", memberName);
  }
  const boardIds = new Map;
  for (const key of keptKeys) {
    const id = previous.get(key);
    if (id !== undefined && id !== "")
      boardIds.set(key, id);
  }
  if (fresh.length > 0 && !appendStarted) {
    try {
      atomicWriteText(appendIntent, teamId);
    } catch (error) {
      return fail("cellwork_activate could not persist the board intent at " + appendIntent + ": " + (error instanceof Error ? error.message : String(error)));
    }
  }
  const activated = [];
  for (const task of topologicalOrder(fresh)) {
    const memberName = resolvedMemberName(task);
    const mappedBlockers = task.blockedBy.map((reference) => boardIds.get(reference) ?? previous.get(reference) ?? reference);
    const stem = contractKeys.get(task.key) ?? task.key;
    const marker = taskMarker(deps.cell.cellId, deps.split.revision, task.key);
    const producers = task.kind !== "review" ? [] : task.blockedBy.flatMap((key) => {
      const producer = deps.split.tasks.find((candidate) => candidate.key === key && candidate.writeScopes.length > 0);
      return producer !== undefined && existsSync5(contractPath(deps.workspace, deps.cell.cellId, contractKeys.get(key) ?? key)) ? [producer] : [];
    });
    const acceptance = task.kind === "review" ? reviewTaskDescription(task, producers[0], deps.cell.cellId, deps.workspace, producers.slice(1), contractKeys) : task.description;
    const description = acceptance + `
` + marker + (task.writeScopes.length === 0 ? "" : `
FROZEN CONTRACT: ` + contractPath(deps.workspace, deps.cell.cellId, stem));
    let record2;
    try {
      record2 = deps.recordFor(teamId);
    } catch (error) {
      if (appendStarted || boardNote === undefined)
        return fail("cellwork_activate could not read board " + teamId + " before appending " + JSON.stringify(task.key) + ": " + (error instanceof Error ? error.message : String(error)));
    }
    const tasks = record2?.tasks;
    if (tasks !== undefined && !Array.isArray(tasks))
      return fail("cellwork_activate received a malformed task list on board " + teamId);
    if (tasks === undefined && (appendStarted || boardNote === undefined))
      return fail("cellwork_activate could not read the task list on board " + teamId + " — retry after the board is readable");
    const matches = markedTaskRows(tasks ?? [], marker);
    const legacyPointer = `

FROZEN CONTRACT: ` + contractRelativePath(deps.cell.cellId, task.key);
    const legacy = (tasks ?? []).filter((row) => (row.description?.endsWith(legacyPointer) || row.description?.endsWith(`

FROZEN CONTRACT: ` + contractPath(deps.workspace, deps.cell.cellId, task.key))) && !row.description?.includes(`
CELLWORK TASK: `) && row.id !== deps.cell.cancelledTasks[task.key] && row.status !== "cancelled");
    const legacyWork = task.kind === "review" ? deps.split.tasks.find((candidate) => candidate.key === task.blockedBy[0]) ?? task : undefined;
    const legacyDescription = (legacyWork === undefined ? task.description : legacyReviewDescription(task, legacyWork, deps.cell.cellId, contractKeys.get(legacyWork.key) ?? legacyWork.key)) + `
` + marker + `
FROZEN CONTRACT: ` + contractRelativePath(deps.cell.cellId, stem);
    const recovered = matches[0];
    if (matches.length > 1 || legacy.length > 0 || recovered !== undefined && (typeof recovered.id !== "string" || recovered.id === "" || recovered.status === "cancelled" || [...boardIds.values()].includes(recovered.id) || recovered.description !== description && recovered.description !== legacyDescription || recovered.subject !== task.subject || recovered.kind !== task.kind || recovered.owner !== memberName || JSON.stringify(recovered.blockedBy) !== JSON.stringify(mappedBlockers) || JSON.stringify(recovered.writeScopes ?? []) !== JSON.stringify(task.writeScopes))) {
      return fail("cellwork_activate: ambiguous board rows for split task " + JSON.stringify(task.key) + " on " + teamId + " (" + [...matches, ...legacy].map((row) => row.id ?? "unknown id").join(", ") + ") — reconcile the rows before retrying");
    }
    let boardId = recovered?.id ?? "";
    if (boardId === "") {
      const appended = await call({
        action: "create_task",
        task: {
          subject: task.subject,
          description,
          kind: task.kind,
          owner: memberName,
          ...task.writeScopes.length === 0 ? {} : { write_scopes: [...task.writeScopes] },
          blocked_by: mappedBlockers
        }
      });
      if (!appended.ok)
        return fail("cellwork_activate could not append task " + JSON.stringify(task.key) + ": " + appended.error);
      const row = typeof appended.value.task === "object" && appended.value.task !== null ? appended.value.task : undefined;
      boardId = typeof row?.id === "string" ? row.id : "";
      if (boardId === "")
        return fail("cellwork_activate appended task " + JSON.stringify(task.key) + " but the answer carried no board id");
    }
    boardIds.set(task.key, boardId);
    activated.push({ key: task.key, boardId, kind: task.kind, ownerRole: task.ownerRole, memberName });
    partial.boardIds[task.key] = boardId;
    progress("task", task.key);
  }
  const loops = [];
  for (const task of loopTargets) {
    const boardId = boardIds.get(task.key) ?? "";
    if (boardId === "")
      return fail("cellwork_activate has no board id for " + JSON.stringify(task.key) + " — refusing to open a verify loop for a row that is not on the board");
    const contractKey = contractKeys.get(task.key) ?? task.key;
    const path = contractPath(deps.workspace, deps.cell.cellId, contractKey);
    const contract = deps.sealContract === undefined ? contractRelativePath(deps.cell.cellId, contractKey) : path;
    const memberName = resolvedMemberName(task);
    const owner = newMembers[memberName] ?? existingMembers.get(roleKey(memberName));
    const writerId = (owner?.sessionId ?? "").trim() === "" ? (owner?.executorRef ?? "").trim() : (owner?.sessionId ?? "").trim();
    const review = reviewerOf(task.key);
    const reviewName = review === undefined ? undefined : resolvedMemberName(review);
    const verifier = reviewName === undefined ? undefined : (newMembers[reviewName] ?? existingMembers.get(roleKey(reviewName)))?.sessionId;
    let opened;
    try {
      opened = await deps.dsh.executeTool({
        name: "mpd_verify_open",
        arguments: {
          writer: "delegate",
          contract,
          scope: [...task.writeScopes],
          task_id: boardId,
          ...deps.sealContract === undefined || !verifier ? {} : { verifier },
          ...writerId === "" ? {} : { writer_id: writerId, writer_reason: "member: " + memberName }
        },
        agent: deps.captainAgent
      });
    } catch (error) {
      return fail("cellwork_activate could not open the verify loop for " + JSON.stringify(task.key) + ": " + errorText4(error));
    }
    if (!opened.ok)
      return fail("cellwork_activate could not open the verify loop for " + JSON.stringify(task.key) + ": " + String(opened.error));
    const value = typeof opened.value === "object" && opened.value !== null ? opened.value : {};
    if (typeof value.refused === "string")
      return fail("cellwork_activate was REFUSED a verify loop for " + JSON.stringify(task.key) + ": " + value.refused);
    const loopId = typeof value.loopId === "string" ? value.loopId : "";
    if (loopId === "")
      return fail("cellwork_activate opened no loop id for " + JSON.stringify(task.key) + " — refusing to dispatch unarmed work");
    if (typeof value.contractSha256 !== "string" || value.contractSha256 === "") {
      const stored = recoveredContracts.get(task.key)?.replace(" · Board task: ``", " · Board task: `" + boardId + "`") ?? buildContractDoc(deps, task, review, boardId);
      try {
        atomicWriteText(path, withLoopId(stored, loopId) + `
`);
        const sealed = deps.sealContract?.(loopId);
        if (sealed !== undefined && "refused" in sealed)
          return fail("cellwork_activate could not seal the producer contract for " + JSON.stringify(task.key) + ": " + sealed.refused);
      } catch (error) {
        return fail("cellwork_activate could not finalize the contract for " + JSON.stringify(task.key) + ": " + errorText4(error));
      }
    }
    loopIds.set(task.key, loopId);
    loops.push({ taskKey: task.key, boardId, loopId });
    partial.loopIds[task.key] = loopId;
    progress("loop", task.key);
  }
  for (const task of deps.split.tasks) {
    if ((boardIds.get(task.key) ?? "") === "")
      return fail("cellwork_activate has no board id for " + JSON.stringify(task.key) + " — refusing to dispatch");
    if (task.writeScopes.length > 0 && (loopIds.get(task.key) ?? "") === "" && !armedByContract.has(task.key))
      return fail("cellwork_activate has no verify loop for " + JSON.stringify(task.key) + " — refusing to dispatch unarmed work");
  }
  let dispatch;
  let record;
  let growth = { members: {}, reassign: [], grown: [], reused: [], refused: [], warnings: [], caps: { perRole: 0, total: 0 } };
  try {
    record = deps.recordFor(teamId);
    let afterBoard;
    if (mintedTeamId !== "") {
      let mintedRecord;
      try {
        mintedRecord = deps.recordFor(mintedTeamId);
      } catch {
        mintedRecord = undefined;
      }
      afterBoard = { teamId: mintedTeamId, record: mintedRecord };
    } else {
      afterBoard = resolveCellTeam({ workspace: deps.workspace, cell: { ...deps.cell, activatedTasks: Object.fromEntries(boardIds) }, teams: deps.teams?.(), recordFor: deps.recordFor });
    }
    growth = await growExecutionSeats({
      dsh: deps.dsh,
      workspace: deps.workspace,
      cell: { ...deps.cell, members: { ...deps.cell.members, ...newMembers }, activatedTasks: Object.fromEntries(boardIds) },
      config: deps.config,
      captainAgent: deps.captainAgent,
      record: afterBoard.record,
      refreshRecord: () => deps.recordFor(afterBoard.teamId),
      rosterRoles: deps.rosterRoles?.() ?? [],
      ...deps.fixedRoster === undefined ? {} : { fixedRoster: deps.fixedRoster },
      personaFor: deps.personaFor,
      now: deps.now
    });
    for (const [name, row] of Object.entries(growth.members))
      newMembers[name] = row;
    const plane = deps.teamActions();
    if (plane?.dispatch === undefined) {
      dispatch = { pairs: [], skipped: [], refused: "the mpdTeamActions service is absent, so no member can be woken — the board is materialised and ready for a manual `cellwork_dispatch`" };
    } else {
      const reply = await plane.dispatch({ sessionId: deps.cell.captainSessionId, mode: "owner-only", ...growth.reassign.length === 0 ? {} : { reassign: growth.reassign } });
      dispatch = reply?.ok === false ? { pairs: [], skipped: [], refused: String(reply.error ?? "the team plane refused the activation pass") } : {
        pairs: Array.isArray(reply.pairs) ? reply.pairs : [],
        skipped: Array.isArray(reply.skipped) ? reply.skipped : []
      };
    }
  } catch (error) {
    return fail("cellwork_activate could not dispatch: " + errorText4(error));
  }
  const splitterRow = findSplitTicket(record?.tasks ?? [], deps.cell.splitTaskId ?? "", true);
  const splitTaskId = String(splitterRow?.id ?? "");
  if (splitTaskId !== "") {
    try {
      await deps.dsh.executeTool({ name: "agent_teams_task", arguments: { action: "complete", task_id: splitTaskId, note: "split revision " + String(deps.split.revision) + " materialised by activation" }, agent: deps.captainAgent });
    } catch {}
  }
  const finalBoard = mintedTeamId !== "" ? { teamId: mintedTeamId } : resolveCellTeam({ workspace: deps.workspace, cell: { ...deps.cell, activatedTasks: Object.fromEntries(boardIds) }, teams: deps.teams?.(), recordFor: deps.recordFor });
  const executionTeamId = finalBoard.teamId === "" ? teamId : finalBoard.teamId;
  appendJournal(deps.workspace, deps.cell.cellId, {
    event: "activate",
    teamId,
    resolvedTeamId: executionTeamId,
    ...executionTeamId === teamId ? {} : { recordedTeamId: teamId },
    mode,
    splitRevision: deps.split.revision,
    ...mintedTeamId === "" ? {} : { mintedTeamId, planningTeamId, ...mintTrigger === undefined ? {} : { mintTrigger } },
    ...unverified ? { boardResolution: "unverified", ...boardNote === undefined ? {} : { boardNote } } : {},
    producer: producerIdentity(deps.cell.cellId),
    tasks: activated.map((task) => ({ key: task.key, boardId: task.boardId, owner: task.memberName, kind: task.kind })),
    kept: [...keptKeys],
    cancelled,
    contracts: Object.values(partial.contracts),
    loops: loops.map((loop) => ({ taskKey: loop.taskKey, loopId: loop.loopId })),
    reused,
    progress: artifacts,
    dispatched: dispatch.pairs.length,
    skipped: dispatch.skipped.length,
    grown: growth.grown.length,
    ...growth.warnings.length === 0 ? {} : { seatWarnings: growth.warnings },
    ...splitTaskId === "" ? {} : { splitTaskId }
  }, deps.now);
  const rebuiltKept = loopTargets.filter((task) => keptKeys.has(task.key)).map((task) => task.key);
  const notice = keptKeys.size === 0 ? undefined : resplitNotice(keptKeys.size, dispatch.pairs.length, rebuiltKept);
  return {
    ok: true,
    outcome: {
      mode,
      contracts: Object.values(partial.contracts),
      members: { ...newMembers },
      reused: [...reused],
      tasks: activated,
      boardIds: Object.fromEntries(boardIds),
      kept: [...keptKeys],
      cancelled,
      loops,
      dispatch,
      ...executionTeamId === "" || executionTeamId === planningTeamId ? {} : { teamId: executionTeamId, planningTeamId },
      ...mintedTeamId === "" ? {} : { mintedTeamId, ...mintTrigger === undefined ? {} : { mintTrigger } },
      ...splitTaskId === "" ? {} : { splitTaskId },
      ...boardNote === undefined ? {} : { boardNote },
      ...notice === undefined ? {} : { notice }
    }
  };
}

// packages/mpd-cellwork-plugin/src/flow.ts
function splitPathFor(workspace, verdict) {
  const file = verdict.file;
  if (file === undefined || file === "")
    return [".mpd", "cellwork", verdict.cellId, "split", String(verdict.revision) + ".json"].join("/");
  const prefix = workspace.endsWith("/") ? workspace : workspace + "/";
  return file.startsWith(prefix) ? file.slice(prefix.length) : file;
}
function readArgs(args) {
  return typeof args === "object" && args !== null && !Array.isArray(args) ? args : {};
}
function argString(args, key) {
  return typeof args[key] === "string" ? args[key] : "";
}
function stringList(value) {
  return Array.isArray(value) ? value.filter((entry) => typeof entry === "string" && entry.trim() !== "").map((entry) => entry.trim()) : [];
}
function refusalText(failure) {
  return "the cell record at " + failure.path + " cannot be read (" + failure.reason + ": " + failure.detail + ") — nothing was changed; repair or archive that file first";
}
function recordOf2(teams, workspace, teamId) {
  if (teams === undefined || teamId === "" || workspace === "")
    return;
  const record = teams.get?.(workspace, teamId);
  return typeof record === "object" && record !== null ? record : undefined;
}
function boardTasksOf(record) {
  return record !== undefined && Array.isArray(record.tasks) ? record.tasks.filter((row) => typeof row === "object" && row !== null) : [];
}
function installCellworkFlow(deps) {
  const dsh = deps.dsh;
  const config = deps.config;
  const disposers = [];
  const activating = new Set;
  const serializeActivation = (execute) => async (args, exec) => {
    const workspace = dsh.workspaceRoot(exec);
    if (activating.has(workspace))
      return { ok: false, error: "cellwork_activate: an activation is already running in this workspace; retry after it settles" };
    activating.add(workspace);
    try {
      return await execute(args, exec);
    } finally {
      activating.delete(workspace);
    }
  };
  const teams = () => {
    const service = deps.ctx.get?.("mpdTeams", false);
    return typeof service === "object" && service !== null ? service : undefined;
  };
  const teamActions = () => {
    const service = deps.ctx.get?.("mpdTeamActions", false);
    return typeof service === "object" && service !== null ? service : undefined;
  };
  const boardOf = (workspace, cell) => resolveCellTeam({ workspace, cell, teams: teams(), recordFor: (teamId) => recordOf2(teams(), workspace, teamId) });
  const assignmentOf = (agent, caller) => helperAssignment({ dsh, ctx: deps.ctx, inspect: (actual) => {
    const fresh = callerContext(dsh, { agent: actual }, { teams, adopt: false });
    return { caller: fresh, board: fresh.cell === null ? undefined : boardOf(fresh.workspace, fresh.cell).record };
  } }, agent, caller);
  const roster = () => {
    const service = deps.ctx.get?.("mpdRoles", false);
    return typeof service === "object" && service !== null ? service : undefined;
  };
  const consults = () => {
    const service = deps.ctx.get?.("mpdConsults", false);
    return typeof service === "object" && service !== null ? service : undefined;
  };
  const consultBook = createConsultBook();
  deps.onConsultStop?.(async (cell) => {
    await clearCellConsults({ book: consultBook, cellId: cell.cellId, workspace: cell.workspace, teamId: cell.teamId, teamActions, consults, now: new Date });
  });
  const configService = () => {
    const service = deps.ctx.get?.("mpdConfig", false);
    return typeof service === "object" && service !== null ? service : undefined;
  };
  const readConfig = (dottedKey) => {
    try {
      return configService()?.get?.(dottedKey);
    } catch {
      return;
    }
  };
  const knobOf = (key) => liveNumericKnob(key, config, readConfig, deps.warn);
  const rosterNames = () => {
    try {
      const rows = roster()?.list?.();
      return Array.isArray(rows) ? rows.map((row) => String(row.name ?? "")).filter((name) => name !== "") : [];
    } catch {
      return [];
    }
  };
  const personaFor = (label) => {
    try {
      const role = roster()?.get?.(label);
      return role !== null && role !== undefined && typeof role.persona === "string" && role.persona.trim() !== "" ? role.persona : null;
    } catch {
      return null;
    }
  };
  const noLiveCellRefusal = (context, toolName) => {
    if (context.workspace !== "" && context.cell !== null)
      return;
    if (context.workspace === "")
      return toolName + ": the workspace root could not be resolved, so no cell can be read";
    const ids = listCellIds(context.workspace);
    for (const id of ids) {
      const read = readCell(context.workspace, id);
      if (read.ok && read.state.phase === "stopped")
        return toolName + ": cell " + id + " is stopped and archived — consult work is refused after the mode ends";
    }
    return toolName + ": no active cell in this workspace — the consult verbs are only callable inside a running cell";
  };
  const routeOf = (role) => {
    try {
      const service = configService();
      const resolve5 = service?.agentRouteResolutionOf;
      if (typeof resolve5 !== "function")
        return;
      const answer = resolve5.call(service, role);
      return typeof answer === "object" && answer !== null ? answer : undefined;
    } catch {
      return;
    }
  };
  const windowFor = async (role) => resolveTaskWindow({ routeOf, catalog: () => dsh.llmCatalog(), config }, role);
  const callerFor = (exec) => callerContext(dsh, exec, { teams });
  const transition = (workspace, next, entry, now) => {
    const lines = appendJournal(workspace, next.cellId, entry, now);
    const stamped = { ...next, journalCursor: lines > 0 ? lines : next.journalCursor };
    writeCell(workspace, stamped);
    return { ...stamped, updatedAt: now.toISOString() };
  };
  const completeCellTask = async (exec, teamId, predicate, note) => {
    const record = recordOf2(teams(), callerFor(exec).workspace, teamId);
    const row = boardTasksOf(record).find((candidate) => predicate(candidate) && candidate.status !== "completed" && candidate.status !== "failed" && candidate.status !== "cancelled");
    if (row === undefined)
      return;
    const taskId = String(row.id ?? "");
    if (taskId === "")
      return;
    const result = await dsh.executeTool({ name: "agent_teams_task", arguments: { action: "complete", task_id: taskId, note }, agent: exec.agent });
    return result.ok ? taskId : undefined;
  };
  disposers.push(dsh.registerTool({
    name: "cellwork_requirements",
    description: "The PLANNER's tool (cell-planner only): `finalize` the agreed requirements document or `update` it. Validates the six required sections (goal, non-goals, users/consumers, constraints, acceptance criteria, open questions). `finalize` refuses an incomplete document and completes the requirements task; `update` bumps the revision and marks the current split STALE.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["finalize", "update"], description: "finalize the agreed document, or update it (bumps the revision, marks the split stale)." },
        content: { type: "string", description: "The full markdown document. Omit to validate the file already at <cell>/requirements.md." },
        expected_revision: { type: "integer", description: "update: the currently accepted requirements revision. Repeating it with the same content replays the previous acceptance." }
      },
      required: ["action"],
      additionalProperties: false
    },
    output: {
      schema: {
        type: "object",
        properties: {
          ok: { type: "boolean" },
          error: { type: "string" },
          path: { type: "string" },
          action: { type: "string" },
          revision: { type: "number" },
          splitStale: { type: "boolean" },
          alreadyFinalized: { type: "boolean" },
          replayed: { type: "boolean" },
          message: { type: "string" },
          missing: { type: "array", items: { type: "string" } },
          sections: { type: "array", items: { type: "object" } },
          requirementsPath: { type: "string" },
          splitTaskId: { type: "string" },
          splitTaskStatus: { type: "string" },
          redispatchable: { type: "boolean" },
          replacementSplitTaskId: { type: "string" },
          recordedSplitTaskId: { type: "string", description: "The split ticket id the cell record carries after this update — the row the NEXT update reuses." },
          closedTaskId: { type: "string" },
          boardNote: { type: "string", description: "Present only when the record's teamId and the resolved board DISAGREE: names both ids and the resolution that won (§7.1a)." }
        },
        required: ["ok"]
      },
      render: (_args, value) => {
        const result = typeof value === "object" && value !== null ? value : {};
        if (result.ok === false)
          return text("cellwork_requirements refused: " + String(result.error ?? "unknown refusal") + (Array.isArray(result.missing) && result.missing.length > 0 ? `
missing sections: ` + result.missing.join(", ") : ""));
        return text("requirements " + String(result.action ?? "") + ": revision " + String(result.revision ?? "?") + (result.alreadyFinalized === true ? " (already finalized)" : result.replayed === true ? " (already accepted)" : "") + (result.splitStale === true ? " — the accepted split is STALE and must be re-submitted" : "") + (typeof result.closedTaskId === "string" ? " · requirements task " + result.closedTaskId + " completed" : "") + (typeof result.boardNote === "string" ? `
BOARD: ` + result.boardNote : "") + (result.redispatchable === true && typeof result.recordedSplitTaskId === "string" ? `
Split ticket ` + result.recordedSplitTaskId + " · " + String(result.splitTaskStatus) + "; use `cellwork_dispatch` for the original splitter." : ""));
      }
    },
    execute: async (args, exec) => {
      const argv = readArgs(args);
      const action = argString(argv, "action");
      const caller = callerFor(exec);
      if (caller.refusal !== null)
        return { ok: false, error: refusalText(caller.refusal), path: caller.refusal.path };
      if (caller.workspace === "" || caller.cell === null)
        return { ok: false, error: "cellwork_requirements: no active cell in this workspace — the tool is only callable inside a running cell" };
      const state = caller.cell;
      if (state.phase === "stopped")
        return { ok: false, error: "cellwork_requirements: cell " + state.cellId + " is stopped and archived" };
      if (caller.member !== PLANNER_MEMBER) {
        return { ok: false, error: "cellwork_requirements is PLANNER-ONLY: this session is " + JSON.stringify(caller.member === "" ? "not a cell member" : caller.member) + ". The captain authors nothing (clause 1); the planner writes and finalizes the document, and the captain relays the user's answers." };
      }
      if (action !== "finalize" && action !== "update")
        return { ok: false, error: "cellwork_requirements: action must be `finalize` or `update` (got " + JSON.stringify(action) + ")" };
      let text_ = null;
      const content = argString(argv, "content");
      if (content.trim() !== "")
        text_ = content;
      else {
        try {
          text_ = readRequirements(caller.workspace, state.cellId);
        } catch (error) {
          return { ok: false, error: "cellwork_requirements: the requirements document could not be read (" + (error instanceof Error ? error.message : String(error)) + ")" };
        }
      }
      if (text_ === null || text_.trim() === "") {
        return { ok: false, error: "cellwork_requirements: no document to validate — write `requirements.md` under " + requirementsPath(caller.workspace, state.cellId) + " or pass `content`" };
      }
      const validation = validateRequirementsText(text_);
      const path = requirementsPath(caller.workspace, state.cellId);
      const now = new Date;
      if (!validation.ok) {
        appendJournal(caller.workspace, state.cellId, { event: "requirements-refused", action, missing: validation.missing }, now);
        return { ok: false, error: "cellwork_requirements: the document is INCOMPLETE — these sections are missing or empty: " + validation.missing.join(", ") + ". Ask the user, fill them, and call again.", missing: [...validation.missing], sections: validation.sections, requirementsPath: path };
      }
      if (action === "finalize") {
        if (state.requirementsRevision > 0) {
          const accepted = (() => {
            try {
              return readRequirements(caller.workspace, state.cellId) ?? "";
            } catch {
              return "";
            }
          })();
          if (accepted === storedRequirementsText(text_)) {
            return { ok: true, action, revision: state.requirementsRevision, splitStale: state.splitStale, alreadyFinalized: true, sections: validation.sections, requirementsPath: path };
          }
          return { ok: false, error: "cellwork_requirements: revision " + String(state.requirementsRevision) + ' is already accepted and the document CHANGED — use {action:"update"} to revise it (an accepted revision is never rewritten in place)' };
        }
        writeRequirements(caller.workspace, state.cellId, text_);
        const board2 = boardOf(caller.workspace, state);
        const closed = await completeCellTask(exec, board2.teamId, (row) => String(row.kind ?? "") === "requirement" && String(row.owner ?? "") === PLANNER_MEMBER, "requirements revision 1 finalized");
        const next2 = { ...state, requirementsRevision: 1, requirementsBaseHash: requirementsHash(storedRequirementsText(text_)), phase: state.phase === "requirements" ? "split" : state.phase };
        transition(caller.workspace, next2, { event: "requirements-finalize", revision: 1, sections: validation.sections.map((section) => section.key), closedTaskId: closed ?? null, boardTeamId: board2.teamId, recordedTeamId: board2.recordedTeamId, ...board2.note === undefined ? {} : { boardNote: board2.note } }, now);
        return { ok: true, action, revision: 1, splitStale: next2.splitStale, alreadyFinalized: false, sections: validation.sections, requirementsPath: path, ...closed === undefined ? {} : { closedTaskId: closed }, ...board2.note === undefined ? {} : { boardNote: board2.note } };
      }
      const board = boardOf(caller.workspace, state);
      const commit = teamActions()?.commitResplit;
      if (commit !== undefined && state.teamId !== "") {
        const hash = requirementsHash(storedRequirementsText(text_));
        const expected = argv.expected_revision ?? state.requirementsRevision;
        if (typeof expected !== "number" || !Number.isSafeInteger(expected) || expected < 1)
          return { ok: false, error: "cellwork_requirements: update requires a finalized revision and a positive expected_revision" };
        const replayed = hash === state.requirementsUpdateHash && (expected === state.requirementsRevision - 1 || argv.expected_revision === undefined);
        if (!replayed && expected !== state.requirementsRevision)
          return { ok: false, error: "cellwork_requirements: expected revision " + String(expected) + ", found " + String(state.requirementsRevision) + " — re-read the accepted requirements and retry" };
        if (replayed && !acceptedRequirementsMatch(caller.workspace, state))
          return { ok: false, error: "cellwork_requirements: editable requirements have changed since the last acceptance; update against the current revision" };
        if (board.teamId !== state.teamId)
          return { ok: false, error: "cellwork_requirements: the exact recorded board could not be verified; requirements were kept" };
        let ticket = boardTasksOf(recordOf2(teams(), caller.workspace, board.teamId)).find((task) => task.id === state.splitTaskId);
        const revision2 = replayed ? state.requirementsRevision : expected + 1;
        let replacementSplitTaskId2 = "";
        const document = text_;
        if (!replayed) {
          const result = commit(exec.agent, { cellId: state.cellId, teamId: board.teamId, previousRevision: expected, revision: revision2 }, (chosen) => {
            const fresh = readCell(caller.workspace, state.cellId);
            if (!fresh.ok || fresh.state.phase === "stopped" || fresh.state.requirementsRevision !== expected)
              throw new Error("the Cellwork revision changed before publication");
            const previous = readRequirements(caller.workspace, state.cellId);
            if (fresh.state.requirementsUpdateHash === undefined && fresh.state.requirementsBaseHash === undefined) {
              writeCell(caller.workspace, { ...fresh.state, requirementsBaseHash: requirementsHash(previous ?? "") });
            }
            writeRequirements(caller.workspace, state.cellId, document);
            try {
              const splitStale = fresh.state.splitRevision !== null || fresh.state.splitStale;
              transition(caller.workspace, {
                ...fresh.state,
                requirementsRevision: revision2,
                requirementsUpdateHash: hash,
                splitTaskId: chosen.id,
                splitStale
              }, {
                event: "requirements-update",
                revision: revision2,
                previousRevision: expected,
                splitStale,
                splitTaskId: chosen.id,
                splitTaskStatus: chosen.status,
                redispatchable: true,
                recordedSplitTaskId: chosen.id,
                boardTeamId: board.teamId,
                recordedTeamId: state.teamId,
                ...chosen.replacement ? { replacementSplitTaskId: chosen.id } : {}
              }, now);
            } catch (error) {
              if (previous !== null)
                writeRequirements(caller.workspace, state.cellId, previous);
              throw error;
            }
            ticket = chosen;
            if (chosen.replacement)
              replacementSplitTaskId2 = chosen.id;
          });
          if (!result.ok)
            return { ok: false, error: "cellwork_requirements: " + result.error + " — re-read the current revision and retry the update" };
        }
        const status = String(ticket?.status ?? "");
        return {
          ok: true,
          action,
          revision: revision2,
          replayed,
          splitStale: replayed ? state.splitStale : state.splitRevision !== null || state.splitStale,
          sections: validation.sections,
          requirementsPath: path,
          splitTaskId: ticket?.id ?? "",
          splitTaskStatus: status,
          redispatchable: status === "pending" || status === "claimed" || status === "in_progress",
          replacementSplitTaskId: replacementSplitTaskId2,
          recordedSplitTaskId: ticket?.id ?? state.splitTaskId
        };
      }
      const revision = Math.max(1, state.requirementsRevision) + 1;
      const record = recordOf2(teams(), caller.workspace, board.teamId);
      const splitTask = findSplitTicket(boardTasksOf(record), state.splitTaskId ?? "", true) ?? findSplitTicket(boardTasksOf(record), state.splitTaskId ?? "", false);
      const splitTaskId = splitTask === undefined ? "" : String(splitTask.id ?? "");
      const splitTaskStatus = splitTask === undefined ? "" : String(splitTask.status ?? "");
      const redispatchable = splitTaskStatus === "pending" || splitTaskStatus === "claimed" || splitTaskStatus === "in_progress";
      let replacementSplitTaskId = "";
      if (!redispatchable && board.teamId !== "" && splitTaskId !== "") {
        const appended = await dsh.executeTool({
          name: "agent_teams_plan",
          arguments: {
            action: "create_task",
            task: {
              subject: "Re-split for requirements revision " + String(revision),
              description: "The requirements document moved to revision " + String(revision) + ". Re-read `<cell>/requirements.md` and `cellwork_status`, then submit ONE measured graph against revision " + String(revision) + ' with `cellwork_split {action:"submit"}`. Only NEW or CHANGED work needs a task: the activation reuses the board row of every key it keeps, and marks what you drop cancelled.',
              kind: "work",
              owner: SPLITTER_MEMBER,
              blocked_by: []
            }
          },
          agent: exec.agent
        });
        if (appended.ok) {
          const row = typeof appended.value === "object" && appended.value !== null ? appended.value : {};
          const task = typeof row.task === "object" && row.task !== null ? row.task : undefined;
          replacementSplitTaskId = typeof task?.id === "string" ? task.id : "";
        }
        if (replacementSplitTaskId === "")
          return { ok: false, error: "cellwork_requirements: the Team plane did not reserve a split ticket for revision " + String(revision) + " — requirements were kept (" + String(appended.error ?? "the append returned no task id") + ")" };
      }
      writeRequirements(caller.workspace, state.cellId, text_);
      const recordedSplitTaskId = replacementSplitTaskId !== "" ? replacementSplitTaskId : splitTaskId !== "" ? splitTaskId : state.splitTaskId ?? "";
      const next = { ...state, requirementsRevision: revision, requirementsUpdateHash: requirementsHash(storedRequirementsText(text_)), splitTaskId: recordedSplitTaskId, splitStale: state.splitRevision !== null ? true : state.splitStale };
      transition(caller.workspace, next, { event: "requirements-update", revision, previousRevision: state.requirementsRevision, splitStale: next.splitStale, splitTaskId, splitTaskStatus, redispatchable, recordedSplitTaskId, boardTeamId: board.teamId, recordedTeamId: board.recordedTeamId, ...board.note === undefined ? {} : { boardNote: board.note }, ...replacementSplitTaskId === "" ? {} : { replacementSplitTaskId } }, now);
      if (replacementSplitTaskId !== "") {
        appendJournal(caller.workspace, caller.cell.cellId, { event: "split-task-replaced", previousTaskId: splitTaskId, replacementTaskId: replacementSplitTaskId, revision }, now);
      }
      return {
        ok: true,
        action,
        revision,
        splitStale: next.splitStale,
        alreadyFinalized: false,
        sections: validation.sections,
        requirementsPath: path,
        splitTaskId,
        splitTaskStatus,
        redispatchable,
        replacementSplitTaskId,
        recordedSplitTaskId,
        ...board.note === undefined ? {} : { boardNote: board.note },
        ...splitTaskId === "" ? { message: "no split task is on the board yet — the splitter will receive the whole graph when it is dispatched" } : redispatchable ? { message: "the SAME split task " + splitTaskId + " is re-dispatched with revision " + String(revision) + (next.splitStale ? " and the split marked STALE" : "") + " — dispatch it with `cellwork_dispatch`" } : { message: "split task " + splitTaskId + " is " + splitTaskStatus + " and this board has no reopen verb, so a replacement row " + (replacementSplitTaskId === "" ? "could NOT be appended (no live team to append to)" : replacementSplitTaskId) + " carries the re-split with revision " + String(revision) + " — dispatch it with `cellwork_dispatch`" }
      };
    }
  }));
  disposers.push(dsh.registerTool({
    name: "cellwork_recon",
    description: "PLANNER/SUBCAPTAIN only: raise READ-ONLY consults (label exactly `Explorer` or `Researcher`) through the `mpdConsults` service, so the roles row applies the read-only deny list to the child and places it one level below the caller as a LEAF (caller agent depth + 1 — `cellwork.depthMax` counts nested CELLS and never caps the child). ONE question (`{role, task}`, the legacy blocking form) returns its report; 1..16 questions (`{role, questions}`, the per-call bound is `cellwork.recon.maxQuestions`) run CONCURRENTLY and the call returns only when ALL of them are settled, one row per question. Every report is journaled in the cell; an absent `mpdConsults` service is refused by name, never replaced by an unsupervised spawn.",
    parameters: {
      type: "object",
      properties: {
        role: { type: "string", enum: ["Explorer", "Researcher"], description: "The read-only roster role; the label is applied verbatim so the roles row applies the read-only deny list." },
        task: { type: "string", description: "The ONE question the consult must answer (legacy blocking form; exactly one of `task`/`questions`)." },
        questions: { type: "array", items: { type: "string" }, description: "1..`cellwork.recon.maxQuestions` questions (default 16) settled CONCURRENTLY; the call returns when every one is settled (exactly one of `task`/`questions`)." }
      },
      required: ["role"],
      additionalProperties: false
    },
    output: {
      schema: {
        type: "object",
        properties: {
          ok: { type: "boolean" },
          error: { type: "string" },
          path: { type: "string" },
          role: { type: "string" },
          label: { type: "string" },
          report: { type: "string" },
          stopReason: { oneOf: [{ type: "string" }, { type: "null" }] },
          personaInjected: { type: "boolean" },
          reports: {
            type: "array",
            items: {
              type: "object",
              properties: {
                question: { type: "string" },
                report: { type: "string" },
                stopReason: { oneOf: [{ type: "string" }, { type: "null" }] },
                interrupted: { type: "boolean" },
                handoff: { type: "string" }
              },
              required: ["question", "report", "stopReason"]
            }
          }
        },
        required: ["ok"]
      },
      render: (_args, value) => {
        const result = typeof value === "object" && value !== null ? value : {};
        if (result.ok === false)
          return text("cellwork_recon refused: " + String(result.error ?? "unknown refusal"));
        const rows = Array.isArray(result.reports) ? result.reports : [];
        if (rows.length > 0) {
          return text(String(result.label ?? "consult") + " — " + String(rows.length) + " report(s)" + (result.personaInjected === true ? ", persona injected" : ", NO persona readable") + `:

` + rows.map((row, index) => "[" + String(index + 1) + "] " + String(row.question ?? "") + `
` + String(row.report ?? "") + (row.stopReason === null || row.stopReason === undefined ? "" : `
(stopReason: ` + String(row.stopReason) + ")" + (row.handoff === undefined ? "" : `
(handoff: ` + String(row.handoff) + ")"))).join(`

`));
        }
        return text(String(result.label ?? "consult") + " report (" + String(result.report ?? "").length + " chars" + (result.personaInjected === true ? ", persona injected" : ", NO persona readable") + `):

` + String(result.report ?? ""));
      }
    },
    execute: async (args, exec) => {
      const argv = readArgs(args);
      const caller = callerFor(exec);
      if (caller.refusal !== null)
        return { ok: false, error: refusalText(caller.refusal), path: caller.refusal.path };
      const noCell = noLiveCellRefusal(caller, "cellwork_recon");
      if (noCell !== undefined)
        return { ok: false, error: noCell };
      const cell = caller.cell;
      if (cell === null)
        return { ok: false, error: "cellwork_recon: no active cell in this workspace" };
      const result = await runRecon({
        consults: consults(),
        exec,
        workspace: caller.workspace,
        cell,
        caller: { member: caller.member, mode: caller.seat?.mode ?? "member" },
        personaFor,
        now: new Date,
        maxQuestions: knobOf("reconMaxQuestions"),
        consultMax: knobOf("consultMax")
      }, {
        role: argString(argv, "role"),
        ...typeof argv.task === "string" ? { task: argv.task } : {},
        ...Array.isArray(argv.questions) ? { questions: argv.questions } : {}
      });
      return result.ok ? { ...result } : { ok: false, error: result.error };
    }
  }));
  disposers.push(dsh.registerTool({
    name: "cellwork_delegate",
    description: "PLANNER / SUBCAPTAIN / recorded MEMBER only (the cell captain is refused): start 1..32 BACKGROUND consults in ONE call and return their `consultId`s immediately, before any child settles. Roles are ANY roster role — writers included — and are canonicalised by the roles row (`deep worker` = `Deep-Worker` = `Deep Worker`), so the answer echoes the canonical name. ALL-OR-NOTHING: an unknown role, an empty field or more than `cellwork.delegate.maxTasks` (default 32) tasks refuses the whole call and starts nothing. Over-cap work QUEUES on the ONE consult supervisor's budget (`cellwork.consultMax`, default 32; an explicit `MPD_DSH_CONSULT_MAX` still wins) and is never refused. Collect with `cellwork_consult`; for read-only reconnaissance prefer `cellwork_recon`.",
    parameters: {
      type: "object",
      properties: {
        tasks: {
          type: "array",
          description: "1..`cellwork.delegate.maxTasks` tasks (default 32) started in ONE pass; every one must validate or the call starts nothing.",
          items: {
            type: "object",
            properties: {
              role: { type: "string", description: "A roster role NAME (any case, space, hyphen or underscore spelling; see `mpd_roles_list`)." },
              task: { type: "string", description: "The assignment / question this consult answers." },
              context: { type: "string", description: "Supporting text for the subproblem." },
              scope: { type: "object", description: "Project helper: explicit read/write path lists. Omit for a text-only helper." }
            },
            required: ["role", "task"],
            additionalProperties: false
          }
        }
      },
      required: ["tasks"],
      additionalProperties: false
    },
    output: {
      schema: {
        type: "object",
        properties: {
          ok: { type: "boolean" },
          error: { type: "string" },
          started: { type: "integer" },
          consults: {
            type: "array",
            items: {
              type: "object",
              properties: {
                consultId: { type: "string" },
                role: { type: "string" },
                startedAt: { type: "number" }
              },
              required: ["consultId", "role", "startedAt"]
            }
          }
        },
        required: ["ok"]
      },
      render: (_args, value) => {
        const result = typeof value === "object" && value !== null ? value : {};
        if (result.ok === false)
          return text("cellwork_delegate refused: " + String(result.error ?? "unknown refusal"));
        const rows = Array.isArray(result.consults) ? result.consults : [];
        return text("started " + String(result.started ?? rows.length) + " background consult(s) — collect them with `cellwork_consult`:\n" + rows.map((row) => "- " + String(row.role ?? "") + " · " + String(row.consultId ?? "")).join(`
`));
      }
    },
    execute: async (args, exec) => {
      const argv = readArgs(args);
      const caller = callerFor(exec);
      if (caller.refusal !== null)
        return { ok: false, error: refusalText(caller.refusal), path: caller.refusal.path };
      const noCell = noLiveCellRefusal(caller, "cellwork_delegate");
      if (noCell !== undefined)
        return { ok: false, error: noCell };
      const seatRefusal = consultSeatRefusal("cellwork_delegate", caller.seat);
      if (seatRefusal !== undefined)
        return { ok: false, error: seatRefusal };
      const cell = caller.cell;
      if (cell === null)
        return { ok: false, error: "cellwork_delegate: no active cell in this workspace" };
      let assignment;
      try {
        assignment = assignmentOf(exec.agent, caller);
      } catch (error) {
        return { ok: false, error: `cellwork_delegate: ${error instanceof Error ? error.message : String(error)}` };
      }
      const result = await startDelegation({
        ...assignment === undefined ? {} : { owner: assignment.owner, helperFiles: assignment.helperFiles },
        service: consults,
        rosterNames,
        cellId: cell.cellId,
        workspace: caller.workspace,
        exec,
        now: new Date,
        book: consultBook,
        teamId: assignment?.teamId ?? cell.teamId,
        teamActions,
        maxTasks: knobOf("delegateMaxTasks"),
        consultMax: knobOf("consultMax")
      }, argv.tasks);
      return result.ok ? { ...result } : { ok: false, error: result.error };
    }
  }));
  disposers.push(dsh.registerTool({
    name: "cellwork_consult",
    description: 'PLANNER / SUBCAPTAIN / recorded MEMBER only (the cell captain is refused): list, wait for, collect or cancel the consults THIS cell started through `cellwork_delegate`. `list` answers only this cell\'s ids that the consult supervisor still knows (a direct `mpd_role_consult {action:"collect"}` releases one, and a restart drops every handle); `wait` clamps `timeoutMs` to 1..60000 (default 30000) and a timed-out wait answers `state:"running"` rather than throwing; `collect` returns the settled report and RELEASES the record; `cancel` interrupts that child and journals it. An id this cell did not start is refused, not guessed.',
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: [...CONSULT_ACTIONS], description: "list | wait | collect | cancel." },
        consultId: { type: "string", description: "The id `cellwork_delegate` returned; required for every action except `list`." },
        timeoutMs: { type: "number", description: "The `wait` bound in ms, clamped to 1.." + String(CONSULT_WAIT_MAX_MS) + "; default " + String(CONSULT_WAIT_DEFAULT_MS) + "." }
      },
      required: ["action"],
      additionalProperties: false
    },
    output: {
      schema: {
        type: "object",
        properties: {
          ok: { type: "boolean" },
          error: { type: "string" },
          action: { type: "string" },
          consults: {
            type: "array",
            items: {
              type: "object",
              properties: {
                consultId: { type: "string" },
                role: { type: "string" },
                state: { type: "string" },
                startedAt: { type: "number" },
                elapsedMs: { type: "number" },
                hostRetries: { type: "number", description: "How many times the HOST refused a live slot before this consult started (§6.1); absent when it was admitted first time." },
                question: { type: "string" }
              }
            }
          },
          consultId: { type: "string" },
          role: { type: "string" },
          state: { type: "string" },
          startedAt: { type: "number" },
          elapsedMs: { type: "number" },
          handoff: { type: "string" },
          errorDetail: { type: "string", description: "The consult's OWN failure text (a raised child that never reported), distinct from a refusal." },
          report: {
            type: "object",
            properties: {
              role: { type: "string" },
              status: { type: "string" },
              summary: { type: "string" },
              recommendation: { type: "string" },
              details: { type: "string" },
              evidence: { type: "array", items: { type: "string" } },
              stopReason: { oneOf: [{ type: "string" }, { type: "null" }] },
              consultId: { type: "string" },
              elapsedMs: { type: "number" },
              handoff: { type: "string" },
              lastActivity: { type: "string" }
            }
          }
        },
        required: ["ok"]
      },
      render: (_args, value) => {
        const result = typeof value === "object" && value !== null ? value : {};
        if (result.ok === false)
          return text("cellwork_consult refused: " + String(result.error ?? "unknown refusal"));
        const rows = Array.isArray(result.consults) ? result.consults : [];
        if (result.action === "list") {
          return text(rows.length === 0 ? "this cell has no consult the supervisor still knows — start work with `cellwork_delegate`" : "this cell's consults (" + String(rows.length) + `):
` + rows.map((row) => "- " + String(row.role ?? "") + " · " + String(row.consultId ?? "") + " · " + String(row.state ?? "") + " · " + String(row.elapsedMs ?? 0) + " ms" + (typeof row.hostRetries === "number" ? " · hostRetries " + String(row.hostRetries) : "") + " · " + String(row.question ?? "")).join(`
`));
        }
        const report = typeof result.report === "object" && result.report !== null ? result.report : undefined;
        if (report === undefined)
          return text(String(result.action ?? "consult") + " · " + String(result.role ?? "") + " · " + String(result.state ?? "running") + " · " + String(result.elapsedMs ?? 0) + " ms" + (typeof result.errorDetail === "string" ? `
` + result.errorDetail : ""));
        return text(String(result.action ?? "collect") + " · " + String(report.role ?? "") + " · " + String(report.status ?? "") + " · " + String(report.elapsedMs ?? 0) + " ms" + (report.summary === undefined || report.summary === "" ? "" : `

` + String(report.summary)) + (Array.isArray(report.evidence) && report.evidence.length > 0 ? `

evidence:
` + report.evidence.map((entry) => "- " + String(entry)).join(`
`) : ""));
      }
    },
    execute: async (args, exec) => {
      const argv = readArgs(args);
      const caller = callerFor(exec);
      if (caller.refusal !== null)
        return { ok: false, error: refusalText(caller.refusal), path: caller.refusal.path };
      const noCell = noLiveCellRefusal(caller, "cellwork_consult");
      if (noCell !== undefined)
        return { ok: false, error: noCell };
      const seatRefusal = consultSeatRefusal("cellwork_consult", caller.seat);
      if (seatRefusal !== undefined)
        return { ok: false, error: seatRefusal };
      const cell = caller.cell;
      if (cell === null)
        return { ok: false, error: "cellwork_consult: no active cell in this workspace" };
      let assignment;
      try {
        assignment = assignmentOf(exec.agent, caller);
      } catch (error) {
        return { ok: false, error: `cellwork_consult: ${error instanceof Error ? error.message : String(error)}` };
      }
      const result = await runConsultAction({
        ...assignment === undefined ? {} : { owner: assignment.owner },
        service: consults,
        rosterNames,
        cellId: cell.cellId,
        workspace: caller.workspace,
        exec,
        now: new Date,
        book: consultBook,
        teamId: assignment?.teamId ?? cell.teamId,
        teamActions
      }, { action: argString(argv, "action"), consultId: argString(argv, "consultId"), timeoutMs: argv.timeoutMs });
      return result;
    }
  }));
  disposers.push(dsh.registerTool({
    name: "cellwork_split",
    description: "The SPLITTER's tool (cell-splitter only) for `submit`; any cell seat may `show` the last verdict. `submit` MEASURES every task (declared input bytes → tokens, the model-read context window) and validates the graph (dependency answer, acyclicity, write-scope ordering, verifier ≠ writer, role existence), accepting or refusing with a per-task breakdown; a refused split may be resubmitted. NON-FATAL `warnings` are reported BESIDE the verdict and never change `accepted`: a `work`/`repair`/`integration` task that declares NO `writeScopes` freezes a contract allowing no path, so its writer would stop at the first edit — declare the scopes, or amend the contract with the captain BEFORE the first write.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["submit", "show"], description: "submit a graph, or show the last measured verdict." },
        revision: { type: "number", description: "submit: the requirements revision the graph targets; defaults to the accepted one." },
        tasks: {
          type: "array",
          items: {
            type: "object",
            properties: {
              key: { type: "string", description: "Stable task key; also the contract file name." },
              subject: { type: "string", description: "One-line title." },
              description: { type: "string", description: "The owner's acceptance text." },
              kind: { type: "string", enum: ["requirement", "work", "review", "repair", "integration"], description: "Chain kind; omitted means work." },
              ownerRole: { type: "string", description: "A roster role name or a cell role." },
              member: { type: "string", description: "The board member this task is raised for; omitted means the member IS the owner role. Several tasks may share one member; several members may share one role." },
              writeScopes: { type: "array", items: { type: "string" }, description: "Paths the task may write." },
              blockedBy: { type: "array", items: { type: "string" }, description: "Task keys that must close first; [] is an explicit root." },
              independent: { type: "boolean", description: "Explicit root, alternative to blockedBy: []." },
              inputs: { type: "array", items: { type: "string" }, description: "Workspace-relative paths the plugin MEASURES." },
              verify: { type: "boolean", description: "true when this task's work needs exactly one review task." }
            },
            required: ["key", "subject", "description", "ownerRole"],
            additionalProperties: false
          }
        }
      },
      required: ["action"],
      additionalProperties: false
    },
    output: {
      schema: {
        type: "object",
        properties: {
          ok: { type: "boolean" },
          error: { type: "string" },
          path: { type: "string" },
          action: { type: "string" },
          accepted: { type: "boolean" },
          revision: { type: "number" },
          findings: { type: "array", items: { type: "object" } },
          warnings: { type: "array", items: { type: "object" }, description: "NON-FATAL advisories, in two classes: `write-scopes-empty` (a `work`/`repair`/`integration` task with no write scope) and `seat-width-short` (an owner role whose ready-frontier width exceeds the board member names its tasks declare). They never change `accepted`." },
          roles: { type: "array", items: { type: "object" } },
          tasks: { type: "array", items: { type: "object" } },
          totals: { type: "object" },
          splitPath: { type: "string" },
          supersededRevision: { oneOf: [{ type: "number" }, { type: "null" }] },
          message: { type: "string" }
        },
        required: ["ok"]
      },
      render: (_args, value) => {
        const result = typeof value === "object" && value !== null ? value : {};
        if (result.ok === false)
          return text("cellwork_split refused: " + String(result.error ?? "unknown refusal"));
        const warnings = Array.isArray(result.warnings) ? result.warnings : [];
        const warnLine = warnings.length === 0 ? "" : (() => {
          const codes = new Set(warnings.map((warning) => String(warning.code ?? "")));
          const onlyScopes = codes.size > 0 && [...codes].every((code) => code === "write-scopes-empty");
          const heading = onlyScopes ? `
SCOPE WARNING(S)` : `
SPLIT WARNING(S)`;
          const remedies = [];
          if (codes.has("write-scopes-empty"))
            remedies.push("declare `writeScopes` in the next revision, or ask the captain for a scope extension BEFORE the first write");
          if (codes.has("seat-width-short"))
            remedies.push("declare more `member` names (`<role>-2`, `<role>-3`, …) in the next revision so each ready row runs on its own seat, or add dependency edges if those rows must not run together");
          if (remedies.length === 0)
            remedies.push("repair each advisory above in the next revision");
          return heading + " — non-fatal, the split stays accepted: " + warnings.map((warning) => String(warning.taskKey ?? "?") + ": " + String(warning.detail ?? warning.code ?? "")).join(" | ") + `
Remedy: ` + remedies.join("; ");
        })();
        if (typeof result.message === "string")
          return text(result.message + warnLine);
        return text("split revision " + String(result.revision ?? "?") + ": " + (result.accepted === true ? "ACCEPTED" : "REFUSED") + (result.accepted === true ? "" : " — the per-task breakdown is at " + String(result.splitPath ?? "?")) + warnLine + `
` + JSON.stringify(result.totals ?? {}, null, 2));
      }
    },
    execute: async (args, exec) => {
      const argv = readArgs(args);
      const action = argString(argv, "action");
      const caller = callerFor(exec);
      if (caller.refusal !== null)
        return { ok: false, error: refusalText(caller.refusal), path: caller.refusal.path };
      if (caller.workspace === "" || caller.cell === null)
        return { ok: false, error: "cellwork_split: no active cell in this workspace" };
      const state = caller.cell;
      if (state.phase === "stopped")
        return { ok: false, error: "cellwork_split: cell " + state.cellId + " is stopped and archived" };
      if (action === "show") {
        const latest = latestSplit(caller.workspace, state.cellId);
        if (latest === null)
          return { ok: false, error: "cellwork_split show: no split has been submitted for " + state.cellId + " yet" };
        const read = latest.read;
        if (!read.ok)
          return { ok: false, error: "cellwork_split show: " + read.detail, path: read.path };
        const verdict2 = read.verdict;
        return { ok: true, action, accepted: verdict2.accepted, revision: verdict2.revision, findings: verdict2.findings, warnings: verdict2.warnings, roles: verdict2.roles, tasks: verdict2.tasks, totals: verdict2.totals, splitPath: splitPathFor(caller.workspace, verdict2) };
      }
      if (action !== "submit")
        return { ok: false, error: "cellwork_split: action must be `submit` or `show` (got " + JSON.stringify(action) + ")" };
      if (caller.member !== SPLITTER_MEMBER) {
        return { ok: false, error: "cellwork_split submit is SPLITTER-ONLY: this session is " + JSON.stringify(caller.member === "" ? "not a cell member" : caller.member) + ". The split is requirement reasoning (clause 1) and belongs to cell-splitter, not the captain." };
      }
      if (state.requirementsRevision === 0)
        return { ok: false, error: "cellwork_split: the requirements document has not been FINALIZED yet (revision 0) — wait for the planner to close the interview and the captain to dispatch you" };
      if (!acceptedRequirementsMatch(caller.workspace, state))
        return { ok: false, error: "cellwork_split: editable requirements differ from the accepted revision — retry the planner update before splitting" };
      const asked = typeof argv.revision === "number" ? argv.revision : state.requirementsRevision;
      if (asked !== state.requirementsRevision) {
        return { ok: false, error: "cellwork_split: revision " + String(asked) + " does not match the accepted requirements revision " + String(state.requirementsRevision) + " — a split is judged against the document it targets; re-read `cellwork_status` and resubmit against revision " + String(state.requirementsRevision) };
      }
      const rawTasks = Array.isArray(argv.tasks) ? argv.tasks : [];
      if (rawTasks.length === 0)
        return { ok: false, error: "cellwork_split: `tasks` is empty — submit the graph the planner's requirements justify" };
      const roster2 = rosterNames();
      if (roster2.length === 0)
        return { ok: false, error: "cellwork_split: the roster service (`mpdRoles`) is absent or empty in this composition, so owner roles cannot be validated — mount the roles row and resubmit" };
      const submission = {
        revision: asked,
        tasks: rawTasks.map((entry) => {
          const row = readArgs(entry);
          return {
            key: argString(row, "key"),
            subject: argString(row, "subject"),
            description: argString(row, "description"),
            ...argString(row, "kind") === "" ? {} : { kind: argString(row, "kind") },
            ownerRole: argString(row, "ownerRole"),
            ...argString(row, "member") === "" ? {} : { member: argString(row, "member") },
            writeScopes: stringList(row.writeScopes),
            blockedBy: Array.isArray(row.blockedBy) ? stringList(row.blockedBy) : row.independent === true ? [] : undefined,
            independent: row.independent === true,
            inputs: stringList(row.inputs),
            verify: row.verify === true
          };
        })
      };
      const verdict = await submitSplit({ workspace: caller.workspace, checkout: dsh.workspaceRoot(exec), cellId: state.cellId, config, roster: roster2, window: windowFor, now: new Date }, submission);
      const splitPath2 = splitPathFor(caller.workspace, verdict);
      if (verdict.accepted) {
        const fresh = readCell(caller.workspace, state.cellId);
        if (!fresh.ok || fresh.state.phase === "stopped" || fresh.state.requirementsRevision !== asked || !acceptedRequirementsMatch(caller.workspace, fresh.state))
          return { ok: false, error: "cellwork_split: the requirements changed during measurement — re-read `cellwork_status` and submit against the current revision" };
        const supersededRevision = fresh.state.splitRevision !== null && fresh.state.splitRevision !== verdict.revision ? fresh.state.splitRevision : null;
        transition(caller.workspace, { ...fresh.state, splitRevision: verdict.revision, splitStale: false }, { event: "split-accepted", revision: verdict.revision, totals: verdict.totals, ...supersededRevision === null ? {} : { supersededRevision } }, new Date);
        if (supersededRevision !== null) {
          appendJournal(caller.workspace, state.cellId, { event: "split-superseded", revision: supersededRevision, by: verdict.revision, activated: state.activatedRevision }, new Date);
        }
        return { ok: true, action, accepted: true, revision: verdict.revision, findings: verdict.findings, warnings: verdict.warnings, roles: verdict.roles, tasks: verdict.tasks, totals: verdict.totals, splitPath: splitPath2, supersededRevision, message: "split revision " + String(verdict.revision) + " ACCEPTED" + (supersededRevision === null ? "" : " (revision " + String(supersededRevision) + " is superseded)") + " — the captain may call `cellwork_activate`" };
      }
      appendJournal(caller.workspace, state.cellId, { event: "split-refused", revision: verdict.revision, findings: verdict.findings.map((finding) => ({ code: finding.code, taskKey: finding.taskKey, detail: finding.detail })), warnings: verdict.warnings.map((warning) => ({ code: warning.code, taskKey: warning.taskKey })), refused: verdict.totals.refusedCount }, new Date);
      return { ok: true, action, accepted: false, revision: verdict.revision, findings: verdict.findings, warnings: verdict.warnings, roles: verdict.roles, tasks: verdict.tasks, totals: verdict.totals, splitPath: splitPath2 };
    }
  }));
  disposers.push(dsh.registerTool({
    name: "cellwork_activate",
    description: "CAPTAIN only: materialise an ACCEPTED split on the LIVE team record. Requires an accepted split of the CURRENT requirements revision (a stale split is refused unless its revision is passed explicitly). Writes one frozen contract per NEW code task, raises ONE member per distinct `member` (its owner role routes it, persona TEXT in the prompt), appends each NEW task owned by that member with reviews blocked by their work task, opens a verify loop for EVERY code task that has none yet BEFORE dispatch (a kept task whose frozen contract already names a loop is left untouched), then dispatches owner-only. A failed pass is checkpointed and the SAME accepted revision resumes it; a newer accepted revision supersedes an older in-flight one (revisions never move backwards). A NEWER revision APPENDS to the same team: kept work reuses its board row, added work is appended, dropped work is marked `cancelled` and never deleted. On a re-split the result carries a `notice` stating how many tasks were kept, that their FROZEN contracts are NOT rewritten (a scope expansion needs a manual re-freeze plus a new verify loop), that this activation dispatched owner-only, and the one stage-4 exception where a kept contract IS rebuilt with its loop id. It never re-creates the team.",
    parameters: {
      type: "object",
      properties: {
        revision: { type: "number", description: "The accepted split revision to activate when the requirements moved on (explicitly acknowledges staleness)." }
      },
      additionalProperties: false
    },
    output: {
      schema: {
        type: "object",
        properties: {
          ok: { type: "boolean" },
          error: { type: "string" },
          path: { type: "string" },
          mintedTeamId: { type: "string", description: "The execution team this pass MINTED, when it did — also present on a failure that minted before stopping, naming the team a retry will address." },
          mintTrigger: { type: "string", enum: ["ended", "absent"], description: "Why the pass minted: `ended` (the planning record is terminal) or `absent` (no record exists). `unreadable` is never reported here — that pass REFUSES instead of minting." },
          cellId: { type: "string" },
          mode: { type: "string", description: "`initial` for the first materialisation, `resplit` when a newer revision appended to the same team." },
          revision: { type: "number" },
          contracts: { type: "array", items: { type: "string" } },
          membersRaised: { type: "array", items: { type: "string" } },
          reused: { type: "array", items: { type: "string" }, description: "Board names reused from the cell record or the live roster instead of raised." },
          tasks: { type: "array", items: { type: "object" } },
          kept: { type: "array", items: { type: "string" }, description: "Split keys whose live board row was reused (never duplicated)." },
          cancelled: { type: "array", items: { type: "object" }, description: "Work this revision dropped: `{key, boardId}`, marked cancelled on the cell record and never deleted." },
          loops: { type: "array", items: { type: "object" } },
          dispatch: { type: "object" },
          notice: { type: "string", description: "Present on a re-split: how many tasks were kept, that their frozen contracts are NOT rewritten, what a scope expansion therefore needs, that this activation dispatched owner-only, and the stage-4 rebuild exception." },
          boardNote: { type: "string", description: "Present when a re-split ran on the RECORDED team id because no resolver evidence verified it (`unverified`): names the recorded id, says the resolution is unverified, and carries the resolver's own note. It is a warning, not a refusal — the old cell still runs; do NOT start a new cell." }
        },
        required: ["ok"]
      },
      render: (_args, value) => {
        const result = typeof value === "object" && value !== null ? value : {};
        if (result.ok === false)
          return text("cellwork_activate refused: " + String(result.error ?? "unknown refusal"));
        const dispatch = typeof result.dispatch === "object" && result.dispatch !== null ? result.dispatch : {};
        const pairs = Array.isArray(dispatch.pairs) ? dispatch.pairs : [];
        const skipped = Array.isArray(dispatch.skipped) ? dispatch.skipped : [];
        return text("cell activated on split revision " + String(result.revision ?? "?") + (result.mode === "resplit" ? " (re-split: " + String(Array.isArray(result.kept) ? result.kept.length : 0) + " kept, " + String(Array.isArray(result.cancelled) ? result.cancelled.length : 0) + " cancelled)" : "") + ": " + String(Array.isArray(result.tasks) ? result.tasks.length : 0) + " task(s), " + String(Array.isArray(result.loops) ? result.loops.length : 0) + " verify loop(s), " + pairs.length + " dispatched" + (skipped.length === 0 ? "" : ", " + skipped.length + " reported: " + skipped.map((row) => String(row.subject ?? row.taskId) + ": " + String(row.reason)).join("; ")) + (typeof result.notice === "string" ? `
NOTICE: ` + result.notice : "") + (typeof result.boardNote === "string" ? `
BOARD: ` + result.boardNote : ""));
      }
    },
    execute: serializeActivation(async (args, exec) => {
      const argv = readArgs(args);
      const caller = callerFor(exec);
      if (caller.refusal !== null)
        return { ok: false, error: refusalText(caller.refusal), path: caller.refusal.path };
      if (caller.workspace === "" || caller.cell === null)
        return { ok: false, error: "cellwork_activate: no active cell in this workspace" };
      const state = caller.cell;
      if (sessionIdOf(exec.agent) === "") {
        return { ok: false, error: "cellwork_activate: this dispatch carries no LIVE caller agent (no session id), so the verify loops cannot be opened under a real session — nothing was materialised. Call this tool from a live agent session; a detached or synthetic handle is not accepted." };
      }
      if (caller.sessionId === "" || caller.sessionId !== state.captainSessionId)
        return { ok: false, error: "cellwork_activate is CAPTAIN-ONLY: the captain of " + state.cellId + " is session " + state.captainSessionId + ", which is not this caller" };
      if (state.phase === "stopped")
        return { ok: false, error: "cellwork_activate: cell " + state.cellId + " is stopped and archived" };
      if (!acceptedRequirementsMatch(caller.workspace, state))
        return { ok: false, error: "cellwork_activate: editable requirements differ from the accepted revision — retry the planner update before activating" };
      if (state.teamId === "")
        return { ok: false, error: "cellwork_activate: no planning team is recorded on " + state.cellId + " — run `cellwork_start` first" };
      const acceptedRevision = state.splitRevision;
      if (acceptedRevision === null)
        return { ok: false, error: "cellwork_activate: no split has been ACCEPTED for this cell — the splitter must submit one first" };
      const explicit = typeof argv.revision === "number" ? argv.revision : undefined;
      const movedOn = state.splitStale || acceptedRevision !== state.requirementsRevision;
      if (movedOn && explicit !== acceptedRevision) {
        return { ok: false, error: "cellwork_activate: split revision " + String(acceptedRevision) + " is STALE (requirements revision " + String(state.requirementsRevision) + (state.splitStale ? ", marked stale by an update" : "") + ") — the splitter must re-submit against the current revision; to activate the stale revision deliberately, pass {revision:" + String(acceptedRevision) + "}" };
      }
      if (state.activatedRevision !== null) {
        if (acceptedRevision === state.activatedRevision) {
          return { ok: false, error: "cellwork_activate: split revision " + String(state.activatedRevision) + " is already materialised on team " + state.teamId + " — nothing would be added. A re-split is a requirements `update` (which bumps the revision and marks the split stale), a NEW accepted split revision, then this call again" };
        }
        if (acceptedRevision < state.activatedRevision) {
          return { ok: false, error: "cellwork_activate: split revision " + String(acceptedRevision) + " is OLDER than the materialised revision " + String(state.activatedRevision) + " — revisions only move forward; accept a newer split instead" };
        }
      }
      if (state.activationInFlight !== null && state.activationInFlight !== undefined && acceptedRevision < state.activationInFlight) {
        return { ok: false, error: "cellwork_activate: split revision " + String(acceptedRevision) + " is OLDER than the in-flight revision " + String(state.activationInFlight) + " — revisions only move forward; accept a newer split instead" };
      }
      if (state.activationInFlight !== null && state.activationInFlight !== undefined && state.activationInFlight !== acceptedRevision) {
        appendJournal(caller.workspace, state.cellId, { event: "activation-in-flight-superseded", previous: state.activationInFlight, by: acceptedRevision, reason: "the accepted split moved on; the older partial is abandoned and its recorded rows are reconciled by this materialisation" }, new Date);
      }
      const stored = readSplit(caller.workspace, state.cellId, acceptedRevision);
      if (!stored.ok)
        return { ok: false, error: "cellwork_activate: " + stored.detail, path: stored.path };
      if (!stored.verdict.accepted)
        return { ok: false, error: "cellwork_activate: revision " + String(acceptedRevision) + " was REFUSED by the measured verdict — the splitter must fix the findings and resubmit" };
      const activatedAt = new Date;
      const persistPartial = (partial, error) => {
        const mintRecord = partial.mintedTeamId === undefined ? {} : {
          mintedTeamId: partial.mintedTeamId,
          teamId: partial.mintedTeamId,
          planningTeamId: state.planningTeamId === "" ? state.teamId : state.planningTeamId
        };
        const taskTable = { ...state.activatedTasks };
        const loopTable2 = { ...state.activatedLoops ?? {} };
        for (const [key, id] of Object.entries(partial.retired ?? {})) {
          if (taskTable[key] !== id)
            continue;
          delete taskTable[key];
          delete loopTable2[key];
        }
        const next2 = {
          ...state,
          activationInFlight: acceptedRevision,
          members: { ...state.members, ...partial.members },
          activatedTasks: { ...taskTable, ...partial.boardIds },
          activatedLoops: { ...loopTable2, ...partial.loopIds },
          cancelledTasks: { ...state.cancelledTasks, ...partial.retired },
          ...mintRecord
        };
        transition(caller.workspace, next2, {
          event: "cell-activation-partial",
          revision: acceptedRevision,
          members: Object.keys(partial.members),
          tasks: partial.boardIds,
          loops: partial.loopIds,
          contracts: Object.values(partial.contracts),
          ...partial.mintedTeamId === undefined ? {} : { mintedTeamId: partial.mintedTeamId, minted: partial.minted === true, ...partial.mintTrigger === undefined ? {} : { mintTrigger: partial.mintTrigger } },
          ...error === undefined ? {} : { error }
        }, activatedAt);
      };
      const verifier = readArgs(deps.ctx.get?.("mpdVerify", false));
      const project = readArgs(deps.ctx.get?.("mpdProjectIdentity", false));
      const binding = typeof project.resolveSeat === "function" ? readArgs(project.resolveSeat({ checkoutRoot: dsh.workspaceRoot(exec), sessionId: caller.sessionId })) : {};
      const seal = verifier.sealCellworkContract;
      const pending = verifier.cellworkContractPending;
      let fixedRoster;
      try {
        fixedRoster = fixedRosterOf(deps.ctx, dsh.workspaceRoot(exec), caller.sessionId);
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
      const activated = await materializeSplit({
        ...binding.kind !== "member" || binding.projectRoot !== caller.workspace || typeof seal !== "function" ? {} : {
          sealContract: (loopId) => {
            const result = readArgs(seal.call(verifier, exec, loopId));
            return typeof result.sha256 === "string" && /^[a-f0-9]{64}$/.test(result.sha256) ? { sha256: result.sha256 } : { refused: typeof result.refused === "string" ? result.refused : "the verify plane returned no sealed contract digest" };
          },
          ...typeof pending !== "function" ? {} : { contractPending: (path) => pending.call(verifier, exec, path) === true }
        },
        dsh,
        workspace: caller.workspace,
        cell: state,
        config,
        captainAgent: exec.agent,
        split: stored.verdict,
        ...fixedRoster === undefined ? {} : { fixedRoster },
        personaFor,
        teams,
        rosterRoles: rosterNames,
        recordFor: (teamId) => recordOf2(teams(), caller.workspace, teamId),
        teamActions,
        progress: (step) => {
          appendJournal(caller.workspace, state.cellId, { event: "cell-activation-progress", revision: acceptedRevision, ...step }, activatedAt);
        },
        now: activatedAt
      });
      if (!activated.ok) {
        if (activated.partial !== undefined)
          persistPartial(activated.partial, activated.error);
        return { ok: false, error: activated.error, ...activated.partial?.mintedTeamId === undefined ? {} : { mintedTeamId: activated.partial.mintedTeamId } };
      }
      const cancelledNow = {};
      for (const entry of activated.outcome.cancelled)
        cancelledNow[entry.key] = entry.boardId;
      const loopTable = Object.fromEntries(Object.entries(state.activatedLoops ?? {}).filter(([key]) => state.activatedTasks[key] !== undefined && state.activatedTasks[key] === activated.outcome.boardIds[key]));
      for (const loop of activated.outcome.loops)
        loopTable[loop.taskKey] = loop.loopId;
      const next = {
        ...state,
        ...activated.outcome.teamId === undefined ? {} : { teamId: activated.outcome.teamId },
        ...activated.outcome.planningTeamId === undefined || state.planningTeamId !== "" ? {} : { planningTeamId: activated.outcome.planningTeamId },
        phase: "executing",
        activatedRevision: acceptedRevision,
        activationInFlight: null,
        mintedTeamId: "",
        activatedTasks: { ...activated.outcome.boardIds },
        activatedLoops: loopTable,
        cancelledTasks: { ...state.cancelledTasks, ...cancelledNow },
        splitStale: false,
        splitTaskId: (activated.outcome.splitTaskId ?? "") === "" ? state.splitTaskId ?? "" : String(activated.outcome.splitTaskId),
        members: { ...state.members, ...activated.outcome.members }
      };
      transition(caller.workspace, next, { event: "cell-activation", mode: activated.outcome.mode, revision: acceptedRevision, tasks: activated.outcome.tasks.length, kept: activated.outcome.kept.length, cancelled: activated.outcome.cancelled.length, loops: activated.outcome.loops.length, reused: activated.outcome.reused, ...activated.outcome.splitTaskId === undefined ? {} : { splitTaskId: activated.outcome.splitTaskId }, ...activated.outcome.mintedTeamId === undefined ? {} : { mintedTeamId: activated.outcome.mintedTeamId, ...activated.outcome.mintTrigger === undefined ? {} : { mintTrigger: activated.outcome.mintTrigger } } }, activatedAt);
      return {
        ok: true,
        cellId: state.cellId,
        mode: activated.outcome.mode,
        revision: acceptedRevision,
        contracts: activated.outcome.contracts,
        membersRaised: Object.keys(activated.outcome.members),
        reused: activated.outcome.reused,
        tasks: activated.outcome.tasks,
        kept: activated.outcome.kept,
        cancelled: activated.outcome.cancelled,
        loops: activated.outcome.loops,
        dispatch: activated.outcome.dispatch,
        ...activated.outcome.notice === undefined ? {} : { notice: activated.outcome.notice },
        ...activated.outcome.boardNote === undefined ? {} : { boardNote: activated.outcome.boardNote },
        ...activated.outcome.mintedTeamId === undefined ? {} : { mintedTeamId: activated.outcome.mintedTeamId, ...activated.outcome.mintTrigger === undefined ? {} : { mintTrigger: activated.outcome.mintTrigger } }
      };
    })
  }));
  return disposers;
}
function text(value) {
  return [{ type: "text", text: value }];
}

// packages/mpd-team-core-plugin/src/team-handoff.ts
var HANDOFF_SECTIONS = [
  { key: "task", title: "Task", aliases: ["task", "current task"] },
  { key: "state", title: "State", aliases: ["state", "current state"] },
  { key: "decisions", title: "Decisions", aliases: ["decisions", "decision", "decisions and why"] },
  { key: "artifacts", title: "Artifacts", aliases: ["artifacts", "artefacts", "files"] },
  { key: "verified", title: "Verified facts", aliases: ["verified facts", "verified", "facts"] },
  { key: "open", title: "Open questions", aliases: ["open questions", "open", "questions"] },
  { key: "next", title: "Next step", aliases: ["next step", "next"] }
];
function normalizeHandoffLabel(label) {
  return label.replace(/[*_`]/g, "").replace(/[:：]\s*$/, "").toLowerCase().replace(/\s+/g, " ").trim();
}
function parseHandoff(text2) {
  const sections = new Map;
  let current;
  let body = [];
  const flush = () => {
    if (current !== undefined && !sections.has(current))
      sections.set(current, body.join(`
`).trim());
    body = [];
  };
  for (const line of text2.split(`
`)) {
    const heading = /^(#{1,4})\s+(.+?)\s*$/.exec(line);
    if (heading !== null) {
      flush();
      current = normalizeHandoffLabel(heading[2]);
      continue;
    }
    if (current !== undefined)
      body.push(line);
  }
  flush();
  if (sections.size > 0)
    return sections;
  for (const line of text2.split(`
`)) {
    const keyed = /^\s*(?:[-*+]\s+)?([A-Za-z][A-Za-z /_-]{0,40}):\s*(.*)$/.exec(line);
    if (keyed === null)
      continue;
    const label = normalizeHandoffLabel(keyed[1]);
    if (!sections.has(label))
      sections.set(label, keyed[2].trim());
  }
  return sections;
}
function validateHandoffText(text2) {
  const parsed = parseHandoff(text2);
  const readings = [];
  const missing = [];
  for (const section of HANDOFF_SECTIONS) {
    let matched;
    for (const label of parsed.keys()) {
      if (section.aliases.includes(label) || section.aliases.some((alias) => label.startsWith(alias + " "))) {
        matched = label;
        break;
      }
    }
    const content = matched === undefined ? "" : parsed.get(matched) ?? "";
    const chars = content.replace(/\s+/g, "").length;
    readings.push({ key: section.key, title: section.title, present: matched !== undefined, chars });
    if (matched === undefined || chars === 0)
      missing.push(section.title);
  }
  return { ok: missing.length === 0, missing, sections: readings };
}

// packages/mpd-cellwork-plugin/src/handoff.ts
function writeHandoff(workspace, cellId, member, ordinal, text2) {
  const path = handoffPath(workspace, cellId, member, ordinal);
  atomicWriteText(path, text2.endsWith(`
`) ? text2 : text2 + `
`);
  return path;
}

// packages/mpd-cellwork-plugin/src/mail.ts
import { appendFileSync as appendFileSync3, mkdirSync as mkdirSync4, readFileSync as readFileSync7 } from "node:fs";
import { join as join8 } from "node:path";

// packages/mpd-team-core-plugin/src/mailbox-store.ts
import { appendFileSync as appendFileSync2, existsSync as existsSync6, mkdirSync as mkdirSync3, readFileSync as readFileSync6 } from "node:fs";
import { join as join7 } from "node:path";

// packages/mpd-mail-protocol/src/types.ts
function isMailKind(value) {
  return value === "message" || value === "question" || value === "answer";
}
var INDEX_FIELD_NAMES = [
  "index",
  "indexes",
  "indices",
  "optionIndex",
  "optionIndices",
  "selectedIndex",
  "selectedIndices",
  "optionNumber",
  "optionNumbers"
];
// packages/mpd-mail-protocol/src/validate.ts
function problem(code, message, labels) {
  return labels === undefined ? { code, message } : { code, message, labels: [...labels] };
}
function check(problems) {
  return problems.length === 0 ? { ok: true } : { ok: false, problems: [...problems] };
}
function appendProblems(target, nested) {
  if (!nested.ok)
    target.push(...nested.problems);
}
function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function findIndexFields(value) {
  const found = [];
  const seen = new Set;
  const walk = (current, path, depth) => {
    if (depth > 16 || current === null || typeof current !== "object")
      return;
    if (seen.has(current))
      return;
    seen.add(current);
    if (Array.isArray(current)) {
      current.forEach((entry, index) => walk(entry, path + "[" + String(index) + "]", depth + 1));
      return;
    }
    for (const [key, entry] of Object.entries(current)) {
      const childPath = path + "." + key;
      if (INDEX_FIELD_NAMES.includes(key))
        found.push(childPath);
      walk(entry, childPath, depth + 1);
    }
  };
  walk(value, "$", 0);
  return found;
}
function labelsOf(question) {
  const options = question.options;
  if (!Array.isArray(options))
    return [];
  return options.map((option) => String(option?.label ?? "")).filter((label) => label !== "");
}
function validateQuestion(question) {
  if (!isPlainObject(question))
    return check([problem("kind-payload", "a question payload must be an object")]);
  const problems = [];
  for (const path of findIndexFields(question)) {
    problems.push(problem("index-field", "an index-shaped field is forbidden in a mail payload: " + path));
  }
  if (typeof question.questionId !== "string" || question.questionId.trim() === "") {
    problems.push(problem("question-id", "a question must carry a non-empty `questionId`; every answer copies it"));
  }
  const options = question.options;
  if (!Array.isArray(options) || options.length === 0) {
    problems.push(problem("question-empty", "a question must offer at least one option"));
  }
  const labels = [];
  if (Array.isArray(options)) {
    options.forEach((option, index) => {
      const label = option?.label;
      if (typeof label !== "string" || label.trim() === "") {
        problems.push(problem("option-label", "option " + String(index + 1) + " has an empty label"));
        return;
      }
      if (labels.includes(label)) {
        problems.push(problem("option-label", "duplicate option label: " + JSON.stringify(label) + " — labels must be unique within a question"));
        return;
      }
      labels.push(label);
    });
  }
  if (typeof question.question !== "string" || question.question.trim() === "") {
    problems.push(problem("question-empty", "the question text is empty"));
  }
  return check(problems);
}
function validateAnswer(answer, question) {
  if (!isPlainObject(answer))
    return check([problem("kind-payload", "an answer payload must be an object")]);
  const problems = [];
  for (const path of findIndexFields(answer)) {
    problems.push(problem("index-field", "an index-shaped field is forbidden in a mail payload: " + path));
  }
  if (typeof answer.questionId !== "string" || answer.questionId.trim() === "") {
    problems.push(problem("answer-question-id", "an answer must carry the question's non-empty `questionId`"));
  }
  const selected = answer.selected;
  const selectedIsArray = Array.isArray(selected);
  if (!selectedIsArray) {
    problems.push(problem("answer-selection", "`selected` must be an array of offered label strings"));
  }
  const picked = [];
  if (selectedIsArray) {
    selected.forEach((entry, index) => {
      if (typeof entry !== "string" || entry.trim() === "") {
        problems.push(problem("answer-selection", "selected entry " + String(index + 1) + " is not a non-empty label string"));
        return;
      }
      picked.push(entry);
    });
  }
  const custom = answer.custom;
  if (custom !== undefined && (typeof custom !== "string" || custom.trim() === "")) {
    problems.push(problem("answer-selection", "`custom`, when present, must be non-empty text"));
  }
  if (typeof answer.answerTo !== "string" || answer.answerTo.trim() === "") {
    problems.push(problem("reference-unknown", "an answer must name the question message it answers (`answerTo`)"));
  }
  const hasCustom = typeof custom === "string" && custom.trim() !== "";
  if (question === undefined) {
    if (selectedIsArray && picked.length === 0 && !hasCustom) {
      problems.push(problem("answer-selection", "an answer must select at least one offered label or give `custom`"));
    }
    return check(problems);
  }
  const offered = labelsOf(question);
  for (const label of picked) {
    if (!offered.includes(label)) {
      problems.push(problem("answer-unknown-label", "selected label is not offered by the question: " + JSON.stringify(label), offered));
    }
  }
  if (typeof question.questionId !== "string" || question.questionId.trim() === "") {
    problems.push(problem("question-id", "the referenced question has an empty `questionId`, so no answer can be correlated"));
  } else if (typeof answer.questionId === "string" && answer.questionId.trim() !== "" && answer.questionId !== question.questionId) {
    problems.push(problem("answer-question-id", "`questionId` " + JSON.stringify(answer.questionId) + " does not match the referenced question's `questionId` " + JSON.stringify(question.questionId)));
  }
  if (selectedIsArray) {
    if (question.multiSelect === true) {
      if (picked.length < 1) {
        problems.push(problem("answer-selection", "a multi-select answer must select at least one offered label"));
      }
    } else if (picked.length > 1) {
      problems.push(problem("answer-selection", "a single-select answer must select exactly one label; got " + String(picked.length)));
    } else if (picked.length === 1) {
      if (hasCustom) {
        problems.push(problem("answer-selection", "a single-select answer must not combine a selected label with `custom`; give exactly one or the other"));
      }
    } else if (!hasCustom) {
      problems.push(problem("answer-selection", "a single-select answer must select exactly one label or give `custom`"));
    }
  }
  return check(problems);
}
function validateEnvelope(envelope) {
  if (!isPlainObject(envelope))
    return check([problem("envelope", "a mail envelope must be an object")]);
  const problems = [];
  for (const path of findIndexFields(envelope)) {
    problems.push(problem("index-field", "an index-shaped field is forbidden in a mail payload: " + path));
  }
  if (!isMailKind(envelope.kind)) {
    problems.push(problem("kind-payload", "`kind` must be `message`, `question` or `answer`; got " + JSON.stringify(envelope.kind)));
    return check(problems);
  }
  if (envelope.kind === "message") {
    if (envelope.question !== undefined)
      problems.push(problem("kind-payload", "a `message` row must not carry a question payload"));
    if (envelope.answer !== undefined)
      problems.push(problem("kind-payload", "a `message` row must not carry an answer payload"));
  } else if (envelope.kind === "question") {
    if (envelope.question === undefined)
      problems.push(problem("kind-payload", "a `question` row must carry its question payload"));
    else
      appendProblems(problems, validateQuestion(envelope.question));
    if (envelope.answer !== undefined)
      problems.push(problem("kind-payload", "a `question` row must not carry an answer payload"));
  } else {
    if (envelope.answer === undefined)
      problems.push(problem("kind-payload", "an `answer` row must carry its answer payload"));
    else
      appendProblems(problems, validateAnswer(envelope.answer));
    if (envelope.question !== undefined)
      problems.push(problem("kind-payload", "an `answer` row must not carry a question payload"));
  }
  return check(problems);
}
function validateReferences(envelope, messages) {
  const problems = [];
  const byId = new Map(messages.map((message) => [message.id, message]));
  if (envelope.replyTo !== undefined) {
    if (typeof envelope.replyTo !== "string" || !byId.has(envelope.replyTo)) {
      problems.push(problem("reference-unknown", "`replyTo` names no message in this mailbox: " + JSON.stringify(envelope.replyTo)));
    }
  }
  if (envelope.kind === "answer" && envelope.answer !== undefined) {
    const target = byId.get(envelope.answer.answerTo);
    if (target === undefined) {
      problems.push(problem("reference-unknown", "`answerTo` names no message in this mailbox: " + JSON.stringify(envelope.answer.answerTo)));
    } else if (target.kind !== "question") {
      problems.push(problem("reference-not-question", "`answerTo` must name a `question` row; " + target.id + " is a `" + target.kind + "` row"));
    } else if (target.question !== undefined) {
      appendProblems(problems, validateAnswer(envelope.answer, target.question));
    } else {
      problems.push(problem("question-payload-missing", "the referenced `question` row " + target.id + " carries no question payload, so its offered labels cannot be checked"));
      appendProblems(problems, validateAnswer(envelope.answer));
    }
  }
  return check(problems);
}
function inheritedThreadId(envelope, byId) {
  if (typeof envelope.threadId === "string" && envelope.threadId !== "")
    return envelope.threadId;
  if (typeof envelope.replyTo === "string" && envelope.replyTo !== "")
    return byId.get(envelope.replyTo)?.threadId;
  return;
}
function fanOutTargets(senderId, targets) {
  const out = [];
  const seen = new Set;
  for (const target of targets) {
    if (target.id === "" || target.id === senderId || seen.has(target.id))
      continue;
    seen.add(target.id);
    out.push({ id: target.id, name: target.name });
  }
  return out;
}
// packages/mpd-mail-protocol/src/fold.ts
function isPlainObject2(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function textOf(value) {
  if (typeof value === "string")
    return value;
  return value === undefined || value === null ? "" : String(value);
}
function objectOf(value) {
  return isPlainObject2(value) ? value : undefined;
}
function foldSend(state, record, line) {
  const id = record.id;
  if (typeof id !== "string" || id === "") {
    state.problems.push("line " + String(line) + ": a `send` row has no id, skipped");
    return;
  }
  if (state.byId.has(id)) {
    state.problems.push("line " + String(line) + ": duplicate `send` id " + JSON.stringify(id) + "; the FIRST write wins and this row is ignored");
    return;
  }
  const kindValue = record.kind;
  const kind = isMailKind(kindValue) ? kindValue : "message";
  if (kindValue !== undefined && !isMailKind(kindValue)) {
    state.problems.push("line " + String(line) + ": unknown kind " + JSON.stringify(kindValue) + ", folded as `message`");
  }
  const replyTo = typeof record.replyTo === "string" && record.replyTo !== "" ? record.replyTo : undefined;
  const statedThread = typeof record.threadId === "string" && record.threadId !== "" ? record.threadId : undefined;
  let question = objectOf(record.question);
  let answer = objectOf(record.answer);
  if (kind === "question" && question === undefined) {
    state.problems.push("line " + String(line) + ": a `question` row has no question payload");
  }
  if (kind === "answer" && answer === undefined) {
    state.problems.push("line " + String(line) + ": an `answer` row has no answer payload");
  }
  if (kind !== "question" && question !== undefined) {
    state.problems.push("line " + String(line) + ": a `" + kind + "` row carries a question payload, dropped");
    question = undefined;
  }
  if (kind !== "answer" && answer !== undefined) {
    state.problems.push("line " + String(line) + ": a `" + kind + "` row carries an answer payload, dropped");
    answer = undefined;
  }
  if (replyTo !== undefined && !state.byId.has(replyTo)) {
    state.problems.push("line " + String(line) + ": `replyTo` " + JSON.stringify(replyTo) + " names no folded message; the reply re-roots on its own id");
  }
  if (statedThread !== undefined && statedThread !== id && !state.byId.has(statedThread)) {
    state.problems.push("line " + String(line) + ": explicit `threadId` " + JSON.stringify(statedThread) + " names no folded message; kept as declared");
  }
  const inherited = inheritedThreadId({
    kind,
    ...replyTo === undefined ? {} : { replyTo },
    ...statedThread === undefined ? {} : { threadId: statedThread }
  }, state.byId);
  const message = {
    id,
    kind,
    fromId: textOf(record.fromId),
    fromName: textOf(record.fromName),
    toId: textOf(record.toId),
    toName: textOf(record.toName),
    subject: textOf(record.subject),
    body: textOf(record.body),
    sentAt: textOf(record.at),
    threadId: inherited ?? id,
    ...typeof record.teamId === "string" && record.teamId !== "" ? { teamId: record.teamId } : {},
    ...replyTo === undefined ? {} : { replyTo },
    ...question === undefined ? {} : { question },
    ...answer === undefined ? {} : { answer }
  };
  state.byId.set(id, message);
}
function foldStateRecord(state, record, line) {
  const id = record.id;
  if (typeof id !== "string" || id === "") {
    state.problems.push("line " + String(line) + ": a `" + String(record.t) + "` row has no id, skipped");
    return;
  }
  const message = state.byId.get(id);
  if (message === undefined) {
    state.problems.push("line " + String(line) + ": a `" + String(record.t) + "` row references unfolded message " + JSON.stringify(id));
    return;
  }
  if (record.t === "delivered") {
    message.deliveredAt = textOf(record.at);
    return;
  }
  message.readAt = textOf(record.at);
  const by = record.by;
  if (typeof by === "string" && by !== "")
    message.readBy = by;
}
function foldMail(records) {
  const state = { byId: new Map, problems: [] };
  records.forEach((raw, index) => {
    if (!isPlainObject2(raw)) {
      state.problems.push("line " + String(index + 1) + ": not a JSON object, skipped");
      return;
    }
    if (raw.t === "send") {
      foldSend(state, raw, index + 1);
      return;
    }
    if (raw.t === "delivered" || raw.t === "read") {
      foldStateRecord(state, raw, index + 1);
      return;
    }
  });
  return { messages: [...state.byId.values()], problems: state.problems };
}
// packages/mpd-team-core-plugin/src/mailbox-store.ts
var MAIL_BODY_MAX = 4000;
function truncateMailBody(text2) {
  if (text2.length <= MAIL_BODY_MAX)
    return { body: text2, truncated: false, originalLength: text2.length };
  return { body: text2.slice(0, MAIL_BODY_MAX), truncated: true, originalLength: text2.length };
}
function mailboxPath(workspace) {
  return join7(workspace, ".mpd", "team", "mailbox.jsonl");
}
function fold(records) {
  const folded = foldMail(records);
  const messages = folded.messages;
  const stamps = new Map;
  for (const raw of records) {
    if (raw === null || typeof raw !== "object")
      continue;
    const line = raw;
    if (line.t !== "send" || typeof line.id !== "string" || line.id === "")
      continue;
    if (stamps.has(line.id))
      continue;
    const cellId = typeof line.cellId === "string" && line.cellId !== "" ? line.cellId : undefined;
    const fromCell = typeof line.fromCell === "string" && line.fromCell !== "" ? line.fromCell : undefined;
    const fromMemberId = typeof line.fromMemberId === "string" && line.fromMemberId !== "" ? line.fromMemberId : undefined;
    const truncated = line.truncated === true ? true : undefined;
    const originalLength = typeof line.originalLength === "number" ? line.originalLength : undefined;
    if (cellId === undefined && fromCell === undefined && fromMemberId === undefined && truncated === undefined && originalLength === undefined)
      continue;
    stamps.set(line.id, {
      ...cellId === undefined ? {} : { cellId },
      ...fromCell === undefined ? {} : { fromCell },
      ...fromMemberId === undefined ? {} : { fromMemberId },
      ...truncated === undefined ? {} : { truncated },
      ...originalLength === undefined ? {} : { originalLength }
    });
  }
  return {
    messages: messages.map((message) => ({ ...message, ...stamps.get(message.id) ?? {} })),
    problems: [...folded.problems]
  };
}
function readRecords(workspace) {
  const path = mailboxPath(workspace);
  if (!existsSync6(path))
    return [];
  let text2 = "";
  try {
    text2 = readFileSync6(path, "utf8");
  } catch {
    return [];
  }
  const out = [];
  for (const line of text2.split(`
`)) {
    if (line.trim() === "")
      continue;
    try {
      out.push(JSON.parse(line));
    } catch {}
  }
  return out;
}
function readMailbox(workspace) {
  return fold(readRecords(workspace));
}
function appendRecord(workspace, record) {
  mkdirSync3(join7(workspace, ".mpd", "team"), { recursive: true });
  appendFileSync2(mailboxPath(workspace), JSON.stringify(record) + `
`);
}
function inboxOf(state, memberId) {
  return state.messages.filter((message) => message.toId === memberId);
}
function isOutstanding(message) {
  return message.deliveredAt === undefined && message.readAt === undefined;
}
function undeliveredOf(state, memberId) {
  return inboxOf(state, memberId).filter(isOutstanding);
}
function scopeToTeam(state, teamId) {
  if (teamId === undefined || teamId === "")
    return state;
  return {
    messages: state.messages.filter((message) => message.teamId === teamId),
    ...state.problems === undefined ? {} : { problems: state.problems }
  };
}
function problemsSentence(check2) {
  return check2.problems.map((problem2) => problem2.labels === undefined ? problem2.message : `${problem2.message} (valid labels: ${problem2.labels.join(", ")})`).join("; ");
}
function unauthorizedAnswer(messageId) {
  return "only a recipient of the question may answer it: " + messageId;
}
var MAIL_MAX_UNDELIVERED_KEY = "mail.maxUndelivered";
var DEFAULT_MAIL_MAX_UNDELIVERED = 8;
var MAIL_MAX_UNDELIVERED_CEILING = 1000;
function mailMaxUndeliveredOf(readConfig) {
  let declared;
  try {
    declared = readConfig(MAIL_MAX_UNDELIVERED_KEY);
  } catch {
    return DEFAULT_MAIL_MAX_UNDELIVERED;
  }
  if (typeof declared !== "number" || !Number.isInteger(declared) || declared < 0 || declared > MAIL_MAX_UNDELIVERED_CEILING) {
    return DEFAULT_MAIL_MAX_UNDELIVERED;
  }
  return declared;
}
function sendMany(workspace, input, targets, now) {
  const replyTo = input.replyTo !== undefined && input.replyTo !== "" ? input.replyTo : input.kind === "answer" && input.answer !== undefined && input.answer.answerTo !== "" ? input.answer.answerTo : undefined;
  const envelope = {
    kind: input.kind ?? "message",
    ...replyTo === undefined ? {} : { replyTo },
    ...input.threadId === undefined || input.threadId === "" ? {} : { threadId: input.threadId },
    ...input.question === undefined ? {} : { question: input.question },
    ...input.answer === undefined ? {} : { answer: input.answer }
  };
  const addressable = new Set([...input.memberIds, ...input.leadIds ?? []]);
  const senderIds = new Set([input.fromId, ...input.fromMemberId === undefined || input.fromMemberId === "" ? [] : [input.fromMemberId]]);
  for (const target of targets) {
    if (senderIds.has(target.id))
      return { ok: false, reason: "self", detail: "a team member cannot message itself" };
    if (!addressable.has(target.id))
      return { ok: false, reason: "unknown-recipient", detail: `"${target.name || target.id}" is not a member of this team` };
  }
  const envelopeCheck = validateEnvelope(envelope);
  if (!envelopeCheck.ok) {
    return { ok: false, reason: "invalid-envelope", detail: problemsSentence(envelopeCheck) };
  }
  const state = readMailbox(workspace);
  const scoped = scopeToTeam(state, input.teamId);
  const workspaceById = new Map(state.messages.map((message) => [message.id, message]));
  if (envelope.kind === "answer" && envelope.answer !== undefined) {
    if (envelope.replyTo !== undefined && envelope.replyTo !== envelope.answer.answerTo) {
      return { ok: false, reason: "invalid-envelope", detail: "an answer's `replyTo` must be the question message it answers (`answerTo`)" };
    }
    const asked = workspaceById.get(envelope.answer.answerTo);
    if (asked === undefined || asked.kind !== "question") {
      return { ok: false, reason: "not-recipient", detail: unauthorizedAnswer(envelope.answer.answerTo) };
    }
    const senderIds2 = new Set([input.fromId, ...input.fromMemberId === undefined || input.fromMemberId === "" ? [] : [input.fromMemberId]]);
    const askerIds = new Set([asked.fromId, ...asked.fromMemberId === undefined ? [] : [asked.fromMemberId]].filter((id) => id !== ""));
    if (!senderIds2.has(asked.toId)) {
      return { ok: false, reason: "not-recipient", detail: unauthorizedAnswer(envelope.answer.answerTo) };
    }
    for (const target of targets) {
      if (!askerIds.has(target.id)) {
        return { ok: false, reason: "not-recipient", detail: `an answer goes back to the asker ("${asked.fromName}"), not to "${target.name || target.id}"` };
      }
    }
  }
  const referenceCheck = validateReferences(envelope, state.messages);
  if (!referenceCheck.ok) {
    return { ok: false, reason: "invalid-envelope", detail: problemsSentence(referenceCheck) };
  }
  const cap = input.maxUndelivered ?? DEFAULT_MAIL_MAX_UNDELIVERED;
  for (const target of targets) {
    const backlog = undeliveredOf(scoped, target.id).length;
    if (cap > 0 && backlog >= cap) {
      return { ok: false, reason: "backlog-full", detail: `"${target.name || target.id}" already has ${backlog} undelivered message(s) and the bound (${MAIL_MAX_UNDELIVERED_KEY}) is ${cap} — it is not keeping up. Two recovery paths: acknowledge its inbox (cellwork_inbox for a cell seat, or agent_teams_mail {action:"read"} for a team member), or reassign the rows behind it (cellwork_dispatch {reassign:[{task_id, owner}]}). Nothing was written.` };
    }
  }
  const at = now.toISOString();
  const stem = `mail-${at.replace(/[-:.TZ]/g, "").slice(0, 14)}-`;
  const ids = targets.map((_target, index) => stem + (state.messages.length + 1 + index).toString().padStart(3, "0"));
  const threadById = envelope.kind === "answer" ? workspaceById : new Map(scoped.messages.map((message) => [message.id, message]));
  const threadId = inheritedThreadId(envelope, threadById) ?? ids[0];
  const storedBody = truncateMailBody(input.body);
  const messages = targets.map((target, index) => ({
    id: ids[index],
    kind: envelope.kind,
    ...envelope.replyTo === undefined ? {} : { replyTo: envelope.replyTo },
    threadId,
    ...envelope.question === undefined ? {} : { question: envelope.question },
    ...envelope.answer === undefined ? {} : { answer: envelope.answer },
    fromId: input.fromId,
    fromName: input.fromName,
    toId: target.id,
    toName: target.name,
    subject: input.subject,
    body: storedBody.body,
    ...storedBody.truncated ? { truncated: true, originalLength: storedBody.originalLength } : {},
    sentAt: at,
    ...input.teamId === undefined || input.teamId === "" ? {} : { teamId: input.teamId },
    ...input.cellId === undefined || input.cellId === "" ? {} : { cellId: input.cellId },
    ...input.fromCell === undefined || input.fromCell === "" ? {} : { fromCell: input.fromCell },
    ...input.fromMemberId === undefined || input.fromMemberId === "" ? {} : { fromMemberId: input.fromMemberId }
  }));
  for (const message of messages)
    appendRecord(workspace, { t: "send", ...message, at });
  return { ok: true, messages };
}
function acknowledge(workspace, ids, ack, now) {
  const state = readMailbox(workspace);
  const byId = new Map(state.messages.map((message) => [message.id, message]));
  const moved = [];
  const refused = [];
  for (const id of ids) {
    const message = byId.get(id);
    if (message === undefined || message.readAt !== undefined)
      continue;
    if (message.toId !== ack.byId) {
      refused.push({ id, reason: `${id} was addressed to "${message.toName}", not to "${ack.byName}" — only its recipient may acknowledge it` });
      continue;
    }
    appendRecord(workspace, { t: "read", id, at: now.toISOString(), by: ack.byName });
    moved.push(id);
  }
  return { moved, refused };
}

// packages/mpd-cellwork-plugin/src/mail.ts
var CELL_MAIL_FILE = "mail.jsonl";
function cellMailPath(workspace, cellId) {
  return join8(cellDir(workspace, cellId), CELL_MAIL_FILE);
}
function nextCellMailId(workspace, now) {
  const stem = "mail-" + now.toISOString().replace(/[-:.TZ]/g, "").slice(0, 14) + "-";
  const count = readMailbox(workspace).messages.length;
  return stem + String(count + 1).padStart(3, "0");
}
function textOf2(value) {
  if (typeof value === "string")
    return value;
  return value === undefined || value === null ? "" : String(value);
}
function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function appendLegacyCellMail(workspace, cellId, record) {
  try {
    mkdirSync4(cellDir(workspace, cellId), { recursive: true });
    appendFileSync3(cellMailPath(workspace, cellId), JSON.stringify(record) + `
`, "utf8");
    return true;
  } catch {
    return false;
  }
}
function appendCellMail(workspace, cellId, record) {
  try {
    appendRecord(workspace, { ...record, cellId });
    return true;
  } catch {
    return false;
  }
}
function normalizeRawRecord(value, cellId) {
  if (!isObject(value))
    return;
  const id = textOf2(value.id);
  if (id === "")
    return;
  if (value.t === "read") {
    return { t: "read", id, by: textOf2(value.by), at: textOf2(value.at) };
  }
  if (value.t === "wake") {
    return {
      t: "wake",
      id,
      sent: value.sent === true,
      ...typeof value.reason === "string" && value.reason !== "" ? { reason: value.reason } : {},
      at: textOf2(value.at)
    };
  }
  if (value.t !== "send")
    return;
  const question = isObject(value.question) ? value.question : undefined;
  const answer = isObject(value.answer) ? value.answer : undefined;
  const kind = value.kind === "message" || value.kind === "question" || value.kind === "answer" ? value.kind : undefined;
  const from = textOf2(value.from) === "" ? textOf2(value.fromName) : textOf2(value.from);
  const to = textOf2(value.to) === "" ? textOf2(value.toName) : textOf2(value.to);
  return {
    t: "send",
    id,
    cellId: textOf2(value.cellId) === "" ? cellId : textOf2(value.cellId),
    from,
    to,
    subject: textOf2(value.subject),
    body: textOf2(value.body),
    at: textOf2(value.at) === "" ? textOf2(value.sentAt) : textOf2(value.at),
    wakeSent: value.wakeSent === true,
    ...typeof value.wakeReason === "string" && value.wakeReason !== "" ? { wakeReason: value.wakeReason } : {},
    ...kind === undefined ? {} : { kind },
    ...typeof value.replyTo === "string" && value.replyTo !== "" ? { replyTo: value.replyTo } : {},
    ...typeof value.threadId === "string" && value.threadId !== "" ? { threadId: value.threadId } : {},
    ...question === undefined ? {} : { question },
    ...answer === undefined ? {} : { answer },
    ...typeof value.teamId === "string" && value.teamId !== "" ? { teamId: value.teamId } : {},
    ...typeof value.fromId === "string" && value.fromId !== "" ? { fromId: value.fromId } : {},
    ...typeof value.toId === "string" && value.toId !== "" ? { toId: value.toId } : {},
    ...typeof value.fromCell === "string" && value.fromCell !== "" ? { fromCell: value.fromCell } : {},
    ...typeof value.fromMemberId === "string" && value.fromMemberId !== "" ? { fromMemberId: value.fromMemberId } : {}
  };
}
function readLegacyCellMail(workspace, cellId) {
  let text2;
  try {
    text2 = readFileSync7(cellMailPath(workspace, cellId), "utf8");
  } catch {
    return [];
  }
  const out = [];
  for (const line of text2.split(`
`)) {
    if (line.trim() === "")
      continue;
    try {
      const normalized = normalizeRawRecord(JSON.parse(line), cellId);
      if (normalized !== undefined)
        out.push(normalized);
    } catch {}
  }
  return out;
}
function readUnifiedCellMail(workspace, cellId) {
  const out = [];
  for (const raw of readRecords(workspace)) {
    if (!isObject(raw))
      continue;
    if (raw.t === "send" && raw.cellId !== cellId)
      continue;
    const normalized = normalizeRawRecord(raw, cellId);
    if (normalized !== undefined)
      out.push(normalized);
  }
  return out;
}
function findWorkspaceMailById(workspace, id) {
  if (id === "")
    return;
  for (const raw of readRecords(workspace)) {
    if (!isObject(raw) || raw.t !== "send" || raw.id !== id)
      continue;
    const normalized = normalizeRawRecord(raw, "");
    if (normalized !== undefined && normalized.t === "send")
      return normalized;
  }
  return;
}
function readCellMail(workspace, cellId) {
  const merged = [...readLegacyCellMail(workspace, cellId), ...readUnifiedCellMail(workspace, cellId)];
  const indexed = merged.map((record, index) => ({ record, index }));
  indexed.sort((left, right) => left.record.at.localeCompare(right.record.at) || left.index - right.index);
  return indexed.map((entry) => entry.record);
}
function toSendLine(record) {
  return {
    t: "send",
    id: record.id,
    fromId: record.fromId ?? record.from,
    fromName: record.from,
    toId: record.toId ?? record.to,
    toName: record.to,
    subject: record.subject,
    body: record.body,
    at: record.at,
    cellId: record.cellId,
    fromMemberId: record.fromMemberId ?? record.from,
    ...record.fromCell === undefined ? {} : { fromCell: record.fromCell },
    ...record.teamId === undefined ? {} : { teamId: record.teamId },
    ...record.kind === undefined ? {} : { kind: record.kind },
    ...record.replyTo === undefined ? {} : { replyTo: record.replyTo },
    ...record.threadId === undefined ? {} : { threadId: record.threadId },
    ...record.question === undefined ? {} : { question: record.question },
    ...record.answer === undefined ? {} : { answer: record.answer }
  };
}
function foldCellMail(records) {
  const sends = [];
  const reads = [];
  const wakes = new Map;
  const claims = new Map;
  for (const record of records) {
    if (record.t === "send") {
      sends.push(toSendLine(record));
      if (record.wakeSent || record.wakeReason !== undefined) {
        claims.set(record.id, { wakeSent: record.wakeSent, ...record.wakeReason === undefined ? {} : { wakeReason: record.wakeReason } });
      }
      continue;
    }
    if (record.t === "read") {
      reads.push({ t: "read", id: record.id, at: record.at, ...record.by === "" ? {} : { by: record.by } });
      continue;
    }
    wakes.set(record.id, { sent: record.sent, ...record.reason === undefined ? {} : { reason: record.reason } });
  }
  const folded = fold([...sends, ...reads]).messages;
  return folded.map((message) => {
    const wake = wakes.get(message.id);
    const claim = claims.get(message.id);
    const wakeSent = wake === undefined ? claim?.wakeSent === true : wake.sent === true;
    const wakeReason = wake === undefined ? claim?.wakeReason : wake.sent ? undefined : wake.reason;
    return {
      t: "send",
      id: message.id,
      cellId: message.cellId ?? "",
      from: message.fromName,
      to: message.toName,
      subject: message.subject,
      body: message.body,
      at: message.sentAt,
      kind: message.kind,
      threadId: message.threadId,
      read: message.readAt !== undefined,
      wakeSent,
      ...message.fromCell === undefined ? {} : { fromCell: message.fromCell },
      ...message.replyTo === undefined ? {} : { replyTo: message.replyTo },
      ...message.question === undefined ? {} : { question: message.question },
      ...message.answer === undefined ? {} : { answer: message.answer },
      ...message.readBy === undefined ? {} : { readBy: message.readBy },
      ...wakeReason === undefined ? {} : { wakeReason },
      ...message.teamId === undefined ? {} : { teamId: message.teamId },
      ...message.fromId === undefined ? {} : { fromId: message.fromId },
      ...message.toId === undefined ? {} : { toId: message.toId },
      ...message.fromMemberId === undefined ? {} : { fromMemberId: message.fromMemberId }
    };
  });
}
function acknowledgeCellMail(workspace, cellId, ids, ack, now) {
  const unifiedIds = new Set(readUnifiedCellMail(workspace, cellId).filter((record) => record.t === "send").map((record) => record.id));
  const viaStore = ids.filter((id) => unifiedIds.has(id));
  const outcome = acknowledge(workspace, viaStore, ack, now);
  const refused = outcome.refused.map((entry) => ({ id: entry.id, reason: entry.reason }));
  const viaLegacy = ids.filter((id) => !unifiedIds.has(id));
  const movedLegacy = [];
  for (const id of viaLegacy) {
    if (appendLegacyCellMail(workspace, cellId, { t: "read", id, by: ack.byName, at: now.toISOString() })) {
      movedLegacy.push(id);
    } else {
      refused.push({ id, reason: "the legacy `mail.jsonl` read record could not be written — the row stays unread" });
    }
  }
  return { moved: [...outcome.moved, ...movedLegacy], legacy: movedLegacy, refused };
}
function unreadFor(messages, names) {
  const keys = new Set(names.filter((name) => name !== "").map(nameKey));
  return messages.filter((message) => !message.read && keys.has(nameKey(message.to)));
}
function wakeFailures(messages) {
  return messages.filter((message) => !message.read && !message.wakeSent);
}
async function deliverCellMail(deps) {
  if (!deps.appendSend()) {
    return { landed: false, wakeSent: false, wakeReason: "the durable row could not be written, so no wake-up was attempted (mail is durable first)" };
  }
  let outcome;
  try {
    outcome = await deps.attemptWake();
  } catch (error) {
    outcome = { sent: false, reason: "the wake-up failed: " + (error instanceof Error ? error.message : String(error)) };
  }
  const recorded = deps.appendWake(outcome);
  if (!recorded) {
    return {
      landed: true,
      wakeSent: false,
      wakeReason: outcome.sent === true ? "the wake-up was attempted and the transport accepted it, but its `wake` record could not be written — the durable log reports this row as undelivered" : "the wake-up did not go out (" + (outcome.reason ?? "no reason given") + ") and its `wake` record could not be written either — the durable log reports this row as undelivered"
    };
  }
  return { landed: true, wakeSent: outcome.sent === true, ...outcome.reason === undefined ? {} : { wakeReason: outcome.reason } };
}
var CELL_MAIL_PAGE = 20;
var CELL_MAIL_BODY_MAX = 4000;
function pageCellMail(rows, limit, offset) {
  const size = Number.isFinite(Number(limit)) ? Math.min(Math.max(Math.trunc(Number(limit)), 1), 100) : CELL_MAIL_PAGE;
  const start = Number.isFinite(Number(offset)) ? Math.max(Math.trunc(Number(offset)), 0) : 0;
  const page = rows.slice(start, start + size);
  const more = Math.max(rows.length - (start + page.length), 0);
  return { page, more, nextOffset: more === 0 ? null : start + page.length, limit: size, offset: start };
}
function truncateCellMailBody(text2) {
  if (text2.length <= CELL_MAIL_BODY_MAX)
    return { body: text2, truncated: false, originalLength: text2.length };
  return { body: text2.slice(0, CELL_MAIL_BODY_MAX), truncated: true, originalLength: text2.length };
}

// packages/mpd-cellwork-plugin/src/protocol-core.ts
function planCheckpoint(cell, memberName, pressure, config, turn) {
  const member = cell.members[memberName];
  const base = { inject: false, memberName, usedTokens: pressure?.usedTokens ?? null, windowTokens: pressure?.windowTokens ?? null, ratio: pressure?.ratio ?? null, turn, reason: "" };
  if (member === undefined)
    return { ...base, reason: "the session is not a recorded cell member" };
  if (member.mode === "subcaptain")
    return { ...base, reason: "a promoted subcaptain dispatches and is never checkpointed (declared bound)" };
  if (member.handoffReady)
    return { ...base, reason: "a handoff is already written and waiting for compaction" };
  if (member.mode === "checkpoint")
    return { ...base, reason: "a checkpoint is already pending for this member" };
  if (pressure?.provenance !== "observed" || pressure.windowTokens === null || pressure.ratio === null) {
    return { ...base, reason: "no observed context window yet — never guess a checkpoint" };
  }
  if (pressure.ratio < config.checkpointRatio)
    return { ...base, reason: "below the checkpoint ratio" };
  if (turn !== null && cell.checkpoints.some((entry) => entry.sessionId === member.sessionId && entry.turn === turn)) {
    return { ...base, reason: "this turn already received its checkpoint message" };
  }
  return { ...base, inject: true, reason: "the observed ratio reached the checkpoint threshold" };
}
function applyCheckpoint(state, plan, sessionId, now) {
  return {
    ...state,
    checkpoints: [...state.checkpoints, { sessionId, at: now.toISOString(), usedTokens: plan.usedTokens, contextWindow: plan.windowTokens, turn: plan.turn ?? 0 }]
  };
}
function checkpointDirective(memberName, plan) {
  return [
    "[mpd-cellwork] CONTEXT CHECKPOINT — " + memberName + " reached " + String(plan.ratio === null ? "?" : Math.round(plan.ratio * 100)) + "% of its observed context window" + (plan.usedTokens === null || plan.windowTokens === null ? "" : " (" + String(plan.usedTokens) + " of " + String(plan.windowTokens) + " tokens)") + ".",
    "",
    "STOP WORK NOW. Your tool scope is fenced to `cellwork_handoff`, `cellwork_context` and `cellwork_status`.",
    "Call `cellwork_handoff` with a document carrying these sections (headings or `Key:` lines):",
    "  Task · State · Decisions (and why) · Artifacts · Verified facts · Open questions · Next step",
    "Then END YOUR TURN and do nothing else. The plugin compacts your context and promotes you (or reseeds",
    "you from that handoff); anything you did not write down is lost."
  ].join(`
`);
}
function promotionDirective(cellId, memberName, depth, nextStep) {
  return [
    "[mpd-cellwork] PROMOTED — " + memberName + " of cell " + cellId + " is now a SUBCAPTAIN at depth " + String(depth) + ".",
    "",
    "Your context was compacted and your handoff is the continuity. The next step from that handoff:",
    "  " + (nextStep === "" ? "(the handoff named none — read the document)" : nextStep),
    "",
    "A subcaptain DISPATCHES: stage your sub-team with `agent_teams_plan` and register the sub-cell with",
    "`cellwork_subteam {objective}` (the plugin refuses a depth beyond the cell cap). You may consult",
    "read-only children with `cellwork_recon` (1..8 questions in one blocking call), start BACKGROUND",
    "consults with `cellwork_delegate` and settle them with `cellwork_consult`, and you keep",
    "`cellwork_dispatch`/`cellwork_status`."
  ].join(`
`);
}
function handoffWrittenDirective(path) {
  return "[mpd-cellwork] handoff written to " + path + ". END YOUR TURN NOW — do not call another tool; the plugin compacts and promotes you from that document.";
}
function subteamDirective(subcellId, depth, parentCellId, parentTeamId) {
  return [
    "[mpd-cellwork] SUB-CELL " + subcellId + " registered (depth " + String(depth) + ", parent " + parentCellId + ").",
    "",
    parentTeamId === "" ? "This cell has no team of its own yet, so your sub-team will be a ROOT team in the DAG." : "Your sub-team NESTS AS A BOX inside team " + parentTeamId + ": the team plane derives the parent from that team's own roster, which records you as a member — you never pass a parent id.",
    "You are its captain now: stage the sub-team with `agent_teams_plan` (members + tasks, approve), then",
    "`cellwork_activate` with the accepted split. The same guard applies to you as to any captain: dispatch",
    "only. Your surface here is `cellwork_dispatch`, `cellwork_supervise`, `cellwork_activate` and",
    "`cellwork_subteam`, plus the two background-delegation verbs `cellwork_delegate` and",
    "`cellwork_consult` — start up to 16 supervised consults in one call and settle them later. Starting",
    "and ending a cell belong to the PARENT captain, and the guard refuses those verbs for you. To leave",
    "this sub-cell, `cellwork_send` a stop request to the parent cell — the parent archives it and your",
    "record is kept."
  ].join(`
`);
}
function classifyCompactionResult(result) {
  return result === null || result === undefined ? "no-safe-range" : "compacted";
}
function classifyCompactionError(error, signal) {
  if (signal.aborted)
    return "aborted";
  const shaped = typeof error === "object" && error !== null ? error : {};
  if (shaped.name === "AbortError" || shaped.code === "ABORT_ERR")
    return "aborted";
  if (shaped.code === "busy")
    return "busy";
  const text2 = typeof shaped.message === "string" ? shaped.message : String(error);
  return /\bbusy\b/i.test(text2) ? "busy" : "failed";
}
function compactionSignal(parent) {
  const controller = new AbortController;
  return { controller, signal: parent === undefined ? controller.signal : AbortSignal.any([parent, controller.signal]) };
}
function liveSessionOf(deps, sessionId) {
  const seam = deps.dsh.liveAgentExact;
  if (typeof seam !== "function" || sessionId === "")
    return;
  try {
    return seam.call(deps.dsh, sessionId) ?? undefined;
  } catch {
    return;
  }
}
function parentHeldExactly(deps, parent) {
  const seam = deps.dsh.liveAgentExact;
  if (typeof seam !== "function")
    return false;
  if (parent === undefined || parent === null || typeof parent !== "object")
    return false;
  try {
    return seam.call(deps.dsh, parent.id) === parent;
  } catch {
    return false;
  }
}
function engineForBarrier(deps) {
  const liveHandle = deps.dsh.compactionEngineForLiveAgent;
  if (typeof liveHandle === "function") {
    const fromHandle = liveHandle.call(deps.dsh, deps.agent);
    if (fromHandle !== undefined && fromHandle !== null)
      return fromHandle;
  }
  const fromRegistry = deps.dsh.compactionEngineForAgent(deps.sessionId);
  return fromRegistry === undefined || fromRegistry === null ? undefined : fromRegistry;
}
function reseedParentOf(deps) {
  const originalParent = deps.parentSessionId ?? "";
  const parent = liveSessionOf(deps, originalParent);
  if (parent !== undefined)
    return { parent, source: "parent", sessionId: originalParent };
  const captainSession = deps.cell.captainSessionId ?? "";
  const captain = liveSessionOf(deps, captainSession);
  if (captain !== undefined)
    return { parent: captain, source: "captain", sessionId: captainSession };
  return;
}
function reseedMaxDepthOf(parent) {
  const session = parent.session;
  if (typeof session !== "object" || session === null)
    return 1;
  const header = session.header;
  if (typeof header !== "object" || header === null)
    return 1;
  const record = header;
  const raw = Number(record.delegationDepth);
  if (Number.isFinite(raw) && raw >= 1)
    return Math.floor(raw) + 1;
  return record.origin === "subagent" ? 2 : 1;
}
function compactionJournalEntry(memberName, result) {
  return {
    event: "compaction",
    member: memberName,
    outcome: result.outcome,
    attempts: result.attempts,
    reason: result.reason,
    ...result.newHandle === undefined ? {} : { newHandle: result.newHandle },
    ...result.parentSource === undefined ? {} : { parentSource: result.parentSource, parentSessionId: result.parentSessionId },
    ...result.displacedExecutorRef === undefined ? {} : { displacedExecutorRef: result.displacedExecutorRef, displacedUnproven: result.displacedUnproven === true }
  };
}
function seatLivenessOf(seam, sessionId, anchorSessionId) {
  if (sessionId === "")
    return "unknown";
  if (typeof seam.liveAgentExact !== "function")
    return "unknown";
  try {
    if (seam.liveAgentExact(sessionId) !== undefined)
      return "live";
    const capabilities = typeof seam.capabilities === "function" ? seam.capabilities() : undefined;
    if (capabilities?.agents !== true)
      return "unknown";
    if (anchorSessionId === "" || seam.liveAgentExact(anchorSessionId) === undefined)
      return "unknown";
    return "dead";
  } catch {
    return "unknown";
  }
}
function planeSeatOf(record, name) {
  if (typeof record !== "object" || record === null)
    return {};
  const rows = Array.isArray(record.members) ? record.members.filter((row2) => typeof row2 === "object" && row2 !== null) : [];
  const row = rows.find((candidate) => candidate.name === name || candidate.id === name);
  if (row === undefined)
    return {};
  const mode = typeof row.mode === "string" && row.mode !== "" ? row.mode : undefined;
  const fenced = row.fenced === true;
  const closed = row.mode === "checkpoint" || fenced;
  if (!closed)
    return mode === undefined ? {} : { mode };
  const reason = fenced ? "the plane fenced this seat" + (typeof row.fencedReason === "string" && row.fencedReason !== "" ? " (" + row.fencedReason + ")" : "") : "the plane recorded a checkpoint for this seat (mode `checkpoint`), so it is fenced until the barrier reopens it";
  return { mode: "checkpoint", checkpoint: true, fenced, fenceReason: reason };
}
function checkpointSinceOf(cell, member) {
  if (member.checkpointSince !== undefined)
    return member.checkpointSince;
  for (let index = cell.checkpoints.length - 1;index >= 0; index -= 1) {
    const entry = cell.checkpoints[index];
    if (entry.sessionId !== "" && entry.sessionId === member.sessionId)
      return entry.at;
  }
  return;
}
function pendingMsOf(since, now) {
  if (since === undefined || since === "")
    return;
  const opened = Date.parse(since);
  return Number.isFinite(opened) ? Math.max(0, now.getTime() - opened) : undefined;
}
function forceBoundOf(member, pendingMs, retryBound, staleMs) {
  if ((member.barrierFailures ?? 0) >= retryBound)
    return "retry-budget";
  if (pendingMs !== undefined && pendingMs >= staleMs)
    return "stale";
  return;
}
function seatForceReadingOf(input) {
  const member = input.member;
  const barrierOwned = member?.mode === "checkpoint" || member?.handoffReady === true || input.seat.checkpoint === true;
  const pendingMs = pendingMsOf(input.checkpointSince, input.now);
  const suspect = input.checkpointSince !== undefined && input.liveness === "dead";
  const deadReseed = !barrierOwned && input.liveness === "dead" && member !== undefined && member.mode === "subcaptain" && member.handoffReady !== true;
  const closed = barrierOwned || deadReseed;
  const unverified = !barrierOwned && input.liveness === "unknown" && member !== undefined && member.mode === "subcaptain" && member.handoffReady !== true;
  const measured = { barrierOwned, suspect, deadReseed, closed, unverified, liveness: input.liveness, ...pendingMs === undefined ? {} : { pendingMs } };
  if (!closed)
    return { ...measured, forceEligible: false, ...unverified ? { refusal: "liveness-unknown" } : {} };
  if (input.liveness === "live")
    return { ...measured, forceEligible: false, refusal: "live-session" };
  const bound = deadReseed ? input.checkpointSince === undefined ? member === undefined ? undefined : forceBoundOf(member, pendingMs, input.retryBound, input.staleMs) : "dead-session" : member === undefined ? undefined : forceBoundOf(member, pendingMs, input.retryBound, input.staleMs);
  if (bound === undefined)
    return { ...measured, forceEligible: false, refusal: "force-not-eligible" };
  return { ...measured, bound, forceEligible: true };
}
function barrierFailedRow(previous, retryBound, reason, now) {
  const failures = Math.max((previous.barrierFailures ?? 0) + 1, retryBound);
  return {
    name: previous.name,
    role: previous.role,
    sessionId: previous.sessionId,
    executorRef: previous.executorRef,
    mode: "checkpoint",
    handoffReady: true,
    handoffs: previous.handoffs,
    joinedAt: previous.joinedAt,
    ...previous.adopted === true ? { adopted: true } : {},
    ...previous.grown === true ? { grown: true } : {},
    checkpointSince: previous.checkpointSince ?? now.toISOString(),
    barrierFailures: failures,
    fenced: true,
    fencedReason: reason
  };
}
function reconcileRepairOf(memberName, handle) {
  return "cellwork_dispatch {rebind:[{member:" + JSON.stringify(memberName) + ", handle:" + JSON.stringify(handle) + "}], unfence:[" + JSON.stringify(memberName) + ']} re-points executorRef to the handle the surviving record names (its answer reports `liveness` live/unproven/unknown — the bind proves nothing by itself), mirrors it into the CELL row, hands over the NON-TERMINAL board rows the old handle owned (a `claimed`/`in_progress` row answers `tasksNeedingRelease` and must be freed first with agent_teams_task {action:"release"}), then clears the give-up fence — `unfence` alone never touches the handle';
}
function checkpointUnrecoverableEntry(memberName, result) {
  return {
    event: "checkpoint-unrecoverable",
    member: memberName,
    attempts: result.attempts,
    reason: result.reason,
    ...result.retirement === undefined ? {} : { retirement: result.retirement },
    ...result.retirementReason === undefined ? {} : { retirementReason: result.retirementReason },
    ...result.failedSurface === undefined ? {} : { surface: result.failedSurface, retry: "cellwork_dispatch {unfence:[{member, force:true}]} reopens the seat, then agent_teams_dispatch {reassign:[{task_id, owner}]} hands the rows over" },
    ...result.bindRollback === undefined ? {} : { rollback: result.bindRollback },
    ...result.bindRollbackReason === undefined ? {} : { rollbackReason: result.bindRollbackReason },
    ...result.orphanChild === undefined ? {} : { retry: reconcileRepairOf(memberName, result.orphanChild), orphanChild: result.orphanChild, ...result.reconcileRequired === true ? { reconcileRequired: true } : {} },
    repair: result.orphanChild === undefined ? "reassign the rows this member owns: cellwork_dispatch {reassign:[{task_id, owner}]}" : reconcileRepairOf(memberName, result.orphanChild)
  };
}
function memberAfterBarrier(previous, result, retryBound) {
  const failures = (previous.barrierFailures ?? 0) + 1;
  const reopened = result.outcome === "promoted";
  const givenUp = !reopened && (result.outcome === "refused" || failures >= retryBound);
  const fenceReason = result.reason + "; " + String(failures) + " of " + String(retryBound) + " consecutive barrier runs did not reopen the seat";
  return {
    name: previous.name,
    role: previous.role,
    sessionId: result.newHandle ?? previous.sessionId,
    executorRef: result.newHandle ?? previous.executorRef,
    mode: givenUp ? "checkpoint" : "subcaptain",
    handoffReady: givenUp,
    handoffs: previous.handoffs,
    joinedAt: previous.joinedAt,
    ...previous.adopted === true ? { adopted: true } : {},
    ...reopened ? {} : previous.checkpointSince === undefined ? {} : { checkpointSince: previous.checkpointSince },
    ...reopened ? {} : { barrierFailures: failures },
    ...givenUp ? { fenced: true, fencedReason: fenceReason } : {}
  };
}
function retireOriginal(deps, authority) {
  const interrupt = deps.dsh.interruptAgent;
  const identity = deps.dsh.liveAgentExact;
  if (typeof interrupt !== "function" || typeof identity !== "function") {
    return { retirement: "unavailable", reason: "this composition exposes no " + (typeof interrupt !== "function" ? "interruptAgent" : "liveAgentExact") + " seam, so no retirement could be performed or verified" };
  }
  if (liveSessionOf(deps, deps.sessionId) === undefined) {
    return { retirement: "nothing-to-retire", reason: "the identity registry holds no live agent for session " + JSON.stringify(deps.sessionId) + ", so there was nothing to retire" };
  }
  try {
    interrupt.call(deps.dsh, deps.sessionId, { kind: "ancestor", agent: authority });
    return { retirement: "accepted" };
  } catch (error) {
    return { retirement: "refused", reason: error instanceof Error ? error.message : String(error) };
  }
}
async function promoteAfterHandoff(deps) {
  let lastReason = "not attempted";
  const classifications = [];
  for (let attempt = 1;attempt <= deps.config.compactionRetries; attempt += 1) {
    if (attempt > 1)
      await deps.sleep(deps.config.idleBarrierDelayMs);
    const engine = engineForBarrier(deps);
    if (engine === undefined || typeof engine.compactNow !== "function") {
      lastReason = "no-engine";
      classifications.push(lastReason);
      continue;
    }
    const { signal } = compactionSignal(deps.signal);
    try {
      const result = await engine.compactNow(deps.agent, signal);
      const outcome = classifyCompactionResult(result);
      lastReason = outcome;
      classifications.push(outcome);
      if (outcome === "compacted") {
        deps.injectDirective(promotionDirective(deps.cell.cellId, deps.memberName, deps.cell.depth + 1, deps.nextStep));
        return { outcome: "promoted", attempts: attempt, reason: outcome };
      }
    } catch (error) {
      lastReason = classifyCompactionError(error, signal);
      classifications.push(lastReason);
      if (lastReason === "aborted" && deps.signal?.aborted === true)
        return { outcome: "refused", attempts: attempt, reason: "the caller cancelled the barrier" };
    }
  }
  const busyThroughout = classifications.length > 0 && classifications.every((entry) => entry === "busy");
  const busyNote = busyThroughout ? "; the engine reported `busy` on every attempt: the host's compactNow needs an IDLE agent (runMaintenance refuses an open turn) while `agent/turn-stopping` fires inside the turn, so in-place compaction cannot run at this event — the reseed is the only path" : "";
  const parent = reseedParentOf(deps);
  if (parent === undefined) {
    return {
      outcome: "refused",
      attempts: deps.config.compactionRetries,
      reason: lastReason + busyNote + "; reseed-parent-unavailable (parent session " + JSON.stringify(deps.parentSessionId ?? "") + " and captain session " + JSON.stringify(deps.cell.captainSessionId) + " are neither one a live agent the registry holds)"
    };
  }
  if (!parentHeldExactly(deps, parent.parent)) {
    return {
      outcome: "refused",
      attempts: deps.config.compactionRetries,
      reason: lastReason + "; reseed-parent-unavailable (the live registry no longer holds session " + JSON.stringify(parent.sessionId) + " as the exact instance the reseed would forward)"
    };
  }
  const retirement = retireOriginal(deps, parent.parent);
  const directive = promotionDirective(deps.cell.cellId, deps.memberName, deps.cell.depth + 1, deps.nextStep);
  let activation;
  const worktreeTeamId = deps.worktreeTeamId !== undefined && deps.worktreeTeamId !== "" ? deps.worktreeTeamId : deps.cell.teamId;
  const worktreeCwd = (() => {
    if (deps.worktreeCwd === undefined)
      return;
    try {
      const path = deps.worktreeCwd({ teamId: worktreeTeamId, member: deps.memberName });
      return typeof path === "string" && path !== "" ? path : undefined;
    } catch {
      return;
    }
  })();
  try {
    const activationRequest = {
      prompt: [{ type: "text", text: deps.handoffText + `

` + directive }],
      parent: parent.parent,
      ...worktreeCwd === undefined ? {} : { cwd: worktreeCwd },
      maxDepth: reseedMaxDepthOf(parent.parent)
    };
    activation = await deps.dsh.startContinuableAgent({
      provider: "spawn",
      label: deps.memberName + " · " + deps.cell.teamId,
      ...activationRequest,
      request: activationRequest,
      signal: compactionSignal().signal
    });
  } catch (error) {
    return { outcome: "refused", attempts: deps.config.compactionRetries, reason: lastReason + busyNote + "; the reseed failed: " + (error instanceof Error ? error.message : String(error)), retirement: retirement.retirement, ...retirement.reason === undefined ? {} : { retirementReason: retirement.reason } };
  }
  const started = activation;
  const handle = typeof started?.childId === "string" ? started.childId : typeof started?.id === "string" ? started.id : "";
  try {
    if (handle === "") {
      const released = await releaseActivation2(activation);
      return { outcome: "refused", attempts: deps.config.compactionRetries, reason: lastReason + busyNote + "; the reseed reported no child id" + (released ? " (the activation it created was RELEASED through its dispose seam, so no child slot is held)" : " (no dispose seam was exposed or the one that exists threw, so the activation could not be released)"), retirement: retirement.retirement, ...retirement.reason === undefined ? {} : { retirementReason: retirement.reason } };
    }
    const bind = deps.bindSeat === undefined ? { ok: true, plane: "absent", tasks: 0 } : await deps.bindSeat({ handle, previousSessionId: deps.sessionId });
    if (!bind.ok) {
      const keepChild = bind.rollback === "failed" || bind.rollback === "refused";
      const namedBySurvivor = bind.survivingExecutorRef === handle;
      const survivingWithoutHandle = bind.survivingReadable === true && bind.survivingExecutorRef === undefined;
      const released = keepChild ? false : await releaseActivation2(activation);
      return {
        outcome: "refused",
        attempts: deps.config.compactionRetries,
        reason: lastReason + busyNote + "; the fresh child was started but its seat could not be bound: " + (bind.surface ?? "unknown") + " could not be written (" + (bind.reason ?? "no reason was reported") + ")" + (keepChild ? "; BINDING KEPT: " + (bind.rollback === "failed" ? "the rollback itself could not be written (" + (bind.rollbackReason ?? "no reason was reported") + "), so the surviving record cannot prove the child unbindable" : namedBySurvivor ? "the rollback refused to overwrite a concurrent writer, and the surviving record names child " + JSON.stringify(handle) : survivingWithoutHandle ? "the rollback refused to overwrite a concurrent writer, and the surviving record is READABLE but carries no string executorRef for " + JSON.stringify(deps.memberName) : "the rollback refused to overwrite a concurrent writer, and the surviving record could not be read") + ", so the child was NOT released" + (bind.rollback === "refused" ? ": that writer may still commit a roster naming it (team-core's `cancelTasks` writes back the roster it read while this bind was in flight), and a released child behind such a roster is a dangling handle" : "") + "; repair with " + reconcileRepairOf(deps.memberName, handle) + "; THAT REPAIR WORKS EVEN WHEN BOTH CURRENT RECORDS STILL NAME THE OLD HANDLE: this row's `orphanChild` is the ownership evidence `rebind` accepts (it must stay the seat's latest hand-over; a later record that provably postdates it wins)" : released ? "; the fresh child's activation was RELEASED through its dispose seam (a best-effort attempt that resolved)" : "; the fresh child's activation could not be released: no dispose seam was exposed, or the one that exists threw"),
        failedSurface: bind.surface ?? "unknown",
        ...bind.rollback === undefined ? {} : { bindRollback: bind.rollback },
        ...bind.rollbackReason === undefined ? {} : { bindRollbackReason: bind.rollbackReason },
        ...keepChild ? { orphanChild: handle, reconcileRequired: true } : {},
        retirement: retirement.retirement,
        ...retirement.reason === undefined ? {} : { retirementReason: retirement.reason }
      };
    }
    let delivered = false;
    let directiveError;
    if (deps.deliverDirective === undefined) {
      directiveError = "this composition exposes no delivery seam, so the directive went only in the child's first prompt";
    } else {
      try {
        await deps.deliverDirective(parent.parent, handle, directive);
        delivered = true;
      } catch (error) {
        directiveError = error instanceof Error ? error.message : String(error);
      }
    }
    return { outcome: "reseeded", attempts: deps.config.compactionRetries, reason: lastReason + busyNote, newHandle: handle, parentSessionId: parent.sessionId, parentSource: parent.source, retired: retirement.retirement === "accepted", retirement: retirement.retirement, ...retirement.reason === undefined ? {} : { retirementReason: retirement.reason }, directiveDelivered: delivered, ...directiveError === undefined ? {} : { directiveError }, boundTasks: bind.tasks ?? 0, ...bind.plane === undefined ? {} : { bindPlane: bind.plane }, ...bind.displacedExecutorRef === undefined ? {} : { displacedExecutorRef: bind.displacedExecutorRef, displacedUnproven: bind.displacedUnproven === true } };
  } catch (error) {
    const released = await releaseActivation2(activation);
    return { outcome: "refused", attempts: deps.config.compactionRetries, reason: lastReason + busyNote + "; the reseed failed after the child started: " + (error instanceof Error ? error.message : String(error)) + (released ? "; its activation was RELEASED" : ""), retirement: retirement.retirement, ...retirement.reason === undefined ? {} : { retirementReason: retirement.reason } };
  }
}
async function releaseActivation2(activation) {
  const dispose = activation?.dispose;
  if (typeof dispose !== "function")
    return false;
  try {
    await dispose.call(activation);
    return true;
  } catch {
    return false;
  }
}
function nextStepOf(text2) {
  const match = /(?:^|\n)(?:#{1,4}\s*|-?\s*)next step\s*:?\s*([^\n]*)/i.exec(text2);
  return match === null ? "" : match[1].trim();
}

// packages/mpd-cellwork-plugin/src/protocol.ts
import { readFileSync as readFileSync9, statSync as statSync4 } from "node:fs";
import { createHash as createHash3 } from "node:crypto";
import { join as join10 } from "node:path";

// packages/mpd-cellwork-plugin/src/pressure-epochs.ts
import { createHash as createHash2, randomUUID as randomUUID2 } from "node:crypto";
import { mkdirSync as mkdirSync5, readFileSync as readFileSync8, readdirSync as readdirSync4, renameSync as renameSync3, rmSync as rmSync2, writeFileSync as writeFileSync2 } from "node:fs";
import { basename, join as join9 } from "node:path";
function address(task) {
  return { directory: join9(cellDir(task.workspace, task.cellId), "pressure"), prefix: createHash2("sha256").update(task.attemptKey).digest("hex") };
}
function reservePressureEpoch(task, observed) {
  const { directory, prefix } = address(task);
  mkdirSync5(directory, { recursive: true });
  const markers = readdirSync4(directory).filter((name) => name === `${prefix}.json` || name.startsWith(`${prefix}-`) && /^\d+\.json$/.test(name.slice(prefix.length + 1)));
  const previous = markers.sort((left, right) => Number(right.slice(prefix.length + 1, -5)) - Number(left.slice(prefix.length + 1, -5)))[0];
  const prior = previous === undefined ? undefined : readResult(join9(directory, previous));
  if (previous !== undefined && (prior === undefined || observed === undefined || observed.useful === undefined || observed.useful.seq <= prior.seq || observed.useful.bytes < 2048 || observed.window !== prior.window || observed.used - prior.used < 4096))
    return;
  const marker = join9(directory, prior === undefined ? `${prefix}.json` : `${prefix}-${prior.seq}.json`);
  try {
    writeFileSync2(marker, JSON.stringify({ teamId: task.teamId, sessionId: task.sessionId, taskId: task.taskId, attempt: task.attempt, revision: task.revision }) + `
`, { flag: "wx", mode: 384 });
    return marker;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EEXIST")
      return;
    throw error;
  }
}
function readResult(marker) {
  try {
    const value = JSON.parse(readFileSync8(`${marker}.result`, "utf8"));
    if (typeof value !== "object" || value === null || !("seq" in value) || !("used" in value) || !("window" in value))
      return;
    if (typeof value.seq !== "number" || !Number.isSafeInteger(value.seq) || typeof value.used !== "number" || !Number.isFinite(value.used) || typeof value.window !== "number" || !Number.isFinite(value.window) || value.window <= 0)
      return;
    return { seq: value.seq, used: value.used, window: value.window };
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof Error && "code" in error && error.code === "ENOENT")
      return;
    throw error;
  }
}
function finishPressureEpoch(marker, result) {
  const temporary = join9(marker, "..", `${basename(marker)}-${randomUUID2()}.tmp`);
  writeFileSync2(temporary, JSON.stringify(result) + `
`, { mode: 384 });
  try {
    renameSync3(temporary, `${marker}.result`);
  } finally {
    rmSync2(temporary, { force: true });
  }
}

// packages/mpd-cellwork-plugin/src/worker-pressure.ts
function workerPressureBudget(pressure, config, maxOutput) {
  const { usedTokens: used, windowTokens: window, provenance } = pressure;
  if (provenance !== "observed" || used === null || window === null || !Number.isFinite(window) || !Number.isFinite(used) || used < 0 || window <= 0)
    return;
  const reserve = Math.max(config.outputReserveTokens, typeof maxOutput === "number" && Number.isFinite(maxOutput) ? maxOutput : 0) + config.compactionHeadroomTokens;
  return { kind: window - used <= reserve ? "hard" : used / window >= config.checkpointRatio ? "defer" : "below", used, window, reserve };
}
function installWorkerPressure(deps) {
  const activations = new Map;
  const sessions = new Map;
  const maxima = new Map;
  const taskFor = (agent) => {
    const binding = writerBinding(deps, agent);
    return binding === undefined ? undefined : writerTask(binding);
  };
  const journal = (intent, event, details = {}) => {
    const { workspace, cellId, teamId, memberId, sessionId, taskId, attempt, revision } = intent.task;
    appendJournal(workspace, cellId, { event, teamId, memberId, sessionId, taskId, attempt, revision, turn: intent.turn, ...intent.budget, ...details }, new Date);
  };
  const compact = async (state, intent) => {
    if (state.pending !== intent || state.running !== undefined)
      return;
    const surface = recordOf(state.agent);
    if (surface?.status !== "idle" || typeof surface.id !== "string" || deps.dsh.liveAgentExact(surface.id) !== state.agent)
      return;
    if (state.terminal !== "completed" && !(state.terminal === "blocked" && intent.budget.kind === "hard"))
      return;
    if (taskFor(state.agent)?.key !== intent.task.key)
      return;
    const before = workerPressureBudget(deps.dsh.contextPressure(state.agent), deps.config, intent.budget.reserve - deps.config.compactionHeadroomTokens);
    if (before === undefined || before.kind === "below")
      return;
    const marker = reservePressureEpoch(intent.task, { used: before.used, window: before.window, useful: state.useful });
    if (marker === undefined)
      return;
    const control = new AbortController;
    state.running = control;
    const sequence = () => recordOf(recordOf(state.agent)?.session)?.seq;
    const startSeq = sequence();
    try {
      const engine = recordOf(deps.dsh.compactionEngineForLiveAgent(state.agent));
      if (typeof engine?.compactNow !== "function") {
        if (typeof startSeq === "number")
          finishPressureEpoch(marker, { seq: startSeq, used: before.used, window: before.window });
        journal(intent, "project-pressure-maintenance", { outcome: "unavailable", terminal: state.terminal });
        return;
      }
      journal(intent, "project-pressure-maintenance-start", { terminal: state.terminal, beforeUsed: before.used, ...state.useful === undefined ? {} : { usefulSeq: state.useful.seq, usefulBytes: state.useful.bytes } });
      const result = await engine.compactNow(state.agent, control.signal);
      const after = deps.dsh.contextPressure(state.agent);
      const currentBudget = workerPressureBudget(after, deps.config, intent.budget.reserve - deps.config.compactionHeadroomTokens);
      const endSeq = sequence();
      if (typeof endSeq === "number" && currentBudget !== undefined)
        finishPressureEpoch(marker, { seq: endSeq, used: currentBudget.used, window: currentBudget.window });
      journal(intent, "project-pressure-maintenance", { outcome: classifyCompactionResult(result), terminal: state.terminal, beforeUsed: before.used, afterUsed: after.usedTokens, afterWindow: after.windowTokens, afterAdmission: currentBudget?.kind ?? "unproven", compactionId: recordOf(result)?.compactionId, assignmentCurrent: taskFor(state.agent)?.key === intent.task.key });
    } catch (error) {
      if (typeof startSeq === "number")
        finishPressureEpoch(marker, { seq: startSeq, used: before.used, window: before.window });
      journal(intent, "project-pressure-maintenance", { outcome: "refused", terminal: state.terminal, afterAdmission: before.kind, assignmentCurrent: taskFor(state.agent)?.key === intent.task.key, reason: error instanceof Error ? error.message : String(error) });
    } finally {
      state.running = undefined;
    }
  };
  const offSession = deps.dsh.onEvent("session/event", (subject, event) => {
    const body = recordOf(event);
    const id = recordOf(subject)?.id;
    const state = typeof id === "string" ? sessions.get(id) : undefined;
    const data = recordOf(body?.data);
    if (state === undefined || data === undefined)
      return;
    if (body?.type === "tool/call" && typeof data.callId === "string" && (data.name === "read" || data.name === "write" || data.name === "edit")) {
      if (state.pending !== undefined && taskFor(state.agent)?.attemptKey === state.pending.task.attemptKey)
        state.sourceCalls.add(data.callId);
    } else if (body?.type === "tool/result") {
      const message = recordOf(data.message);
      if (typeof message?.toolCallId === "string" && state.sourceCalls.delete(message.toolCallId) && message.isError === false && typeof body.seq === "number") {
        const bytes = Buffer.byteLength(JSON.stringify(message.content ?? []));
        if (bytes >= 2048)
          state.useful = { seq: body.seq, bytes };
      }
    } else if (body?.type === "turn/end" && state.pending !== undefined && data.turn === state.pending.turn) {
      const kind = recordOf(data.reason)?.kind;
      state.terminal = typeof kind === "string" ? kind : undefined;
    }
  });
  const remove = (agent) => {
    const state = activations.get(agent);
    if (state === undefined)
      return;
    state.running?.abort();
    state.offIdle();
    activations.delete(agent);
    for (const [id, active] of sessions)
      if (active === state)
        sessions.delete(id);
  };
  const offDispose = deps.dsh.onEvent("agent/disposed", (payload) => {
    const agent = recordOf(payload)?.agent;
    if (typeof agent === "object" && agent !== null)
      remove(agent);
  });
  return {
    check: (agent, payload, pressure) => {
      if (typeof payload.turn !== "number" || payload.signal?.aborted || pressure.provenance !== "observed")
        return;
      const binding = writerBinding(deps, agent);
      if (binding === undefined)
        return;
      const turn = payload.turn;
      const route = recordOf(payload.modelSelection);
      const routeKey = `${route?.provider ?? ""}/${route?.model ?? ""}`;
      if (!maxima.has(routeKey))
        maxima.set(routeKey, Promise.resolve().then(async () => (await deps.dsh.llmCatalog()).providers.find((provider) => provider.id === route?.provider)?.models.find((model) => model.id === route?.model)?.maxOutputTokens ?? undefined).catch(() => {
          return;
        }));
      return Promise.resolve(maxima.get(routeKey)).then((maximum) => {
        if (payload.signal?.aborted)
          return;
        const current = writerBinding(deps, agent);
        if (current?.memberId !== binding.memberId || current.teamId !== binding.teamId)
          return;
        const budget = workerPressureBudget(deps.dsh.contextPressure(agent), deps.config, maximum);
        if (budget === undefined)
          return;
        let state = activations.get(agent);
        const task = writerTask(current);
        if (budget.kind === "below" || task === undefined) {
          if (state !== undefined)
            state.pending = undefined;
          return budget;
        }
        if (state === undefined) {
          const scope = deps.dsh.agentScope(agent);
          if (scope === undefined)
            return budget.kind === "hard" ? budget : undefined;
          const offIdle = scope.on("agent/status", (value) => {
            const active = activations.get(agent);
            const intent2 = active?.pending;
            if (recordOf(value)?.status !== "idle" || active === undefined || intent2 === undefined)
              return;
            compact(active, intent2).catch((error) => deps.warn(`[mpd-cellwork] pressure maintenance: ${String(error)}`));
          });
          state = { agent, offIdle, sourceCalls: new Set };
          activations.set(agent, state);
          sessions.set(task.sessionId, state);
        }
        const previous = state.pending;
        const intent = { task, turn, budget };
        state.pending = intent;
        state.terminal = undefined;
        if (previous?.turn !== intent.turn || previous.budget.kind !== budget.kind) {
          if (budget.kind === "hard")
            journal(intent, "project-pressure-hard-limit", { remaining: budget.window - budget.used, nextAction: "Resume only after observed headroom exceeds the reserved output and maintenance budget." });
          else
            journal(intent, "project-pressure-deferred");
        }
        return budget;
      });
    },
    latest: (agent) => typeof agent === "object" && agent !== null ? activations.get(agent)?.pending?.budget : undefined,
    dispose: () => {
      offSession?.();
      offDispose?.();
      for (const agent of activations.keys())
        remove(agent);
    }
  };
}

// packages/mpd-cellwork-plugin/src/protocol.ts
function workspaceConfigReader(ctx) {
  return (dottedKey) => {
    const service = ctx.get?.("mpdConfig", false);
    if (service === undefined || service === null || typeof service.get !== "function")
      return;
    try {
      return service.get(dottedKey);
    } catch {
      return;
    }
  };
}
function readArgs2(args) {
  if (typeof args !== "object" || args === null || Array.isArray(args))
    return {};
  return args;
}
function argString2(args, key) {
  return typeof args[key] === "string" ? args[key] : "";
}
function seatKey(cell, name) {
  return "seat:" + cell.cellId + "/" + nameKey(name);
}
function seatAddress(cell, name) {
  return { id: seatKey(cell, name), name };
}
function parseMailOptions(value) {
  if (!Array.isArray(value) || value.length === 0) {
    return { ok: false, error: 'cellwork_send: `kind:"question"` requires a non-empty `options` array of {label, description?}' };
  }
  const options = [];
  for (const entry of value) {
    const option = typeof entry === "object" && entry !== null ? entry : null;
    const label = option !== null && typeof option.label === "string" ? option.label : "";
    if (label.trim() === "")
      return { ok: false, error: "cellwork_send: every option needs a non-empty `label`" };
    options.push({ label, ...typeof option?.description === "string" && option.description !== "" ? { description: option.description } : {} });
  }
  return options;
}
function parseMailSelected(value) {
  if (value === undefined)
    return [];
  if (!Array.isArray(value))
    return { ok: false, error: "cellwork_send: `selected` must be an array of offered label strings" };
  const selected = [];
  for (const entry of value) {
    if (typeof entry !== "string")
      return { ok: false, error: "cellwork_send: every `selected` entry must be an offered label string" };
    selected.push(entry);
  }
  return selected;
}
function planePressureOf(teams, workspace, teamId, memberName) {
  if (teamId === "" || memberName === "")
    return;
  const reading = teams?.memberContext?.(workspace, teamId, memberName);
  if (typeof reading !== "object" || reading === null)
    return;
  const row = reading;
  if (row.provenance !== "observed")
    return;
  if (typeof row.usedTokens !== "number" || typeof row.windowTokens !== "number")
    return;
  const ratio = typeof row.ratio === "number" ? row.ratio : row.windowTokens === 0 ? null : row.usedTokens / row.windowTokens;
  return { usedTokens: row.usedTokens, windowTokens: row.windowTokens, ratio, provenance: "observed" };
}
function planeDepthOf(teams, workspace, teamId) {
  if (teamId === "")
    return;
  const budget = teams?.depthBudget?.(workspace, teamId);
  if (typeof budget !== "object" || budget === null)
    return;
  const row = budget;
  if (typeof row.reason === "string" && row.reason !== "")
    return;
  if (typeof row.depth !== "number" || typeof row.depthMax !== "number")
    return;
  return { depth: row.depth, depthMax: row.depthMax };
}
function render(value) {
  return [{ type: "text", text: value }];
}
function mailBlock(message) {
  const lines = ["[" + String(message.from ?? "") + "] " + String(message.subject ?? "")];
  const kind = typeof message.kind === "string" ? message.kind : "message";
  const question = typeof message.question === "object" && message.question !== null ? message.question : undefined;
  const answer = typeof message.answer === "object" && message.answer !== null ? message.answer : undefined;
  if (kind === "question" && question !== undefined) {
    const options = Array.isArray(question.options) ? question.options : [];
    lines.push("QUESTION " + String(question.questionId ?? "") + (question.multiSelect === true ? " (multi-select)" : ""));
    lines.push(String(question.question ?? ""));
    for (const option of options)
      lines.push("  - " + String(option.label ?? ""));
  }
  if (kind === "answer" && answer !== undefined) {
    const selected = Array.isArray(answer.selected) ? answer.selected.map((entry) => String(entry)) : [];
    lines.push("ANSWER to " + String(answer.answerTo ?? ""));
    lines.push("  selected: " + (selected.length === 0 ? "(custom only)" : selected.join(" | ")));
    if (typeof answer.custom === "string" && answer.custom !== "")
      lines.push("  custom: " + answer.custom);
  }
  lines.push(String(message.body ?? ""));
  return lines.join(`
`);
}
function refusalText2(failure) {
  return "the cell record at " + failure.path + " cannot be read (" + failure.reason + ": " + failure.detail + ") — nothing was changed";
}
function errorText4(error) {
  return error instanceof Error ? error.message : String(error);
}
function superviseTaskRow(task) {
  return {
    ...typeof task.id === "string" ? { id: task.id } : {},
    ...typeof task.subject === "string" ? { subject: task.subject } : {},
    ...typeof task.status === "string" ? { status: task.status } : {},
    ...typeof task.owner === "string" ? { owner: task.owner } : {},
    ...typeof task.kind === "string" ? { kind: task.kind } : {}
  };
}
function handoverOf(row) {
  const event = typeof row.event === "string" ? row.event : "";
  if (!HANDOVER_EVENTS.has(event))
    return;
  for (const field of HANDOVER_HANDLE_FIELDS) {
    const value = row[field];
    if (typeof value === "string" && value !== "") {
      const orphan = event === "checkpoint-unrecoverable" && field === "orphanChild" && row.reconcileRequired === true;
      return { event, handle: value, field, ...typeof row.at === "string" ? { at: row.at } : {}, ...orphan ? { orphan: true } : {} };
    }
  }
  return;
}
function isPlainRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function contentHashOf(value) {
  return createHash3("sha256").update(JSON.stringify(value) ?? "undefined").digest("hex");
}
var SESSION_HANDLE_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var HANDOVER_EVENTS = new Set(["compaction", "seat-rebound", "member-reseeded", "reseed-parent", "member-rebound", "checkpoint-unrecoverable", "member-adopted"]);
var HANDOVER_HANDLE_FIELDS = ["newHandle", "newSessionId", "handle", "orphanChild", "sessionId"];
function readTeamRecordSnapshot(path) {
  let text2;
  try {
    text2 = readFileSync9(path, "utf8");
  } catch (error) {
    const code = error.code;
    if (code === "ENOENT")
      return { kind: "absent" };
    return { kind: "unreadable", detail: "the team record " + JSON.stringify(path) + " exists but could not be read (" + errorText4(error) + ")" };
  }
  let parsed;
  try {
    parsed = JSON.parse(text2);
  } catch (error) {
    return { kind: "unreadable", detail: "the team record " + JSON.stringify(path) + " exists but is not valid JSON (" + errorText4(error) + ")" };
  }
  if (!isPlainRecord(parsed)) {
    return { kind: "unreadable", detail: "the team record " + JSON.stringify(path) + " exists but carries " + (Array.isArray(parsed) ? "an array" : typeof parsed) + " instead of a JSON object" };
  }
  return {
    kind: "ok",
    snapshot: {
      record: parsed,
      text: text2,
      revision: typeof parsed.revision === "number" ? parsed.revision : undefined,
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : undefined,
      membersHash: contentHashOf(parsed.members)
    }
  };
}
function recordMtimeOf(path) {
  try {
    return statSync4(path).mtime.toISOString();
  } catch {
    return;
  }
}
function recordWriteInstantOf(snapshot, path) {
  const stated = snapshot.updatedAt;
  if (stated !== undefined && stated !== "" && !Number.isNaN(Date.parse(stated)))
    return stated;
  return recordMtimeOf(path);
}
function concurrentWriteOf(path, snapshot) {
  let now;
  try {
    now = readFileSync9(path, "utf8");
  } catch (error) {
    return "it could not be re-read before the write (" + errorText4(error) + ")";
  }
  if (now === snapshot.text)
    return;
  let parsed;
  try {
    parsed = JSON.parse(now);
  } catch {
    return "its bytes changed and no longer parse as JSON";
  }
  if (!isPlainRecord(parsed))
    return "its bytes changed";
  const revision = typeof parsed.revision === "number" ? parsed.revision : undefined;
  if (revision !== snapshot.revision)
    return "its revision moved from " + JSON.stringify(snapshot.revision ?? null) + " to " + JSON.stringify(revision ?? null);
  const updatedAt = typeof parsed.updatedAt === "string" ? parsed.updatedAt : undefined;
  if (updatedAt !== snapshot.updatedAt)
    return "its updatedAt moved from " + JSON.stringify(snapshot.updatedAt ?? null) + " to " + JSON.stringify(updatedAt ?? null);
  if (contentHashOf(parsed.members) !== snapshot.membersHash)
    return "its member roster changed";
  return "its contents changed";
}
function seatRowOf(record, memberName) {
  if (record === undefined || !Array.isArray(record.members))
    return;
  return record.members.find((row) => isPlainRecord(row) && (row.name === memberName || row.id === memberName));
}
function installCellworkProtocol(deps) {
  const dsh = deps.dsh;
  const config = deps.config;
  const disposers = [];
  const inFlight = new Set;
  const teams = () => {
    const service = deps.ctx.get?.("mpdTeams", false);
    return typeof service === "object" && service !== null ? service : undefined;
  };
  const actions = () => {
    const service = deps.ctx.get?.("mpdTeamActions", false);
    return typeof service === "object" && service !== null ? service : undefined;
  };
  const callerFor = (exec) => callerContext(dsh, exec, { teams });
  const recordOf3 = (workspace, teamId) => {
    if (teamId === "" || workspace === "")
      return;
    const record = teams()?.get?.(workspace, teamId);
    return typeof record === "object" && record !== null ? record : undefined;
  };
  const boardOf = (workspace, cell) => resolveCellTeam({ workspace, cell, teams: teams(), recordFor: (teamId) => recordOf3(workspace, teamId) });
  const workerPressure = installWorkerPressure({ dsh, ctx: deps.ctx, config, warn: deps.warn, inspect: (agent) => {
    const caller = callerContext(dsh, { agent }, { teams, adopt: false });
    return { caller, board: caller.cell === null ? undefined : boardOf(caller.workspace, caller.cell).record };
  } });
  disposers.push(workerPressure.dispose);
  const rosterRoles = () => {
    try {
      const rows = deps.ctx.get?.("mpdRoles", false)?.list?.();
      return Array.isArray(rows) ? rows.map((row) => String(row.name ?? "")).filter((name) => name !== "") : [];
    } catch {
      return [];
    }
  };
  const rosterPersona = (role) => {
    try {
      const row = deps.ctx.get?.("mpdRoles", false)?.get?.(role);
      return row !== null && row !== undefined && typeof row.persona === "string" && row.persona.trim() !== "" ? row.persona : null;
    } catch {
      return null;
    }
  };
  const reassignedTaskIds = (value) => {
    if (!Array.isArray(value))
      return [];
    const ids = [];
    for (const entry of value) {
      if (typeof entry !== "object" || entry === null)
        continue;
      const row = entry;
      if (typeof row.task_id === "string" && row.task_id !== "")
        ids.push(row.task_id);
      else if (typeof row.taskId === "string" && row.taskId !== "")
        ids.push(row.taskId);
    }
    return ids;
  };
  const recordSeat = (cell, workspace, name) => planeSeatOf(recordOf3(workspace, cell.teamId), name);
  const transition = (workspace, next, entry, now) => {
    const lines = appendJournal(workspace, next.cellId, entry, now);
    const stamped = { ...next, journalCursor: lines > 0 ? lines : next.journalCursor };
    writeCell(workspace, stamped);
    return { ...stamped, updatedAt: now.toISOString() };
  };
  const captainOnly = (caller, tool) => caller.sessionId === "" || caller.cell === null || caller.sessionId !== caller.cell.captainSessionId ? { ok: false, error: tool + " is CAPTAIN-ONLY: the captain of this cell is session " + String(caller.cell?.captainSessionId ?? "none") + ", which is not this caller" } : undefined;
  const forceReadingOf = (cell, workspace, member, now) => seatForceReadingOf({
    member,
    seat: recordSeat(cell, workspace, member?.name ?? ""),
    ...member === undefined ? {} : { checkpointSince: checkpointSinceOf(cell, member) },
    liveness: member === undefined ? "unknown" : seatLivenessOf(dsh, member.sessionId, cell.captainSessionId),
    now,
    retryBound: config.compactionRetries,
    staleMs: config.checkpointPendingMaxMs
  });
  const planeRetryOf = (name) => 'agent_teams_control {action:"unfence", member:' + JSON.stringify(name) + "}";
  const reopenPlaneSeat = async (sessionId, name) => {
    const plane = actions();
    if (typeof plane?.unfence !== "function")
      return { plane: "absent", planeReason: "this composition exposes no mpdTeamActions.unfence seam, so the TEAM seat was NOT reopened" };
    try {
      const reply = await plane.unfence({ sessionId, member: name });
      if (reply?.ok === false)
        return { plane: "refused", planeReason: String(reply.error ?? "the team plane refused the unfence") };
      return { plane: "unfenced" };
    } catch (error) {
      return { plane: "refused", planeReason: error instanceof Error ? error.message : String(error) };
    }
  };
  const unfenceSeats = async (caller, cell, targets, now) => {
    const clearedRows = new Map;
    const outcomes = [];
    const cleared = [];
    for (const target of targets) {
      const row = cell.members[target.key];
      const cellFenced = row !== undefined && row.fenced === true;
      const seat = recordSeat(cell, caller.workspace, target.name);
      const teamFenced = seat.fenced === true;
      if (cellFenced) {
        const half = await reopenPlaneSeat(caller.sessionId, target.name);
        const reopened = { ...row, mode: "member", handoffReady: false };
        delete reopened.fenced;
        delete reopened.fencedReason;
        delete reopened.barrierFailures;
        delete reopened.checkpointSince;
        clearedRows.set(target.key, reopened);
        outcomes.push({ member: target.name, unfenced: true, plane: half.plane, ...half.planeReason === undefined ? {} : { planeReason: half.planeReason }, ...half.plane === "refused" ? { retry: planeRetryOf(target.name) } : {} });
        cleared.push({ name: target.name, plane: half.plane });
        continue;
      }
      if (teamFenced) {
        const half = await reopenPlaneSeat(caller.sessionId, target.name);
        outcomes.push({ member: target.name, unfenced: half.plane === "unfenced", cellRow: "untouched", plane: half.plane, ...half.planeReason === undefined ? {} : { planeReason: half.planeReason }, ...half.plane === "refused" ? { retry: planeRetryOf(target.name) } : {} });
        continue;
      }
      const reading = forceReadingOf(cell, caller.workspace, row, now);
      if (reading.closed && !target.force) {
        outcomes.push({ member: target.name, unfenced: false, reason: "checkpoint-pending", barrierOwned: reading.barrierOwned, ...reading.deadReseed ? { suspect: true } : {}, detail: reading.deadReseed ? "the record shows a DEAD-RESEED seat for this member (" + String(seat.fenceReason ?? "a reseeded row whose recorded session is not a live agent") + '): no barrier will run for it again, nothing was cleared, and the FORCED lever `unfence:[{member, force:true}]` reopens it under `bound:"dead-session"`' : "the record shows a held seat for this member (" + String(seat.fenceReason ?? "no `fenced` marker: a checkpoint window") + "), so the compaction barrier owns that state and nothing was cleared; the FORCED lever `unfence:[{member, force:true}]` exists for a seat the barrier can no longer run for" });
        continue;
      }
      if (reading.closed && target.force) {
        if (reading.refusal === "live-session") {
          outcomes.push({ member: target.name, unfenced: false, reason: "live-session", alive: true, sessionId: row?.sessionId ?? "", detail: "the recorded session is a LIVE agent, so this seat is not dead and the forced lever refuses to reopen it" });
          continue;
        }
        if (row === undefined || reading.bound === undefined) {
          outcomes.push({ member: target.name, unfenced: false, reason: "force-not-eligible", alive: false, sessionId: row?.sessionId ?? "", ...reading.pendingMs === undefined ? {} : { pendingMs: reading.pendingMs }, detail: "a forced clear needs a written licence: `barrierFailures` at the retry budget (" + String(config.compactionRetries) + "), a `checkpointSince` older than " + String(config.checkpointPendingMaxMs) + " ms, or a reseeded seat whose recorded session the registry PROVES dead. Nothing was written" });
          continue;
        }
        const bound = reading.bound;
        const reopened = { ...row, mode: "member", handoffReady: false };
        delete reopened.fenced;
        delete reopened.fencedReason;
        delete reopened.barrierFailures;
        delete reopened.checkpointSince;
        clearedRows.set(target.key, reopened);
        const half = await reopenPlaneSeat(caller.sessionId, target.name);
        outcomes.push({ member: target.name, unfenced: true, forced: true, alive: false, liveness: reading.liveness, sessionId: row.sessionId, bound, ...reading.pendingMs === undefined ? {} : { pendingMs: reading.pendingMs }, plane: half.plane, ...half.planeReason === undefined ? {} : { planeReason: half.planeReason }, ...half.plane === "refused" ? { retry: planeRetryOf(target.name) } : {} });
        cleared.push({ name: target.name, plane: half.plane, forced: { reason: bound, pendingMs: reading.pendingMs, barrierFailures: row.barrierFailures ?? 0, sessionId: row.sessionId, liveness: reading.liveness } });
        continue;
      }
      outcomes.push({ member: target.name, unfenced: false, reason: "not-fenced" });
    }
    if (cleared.length === 0)
      return { cell, outcomes };
    const fresh = readCell(caller.workspace, cell.cellId);
    const base = fresh.ok ? fresh.state : cell;
    const members = { ...base.members };
    for (const [key, reopened] of clearedRows)
      members[key] = reopened;
    let cursor = base.journalCursor;
    for (const row of cleared) {
      const retry = row.plane === "refused" ? { retry: planeRetryOf(row.name) } : {};
      cursor = appendJournal(caller.workspace, cell.cellId, row.forced === undefined ? { event: "member-unfenced", member: row.name, plane: row.plane, ...retry } : {
        event: "member-unfenced-forced",
        member: row.name,
        by: "captain",
        reason: row.forced.reason,
        ...row.forced.pendingMs === undefined ? {} : { pendingMs: row.forced.pendingMs },
        barrierFailures: row.forced.barrierFailures,
        sessionId: row.forced.sessionId,
        liveness: row.forced.liveness,
        plane: row.plane,
        ...retry
      }, now);
    }
    const next = { ...base, members, journalCursor: cursor > 0 ? cursor : base.journalCursor };
    return { cell: writeCell(caller.workspace, next), outcomes };
  };
  const handleLivenessOf = (handle) => {
    if (handle === "")
      return "unknown";
    const seam = dsh.liveAgentExact;
    if (typeof seam !== "function")
      return "unknown";
    try {
      return seam.call(dsh, handle) === undefined ? "unproven" : "live";
    } catch {
      return "unknown";
    }
  };
  const handleEvidenceOf = (workspace, cellId, memberName, handle, teamSeat, cellRow, recordAt) => {
    const teamHandle = typeof teamSeat?.executorRef === "string" ? teamSeat.executorRef : "";
    const cellHandle = typeof cellRow?.sessionId === "string" && cellRow.sessionId !== "" ? cellRow.sessionId : typeof cellRow?.executorRef === "string" ? cellRow.executorRef : "";
    const namedBy = [];
    if (teamHandle === handle)
      namedBy.push("team");
    if (cellHandle === handle)
      namedBy.push("cell");
    const handleRecordCurrent = namedBy.length > 0;
    const recordNamesAny = teamHandle !== "" || cellHandle !== "";
    let text2 = "";
    try {
      text2 = readFileSync9(journalPath(workspace, cellId), "utf8");
    } catch {
      text2 = "";
    }
    let latest;
    let lastMention;
    for (const line of text2.split(`
`)) {
      if (line.trim() === "")
        continue;
      try {
        const row = JSON.parse(line);
        if (row.member !== memberName)
          continue;
        const handover = handoverOf(row);
        if (handover === undefined)
          continue;
        latest = handover;
        if (handover.handle === handle)
          lastMention = handover;
      } catch {}
    }
    if (latest !== undefined && latest.handle === handle)
      namedBy.push("journal:" + latest.event);
    else if (lastMention !== undefined)
      namedBy.push("journal:" + lastMention.event);
    const evidenced = handleRecordCurrent || !recordNamesAny && (latest === undefined ? namedBy.length > 0 : latest.handle === handle);
    const supersededBy = !handleRecordCurrent && latest !== undefined && latest.handle !== handle && lastMention !== undefined ? latest : undefined;
    const recordHandle = teamHandle !== "" ? teamHandle : cellHandle;
    const journalHandoverOlder = recordNamesAny && latest !== undefined && recordHandle !== "" && latest.handle !== recordHandle && recordAt !== undefined && latest.at !== undefined && latest.at < recordAt;
    const handleOrphanAdopted = latest !== undefined && latest.orphan === true && latest.handle === handle && !journalHandoverOlder;
    return {
      evidenced: evidenced || handleOrphanAdopted,
      namedBy,
      ...latest === undefined ? {} : { latest },
      ...supersededBy === undefined ? {} : { supersededBy },
      ...handleRecordCurrent ? { handleRecordCurrent: true } : {},
      ...journalHandoverOlder ? { journalHandoverOlder: true } : {},
      ...handleOrphanAdopted ? { handleOrphanAdopted: true } : {}
    };
  };
  const rebindSeats = (caller, cell, teamId, targets, now) => {
    const outcomes = [];
    const mirroredRows = new Map;
    const landed = [];
    const evidenceFieldsOf = (evidence, seatState) => ({
      namedBy: evidence?.namedBy ?? [],
      ...evidence?.handleRecordCurrent === true ? { handleRecordCurrent: true } : {},
      ...evidence?.journalHandoverOlder === true ? { journalHandoverOlder: true } : {},
      ...evidence?.supersededBy === undefined ? {} : { supersededBy: evidence.supersededBy },
      ...seatState === undefined ? {} : { previousSessionId: seatState.previousSessionId, previousSessionIdLiveness: seatState.previousSessionIdLiveness }
    });
    const failRebind = (target, reason, detail, evidence, seatState) => {
      const fields = evidenceFieldsOf(evidence, seatState);
      outcomes.push({ member: target.name, rebound: false, reason, detail, ...fields });
      appendJournal(caller.workspace, cell.cellId, { event: "member-rebind-failed", member: target.name, by: "captain", reason, detail, handle: target.handle, ...fields }, now);
    };
    for (const target of targets) {
      const cellRow2 = cell.members[target.key];
      let teamSeat;
      let evidence;
      let previousSessionId = "";
      let previousSessionIdLiveness = "unknown";
      const seatStateOf = () => teamSeat === undefined ? undefined : { previousSessionId, previousSessionIdLiveness };
      if (teamId === "") {
        evidence = handleEvidenceOf(caller.workspace, cell.cellId, target.name, target.handle, undefined, cellRow2, undefined);
        failRebind(target, "no-team-record", "this cell names no team, so there is no TEAM member row to re-point", evidence);
        continue;
      }
      const path = teamRecordPathOf(caller.workspace, teamId);
      const read = readTeamRecordSnapshot(path);
      if (read.kind !== "ok") {
        evidence = handleEvidenceOf(caller.workspace, cell.cellId, target.name, target.handle, undefined, cellRow2, undefined);
        failRebind(target, read.kind === "absent" ? "no-team-record" : "team-record-unreadable", read.kind === "absent" ? "the team record " + JSON.stringify(path) + " does not exist" : read.detail, evidence);
        continue;
      }
      const snapshot = read.snapshot;
      const record = snapshot.record;
      const recordAt = recordWriteInstantOf(snapshot, path);
      const members2 = Array.isArray(record.members) ? record.members.filter((row) => typeof row === "object" && row !== null) : undefined;
      if (members2 === undefined) {
        evidence = handleEvidenceOf(caller.workspace, cell.cellId, target.name, target.handle, undefined, cellRow2, undefined);
        failRebind(target, "team-record", "the team record for " + JSON.stringify(teamId) + " carries no readable member roster", evidence);
        continue;
      }
      const seat = members2.findIndex((row) => row.name === target.name || row.id === target.name);
      if (seat < 0) {
        evidence = handleEvidenceOf(caller.workspace, cell.cellId, target.name, target.handle, undefined, cellRow2, undefined);
        failRebind(target, "team-member", "team " + JSON.stringify(teamId) + " names no member " + JSON.stringify(target.name) + ", so there is no TEAM row to re-point", evidence);
        continue;
      }
      teamSeat = members2[seat];
      previousSessionId = typeof teamSeat.executorRef === "string" ? String(teamSeat.executorRef) : "";
      previousSessionIdLiveness = handleLivenessOf(previousSessionId);
      evidence = handleEvidenceOf(caller.workspace, cell.cellId, target.name, target.handle, teamSeat, cellRow2, recordAt);
      if (evidence.supersededBy !== undefined) {
        const newer = evidence.supersededBy;
        const recordHandle = previousSessionId !== "" ? previousSessionId : String(cellRow2?.sessionId ?? (cellRow2?.executorRef ?? ""));
        const recordClaim = recordHandle === "" ? "neither current TEAM/CELL row names a handle" : "the record currently names " + JSON.stringify(recordHandle);
        const latestClaim = "the journal's last hand-over `" + newer.event + "`" + (newer.at === undefined ? "" : " at " + newer.at) + " named " + JSON.stringify(newer.handle);
        failRebind(target, "handle-superseded", "handle " + JSON.stringify(target.handle) + " is named only by an OLDER hand-over row; " + recordClaim + "; " + latestClaim + "; reconcile the two records before re-pointing — this verb refuses to move a seat backwards", evidence, seatStateOf());
        continue;
      }
      if (!evidence.evidenced) {
        const latestNote = evidence.latest === undefined ? "the journal carries no hand-over row for it" : "the journal's last hand-over is `" + evidence.latest.event + "` naming " + JSON.stringify(evidence.latest.handle);
        const olderNote = evidence.journalHandoverOlder === true ? " (the record's own write postdates that row, so the RECORD wins)" : "";
        failRebind(target, "handle-unevidenced", "no CURRENT record of this seat names handle " + JSON.stringify(target.handle) + " (the TEAM row's executorRef is " + JSON.stringify(previousSessionId) + ", the CELL row names " + JSON.stringify(String(cellRow2?.sessionId ?? "")) + ", and " + latestNote + olderNote + "), so this verb refuses to bind a handle nothing here vouches for", evidence, seatStateOf());
        continue;
      }
      const liveness = handleLivenessOf(target.handle);
      const displacedExecutorRef = previousSessionId !== "" && previousSessionId !== target.handle ? previousSessionId : undefined;
      const displacedUnproven = displacedExecutorRef === undefined ? false : previousSessionIdLiveness !== "live";
      const previousTaskRows = Array.isArray(record.tasks) ? record.tasks : undefined;
      const seatOwners = new Set([target.name]);
      for (const identity of [teamSeat.name, teamSeat.id]) {
        if (typeof identity === "string" && identity !== "")
          seatOwners.add(identity);
      }
      let tasksRebound = 0;
      const tasksNeedingRelease = [];
      const reboundTasks = previousTaskRows === undefined || previousSessionId === "" || previousSessionId === target.handle ? record.tasks : previousTaskRows.map((task) => {
        if (typeof task !== "object" || task === null)
          return task;
        const row = task;
        const owner = String(row.owner ?? "");
        if (owner !== previousSessionId && !seatOwners.has(owner))
          return task;
        const status = String(row.status ?? "");
        if (status === "completed" || status === "failed" || status === "cancelled")
          return task;
        const taskId = String(row.id ?? "");
        if (status === "claimed" || status === "in_progress") {
          tasksNeedingRelease.push({ taskId, status, release: 'agent_teams_task {action:"release", task_id:' + JSON.stringify(taskId) + "}" });
          return task;
        }
        tasksRebound += 1;
        return { ...row, owner: target.handle, revision: (typeof row.revision === "number" ? row.revision : 0) + 1, updatedAt: now.toISOString() };
      });
      const reboundSeat = { ...teamSeat, executorRef: target.handle, mode: teamSeat.mode === "checkpoint" || teamSeat.mode === undefined ? "member" : teamSeat.mode };
      const next = { ...record, members: members2.map((row, index) => index === seat ? reboundSeat : row), tasks: reboundTasks };
      const moved = concurrentWriteOf(path, snapshot);
      if (moved !== undefined) {
        failRebind(target, "team-record-changed", "the team record " + JSON.stringify(path) + " changed while this rebind was building its write (" + moved + "), so it refuses to overwrite the other writer", evidence, seatStateOf());
        continue;
      }
      try {
        atomicWriteText(path, JSON.stringify(next, null, 2) + `
`);
      } catch (error) {
        failRebind(target, "write-failed", "writing " + path + " failed (" + errorText4(error) + ")", evidence, seatStateOf());
        continue;
      }
      let after;
      try {
        after = recordOf3(caller.workspace, teamId);
        if (after === undefined) {
          const again = readTeamRecordSnapshot(path);
          after = again.kind === "ok" ? again.snapshot.record : undefined;
        }
      } catch {
        after = undefined;
      }
      const afterSeat = seatRowOf(after, target.name);
      if (afterSeat?.executorRef !== target.handle) {
        failRebind(target, "team-record-verify", "the record was written but its re-read answers " + JSON.stringify(String(afterSeat?.executorRef ?? "")) + " instead of " + JSON.stringify(target.handle), evidence, seatStateOf());
        continue;
      }
      if (cellRow2 !== undefined)
        mirroredRows.set(target.key, { ...cellRow2, sessionId: target.handle, executorRef: target.handle, mode: "member", handoffReady: false });
      landed.push({ name: target.name, previousSessionId, previousSessionIdLiveness, handle: target.handle, namedBy: evidence.namedBy, liveness, tasksRebound, tasksNeedingRelease, ...evidence.handleRecordCurrent === true ? { handleRecordCurrent: true } : {}, ...evidence.journalHandoverOlder === true ? { journalHandoverOlder: true } : {}, ...evidence.handleOrphanAdopted === true ? { handleOrphanAdopted: true } : {}, ...displacedExecutorRef === undefined ? {} : { displacedExecutorRef, displacedUnproven } });
      outcomes.push({ member: target.name, rebound: true, previousSessionId, previousSessionIdLiveness, handle: target.handle, namedBy: evidence.namedBy, plane: "bound", liveness, tasksRebound, ...tasksNeedingRelease.length === 0 ? {} : { tasksNeedingRelease }, ...evidence.handleRecordCurrent === true ? { handleRecordCurrent: true } : {}, ...evidence.journalHandoverOlder === true ? { journalHandoverOlder: true } : {}, ...evidence.handleOrphanAdopted === true ? { handleOrphanAdopted: true } : {}, ...displacedExecutorRef === undefined ? {} : { displacedExecutorRef, displacedUnproven } });
    }
    if (landed.length === 0)
      return { cell, outcomes };
    const fresh = readCell(caller.workspace, cell.cellId);
    const base = fresh.ok ? fresh.state : cell;
    const members = { ...base.members };
    for (const [key, mirrored] of mirroredRows)
      members[key] = mirrored;
    let cellRow = "mirrored";
    let written = base;
    try {
      written = writeCell(caller.workspace, { ...base, members });
    } catch (error) {
      cellRow = "failed: " + (error instanceof Error ? error.message : String(error));
    }
    for (const entry of landed) {
      appendJournal(caller.workspace, cell.cellId, {
        event: "member-rebound",
        member: entry.name,
        by: "captain",
        previousSessionId: entry.previousSessionId,
        previousSessionIdLiveness: entry.previousSessionIdLiveness,
        handle: entry.handle,
        namedBy: entry.namedBy,
        ...entry.handleRecordCurrent === true ? { handleRecordCurrent: true } : {},
        ...entry.journalHandoverOlder === true ? { journalHandoverOlder: true } : {},
        tasksRebound: entry.tasksRebound,
        ...entry.tasksNeedingRelease.length === 0 ? {} : { tasksNeedingRelease: entry.tasksNeedingRelease },
        ...entry.handleOrphanAdopted === true ? { handleOrphanAdopted: true } : {},
        liveness: entry.liveness,
        plane: "bound",
        cellRow,
        ...entry.displacedExecutorRef === undefined ? {} : { displacedExecutorRef: entry.displacedExecutorRef, displacedUnproven: entry.displacedUnproven === true }
      }, now);
    }
    return {
      cell: written,
      outcomes: cellRow === "mirrored" ? outcomes : outcomes.map((outcome) => outcome.rebound === true ? { ...outcome, cellRow } : outcome)
    };
  };
  disposers.push(dsh.registerTool({
    name: "cellwork_dispatch",
    description: 'CAPTAIN only: one owner-only dispatch pass over the live board. A ready task is paired ONLY with its declared owner; a busy, absent, FENCED or failed owner is REPORTED and the task left pending — never substituted (a fenced member is never messaged). `reassign` hands named rows to another member FIRST: each row is claimed for that member through the board, journaled as `task-reassigned`, then delivered — the repair for a fenced owner. `rebind` RE-POINTS named seats to the handle their CURRENT record names (the journal only corroborates): it re-points `executorRef` (the TEAM row), mirrors that handle into the CELL row, AND hands over every NON-TERMINAL board row the OLD handle (or the seat\'s own name) owned — `tasksRebound` counts them, while a `claimed`/`in_progress` row is NOT force-reassigned and is reported in `tasksNeedingRelease` with the exact `agent_teams_task {action:"release"}` verb to run first; `unfence` alone never touches the handle, and `reassign` only moves board rows — a refused-rollback seat needs `rebind` (contract §3 A11). ORDER IS THE CONTRACT: `rebind` runs FIRST, and a combined call\'s `unfence` runs ONLY after EVERY `rebind` entry answered `rebound:true` AND its CELL mirror was confirmed; a failed rebind, or a mirror the record refused, leaves the fences CLOSED, executes no unfence, journals `dispatch-unfence-withheld` and answers `unfenceWithheld` whose sentence says `fence stayed closed` with the next step. The CURRENT TEAM/CELL row is authoritative: a handle either names is accepted and no journal row can veto it; the journal\'s recency decides only when NEITHER current row names a handle. THE ONE NARROW EXCEPTION IS A KEPT CHILD (CodeRabbit round 3, Major-2): a `checkpoint-unrecoverable` row carrying `orphanChild` + `reconcileRequired` is accepted even when BOTH current rows still name the old handle, because it is the only durable proof this seat started that child — it must still be the journal\'s LATEST hand-over and the record must not provably postdate it. A handle only an OLDER hand-over row names is refused `handle-superseded` with a reconcile sentence that states the record\'s current handle and the journal\'s last hand-over but NEVER chooses a direction for the operator; a record written after the last hand-over with no journal row of its own is accepted and marked `handleRecordCurrent:true`/`journalHandoverOlder:true` (the crash window). Every outcome reports `namedBy`; the displaced handle (`previousSessionId`) and its liveness are reported when the TEAM row is readable and omitted when the TEAM record is missing or unreadable. `unfence` clears named members\' compaction GIVE-UP fences AFTER `rebind` and BEFORE the pass — the repair for the other deadlock: a fenced row keeps `handoffReady:true`, so `cellwork_handoff` refuses it as STILL WAITING while only another SUCCESSFUL barrier could clear it, which a fenced member cannot start. THE CELL ROW\'S OWN `fenced:true` IS THE GIVE-UP FACT (the compaction barrier writes the fence on the CELL row and nowhere else): that row loses `fenced`/`fencedReason`, returns to `mode: member` with `handoffReady:false` (its `handoffs` count is unchanged), AND the TEAM seat is reopened through the plane\'s `unfence` seam when this composition exposes one — the plane\'s `mode:"checkpoint"` counts as a closed seat and that seam clears it too. The answer reports the plane\'s half honestly as `unfenced`, `absent` or `refused` and never claims the member was reopened when no seam exists. A TEAM row at `mode:"checkpoint"` with NO `fenced` flag is a PENDING compaction, not a give-up — UNLESS the CELL row carries the marker above, in which case the CELL marker decides; on its own that pending checkpoint answers `{member, unfenced:false, reason:"checkpoint-pending"}` and NEITHER record is written, because the barrier owns it. A barrier-owned checkpoint is NOT a dead end: the forced lever `unfence:[{member, force:true}]` reopens it only at a written bound (`barrierFailures` at `compactionRetries`, a `checkpointSince` older than `checkpointPendingMaxMs`, or the DEAD-RESEED shape — a reseeded `subcaptain` row whose recorded session the registry PROVES dead, `bound:"dead-session"`), and a plane half that ends `refused` carries `retry`, the exact `agent_teams_control {action:"unfence", member}` verb that re-drives it; the `unfence` parameter below spells out every bound. An explicit `fenced:true` recorded ONLY on the TEAM record is cleared through that seam while the CELL row is left untouched, and the outcome says which half was cleared. A member that is not fenced in either record answers `{member, unfenced:false, reason: not-fenced}` (never a silent success), and an unknown name refuses the whole call with the recorded members named. `unfence` and `reassign` may travel in ONE call and neither interferes with the other. Delivery goes through the team executor and is journaled.',
    parameters: {
      type: "object",
      properties: {
        reassign: {
          type: "array",
          description: "Rows to hand to another member BEFORE the pass: each is claimed for that member on the board, journaled, then delivered to it. Use it to repair the rows a fenced owner still holds.",
          items: {
            type: "object",
            properties: {
              task_id: { type: "string", description: "The board row to hand over (`T17`)." },
              owner: { type: "string", description: "The member that should own and receive the row." }
            },
            required: ["task_id", "owner"],
            additionalProperties: false
          }
        },
        rebind: {
          type: "array",
          description: "Re-point named seats to the handle their CURRENT record names — the journal only corroborates (the repair for a refused rollback, contract §3 A11). The `handle` is trimmed and must be the host-minted UUID form, and it must be a handle the CURRENT record names — the TEAM member row's `executorRef` or the CELL member row. The journal only corroborates: its recency decides only when NEITHER current row names a handle, and it can never veto a handle either row names (F1). A record written after the last hand-over with no journal row of its own is therefore accepted, marked `handleRecordCurrent:true`/`journalHandoverOlder:true`. A handle only an OLDER hand-over row names is refused per entry with `reason:\"handle-superseded\"` and a `supersededBy` naming the later row, because the journal is append-only and an old failure sentence can quote a child a later reseed replaced; its detail states what the record currently names and what the journal's last hand-over named, and NEVER advises which handle to pass; a handle nothing current names is refused as `handle-unevidenced` (the registry proves liveness, never ownership). Each entry writes the TEAM member row's `executorRef` (and `mode:\"member\"` from a checkpoint) through the record file with the same compare-and-set the reseed bind uses, verifies the write through `mpdTeams`, and MIRRORS the handle into the CELL row (`sessionId`, `executorRef`, `mode:\"member\"`, `handoffReady:false` — the handoff a reseed consumed is not pending). A concurrent commit inside the window refuses that entry (`reason:\"team-record-changed\"`) instead of overwriting it; a read-back that answers another handle reports `reason:\"team-record-verify\"` and says the TEAM write had already landed. Every outcome reports `namedBy` (`team`, `cell`, `journal:<event>`) and `previousSessionId`/`previousSessionIdLiveness`; a landed re-point also carries `displacedExecutorRef`/`displacedUnproven` when it overwrote a different handle (the same pair the reseed bind journals). It ALSO hands over every NON-TERMINAL board row the old handle (or the seat's own name) owned and reports `tasksRebound`; a `claimed`/`in_progress` row is NOT force-reassigned — it is left in place and listed in `tasksNeedingRelease` with the exact `agent_teams_task {action:\"release\"}` verb that must run first (terminal rows keep their owner). THE KEPT-CHILD EVIDENCE (CodeRabbit round 3, Major-2): when a refused/failed rollback kept the fresh child, its `checkpoint-unrecoverable` row (`orphanChild` + `reconcileRequired`) is accepted as the seat's latest hand-over EVEN IF both current rows still name the old handle — the record must not provably postdate that row, and an out-of-date orphan row is still refused. It does NOT clear a fence: `fenced`/`fencedReason` belong to `unfence`, so a seat that needs both names both in one call. `unfence` alone never re-points `executorRef`. Every failed entry is journaled as `member-rebind-failed` as well as reported.",
          items: {
            type: "object",
            properties: {
              member: { type: "string", description: "The seat's board name (or the cell record's key): the TEAM row it names is the one rewritten." },
              handle: { type: "string", description: "The host-minted session handle (8-4-4-4-12 hex UUID) a CURRENT record must name — the TEAM `executorRef` or the CELL row. The journal only corroborates: its latest hand-over decides only when NEITHER current row names a handle, and it never vetoes a handle either row names (F1) — EXCEPT a kept child's `checkpoint-unrecoverable` row (`orphanChild` + `reconcileRequired`), which is accepted even when both rows name the old handle because it is the only durable proof this seat started that child. Trimmed before use; anything else refuses the whole call. A handle only an OLDER hand-over row names is refused `handle-superseded` (the answer and journal name the later row), so a pasted historical handle can never pull the seat back to a replaced child. The answer's `liveness` reports `live` only when the identity registry answers for the requested handle, `unproven` when the registry answers nothing, and `unknown` when this composition has no registry; `previousSessionIdLiveness` does the same for the handle the re-point would displace — the verb binds the identity, it never claims a child is alive." }
            },
            required: ["member", "handle"],
            additionalProperties: false
          }
        },
        unfence: {
          type: "array",
          description: 'Member names whose compaction GIVE-UP fence this call CLEARS before the pass (captain-only, like the verb). The CELL row\'s own `fenced:true` is the give-up fact: that row loses `fenced`/`fencedReason`, returns to `mode: member` with `handoffReady:false`, and keeps its `handoffs` count, while the TEAM seat is reopened through the plane\'s `unfence` seam when this composition exposes one (the plane\'s `mode:"checkpoint"` is a closed spelling and that seam clears it too). A give-up fence recorded ONLY on the TEAM record (an explicit `fenced:true`) is cleared there while the CELL row is left untouched. A TEAM row at `mode:"checkpoint"` with no `fenced` marker is barrier-owned and, on its own, answers `reason:"checkpoint-pending"` and writes nothing — the CELL marker above outranks it. A member that is not fenced in either record is reported as not-fenced, never as a silent success; a name that matches no single member (unknown, or ambiguous once normalized) refuses the whole call. `{member, force:true}` is the LAST RESORT for a seat the barrier can no longer run for: it reopens a BARRIER-OWNED checkpoint (the CELL row\'s own `mode`/`handoffReady` or the TEAM row\'s `mode:"checkpoint"`) ONLY when the recorded session is not a live agent AND a written bound is reached — `barrierFailures` at `compactionRetries`, or a `checkpointSince` older than `checkpointPendingMaxMs` (15 minutes). A bare `force` is never a licence: a live seat, a fresh window, zero failures and a missing timestamp all write NOTHING. THE DEAD-RESEED SEAT IS COVERED BY THE SAME PREDICATE (R5.2): a reseeded row (`mode:"subcaptain"`, `handoffReady:false`, a `checkpointSince`) whose recorded session the registry PROVES dead is answer `checkpoint-pending` unforced and force-clearable with `bound:"dead-session"` — the clock bound is never reached by a seat no live agent can drive. A plane half that answers `refused` names the exact retry verb (`agent_teams_control {action:"unfence", member}`) in the answer AND in the journal row, so a refusal is never a dead end. The journal row is `member-unfenced-forced` (`by:"captain"`, the bound as `reason`, `pendingMs`, `barrierFailures`, `sessionId`, `liveness`, `plane`), the answer adds `alive`/`sessionId`, and the seat is reopened for REASSIGNMENT, NOT for work — its context was never compacted. May travel with `reassign`.',
          items: {
            oneOf: [
              { type: "string" },
              {
                type: "object",
                properties: {
                  member: { type: "string", description: "The member whose barrier-owned checkpoint this call reopens." },
                  force: { type: "boolean", description: "Ask for the BOUNDED FORCED lever: a barrier-owned `checkpoint` reopen is allowed ONLY when the recorded session is not live AND a written bound is reached (the barrier's retry budget, or a window older than `checkpointPendingMaxMs`). A bare force on a live seat, a fresh window or a seat with no recorded bound writes NOTHING." }
                },
                required: ["member"],
                additionalProperties: false
              }
            ]
          }
        }
      },
      additionalProperties: false
    },
    output: {
      schema: {
        type: "object",
        properties: {
          ok: { type: "boolean" },
          error: { type: "string" },
          pairs: { type: "array", items: { type: "object" } },
          skipped: { type: "array", items: { type: "object" } },
          reassigned: { type: "array", items: { type: "object" }, description: "One entry per readable `reassign` pair: whether the board claim landed and whether the message was delivered." },
          reassignInvalid: { type: "array", items: { type: "string" }, description: "One sentence per `reassign` entry this call refused to read." },
          rebound: { type: "array", items: { type: "object" }, description: 'One entry per distinct `rebind` seat. Success: `{member, rebound:true, previousSessionId?, previousSessionIdLiveness?, handle, namedBy, plane:"bound", liveness}` (the `previousSessionId`/`previousSessionIdLiveness` pair is present only when the TEAM row was readable) (plus `handleRecordCurrent:true` and, when the record provably postdates the journal row, `journalHandoverOlder:true`) after the TEAM row was re-pointed and the CELL row mirrored (a failed CELL mirror adds `cellRow`; a different overwritten handle adds `displacedExecutorRef`/`displacedUnproven`; `tasksRebound` counts the non-terminal board rows handed over; `tasksNeedingRelease:[{taskId,status,release}]` names the live rows that need the quoted `release` verb first; `handleOrphanAdopted:true` marks the kept-child evidence). `namedBy` is the surface(s) that proved the handle (`team`, `cell`, `journal:<event>`); `liveness` is the identity registry\'s answer for the requested handle and `previousSessionIdLiveness` the same three-state answer (`live`/`unproven`/`unknown`) for the displaced handle — neither is ever upgraded to a claim. Failure: `{member, rebound:false, reason, detail, namedBy, ...}` — `reason` is `no-team-record`, `team-record-unreadable`, `team-record`, `team-member`, `handle-unevidenced` (nothing in this seat\'s CURRENT trail names the requested handle), `handle-superseded` (only an OLDER hand-over row named it; `supersededBy:{event, handle, at?}` names the later row, and `detail` states both records without advising a direction), `team-record-changed` (a concurrent writer\'s document was refused, never overwritten), `write-failed` or `team-record-verify` (the write could not be read back). Every failure is also journaled as `member-rebind-failed`, and an argument-level refusal records the requested `handle` (bounded, with `handleTruncated` when cut).' },
          unfenced: { type: "array", items: { type: "object" }, description: 'One entry per distinct `unfence` member (duplicates collapse to one): `{member, unfenced:true, plane, planeReason?}` for a cleared CELL give-up fence (the CELL row\'s `fenced:true`, whatever the TEAM row says), `{member, unfenced:false, reason:"not-fenced"}` when neither record reports a marker, `{member, unfenced:false, reason:"checkpoint-pending", detail}` only when the CELL row carries no `fenced:true` AND the TEAM row is at `mode:"checkpoint"` with no `fenced` flag (the compaction barrier owns it, nothing was written), and `{member, unfenced, cellRow:"untouched", plane, planeReason?}` when an explicit TEAM-only fence was cleared while the CELL row was left untouched. `plane` is `unfenced` (the TEAM seat was reopened through the seam), `absent` (this composition exposes no `unfence` seam, so no reopen is claimed) or `refused` (with the plane\'s own sentence in `planeReason`). A FORCED clear answers `{member, unfenced:true, forced:true, alive:false, liveness:"dead"|"unknown", sessionId, bound:"retry-budget"|"stale", pendingMs?, plane, planeReason?}`, and a forced request that is refused writes nothing and answers `reason:"live-session"` or `reason:"force-not-eligible"` with a `detail` sentence. The dead-reseed seat (a reseeded `subcaptain` row whose recorded session the registry PROVES dead) is held by the SAME predicate and its forced clear names `bound:"dead-session"`. Any outcome whose plane half ended `refused` ALSO carries `retry`: the exact Lead-only verb (`agent_teams_control {action:"unfence", member}`) that re-drives the seam, echoed in the render and in the journal row.' },
          unfenceWithheld: { type: "object", description: 'Present ONLY when this call named both `rebind` and `unfence` and the unfence was withheld: every `rebind` entry must answer `rebound:true` with its CELL mirror confirmed before any fence is cleared. `{reason: "rebind-failed"|"cell-mirror-unconfirmed", members, failed:[{member, reason, cellRow?}], detail, next}`; `detail` says `fence stayed closed` and `next` names the re-run. The same call journals `dispatch-unfence-withheld`, and no `unfenced` entry is produced.' },
          refused: { type: "string" },
          seats: {
            type: "object",
            description: "The seat projection after this pass (§4.2): `execution` seats (planning excluded), `planning` seats, the two caps (`cap` = cellwork.seats.max, `capPerRole`), and how many seats this pass grew or reused.",
            properties: {
              execution: { type: "number" },
              planning: { type: "number" },
              cap: { type: "number" },
              capPerRole: { type: "number" },
              grown: { type: "number" },
              reused: { type: "number" }
            }
          },
          grownSeats: { type: "array", items: { type: "object" }, description: "One entry per seat this pass raised or adopted: `{name, role, taskId, rosterRole, reason}`. `rosterRole` is the `role` the live member record actually carries after the append (§7.1b); empty means the append arm dropped it." },
          seatWarnings: { type: "array", items: { type: "string" }, description: "Non-fatal seat observations, e.g. a freshly grown seat whose member record carries no `role` (§7.1b)." }
        },
        required: ["ok"]
      },
      render: (_args, value) => {
        const result = typeof value === "object" && value !== null ? value : {};
        const unfenced = Array.isArray(result.unfenced) ? result.unfenced : [];
        const retryOf = (row) => typeof row.retry === "string" && row.retry !== "" ? " · the plane half still needs: " + row.retry : "";
        const lines = unfenced.map((row) => row.forced === true ? "unfence " + String(row.member) + " (FORCED, " + String(row.reason ?? row.bound ?? "bound reached") + "): reopened for reassignment, not for work — the barrier never reopened this seat (" + (row.plane === "unfenced" ? "the TEAM row was reopened through the plane" : row.plane === "absent" ? "this composition exposes no mpdTeamActions.unfence seam, so the TEAM row may still be closed" : "the TEAM row was NOT cleared: " + String(row.planeReason ?? "the team plane refused the unfence")) + ")" : row.reason === "live-session" || row.reason === "force-not-eligible" ? "unfence " + String(row.member) + ": NOT cleared (" + String(row.reason) + ") — " + String(row.detail ?? "") : row.cellRow === "untouched" ? "unfence " + String(row.member) + ": the CELL row carried no fence marker, so it was left untouched — " + (row.plane === "unfenced" ? "the TEAM row was unfenced through the plane" : row.plane === "absent" ? "the TEAM record reports the seat fenced, but this composition exposes no mpdTeamActions.unfence seam, so the TEAM row is STILL fenced" : "the TEAM row was NOT cleared: " + String(row.planeReason ?? "the team plane refused the unfence")) : "unfence " + String(row.member) + ": " + (row.unfenced !== true ? row.reason === "checkpoint-pending" ? row.suspect === true ? "DEAD-RESEED — no barrier will run for this seat again and no live agent is left, so nothing was cleared; the FORCED lever cellwork_dispatch {unfence:[{member:" + JSON.stringify(String(row.member)) + ", force:true}]} reopens it for reassignment" : "checkpoint pending — the compaction barrier owns this seat, so nothing was cleared in either record" : "not fenced — nothing was written" : row.plane === "absent" ? "cell row cleared — this composition exposes no mpdTeamActions.unfence seam, so the TEAM seat was NOT reopened (it stays closed until the barrier or the plane reopens it)" : row.plane === "refused" ? "cell row cleared, but the TEAM seat was NOT reopened: " + String(row.planeReason ?? "the team plane refused the unfence") : "cell row cleared and the TEAM seat reopened through the plane"));
        const clears = lines.map((line, index) => line + retryOf(unfenced[index]));
        const withheld = typeof result.unfenceWithheld === "object" && result.unfenceWithheld !== null ? result.unfenceWithheld : undefined;
        const withheldLines = withheld === undefined ? [] : ["unfence WITHHELD — " + String(withheld.detail ?? "fence stayed closed") + (typeof withheld.next === "string" ? " · next: " + withheld.next : "")];
        const reboundRows = Array.isArray(result.rebound) ? result.rebound : [];
        const evidenceOf = (row) => Array.isArray(row.namedBy) && row.namedBy.length > 0 ? row.namedBy.map((entry) => String(entry)).join("+") : "no surface named it";
        const boardClausesOf = (row) => {
          const handed = typeof row.tasksRebound === "number" ? row.tasksRebound : 0;
          const needing = Array.isArray(row.tasksNeedingRelease) ? row.tasksNeedingRelease : [];
          const ids = needing.map((entry) => String(entry.taskId ?? "")).filter((id) => id !== "");
          return (handed > 0 ? "; board: " + String(handed) + " row(s) handed over" : "") + (ids.length > 0 ? "; " + String(ids.length) + " row(s) still need release: " + ids.join(", ") + ' — run agent_teams_task {action:"release", task_id} first' : "") + (row.handleOrphanAdopted === true ? "; handle adopted from the orphan evidence row" : "");
        };
        const rebounds = reboundRows.map((row) => row.rebound === true ? "rebind " + String(row.member) + ": executorRef " + JSON.stringify(String(row.previousSessionId ?? "")) + " -> " + JSON.stringify(String(row.handle)) + " (evidence: " + evidenceOf(row) + (typeof row.displacedExecutorRef === "string" ? "; displaced " + JSON.stringify(row.displacedExecutorRef) + " liveness: " + String(row.previousSessionIdLiveness ?? "unknown") : "") + "; new handle liveness: " + String(row.liveness ?? "unknown") + (row.handleRecordCurrent === true ? "; record-current" : "") + (row.journalHandoverOlder === true ? "; journal hand-over older" : "") + (row.cellRow === undefined ? "" : "; CELL row " + String(row.cellRow)) + " — the identity registry's answer, not a claim)" + boardClausesOf(row) : "rebind " + String(row.member) + ": NOT re-pointed (" + String(row.reason ?? "unknown") + ") — " + String(row.detail ?? "no detail was reported") + (typeof row.supersededBy === "object" && row.supersededBy !== null ? " [the journal's last hand-over journal:" + String(row.supersededBy.event) + " named " + JSON.stringify(String(row.supersededBy.handle ?? "")) + "; reconcile before re-pointing]" : "") + " [named by: " + evidenceOf(row) + (row.previousSessionId === undefined ? "" : "; current handle " + JSON.stringify(String(row.previousSessionId)) + " liveness: " + String(row.previousSessionIdLiveness ?? "unknown")) + "]");
        if (result.ok === false)
          return render(["cellwork_dispatch refused: " + String(result.error ?? "unknown refusal"), ...rebounds, ...clears, ...withheldLines].join(`
`));
        const pairs = Array.isArray(result.pairs) ? result.pairs : [];
        const skipped = Array.isArray(result.skipped) ? result.skipped : [];
        const reassigned = Array.isArray(result.reassigned) ? result.reassigned : [];
        const invalid = Array.isArray(result.reassignInvalid) ? result.reassignInvalid.map((entry) => String(entry)) : [];
        const handovers = reassigned.map((row) => "reassign " + String(row.taskId) + " -> " + String(row.owner) + ": " + (row.delivered === true ? "claimed on the board and delivered" : row.claimed === true ? "CLAIMED, delivery failed: " + String(row.reason ?? "unknown") : "not claimed: " + String(row.reason ?? "unknown")));
        if (typeof result.refused === "string")
          return render([...rebounds, ...clears, ...withheldLines, ...handovers, ...invalid, "cellwork_dispatch refused: " + result.refused].join(`
`));
        const grown = Array.isArray(result.grownSeats) ? result.grownSeats : [];
        const seatLines = grown.length === 0 ? [] : ["grew " + String(grown.length) + " seat(s): " + grown.map((row) => String(row.name) + " (" + String(row.role) + ")" + (String(row.rosterRole ?? "") === "" ? " [the member record carries NO role — §7.1b]" : "") + " for " + String(row.taskId)).join(", ")];
        const seatWarnings = Array.isArray(result.seatWarnings) ? result.seatWarnings.map((row) => String(row)) : [];
        return render([...rebounds, ...clears, ...withheldLines, ...handovers, ...invalid, ...seatLines, ...seatWarnings, ...pairs.length === 0 ? ["nothing else dispatched" + (skipped.length === 0 ? "" : " (" + skipped.map((row) => String(row.subject) + ": " + String(row.reason)).join("; ") + ")")] : [...pairs.map((row) => String(row.subject) + " -> " + String(row.memberName)), ...skipped.length === 0 ? [] : ["reported: " + skipped.length]]].join(`
`));
      }
    },
    execute: async (args, exec) => {
      const caller = callerFor(exec);
      if (caller.refusal !== null)
        return { ok: false, error: refusalText2(caller.refusal), path: caller.refusal.path };
      const refused = captainOnly(caller, "cellwork_dispatch");
      if (refused !== undefined)
        return refused;
      const cell = caller.cell;
      if (cell.phase === "stopped")
        return { ok: false, error: "cellwork_dispatch: cell " + cell.cellId + " is stopped and archived" };
      const rawUnfence = readArgs2(args)["unfence"];
      if (rawUnfence !== undefined && !Array.isArray(rawUnfence))
        return { ok: false, error: "cellwork_dispatch: `unfence` must be an array of member names, or of `{member, force}` objects for the bounded forced lever" };
      const unfenceRequests = [];
      for (const entry of rawUnfence ?? []) {
        if (typeof entry === "string") {
          unfenceRequests.push({ name: entry.trim(), force: false });
          continue;
        }
        if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
          return { ok: false, error: "cellwork_dispatch: every `unfence` entry must be a member name, or an object `{member, force}`" };
        }
        const shaped = entry;
        if (typeof shaped.member !== "string" || shaped.member.trim() === "") {
          return { ok: false, error: "cellwork_dispatch: a `{member, force}` entry must name a non-empty `member`" };
        }
        if (shaped.force !== undefined && typeof shaped.force !== "boolean") {
          return { ok: false, error: "cellwork_dispatch: `force` must be a boolean when it is present" };
        }
        unfenceRequests.push({ name: shaped.member.trim(), force: shaped.force === true });
      }
      if (unfenceRequests.some((request) => request.name === ""))
        return { ok: false, error: "cellwork_dispatch: every `unfence` entry must be a non-empty member name" };
      const unfenceTargets = [];
      const seenTargets = new Set;
      for (const request of unfenceRequests) {
        const name = request.name;
        const resolved = resolveMemberName(cell.members, name);
        if (resolved === undefined) {
          const recorded = Object.keys(cell.members);
          return { ok: false, error: "cellwork_dispatch: " + JSON.stringify(name) + " is not a member of cell " + cell.cellId + " (members: " + (recorded.length === 0 ? "none recorded" : recorded.join(", ")) + ")" };
        }
        if (seenTargets.has(resolved.key))
          continue;
        seenTargets.add(resolved.key);
        unfenceTargets.push({ key: resolved.key, name: resolved.member.name, force: request.force });
      }
      const rebindRefusedAt = new Date;
      const requestedHandleText = (value) => {
        if (value === undefined)
          return;
        let text2;
        if (typeof value === "string")
          text2 = value;
        else {
          try {
            text2 = JSON.stringify(value) ?? String(value);
          } catch {
            text2 = String(value);
          }
        }
        return text2.length <= 120 ? { text: text2, truncated: false } : { text: text2.slice(0, 117) + "...", truncated: true };
      };
      const rejectRebind = (name, reason, detail, requested) => {
        const requestedHandle = requestedHandleText(requested);
        appendJournal(caller.workspace, cell.cellId, {
          event: "member-rebind-failed",
          member: name,
          by: "captain",
          reason,
          detail,
          namedBy: [],
          ...requestedHandle === undefined ? {} : { handle: requestedHandle.text, ...requestedHandle.truncated ? { handleTruncated: true } : {} }
        }, rebindRefusedAt);
        return { ok: false, error: detail };
      };
      const rawRebind = readArgs2(args)["rebind"];
      if (rawRebind !== undefined && !Array.isArray(rawRebind))
        return rejectRebind("", "invalid-argument", "cellwork_dispatch: `rebind` must be an array of `{member, handle}` objects");
      const rebindRequests = [];
      for (const entry of rawRebind ?? []) {
        if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
          return rejectRebind("", "invalid-argument", "cellwork_dispatch: every `rebind` entry must be an object `{member, handle}`");
        }
        const shaped = entry;
        const memberSpelling = typeof shaped.member === "string" ? shaped.member.trim() : "";
        if (typeof shaped.member !== "string" || memberSpelling === "") {
          return rejectRebind("", "invalid-argument", "cellwork_dispatch: a `{member, handle}` entry must name a non-empty `member`", shaped.handle);
        }
        const handle = typeof shaped.handle === "string" ? shaped.handle.trim() : "";
        if (handle === "") {
          return rejectRebind(memberSpelling, "invalid-handle", "cellwork_dispatch: a `{member, handle}` entry must name a non-empty `handle`", shaped.handle);
        }
        if (!SESSION_HANDLE_SHAPE.test(handle)) {
          return rejectRebind(memberSpelling, "invalid-handle", "cellwork_dispatch: handle " + JSON.stringify(shaped.handle) + " is not the host-minted session form (8-4-4-4-12 hex UUID), so the whole call is refused and no seat is half-repaired", shaped.handle);
        }
        rebindRequests.push({ name: memberSpelling, handle });
      }
      const rebindTargets = [];
      const seenRebinds = new Map;
      for (const request of rebindRequests) {
        const resolved = resolveMemberName(cell.members, request.name);
        if (resolved === undefined) {
          const recorded = Object.keys(cell.members);
          return rejectRebind(request.name, "unknown-member", "cellwork_dispatch: " + JSON.stringify(request.name) + " is not a member of cell " + cell.cellId + " (members: " + (recorded.length === 0 ? "none recorded" : recorded.join(", ")) + ")", request.handle);
        }
        const previousHandle = seenRebinds.get(resolved.key);
        if (previousHandle !== undefined) {
          if (previousHandle !== request.handle)
            return rejectRebind(resolved.member.name, "ambiguous-member", "cellwork_dispatch: member " + JSON.stringify(resolved.member.name) + " is named twice in `rebind` with two different handles — one seat names ONE child", request.handle);
          continue;
        }
        seenRebinds.set(resolved.key, request.handle);
        rebindTargets.push({ key: resolved.key, name: resolved.member.name, handle: request.handle });
      }
      const plane = actions();
      if (plane?.dispatch === undefined)
        return { ok: false, error: "cellwork_dispatch: this composition exposes no mpdTeamActions service, so the team plane cannot be asked to pair rows" };
      const now = new Date;
      const board = boardOf(caller.workspace, cell);
      const boardCell = board.teamId === "" || board.teamId === cell.teamId ? cell : { ...cell, teamId: board.teamId };
      const resolvedTeamId = board.teamId === "" ? boardCell.teamId : board.teamId;
      const rebound = rebindTargets.length === 0 ? { cell: boardCell, outcomes: [] } : rebindSeats(caller, boardCell, resolvedTeamId, rebindTargets, now);
      const reboundOutcomes = rebound.outcomes;
      let current = rebound.cell.teamId === resolvedTeamId ? rebound.cell : { ...rebound.cell, teamId: resolvedTeamId };
      const rebindFailures = reboundOutcomes.filter((outcome) => outcome.rebound !== true);
      const mirrorFailures = reboundOutcomes.filter((outcome) => outcome.rebound === true && outcome.cellRow !== undefined);
      const unfenceWithheld = unfenceTargets.length === 0 || rebindFailures.length === 0 && mirrorFailures.length === 0 ? undefined : {
        reason: rebindFailures.length > 0 ? "rebind-failed" : "cell-mirror-unconfirmed",
        members: unfenceTargets.map((target) => target.name),
        failed: [...rebindFailures, ...mirrorFailures].map((outcome) => ({
          member: outcome.member,
          reason: String(outcome.reason ?? "cell-mirror-unconfirmed"),
          ...outcome.cellRow === undefined ? {} : { cellRow: String(outcome.cellRow) }
        })),
        detail: "fence stayed closed: the `unfence` half of this call did not run because " + (rebindFailures.length > 0 ? String(rebindFailures.length) + " `rebind` entr" + (rebindFailures.length === 1 ? "y" : "ies") + " did not re-point the seat (" + rebindFailures.map((outcome) => String(outcome.member) + ": " + String(outcome.reason ?? "unknown")).join("; ") + ")" : "the CELL mirror of " + String(mirrorFailures.length) + " re-pointed seat(s) was not confirmed") + ", so every fence named by this call is still closed",
        next: "repair what the `rebind` reported, then re-run cellwork_dispatch {rebind:[…], unfence:[…]}: the unfence runs only when every entry answers rebound:true and no cellRow failure is reported"
      };
      if (unfenceWithheld !== undefined) {
        appendJournal(caller.workspace, cell.cellId, {
          event: "dispatch-unfence-withheld",
          by: "captain",
          reason: unfenceWithheld.reason,
          members: unfenceWithheld.members,
          failed: unfenceWithheld.failed,
          detail: unfenceWithheld.detail,
          next: unfenceWithheld.next
        }, now);
      }
      const applied = unfenceWithheld !== undefined || unfenceTargets.length === 0 ? { cell: current, outcomes: [] } : await unfenceSeats(caller, current, unfenceTargets, now);
      const unfenced = applied.outcomes;
      current = applied.cell.teamId === resolvedTeamId ? applied.cell : { ...applied.cell, teamId: resolvedTeamId };
      let fixedRoster;
      try {
        fixedRoster = fixedRosterOf(deps.ctx, dsh.workspaceRoot(exec), caller.sessionId);
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
      const rawReassign = readArgs2(args)["reassign"];
      const growth = await growExecutionSeats({
        dsh,
        workspace: caller.workspace,
        cell: current,
        config,
        captainAgent: exec.agent,
        record: board.record,
        refreshRecord: () => recordOf3(caller.workspace, board.teamId),
        rosterRoles: rosterRoles(),
        personaFor: rosterPersona,
        excludeTaskIds: reassignedTaskIds(rawReassign),
        ...fixedRoster === undefined ? {} : { fixedRoster },
        now
      });
      if (Object.keys(growth.members).length > 0) {
        const settled = readCell(caller.workspace, current.cellId);
        if (!settled.ok)
          return { ok: false, error: "cellwork_dispatch: could not re-read " + settled.path + " after seat growth (" + settled.detail + ") — no grown seat was written and no row was paired; retry the pass once the record is readable" };
        current = writeCell(caller.workspace, { ...settled.state, members: { ...settled.state.members, ...growth.members } });
      }
      const reassignArg = growth.reassign.length === 0 ? rawReassign : rawReassign === undefined || !Array.isArray(rawReassign) ? growth.reassign : [...rawReassign, ...growth.reassign];
      const reply = await plane.dispatch({
        sessionId: caller.sessionId,
        mode: "owner-only",
        ...reassignArg === undefined ? {} : { reassign: reassignArg }
      });
      if (reply?.ok === false)
        return { ok: false, error: String(reply.error ?? "the team plane refused the pass"), ...unfenced.length === 0 ? {} : { unfenced }, ...reboundOutcomes.length === 0 ? {} : { rebound: reboundOutcomes }, ...unfenceWithheld === undefined ? {} : { unfenceWithheld } };
      const pairs = Array.isArray(reply.pairs) ? reply.pairs : [];
      const reassigned = Array.isArray(reply.reassigned) ? reply.reassigned : [];
      const skipped = Array.isArray(reply.skipped) ? reply.skipped.map((row) => row.reason === "cancelled" ? { ...row, reason: "CANCELLED — the row is terminal on the board, so no pass may pair it" } : row).filter((row) => row.reason !== "already completed" && !String(row.reason).startsWith("not ready (status ")) : [];
      const growthReason = new Map(growth.refused.map((row) => [row.taskId, row.reason]));
      const skippedWithSeats = skipped.map((row) => {
        const reason = growthReason.get(String(row.taskId));
        return reason === undefined ? row : { ...row, reason };
      });
      const abandoned = new Set(Object.values(current.cancelledTasks ?? {}).filter((id) => id !== ""));
      for (const taskId of abandoned) {
        if (skippedWithSeats.some((row) => String(row.taskId) === taskId))
          continue;
        skippedWithSeats.push({ taskId, subject: "", reason: "CANCELLED — this cell's record abandoned the row, so no pass may pair it" });
      }
      if (reassigned.length > 0) {
        appendJournal(caller.workspace, cell.cellId, { event: "dispatch-reassign", claimed: reassigned.filter((row) => row.claimed === true).length, delivered: reassigned.filter((row) => row.delivered === true).length, rejected: reassigned.filter((row) => row.claimed !== true).length }, now);
      }
      appendJournal(caller.workspace, cell.cellId, { event: "dispatch-pass", pairs: pairs.length, skipped: skippedWithSeats.length, grown: growth.grown.length, ...board.teamId === "" ? {} : { teamId: board.teamId } }, now);
      const seatProjection = seatProjectionOf({ members: { ...current.members, ...growth.members } }, config);
      return {
        ok: true,
        pairs,
        skipped: skippedWithSeats,
        ...unfenced.length === 0 ? {} : { unfenced },
        ...reboundOutcomes.length === 0 ? {} : { rebound: reboundOutcomes },
        ...unfenceWithheld === undefined ? {} : { unfenceWithheld },
        ...reassigned.length === 0 ? {} : { reassigned },
        seats: {
          execution: seatProjection.execution,
          planning: seatProjection.planning,
          cap: growth.caps.total,
          capPerRole: growth.caps.perRole,
          grown: growth.grown.length,
          reused: growth.reused.length
        },
        ...growth.grown.length === 0 ? {} : { grownSeats: growth.grown },
        ...growth.warnings.length === 0 ? {} : { seatWarnings: growth.warnings }
      };
    }
  }));
  disposers.push(dsh.registerTool({
    name: "cellwork_supervise",
    description: "CAPTAIN only: one READ-ONLY sweep of the cell — every member's mode / handoff state / live context ratio, the pending board tasks, the stale-split flags, the CLOSED seats together with the open rows they own, and the unread mail (including rows whose wake-up never went out). CLOSED SEATS COME IN THREE KINDS and the sweep names which, because only TWO of them are the captain's to repair: a GIVE-UP fence (an explicit `fenced:true` on EITHER record) gets the two levers — `reassign` its open rows with `cellwork_dispatch {reassign:[...]}`, and clear the fence with `cellwork_dispatch {unfence:[...]}`; a BARRIER-OWNED seat (the TEAM/CELL row at `mode:\"checkpoint\"` with NO `fenced` marker, the window every handoff opens) is reported with `barrierOwned`, `forceEligible` and `pendingMs` — the compaction barrier OWES that seat its reopen, but nothing supervises the barrier, so a seat it can no longer run for needs the BOUNDED forced lever (`cellwork_dispatch {unfence:[{member, force:true}]}`, allowed only when the recorded session is not live and the window's written bound is reached). A DEAD-RESEED seat (a reseeded `subcaptain` row whose recorded session the registry PROVES dead and which no barrier will run for) is reported as a closed seat with `barrierOwned:false`, `suspect:true` and the same `forceEligible` answer the verb uses — ONE predicate, so the lever the sweep advertises is the lever `unfence:[{member, force:true}]` accepts. A closed seat whose TEAM half is a `checkpoint` no barrier is pending for carries `retry`, the exact Lead-only verb that reopens it. A member is reported `suspect:true` only when a window stamp exists, the registry is PRESENT, its CAPTAIN anchor resolves, and the recorded session does not — a present registry that cannot resolve that anchor answers `unknown`, which licenses nothing. Call it on every wake-up; it mutates nothing.",
    parameters: { type: "object", properties: {
      limit: { type: "integer", description: "Rows to render (default 20, clamped 1..100)." },
      offset: { type: "integer", description: "First row of the page (default 0)." }
    }, additionalProperties: false },
    output: {
      schema: {
        type: "object",
        properties: {
          ok: { type: "boolean" },
          error: { type: "string" },
          cellId: { type: "string" },
          phase: { type: "string" },
          teamId: { type: "string", description: "The RESOLVED execution board this sweep read (§7.1), not necessarily the id the cell record carries." },
          recordedTeamId: { type: "string", description: "The team id the CELL RECORD names; differs from `teamId` exactly when the record is stale." },
          planningTeamId: { type: "string", description: 'The staging team the record preserved, or "" when it carries none.' },
          boardResolution: { type: "string", description: "Which evidence named the board: `plane` | `activated-tasks` | `state.teamId` | `planningTeamId` | `none`." },
          disagreement: { type: "boolean", description: "True when the cell record's teamId and the winning resolution name DIFFERENT teams; the note names both." },
          boardResolutionNote: { type: "string", description: "The disagreement sentence naming BOTH ids and the resolution that won; absent when they agree (§7.1)." },
          seats: {
            type: "object",
            description: "The seat projection (§4.2): execution seats (planning excluded), planning seats, the two caps, the grown count, and the last cap refusal growth journaled.",
            properties: {
              execution: { type: "number" },
              planning: { type: "number" },
              cap: { type: "number" },
              capPerRole: { type: "number" },
              grown: { type: "number" },
              refusal: { type: "string" }
            }
          },
          members: { type: "array", items: { type: "object" } },
          tasks: { type: "array", items: { type: "object" } },
          staleSplit: { type: "boolean" },
          splitRevision: { oneOf: [{ type: "number" }, { type: "null" }] },
          requirementsRevision: { type: "number" },
          handoffReady: { type: "array", items: { type: "string" } },
          fenced: { type: "array", items: { type: "object" }, description: 'Every CLOSED member with the reason and the OPEN board rows it still owns. Each row carries `giveUp:true` for a real GIVE-UP fence (an explicit `fenced:true` on either record) — the rows a `reassign` pass repairs and `cellwork_dispatch {unfence:[name]}` clears — or `giveUp:false` for a HELD seat with no fence marker — the compaction barrier\'s `mode:"checkpoint"` window, or the DEAD-RESEED shape flagged `deadReseed:true`. Every closed-seat row ALSO carries `barrierOwned` (a checkpoint spelling, not a fence marker, is what holds it), `forceEligible` (the FORCED `unfence:[{member, force:true}]` lever would be allowed RIGHT NOW — computed by the SAME predicate the verb decides with, so the two cannot disagree), `pendingMs` (how long the window has been open, when a timestamp exists), `suspect:true` for the DEAD-RESEED shape (a reseeded seat whose recorded session the registry proves dead), and `retry` when the TEAM half is a `checkpoint` no barrier is pending for — the exact Lead-only verb that reopens it (R5.4). A barrier-owned seat is not automatically safe: nothing supervises the barrier, so the render names the force lever and its bound instead of promising that no action is needed. An `unknown` liveness never drops a seat from this list: a `subcaptain` that left the barrier\'s window with an unprovable session is listed `unverified:true` with `forceEligible:false` and its `forceRefusal`, reported as unverified rather than as health.' },
          unreadMail: { type: "number" },
          wakeFailures: { type: "array", items: { type: "object" } }
        },
        required: ["ok"]
      },
      render: (_args, value) => {
        const result = typeof value === "object" && value !== null ? value : {};
        if (result.ok === false)
          return render("cellwork_supervise refused: " + String(result.error ?? "unknown refusal"));
        const members = Array.isArray(result.members) ? result.members : [];
        const tasks = Array.isArray(result.tasks) ? result.tasks : [];
        const fenced = Array.isArray(result.fenced) ? result.fenced : [];
        const seats = typeof result.seats === "object" && result.seats !== null ? result.seats : undefined;
        const boardLine = "board: " + (String(result.teamId ?? "") === "" ? "none resolved" : String(result.teamId) + " (" + String(result.boardResolution ?? "?") + ")") + (typeof result.recordedTeamId === "string" && result.recordedTeamId !== "" && result.recordedTeamId !== result.teamId ? " · the cell record names " + result.recordedTeamId : "") + (seats === undefined ? "" : " · seats " + String(seats.execution) + " execution / " + String(seats.planning) + " planning, caps " + String(seats.cap) + "/" + String(seats.capPerRole) + ", grown " + String(seats.grown)) + (seats !== undefined && typeof seats.refusal === "string" ? `
  last growth refusal: ` + seats.refusal : "") + (typeof result.boardResolutionNote === "string" ? `
  ` + result.boardResolutionNote : "");
        return render([
          "cell " + String(result.cellId ?? "") + " · phase " + String(result.phase ?? "") + " · split " + String(result.splitRevision ?? "none") + (result.staleSplit === true ? " (STALE)" : "") + " · requirements rev " + String(result.requirementsRevision ?? 0),
          boardLine,
          "members: " + members.map((row) => String(row.name) + "[" + String(row.mode) + (row.handoffReady === true ? ",handoff-ready" : "") + (row.suspect === true ? ",SUSPECT" : "") + (typeof row.ratio === "number" ? "," + Math.round(row.ratio * 100) + "%" : "") + (row.suspect === true ? ": the recorded session is not a live agent, so the reseed did not produce a working child" : "") + "]").join(" "),
          "tasks: " + (tasks.length === 0 ? "none" : tasks.map((row) => String(row.id) + " " + String(row.status) + (row.owner === undefined ? "" : "(" + String(row.owner) + ")")).join(" ")),
          "fenced: " + (fenced.length === 0 ? "none" : fenced.map((row) => {
            const name = String(row.name);
            const reason = String(row.reason);
            const owned = Array.isArray(row.tasks) ? row.tasks.map((id) => String(id)) : [];
            if (row.unverified === true) {
              return name + " (UNVERIFIED: " + reason + ") " + (owned.length > 0 ? "owns " + owned.join(", ") + " — " : "") + "no lever is licensed: the seat is reported so an operator can retire it deliberately (cellwork_dispatch {reassign:[{task_id, owner}]} moves its rows, and a forced clear stays refused while no liveness can be proven)";
            }
            if (row.giveUp !== true) {
              const deadReseed = row.deadReseed === true;
              const blocked = row.liveness === "live" ? "the recorded session is still a LIVE agent" : row.pendingMs === undefined ? "no checkpoint timestamp is recorded, and a missing timestamp is never a licence" : "the written bound is not reached yet (`barrierFailures` below the retry budget and the window younger than the pending bound)";
              const retry = typeof row.retry === "string" ? " · the TEAM seat is still `checkpoint` while no barrier is pending for it, so the plane half needs " + row.retry : "";
              return name + " (" + reason + ", " + (deadReseed ? "DEAD-RESEED" : "BARRIER-OWNED") + ") " + (owned.length > 0 ? "owns " + owned.join(", ") + " — " : "") + (row.forceEligible === true ? deadReseed ? "the reseed's child is not a live agent, so nothing will reopen this seat by itself; the bounded lever is allowed now: cellwork_dispatch {unfence:[{member:" + JSON.stringify(name) + ", force:true}]} — it reopens the seat for REASSIGNMENT, not for work (its context was never compacted)" : "the barrier has NOT reopened this seat and no supervisor can; the bounded lever is allowed now: cellwork_dispatch {unfence:[{member:" + JSON.stringify(name) + ", force:true}]} — it reopens the seat for REASSIGNMENT, not for work (its context was never compacted)" : "the barrier reopens this seat when it completes; nothing supervises it, so if it never does, the bounded lever becomes available once the retry budget or the pending bound is reached — " + blocked) + retry;
            }
            return name + " (" + reason + ") owns " + (owned.length > 0 ? owned.join(", ") + " — reassign those with cellwork_dispatch {reassign:[{task_id, owner}]}, and" : "no open row —") + " clear the fence with cellwork_dispatch {unfence:[" + JSON.stringify(name) + "]}";
          }).join("; ")),
          "unread mail: " + String(result.unreadMail ?? 0) + (Array.isArray(result.wakeFailures) && result.wakeFailures.length > 0 ? " · " + String(result.wakeFailures.length) + " without a wake-up" : "")
        ].join(`
`));
      }
    },
    execute: async (_args, exec) => {
      const caller = callerFor(exec);
      if (caller.refusal !== null)
        return { ok: false, error: refusalText2(caller.refusal), path: caller.refusal.path };
      const refused = captainOnly(caller, "cellwork_supervise");
      if (refused !== undefined)
        return refused;
      const cell = caller.cell;
      const now = new Date;
      const board = boardOf(caller.workspace, cell);
      const boardCell = board.teamId === "" || board.teamId === cell.teamId ? cell : { ...cell, teamId: board.teamId };
      const record = board.record;
      const tasks = record !== undefined && Array.isArray(record.tasks) ? record.tasks : [];
      const members = Object.values(cell.members).map((member) => {
        const plane = planePressureOf(teams(), caller.workspace, boardCell.teamId, member.name);
        const seat = recordSeat(boardCell, caller.workspace, member.name);
        const pressure = plane ?? dsh.contextPressure(member.sessionId === "" ? member.name : member.sessionId);
        const reading = forceReadingOf(boardCell, caller.workspace, member, now);
        return {
          name: member.name,
          mode: seat.mode ?? member.mode,
          role: member.role,
          handoffReady: seat.checkpoint ?? member.handoffReady,
          handoffs: member.handoffs,
          ratio: pressure.ratio,
          usedTokens: pressure.usedTokens,
          windowTokens: pressure.windowTokens,
          provenance: pressure.provenance,
          liveness: reading.liveness,
          closed: reading.closed,
          ...reading.pendingMs === undefined ? {} : { pendingMs: reading.pendingMs },
          ...reading.suspect ? { suspect: true } : {},
          ...reading.deadReseed ? { deadReseed: true } : {},
          forceEligible: reading.forceEligible,
          ...reading.refusal === undefined ? {} : { forceRefusal: reading.refusal }
        };
      });
      const messages = foldCellMail(readCellMail(caller.workspace, cell.cellId));
      const fenced = Object.values(cell.members).flatMap((member) => {
        const seat = recordSeat(boardCell, caller.workspace, member.name);
        const giveUp = member.fenced === true || seat.fenced === true;
        const reason = member.fenced === true ? fenceReasonOf(member) : seat.fenceReason ?? fenceReasonOf(member);
        const reading = forceReadingOf(boardCell, caller.workspace, member, now);
        const unverified = reading.unverified;
        if (!reading.closed && !giveUp && !unverified || reason === undefined && !unverified)
          return [];
        const planeOnly = seat.checkpoint === true && seat.fenced !== true && member.mode !== "checkpoint" && member.handoffReady !== true;
        const owned = tasks.filter((task) => {
          const status = String(task.status ?? "");
          return status !== "completed" && status !== "failed" && nameKey(String(task.owner ?? "")) === nameKey(member.name);
        }).map((task) => String(task.id ?? ""));
        const rowReason = reason ?? "its recorded session cannot be verified (this composition exposes no agents registry, or no live anchor to prove it), so the seat is UNVERIFIED — never reported as healthy";
        return [{ name: member.name, mode: seat.mode ?? member.mode, reason: rowReason, tasks: owned, giveUp, barrierOwned: reading.barrierOwned, forceEligible: reading.forceEligible, liveness: reading.liveness, ...reading.suspect ? { suspect: true } : {}, ...reading.deadReseed ? { deadReseed: true } : {}, ...unverified ? { unverified: true } : {}, ...reading.refusal === undefined ? {} : { forceRefusal: reading.refusal }, ...reading.pendingMs === undefined ? {} : { pendingMs: reading.pendingMs }, ...planeOnly ? { retry: planeRetryOf(member.name) } : {} }];
      });
      const seatProjection = seatProjectionOf(cell, config);
      const growthRefusal = lastSeatGrowthRefusalOf(caller.workspace, cell.cellId);
      return {
        ok: true,
        cellId: cell.cellId,
        phase: cell.phase,
        teamId: board.teamId,
        recordedTeamId: board.recordedTeamId,
        planningTeamId: board.planningTeamId,
        boardResolution: board.resolution,
        disagreement: board.disagreement,
        ...board.note === undefined ? {} : { boardResolutionNote: board.note },
        members,
        tasks: tasks.map((task) => superviseTaskRow(task)),
        staleSplit: cell.splitStale,
        splitRevision: cell.splitRevision,
        requirementsRevision: cell.requirementsRevision,
        handoffReady: Object.values(cell.members).filter((member) => member.handoffReady).map((member) => member.name),
        fenced,
        seats: {
          execution: seatProjection.execution,
          planning: seatProjection.planning,
          cap: seatProjection.cap,
          capPerRole: seatProjection.capPerRole,
          grown: seatProjection.grown,
          ...growthRefusal === undefined ? {} : { refusal: growthRefusal }
        },
        unreadMail: messages.filter((message) => !message.read).length,
        wakeFailures: wakeFailures(messages).map((message) => ({ id: message.id, to: message.to, subject: message.subject, reason: message.wakeReason ?? "no wake-up was attempted" }))
      };
    }
  }));
  disposers.push(dsh.registerTool({
    name: "cellwork_context",
    description: "Any cell seat: the caller's OWN live context occupancy — used tokens, the observed window and its provenance, the ratio, the checkpoint threshold in force, and whether a checkpoint would fire at this step. Never transitions the cell: its ONE write is ADOPTING a live team seat the record never learned, so a member added mid-run becomes a seat. Never guesses a window (provenance `no-window`/`unavailable` answers null).",
    parameters: { type: "object", properties: {
      limit: { type: "integer", description: "Rows to render (default 20, clamped 1..100)." },
      offset: { type: "integer", description: "First row of the page (default 0)." }
    }, additionalProperties: false },
    output: {
      schema: {
        type: "object",
        properties: {
          ok: { type: "boolean" },
          error: { type: "string" },
          member: { type: "string" },
          mode: { type: "string" },
          usedTokens: { oneOf: [{ type: "number" }, { type: "null" }] },
          windowTokens: { oneOf: [{ type: "number" }, { type: "null" }] },
          ratio: { oneOf: [{ type: "number" }, { type: "null" }] },
          provenance: { type: "string" },
          checkpointRatio: { type: "number" },
          willCheckpoint: { type: "boolean" },
          reason: { type: "string" },
          teamId: { type: "string", description: "The RESOLVED execution board the plane meter was read through (§7.1a)." },
          planeRead: { type: "string", description: "`read` when the team plane answered, `unavailable` when the adapter fallback supplied the reading." },
          planeNote: { type: "string", description: "The sentence naming the board the plane could not answer for; absent when it answered." }
        },
        required: ["ok"]
      },
      render: (_args, value) => {
        const result = typeof value === "object" && value !== null ? value : {};
        if (result.ok === false)
          return render("cellwork_context refused: " + String(result.error ?? "unknown refusal"));
        return render(String(result.member ?? "?") + " [" + String(result.mode ?? "?") + "] used " + String(result.usedTokens ?? "?") + " / " + String(result.windowTokens ?? "no window") + " (" + String(result.provenance) + ")" + (typeof result.ratio === "number" ? " = " + Math.round(result.ratio * 100) + "%" : "") + " · checkpoint at " + String(Math.round(Number(result.checkpointRatio ?? 0) * 100)) + "% · would fire: " + String(result.willCheckpoint === true) + (String(result.reason ?? "") === "" ? "" : " (" + String(result.reason) + ")") + (typeof result.planeNote === "string" ? `
  ` + result.planeNote : ""));
      }
    },
    execute: async (_args, exec) => {
      const caller = callerFor(exec);
      if (caller.refusal !== null)
        return { ok: false, error: refusalText2(caller.refusal), path: caller.refusal.path };
      if (caller.cell === null || caller.member === "")
        return { ok: false, error: "cellwork_context: this session belongs to no active cell" };
      const board = boardOf(caller.workspace, caller.cell);
      const plane = planePressureOf(teams(), caller.workspace, board.teamId, caller.member);
      const pressure = plane ?? dsh.contextPressure(exec.agent);
      const plan = planCheckpoint(caller.cell, caller.member, pressure, config, null);
      const workerBudget = workerPressure.latest(exec.agent);
      return {
        ok: true,
        member: caller.member,
        mode: caller.seat?.mode ?? "member",
        teamId: board.teamId,
        planeRead: plane === undefined ? "unavailable" : "read",
        ...plane === undefined && board.teamId !== "" ? { planeNote: "the team plane's member meter could not answer for " + JSON.stringify(board.teamId) + ", so this reading came from the adapter" } : {},
        usedTokens: pressure.usedTokens,
        windowTokens: pressure.windowTokens,
        ratio: pressure.ratio,
        provenance: pressure.provenance,
        checkpointRatio: config.checkpointRatio,
        willCheckpoint: workerBudget === undefined && plan.inject,
        reason: workerBudget?.kind === "defer" ? "original worker stays open and maintenance waits for natural idle" : workerBudget?.kind === "hard" ? "another request needs more observed context headroom" : plan.reason
      };
    }
  }));
  disposers.push(dsh.registerTool({
    name: "cellwork_handoff",
    description: "A MEMBER's checkpoint duty: validate a handoff document (task, state, decisions, artifacts, verified facts, open questions, next step), write `handoff/<member>-<n>.md`, mark the member handoff-ready and journal it. A member known only to the LIVE team record is ADOPTED first — mirrored into the cell record by this call — and then gets the same channel. The result tells the agent to END ITS TURN; the plugin then compacts and promotes (or reseeds) it.",
    parameters: {
      type: "object",
      properties: {
        content: { type: "string", description: "The complete handoff document (markdown headings or `Key:` lines)." }
      },
      required: ["content"],
      additionalProperties: false
    },
    output: {
      schema: {
        type: "object",
        properties: {
          ok: { type: "boolean" },
          error: { type: "string" },
          path: { type: "string" },
          member: { type: "string" },
          ordinal: { type: "number" },
          missing: { type: "array", items: { type: "string" } },
          sections: { type: "array", items: { type: "object" } },
          directive: { type: "string" }
        },
        required: ["ok"]
      },
      render: (_args, value) => {
        const result = typeof value === "object" && value !== null ? value : {};
        if (result.ok === false)
          return render("cellwork_handoff refused: " + String(result.error ?? "unknown refusal") + (Array.isArray(result.missing) && result.missing.length > 0 ? `
missing sections: ` + result.missing.join(", ") : ""));
        return render(String(result.directive ?? ""));
      }
    },
    execute: async (args, exec) => {
      const caller = callerFor(exec);
      if (caller.refusal !== null)
        return { ok: false, error: refusalText2(caller.refusal), path: caller.refusal.path };
      if (caller.cell === null || caller.member === "")
        return { ok: false, error: "cellwork_handoff: this session belongs to no active cell" };
      const member = caller.cell.members[caller.member];
      if (member === undefined)
        return { ok: false, error: "cellwork_handoff: " + JSON.stringify(caller.member) + " is not a recorded cell member" };
      if (caller.adoptionFailure !== undefined) {
        const failure = caller.adoptionFailure;
        return { ok: false, error: "cellwork_handoff: this seat (" + JSON.stringify(caller.member) + ") was NOT adopted — " + (failure.kind === "read" ? "the cell record could not be read" : "the cell record could not be written") + ": " + failure.detail + ". The TEAM checkpoint was NOT recorded; retry once the cell record is " + (failure.kind === "read" ? "readable" : "writable") };
      }
      if (caller.sessionId === caller.cell.captainSessionId)
        return { ok: false, error: "cellwork_handoff: the captain is never checkpointed (declared bound) — it dispatches, it does not hand off" };
      if (member.handoffReady) {
        return { ok: false, error: "cellwork_handoff: the handoff " + JSON.stringify(caller.member) + " already wrote (handoff/" + String(member.handoffs) + ") is STILL WAITING for the compaction barrier — END YOUR TURN now instead of writing a second document; the barrier compacts and promotes you from the FIRST one" };
      }
      const content = argString2(readArgs2(args), "content");
      if (content.trim() === "")
        return { ok: false, error: "cellwork_handoff: `content` is required — the handoff document IS the continuity, so there is nothing to validate without it" };
      const validation = validateHandoffText(content);
      if (!validation.ok)
        return { ok: false, error: "cellwork_handoff: the document is INCOMPLETE — these sections are missing or empty: " + validation.missing.join(", "), ...{ missing: validation.missing, sections: validation.sections } };
      const ordinal = member.handoffs + 1;
      const plane = actions();
      if (plane?.handoff === undefined)
        return { ok: false, error: "cellwork_handoff: this composition exposes no mpdTeamActions service, so the checkpoint cannot be recorded and the seat would stay open" };
      const recorded = await plane.handoff({ sessionId: caller.sessionId, content });
      if (recorded?.ok === false)
        return { ok: false, error: String(recorded.error ?? "the team plane refused the handoff, so nothing was written") };
      const path = writeHandoff(caller.workspace, caller.cell.cellId, caller.member, ordinal, content);
      const now = new Date;
      const next = { ...caller.cell, members: { ...caller.cell.members, [caller.member]: { ...member, handoffReady: true, handoffs: ordinal, checkpointSince: member.checkpointSince ?? now.toISOString() } } };
      transition(caller.workspace, next, { event: "handoff", member: caller.member, ordinal, path, nextStep: nextStepOf(content) }, now);
      return { ok: true, path, member: caller.member, ordinal, sections: validation.sections, directive: handoffWrittenDirective(path) };
    }
  }));
  disposers.push(dsh.registerTool({
    name: "cellwork_subteam",
    description: "A promoted SUBCAPTAIN's tool: register a sub-cell (parentCellId, depth+1) and receive the sub-captain directive. REFUSES `depth + 1 > cellwork.depth.max` with the exact bound. The sub-team itself is staged by the promoted agent with `agent_teams_plan`.",
    parameters: {
      type: "object",
      properties: {
        objective: { type: "string", description: "The sub-cell's objective, in the user's terms." }
      },
      required: ["objective"],
      additionalProperties: false
    },
    output: {
      schema: {
        type: "object",
        properties: {
          ok: { type: "boolean" },
          error: { type: "string" },
          cellId: { type: "string" },
          parentCellId: { type: "string" },
          parentTeamId: { type: "string" },
          depth: { type: "number" },
          directive: { type: "string" }
        },
        required: ["ok"]
      },
      render: (_args, value) => {
        const result = typeof value === "object" && value !== null ? value : {};
        if (result.ok === false)
          return render("cellwork_subteam refused: " + String(result.error ?? "unknown refusal"));
        return render(String(result.directive ?? ""));
      }
    },
    execute: async (args, exec) => {
      const caller = callerFor(exec);
      if (caller.refusal !== null)
        return { ok: false, error: refusalText2(caller.refusal), path: caller.refusal.path };
      if (caller.cell === null || caller.member === "")
        return { ok: false, error: "cellwork_subteam: this session belongs to no active cell" };
      const mayNest = caller.seat?.mode === "subcaptain" || caller.seat?.mode === "captain" && caller.cell.parentCellId !== null;
      if (!mayNest)
        return { ok: false, error: "cellwork_subteam is SUBCAPTAIN ONLY: this session is " + JSON.stringify(caller.member) + " in mode " + JSON.stringify(caller.seat?.mode ?? "none") + " — a sub-cell is registered by a member the plugin promoted after its handoff+compaction (or by the captain of a sub-cell, to nest deeper)" };
      const parent = caller.cell;
      if (parent.phase === "stopped")
        return { ok: false, error: "cellwork_subteam: cell " + parent.cellId + " is stopped and archived" };
      const planeDepth = planeDepthOf(teams(), caller.workspace, parent.teamId);
      const parentDepth = planeDepth?.depth ?? parent.depth;
      const childDepth = parentDepth + 1;
      const depthMax = planeDepth?.depthMax ?? config.depthMax;
      if (childDepth > depthMax) {
        return { ok: false, error: "cellwork_subteam: REFUSED — a sub-cell at depth " + String(childDepth) + " exceeds cellwork.depth.max = " + String(depthMax) + " (this cell is depth " + String(parentDepth) + "). Do the work inside this cell instead." };
      }
      const objective = argString2(readArgs2(args), "objective").trim();
      if (objective === "")
        return { ok: false, error: "cellwork_subteam: `objective` is required — a sub-cell needs its own objective" };
      const now = new Date;
      const subcellId = freeCellId(caller.workspace, now);
      const parentTeamId = parent.teamId;
      const subcell = { ...newCellState({ cellId: subcellId, objective, captainSessionId: caller.sessionId, now, depth: childDepth, parentCellId: parent.cellId }), parentTeamId };
      writeCell(caller.workspace, subcell);
      const next = { ...parent, subcellIds: [...parent.subcellIds, subcellId] };
      transition(caller.workspace, next, { event: "subcell", subcellId, depth: childDepth, parentCellId: parent.cellId, parentTeamId, objective }, now);
      appendJournal(caller.workspace, subcellId, { event: "subcell-created", parentCellId: parent.cellId, depth: childDepth, captainSessionId: caller.sessionId, parentTeamId }, now);
      return { ok: true, cellId: subcellId, parentCellId: parent.cellId, parentTeamId, depth: childDepth, directive: subteamDirective(subcellId, childDepth, parent.cellId, parentTeamId) };
    }
  }));
  disposers.push(dsh.registerTool({
    name: "cellwork_send",
    description: "Any cell seat: send one durable cell message to `captain`, a member of this cell by name, or `<cellId>/<captain|member>` for a cell in this cell's tree (a sub-cell it registered, or its parent). Optional STRUCTURED mail: `kind` (`message`|`question`|`answer`); a question carries `options` (+`multiSelect`) and its `questionId` defaults to its own message id; an answer carries `replyTo` (the question's message id), `selected` (the offered labels copied VERBATIM) and/or `custom` — an unknown label is refused WITH the valid label list, and the answer's `questionId` defaults to the answered question's. `broadcast:true` mints ONE ROW PER SEAT of the target cell (the sender excluded). MAILBOX FULL: a recipient with `mail.maxUndelivered` undelivered messages is refused (the key is read per call from the workspace config; its DEFAULT is 8, and `agent_teams_mail` shares the SAME bound, so the official tool is not a fallback). Two recoveries: acknowledge that inbox (`cellwork_inbox` for a cell seat, or `agent_teams_mail {action:\"read\"}` for a team member), or reassign the rows behind it (`cellwork_dispatch {reassign:[{task_id, owner}]}`). The row(s) are written to the workspace mailbox FIRST (atomic fan-out through the shared store), then a wake-up is attempted per row when the sender is this cell's captain and the recipient holds a handle; the attempt's outcome is appended as a `wake` record, so a failed wake-up leaves the row in place and is surfaced on `cellwork_supervise`. The journal carries the `cell:<cellId>` stamp.",
    parameters: {
      type: "object",
      properties: {
        to: { type: "string", description: "`captain`, a cell member's board name, or `<cellId>/<captain|member>` for a cross-cell recipient in this cell's tree. With `broadcast:true`, its cell part selects the target cell (`*` means this cell)." },
        subject: { type: "string", description: "One-line subject (also a question's header)." },
        body: { type: "string", description: "The message text, delivered verbatim (also a question's text)." },
        kind: { type: "string", description: "`message`, `question` or `answer`; omitted means it is INFERRED from `options` (question) or `selected`/`custom` (answer), else `message`." },
        options: { type: "array", description: "A question's offered options, labels unique within the question.", items: { type: "object", properties: { label: { type: "string" }, description: { type: "string" } }, required: ["label"], additionalProperties: false } },
        multiSelect: { type: "boolean", description: "A question may take several labels instead of exactly one." },
        replyTo: { type: "string", description: "The message id this row replies to; an answer's question message id (its `answerTo`)." },
        broadcast: { type: "boolean", description: "Fan out one row per seat of the target cell, sender excluded." },
        selected: { type: "array", description: "An answer's offered labels, copied VERBATIM from the question.", items: { type: "string" } },
        custom: { type: "string", description: "An answer's free text; alone it replaces the one label of a single-select answer." },
        questionId: { type: "string", description: "A question's stable key (defaults to its message id) or the answered question's key (defaults to the referenced question's)." }
      },
      required: ["to", "subject", "body"],
      additionalProperties: false
    },
    output: {
      schema: {
        type: "object",
        properties: {
          ok: { type: "boolean" },
          error: { type: "string" },
          id: { type: "string" },
          ids: { type: "array", items: { type: "string" }, description: "One id per row; a broadcast has several." },
          to: { type: "string" },
          broadcast: { type: "boolean" },
          rows: { type: "array", items: { type: "object" }, description: "One `{id, to, wakeSent, wakeReason?}` per fan-out row." },
          crossCell: { type: "string", description: "The cell id the row was written into, when the send crossed cells." },
          fromCell: { type: "string", description: "The sender's own cell id, mirrored onto a cross-cell row." },
          wakeSent: { type: "boolean" },
          wakeReason: { type: "string" }
        },
        required: ["ok"]
      },
      render: (_args, value) => {
        const result = typeof value === "object" && value !== null ? value : {};
        if (result.ok === false)
          return render("cellwork_send refused: " + String(result.error ?? "unknown refusal"));
        if (result.broadcast === true) {
          const rows = Array.isArray(result.rows) ? result.rows : [];
          return render("mail fan-out: " + String(rows.length) + " row(s) -> " + rows.map((row) => String(row.to ?? "")).join(", ") + " (" + String(result.ids instanceof Array ? result.ids.join(", ") : "") + ")");
        }
        return render("mail " + String(result.id ?? "") + " -> " + String(result.to ?? "") + (result.wakeSent === true ? " (wake-up sent)" : " (durable; " + String(result.wakeReason ?? "no wake-up was attempted") + ")"));
      }
    },
    execute: async (args, exec) => {
      const argv = readArgs2(args);
      const caller = callerFor(exec);
      if (caller.refusal !== null)
        return { ok: false, error: refusalText2(caller.refusal), path: caller.refusal.path };
      const cell = caller.cell;
      if (cell === null || caller.member === "")
        return { ok: false, error: "cellwork_send: this session belongs to no active cell" };
      const requested = argString2(argv, "to").trim();
      if (requested === "")
        return { ok: false, error: "cellwork_send: `to` is required (`captain`, a member name, or `<cellId>/<captain|member>` for a cell in this cell's tree)" };
      const subject = argString2(argv, "subject").trim();
      const body = argString2(argv, "body");
      if (subject === "" || body.trim() === "")
        return { ok: false, error: "cellwork_send: `subject` and `body` are both required" };
      const storedBody = truncateCellMailBody(body);
      const broadcast = argv.broadcast === true;
      const kindArg = argString2(argv, "kind").trim();
      const replyTo = argString2(argv, "replyTo").trim();
      const questionIdArg = argString2(argv, "questionId").trim();
      const multiSelect = argv.multiSelect === true;
      const rawOptions = argv.options;
      const rawSelected = argv.selected;
      const custom = argString2(argv, "custom");
      const slash = requested.lastIndexOf("/");
      const targetCellId = slash < 0 ? cell.cellId : requested.slice(0, slash).trim();
      const requestedName = slash < 0 ? requested : requested.slice(slash + 1).trim();
      if (!broadcast && requestedName === "")
        return { ok: false, error: "cellwork_send: " + JSON.stringify(requested) + " names no recipient — use `<cellId>/<captain|member>`" };
      const crossCell = targetCellId !== cell.cellId;
      let target = cell;
      if (crossCell) {
        if (targetCellId !== cell.parentCellId && !cell.subcellIds.includes(targetCellId)) {
          return { ok: false, error: "cellwork_send: " + JSON.stringify(targetCellId) + " is not in this cell's tree — a cross-cell recipient must be a SUB-CELL of " + cell.cellId + " (" + (cell.subcellIds.join(", ") || "none") + ") or its parent cell (" + (cell.parentCellId ?? "none") + ")" };
        }
        const read = readCell(caller.workspace, targetCellId);
        if (!read.ok)
          return { ok: false, error: "cellwork_send: the cross-cell recipient's record at " + read.path + " cannot be read (" + read.reason + ": " + read.detail + ") — nothing was sent", path: read.path };
        target = read.state;
      }
      const now = new Date;
      const hasOptions = rawOptions !== undefined;
      const hasAnswerPayload = rawSelected !== undefined || custom.trim() !== "";
      let kind;
      if (kindArg === "")
        kind = hasOptions ? "question" : hasAnswerPayload ? "answer" : "message";
      else if (kindArg === "message" || kindArg === "question" || kindArg === "answer")
        kind = kindArg;
      else
        return { ok: false, error: "cellwork_send: `kind` must be `message`, `question` or `answer`" };
      if (kind !== "question" && (hasOptions || multiSelect)) {
        return { ok: false, error: "cellwork_send: `options`/`multiSelect` belong to a `question` row; this payload is a `" + kind + "`" };
      }
      if (kind !== "answer" && (hasAnswerPayload || kind === "message" && questionIdArg !== "")) {
        return { ok: false, error: "cellwork_send: `selected`/`custom`/`questionId` belong to an `answer` row; this payload is a `" + kind + "`" };
      }
      let question;
      let answer;
      let questionId = questionIdArg;
      if (kind === "question") {
        const parsedOptions = parseMailOptions(rawOptions);
        if (!Array.isArray(parsedOptions))
          return parsedOptions;
        questionId = questionIdArg !== "" ? questionIdArg : nextCellMailId(caller.workspace, now);
        question = { questionId, header: subject, question: body, options: parsedOptions, ...multiSelect ? { multiSelect: true } : {} };
      }
      if (kind === "answer") {
        if (replyTo === "")
          return { ok: false, error: 'cellwork_send: `kind:"answer"` requires `replyTo` = the message id of the QUESTION row being answered' };
        const asked = findWorkspaceMailById(caller.workspace, replyTo) ?? foldCellMail(readCellMail(caller.workspace, targetCellId)).find((message) => message.id === replyTo);
        if (asked === undefined) {
          return { ok: false, error: "cellwork_send: `replyTo` " + JSON.stringify(replyTo) + " names no message in this workspace's mailbox — pass the QUESTION row's message id (every `cellwork_inbox` row shows its id)" };
        }
        if (asked.kind === "answer") {
          return { ok: false, error: "cellwork_send: `replyTo` " + JSON.stringify(replyTo) + " names an ANSWER row, not a question — an answer answers a question, not another answer" };
        }
        if (asked.question === undefined) {
          return { ok: false, error: "cellwork_send: `replyTo` " + JSON.stringify(replyTo) + " names a " + JSON.stringify(String(asked.kind ?? "message")) + " row with no question payload (no questionId, no options) — only a question can be answered" };
        }
        questionId = questionIdArg !== "" ? questionIdArg : asked.question.questionId;
        const parsedSelected = parseMailSelected(rawSelected);
        if (!Array.isArray(parsedSelected))
          return parsedSelected;
        answer = { questionId, answerTo: replyTo, selected: parsedSelected, ...custom.trim() === "" ? {} : { custom } };
      }
      let outbound;
      if (broadcast) {
        const seats = [
          seatAddress(target, "captain"),
          ...Object.values(target.members).map((member) => seatAddress(target, member.name))
        ];
        const candidates = seats.filter((seat) => crossCell || nameKey(seat.name) !== nameKey(caller.member));
        outbound = fanOutTargets(seatKey(cell, caller.member), candidates);
        if (outbound.length === 0)
          return { ok: false, error: "cellwork_send: a broadcast has no other seat to address in cell " + targetCellId };
      } else {
        const toCaptain = nameKey(requestedName) === "captain";
        const recipient = toCaptain ? undefined : resolveMemberName(target.members, requestedName);
        if (!toCaptain && recipient === undefined) {
          return { ok: false, error: "cellwork_send: " + JSON.stringify(requestedName) + " is neither `captain` nor an unambiguous member of cell " + targetCellId + " (members: " + Object.keys(target.members).join(", ") + ")" };
        }
        const to = toCaptain ? "captain" : String(recipient?.member.name ?? requestedName);
        const self = toCaptain ? caller.member === "captain" : recipient !== undefined && (recipient.key === caller.member || recipient.member.name === caller.member);
        if (!crossCell && self)
          return { ok: false, error: "cellwork_send: a seat cannot message itself" };
        outbound = [toCaptain ? seatAddress(target, "captain") : seatAddress(target, String(recipient?.member.name ?? to))];
      }
      const memberIds = Object.values(target.members).map((member) => seatKey(target, member.name));
      const leadIds = [seatKey(target, "captain")];
      const undeliveredBound = mailMaxUndeliveredOf(workspaceConfigReader(deps.ctx));
      const input = {
        fromId: seatKey(cell, caller.member),
        fromName: caller.member,
        toId: outbound[0].id,
        toName: outbound[0].name,
        subject,
        body: storedBody.body,
        memberIds,
        leadIds,
        teamId: target.teamId,
        cellId: targetCellId,
        fromMemberId: caller.member,
        maxUndelivered: undeliveredBound,
        ...crossCell ? { fromCell: cell.cellId } : {},
        ...kind === "message" ? {} : { kind },
        ...replyTo === "" ? {} : { replyTo },
        ...question === undefined ? {} : { question },
        ...answer === undefined ? {} : { answer }
      };
      let sent;
      try {
        sent = sendMany(caller.workspace, input, outbound, now);
      } catch (error) {
        return { ok: false, error: "cellwork_send: the message row(s) could not be written — no message was sent and no wake-up was attempted (mail is durable first): " + errorText4(error) };
      }
      if (!sent.ok)
        return { ok: false, error: "cellwork_send refused: " + sent.detail };
      const delivered = [];
      for (let index = 0;index < sent.messages.length; index += 1) {
        const message = sent.messages[index];
        const address2 = outbound[index];
        const recipientMember = Object.values(target.members).find((member) => seatKey(target, member.name) === address2.id);
        const attemptWake = async () => {
          if (crossCell)
            return { sent: false, reason: "cross-cell mail is DURABLE ONLY — this cell holds no Lead authority over " + targetCellId + ", so its captain wakes the row (it shows on that cell's `cellwork_supervise`)" };
          if (nameKey(address2.name) === "captain")
            return { sent: false, reason: "the Lead has no executor handle in this composition; the captain reads it on `cellwork_inbox`" };
          if (caller.sessionId !== cell.captainSessionId)
            return { sent: false, reason: "only the captain holds the Lead authority the executor needs; a member-to-member message is durable and read on `cellwork_inbox`" };
          if (String(recipientMember?.executorRef ?? "") === "")
            return { sent: false, reason: "the recipient has no executor handle (never raised)" };
          const wake = sendThroughExecutor(dsh.teamExecutor(), exec.agent);
          if (wake === undefined)
            return { sent: false, reason: "this composition exposes no team executor" };
          await wake(String(recipientMember?.executorRef ?? ""), "[mpd-cellwork] mail from " + caller.member + ": " + subject + `

` + storedBody.body + `

(full row: cell ` + cell.cellId + ")");
          return { sent: true };
        };
        const delivery = await deliverCellMail({
          appendSend: () => true,
          attemptWake,
          appendWake: (outcome) => appendCellMail(caller.workspace, targetCellId, { t: "wake", id: message.id, sent: outcome.sent, ...outcome.reason === undefined ? {} : { reason: outcome.reason }, at: now.toISOString() })
        });
        delivered.push({ id: message.id, to: message.toName, wakeSent: delivery.wakeSent, ...delivery.wakeReason === undefined ? {} : { wakeReason: delivery.wakeReason } });
        appendJournal(caller.workspace, cell.cellId, { event: "mail", cell: "cell:" + cell.cellId, id: message.id, from: caller.member, to: message.toName, ...crossCell ? { toCell: targetCellId } : {}, subject, wakeSent: delivery.wakeSent }, now);
      }
      if (!broadcast) {
        const only = delivered[0];
        return { ok: true, id: only.id, to: only.to, wakeSent: only.wakeSent, ...crossCell ? { crossCell: targetCellId, fromCell: cell.cellId } : {}, ...only.wakeReason === undefined ? {} : { wakeReason: only.wakeReason }, ...storedBody.truncated ? { truncated: true, originalLength: storedBody.originalLength } : {} };
      }
      return {
        ok: true,
        broadcast: true,
        to: "*",
        id: delivered[0].id,
        ids: delivered.map((row) => row.id),
        rows: delivered,
        ...crossCell ? { crossCell: targetCellId, fromCell: cell.cellId } : {}
      };
    }
  }));
  disposers.push(dsh.registerTool({
    name: "cellwork_inbox",
    description: "Any cell seat: read and ACKNOWLEDGE the unread cell mail addressed to this seat (its member name, or `captain`), PAGED (`limit` default 20, `offset` default 0) with `more`/`nextOffset`; only the rows ON THE PAGE are acknowledged, so rows past the cap stay unread until fetched. A `question` row renders its offered labels explicitly and an `answer` row renders its selected labels, so nothing has to be counted; reply with `cellwork_send {kind:\"answer\", replyTo:<question id>, selected:[...]}`. The rows are durable; reading them acknowledges each row ONCE (the shared store's `read` record, or the legacy log's for a pre-unification row).",
    parameters: { type: "object", properties: {
      limit: { type: "integer", description: "Rows to render (default 20, clamped 1..100)." },
      offset: { type: "integer", description: "First row of the page (default 0)." }
    }, additionalProperties: false },
    output: {
      schema: {
        type: "object",
        properties: {
          ok: { type: "boolean" },
          error: { type: "string" },
          seat: { type: "string" },
          messages: { type: "array", items: { type: "object" } },
          acknowledged: { type: "number" },
          refused: { type: "array", items: { type: "object" } },
          offset: { type: "integer" },
          more: { type: "integer" },
          unreadTotal: { type: "integer" },
          nextOffset: { oneOf: [{ type: "integer" }, { type: "null" }] }
        },
        required: ["ok"]
      },
      render: (_args, value) => {
        const result = typeof value === "object" && value !== null ? value : {};
        if (result.ok === false)
          return render("cellwork_inbox refused: " + String(result.error ?? "unknown refusal"));
        const messages = Array.isArray(result.messages) ? result.messages : [];
        const refused = Array.isArray(result.refused) ? result.refused : [];
        const refusalNote = refused.length === 0 ? "" : `

acknowledgement refused for ` + String(refused.length) + " row(s), which stay unread: " + refused.map((entry) => String(entry.id ?? "?") + " (" + String(entry.reason ?? "no reason given") + ")").join("; ");
        if (messages.length === 0)
          return render("no unread cell mail for " + String(result.seat ?? "?") + " — if a question is blocked here, ask the captain to check `cellwork_supervise`" + refusalNote);
        return render(messages.map((message) => mailBlock(message)).join(`

---

`) + (typeof result.more === "number" && result.more > 0 ? `

(showing ` + String(messages.length) + " of " + String(result.unreadTotal ?? "?") + "; more: " + String(result.more) + " — next page offset=" + String(result.nextOffset) + ", which also leaves them UNREAD until fetched)" : "") + refusalNote);
      }
    },
    execute: async (args, exec) => {
      const caller = callerFor(exec);
      if (caller.refusal !== null)
        return { ok: false, error: refusalText2(caller.refusal), path: caller.refusal.path };
      if (caller.cell === null || caller.member === "")
        return { ok: false, error: "cellwork_inbox: this session belongs to no active cell" };
      const seat = caller.member === "captain" ? "captain" : caller.member;
      const messages = foldCellMail(readCellMail(caller.workspace, caller.cell.cellId));
      const unread = unreadFor(messages, [seat]);
      const paged = pageCellMail(unread, Number(argString2(readArgs2(args), "limit") || "20"), Number(argString2(readArgs2(args), "offset") || "0"));
      const page = paged.page;
      const now = new Date;
      const ack = acknowledgeCellMail(caller.workspace, caller.cell.cellId, page.map((message) => message.id), { byId: seatKey(caller.cell, seat), byName: seat }, now);
      if (ack.moved.length > 0)
        appendJournal(caller.workspace, caller.cell.cellId, { event: "mail-read", cell: "cell:" + caller.cell.cellId, seat, ids: ack.moved }, now);
      return {
        ok: true,
        seat,
        messages: page.map((message) => ({
          id: message.id,
          from: message.from,
          subject: message.subject,
          body: message.body,
          at: message.at,
          kind: message.kind,
          threadId: message.threadId,
          ...message.replyTo === undefined ? {} : { replyTo: message.replyTo },
          ...message.question === undefined ? {} : { question: message.question },
          ...message.answer === undefined ? {} : { answer: message.answer },
          ...message.truncated === true ? { truncated: true, originalLength: message.originalLength } : {}
        })),
        acknowledged: ack.moved.length,
        refused: ack.refused,
        offset: paged.offset,
        more: paged.more,
        unreadTotal: unread.length,
        nextOffset: paged.nextOffset
      };
    }
  }));
  const onPreStep = (payload, decision) => {
    try {
      const agent = payload?.agent;
      if (typeof agent !== "object" || agent === null || decision?.kind === "reject")
        return;
      const caller = callerContext(dsh, { agent }, { teams });
      if (caller.cell === null || caller.member === "" || caller.member === "captain")
        return;
      const pressure = dsh.contextPressure(agent);
      const native = workerPressure.check(agent, payload, pressure);
      if (native !== undefined)
        return native.then((answer) => answer?.kind === "hard" ? { kind: "reject" } : undefined);
      const plan = planCheckpoint(caller.cell, caller.member, pressure, config, typeof payload.turn === "number" ? payload.turn : null);
      if (!plan.inject)
        return;
      const now = new Date;
      const logged = applyCheckpoint(caller.cell, plan, String(caller.cell.members[caller.member]?.sessionId ?? caller.sessionId), now);
      const injected = logged.members[caller.member];
      const next = injected === undefined ? logged : {
        ...logged,
        members: {
          ...logged.members,
          [caller.member]: {
            ...injected,
            mode: "checkpoint",
            ...injected.checkpointSince === undefined ? { checkpointSince: now.toISOString() } : {}
          }
        }
      };
      transition(caller.workspace, next, { event: "checkpoint", member: caller.member, usedTokens: plan.usedTokens, windowTokens: plan.windowTokens, turn: plan.turn, reason: plan.reason }, now);
      const message = dsh.userMessage({ text: checkpointDirective(caller.member, plan), source: { kind: "mpd-cellwork", reason: "checkpoint" } });
      return { kind: "enter", messages: [...decision?.messages ?? payload?.messages ?? [], message] };
    } catch (error) {
      deps.warn("[mpd-cellwork] the checkpoint listener failed: " + (error instanceof Error ? error.message : String(error)));
      return;
    }
  };
  const preStepDispose = dsh.onAgentPreStep(onPreStep);
  if (typeof preStepDispose === "function")
    disposers.push(preStepDispose);
  const teamRecordPathOf = (workspace, teamId) => {
    const cleaned = String(teamId).replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[.-]+/, "").replace(/-+$/, "");
    return join10(workspace, ".mpd", "team", "teams", (cleaned === "" ? "unnamed" : cleaned) + ".json");
  };
  const bindReseededSeat = (input) => {
    if (input.workspace === "" || input.teamId === "")
      return { ok: true, plane: "absent", tasks: 0 };
    const path = teamRecordPathOf(input.workspace, input.teamId);
    const read = readTeamRecordSnapshot(path);
    if (read.kind === "absent")
      return { ok: true, plane: "absent", tasks: 0 };
    if (read.kind === "unreadable")
      return { ok: false, surface: "team-record-unreadable", reason: read.detail };
    const snapshot = read.snapshot;
    const service = teams();
    if (service !== undefined) {
      let planeRecord;
      try {
        planeRecord = service.get?.(input.workspace, input.teamId);
      } catch (error) {
        return { ok: false, surface: "team-record-unreadable", reason: "the team record " + JSON.stringify(path) + " exists but the plane's read threw (" + errorText4(error) + ")" };
      }
      if (!isPlainRecord(planeRecord)) {
        return { ok: false, surface: "team-record-unreadable", reason: "the team record " + JSON.stringify(path) + " exists but the plane answers " + (planeRecord === undefined ? "nothing" : "a value that is not a team record") + " for it, so this bind cannot trust the surface it would rewrite" };
      }
    }
    const record = snapshot.record;
    const members = Array.isArray(record.members) ? record.members.filter((row) => typeof row === "object" && row !== null) : undefined;
    if (members === undefined)
      return { ok: false, surface: "team-record", reason: "the team record for " + JSON.stringify(input.teamId) + " carries no readable member roster" };
    const seat = members.findIndex((row) => row.name === input.memberName || row.id === input.memberName);
    if (seat < 0)
      return { ok: false, surface: "team-member", reason: "team " + JSON.stringify(input.teamId) + " names no member " + JSON.stringify(input.memberName) + ", so the fresh handle has no roster row to bind" };
    const previousSeat = members[seat];
    const displacedExecutorRef = typeof previousSeat.executorRef === "string" && previousSeat.executorRef !== "" && previousSeat.executorRef !== input.newHandle ? previousSeat.executorRef : undefined;
    const displacedUnproven = displacedExecutorRef === undefined ? false : handleLivenessOf(displacedExecutorRef) !== "live";
    const previousTasks = record.tasks;
    const previousTaskRows = Array.isArray(record.tasks) ? record.tasks : undefined;
    const nowIso = new Date().toISOString();
    const reboundSeat = { ...members[seat], executorRef: input.newHandle, mode: members[seat].mode === "checkpoint" || members[seat].mode === undefined ? "member" : members[seat].mode };
    let rePointed = 0;
    const seatOwners = new Set([input.memberName]);
    for (const identity of [members[seat].name, members[seat].id]) {
      if (typeof identity === "string" && identity !== "")
        seatOwners.add(identity);
    }
    const reboundTasks = previousTaskRows === undefined ? record.tasks : previousTaskRows.map((task) => {
      if (typeof task !== "object" || task === null)
        return task;
      const row = task;
      if (input.previousSessionId === "")
        return task;
      const owner = String(row.owner ?? "");
      if (owner !== input.previousSessionId && !seatOwners.has(owner))
        return task;
      const status = String(row.status ?? "");
      if (status === "completed" || status === "failed" || status === "cancelled")
        return task;
      rePointed += 1;
      return { ...row, owner: input.newHandle, revision: (typeof row.revision === "number" ? row.revision : 0) + 1, updatedAt: nowIso };
    });
    const next = { ...record, members: members.map((row, index) => index === seat ? reboundSeat : row), tasks: reboundTasks };
    const moved = concurrentWriteOf(path, snapshot);
    if (moved !== undefined) {
      return { ok: false, surface: "team-record-changed", reason: "the team record " + JSON.stringify(path) + " changed while this bind was building its write (" + moved + "), so the bind refuses to overwrite the other writer" };
    }
    const rollbackBind = (surface, cause) => {
      let current;
      try {
        current = readFileSync9(path, "utf8");
      } catch (error) {
        return { ok: false, surface, reason: cause + "; the rollback FAILED: the record could not be re-read (" + errorText4(error) + "), so the pre-bind row was NOT restored", rollback: "failed", rollbackReason: "re-read failed: " + errorText4(error) };
      }
      if (current !== writtenText) {
        let survivingExecutorRef;
        let survivingReadable = false;
        try {
          const surviving = JSON.parse(current);
          survivingReadable = isPlainRecord(surviving);
          const survivingSeat = survivingReadable ? seatRowOf(surviving, input.memberName) : undefined;
          survivingExecutorRef = typeof survivingSeat?.executorRef === "string" ? survivingSeat.executorRef : undefined;
        } catch {
          survivingExecutorRef = undefined;
          survivingReadable = false;
        }
        return { ok: false, surface, reason: cause + "; rollback refused due to concurrent change: the record no longer carries this bind's bytes, so the other writer's document is left untouched", rollback: "refused", rollbackReason: "the bytes changed between this bind's write and its rollback", survivingReadable, ...survivingExecutorRef === undefined ? {} : { survivingExecutorRef } };
      }
      const restored = {
        ...next,
        members: next.members.map((row, index) => index === seat ? previousSeat : row),
        tasks: previousTasks
      };
      try {
        atomicWriteText(path, JSON.stringify(restored, null, 2) + `
`);
      } catch (error) {
        return { ok: false, surface, reason: cause + "; the rollback FAILED: rewriting the pre-bind record threw (" + errorText4(error) + "), so the TEAM row may still name the fresh handle", rollback: "failed", rollbackReason: "write failed: " + errorText4(error) };
      }
      return { ok: false, surface, reason: cause + "; the bind was ROLLED BACK to the pre-bind TEAM member row and board owners", rollback: "restored" };
    };
    const writtenText = JSON.stringify(next, null, 2) + `
`;
    try {
      atomicWriteText(path, writtenText);
    } catch (error) {
      return { ok: false, surface: "team-record", reason: "writing " + path + " failed (" + errorText4(error) + ")" };
    }
    let after;
    let verifyFailure;
    try {
      if (service !== undefined) {
        after = recordOf3(input.workspace, input.teamId);
        if (after === undefined)
          verifyFailure = "the plane answered nothing for a record this bind just wrote";
      } else {
        const again = readTeamRecordSnapshot(path);
        after = again.kind === "ok" ? again.snapshot.record : undefined;
        if (after === undefined)
          verifyFailure = again.kind === "unreadable" ? again.detail : "the record file could not be re-read after the write";
      }
    } catch (error) {
      verifyFailure = errorText4(error);
    }
    if (verifyFailure !== undefined) {
      return rollbackBind("team-record-verify", "the read-back after the child started failed (" + verifyFailure + ")");
    }
    const afterSeat = seatRowOf(after, input.memberName);
    if (afterSeat?.executorRef !== input.newHandle) {
      return rollbackBind("team-member", "the record was written but the " + (service !== undefined ? "plane" : "file") + " reads " + JSON.stringify(String(afterSeat?.executorRef ?? "")) + " for " + JSON.stringify(input.memberName) + " instead of the fresh handle");
    }
    return { ok: true, plane: "bound", tasks: rePointed, ...displacedExecutorRef === undefined ? {} : { displacedExecutorRef, displacedUnproven } };
  };
  const recordBarrierFailure = (agent, error) => {
    const caller = callerContext(dsh, { agent }, { teams });
    if (caller.cell === null || caller.member === "")
      return;
    const member = caller.cell.members[caller.member];
    if (member === undefined)
      return;
    const now = new Date;
    const detail = error instanceof Error ? error.message : String(error);
    const failed = barrierFailedRow(member, config.compactionRetries, "the compaction barrier threw after the seat was handed over: " + detail, now);
    let fenced = "written";
    try {
      writeCell(caller.workspace, { ...caller.cell, members: { ...caller.cell.members, [caller.member]: failed } });
    } catch (writeError) {
      fenced = "failed: " + (writeError instanceof Error ? writeError.message : String(writeError));
    }
    appendJournal(caller.workspace, caller.cell.cellId, {
      event: "barrier-failed",
      member: caller.member,
      branch: "throw",
      detail,
      fenced,
      forceEligible: fenced === "written",
      retry: "cellwork_dispatch {unfence:[{member: " + JSON.stringify(caller.member) + ", force: true}]}"
    }, now);
  };
  const parentSessionOf = (agent) => {
    const handle = typeof agent === "object" && agent !== null ? agent : undefined;
    const session = typeof handle?.session === "object" && handle.session !== null ? handle.session : undefined;
    const header = typeof session?.header === "object" && session.header !== null ? session.header : undefined;
    return typeof header?.parentSession === "string" ? header.parentSession : "";
  };
  const alreadyBoundHandleOf = (workspace, cell, memberName, recordedSessionId) => {
    if (recordedSessionId === "")
      return;
    const board = boardOf(workspace, cell);
    const seat = board.record === undefined ? undefined : seatRowOf(board.record, memberName);
    const handle = typeof seat?.executorRef === "string" ? seat.executorRef : "";
    if (handle === "" || handle === recordedSessionId)
      return;
    const seam = dsh.liveAgentExact;
    if (typeof seam !== "function")
      return;
    try {
      return seam.call(dsh, handle) === undefined ? undefined : handle;
    } catch {
      return;
    }
  };
  const runBarrier = async (agent) => {
    const caller = callerContext(dsh, { agent }, { teams });
    if (caller.cell === null || caller.member === "")
      return;
    const cell = caller.cell;
    const member = cell.members[caller.member];
    if (member === undefined || !member.handoffReady)
      return;
    const boundHandle = alreadyBoundHandleOf(caller.workspace, cell, caller.member, member.sessionId);
    if (boundHandle !== undefined) {
      appendJournal(caller.workspace, cell.cellId, {
        event: "barrier-skipped",
        member: caller.member,
        branch: "reseed-already-bound",
        handle: boundHandle,
        recordedSessionId: member.sessionId,
        reconcileRequired: true,
        reason: "the TEAM row already names the LIVE child " + JSON.stringify(boundHandle) + " for this seat while the CELL row records " + JSON.stringify(member.sessionId) + ", so no second child was spawned and neither record was rewritten",
        retry: "cellwork_dispatch {rebind:[{member:" + JSON.stringify(caller.member) + ", handle:" + JSON.stringify(boundHandle) + "}], unfence:[" + JSON.stringify(caller.member) + "]} mirrors the bound handle into the CELL row and clears a give-up fence if one is present — `unfence` alone never re-points executorRef"
      }, new Date);
      deps.warn("[mpd-cellwork] the compaction barrier skipped " + caller.member + ": the TEAM row already names the live child " + boundHandle + " (the CELL row records " + member.sessionId + "); no second child was spawned");
      return;
    }
    const key = caller.cell.cellId + "/" + caller.member;
    if (inFlight.has(key))
      return;
    inFlight.add(key);
    try {
      let handoffText = "";
      try {
        handoffText = readFileSync9(handoffPath(caller.workspace, caller.cell.cellId, caller.member, member.handoffs), "utf8");
      } catch {
        handoffText = "(the handoff document could not be read back; the journal names its path)";
      }
      const parentSessionId = parentSessionOf(agent);
      const result = await promoteAfterHandoff({
        dsh,
        agent,
        memberName: caller.member,
        sessionId: member.sessionId,
        parentSessionId,
        cell: caller.cell,
        worktreeTeamId: boardOf(caller.workspace, cell).teamId,
        config,
        handoffText,
        nextStep: nextStepOf(handoffText),
        injectDirective: (text2) => {
          try {
            dsh.injectAgentMessage(agent, dsh.userMessage({ text: text2, source: { kind: "mpd-cellwork", reason: "promotion" } }));
          } catch (error) {
            deps.warn("[mpd-cellwork] the promotion directive could not be injected: " + (error instanceof Error ? error.message : String(error)));
          }
        },
        sleep: (ms) => new Promise((resolve5) => setTimeout(resolve5, ms)),
        worktreeCwd: (input) => {
          try {
            const service = deps.ctx.get?.("mpdWorktree", false);
            if (typeof service?.cwdForMember !== "function")
              return;
            return service.cwdForMember({ agent }, input) ?? undefined;
          } catch {
            return;
          }
        },
        bindSeat: async (input) => bindReseededSeat({
          workspace: caller.workspace,
          teamId: cell.teamId,
          memberName: caller.member,
          previousSessionId: input.previousSessionId,
          newHandle: input.handle
        }),
        deliverDirective: async (authority, handle, text2) => {
          const send = sendThroughExecutor(dsh.teamExecutor(), authority);
          if (send === undefined)
            throw new Error("this composition exposes no team executor, so the fresh child could not be messaged by handle");
          await send(handle, text2);
        }
      });
      const now = new Date;
      const fresh = readCell(caller.workspace, caller.cell.cellId);
      if (!fresh.ok) {
        appendJournal(caller.workspace, caller.cell.cellId, {
          event: "barrier-record-unreadable",
          member: caller.member,
          path: fresh.path,
          detail: fresh.detail,
          fenced: "not-persisted",
          forceEligible: false,
          recovery: "the record was NOT rewritten: this run wrote no fence and no seat row. Repair " + fresh.path + " first; the barrier re-runs on the member's next turn-end.",
          retry: "no forced clear is available yet: this run persisted no fence AND the seat carries no written bound. Repair " + fresh.path + " first; ONCE a written bound exists (`barrierFailures` at compactionRetries, or a `checkpointSince` older than checkpointPendingMaxMs), cellwork_dispatch {unfence:[{member: " + JSON.stringify(caller.member) + ", force: true}]} is the lever"
        }, now);
        deps.warn("[mpd-cellwork] the compaction barrier could not re-read " + fresh.path + ": " + fresh.detail + " — nothing was written; the fence is not persisted");
        return;
      }
      const barrierRow = memberAfterBarrier(fresh.state.members[caller.member] ?? member, result, config.compactionRetries);
      const cellReopened = barrierRow.fenced !== true;
      const plane = cellReopened ? await reopenPlaneSeat(caller.cell.captainSessionId, caller.member) : { plane: "skipped-fenced", planeReason: "this barrier FENCED the CELL seat on the same run (the retry bound gave up), so the TEAM seat stays closed with it" };
      const settled = readCell(caller.workspace, caller.cell.cellId);
      if (!settled.ok)
        deps.warn("[mpd-cellwork] the compaction barrier could not re-read " + settled.path + " after the plane call: " + settled.detail + " — merging into the pre-await snapshot");
      const base = settled.ok ? settled.state : fresh.state;
      const updated = memberAfterBarrier(base.members[caller.member] ?? member, result, config.compactionRetries);
      const next = { ...base, members: { ...base.members, [caller.member]: updated } };
      if (cellReopened) {
        appendJournal(caller.workspace, caller.cell.cellId, {
          event: "member-unfenced",
          member: caller.member,
          by: "barrier",
          plane: plane.plane,
          ...plane.planeReason === undefined ? {} : { planeReason: plane.planeReason },
          ...plane.plane === "refused" ? { retry: planeRetryOf(caller.member) } : {}
        }, now);
      } else if (result.outcome !== "refused") {
        appendJournal(caller.workspace, caller.cell.cellId, {
          event: "plane-reopen-skipped",
          member: caller.member,
          by: "barrier",
          plane: plane.plane,
          ...plane.planeReason === undefined ? {} : { planeReason: plane.planeReason }
        }, now);
      }
      if (result.outcome === "refused")
        appendJournal(caller.workspace, caller.cell.cellId, checkpointUnrecoverableEntry(caller.member, result), now);
      if (result.outcome === "reseeded") {
        appendJournal(caller.workspace, caller.cell.cellId, {
          event: "seat-rebound",
          member: caller.member,
          previousSessionId: member.sessionId,
          newHandle: result.newHandle ?? "",
          plane: result.bindPlane ?? "absent",
          tasks: result.boundTasks ?? 0,
          cellFenced: cellReopened ? false : true,
          ...result.displacedExecutorRef === undefined ? {} : { displacedExecutorRef: result.displacedExecutorRef, displacedUnproven: result.displacedUnproven === true }
        }, now);
      }
      if (result.outcome === "reseeded") {
        appendJournal(caller.workspace, caller.cell.cellId, {
          event: "member-reseeded",
          member: caller.member,
          previousSessionId: member.sessionId,
          newSessionId: result.newHandle ?? "",
          retired: result.retired === true,
          ...result.retirement === undefined ? {} : { retirement: result.retirement },
          ...result.retirementReason === undefined ? {} : { retirementReason: result.retirementReason },
          plane: plane.plane,
          directiveDelivered: result.directiveDelivered === true,
          ...result.directiveError === undefined ? {} : { directiveError: result.directiveError },
          ...result.displacedExecutorRef === undefined ? {} : { displacedExecutorRef: result.displacedExecutorRef, displacedUnproven: result.displacedUnproven === true }
        }, now);
      }
      if (result.outcome === "reseeded" && result.parentSource !== undefined) {
        appendJournal(caller.workspace, caller.cell.cellId, {
          event: "reseed-parent",
          member: caller.member,
          parentSource: result.parentSource,
          parentSessionId: result.parentSessionId ?? "",
          originalParentSessionId: parentSessionId,
          newHandle: result.newHandle ?? ""
        }, now);
      }
      transition(caller.workspace, next, compactionJournalEntry(caller.member, result), now);
    } finally {
      inFlight.delete(key);
    }
  };
  const stopDispose = dsh.onEvent("agent/turn-stopping", (payload) => {
    try {
      const agent = typeof payload === "object" && payload !== null ? payload.agent : undefined;
      if (agent === undefined || agent === null)
        return;
      return runBarrier(agent).catch((error) => {
        recordBarrierFailure(agent, error);
        deps.warn("[mpd-cellwork] the compaction barrier failed: " + (error instanceof Error ? error.message : String(error)));
      });
    } catch (error) {
      deps.warn("[mpd-cellwork] the turn-stopping listener failed: " + (error instanceof Error ? error.message : String(error)));
      return;
    }
  });
  if (typeof stopDispose === "function")
    disposers.push(stopDispose);
  return disposers;
}

// packages/mpd-cellwork-plugin/src/index.ts
var name = "mpd-cellwork";
var inject = dshSeamInject(DSH_SEAM_TOOLS, DSH_SEAM_COMMANDS);
function configValue(ctx, dottedKey) {
  const service = ctx.get?.("mpdConfig", false);
  if (service === undefined || typeof service.get !== "function")
    return;
  try {
    return service.get(dottedKey);
  } catch {
    return;
  }
}
function teamsService(ctx) {
  const service = ctx.get?.("mpdTeams", false);
  if (typeof service !== "object" || service === null)
    return;
  return service;
}
function projectAdmission(ctx) {
  const service = ctx.get?.("mpdProjectIdentity", false);
  if (typeof service !== "object" || service === null || !("admitCell" in service) || typeof service.admitCell !== "function")
    return;
  return service;
}
function personaOf(ctx, label) {
  const service = ctx.get?.("mpdRoles", false);
  if (service === undefined || typeof service.get !== "function")
    return null;
  try {
    const role = service.get(label);
    return role !== null && role !== undefined && typeof role.persona === "string" && role.persona.trim() !== "" ? role.persona : null;
  } catch {
    return null;
  }
}
function teamRecordOf2(ctx, workspace, teamId) {
  if (teamId === "" || workspace === "")
    return;
  const record = teamsService(ctx)?.get?.(workspace, teamId);
  return typeof record === "object" && record !== null ? record : undefined;
}
function teamCounts(record) {
  if (record === undefined)
    return { members: 0, tasks: 0 };
  return {
    members: Array.isArray(record.members) ? record.members.length : 0,
    tasks: Array.isArray(record.tasks) ? record.tasks.length : 0
  };
}
function memberDivergence(record, state) {
  if (record === undefined)
    return { missingFromCell: [], missingFromTeam: [], inSync: true };
  const liveRows = [];
  for (const row of Array.isArray(record.members) ? record.members : []) {
    if (typeof row === "object" && row !== null && typeof row.name === "string" && row.name !== "")
      liveRows.push(row.name);
  }
  const liveKeys = new Set(liveRows.map((name2) => roleKey(name2)));
  const cellRows = Object.values(state.members).map((member) => member.name).filter((name2) => name2 !== "");
  const cellKeys = new Set(cellRows.map((name2) => roleKey(name2)));
  const missingFromCell = liveRows.filter((name2) => !cellKeys.has(roleKey(name2)));
  const missingFromTeam = cellRows.filter((name2) => !liveKeys.has(roleKey(name2)));
  return { missingFromCell, missingFromTeam, inSync: missingFromCell.length === 0 && missingFromTeam.length === 0 };
}
function liveTasks(record) {
  if (record === undefined || !Array.isArray(record.tasks))
    return [];
  const live = record.tasks.filter((task) => typeof task === "object" && task !== null);
  return live.filter((task) => task.status === "claimed" || task.status === "in_progress").map((task) => String(task.id ?? "?") + " (" + String(task.subject ?? "") + ")");
}
function liveSubcellIds(workspace, ids) {
  const live = [];
  for (const id of ids) {
    const child = readCell(workspace, id);
    if (child.ok && child.state.phase !== "stopped")
      live.push(id);
  }
  return live;
}
function refusalText3(failure) {
  return "the cell record at " + failure.path + " cannot be read (" + failure.reason + ": " + failure.detail + ") — nothing was changed; repair or archive that file first";
}
function memberLineOf(member) {
  const liveness = typeof member.liveness === "string" ? member.liveness : "";
  return String(member.name) + "[" + String(member.mode) + (member.planning === true ? ",planning" : "") + (member.grown === true ? ",grown" : "") + (member.adopted === true ? ",adopted" : "") + (liveness !== "" && liveness !== "live" ? "," + liveness : "") + (member.closed === true ? ",closed" : "") + (member.deadReseed === true ? ",dead-reseed" : "") + (member.unverified === true ? ",unverified" : "") + (member.forceEligible === true ? ",force-eligible" : "") + "]";
}
function render2(value) {
  const result = typeof value === "object" && value !== null ? value : {};
  if (result.ok === false)
    return textBlock("cellwork refused: " + String(result.error ?? "unknown refusal") + (typeof result.path === "string" ? `
state: ` + result.path : ""));
  if ("alreadyStarted" in result) {
    return textBlock("cellwork start " + String(result.cellId) + ": phase " + String(result.phase) + (result.staged === true ? " — team " + String(result.teamId) + ": " + String(result.teamMembers) + " member(s), " + String(result.teamTasks) + " task(s)" : " — no approved team yet") + (result.alreadyStarted === true ? " (already started)" : ""));
  }
  if ("inProgress" in result || "forced" in result) {
    return textBlock("cellwork stopped " + String(result.cellId) + " — archived" + (result.forced === true ? " (forced)" : "") + ", reason: " + String(result.reason ?? "") + (typeof result.teamId === "string" && result.teamId !== "" ? `
  team LEFT RUNNING: ` + result.teamId + " — the cell does not end it; end it with " + String(result.endTeamCommand) : ""));
  }
  if ("members" in result) {
    const members = Array.isArray(result.members) ? result.members : [];
    const seats = typeof result.seats === "object" && result.seats !== null ? result.seats : undefined;
    return textBlock("cellwork " + String(result.cellId) + " — phase " + String(result.phase) + (result.archived === true ? " (archived)" : "") + `
  objective: ` + String(result.objective) + `
  captain: ` + String(result.captainSessionId) + (result.seat === null ? "" : " · you: " + String(result.seat.name) + " (" + String(result.seat.mode) + ")") + `
  requirements rev ` + String(result.requirementsRevision) + " · split rev " + String(result.splitRevision ?? "-") + (result.splitStale === true ? " (STALE)" : "") + `
  team: ` + (String(result.teamId) === "" ? "none approved" : String(result.teamId) + " (" + String(result.boardResolution ?? "?") + ") — " + String(result.teamMembers) + " member(s), " + String(result.teamTasks) + " task(s)") + (typeof result.recordedTeamId === "string" && result.recordedTeamId !== "" && result.recordedTeamId !== result.teamId ? `
  the cell record names team ` + result.recordedTeamId + " (stale; the board above is what the dispatcher uses)" : "") + (typeof result.boardResolutionNote === "string" ? `
  ` + result.boardResolutionNote : "") + (seats === undefined ? "" : `
  seats: ` + String(seats.execution) + " execution / " + String(seats.planning) + " planning · caps " + String(seats.cap) + "/" + String(seats.capPerRole) + " · grown " + String(seats.grown)) + `
  members (` + members.length + "): " + (members.length === 0 ? "-" : members.map(memberLineOf).join(", ")) + `
  checkpoints injected: ` + String(result.checkpoints) + `
  state: ` + String(result.statePath));
  }
  return textBlock(JSON.stringify(value, null, 2));
}
function argString3(args, key) {
  const value = args[key];
  return typeof value === "string" ? value.trim() : "";
}
function apply(ctx, config = {}) {
  const dsh = resolveDshAdapter(ctx);
  const warn = (line) => {
    dsh.rowLog("mpd-cellwork", line);
  };
  const cfg = resolveCellworkConfig(config, (dottedKey) => configValue(ctx, dottedKey), warn);
  const disposers = [];
  const guard = installCellworkGuard(dsh, {
    seatOf: (exec) => callerContext(dsh, exec, { teams: () => teamsService(ctx), adopt: false }).seat,
    warn
  });
  if (guard.dispose !== undefined)
    disposers.push(guard.dispose);
  disposers.push(dsh.registerTool({
    name: "cellwork_status",
    description: "Report one cell: phase, objective, captain, requirements/split revisions, members with their modes, their seat LIVENESS (`live`/`dead`/`unknown` from the identity registry) and the shared closure reading (`closed`, `forceEligible`, `forceRefusal`, `suspect`, `deadReseed`, `unverified`), injected checkpoints, the live team's member/task counts and the on-disk paths. Defaults to the workspace's ACTIVE cell; pass `cellId` to read another. Never transitions the cell: its ONE write is ADOPTING a live team seat the record never learned, so a member added mid-run is reportable.",
    parameters: {
      type: "object",
      properties: { cellId: { type: "string", description: "The cell to report; omitted reads the workspace's active cell." } },
      additionalProperties: false
    },
    output: {
      schema: {
        type: "object",
        properties: {
          ok: { type: "boolean" },
          error: { type: "string" },
          path: { type: "string" },
          cellId: { type: "string" },
          phase: { type: "string" },
          archived: { type: "boolean" },
          objective: { type: "string" },
          captainSessionId: { type: "string" },
          depth: { type: "number" },
          parentCellId: { oneOf: [{ type: "string" }, { type: "null" }] },
          teamId: { type: "string", description: "The RESOLVED execution board the counts came from (§7.1), not necessarily the id the cell record carries." },
          recordedTeamId: { type: "string", description: "The team id the CELL RECORD names; differs from `teamId` exactly when the record is stale." },
          planningTeamId: { type: "string", description: 'The staging team the record preserved, or "" when it carries none.' },
          boardResolution: { type: "string", description: "Which evidence named the reported board: `plane` | `activated-tasks` | `state.teamId` | `planningTeamId` | `none`." },
          disagreement: { type: "boolean", description: "True when the cell record's teamId and the winning resolution name DIFFERENT teams; the note names both." },
          boardResolutionNote: { type: "string", description: "The disagreement sentence naming BOTH ids and the resolution that won; absent when they agree (§7.1)." },
          seats: {
            type: "object",
            description: "The seat projection (§4.2): execution seats (planning excluded), planning seats, the two caps and the grown count.",
            properties: {
              execution: { type: "number" },
              planning: { type: "number" },
              cap: { type: "number" },
              capPerRole: { type: "number" },
              grown: { type: "number" }
            }
          },
          requirementsRevision: { type: "number" },
          splitRevision: { oneOf: [{ type: "number" }, { type: "null" }] },
          splitStale: { type: "boolean" },
          startedAt: { type: "string" },
          members: { type: "array", items: { type: "object" } },
          checkpoints: { type: "number" },
          seat: { oneOf: [{ type: "object" }, { type: "null" }] },
          teamMembers: { type: "number" },
          teamTasks: { type: "number" },
          splitTaskId: { type: "string" },
          memberDivergence: {
            type: "object",
            properties: {
              missingFromCell: { type: "array", items: { type: "string" } },
              missingFromTeam: { type: "array", items: { type: "string" } },
              inSync: { type: "boolean" }
            },
            required: ["missingFromCell", "missingFromTeam", "inSync"]
          },
          cellDir: { type: "string" },
          statePath: { type: "string" },
          journalPath: { type: "string" },
          requirementsPath: { type: "string" }
        },
        required: ["ok"]
      },
      render: (_args, value) => render2(value)
    },
    execute: (args, exec) => {
      const caller = callerContext(dsh, exec, { teams: () => teamsService(ctx) });
      if (caller.workspace === "")
        return { ok: false, error: "cellwork_status: the workspace root could not be resolved for this call" };
      const requested = argString3(readArgs3(args), "cellId");
      let state;
      if (requested === "") {
        if (caller.refusal !== null)
          return { ok: false, error: refusalText3(caller.refusal), path: caller.refusal.path };
        if (caller.cell === null)
          return { ok: false, error: "cellwork_status: no cell is active in this workspace — start one with `/cellwork <objective>`" };
        state = caller.cell;
      } else {
        const single = readCell(caller.workspace, requested);
        if (!single.ok)
          return { ok: false, error: refusalText3(single), path: single.path };
        state = single.state;
      }
      const board = resolveCellTeam({ workspace: caller.workspace, cell: state, teams: teamsService(ctx), recordFor: (teamId) => teamRecordOf2(ctx, caller.workspace, teamId) });
      const teamRecord = board.record;
      const counts = teamCounts(teamRecord);
      const seats = seatProjectionOf(state, cfg);
      const now = new Date;
      return {
        ok: true,
        cellId: state.cellId,
        phase: state.phase,
        archived: state.archived,
        objective: state.objective,
        captainSessionId: state.captainSessionId,
        depth: state.depth,
        parentCellId: state.parentCellId,
        teamId: board.teamId,
        recordedTeamId: board.recordedTeamId,
        planningTeamId: board.planningTeamId,
        boardResolution: board.resolution,
        disagreement: board.disagreement,
        ...board.note === undefined ? {} : { boardResolutionNote: board.note },
        requirementsRevision: state.requirementsRevision,
        splitRevision: state.splitRevision,
        splitStale: state.splitStale,
        startedAt: state.startedAt,
        members: Object.values(state.members).map((member) => {
          const since = checkpointSinceOf(state, member);
          const reading = seatForceReadingOf({
            member,
            seat: planeSeatOf(teamRecord, member.name),
            ...since === undefined ? {} : { checkpointSince: since },
            liveness: seatLivenessOf(dsh, member.sessionId, state.captainSessionId),
            now,
            retryBound: cfg.compactionRetries,
            staleMs: cfg.checkpointPendingMaxMs
          });
          return {
            name: member.name,
            role: member.role,
            mode: member.mode,
            sessionId: member.sessionId,
            liveness: reading.liveness,
            ...member.fenced === true ? { fenced: true, ...member.fencedReason === undefined ? {} : { fencedReason: member.fencedReason } } : {},
            closed: reading.closed,
            ...reading.suspect ? { suspect: true } : {},
            ...reading.deadReseed ? { deadReseed: true } : {},
            ...reading.unverified ? { unverified: true } : {},
            ...reading.pendingMs === undefined ? {} : { pendingMs: reading.pendingMs },
            forceEligible: reading.forceEligible,
            ...reading.refusal === undefined ? {} : { forceRefusal: reading.refusal },
            ...member.adopted === true ? { adopted: true } : {},
            ...member.grown === true ? { grown: true } : {},
            ...isPlanningSeatName(member.name) ? { planning: true } : {}
          };
        }),
        checkpoints: state.checkpoints.length,
        seat: caller.seat === undefined ? null : { name: caller.seat.name, mode: caller.seat.mode },
        teamMembers: counts.members,
        teamTasks: counts.tasks,
        seats: { execution: seats.execution, planning: seats.planning, cap: seats.cap, capPerRole: seats.capPerRole, grown: seats.grown },
        splitTaskId: state.splitTaskId ?? "",
        memberDivergence: memberDivergence(teamRecord, state),
        cellDir: cellDir(caller.workspace, state.cellId),
        statePath: statePath(caller.workspace, state.cellId),
        journalPath: journalPath(caller.workspace, state.cellId),
        requirementsPath: requirementsPath(caller.workspace, state.cellId)
      };
    }
  }));
  disposers.push(dsh.registerTool({
    name: "cellwork_start",
    description: "Open the REQUIREMENTS phase of the ACTIVE cell (captain only): validates the cell and the caller, stamps `startedAt`, writes the journal entry and reports the live team. A cell is created by `/cellwork` ALONE — this tool never starts the mode and never creates a cell. Idempotent: a second call reports the first one's result.",
    parameters: {
      type: "object",
      properties: {},
      additionalProperties: false
    },
    output: {
      schema: {
        type: "object",
        properties: {
          ok: { type: "boolean" },
          error: { type: "string" },
          path: { type: "string" },
          cellId: { type: "string" },
          phase: { type: "string" },
          startedAt: { type: "string" },
          teamId: { type: "string" },
          staged: { type: "boolean" },
          teamMembers: { type: "number" },
          teamTasks: { type: "number" },
          alreadyStarted: { type: "boolean" },
          statePath: { type: "string" }
        },
        required: ["ok"]
      },
      render: (_args, value) => render2(value)
    },
    execute: async (_args, exec) => {
      const caller = callerContext(dsh, exec, { teams: () => teamsService(ctx) });
      if (caller.refusal !== null)
        return { ok: false, error: refusalText3(caller.refusal), path: caller.refusal.path };
      if (caller.cell === null || caller.cell === undefined)
        return { ok: false, error: "cellwork_start: no cell is active in this workspace — a cell is created by `/cellwork <objective>` and by nothing else" };
      const state = caller.cell;
      if (caller.sessionId === "" || caller.sessionId !== state.captainSessionId) {
        return { ok: false, error: "cellwork_start is CAPTAIN-ONLY: the captain of " + state.cellId + " is session " + state.captainSessionId + ", which is not this caller" };
      }
      if (state.phase === "stopped")
        return { ok: false, error: "cellwork_start: " + state.cellId + " is stopped and archived — start a new cell with `/cellwork <objective>`" };
      const now = new Date;
      const alreadyStarted = state.startedAt !== "";
      const next = alreadyStarted ? state : { ...state, startedAt: now.toISOString(), phase: state.phase === "requirements" ? "requirements" : state.phase };
      if (!alreadyStarted) {
        recordTransition(caller.workspace, next, { event: "start", phase: next.phase, captainSessionId: state.captainSessionId }, now);
      }
      let stagedState = next;
      if (next.teamId === "" || next.phase === "requirements" && !next.splitTaskId && typeof teamRecordOf2(ctx, caller.workspace, next.teamId)?.planId === "string") {
        let fixedRoster;
        try {
          fixedRoster = fixedRosterOf(ctx, dsh.workspaceRoot(exec), caller.sessionId);
        } catch (error) {
          return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
        const staged = await stagePlanningTeam({
          dsh,
          workspace: caller.workspace,
          cell: next,
          captainAgent: exec.agent,
          personaFor: (label) => personaOf(ctx, label),
          teams: () => teamsService(ctx),
          config: cfg,
          ...fixedRoster === undefined ? {} : { fixedRoster },
          now
        });
        if (!staged.ok) {
          const partialState = { ...next, teamId: staged.teamId ?? next.teamId, members: { ...next.members, ...staged.members ?? {} }, splitTaskId: staged.tasks?.splitId ?? next.splitTaskId ?? "" };
          recordTransition(caller.workspace, partialState, { event: "planning-team-partial", teamId: partialState.teamId, planName: staged.planName ?? "", members: Object.keys(staged.members ?? {}), splitTaskId: partialState.splitTaskId ?? "", error: staged.error ?? "", ...staged.ownerRepairError === undefined ? {} : { ownerRepairError: staged.ownerRepairError } }, now);
          return { ok: false, error: (staged.error ?? "cellwork_start: staging the planning team failed") + " — the partial plan slot is recorded on this cell; call `cellwork_start` again and it RESUMES that slot" };
        }
        stagedState = { ...next, teamId: staged.teamId ?? next.teamId, members: { ...next.members, ...staged.members ?? {} }, splitTaskId: staged.tasks?.splitId ?? next.splitTaskId ?? "" };
        recordTransition(caller.workspace, stagedState, { event: "planning-team-staged", teamId: stagedState.teamId, members: Object.keys(staged.members ?? {}), tasks: staged.tasks ?? {}, splitTaskId: stagedState.splitTaskId ?? "", ...staged.ownerRepaired === true ? { splitTicketOwnerRepaired: staged.tasks?.splitId ?? "" } : {}, ...staged.ownerRepairError === undefined ? {} : { ownerRepairError: staged.ownerRepairError } }, now);
      }
      const counts = teamCounts(teamRecordOf2(ctx, caller.workspace, stagedState.teamId));
      return {
        ok: true,
        cellId: stagedState.cellId,
        phase: stagedState.phase,
        startedAt: stagedState.startedAt,
        teamId: stagedState.teamId,
        staged: stagedState.teamId !== "",
        teamMembers: counts.members,
        teamTasks: counts.tasks,
        alreadyStarted,
        statePath: statePath(caller.workspace, stagedState.cellId)
      };
    }
  }));
  disposers.push(dsh.registerTool({
    name: "cellwork_stop",
    description: "End the mode (captain only): ARCHIVES the cell (no deletion), clears the guard and gives every tool back. REFUSES while a cell task is claimed or in_progress unless `force:true`, and a forced stop is journaled as such.",
    parameters: {
      type: "object",
      properties: {
        force: { type: "boolean", description: "Stop even with live tasks; the exception is recorded in the journal." },
        reason: { type: "string", description: "One line answering why the cell ends." },
        cellId: { type: "string", description: "The cell to stop; omitted uses the workspace's active cell." }
      },
      additionalProperties: false
    },
    output: {
      schema: {
        type: "object",
        properties: {
          ok: { type: "boolean" },
          error: { type: "string" },
          path: { type: "string" },
          cellId: { type: "string" },
          archived: { type: "boolean" },
          forced: { type: "boolean" },
          reason: { type: "string" },
          inProgress: { type: "array", items: { type: "string" } },
          teamId: { type: "string", description: "The RESOLVED execution team this stop leaves behind; the cell does NOT end it by itself (product decision, §7.1a)." },
          endTeamCommand: { type: "string", description: 'The exact retry verb that ends the left-behind team: agent_teams_control {action:"end", team_id:<id>}.' },
          statePath: { type: "string" }
        },
        required: ["ok"]
      },
      render: (_args, value) => render2(value)
    },
    execute: async (args, exec) => {
      const input = readArgs3(args);
      const caller = callerContext(dsh, exec, { teams: () => teamsService(ctx) });
      const workspace = caller.workspace;
      if (workspace === "")
        return { ok: false, error: "cellwork_stop: the workspace root could not be resolved for this call" };
      const requested = argString3(input, "cellId");
      let state;
      if (requested === "") {
        if (caller.refusal !== null)
          return { ok: false, error: refusalText3(caller.refusal), path: caller.refusal.path };
        if (caller.cell === null)
          return { ok: false, error: "cellwork_stop: no cell is active in this workspace" };
        state = caller.cell;
      } else {
        const single = readCell(workspace, requested);
        if (!single.ok)
          return { ok: false, error: refusalText3(single), path: single.path };
        state = single.state;
      }
      if (caller.sessionId === "" || caller.sessionId !== state.captainSessionId) {
        return { ok: false, error: "cellwork_stop is CAPTAIN-ONLY: the captain of " + state.cellId + " is session " + state.captainSessionId + ", which is not this caller" };
      }
      if (state.phase === "stopped") {
        const stoppedBoard = resolveCellTeam({ workspace, cell: state, teams: teamsService(ctx), recordFor: (teamId) => teamRecordOf2(ctx, workspace, teamId) });
        return {
          ok: true,
          cellId: state.cellId,
          archived: true,
          forced: false,
          reason: state.stopReason === "" ? "already stopped" : state.stopReason,
          inProgress: [],
          teamId: stoppedBoard.teamId,
          endTeamCommand: stoppedBoard.teamId === "" ? "" : 'agent_teams_control {action:"end", team_id:"' + stoppedBoard.teamId + '"}',
          statePath: statePath(workspace, state.cellId)
        };
      }
      const liveChildren = liveSubcellIds(workspace, state.subcellIds);
      if (liveChildren.length > 0 && input.force !== true) {
        return { ok: false, error: "cellwork_stop refused: " + String(liveChildren.length) + " sub-cell(s) of " + state.cellId + " are still active (" + liveChildren.join(", ") + '). Stop each one first, by id and as ITS captain (`cellwork_stop {cellId: "..."}`), or pass force:true with a reason — a forced stop is journaled' };
      }
      const board = resolveCellTeam({ workspace, cell: state, teams: teamsService(ctx), recordFor: (teamId) => teamRecordOf2(ctx, workspace, teamId) });
      const inProgress = liveTasks(board.record);
      const forced = input.force === true;
      if (inProgress.length > 0 && !forced) {
        return { ok: false, error: "cellwork_stop refused: " + String(inProgress.length) + " task(s) are still being worked (" + inProgress.join("; ") + "). Let them finish, fail them on the board, or pass force:true with a reason — a forced stop is journaled" };
      }
      const now = new Date;
      const reason = argString3(input, "reason") === "" ? forced ? "forced stop" : "stopped by the captain" : argString3(input, "reason");
      await stopConsultCleanup?.({ cellId: state.cellId, teamId: board.teamId === "" ? state.teamId : board.teamId, workspace });
      const stopped = { ...state, phase: "stopped", archived: true, stopReason: reason };
      recordTransition(workspace, stopped, { event: "stop", reason, forced, inProgress, ...board.teamId === "" ? {} : { teamId: board.teamId } }, now);
      const endTeamCommand = board.teamId === "" ? "" : 'agent_teams_control {action:"end", team_id:"' + board.teamId + '"}';
      return { ok: true, cellId: state.cellId, archived: true, forced, reason, inProgress, teamId: board.teamId, endTeamCommand, statePath: statePath(workspace, state.cellId) };
    }
  }));
  disposers.push(dsh.registerTool({
    name: "cellwork_open",
    description: "The PROGRAMMATIC cell entry: create one cell for an objective and return its activation directive. CAPTAIN-ONLY (a member or a delegated child may not open a second front); reuses an active cell when the captain, objective and mandate match, with project admission required for a replay without a mandate; a `mandate` is accepted only when `.mpd/autoproject/<runId>/escalation.json` exists. `/cellwork` is the same path with a live turn to submit into.",
    parameters: {
      type: "object",
      properties: {
        objective: { type: "string", description: "The objective, in the user's terms." },
        mandate: { type: "string", description: "The autoproject run id whose escalation.json authorises this cell." }
      },
      required: ["objective"],
      additionalProperties: false
    },
    output: {
      schema: {
        type: "object",
        properties: {
          ok: { type: "boolean" },
          error: { type: "string" },
          path: { type: "string" },
          cellId: { type: "string" },
          phase: { type: "string" },
          statePath: { type: "string" },
          directive: { type: "string" },
          injected: { type: "boolean" }
        },
        required: ["ok"]
      },
      render: (_args, value) => render2(value)
    },
    execute: async (args, exec) => {
      const workspace = dsh.workspaceRoot(exec);
      const sessionId = sessionIdOf(exec.agent);
      const refusal = nonCaptainCallerReason(exec.agent);
      if (refusal !== undefined)
        return { ok: false, error: "cellwork_open is CAPTAIN-ONLY: " + refusal };
      const argv = readArgs3(args);
      if (argv.mandate !== undefined && typeof argv.mandate !== "string")
        return { ok: false, error: "cellwork_open: mandate must be a string run id" };
      const outcome = openCell({
        workspace,
        admission: projectAdmission(ctx),
        objective: String(argv.objective ?? ""),
        captainSessionId: sessionId,
        ...argv.mandate === undefined ? {} : { mandate: argv.mandate },
        now: new Date
      });
      if (!outcome.ok)
        return { ok: false, error: outcome.error, ...outcome.path === undefined ? {} : { path: outcome.path } };
      let injected = false;
      if (outcome.needsDirective) {
        try {
          dsh.injectAgentMessage(exec.agent, dsh.userMessage({ text: outcome.directive, source: { kind: "mpd-cellwork", reason: "activation-directive" } }));
          injected = true;
        } catch {
          injected = false;
        }
      }
      return { ok: true, cellId: outcome.cellId, phase: outcome.phase, statePath: outcome.statePath, directive: outcome.directive, injected };
    }
  }));
  const runCellworkCommand = (invocation) => {
    const objective = String(invocation?.rawInput ?? "").trim();
    if (objective === "")
      return { kind: "error", text: CELLWORK_USAGE };
    const workspace = dsh.workspaceRoot({ agent: invocation?.agent });
    const outcome = openCell({
      workspace,
      admission: projectAdmission(ctx),
      objective,
      captainSessionId: sessionIdOf(invocation?.agent),
      now: new Date,
      submit: (text2) => invocation?.submit?.(dsh.userMessage({ text: text2, source: { kind: "mpd-cellwork", reason: "activation-directive" } })) === true
    });
    return outcome.ok ? { kind: "success", text: outcome.replayed === true ? "cellwork already active: " + outcome.cellId : "cellwork active: " + outcome.cellId + " — the activation directive was submitted as this agent's next turn" } : { kind: "error", text: outcome.error };
  };
  let stopConsultCleanup;
  disposers.push(...installCellworkFlow({ dsh, ctx, config: cfg, warn, onConsultStop: (hook) => {
    stopConsultCleanup = hook;
  } }));
  disposers.push(...installCellworkProtocol({ dsh, ctx, config: cfg, warn }));
  const command = { name: "cellwork", description: "Start cell-work for an objective: a dedicated planner interview, a measured task split, and a team that dispatches, hands off, compacts and promotes (captain dispatches only).", input: { hint: "objective" }, handler: runCellworkCommand };
  disposers.push(dsh.registerCommand(command));
  if (typeof ctx.effect === "function")
    ctx.effect(() => () => {
      for (const dispose of disposers)
        dispose();
    }, "mpd-cellwork.registrations");
  warn("[mpd-cellwork] mounted: guard=" + (guard.installed ? "on" : "OFF(" + String(guard.reason ?? "?") + ")") + " depthMax=" + String(cfg.depthMax) + " checkpointRatio=" + String(cfg.checkpointRatio) + " windowFraction=" + String(cfg.windowFraction) + " windowOverride=" + String(cfg.windowOverride ?? "none"));
}
function nonCaptainCallerReason(agent) {
  const handle = typeof agent === "object" && agent !== null ? agent : undefined;
  const session = typeof handle?.session === "object" && handle.session !== null ? handle.session : undefined;
  const header = typeof session?.header === "object" && session.header !== null ? session.header : undefined;
  const id = typeof session?.id === "string" && session.id !== "" ? session.id : "(unknown session)";
  if (header === undefined)
    return;
  if (header.origin === "subagent")
    return "session " + id + " was recorded as a delegated subagent, so it cannot open a cell of its own";
  if (typeof header.parentSession === "string" && header.parentSession !== "")
    return "session " + id + " is a child of session " + header.parentSession + ", so it cannot open a cell of its own";
  if (typeof header.delegationDepth === "number" && header.delegationDepth > 0)
    return "session " + id + " sits at delegation depth " + String(header.delegationDepth) + ", so it cannot open a cell of its own";
  return;
}
function readArgs3(args) {
  return typeof args === "object" && args !== null && !Array.isArray(args) ? args : {};
}
export {
  apply,
  inject,
  name
};
