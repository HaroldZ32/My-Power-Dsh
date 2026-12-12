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
import { dirname as dirname2 } from "node:path";
import { fileURLToPath } from "node:url";
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}
function bundleRootOf(moduleUrl) {
  return dirname2(dirname2(dirname2(dirname2(fileURLToPath(moduleUrl)))));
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
var DSH_SEAM_SKILLS = "skills";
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
var ADAPTER_IDENTITY_MOUNTED = "mounted:mpdDsh";
var ADAPTER_IDENTITY_PENDING = "pending:provider-not-active";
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
function dshAdapterIdentity(ctx) {
  if (!probeMpdDsh(ctx, true).missing)
    return ADAPTER_IDENTITY_MOUNTED;
  if (!probeMpdDsh(ctx, false).missing)
    return ADAPTER_IDENTITY_PENDING;
  return ADAPTER_IDENTITY_FALLBACK;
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

// packages/mpd-ext-plugin/src/sdk.ts
var MPD_EXT_API_VERSION = 1;
var MPD_EXT_MANIFEST_FILE = "mpd-ext.json";
var MPD_EXT_DEFAULT_RANK = 300;
var MPD_EXT_ID_PATTERN = "^[a-z0-9][a-z0-9-]{0,63}$";
var MPD_EXT_SKILL_NAME_PATTERN = "^[a-z0-9]+(?:-[a-z0-9]+)*$";
var MPD_EXT_SERVER_NAME_PATTERN = "^[A-Za-z0-9_-]{1,32}$";
var MPD_EXT_CONTRACT = {
  apiVersion: MPD_EXT_API_VERSION,
  manifestFile: MPD_EXT_MANIFEST_FILE,
  idPattern: MPD_EXT_ID_PATTERN,
  skillNamePattern: MPD_EXT_SKILL_NAME_PATTERN,
  serverNamePattern: MPD_EXT_SERVER_NAME_PATTERN,
  defaultRank: MPD_EXT_DEFAULT_RANK,
  defaultConnectTimeoutMs: 1e4,
  defaultToolCallTimeoutMs: 60000,
  descriptorKeys: ["apiVersion", "id", "description", "enabled", "contributes"],
  contributesKeys: ["skills", "flows", "mcp", "roles"],
  skillsItemKeys: ["root", "rank"],
  flowsItemKeys: ["dir", "rank"],
  mcpItemKeys: [
    "serverName",
    "transport",
    "command",
    "args",
    "env",
    "cwd",
    "toolCallTimeoutMs",
    "connectTimeoutMs"
  ],
  rolesItemKeys: ["name", "description", "readonly", "persona", "provider", "model"],
  projectKinds: ["skills", "flows"],
  hostKinds: ["skills", "flows", "mcp", "roles"],
  planes: ["project", "user", "bundle"],
  origins: ["plugin", "directory"],
  projectRejectionReason: "project-level extensions may contribute skills and flows only: tool and provider registration is process-global and cannot be scoped to a session"
};

// packages/mpd-ext-plugin/src/registry.ts
import { existsSync, readFileSync as readFileSync3, readdirSync as readdirSync2 } from "node:fs";
import { isAbsolute as isAbsolute3, join as join3, resolve as resolve4 } from "node:path";

// packages/mpd-ext-plugin/src/skills.ts
import { readFileSync } from "node:fs";

// packages/mpd-ext-plugin/src/skill-frontmatter.ts
function isAbsent(error) {
  const code = error?.code;
  return code === "ENOENT" || code === "ENOTDIR";
}
function parseScalar(value) {
  const text = value.trim();
  if (text === "")
    return "";
  if (text.startsWith('"') && text.endsWith('"') && text.length >= 2) {
    try {
      return JSON.parse(text);
    } catch {
      return text.slice(1, -1);
    }
  }
  if (text.startsWith("'") && text.endsWith("'") && text.length >= 2)
    return text.slice(1, -1).replace(/''/g, "'");
  const lower = text.toLowerCase();
  if (lower === "true" || lower === "yes" || lower === "on")
    return true;
  if (lower === "false" || lower === "no" || lower === "off")
    return false;
  if (lower === "null" || text === "~")
    return null;
  if (/^-?\d+$/.test(text))
    return Number(text);
  if (/^-?\d*\.\d+$/.test(text))
    return Number(text);
  return text;
}
function foldLines(lines) {
  let out = "";
  for (const line of lines) {
    if (line === "")
      out += `
`;
    else
      out += (out === "" || out.endsWith(`
`) ? "" : " ") + line;
  }
  return out;
}
function parseYamlBlock(text) {
  const lines = text.split(`
`);
  const root = {};
  const stack = [{ indent: -1, map: root }];
  let index = 0;
  while (index < lines.length) {
    const raw = lines[index];
    index += 1;
    if (raw.trim() === "" || raw.trimStart().startsWith("#"))
      continue;
    const indent = raw.length - raw.trimStart().length;
    const line = raw.slice(indent);
    const match = /^([A-Za-z0-9_][A-Za-z0-9_.-]*)\s*:(?:[ \t]+(.*))?$/.exec(line);
    if (match === null)
      throw new Error("unsupported frontmatter line: " + line);
    while (stack.length > 1 && indent <= stack[stack.length - 1].indent)
      stack.pop();
    const parent = stack[stack.length - 1].map;
    const key = match[1];
    const rest = match[2] ?? "";
    if (rest.trim() === "") {
      let next;
      for (let probe = index;probe < lines.length; probe += 1) {
        const candidate = lines[probe];
        if (candidate.trim() === "" || candidate.trimStart().startsWith("#"))
          continue;
        next = { indent: candidate.length - candidate.trimStart().length, text: candidate.trimStart() };
        break;
      }
      if (next !== undefined && next.indent > indent && /^[A-Za-z0-9_][A-Za-z0-9_.-]*\s*:/.test(next.text)) {
        const child = {};
        parent[key] = child;
        stack.push({ indent, map: child });
      } else
        parent[key] = null;
      continue;
    }
    const block = /^([|>])([+-]?)(\d*)$/.exec(rest.trim());
    if (block !== null) {
      const collected = [];
      let blockIndent = -1;
      while (index < lines.length) {
        const candidate = lines[index];
        if (candidate.trim() === "") {
          collected.push("");
          index += 1;
          continue;
        }
        const candidateIndent = candidate.length - candidate.trimStart().length;
        if (candidateIndent <= indent)
          break;
        if (blockIndent < 0)
          blockIndent = candidateIndent;
        collected.push(candidate.slice(Math.min(blockIndent, candidateIndent)));
        index += 1;
      }
      while (collected.length > 0 && collected[collected.length - 1] === "")
        collected.pop();
      const joined = block[1] === "|" ? collected.join(`
`) : foldLines(collected);
      parent[key] = block[2] === "-" ? joined.replace(/\n+$/, "") : joined;
      continue;
    }
    parent[key] = parseScalar(rest);
  }
  return root;
}
function parseFrontmatter(raw) {
  const firstLineEnd = raw.indexOf(`
`);
  if (firstLineEnd < 0)
    return;
  if (raw.slice(0, firstLineEnd).replace(/\r$/, "") !== "---")
    return;
  let lineStart = firstLineEnd + 1;
  let closingStart = -1;
  let bodyStart = -1;
  while (lineStart <= raw.length) {
    const nextNewline = raw.indexOf(`
`, lineStart);
    const lineEnd = nextNewline < 0 ? raw.length : nextNewline;
    if (raw.slice(lineStart, lineEnd).replace(/\r$/, "") === "---") {
      closingStart = lineStart;
      bodyStart = nextNewline < 0 ? raw.length : nextNewline + 1;
      break;
    }
    if (nextNewline < 0)
      return;
    lineStart = nextNewline + 1;
  }
  if (closingStart < 0)
    return;
  return { data: parseYamlBlock(raw.slice(firstLineEnd + 1, closingStart)), body: raw.slice(bodyStart) };
}
function stringField(data, key) {
  const value = data[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}
function frontmatterBoolean(data, key) {
  if (!Object.hasOwn(data, key))
    return;
  const value = data[key];
  if (typeof value === "boolean")
    return value;
  if (value === 1 || value === "1")
    return true;
  if (value === 0 || value === "0")
    return false;
  if (typeof value === "string") {
    const lower = value.toLowerCase();
    if (lower === "true" || lower === "yes" || lower === "on")
      return true;
    if (lower === "false" || lower === "no" || lower === "off")
      return false;
  }
  throw new TypeError(`frontmatter field "${key}" must be a boolean`);
}
function parseInvocation(data) {
  for (const legacy of ["disableModelInvocation", "modelInvocable", "userInvocable"]) {
    if (Object.hasOwn(data, legacy)) {
      const replacement = legacy === "userInvocable" ? "user-invocable" : "disable-model-invocation";
      throw new Error(`frontmatter field "${legacy}" is unsupported; use "${replacement}"`);
    }
  }
  return {
    modelInvocable: frontmatterBoolean(data, "disable-model-invocation") !== true,
    userInvocable: frontmatterBoolean(data, "user-invocable") !== false
  };
}

// packages/mpd-ext-plugin/src/skills.ts
var SKILL_NAME = new RegExp(MPD_EXT_SKILL_NAME_PATTERN);
function readSkillDocument(filePath) {
  let raw;
  try {
    raw = readFileSync(filePath, "utf8");
  } catch (error) {
    if (isAbsent(error))
      return { error: "cannot read " + filePath };
    return { error: "cannot read " + filePath + ": " + errorMessage(error) };
  }
  let parsed;
  try {
    parsed = parseFrontmatter(raw);
  } catch (error) {
    return { error: "invalid frontmatter in " + filePath + ": " + errorMessage(error) };
  }
  if (parsed === undefined)
    return { error: "missing YAML frontmatter in " + filePath };
  const skillName = stringField(parsed.data, "name");
  const description = stringField(parsed.data, "description");
  if (skillName === undefined)
    return { error: "frontmatter requires a non-empty name in " + filePath };
  if (description === undefined)
    return { error: "frontmatter requires a non-empty description in " + filePath };
  if (!SKILL_NAME.test(skillName))
    return { error: `frontmatter name "${skillName}" violates the skill-name grammar in ` + filePath };
  let invocation;
  try {
    invocation = parseInvocation(parsed.data);
  } catch (error) {
    return { error: errorMessage(error) + " in " + filePath };
  }
  const metadata = parsed.data.metadata;
  return {
    document: {
      name: skillName,
      description,
      ...stringField(parsed.data, "whenToUse") !== undefined ? { whenToUse: stringField(parsed.data, "whenToUse") } : {},
      invocation,
      content: parsed.body.trim(),
      ...typeof metadata === "object" && metadata !== null && !Array.isArray(metadata) ? { metadata } : {}
    }
  };
}
function candidateViolation(candidate, providerName) {
  const value = candidate;
  if (value === null || typeof value !== "object")
    return "candidate is not an object";
  if (typeof value.name !== "string")
    return "candidate name is not a string";
  if (!SKILL_NAME.test(value.name))
    return `invalid skill name "${value.name}"`;
  if (typeof value.description !== "string")
    return `skill "${value.name}" has a non-string description`;
  if (value.description.length === 0)
    return `skill "${value.name}" has an empty description`;
  const invocation = value.invocation;
  if (invocation === undefined || invocation === null || typeof invocation !== "object") {
    return `skill "${value.name}" is missing its invocation booleans`;
  }
  if (typeof invocation.modelInvocable !== "boolean" || typeof invocation.userInvocable !== "boolean") {
    return `skill "${value.name}" invocation must carry boolean modelInvocable and userInvocable`;
  }
  if (value.whenToUse !== undefined && typeof value.whenToUse !== "string")
    return `skill "${value.name}" has a non-string whenToUse`;
  if (typeof value.source !== "string")
    return `skill "${value.name}" has a non-string source`;
  if (typeof value.rank !== "number" || !Number.isFinite(value.rank))
    return `skill "${value.name}" has a non-finite rank`;
  if (typeof value.provider !== "string")
    return `skill "${value.name}" has a non-string provider`;
  if (value.provider !== providerName)
    return `skill "${value.name}" carries provider "${value.provider}" instead of "${providerName}"`;
  if (value.path !== undefined && typeof value.path !== "string")
    return `skill "${value.name}" has a non-string path`;
  return;
}
function definitionViolation(definition, providerName, expectedName) {
  const value = definition;
  if (value === null || typeof value !== "object")
    return "definition is not an object";
  if (typeof value.name !== "string" || value.name !== expectedName)
    return `definition name does not match candidate "${expectedName}"`;
  if (typeof value.description !== "string" || value.description.length === 0)
    return `definition "${expectedName}" has an empty description`;
  if (typeof value.content !== "string")
    return `definition "${expectedName}" has non-string content`;
  const invocation = value.invocation;
  if (invocation === undefined || invocation === null)
    return `definition "${expectedName}" is missing its invocation`;
  if (typeof invocation.modelInvocable !== "boolean" || typeof invocation.userInvocable !== "boolean")
    return `definition "${expectedName}" has a malformed invocation`;
  if (value.provider !== undefined && value.provider !== providerName)
    return `definition "${expectedName}" carries provider "${value.provider}" instead of "${providerName}"`;
  return;
}
function candidateFor(entry, providerName) {
  const document = entry.document;
  return {
    name: document.name,
    description: document.description,
    ...document.whenToUse === undefined ? {} : { whenToUse: document.whenToUse },
    invocation: { ...document.invocation },
    source: entry.source,
    provider: providerName,
    rank: entry.rank,
    locator: entry.locator,
    ...document.path === undefined ? {} : { path: document.path },
    ...document.resourceBase === undefined ? {} : { resourceBase: document.resourceBase }
  };
}
function createSkillProvider(options) {
  const emit = (listOptions) => {
    let entries;
    try {
      entries = options.entries(listOptions);
    } catch (error) {
      const failure = `skill enumeration failed: ${errorMessage(error)}`;
      options.warn(failure);
      options.onSkip?.(failure);
      return { candidates: [], complete: false };
    }
    const candidates = [];
    const seen = new Set;
    for (const entry of Array.isArray(entries) ? entries : []) {
      let candidate;
      try {
        candidate = candidateFor(entry, options.name);
      } catch (error) {
        options.warn(`skill candidate dropped: ${errorMessage(error)}`);
        continue;
      }
      const violation = candidateViolation(candidate, options.name);
      if (violation !== undefined) {
        options.warn(`skill candidate skipped: ${violation}`);
        options.onSkip?.(violation, candidate.name);
        continue;
      }
      if (seen.has(candidate.name)) {
        const duplicate = `duplicate name "${candidate.name}" inside provider "${options.name}"`;
        options.warn(`skill candidate skipped: ${duplicate}`);
        options.onSkip?.(duplicate, candidate.name);
        continue;
      }
      seen.add(candidate.name);
      candidates.push(candidate);
    }
    return { candidates, complete: true };
  };
  return {
    name: options.name,
    async list(listOptions) {
      try {
        return emit(listOptions);
      } catch (error) {
        const failure = `skill provider "${options.name}" list() failed: ${errorMessage(error)}`;
        options.warn(failure);
        options.onSkip?.(failure);
        return { candidates: [], complete: false };
      }
    },
    async get(candidate, listOptions) {
      try {
        const wanted = candidate?.name;
        if (typeof wanted !== "string")
          return;
        const entries = options.entries(listOptions);
        for (const entry of Array.isArray(entries) ? entries : []) {
          if (entry?.document?.name !== wanted)
            continue;
          const definition = {
            name: entry.document.name,
            description: entry.document.description,
            ...entry.document.whenToUse === undefined ? {} : { whenToUse: entry.document.whenToUse },
            invocation: { ...entry.document.invocation },
            source: entry.source,
            provider: options.name,
            content: entry.document.content,
            ...entry.document.path === undefined ? {} : { path: entry.document.path },
            ...entry.document.resourceBase === undefined ? {} : { resourceBase: entry.document.resourceBase },
            ...entry.document.metadata === undefined ? {} : { metadata: entry.document.metadata }
          };
          const violation = definitionViolation(definition, options.name, wanted);
          if (violation !== undefined) {
            options.warn(`skill definition skipped: ${violation}`);
            return;
          }
          return definition;
        }
        return;
      } catch (error) {
        options.warn(`skill provider "${options.name}" get() failed: ${errorMessage(error)}`);
        return;
      }
    }
  };
}
function allocateProviderName(taken, base) {
  if (!taken.has(base)) {
    taken.add(base);
    return base;
  }
  for (let suffix = 2;suffix < 1000; suffix += 1) {
    const candidate = `${base}-${suffix}`;
    if (!taken.has(candidate)) {
      taken.add(candidate);
      return candidate;
    }
  }
  const fallback = `${base}-${Date.now().toString(36)}`;
  taken.add(fallback);
  return fallback;
}

// packages/mpd-ext-plugin/src/flows.ts
import { readFileSync as readFileSync2, readdirSync } from "node:fs";
import { basename, join as join2 } from "node:path";
var FLOW_KEYS = ["id", "title", "description", "whenToUse", "steps"];
var FLOW_STEP_KEYS = ["title", "detail", "tool", "output"];
function unknownKeys(value, allowed) {
  return Object.keys(value).filter((key) => !allowed.includes(key));
}
function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}
function parseFlowDocument(raw, label) {
  const errors = [];
  if (!isRecord(raw))
    return { errors: [{ item: label, reason: "flow document must be a JSON object" }] };
  for (const key of unknownKeys(raw, FLOW_KEYS)) {
    errors.push({ item: label, reason: `unknown flow key "${key}"` });
  }
  const id = nonEmptyString(raw.id);
  if (id === undefined)
    errors.push({ item: label, reason: "flow id is required and must be a non-empty string" });
  else if (!new RegExp(MPD_EXT_SKILL_NAME_PATTERN).test(id)) {
    errors.push({ item: label, reason: `flow id "${id}" must satisfy the skill-name grammar ${MPD_EXT_SKILL_NAME_PATTERN}` });
  }
  const title = nonEmptyString(raw.title);
  if (title === undefined)
    errors.push({ item: label, reason: "flow title is required and must be a non-empty string" });
  const description = nonEmptyString(raw.description);
  if (description === undefined)
    errors.push({ item: label, reason: "flow description is required and must be a non-empty string" });
  if (raw.whenToUse !== undefined && typeof raw.whenToUse !== "string") {
    errors.push({ item: label, reason: "flow whenToUse must be a string when present" });
  }
  const steps = [];
  if (!Array.isArray(raw.steps) || raw.steps.length === 0) {
    errors.push({ item: label, reason: "flow steps is required and must be a non-empty array" });
  } else {
    raw.steps.forEach((step, index) => {
      const at = `${label}.steps[${index}]`;
      if (!isRecord(step)) {
        errors.push({ item: at, reason: "step must be a JSON object" });
        return;
      }
      for (const key of unknownKeys(step, FLOW_STEP_KEYS))
        errors.push({ item: at, reason: `unknown step key "${key}"` });
      const stepTitle = nonEmptyString(step.title);
      if (stepTitle === undefined)
        errors.push({ item: at, reason: "step title is required and must be a non-empty string" });
      for (const key of ["detail", "tool", "output"]) {
        if (step[key] !== undefined && typeof step[key] !== "string")
          errors.push({ item: `${at}.${key}`, reason: `step ${key} must be a string when present` });
      }
      if (stepTitle !== undefined) {
        steps.push({
          title: stepTitle,
          ...nonEmptyString(step.detail) === undefined ? {} : { detail: step.detail },
          ...nonEmptyString(step.tool) === undefined ? {} : { tool: step.tool },
          ...nonEmptyString(step.output) === undefined ? {} : { output: step.output }
        });
      }
    });
  }
  if (errors.length > 0)
    return { errors };
  return {
    flow: {
      id,
      title,
      description,
      ...typeof raw.whenToUse === "string" && raw.whenToUse.length > 0 ? { whenToUse: raw.whenToUse } : {},
      steps
    },
    errors: []
  };
}
function renderFlowSkill(flow) {
  const lines = [`# ${flow.title}`, "", flow.description, "", "## When to use", ""];
  lines.push(flow.whenToUse === undefined || flow.whenToUse.length === 0 ? "Use when the task matches the procedure below." : flow.whenToUse);
  lines.push("", "## Steps", "");
  flow.steps.forEach((step, index) => {
    lines.push(`${index + 1}. **${step.title}**`);
    if (step.detail !== undefined)
      lines.push(`   ${step.detail}`);
    if (step.tool !== undefined)
      lines.push(`   - tool: \`${step.tool}\``);
    if (step.output !== undefined)
      lines.push(`   - expected output: ${step.output}`);
    lines.push("");
  });
  lines.push("This flow is declarative: it describes the procedure, it does not execute it.", "Follow the steps with your own tools and report what each step produced.", "");
  return lines.join(`
`);
}
function flowEntry(flow, options) {
  return {
    document: {
      name: flow.id,
      description: flow.description,
      ...flow.whenToUse === undefined ? {} : { whenToUse: flow.whenToUse },
      invocation: { modelInvocable: true, userInvocable: true },
      content: renderFlowSkill(flow),
      resourceBase: { kind: "directory", path: options.directory },
      path: options.path
    },
    locator: { kind: "flow", extId: options.source, flowId: flow.id, path: options.path },
    source: options.source,
    rank: options.rank
  };
}
function loadFlows(directory, options) {
  const errors = [];
  const flows = [];
  const entries = [];
  let files;
  try {
    files = readdirSync(directory, { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith(".json")).map((entry) => entry.name).sort();
  } catch (error) {
    errors.push({ item: options.itemLabel, reason: `cannot read flows directory ${directory}: ${errorMessage(error)}` });
    return { flows, entries, errors };
  }
  for (const file of files) {
    const path = join2(directory, file);
    const label = `${options.itemLabel} (${basename(file)})`;
    let raw;
    try {
      raw = JSON.parse(readFileSync2(path, "utf8"));
    } catch (error) {
      errors.push({ item: label, reason: `invalid JSON: ${errorMessage(error)}` });
      continue;
    }
    const parsed = parseFlowDocument(raw, label);
    if (parsed.flow === undefined) {
      errors.push(...parsed.errors);
      continue;
    }
    const entry = flowEntry(parsed.flow, { path, directory, source: options.source, rank: options.rank });
    const candidateViolationReason = candidateViolation({
      name: entry.document.name,
      description: entry.document.description,
      ...entry.document.whenToUse === undefined ? {} : { whenToUse: entry.document.whenToUse },
      invocation: entry.document.invocation,
      source: entry.source,
      provider: options.providerName,
      rank: entry.rank,
      locator: entry.locator
    }, options.providerName);
    if (candidateViolationReason !== undefined) {
      errors.push({ item: label, reason: `rendered flow skill is not servable: ${candidateViolationReason}` });
      continue;
    }
    const definitionViolationReason = definitionViolation({
      name: entry.document.name,
      description: entry.document.description,
      invocation: entry.document.invocation,
      content: entry.document.content,
      provider: options.providerName
    }, options.providerName, entry.document.name);
    if (definitionViolationReason !== undefined) {
      errors.push({ item: label, reason: `rendered flow document is not servable: ${definitionViolationReason}` });
      continue;
    }
    flows.push(parsed.flow);
    entries.push(entry);
  }
  return { flows, entries, errors };
}

// packages/mpd-roles-plugin/src/roles.data.ts
var ROLES = [
  {
    id: "oracle",
    name: "Architect",
    description: "Strategic technical advisor: architecture review, deep debugging, self-review.",
    readonly: true,
    chain: [
      { provider: "deepseek-official", model: "deepseek-v4-flash" },
      { provider: "deepseek-official", model: "deepseek-v4-flash" }
    ],
    personaFile: "personas/oracle.md"
  },
  {
    id: "librarian",
    name: "Researcher",
    description: "Evidence-based code/open-source search (AST/LSP/web evidence collection).",
    readonly: true,
    chain: [
      { provider: "deepseek-official", model: "deepseek-v4-flash" },
      { provider: "deepseek-official", model: "deepseek-v4-flash" }
    ],
    personaFile: "personas/librarian.md"
  },
  {
    id: "prometheus",
    name: "Planner",
    description: "Planning advisor: produces .mpd/plans plans only, never implements.",
    readonly: true,
    chain: [
      { provider: "deepseek-official", model: "deepseek-v4-flash" },
      { provider: "deepseek-official", model: "deepseek-v4-flash" }
    ],
    personaFile: "personas/prometheus.md"
  },
  {
    id: "hephaestus",
    name: "Deep Worker",
    description: "Autonomous deep worker: executes goals end-to-end with tools, verifies every change.",
    readonly: false,
    chain: [
      { provider: "deepseek-official", model: "deepseek-v4-flash" },
      { provider: "deepseek-official", model: "deepseek-v4-flash" }
    ],
    personaFile: "personas/hephaestus.md"
  },
  {
    id: "sisyphus",
    name: "Senior Engineer",
    description: "Primary engineering agent: plan small, execute with tools, verify, report honestly.",
    readonly: false,
    chain: [
      { provider: "deepseek-official", model: "deepseek-v4-flash" },
      { provider: "deepseek-official", model: "deepseek-v4-flash" },
      { provider: "deepseek-official", model: "deepseek-v4-flash" }
    ],
    personaFile: "personas/sisyphus.md"
  },
  {
    id: "atlas",
    name: "Lead",
    description: "Orchestrator: macro planning, delegate roles, integrate results.",
    readonly: false,
    chain: [
      { provider: "deepseek-official", model: "deepseek-v4-flash" },
      { provider: "deepseek-official", model: "deepseek-v4-flash" }
    ],
    personaFile: "personas/atlas.md"
  },
  {
    id: "explore",
    name: "Explorer",
    description: "Read-only codebase explorer: finds files and code, returns evidence, never edits.",
    readonly: true,
    chain: [
      { provider: "deepseek-official", model: "deepseek-v4-flash" },
      { provider: "deepseek-official", model: "deepseek-v4-flash" }
    ],
    personaFile: "personas/explore.md"
  },
  {
    id: "metis",
    name: "Reviewer",
    description: "Deep reviewer: correctness and risk findings with evidence, no fixes.",
    readonly: false,
    chain: [
      { provider: "deepseek-official", model: "deepseek-v4-flash" },
      { provider: "deepseek-official", model: "deepseek-v4-flash" }
    ],
    personaFile: "personas/metis.md"
  },
  {
    id: "momus",
    name: "Plan Reviewer",
    description: "Work-plan QA reviewer: verifies the plan is executable and its references valid, rejects only true blockers.",
    readonly: true,
    chain: [
      { provider: "deepseek-official", model: "deepseek-v4-flash" },
      { provider: "deepseek-official", model: "deepseek-v4-pro" }
    ],
    personaFile: "personas/momus.md"
  },
  {
    id: "multimodal-looker",
    name: "Vision Analyst",
    description: "Image/diagram analyst: read screenshots/diagrams and describe precisely.",
    readonly: true,
    chain: [
      { provider: "deepseek-official", model: "deepseek-v4-flash-vision-exp" },
      { provider: "deepseek-official", model: "deepseek-v4-flash" }
    ],
    personaFile: "personas/multimodal-looker.md"
  },
  {
    id: "sisyphus-junior",
    name: "Junior Engineer",
    description: "Fast executor: small, well-scoped mechanical changes with quick verification.",
    readonly: false,
    chain: [
      { provider: "deepseek-official", model: "deepseek-v4-flash" },
      { provider: "deepseek-official", model: "deepseek-v4-flash" }
    ],
    personaFile: "personas/sisyphus-junior.md"
  }
];
var ROLE_BY_ID = Object.fromEntries(ROLES.map((r) => [r.id, r]));

// packages/mpd-ext-plugin/src/registry.ts
var DEFAULT_EXTENSION_CONFIG = {
  enable: [],
  disable: [],
  mcp: {
    enabled: true,
    connectTimeoutMs: MPD_EXT_CONTRACT.defaultConnectTimeoutMs,
    toolCallTimeoutMs: MPD_EXT_CONTRACT.defaultToolCallTimeoutMs
  }
};
function isRelativeAssetPath(value) {
  if (typeof value !== "string" || value.trim() === "")
    return false;
  if (isAbsolute3(value))
    return false;
  if (/^[A-Za-z]:[\\/]/.test(value))
    return false;
  return !value.split(/[\\/]+/).includes("..");
}
function unknownKeyErrors(value, allowed, item) {
  const errors = [];
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key))
      errors.push({ item: `${item}.${key}`, reason: `unknown key "${key}"` });
  }
  return errors;
}
var ROLE_REFUSAL_PREFIX = "refused: ";
var ROLE_NOT_EXPOSED_PREFIX = "not exposed: ";
function roleNameKey(name) {
  return String(name ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}
function extensionRoleId(extensionId, name) {
  const slug = String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return "ext-" + extensionId + "-" + (slug || "role");
}
var BASE_ROLE_NAME_KEYS = new Set(ROLES.map((role) => roleNameKey(role.name)));
function roleNameCollisionReason(extensionId, name, item, takenBy) {
  return `role name "${name}" (${item} of extension "${extensionId}") is already taken by ${takenBy} — this extension role is not exposed`;
}
function roleIdCollisionReason(id) {
  return `role id "${id}" collides with the base roster — this extension role is not exposed`;
}
function rolePersonaUnreadableReason(persona) {
  return `persona file is not readable: ${persona}`;
}
function readRolePersona(path) {
  try {
    return existsSync(path) ? readFileSync3(path, "utf8").trim() : "";
  } catch {
    return "";
  }
}
function annotateRoleSurfaces(entries, isEnabled) {
  const owner = new Map;
  for (const role of ROLES)
    owner.set(roleNameKey(role.name), "the base roster");
  for (const entry of entries) {
    const notes = [];
    const usable = [];
    const live = isEnabled === undefined ? entry.enabled !== false : isEnabled(entry);
    if (live) {
      for (const candidate of entry.roleCandidates) {
        const key = roleNameKey(candidate.name);
        const takenBy = owner.get(key);
        if (takenBy !== undefined) {
          notes.push({
            item: candidate.item,
            reason: ROLE_REFUSAL_PREFIX + roleNameCollisionReason(entry.id, candidate.name, candidate.item, takenBy)
          });
          continue;
        }
        if (!candidate.usable) {
          notes.push({ item: candidate.item, reason: ROLE_REFUSAL_PREFIX + (candidate.reason ?? "refused by the roster") });
          continue;
        }
        owner.set(key, `extension "${entry.id}"`);
        usable.push(candidate.name);
      }
    }
    entry.roles = usable;
    entry.contributions = { ...entry.contributions, roles: usable.length };
    entry.errors = [...entry.errors.filter((line) => !line.reason.startsWith(ROLE_REFUSAL_PREFIX)), ...notes];
    entry.pending = entry.pending.filter((line) => !line.reason.startsWith(ROLE_NOT_EXPOSED_PREFIX));
    if (!live && entry.roleCandidates.length > 0) {
      entry.pending.push({
        item: "contributes.roles",
        reason: ROLE_NOT_EXPOSED_PREFIX + `not exposed: this extension is ${entry.enabled === false ? "disabled (enabled=false)" : "disabled by config (extensions.disable)"}` + `, so none of its ${entry.roleCandidates.length} declared role(s) is resolved`
      });
    }
  }
}
function positiveFinite(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}
var SKILL_SURFACE_PREFIX = "skill surface: ";
function skillClaims(entry) {
  return [...entry.skillEntries, ...entry.flowEntries];
}
function claimItem(entry) {
  return entry.locator?.kind === "flow" ? "contributes.flows" : "contributes.skills";
}
function annotateSkillSurfaces(entries, isEnabled) {
  const live = (entry) => isEnabled === undefined ? entry.enabled !== false : isEnabled(entry);
  const winner = new Map;
  for (const entry of entries) {
    if (!live(entry))
      continue;
    for (const claim of skillClaims(entry)) {
      const current = winner.get(claim.document.name);
      if (current === undefined || claim.rank < current.rank)
        winner.set(claim.document.name, { rank: claim.rank, entry });
    }
  }
  for (const entry of entries) {
    const notes = [];
    if (live(entry)) {
      for (const claim of skillClaims(entry)) {
        const holder = winner.get(claim.document.name);
        if (holder === undefined || holder.entry.id === entry.id)
          continue;
        notes.push({
          item: claimItem(claim),
          reason: SKILL_SURFACE_PREFIX + `"${claim.document.name}" (rank ${claim.rank}) is also claimed by extension "${holder.entry.id}" (rank ${holder.rank}),` + ` which the harness serves instead — the lowest rank wins and the other candidate is dropped with a warning`
        });
      }
    }
    entry.errors = [...entry.errors.filter((line) => !line.reason.startsWith(SKILL_SURFACE_PREFIX)), ...notes];
    const declared = skillClaims(entry).length;
    entry.pending = entry.pending.filter((line) => !line.reason.startsWith(SKILL_SURFACE_PREFIX));
    if (!live(entry) && declared > 0) {
      entry.pending.push({
        item: "contributes.skills",
        reason: SKILL_SURFACE_PREFIX + `not served: this extension is ${entry.enabled === false ? "disabled (enabled=false)" : "disabled by config (extensions.disable)"}` + `, so none of its ${declared} declared skill candidate(s) reaches the catalog`
      });
    }
  }
}
function validateSkillsItem(raw, item) {
  const errors = [];
  if (!isRecord(raw))
    return { errors: [{ item, reason: "skills item must be an object { root, rank? }" }] };
  errors.push(...unknownKeyErrors(raw, MPD_EXT_CONTRACT.skillsItemKeys, item));
  if (!isRelativeAssetPath(raw.root)) {
    errors.push({ item: `${item}.root`, reason: "root must be a non-empty extension-root-relative directory (absolute paths and `..` escapes are rejected)" });
  }
  if (raw.rank !== undefined && (typeof raw.rank !== "number" || !Number.isFinite(raw.rank))) {
    errors.push({ item: `${item}.rank`, reason: "rank must be a finite number when present" });
  }
  if (errors.length > 0)
    return { errors };
  return {
    value: { root: raw.root, rank: raw.rank === undefined ? MPD_EXT_CONTRACT.defaultRank : raw.rank },
    errors
  };
}
function validateFlowsItem(raw, item) {
  const errors = [];
  if (!isRecord(raw))
    return { errors: [{ item, reason: "flows item must be an object { dir, rank? }" }] };
  errors.push(...unknownKeyErrors(raw, MPD_EXT_CONTRACT.flowsItemKeys, item));
  if (!isRelativeAssetPath(raw.dir)) {
    errors.push({ item: `${item}.dir`, reason: "dir must be a non-empty extension-root-relative directory (absolute paths and `..` escapes are rejected)" });
  }
  if (raw.rank !== undefined && (typeof raw.rank !== "number" || !Number.isFinite(raw.rank))) {
    errors.push({ item: `${item}.rank`, reason: "rank must be a finite number when present" });
  }
  if (errors.length > 0)
    return { errors };
  return {
    value: { dir: raw.dir, rank: raw.rank === undefined ? MPD_EXT_CONTRACT.defaultRank : raw.rank },
    errors
  };
}
function validateMcpItem(raw, item) {
  const errors = [];
  if (!isRecord(raw))
    return { errors: [{ item, reason: "mcp item must be an object" }] };
  errors.push(...unknownKeyErrors(raw, MPD_EXT_CONTRACT.mcpItemKeys, item));
  if (typeof raw.serverName !== "string" || !new RegExp(MPD_EXT_CONTRACT.serverNamePattern).test(raw.serverName)) {
    errors.push({ item: `${item}.serverName`, reason: `serverName is required and must match ${MPD_EXT_CONTRACT.serverNamePattern}` });
  }
  if (raw.transport !== "stdio")
    errors.push({ item: `${item}.transport`, reason: 'transport is required and must be "stdio" (http/sse are v1 non-goals)' });
  if (typeof raw.command !== "string" || raw.command.trim() === "")
    errors.push({ item: `${item}.command`, reason: "command is required and must be a non-empty string" });
  if (raw.args !== undefined && (!Array.isArray(raw.args) || raw.args.some((entry) => typeof entry !== "string"))) {
    errors.push({ item: `${item}.args`, reason: "args must be an array of strings when present" });
  }
  if (raw.env !== undefined && (!isRecord(raw.env) || Object.values(raw.env).some((entry) => typeof entry !== "string"))) {
    errors.push({ item: `${item}.env`, reason: "env must be an object of string values when present" });
  }
  if (raw.cwd !== undefined && !isRelativeAssetPath(raw.cwd)) {
    errors.push({ item: `${item}.cwd`, reason: "cwd must be extension-root-relative (absolute paths and `..` escapes are rejected)" });
  }
  for (const key of ["toolCallTimeoutMs", "connectTimeoutMs"]) {
    if (raw[key] !== undefined && !positiveFinite(raw[key]))
      errors.push({ item: `${item}.${key}`, reason: `${key} must be a positive finite number when present` });
  }
  if (errors.length > 0)
    return { errors };
  return {
    value: {
      serverName: raw.serverName,
      transport: "stdio",
      command: raw.command,
      args: Array.isArray(raw.args) ? raw.args : [],
      env: isRecord(raw.env) ? raw.env : {},
      cwd: raw.cwd === undefined ? "." : raw.cwd,
      toolCallTimeoutMs: raw.toolCallTimeoutMs === undefined ? MPD_EXT_CONTRACT.defaultToolCallTimeoutMs : raw.toolCallTimeoutMs,
      connectTimeoutMs: raw.connectTimeoutMs === undefined ? MPD_EXT_CONTRACT.defaultConnectTimeoutMs : raw.connectTimeoutMs
    },
    errors
  };
}
function validateRolesItem(raw, item) {
  const errors = [];
  if (!isRecord(raw))
    return { errors: [{ item, reason: "roles item must be an object" }] };
  errors.push(...unknownKeyErrors(raw, MPD_EXT_CONTRACT.rolesItemKeys, item));
  if (typeof raw.name !== "string" || raw.name.trim() === "")
    errors.push({ item: `${item}.name`, reason: "name is required and must be a non-empty string" });
  if (raw.description !== undefined && typeof raw.description !== "string")
    errors.push({ item: `${item}.description`, reason: "description must be a string when present" });
  if (raw.readonly !== undefined && typeof raw.readonly !== "boolean")
    errors.push({ item: `${item}.readonly`, reason: "readonly must be a boolean when present" });
  if (!isRelativeAssetPath(raw.persona)) {
    errors.push({ item: `${item}.persona`, reason: "persona is required and must be an extension-root-relative file (absolute paths and `..` escapes are rejected)" });
  }
  if (raw.provider === undefined !== (raw.model === undefined)) {
    errors.push({ item, reason: "provider and model must be supplied together (a partial route is rejected)" });
  }
  if (raw.provider !== undefined && typeof raw.provider !== "string")
    errors.push({ item: `${item}.provider`, reason: "provider must be a string when present" });
  if (raw.model !== undefined && typeof raw.model !== "string")
    errors.push({ item: `${item}.model`, reason: "model must be a string when present" });
  if (errors.length > 0)
    return { errors };
  return {
    value: {
      name: raw.name,
      description: typeof raw.description === "string" ? raw.description : "",
      readonly: raw.readonly === true,
      persona: raw.persona,
      ...typeof raw.provider === "string" ? { provider: raw.provider } : {},
      ...typeof raw.model === "string" ? { model: raw.model } : {}
    },
    errors
  };
}
function validateDescriptor(input) {
  if (!isRecord(input))
    return { errors: [{ item: "descriptor", reason: "descriptor must be a JSON object" }], rejected: true };
  const errors = [];
  errors.push(...unknownKeyErrors(input, MPD_EXT_CONTRACT.descriptorKeys, "descriptor"));
  const fatal = [];
  if (input.apiVersion !== MPD_EXT_CONTRACT.apiVersion) {
    fatal.push({ item: "apiVersion", reason: `apiVersion must equal ${MPD_EXT_CONTRACT.apiVersion} (got ${JSON.stringify(input.apiVersion ?? null)})` });
  }
  const id = typeof input.id === "string" ? input.id : "";
  if (!new RegExp(MPD_EXT_CONTRACT.idPattern).test(id)) {
    fatal.push({ item: "id", reason: `id is required and must match ${MPD_EXT_CONTRACT.idPattern}` });
  }
  for (const error of fatal)
    errors.push(error);
  if (fatal.length > 0)
    return { errors, rejected: true };
  if (input.description !== undefined && typeof input.description !== "string") {
    errors.push({ item: "description", reason: "description must be a string when present" });
  }
  if (input.enabled !== undefined && typeof input.enabled !== "boolean") {
    errors.push({ item: "enabled", reason: "enabled must be a boolean when present" });
  }
  const contributes = { skills: [], flows: [], mcp: [], roles: [] };
  if (input.contributes !== undefined) {
    if (!isRecord(input.contributes)) {
      errors.push({ item: "contributes", reason: "contributes must be an object when present" });
    } else {
      errors.push(...unknownKeyErrors(input.contributes, MPD_EXT_CONTRACT.contributesKeys, "contributes"));
      const kinds = [
        ["skills", validateSkillsItem],
        ["flows", validateFlowsItem],
        ["mcp", validateMcpItem],
        ["roles", validateRolesItem]
      ];
      for (const [kind, validateItem] of kinds) {
        const raw = input.contributes[kind];
        if (raw === undefined)
          continue;
        if (!Array.isArray(raw)) {
          errors.push({ item: `contributes.${kind}`, reason: `contributes.${kind} must be an array when present` });
          continue;
        }
        raw.forEach((item, index) => {
          const result = validateItem(item, `contributes.${kind}[${index}]`);
          errors.push(...result.errors);
          if (result.value !== undefined)
            contributes[kind].push(result.value);
        });
      }
    }
  }
  return {
    descriptor: {
      apiVersion: MPD_EXT_CONTRACT.apiVersion,
      id,
      description: typeof input.description === "string" ? input.description : "",
      enabled: input.enabled !== false,
      contributes
    },
    errors,
    rejected: false
  };
}
function enumerateSkillEntries(directory, options) {
  const entries = [];
  const errors = [];
  let dirs;
  try {
    dirs = readdirSync2(directory, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  } catch (error) {
    errors.push({ item: options.itemLabel, reason: `cannot read skills root ${directory}: ${errorMessage(error)}` });
    return { entries, errors };
  }
  for (const name of dirs) {
    const skillPath = join3(directory, name, "SKILL.md");
    if (!existsSync(skillPath))
      continue;
    const item = `${options.itemLabel}/${name}`;
    const parsed = readSkillDocument(skillPath);
    if (parsed.document === undefined) {
      errors.push({ item, reason: parsed.error ?? "unreadable SKILL.md" });
      continue;
    }
    entries.push({
      document: {
        ...parsed.document,
        resourceBase: { kind: "directory", path: join3(directory, name) },
        path: skillPath
      },
      locator: { kind: "skill", path: skillPath, directory: join3(directory, name) },
      source: options.source,
      rank: options.rank
    });
  }
  return { entries, errors };
}
function buildExtension(options) {
  const validation = validateDescriptor(options.input);
  if (validation.rejected || validation.descriptor === undefined) {
    return {
      rejected: {
        id: typeof options.input?.id === "string" ? String(options.input.id) : options.fallbackId,
        plane: options.plane,
        origin: options.origin,
        root: options.root,
        source: options.source,
        errors: validation.errors
      }
    };
  }
  const descriptor = validation.descriptor;
  const errors = [...validation.errors];
  const pending = [];
  const skillEntries = [];
  const flowEntries = [];
  const flowDocs = [];
  const resolvedRoots = { root: options.root, skills: [], flows: [] };
  const projectOnly = options.plane === "project";
  const refuseHostKind = (kind, index) => {
    if (!projectOnly)
      return false;
    errors.push({
      item: `contributes.${kind}[${index}]`,
      reason: MPD_EXT_CONTRACT.projectRejectionReason
    });
    return true;
  };
  if (descriptor.contributes.skills.length > 0 && options.root === "") {
    errors.push({ item: "contributes.skills", reason: "an extension root is required to resolve skills assets (pass { root } to register())" });
  } else {
    descriptor.contributes.skills.forEach((item, index) => {
      const label = `contributes.skills[${index}]`;
      const directory = resolve4(options.root, item.root);
      resolvedRoots.skills.push(directory);
      const loaded = enumerateSkillEntries(directory, { source: options.source, rank: item.rank, itemLabel: label });
      skillEntries.push(...loaded.entries);
      errors.push(...loaded.errors);
    });
  }
  if (descriptor.contributes.flows.length > 0 && options.root === "") {
    errors.push({ item: "contributes.flows", reason: "an extension root is required to resolve flows assets (pass { root } to register())" });
  } else {
    descriptor.contributes.flows.forEach((item, index) => {
      const label = `contributes.flows[${index}]`;
      const directory = resolve4(options.root, item.dir);
      resolvedRoots.flows.push(directory);
      const loaded = loadFlows(directory, {
        rank: item.rank,
        source: options.source,
        providerName: options.providerName,
        itemLabel: label
      });
      flowEntries.push(...loaded.entries);
      flowDocs.push(...loaded.flows);
      errors.push(...loaded.errors);
    });
  }
  const roleCandidates = [];
  descriptor.contributes.roles.forEach((item, index) => {
    const label = `contributes.roles[${index}]`;
    const persona = options.root === "" ? item.persona : resolve4(options.root, item.persona);
    const refuse = (reason) => {
      roleCandidates.push({ index, item: label, name: item.name, persona, usable: false, reason });
      errors.push({ item: label, reason: ROLE_REFUSAL_PREFIX + reason });
    };
    if (refuseHostKind("roles", index)) {
      return;
    }
    if (options.root === "") {
      errors.push({ item: label, reason: "an extension root is required to resolve the persona file (pass { root } to register())" });
      refuse(rolePersonaUnreadableReason(item.persona));
      return;
    }
    if (BASE_ROLE_NAME_KEYS.has(roleNameKey(item.name))) {
      refuse(roleNameCollisionReason(descriptor.id, item.name, label, "the base roster"));
      return;
    }
    const id = extensionRoleId(descriptor.id, item.name);
    if (ROLE_BY_ID[id] !== undefined) {
      refuse(roleIdCollisionReason(id));
      return;
    }
    if (readRolePersona(persona) === "") {
      errors.push({
        item: `${label}.persona`,
        reason: existsSync(persona) ? `persona file is empty: ${persona}` : `persona file does not exist: ${persona}`
      });
      refuse(rolePersonaUnreadableReason(persona));
      return;
    }
    roleCandidates.push({ index, item: label, name: item.name, persona, usable: true });
  });
  descriptor.contributes.mcp.forEach((item, index) => {
    if (refuseHostKind("mcp", index))
      return;
    pending.push({
      item: `contributes.mcp[${index}]`,
      reason: `pending: server "${item.serverName}" is declared and not connected yet` + ` (connectTimeoutMs=${item.connectTimeoutMs}, toolCallTimeoutMs=${item.toolCallTimeoutMs})` + ` — the runtime bridge replaces this line with the server's live state`
    });
  });
  const mcpCount = projectOnly ? 0 : descriptor.contributes.mcp.length;
  const usableRoles = roleCandidates.filter((candidate) => candidate.usable);
  const roles = usableRoles.map((candidate) => candidate.name);
  const roleRoots = usableRoles.map((candidate) => candidate.persona);
  return {
    entry: {
      id: descriptor.id,
      origin: options.origin,
      plane: options.plane,
      root: options.root,
      source: options.source,
      providerName: options.providerName,
      descriptor,
      enabled: descriptor.enabled,
      errors,
      pending,
      resolvedRoots: { ...resolvedRoots, roles: roleRoots },
      contributions: {
        skills: skillEntries.length,
        flows: flowEntries.length,
        mcp: mcpCount,
        roles: roles.length
      },
      skills: skillEntries.map((entry) => entry.document.name),
      flows: flowDocs.map((flow) => flow.id),
      roles,
      roleCandidates,
      skillEntries,
      flowEntries,
      flowDocs,
      mcp: []
    }
  };
}
function effectiveEnabled(entry, config) {
  if (config.disable.includes(entry.id))
    return false;
  if (config.enable.includes(entry.id))
    return true;
  return entry.enabled;
}

class MpdExtensionRegistry {
  entries = [];
  byId = new Map;
  shadowRecords = [];
  rejectedRecords = [];
  add(entry) {
    const kept = this.byId.get(entry.id);
    if (kept !== undefined) {
      const record = {
        id: entry.id,
        kept: { plane: kept.plane, root: kept.root },
        shadowed: { plane: entry.plane, root: entry.root }
      };
      this.shadowRecords.push(record);
      return { ok: false, shadowed: record };
    }
    this.byId.set(entry.id, entry);
    this.entries.push(entry);
    return { ok: true };
  }
  addRejected(record) {
    this.rejectedRecords.push(record);
  }
  apply(result, fallback) {
    if (result.entry !== undefined) {
      this.add(result.entry);
      return result.entry;
    }
    if (result.rejected !== undefined)
      this.addRejected(result.rejected);
    else
      this.addRejected({ ...fallback, id: fallback.fallbackId, errors: [{ item: "descriptor", reason: "extension could not be loaded" }] });
    return;
  }
  get(id) {
    return this.byId.get(id);
  }
  all() {
    return [...this.entries];
  }
  shadowed() {
    return [...this.shadowRecords];
  }
  rejected() {
    return [...this.rejectedRecords];
  }
  view(project, options = {}) {
    const seen = new Map;
    for (const entry of project.entries)
      seen.set(entry.id, entry);
    const shadowed = [...this.shadowRecords];
    for (const entry of this.entries) {
      const kept = seen.get(entry.id);
      if (kept !== undefined) {
        shadowed.push({ id: entry.id, kept: { plane: kept.plane, root: kept.root }, shadowed: { plane: entry.plane, root: entry.root } });
        continue;
      }
      seen.set(entry.id, entry);
    }
    const entries = [...seen.values()];
    annotateRoleSurfaces(entries, options.isEnabled);
    annotateSkillSurfaces(entries, options.isEnabled);
    return { entries, shadowed, rejected: [...this.rejectedRecords, ...project.rejected] };
  }
}

// packages/mpd-ext-plugin/src/manifest.ts
import { existsSync as existsSync2, readFileSync as readFileSync4, readdirSync as readdirSync3 } from "node:fs";
import { homedir } from "node:os";
import { join as join4 } from "node:path";
function bundleRoot() {
  return bundleRootOf(import.meta.url);
}
function projectExtensionsDir(workspaceRoot) {
  return join4(workspaceRoot, ".mpd", "extensions");
}
function userExtensionsDir() {
  const home = typeof process.env.HOME === "string" && process.env.HOME.length > 0 ? process.env.HOME : homedir();
  return join4(home, ".mpd", "extensions");
}
function bundleExtensionsDir() {
  return join4(bundleRoot(), "extensions");
}
function discoverPlane(options) {
  const result = { plane: options.plane, dir: options.dir, entries: [], rejected: [], done: false };
  const reject = (record) => {
    result.rejected.push(record);
    options.warn(`${record.id} (${record.source}) rejected: ${record.errors.map((error) => error.reason).join("; ")}`);
  };
  if (options.dir === "" || !existsSync2(options.dir)) {
    result.done = true;
    return result;
  }
  let names;
  try {
    names = readdirSync3(options.dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  } catch (error) {
    options.warn(`extension plane ${options.dir} unreadable: ${errorMessage(error)}`);
    result.done = true;
    return result;
  }
  for (const name of names) {
    const directory = join4(options.dir, name);
    const manifestPath = join4(directory, MPD_EXT_CONTRACT.manifestFile);
    if (!existsSync2(manifestPath))
      continue;
    let raw;
    try {
      raw = readFileSync4(manifestPath, "utf8");
    } catch (error) {
      reject({
        id: name,
        plane: options.plane,
        origin: "directory",
        root: directory,
        source: manifestPath,
        errors: [{ item: MPD_EXT_CONTRACT.manifestFile, reason: `cannot read: ${errorMessage(error)}` }]
      });
      continue;
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      reject({
        id: name,
        plane: options.plane,
        origin: "directory",
        root: directory,
        source: manifestPath,
        errors: [{ item: MPD_EXT_CONTRACT.manifestFile, reason: `invalid JSON: ${errorMessage(error)}` }]
      });
      continue;
    }
    const declaredId = parsed?.id;
    const id = typeof declaredId === "string" && declaredId.length > 0 ? declaredId : name;
    const built = buildExtension({
      input: parsed,
      plane: options.plane,
      origin: "directory",
      root: directory,
      source: manifestPath,
      fallbackId: name,
      providerName: options.providerNameFor(id, directory)
    });
    if (built.entry !== undefined)
      result.entries.push(built.entry);
    else if (built.rejected !== undefined)
      reject(built.rejected);
  }
  result.done = true;
  return result;
}
function projectExtensionIds(workspaceRoot) {
  const ids = new Set;
  const dir = projectExtensionsDir(workspaceRoot);
  let names;
  try {
    names = readdirSync3(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  } catch {
    return ids;
  }
  for (const name of names) {
    const manifestPath = join4(dir, name, MPD_EXT_CONTRACT.manifestFile);
    try {
      const { descriptor, rejected } = validateDescriptor(JSON.parse(readFileSync4(manifestPath, "utf8")));
      if (!rejected && descriptor !== undefined)
        ids.add(descriptor.id);
    } catch {
      continue;
    }
  }
  return ids;
}
function positiveNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}
function extensionConfig(ctx) {
  let service;
  try {
    service = typeof ctx?.get === "function" ? ctx.get("mpdConfig") : undefined;
  } catch {
    service = undefined;
  }
  if (service === undefined || service === null || typeof service.get !== "function")
    return DEFAULT_EXTENSION_CONFIG;
  const read = (key) => {
    try {
      return service.get(key);
    } catch {
      return;
    }
  };
  const enable = read("extensions.enable");
  const disable = read("extensions.disable");
  const mcp = read("extensions.mcp");
  const mcpRecord = typeof mcp === "object" && mcp !== null && !Array.isArray(mcp) ? mcp : undefined;
  return {
    enable: Array.isArray(enable) ? enable.filter((entry) => typeof entry === "string") : [],
    disable: Array.isArray(disable) ? disable.filter((entry) => typeof entry === "string") : [],
    mcp: {
      enabled: typeof mcpRecord?.enabled === "boolean" ? mcpRecord.enabled : true,
      connectTimeoutMs: positiveNumber(mcpRecord?.connectTimeoutMs) ?? MPD_EXT_CONTRACT.defaultConnectTimeoutMs,
      toolCallTimeoutMs: positiveNumber(mcpRecord?.toolCallTimeoutMs) ?? MPD_EXT_CONTRACT.defaultToolCallTimeoutMs
    }
  };
}

// packages/mpd-ext-plugin/src/project-watch.ts
import { statSync as statSync2, watch } from "node:fs";
import { dirname as dirname4, resolve as resolve5 } from "node:path";
function projectSkillWatcher(control, warn) {
  const { signal, invalidate } = control ?? {};
  if (!signal || !invalidate || signal.aborted)
    return () => {};
  const workspaces = new Map;
  signal.addEventListener("abort", () => {
    for (const watchers of workspaces.values())
      for (const watcher of watchers)
        watcher.close();
    workspaces.clear();
  }, { once: true });
  const observe = (cwd) => {
    if (signal.aborted || workspaces.has(cwd))
      return;
    const root = projectExtensionsDir(cwd);
    const mpd = dirname4(root);
    const watchers = [];
    workspaces.set(cwd, watchers);
    const stop = () => {
      if (workspaces.get(cwd) !== watchers)
        return;
      workspaces.delete(cwd);
      for (const watcher of watchers)
        watcher.close();
    };
    for (const [path, child] of [[cwd, ".mpd"], [mpd, "extensions"], [root, undefined]]) {
      try {
        if (!statSync2(path, { throwIfNoEntry: false })?.isDirectory())
          continue;
        const watcher = watch(path, { recursive: child === undefined, persistent: false }, (_event, filename) => {
          if (signal.aborted || workspaces.get(cwd) !== watchers)
            return;
          if (child !== undefined) {
            if (filename !== null && filename !== child)
              return;
            stop();
            observe(cwd);
          }
          invalidate();
        });
        watchers.push(watcher);
        watcher.on("error", (error) => {
          if (workspaces.get(cwd) !== watchers)
            return;
          stop();
          warn(`project extension watch failed for ${path}: ${error.message}`);
          invalidate();
        });
      } catch (error) {
        warn(`project extension watch unavailable for ${path}: ${String(error)}`);
      }
    }
  };
  return (cwd) => {
    observe(resolve5(cwd));
  };
}

// packages/mpd-ext-plugin/src/mcp.ts
import { resolve as resolve6 } from "node:path";

// packages/mpd-ext-plugin/src/mcp-client.ts
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
var MAX_PUBLIC_NAME_LENGTH = 64;
var INVALID_NAME_CHARS = /[^A-Za-z0-9_-]/g;
var HASH_LENGTH = 12;
var MCP_PROTOCOL_VERSION = "2025-11-25";
var MCP_SUPPORTED_PROTOCOL_VERSIONS = [
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
  "2024-10-07"
];
var STDERR_TAIL_CHARS = 2000;
var INHERITED_ENV_VARS = process.platform === "win32" ? [
  "APPDATA",
  "HOMEDRIVE",
  "HOMEPATH",
  "LOCALAPPDATA",
  "PATH",
  "PROCESSOR_ARCHITECTURE",
  "SYSTEMDRIVE",
  "SYSTEMROOT",
  "TEMP",
  "USERNAME",
  "USERPROFILE",
  "PROGRAMFILES"
] : ["HOME", "LOGNAME", "PATH", "SHELL", "TERM", "USER"];
var CREDENTIAL_SHAPED = /(^|_)(TOKEN|TOKENS|KEY|KEYS|APIKEY|SECRET|SECRETS|CREDENTIAL|CREDENTIALS|PASSWORD|PASSWORDS|PASSWD)(_|$)/i;
function isCredentialShapedEnvName(name) {
  return CREDENTIAL_SHAPED.test(name) || /PASSWORD/i.test(name);
}
function childEnv(declared = {}, parent = process.env) {
  const env = {};
  for (const key of INHERITED_ENV_VARS) {
    const value = parent[key];
    if (typeof value !== "string")
      continue;
    if (isCredentialShapedEnvName(key))
      continue;
    env[key] = value;
  }
  for (const [key, value] of Object.entries(declared)) {
    if (typeof value === "string")
      env[key] = value;
  }
  return env;
}
function publicToolName(serverName, rawName) {
  const joined = `mcp__${serverName}__${rawName}`;
  const normalized = joined.replace(INVALID_NAME_CHARS, "_");
  if (normalized === joined && normalized.length <= MAX_PUBLIC_NAME_LENGTH)
    return normalized;
  const hash = createHash("sha256").update(`${serverName}\x00${rawName}`).digest("hex").slice(0, HASH_LENGTH);
  return `${normalized.slice(0, MAX_PUBLIC_NAME_LENGTH - HASH_LENGTH - 1)}_${hash}`;
}

class McpProtocolError extends Error {
  constructor(message) {
    super(message);
    this.name = "McpProtocolError";
  }
}
var EXIT_FLUSH_MS = 25;
async function raceWithTimer(work, ms) {
  let timer;
  const timeout = new Promise((resolve6) => {
    timer = setTimeout(() => resolve6({ timedOut: true }), ms);
  });
  const done = await Promise.race([work.then(() => ({ timedOut: false })), timeout]);
  if (timer !== undefined)
    clearTimeout(timer);
  return done;
}

class McpStdioClient {
  serverName;
  spec;
  options;
  child;
  buffer = "";
  protocolErrors = [];
  stderrBuffer = "";
  pending = new Map;
  nextId = 1;
  exited = false;
  exitWaiter;
  resolveExit;
  constructor(spec, options = {}) {
    this.serverName = spec.serverName;
    this.spec = spec;
    this.options = options;
  }
  get pid() {
    return this.child?.pid;
  }
  get alive() {
    return this.child !== undefined && !this.exited;
  }
  stderrTail() {
    return this.stderrBuffer.trim();
  }
  protocolErrorList() {
    return [...this.protocolErrors];
  }
  async start(timeoutMs) {
    if (this.child !== undefined)
      throw new Error(`mcp-client(${this.serverName}): already started`);
    const exitWaiter = Promise.withResolvers();
    this.exitWaiter = exitWaiter.promise;
    this.resolveExit = () => exitWaiter.resolve();
    const child = spawn(this.spec.command, this.spec.args, {
      cwd: this.spec.cwd,
      env: childEnv(this.spec.env),
      stdio: ["pipe", "pipe", "pipe"],
      shell: false,
      windowsHide: process.platform === "win32"
    });
    this.child = child;
    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk) => this.consume(chunk));
    child.stderr?.on("data", (chunk) => {
      this.stderrBuffer = (this.stderrBuffer + chunk).slice(-STDERR_TAIL_CHARS);
    });
    child.stdin?.on("error", () => {});
    child.on("error", (error) => {
      this.failAll(new Error(`mcp-client(${this.serverName}): cannot start "${this.spec.command}": ${error.message}`));
      this.markExited(null, null);
    });
    child.on("exit", (code, signal) => {
      setTimeout(() => this.markExited(code, signal), EXIT_FLUSH_MS);
    });
    const result = await this.request("initialize", {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "mpd-ext-plugin", version: "0.9.0" }
    }, timeoutMs);
    const protocolVersion = result?.protocolVersion;
    if (typeof protocolVersion !== "string") {
      throw new McpProtocolError(`mcp-client(${this.serverName}): initialize result carries no protocolVersion`);
    }
    if (!MCP_SUPPORTED_PROTOCOL_VERSIONS.includes(protocolVersion)) {
      throw new McpProtocolError(`mcp-client(${this.serverName}): server protocol version "${protocolVersion}" is not supported (${MCP_SUPPORTED_PROTOCOL_VERSIONS.join(", ")})`);
    }
    this.notify("notifications/initialized", undefined);
  }
  async listTools(timeoutMs) {
    const tools = [];
    const seenCursors = new Set;
    let cursor;
    do {
      const result = await this.request("tools/list", cursor === undefined ? {} : { cursor }, timeoutMs);
      const page = result?.tools;
      if (!Array.isArray(page)) {
        throw new McpProtocolError(`mcp-client(${this.serverName}): tools/list returned no tools array`);
      }
      for (const entry of page) {
        if (typeof entry !== "object" || entry === null)
          continue;
        const tool = entry;
        if (typeof tool.name !== "string" || tool.name.length === 0)
          continue;
        tools.push({
          name: tool.name,
          ...typeof tool.description === "string" ? { description: tool.description } : {},
          ...tool.inputSchema === undefined ? {} : { inputSchema: tool.inputSchema },
          ...tool.outputSchema === undefined ? {} : { outputSchema: tool.outputSchema }
        });
      }
      const next = result?.nextCursor;
      cursor = typeof next === "string" && next.length > 0 ? next : undefined;
      if (cursor !== undefined) {
        if (seenCursors.has(cursor)) {
          throw new McpProtocolError(`mcp-client(${this.serverName}): server repeated a tools/list continuation cursor`);
        }
        seenCursors.add(cursor);
      }
    } while (cursor !== undefined);
    return tools;
  }
  async callTool(rawName, args, options) {
    const result = await this.request("tools/call", { name: rawName, arguments: args }, options.timeoutMs, options.signal);
    if (result === undefined || result === null)
      return {};
    if (typeof result !== "object")
      throw new McpProtocolError(`mcp-client(${this.serverName}): tools/call returned a non-object result`);
    return result;
  }
  notify(method, params) {
    this.write({ jsonrpc: "2.0", method, ...params === undefined ? {} : { params } });
  }
  async close(graceMs = 2000) {
    const child = this.child;
    if (child === undefined)
      return;
    const waiter = this.exitWaiter ?? Promise.resolve();
    this.failAll(new Error(`mcp-client(${this.serverName}): closed`));
    try {
      child.stdin?.end();
    } catch {}
    if (!this.exited) {
      try {
        child.kill("SIGTERM");
      } catch {}
    }
    const first = await raceWithTimer(waiter, graceMs);
    if (first.timedOut && !this.exited) {
      try {
        child.kill("SIGKILL");
      } catch {}
      await raceWithTimer(waiter, 500);
    }
    this.exited = true;
    this.child = undefined;
  }
  markExited(code, signal) {
    if (this.exited)
      return;
    this.exited = true;
    this.failAll(new Error(`mcp-client(${this.serverName}): the server process exited (code=${String(code)}, signal=${String(signal)})`));
    this.resolveExit?.();
    try {
      this.options.onExit?.({ code, signal });
    } catch {}
  }
  failAll(error) {
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer);
      this.pending.delete(id);
      pending.reject(error);
    }
  }
  write(message) {
    const stdin = this.child?.stdin;
    if (stdin === undefined || stdin === null || stdin.destroyed) {
      throw new Error(`mcp-client(${this.serverName}): the server process is not writable`);
    }
    stdin.write(JSON.stringify(message) + `
`);
  }
  request(method, params, timeoutMs, signal) {
    if (!this.alive) {
      return Promise.reject(new Error(`mcp-client(${this.serverName}): the server process is not running`));
    }
    const id = this.nextId++;
    return new Promise((resolve6, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`mcp-client(${this.serverName}): ${method} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      const onAbort = () => {
        if (!this.pending.delete(id))
          return;
        clearTimeout(timer);
        reject(new Error(`mcp-client(${this.serverName}): ${method} aborted`));
      };
      if (signal !== undefined) {
        if (signal.aborted) {
          clearTimeout(timer);
          reject(new Error(`mcp-client(${this.serverName}): ${method} aborted`));
          return;
        }
        signal.addEventListener("abort", onAbort, { once: true });
      }
      this.pending.set(id, {
        method,
        timer,
        resolve: (value) => {
          if (signal !== undefined)
            signal.removeEventListener("abort", onAbort);
          resolve6(value);
        },
        reject: (error) => {
          if (signal !== undefined)
            signal.removeEventListener("abort", onAbort);
          reject(error);
        }
      });
      try {
        this.write({ jsonrpc: "2.0", id, method, params: params ?? {} });
      } catch (error) {
        const pending = this.pending.get(id);
        if (pending !== undefined) {
          this.pending.delete(id);
          clearTimeout(pending.timer);
        }
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }
  consume(chunk) {
    this.buffer += chunk;
    while (true) {
      const index = this.buffer.indexOf(`
`);
      if (index === -1)
        break;
      const line = this.buffer.slice(0, index).replace(/\r$/, "");
      this.buffer = this.buffer.slice(index + 1);
      if (line.trim().length === 0)
        continue;
      this.handleLine(line);
    }
  }
  handleLine(line) {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      this.protocolErrors.push(`non-JSON line on stdout: ${line.slice(0, 200)}`);
      return;
    }
    if (typeof message !== "object" || message === null) {
      this.protocolErrors.push(`non-object JSON-RPC message: ${line.slice(0, 200)}`);
      return;
    }
    const record = message;
    const id = record.id;
    if (typeof id === "number" || typeof id === "string") {
      const pending = this.pending.get(id);
      if (pending === undefined)
        return;
      this.pending.delete(id);
      clearTimeout(pending.timer);
      if (record.error !== undefined) {
        const detail = record.error;
        pending.reject(new Error(`mcp-client(${this.serverName}): ${pending.method} failed: ${typeof detail?.message === "string" ? detail.message : JSON.stringify(record.error)}`));
        return;
      }
      pending.resolve(record.result);
      return;
    }
    if (typeof record.method === "string") {
      try {
        this.options.onNotification?.({ method: record.method, params: record.params });
      } catch {}
    }
  }
}

// packages/mpd-ext-plugin/src/schema-sanitize.ts
var SCHEMA_CONSTRAINT_KEYWORDS = [
  "type",
  "oneOf",
  "properties",
  "required",
  "additionalProperties",
  "items",
  "enum",
  "const"
];
var SCHEMA_ANNOTATION_KEYWORDS = ["description", "title", "default", "examples"];
var SCHEMA_TYPES = ["object", "array", "string", "number", "integer", "boolean", "null"];
var SCALAR_TYPES = ["string", "number", "integer", "boolean", "null"];
var ONE_OF_SIBLING_KEYWORDS = [
  "properties",
  "required",
  "additionalProperties",
  "items",
  "enum",
  "const"
];
function isPlainRecord(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
function isJsonNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && !Object.is(value, -0);
}
function isLosslessJson(value, seen) {
  if (value === null)
    return true;
  const kind = typeof value;
  if (kind === "string" || kind === "boolean")
    return true;
  if (kind === "number")
    return isJsonNumber(value);
  if (kind !== "object")
    return false;
  const record = value;
  if (seen.has(record))
    return false;
  seen.add(record);
  let ok = true;
  if (Array.isArray(value)) {
    ok = value.every((entry) => isLosslessJson(entry, seen));
  } else if (isPlainRecord(value)) {
    ok = Object.values(value).every((entry) => isLosslessJson(entry, seen));
  } else {
    ok = false;
  }
  seen.delete(record);
  return ok;
}
function scalarMatches(type, value) {
  switch (type) {
    case "string":
      return typeof value === "string";
    case "number":
      return isJsonNumber(value);
    case "integer":
      return typeof value === "number" && Number.isInteger(value);
    case "boolean":
      return typeof value === "boolean";
    case "null":
      return value === null;
    default:
      return false;
  }
}
function schemaViolations(root, rootPath = "schema") {
  const violations = [];
  const seen = new Set;
  const visitObjectTail = (node, path) => {
    if (Object.hasOwn(node, "required")) {
      const required = node.required;
      if (!Array.isArray(required) || required.some((entry) => typeof entry !== "string")) {
        violations.push(`${path}.required must be an array of strings`);
      } else {
        const declared = isPlainRecord(node.properties) ? node.properties : {};
        for (const key of required) {
          if (!Object.hasOwn(declared, key))
            violations.push(`${path}.required names "${key}" which is not in properties`);
        }
      }
    }
    if (Object.hasOwn(node, "additionalProperties") && typeof node.additionalProperties !== "boolean") {
      violations.push(`${path}.additionalProperties must be a boolean`);
    }
  };
  const visit = (node, path) => {
    if (!isPlainRecord(node)) {
      violations.push(`${path} must be a schema object`);
      return;
    }
    if (seen.has(node)) {
      violations.push(`${path} is circular`);
      return;
    }
    seen.add(node);
    for (const key of Object.keys(node)) {
      if (SCHEMA_CONSTRAINT_KEYWORDS.includes(key))
        continue;
      if (SCHEMA_ANNOTATION_KEYWORDS.includes(key)) {
        if (!isLosslessJson(node[key], new Set))
          violations.push(`${path}.${key} annotation must be lossless JSON data`);
        continue;
      }
      violations.push(`${path}.${key} is not a supported keyword (subset: type/oneOf/properties/required/additionalProperties/items/enum/const + annotations)`);
    }
    if (Object.hasOwn(node, "description") && typeof node.description !== "string") {
      violations.push(`${path}.description must be a string`);
    }
    if (Object.hasOwn(node, "title") && typeof node.title !== "string") {
      violations.push(`${path}.title must be a string`);
    }
    const hasType = Object.hasOwn(node, "type");
    const hasOneOf = Object.hasOwn(node, "oneOf");
    if (hasType && hasOneOf) {
      violations.push(`${path} cannot declare both type and oneOf`);
      seen.delete(node);
      return;
    }
    if (!hasType && !hasOneOf) {
      for (const key of ONE_OF_SIBLING_KEYWORDS) {
        if (Object.hasOwn(node, key))
          violations.push(`${path}.${key} requires type or oneOf`);
      }
      seen.delete(node);
      return;
    }
    if (hasOneOf) {
      const oneOf = node.oneOf;
      if (!Array.isArray(oneOf) || oneOf.length < 2) {
        violations.push(`${path}.oneOf must be an array of at least two schemas`);
      } else {
        oneOf.forEach((branch, index) => visit(branch, `${path}.oneOf[${index}]`));
      }
      for (const key of ONE_OF_SIBLING_KEYWORDS) {
        if (Object.hasOwn(node, key))
          violations.push(`${path}.${key} is not supported beside oneOf`);
      }
      seen.delete(node);
      return;
    }
    const type = node.type;
    if (typeof type !== "string" || !SCHEMA_TYPES.includes(type)) {
      violations.push(Array.isArray(type) ? `${path}.type must be a single type string (type arrays are not supported)` : `${path}.type must be one of ${SCHEMA_TYPES.join("/")}`);
      seen.delete(node);
      return;
    }
    const allowedFor = {
      properties: ["object"],
      required: ["object"],
      additionalProperties: ["object"],
      items: ["array"],
      enum: SCALAR_TYPES,
      const: SCALAR_TYPES
    };
    for (const [key, types] of Object.entries(allowedFor)) {
      if (Object.hasOwn(node, key) && !types.includes(type)) {
        violations.push(`${path}.${key} is not supported on type "${type}"`);
      }
    }
    if (type === "object") {
      if (Object.hasOwn(node, "properties")) {
        const properties = node.properties;
        if (!isPlainRecord(properties))
          violations.push(`${path}.properties must be an object of schemas`);
        else
          for (const [key, child] of Object.entries(properties))
            visit(child, `${path}.properties.${key}`);
      }
      visitObjectTail(node, path);
    } else if (type === "array") {
      if (Object.hasOwn(node, "items"))
        visit(node.items, `${path}.items`);
    } else {
      const hasEnum = Object.hasOwn(node, "enum");
      const allowed = hasEnum ? node.enum : undefined;
      const enumValid = Array.isArray(allowed) && allowed.length > 0 && allowed.every((entry) => scalarMatches(type, entry));
      if (hasEnum && !enumValid)
        violations.push(`${path}.enum must be a non-empty array of ${type} values`);
      if (Object.hasOwn(node, "const")) {
        if (!scalarMatches(type, node.const))
          violations.push(`${path}.const must be a ${type} value`);
        else if (enumValid && !allowed.includes(node.const)) {
          violations.push(`${path}.const must be one of ${path}.enum when both are declared`);
        }
      }
    }
    seen.delete(node);
  };
  visit(root, rootPath);
  return violations;
}
function schemaEqual(left, right) {
  if (left === right)
    return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length)
      return false;
    return left.every((entry, index) => schemaEqual(entry, right[index]));
  }
  if (!isPlainRecord(left) || !isPlainRecord(right))
    return false;
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length)
    return false;
  return leftKeys.every((key) => Object.hasOwn(right, key) && schemaEqual(left[key], right[key]));
}
var MAX_PROJECTION_DEPTH = 32;
function note(projector, path, message) {
  projector.notes.push(`${path}: ${message}`);
}
function fail(projector, path, message) {
  projector.unprojectable.push(`${path}: ${message}`);
  return;
}
function projectNode(projector, node, path) {
  if (projector.depth > MAX_PROJECTION_DEPTH)
    return fail(projector, path, "nesting is too deep to project");
  if (node === true) {
    note(projector, path, "boolean schema `true` projected to the unconstrained schema `{}`");
    return {};
  }
  if (node === false)
    return fail(projector, path, "boolean schema `false` has no projection (nothing validates against it)");
  if (!isPlainRecord(node))
    return fail(projector, path, "a schema must be an object");
  const projected = {};
  const push = (key, value) => {
    projected[key] = value;
  };
  if (Object.hasOwn(node, "description")) {
    if (typeof node.description === "string")
      push("description", node.description);
    else
      note(projector, path, "dropped `description`: it is not a string");
  }
  if (Object.hasOwn(node, "title")) {
    if (typeof node.title === "string")
      push("title", node.title);
    else
      note(projector, path, "dropped `title`: it is not a string");
  }
  for (const key of ["default", "examples"]) {
    if (!Object.hasOwn(node, key))
      continue;
    if (isLosslessJson(node[key], new Set))
      push(key, node[key]);
    else
      note(projector, path, `dropped \`${key}\`: it is not lossless JSON data`);
  }
  for (const key of Object.keys(node)) {
    if (SCHEMA_CONSTRAINT_KEYWORDS.includes(key) || SCHEMA_ANNOTATION_KEYWORDS.includes(key))
      continue;
    note(projector, path, `dropped unsupported keyword \`${key}\``);
  }
  const hasOneOf = Object.hasOwn(node, "oneOf");
  let declaredType;
  if (Object.hasOwn(node, "type")) {
    const type = node.type;
    if (Array.isArray(type)) {
      const entries = type.filter((entry) => typeof entry === "string" && SCHEMA_TYPES.includes(entry));
      if (entries.length !== type.length)
        return fail(projector, path, "a type array contains an entry outside the subset");
      if (entries.length === 1) {
        declaredType = entries[0];
        note(projector, path, `type array [${entries.join(", ")}] projected to the single type "${declaredType}"`);
      } else if (entries.length === 2 && entries.includes("null")) {
        const [nonNull] = entries.filter((entry) => entry !== "null");
        if (nonNull === undefined)
          return fail(projector, path, "a type array of only `null` has no projection");
        const rest = { ...node, type: nonNull };
        delete rest.oneOf;
        const branch = projectNode(projector, rest, `${path}<${nonNull}>`);
        if (branch === undefined)
          return;
        note(projector, path, `type array [${entries.join(", ")}] projected to oneOf with a null branch`);
        return { ...projected, oneOf: [branch, { type: "null" }] };
      } else {
        return fail(projector, path, `type array [${entries.join(", ")}] cannot be projected onto a single type`);
      }
    } else if (typeof type === "string" && SCHEMA_TYPES.includes(type)) {
      declaredType = type;
    } else {
      note(projector, path, `dropped \`type\`: ${JSON.stringify(type)} is outside the subset`);
    }
  }
  if (hasOneOf) {
    const oneOf = node.oneOf;
    if (!Array.isArray(oneOf) || oneOf.length === 0)
      return fail(projector, path, "`oneOf` must be a non-empty array");
    projector.depth += 1;
    const branches = oneOf.map((branch, index) => projectNode(projector, branch, `${path}.oneOf[${index}]`));
    projector.depth -= 1;
    if (branches.some((branch) => branch === undefined))
      return;
    const siblings = {};
    for (const key of ONE_OF_SIBLING_KEYWORDS)
      if (Object.hasOwn(node, key))
        siblings[key] = node[key];
    let finalBranches = branches;
    if (Object.keys(siblings).length > 0) {
      const nested = finalBranches.map((branch, index) => {
        if (Object.hasOwn(branch, "oneOf")) {
          fail(projector, path, `oneOf branch ${index} itself declares oneOf and has a sibling constraint to merge`);
          return;
        }
        const merged = { ...branch, ...siblings };
        const violations = schemaViolations(merged);
        if (violations.length > 0) {
          fail(projector, path, `oneOf sibling constraints cannot be nested into branch ${index} (${violations[0]})`);
          return;
        }
        return merged;
      });
      if (nested.some((branch) => branch === undefined))
        return;
      finalBranches = nested;
      note(projector, path, `sibling constraint keyword(s) ${Object.keys(siblings).join("/")} nested into every oneOf branch`);
    }
    if (finalBranches.length === 1) {
      note(projector, path, "single-branch `oneOf` collapsed into that branch");
      return { ...projected, ...finalBranches[0] };
    }
    if (declaredType !== undefined) {
      finalBranches = finalBranches.map((branch) => Object.hasOwn(branch, "type") ? branch : { ...branch, type: declaredType });
      note(projector, path, `type "${declaredType}" moved onto every oneOf branch (type and oneOf cannot be siblings)`);
    }
    return { ...projected, oneOf: finalBranches };
  }
  if (declaredType === undefined) {
    if (Object.hasOwn(node, "properties") || Object.hasOwn(node, "additionalProperties"))
      declaredType = "object";
    else if (Object.hasOwn(node, "items"))
      declaredType = "array";
    else if (Object.hasOwn(node, "enum") && Array.isArray(node.enum) && node.enum.length > 0) {
      const candidate = SCALAR_TYPES.find((scalar) => node.enum.every((entry) => scalarMatches(scalar, entry)));
      if (candidate !== undefined)
        declaredType = candidate;
    } else if (Object.hasOwn(node, "const")) {
      declaredType = SCALAR_TYPES.find((scalar) => scalarMatches(scalar, node.const));
    } else if (Object.hasOwn(node, "required")) {
      return fail(projector, path, "`required` without `properties` cannot be projected");
    }
    if (declaredType !== undefined)
      note(projector, path, `inferred type "${declaredType}" from the declared children`);
  }
  if (declaredType === undefined) {
    const foreign = Object.keys(node).filter((key) => !SCHEMA_CONSTRAINT_KEYWORDS.includes(key) && !SCHEMA_ANNOTATION_KEYWORDS.includes(key));
    if (foreign.length > 0 || Object.keys(projected).length === 0)
      return {};
    return projected;
  }
  push("type", declaredType);
  if (declaredType === "object") {
    if (Object.hasOwn(node, "properties")) {
      const properties = node.properties;
      if (!isPlainRecord(properties))
        return fail(projector, path, "`properties` must be an object of schemas");
      projector.depth += 1;
      const kept = {};
      for (const [key, child] of Object.entries(properties)) {
        const branch = projectNode(projector, child, `${path}.properties.${key}`);
        if (branch === undefined) {
          projector.notes.push(`${path}.properties.${key}: property dropped (no projection)`);
          continue;
        }
        kept[key] = branch;
      }
      projector.depth -= 1;
      push("properties", kept);
    }
    if (Object.hasOwn(node, "required")) {
      const required = node.required;
      if (!Array.isArray(required) || required.some((entry) => typeof entry !== "string")) {
        note(projector, path, "dropped `required`: it is not an array of strings");
      } else {
        const declared = isPlainRecord(projected.properties) ? projected.properties : {};
        const kept = required.filter((name) => Object.hasOwn(declared, name));
        if (kept.length !== required.length) {
          note(projector, path, `dropped required entr(ies) not present in the projected properties: ${required.filter((name) => !kept.includes(name)).join(", ")}`);
        }
        if (kept.length > 0)
          push("required", kept);
      }
    }
    if (Object.hasOwn(node, "additionalProperties")) {
      const value = node.additionalProperties;
      if (typeof value === "boolean")
        push("additionalProperties", value);
      else {
        push("additionalProperties", true);
        note(projector, path, "additionalProperties schema projected to `true` (only a boolean is supported)");
      }
    }
  } else if (declaredType === "array") {
    if (Object.hasOwn(node, "items")) {
      projector.depth += 1;
      const items = projectNode(projector, node.items, `${path}.items`);
      projector.depth -= 1;
      if (items === undefined)
        return fail(projector, path, "`items` cannot be projected");
      push("items", items);
    }
  } else {
    if (Object.hasOwn(node, "enum")) {
      const allowed = node.enum;
      if (Array.isArray(allowed) && allowed.length > 0 && allowed.every((entry) => scalarMatches(declaredType, entry))) {
        push("enum", allowed);
      } else {
        note(projector, path, `dropped \`enum\`: it is not a non-empty array of ${declaredType} values`);
      }
    }
    if (Object.hasOwn(node, "const")) {
      if (scalarMatches(declaredType, node.const) && (!Array.isArray(projected.enum) || projected.enum.includes(node.const))) {
        push("const", node.const);
      } else {
        note(projector, path, `dropped \`const\`: it is not a ${declaredType} value inside \`enum\``);
      }
    }
  }
  for (const key of ["items", "properties", "required", "additionalProperties", "enum", "const"]) {
    if (Object.hasOwn(node, key) && !Object.hasOwn(projected, key) && !projector.notes.some((line) => line.startsWith(`${path}: dropped \`${key}\``))) {
      const legal = key === "items" && declaredType === "array" || (key === "properties" || key === "required" || key === "additionalProperties") && declaredType === "object" || (key === "enum" || key === "const") && SCALAR_TYPES.includes(declaredType);
      if (!legal)
        note(projector, path, `dropped \`${key}\`: it is not supported on type "${declaredType}"`);
    }
  }
  return projected;
}
function objectRootedSchema(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, wrapped: false, rootType: typeof value, schema: {}, reason: "the schema is not an object" };
  }
  const schema = value;
  const declared = schema.type;
  const rootType = typeof declared === "string" ? declared : "unspecified";
  if (declared === "object" || declared === undefined && (Object.hasOwn(schema, "properties") || Object.hasOwn(schema, "required") || Object.hasOwn(schema, "additionalProperties") || schema.oneOf === undefined)) {
    return { ok: true, wrapped: false, rootType, schema };
  }
  return {
    ok: true,
    wrapped: true,
    rootType,
    schema: {
      type: "object",
      properties: { value: schema },
      required: ["value"],
      additionalProperties: false
    }
  };
}
function projectSchema(value) {
  const projector = { notes: [], unprojectable: [], depth: 0 };
  const schema = projectNode(projector, value, "schema");
  if (schema === undefined) {
    return { violations: projector.unprojectable, lossy: true, notes: projector.notes };
  }
  const violations = schemaViolations(schema);
  if (violations.length > 0) {
    return { violations, lossy: true, notes: projector.notes };
  }
  return { schema, violations: [], lossy: !schemaEqual(value, schema), notes: projector.notes };
}

// packages/mpd-ext-plugin/src/mcp.ts
class ToolGenerationConflict extends Error {
  constructor(text) {
    super(text);
    this.name = "ToolGenerationConflict";
  }
}
function pendingItem(index) {
  return `contributes.mcp[${index}]`;
}
function setPending(entry, index, reason) {
  const item = pendingItem(index);
  entry.pending = entry.pending.filter((line) => line.item !== item);
  if (reason !== undefined)
    entry.pending.push({ item, reason });
}
function addError(entry, item, reason) {
  if (entry.errors.some((line) => line.item === item && line.reason === reason))
    return;
  entry.errors.push({ item, reason });
}
function resolveTimeouts(item, config) {
  const connect = item.connectTimeoutMs === MPD_EXT_CONTRACT.defaultConnectTimeoutMs ? config.mcp.connectTimeoutMs : item.connectTimeoutMs;
  const call = item.toolCallTimeoutMs === MPD_EXT_CONTRACT.defaultToolCallTimeoutMs ? config.mcp.toolCallTimeoutMs : item.toolCallTimeoutMs;
  return { connect, call };
}
function renderResult(value) {
  const record = typeof value === "object" && value !== null ? value : {};
  const content = Array.isArray(record.content) ? record.content : [];
  const texts = content.filter((block) => typeof block === "object" && block !== null && block.type === "text" && typeof block.text === "string").map((block) => block.text);
  if (texts.length > 0)
    return texts.join(`
`);
  const structured = record.structuredContent;
  if (structured !== undefined)
    return JSON.stringify(structured, null, 2);
  return content.length > 0 ? JSON.stringify(content) : "(no output)";
}

class ServerRuntime {
  extension;
  serverName;
  entry;
  index;
  item;
  dsh;
  warn;
  timeouts;
  cwd;
  client;
  disposers = new Map;
  state = "connecting";
  reason;
  chain = Promise.resolve();
  constructor(options) {
    this.entry = options.entry;
    this.extension = options.entry.id;
    this.serverName = options.item.serverName;
    this.index = options.index;
    this.item = options.item;
    this.dsh = options.dsh;
    this.warn = options.warn;
    this.timeouts = resolveTimeouts(options.item, options.config);
    this.cwd = options.entry.root === "" ? process.cwd() : resolve6(options.entry.root, options.item.cwd === "" ? "." : options.item.cwd);
    if (options.disabled === true)
      this.state = "disabled";
    this.record();
  }
  view() {
    const tools = [...this.disposers.keys()];
    const stderrTail = this.client?.stderrTail();
    return {
      extension: this.extension,
      serverName: this.serverName,
      state: this.state,
      tools,
      ...stderrTail !== undefined && stderrTail.length > 0 ? { stderrTail } : {},
      ...this.reason === undefined ? {} : { reason: this.reason }
    };
  }
  record() {
    const view = this.view();
    const record = {
      serverName: this.serverName,
      state: this.state,
      tools: view.tools,
      ...view.stderrTail === undefined ? {} : { stderrTail: view.stderrTail }
    };
    this.entry.mcp[this.index] = record;
    const label = `server "${this.serverName}"`;
    if (this.state === "connected")
      setPending(this.entry, this.index, undefined);
    else if (this.state === "connecting") {
      setPending(this.entry, this.index, `pending: ${label} is connecting (connectTimeoutMs=${this.timeouts.connect}, toolCallTimeoutMs=${this.timeouts.call})`);
    } else if (this.state === "disabled") {
      setPending(this.entry, this.index, `disabled: extensions.mcp.enabled=false — ${label} is not connected`);
    } else {
      setPending(this.entry, this.index, `pending: ${label} is not connected (${this.state}) — connectTimeoutMs=${this.timeouts.connect}, toolCallTimeoutMs=${this.timeouts.call}`);
    }
  }
  fail(state, error) {
    this.state = state;
    this.reason = errorMessage(error);
    const tail = this.client?.stderrTail() ?? "";
    addError(this.entry, pendingItem(this.index), `server "${this.serverName}" ${state}: ${this.reason}${tail.length > 0 ? `; child stderr tail: ${tail}` : ""}`);
    this.warn(`extension "${this.extension}" mcp server "${this.serverName}" ${state}: ${this.reason}`);
    this.record();
  }
  async activate() {
    if (this.state === "disabled")
      return;
    const client = new McpStdioClient({
      serverName: this.serverName,
      command: this.item.command,
      args: [...this.item.args],
      env: { ...this.item.env },
      cwd: this.cwd
    }, {
      onNotification: (notification) => {
        if (notification.method !== "notifications/tools/list_changed")
          return;
        this.resync();
      },
      onExit: (info) => {
        if (this.state !== "connected")
          return;
        this.fail("failed", new Error(`the server process exited (code=${String(info.code)}, signal=${String(info.signal)})`));
      }
    });
    this.client = client;
    try {
      await client.start(this.timeouts.connect);
      await this.syncTools(this.timeouts.connect);
      this.state = "connected";
      this.reason = undefined;
      this.record();
    } catch (error) {
      await client.close().catch(() => {});
      this.fail(error instanceof ToolGenerationConflict ? "failed" : "unavailable", error);
    }
  }
  async syncTools(timeoutMs) {
    const client = this.client;
    if (client === undefined)
      throw new Error("the server is not started");
    const advertised = await client.listTools(timeoutMs);
    const next = new Map;
    const skipped = [];
    const notes = [];
    for (const tool of advertised) {
      const built = this.buildDefinition(client, tool, skipped, notes);
      if (built === undefined)
        continue;
      if (next.has(built.name)) {
        throw new Error(`server "${this.serverName}" listed tool "${tool.name}" more than once — invalid tool list`);
      }
      const ownedByThisGeneration = this.disposers.has(built.name);
      if (!ownedByThisGeneration && this.dsh.hasTool(built.name)) {
        skipped.push(`tool "${tool.name}" skipped: the public name "${built.name}" is already registered by another tool`);
        continue;
      }
      next.set(built.name, built);
    }
    for (const dispose of this.disposers.values())
      dispose();
    this.disposers = new Map;
    try {
      for (const [publicName, definition] of next) {
        this.disposers.set(publicName, this.dsh.registerTool(definition));
      }
    } catch (error) {
      for (const dispose of this.disposers.values())
        dispose();
      this.disposers = new Map;
      throw new ToolGenerationConflict(`tool registration failed, no tools registered from "${this.serverName}": ${errorMessage(error)}`);
    }
    for (const line of skipped)
      addError(this.entry, pendingItem(this.index), line);
    for (const line of notes)
      addError(this.entry, pendingItem(this.index), line);
    this.warn(`extension "${this.extension}" mcp server "${this.serverName}": ${this.disposers.size} tool(s) published` + (skipped.length > 0 ? `, ${skipped.length} skipped` : "") + (notes.length > 0 ? `, ${notes.length} downgraded` : ""));
    this.record();
  }
  buildDefinition(client, tool, skipped, notes) {
    const publicName = publicToolName(this.serverName, tool.name);
    let parameters = {};
    if (tool.inputSchema !== undefined) {
      const projection = projectSchema(tool.inputSchema);
      if (projection.schema === undefined) {
        skipped.push(`tool "${tool.name}" skipped: its inputSchema cannot be projected onto the harness subset (${projection.violations.join("; ")})`);
        return;
      }
      const rooted = objectRootedSchema(projection.schema);
      if (!rooted.ok) {
        skipped.push(`tool "${tool.name}" skipped: its inputSchema has no object root and cannot be normalized (${rooted.reason})`);
        return;
      }
      const rootedViolations = schemaViolations(rooted.schema);
      if (rootedViolations.length > 0) {
        skipped.push(`tool "${tool.name}" skipped: normalizing its inputSchema root produced a schema outside the harness subset (${rootedViolations.join("; ")})`);
        return;
      }
      if (rooted.wrapped) {
        notes.push(`tool "${tool.name}": the server advertises a non-object inputSchema root ("${rooted.rootType}"); every harness tool call carries an ARGUMENTS OBJECT,` + ` so the payload is projected under the single property "value" — the server should declare an object root`);
      }
      parameters = rooted.schema;
    }
    let structuredSchema;
    if (tool.outputSchema !== undefined) {
      const projection = projectSchema(tool.outputSchema);
      if (projection.schema === undefined) {
        notes.push(`tool "${tool.name}": its outputSchema is outside the harness subset (${projection.violations.join("; ")})` + ` — the tool is registered WITHOUT structuredContent (the schema is dropped, never rewritten)`);
      } else if (projection.lossy) {
        notes.push(`tool "${tool.name}": its outputSchema would have to be rewritten for the harness subset (${projection.notes.join("; ")})` + ` — the tool is registered WITHOUT structuredContent (the schema is dropped, never rewritten)`);
      } else {
        structuredSchema = projection.schema;
      }
    }
    const outputSchema = {
      type: "object",
      properties: {
        content: { type: "array", items: {} },
        ...structuredSchema === undefined ? {} : { structuredContent: structuredSchema }
      },
      required: structuredSchema === undefined ? ["content"] : ["content", "structuredContent"],
      additionalProperties: false
    };
    const violations = schemaViolations(outputSchema);
    if (violations.length > 0) {
      skipped.push(`tool "${tool.name}" skipped: the bridge's own output schema is invalid (${violations.join("; ")})`);
      return;
    }
    return {
      name: publicName,
      description: typeof tool.description === "string" && tool.description.length > 0 ? tool.description : `MCP tool "${tool.name}" from server "${this.serverName}" (extension "${this.extension}")`,
      parameters,
      output: {
        schema: outputSchema,
        render: (_args, value) => [{ type: "text", text: renderResult(value) }]
      },
      timeoutMs: this.timeouts.call,
      execute: async (args, exec) => {
        const callArgs = typeof args === "object" && args !== null ? args : {};
        return await this.call(client, tool.name, callArgs, exec ?? {}, structuredSchema !== undefined);
      }
    };
  }
  async call(client, rawName, args, exec, hasStructured) {
    if (!client.alive) {
      throw new Error(`mcp server "${this.serverName}" is not running (state=${this.state}${this.reason === undefined ? "" : `: ${this.reason}`})`);
    }
    let result;
    try {
      result = await client.callTool(rawName, args, { timeoutMs: this.timeouts.call, signal: exec.signal });
    } catch (error) {
      if (!client.alive && this.state === "connected")
        this.fail("failed", error);
      throw error;
    }
    if (result.isError === true) {
      throw new Error(renderResult({ content: result.content, structuredContent: result.structuredContent }));
    }
    const content = Array.isArray(result.content) ? result.content : undefined;
    const blocks = content ?? [{ type: "text", text: renderResult(result) }];
    return {
      content: blocks,
      ...hasStructured && result.structuredContent !== undefined ? { structuredContent: result.structuredContent } : {}
    };
  }
  resync() {
    this.chain = this.chain.then(async () => {
      if (this.client === undefined || !this.client.alive)
        return;
      try {
        await this.syncTools(this.timeouts.connect);
        this.state = "connected";
        this.reason = undefined;
        this.record();
      } catch (error) {
        if (error instanceof ToolGenerationConflict) {
          this.fail("failed", error);
          return;
        }
        addError(this.entry, pendingItem(this.index), `server "${this.serverName}" tool re-sync failed: ${errorMessage(error)}`);
        this.warn(`extension "${this.extension}" mcp server "${this.serverName}" tool re-sync failed: ${errorMessage(error)}`);
      }
    });
    return this.chain;
  }
  async dispose() {
    for (const dispose of this.disposers.values())
      dispose();
    this.disposers = new Map;
    this.record();
    const client = this.client;
    this.client = undefined;
    if (client !== undefined)
      await client.close().catch(() => {});
  }
}
function runtimesForEntry(entry, options, config) {
  const runtimes = [];
  const items = entry.descriptor.contributes.mcp;
  if (items.length === 0 || items.length !== entry.contributions.mcp)
    return runtimes;
  for (const [index, item] of items.entries()) {
    if (entry.root === "") {
      entry.mcp[index] = { serverName: item.serverName, state: "unavailable", tools: [] };
      setPending(entry, index, `pending: an extension root is required to start server "${item.serverName}" (pass { root } to register())`);
      addError(entry, pendingItem(index), `server "${item.serverName}" was not started: the extension has no root`);
      continue;
    }
    if (!effectiveEnabled(entry, config) || !config.mcp.enabled) {
      runtimes.push(new ServerRuntime({ entry, index, item, dsh: options.dsh, config, warn: options.warn, disabled: true }));
      continue;
    }
    runtimes.push(new ServerRuntime({ entry, index, item, dsh: options.dsh, config, warn: options.warn }));
  }
  return runtimes;
}
async function connectExtensionMcpServers(options) {
  const config = options.config();
  const runtimes = options.entries.flatMap((entry) => runtimesForEntry(entry, options, config));
  await Promise.all(runtimes.map((runtime) => runtime.activate()));
  let disposed = false;
  return {
    view: () => runtimes.map((runtime) => runtime.view()),
    resync: async (serverName) => {
      const runtime = runtimes.find((candidate) => candidate.serverName === serverName);
      if (runtime === undefined)
        throw new Error(`unknown mcp server "${serverName}"`);
      await runtime.resync();
    },
    adopt: async (entry) => {
      if (disposed)
        return;
      const adopted = runtimesForEntry(entry, options, options.config());
      runtimes.push(...adopted);
      await Promise.all(adopted.map((runtime) => runtime.activate()));
    },
    dispose: async () => {
      if (disposed)
        return;
      disposed = true;
      await Promise.all(runtimes.map((runtime) => runtime.dispose()));
    }
  };
}

// packages/mpd-ext-plugin/src/index.ts
var name = "mpd-ext";
var REQUIRED_SEAMS = [DSH_SEAM_TOOLS, DSH_SEAM_SKILLS];
var inject = [...REQUIRED_SEAMS];
var ERROR_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: { item: { type: "string" }, reason: { type: "string" } },
  required: ["item", "reason"]
};
var SHADOW_PAIR_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: { plane: { type: "string" }, root: { type: "string" } },
  required: ["plane", "root"]
};
var SHADOW_RECORD_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: { id: { type: "string" }, kept: SHADOW_PAIR_SCHEMA, shadowed: SHADOW_PAIR_SCHEMA },
  required: ["id", "kept", "shadowed"]
};
var STRING_ARRAY_SCHEMA = { type: "array", items: { type: "string" } };
function text(content) {
  return [{ type: "text", text: content }];
}
function cwdOf(options) {
  const cwd = options?.cwd;
  return typeof cwd === "string" && cwd.length > 0 ? cwd : undefined;
}
function toView(entry, config) {
  const pending = entry.pending.map((error) => ({ ...error }));
  if (!config.mcp.enabled && entry.descriptor.contributes.mcp.length > 0) {
    pending.push({
      item: "contributes.mcp",
      reason: `mcp contributions are disabled by config (extensions.mcp.enabled=false) — every declared server of "${entry.id}" stays disconnected`
    });
  }
  return {
    id: entry.id,
    origin: entry.origin,
    plane: entry.plane,
    root: entry.root,
    source: entry.source,
    enabled: effectiveEnabled(entry, config),
    descriptor: entry.descriptor,
    providerName: entry.providerName,
    contributions: { ...entry.contributions },
    errors: entry.errors.map((error) => ({ ...error })),
    pending,
    resolvedRoots: {
      root: entry.resolvedRoots.root,
      skills: [...entry.resolvedRoots.skills],
      flows: [...entry.resolvedRoots.flows],
      roles: [...entry.resolvedRoots.roles]
    },
    skills: [...entry.skills],
    flows: [...entry.flows],
    roles: [...entry.roles],
    mcp: entry.mcp.map((record) => ({ ...record, tools: [...record.tools] })),
    flowDocs: entry.flowDocs,
    flowEntries: entry.flowEntries
  };
}
async function apply(ctx, config = {}) {
  try {
    await mount(ctx, config);
  } catch (error) {
    const line = "[mpd-ext] apply failed: " + errorMessage(error);
    try {
      if (ctx?.logger && typeof ctx.logger.warn === "function")
        ctx.logger.warn(line);
      else
        rowLogLine("mpd-ext", line);
    } catch {}
  }
}
async function mount(ctx, config = {}) {
  const warn = (line) => {
    const text2 = "[mpd-ext] " + line;
    try {
      rowLogLine("mpd-ext", text2);
      if (ctx?.logger && typeof ctx.logger.warn === "function")
        ctx.logger.warn(text2);
    } catch {}
  };
  let dsh;
  try {
    dsh = createLazyDshAdapter(ctx, { label: "mpd-ext", warn });
  } catch (error) {
    warn("adapter unavailable, extension interface not mounted: " + errorMessage(error));
    return;
  }
  const seams = (() => {
    try {
      return dsh.capabilities();
    } catch {
      return;
    }
  })();
  if (seams !== undefined && (seams.toolsRegister !== true || seams.skillsProvider !== true)) {
    warn("FATAL: the harness seams this row registers through are unavailable" + " (toolsRegister=" + String(seams.toolsRegister) + ", skillsProvider=" + String(seams.skillsProvider) + ")" + " — the four tools and the skills provider will NOT be registered in this session." + " This row must declare inject: " + JSON.stringify([...REQUIRED_SEAMS]) + ".");
  }
  const registry = new MpdExtensionRegistry;
  const takenProviderNames = new Set;
  const projectProviderName = allocateProviderName(takenProviderNames, "mpd-ext:project-plane");
  const registeredProviderNames = [];
  const registerEntryProvider = (entry) => {
    if (entry.skillEntries.length === 0 && entry.flowEntries.length === 0)
      return true;
    try {
      const provider = createSkillProvider({
        name: entry.providerName,
        warn,
        onSkip: (reason) => {
          if (entry.errors.some((error) => error.item === "contributes.skills" && error.reason === reason))
            return;
          entry.errors.push({ item: "contributes.skills", reason });
        },
        entries: (listOptions) => {
          if (!effectiveEnabled(entry, extensionConfig(ctx)))
            return [];
          const root = cwdOf(listOptions);
          if (root !== undefined && projectExtensionIds(root).has(entry.id))
            return [];
          return [...entry.skillEntries, ...entry.flowEntries];
        }
      });
      dsh.registerSkillProvider(() => provider);
      registeredProviderNames.push(entry.providerName);
      return true;
    } catch (error) {
      entry.errors.push({ item: "contributes.skills", reason: "skill provider registration failed: " + errorMessage(error) });
      warn(`skill provider for "${entry.id}" not registered: ` + errorMessage(error));
      return false;
    }
  };
  const planes = [
    ["user", userExtensionsDir()],
    ["bundle", bundleExtensionsDir()]
  ];
  const keptEntries = [];
  for (const [plane, dir] of planes) {
    try {
      const discovery = discoverPlane({ plane, dir, providerNameFor: (id) => allocateProviderName(takenProviderNames, "mpd-ext:" + id), warn });
      for (const entry of discovery.entries) {
        const added = registry.add(entry);
        if (added.ok) {
          registerEntryProvider(entry);
          keptEntries.push(entry);
        }
      }
      for (const rejected of discovery.rejected)
        registry.addRejected(rejected);
    } catch (error) {
      warn(`plane "${plane}" discovery failed: ` + errorMessage(error));
    }
  }
  let projectClaimDir;
  const projectSkillSkips = new Map;
  const PROJECT_SKIP_MAX = 128;
  const recordProjectSkip = (dir, name2, reason) => {
    if (projectSkillSkips.size >= PROJECT_SKIP_MAX)
      projectSkillSkips.clear();
    projectSkillSkips.set(`${dir}\x00${name2 ?? "*"}`, reason);
  };
  try {
    const projectProvider = createSkillProvider({
      name: projectProviderName,
      warn,
      onSkip: (reason, name2) => {
        const dir = projectClaimDir;
        if (dir !== undefined)
          recordProjectSkip(dir, name2, reason);
      },
      entries: (listOptions) => {
        const root = cwdOf(listOptions);
        projectClaimDir = root === undefined ? undefined : projectExtensionsDir(root);
        if (root === undefined)
          return [];
        const discovery = discoverPlane({
          plane: "project",
          dir: projectExtensionsDir(root),
          providerNameFor: () => projectProviderName,
          warn
        });
        const current = extensionConfig(ctx);
        const documents = [];
        for (const entry of discovery.entries) {
          if (!effectiveEnabled(entry, current))
            continue;
          documents.push(...entry.skillEntries, ...entry.flowEntries);
        }
        return documents;
      }
    });
    dsh.registerSkillProvider((control) => {
      const observe = projectSkillWatcher(control, warn);
      return {
        ...projectProvider,
        list(options) {
          const cwd = cwdOf(options);
          if (cwd !== undefined)
            observe(cwd);
          return projectProvider.list(options);
        }
      };
    });
    registeredProviderNames.push(projectProviderName);
  } catch (error) {
    warn("project-plane skill provider not registered: " + errorMessage(error));
  }
  const snapshot = (exec) => {
    const root = dsh.workspaceRoot(exec);
    const dir = projectExtensionsDir(root);
    let discovery = { plane: "project", dir, entries: [], rejected: [], done: true };
    try {
      discovery = discoverPlane({
        plane: "project",
        dir,
        providerNameFor: () => projectProviderName,
        warn
      });
    } catch (error) {
      warn("project-plane discovery failed: " + errorMessage(error));
    }
    const current = extensionConfig(ctx);
    for (const entry of discovery.entries) {
      for (const document of [...entry.skillEntries, ...entry.flowEntries]) {
        const reason = projectSkillSkips.get(`${dir}\x00${document.document.name}`) ?? projectSkillSkips.get(`${dir}\x00*`);
        if (reason === undefined)
          continue;
        if (entry.errors.some((error) => error.reason === reason))
          continue;
        entry.errors.push({ item: "contributes.skills", reason });
      }
    }
    const merged = registry.view(discovery, { isEnabled: (entry) => effectiveEnabled(entry, current) });
    const extensions = merged.entries.map((entry) => toView(entry, current));
    const warnings = [];
    for (const record of merged.shadowed) {
      warnings.push(`extension "${record.id}" in the ${record.shadowed.plane} plane is shadowed by the ${record.kept.plane} plane (first wins)`);
    }
    for (const rejected of merged.rejected) {
      warnings.push(`extension "${rejected.id}" in the ${rejected.plane} plane was rejected: ${rejected.errors.map((error) => error.reason).join("; ")}`);
    }
    for (const view of extensions) {
      for (const pending of view.pending)
        warnings.push(`${view.id}: ${pending.reason}`);
    }
    return { extensions, shadowed: merged.shadowed, rejected: merged.rejected, warnings, config: current };
  };
  let bridge;
  const register = (descriptor, options = {}) => {
    const root = typeof options?.root === "string" && options.root.length > 0 ? options.root : "";
    const plane = options?.plane === "project" || options?.plane === "user" || options?.plane === "bundle" ? options.plane : "bundle";
    const declared = descriptor?.id;
    const id = typeof declared === "string" && declared.length > 0 ? declared : "unnamed";
    try {
      const built = buildExtension({
        input: descriptor,
        plane,
        origin: "plugin",
        root,
        source: "register()",
        fallbackId: id,
        providerName: allocateProviderName(takenProviderNames, "mpd-ext:" + id)
      });
      if (built.rejected !== undefined) {
        registry.addRejected(built.rejected);
        return { ok: false, id: built.rejected.id, errors: built.rejected.errors };
      }
      const entry = built.entry;
      const added = registry.add(entry);
      if (added.ok) {
        registerEntryProvider(entry);
        bridge?.adopt(entry);
      }
      return { ok: added.ok, id: entry.id, errors: entry.errors, ...added.shadowed === undefined ? {} : { shadowed: added.shadowed } };
    } catch (error) {
      const errors = [{ item: "descriptor", reason: "registration failed: " + errorMessage(error) }];
      registry.addRejected({ id, plane, origin: "plugin", root, source: "register()", errors });
      return { ok: false, id, errors };
    }
  };
  const service = {
    apiVersion: MPD_EXT_API_VERSION,
    get adapterIdentity() {
      return dshAdapterIdentity(ctx);
    },
    register,
    list: (options = {}) => snapshot(options?.exec),
    describe: (id, options = {}) => snapshot(options?.exec).extensions.find((entry) => entry.id === String(id ?? "")),
    flows: (options = {}) => snapshot(options?.exec).extensions.flatMap((entry) => entry.flowDocs.map((flow) => ({ extension: entry.id, enabled: entry.enabled, flow }))),
    flow: (id, options = {}) => {
      const wanted = String(id ?? "");
      for (const entry of snapshot(options?.exec).extensions) {
        const flow = entry.flowDocs.find((candidate) => candidate.id === wanted);
        if (flow !== undefined)
          return { extension: entry.id, enabled: entry.enabled, flow };
      }
      return;
    }
  };
  try {
    ctx.provide("mpdExtensions", service);
  } catch (error) {
    warn("ctx.provide(mpdExtensions) failed: " + errorMessage(error));
  }
  const registeredToolNames = [];
  const safeRegisterTool = (definition, onError) => {
    try {
      dsh.registerTool(definition);
      registeredToolNames.push(definition.name);
      return true;
    } catch (error) {
      onError(`tool "${definition?.name}" not registered: ` + errorMessage(error));
      return false;
    }
  };
  const EXPECTED_TOOLS = ["mpd_ext_list", "mpd_ext_show", "mpd_flow_list", "mpd_flow_show"];
  const shadowsFor = (view, entry) => view.shadowed.filter((record) => record.kept.plane === entry.plane && record.kept.root === entry.root);
  const skillCatalog = async (exec) => {
    try {
      const root = dsh.workspaceRoot(exec);
      const summaries = await dsh.listSkills({ cwd: root });
      const holders = new Map;
      for (const summary of summaries) {
        const name2 = summary?.name;
        if (typeof name2 !== "string" || holders.has(name2))
          continue;
        holders.set(name2, {
          provider: typeof summary.provider === "string" ? summary.provider : "",
          source: typeof summary.source === "string" ? summary.source : ""
        });
      }
      return { checked: true, reason: "", holders };
    } catch (error) {
      return { checked: false, reason: errorMessage(error), holders: new Map };
    }
  };
  const skillServingFor = (entry, catalog) => {
    const claimed = [...entry.skills, ...entry.flows];
    const served = [];
    const notServed = [];
    const detail = [];
    for (const name2 of claimed) {
      const holder = catalog.holders.get(name2);
      if (!catalog.checked) {
        detail.push({ name: name2, served: false, provider: "", source: "", note: `not verified: the harness catalog could not be read (${catalog.reason})` });
        continue;
      }
      const mine = holder !== undefined && holder.provider === entry.providerName && holder.source === entry.source;
      if (mine) {
        served.push(name2);
        detail.push({ name: name2, served: true, provider: holder.provider, source: holder.source, note: "" });
        continue;
      }
      notServed.push(name2);
      detail.push({
        name: name2,
        served: false,
        provider: holder?.provider ?? "",
        source: holder?.source ?? "",
        note: holder === undefined ? "not in the current catalog (the name may lose to another provider, or the extension may be disabled)" : holder.provider === entry.providerName ? `served by another extension under the same provider "${entry.providerName}" (source ${holder.source})` : `served by provider "${holder.provider}" instead of "${entry.providerName}"`
      });
    }
    return { checked: catalog.checked, reason: catalog.reason, served, notServed, detail };
  };
  const SKILL_SERVING_SCHEMA = {
    type: "object",
    additionalProperties: false,
    properties: {
      checked: { type: "boolean", description: "true when the harness skill catalog was readable; false means the claims below are NOT verified" },
      reason: { type: "string" },
      served: STRING_ARRAY_SCHEMA,
      notServed: STRING_ARRAY_SCHEMA,
      detail: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: { name: { type: "string" }, served: { type: "boolean" }, provider: { type: "string" }, source: { type: "string" }, note: { type: "string" } },
          required: ["name", "served", "provider", "source", "note"]
        }
      }
    },
    required: ["checked", "reason", "served", "notServed", "detail"]
  };
  const redactedDescriptor = (entry) => {
    const descriptor = entry.descriptor;
    const servers = descriptor?.contributes?.mcp;
    if (!Array.isArray(servers) || servers.length === 0)
      return entry.descriptor;
    return {
      ...entry.descriptor,
      contributes: {
        ...descriptor?.contributes,
        mcp: servers.map((server) => {
          const record = server;
          const env = record.env;
          if (env === undefined || env === null || typeof env !== "object")
            return record;
          const keys = Object.keys(env);
          return { ...record, env: Object.fromEntries(keys.map((key) => [key, "<redacted>"])) };
        })
      }
    };
  };
  const listValue = (view, catalog) => ({
    extensions: view.extensions.map((entry) => ({
      id: entry.id,
      origin: entry.origin,
      plane: entry.plane,
      root: entry.root,
      enabled: entry.enabled,
      contributions: { ...entry.contributions },
      skills: [...entry.skills],
      flows: [...entry.flows],
      roles: [...entry.roles],
      skillServing: skillServingFor(entry, catalog),
      errors: entry.errors.map((error) => ({ item: error.item, reason: error.reason })),
      pending: entry.pending.map((error) => ({ item: error.item, reason: error.reason })),
      shadows: shadowsFor(view, entry).map((record) => ({ plane: record.shadowed.plane, root: record.shadowed.root }))
    })),
    shadowed: view.shadowed.map((record) => ({
      id: record.id,
      kept: { plane: record.kept.plane, root: record.kept.root },
      shadowed: { plane: record.shadowed.plane, root: record.shadowed.root }
    })),
    rejected: view.rejected.map((record) => ({
      id: record.id,
      plane: record.plane,
      root: record.root,
      source: record.source,
      errors: record.errors.map((error) => ({ item: error.item, reason: error.reason }))
    })),
    warnings: [...view.warnings]
  });
  safeRegisterTool({
    name: "mpd_ext_list",
    description: "List every MPD extension known to this host: its id, origin (plugin code or discovered directory), plane (project user bundle), root, effective enabled state, contribution counts, per-item load errors and pending kinds. Also reports shadowed duplicate ids (first wins, never fatal) and extensions rejected outright. There is no reload tool in v1: restart dsh to re-read plugin code.",
    parameters: { type: "object", properties: {}, additionalProperties: false },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          extensions: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                id: { type: "string" },
                origin: { type: "string" },
                plane: { type: "string" },
                root: { type: "string" },
                enabled: { type: "boolean" },
                contributions: {
                  type: "object",
                  additionalProperties: false,
                  properties: { skills: { type: "number" }, flows: { type: "number" }, mcp: { type: "number" }, roles: { type: "number" } },
                  required: ["skills", "flows", "mcp", "roles"]
                },
                skills: STRING_ARRAY_SCHEMA,
                flows: STRING_ARRAY_SCHEMA,
                roles: STRING_ARRAY_SCHEMA,
                skillServing: SKILL_SERVING_SCHEMA,
                errors: { type: "array", items: ERROR_SCHEMA },
                pending: { type: "array", items: ERROR_SCHEMA },
                shadows: { type: "array", items: SHADOW_PAIR_SCHEMA }
              },
              required: ["id", "origin", "plane", "root", "enabled", "contributions", "skills", "flows", "roles", "skillServing", "errors", "pending", "shadows"]
            }
          },
          shadowed: { type: "array", items: SHADOW_RECORD_SCHEMA },
          rejected: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                id: { type: "string" },
                plane: { type: "string" },
                root: { type: "string" },
                source: { type: "string" },
                errors: { type: "array", items: ERROR_SCHEMA }
              },
              required: ["id", "plane", "root", "source", "errors"]
            }
          },
          warnings: { type: "array", items: { type: "string" } }
        },
        required: ["extensions", "shadowed", "rejected", "warnings"]
      },
      render: (_args, value) => {
        const lines = [
          `mpd extensions: ${value.extensions.length} (${value.shadowed.length} shadowed, ${value.rejected.length} rejected)`
        ];
        for (const entry of value.extensions) {
          lines.push(`- ${entry.id} [${entry.plane}/${entry.origin}] ${entry.enabled ? "enabled" : "disabled"}` + ` skills=${entry.contributions.skills} flows=${entry.contributions.flows} mcp=${entry.contributions.mcp} roles=${entry.contributions.roles}` + (entry.roles.length > 0 ? ` (roles: ${entry.roles.join(", ")})` : ""));
          if (entry.skillServing.checked !== true) {
            lines.push(`    skill serving UNVERIFIED: ${entry.skillServing.reason}`);
          } else if (entry.skillServing.notServed.length > 0) {
            lines.push(`    not served: ${entry.skillServing.notServed.join(", ")}`);
          }
          for (const error of entry.errors)
            lines.push(`    error ${error.item}: ${error.reason}`);
          for (const pending of entry.pending)
            lines.push(`    pending ${pending.item}: ${pending.reason}`);
          if (entry.shadows.length > 0)
            lines.push(`    shadows ${entry.shadows.map((shadow) => shadow.plane).join(", ")}`);
        }
        for (const rejected of value.rejected)
          lines.push(`! rejected ${rejected.id} (${rejected.plane}): ${rejected.errors.map((error) => error.reason).join("; ")}`);
        return text(lines.join(`
`));
      }
    },
    execute: async (_args, exec) => {
      const catalog = await skillCatalog(exec);
      return listValue(snapshot(exec), catalog);
    }
  }, warn);
  safeRegisterTool({
    name: "mpd_ext_show",
    description: "Show one MPD extension in full: descriptor, resolved asset roots, contributed skill/flow/role names, MCP server state and per-item errors. An unknown id reports the known ids.",
    parameters: {
      type: "object",
      properties: { id: { type: "string", description: "extension id (see mpd_ext_list)" } },
      required: ["id"],
      additionalProperties: false
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string" },
          origin: { type: "string" },
          plane: { type: "string" },
          root: { type: "string" },
          source: { type: "string" },
          enabled: { type: "boolean" },
          descriptor: { type: "object" },
          resolvedRoots: {
            type: "object",
            additionalProperties: false,
            properties: {
              root: { type: "string" },
              skills: STRING_ARRAY_SCHEMA,
              flows: STRING_ARRAY_SCHEMA,
              roles: STRING_ARRAY_SCHEMA
            },
            required: ["root", "skills", "flows", "roles"]
          },
          skills: STRING_ARRAY_SCHEMA,
          flows: STRING_ARRAY_SCHEMA,
          roles: STRING_ARRAY_SCHEMA,
          skillServing: SKILL_SERVING_SCHEMA,
          mcp: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                serverName: { type: "string" },
                state: { type: "string" },
                tools: STRING_ARRAY_SCHEMA,
                stderrTail: { type: "string" }
              },
              required: ["serverName", "state", "tools"]
            }
          },
          errors: { type: "array", items: ERROR_SCHEMA },
          pending: { type: "array", items: ERROR_SCHEMA },
          shadows: { type: "array", items: SHADOW_PAIR_SCHEMA }
        },
        required: ["id", "origin", "plane", "root", "source", "enabled", "descriptor", "resolvedRoots", "skills", "flows", "roles", "skillServing", "mcp", "errors", "pending", "shadows"]
      },
      render: (_args, value) => {
        const lines = [
          `extension ${value.id} [${value.plane}/${value.origin}] ${value.enabled ? "enabled" : "disabled"}`,
          `root: ${value.root || "(none)"}`,
          `source: ${value.source}`,
          `skills: ${value.skills.length > 0 ? value.skills.join(", ") : "(none)"}`,
          `flows: ${value.flows.length > 0 ? value.flows.join(", ") : "(none)"}`,
          `roles: ${value.roles.length > 0 ? value.roles.join(", ") : "(none)"}`,
          `mcp: ${value.mcp.length > 0 ? value.mcp.map((server) => `${server.serverName}=${server.state}`).join(", ") : "(none)"}`
        ];
        if (value.skillServing.checked !== true) {
          lines.push(`skill serving UNVERIFIED: ${value.skillServing.reason}`);
        } else {
          lines.push(`served skills: ${value.skillServing.served.length > 0 ? value.skillServing.served.join(", ") : "(none)"}`);
          for (const detail of value.skillServing.detail) {
            if (detail.served === true)
              continue;
            lines.push(`not served: ${detail.name} — ${detail.note}`);
          }
        }
        for (const error of value.errors)
          lines.push(`error ${error.item}: ${error.reason}`);
        for (const pending of value.pending)
          lines.push(`pending ${pending.item}: ${pending.reason}`);
        return text(lines.join(`
`));
      }
    },
    execute: async (args, exec) => {
      const view = snapshot(exec);
      const id = String(args?.id ?? "");
      const entry = view.extensions.find((candidate) => candidate.id === id);
      if (entry === undefined) {
        const known = view.extensions.map((candidate) => candidate.id).sort().join(", ") || "(none)";
        throw new Error(`mpd_ext_show: unknown extension "${id}"; known ids: ${known}`);
      }
      return {
        id: entry.id,
        origin: entry.origin,
        plane: entry.plane,
        root: entry.root,
        source: entry.source,
        enabled: entry.enabled,
        descriptor: redactedDescriptor(entry),
        resolvedRoots: {
          root: entry.resolvedRoots.root,
          skills: [...entry.resolvedRoots.skills],
          flows: [...entry.resolvedRoots.flows],
          roles: [...entry.resolvedRoots.roles]
        },
        skills: [...entry.skills],
        flows: [...entry.flows],
        roles: [...entry.roles],
        skillServing: skillServingFor(entry, await skillCatalog(exec)),
        mcp: entry.mcp.map((server) => ({
          serverName: server.serverName,
          state: server.state,
          tools: [...server.tools],
          ...server.stderrTail === undefined || server.stderrTail.length === 0 ? {} : { stderrTail: server.stderrTail }
        })),
        errors: entry.errors.map((error) => ({ item: error.item, reason: error.reason })),
        pending: entry.pending.map((error) => ({ item: error.item, reason: error.reason })),
        shadows: shadowsFor(view, entry).map((record) => ({ plane: record.shadowed.plane, root: record.shadowed.root }))
      };
    }
  }, warn);
  safeRegisterTool({
    name: "mpd_flow_list",
    description: "List every flow contributed by an enabled MPD extension (its id, title, whenToUse, step count and owning extension). A flow is a declarative procedure served as a skill candidate; v1 has no execution state machine.",
    parameters: { type: "object", properties: {}, additionalProperties: false },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          flows: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                id: { type: "string" },
                title: { type: "string" },
                whenToUse: { type: "string" },
                stepCount: { type: "number" },
                extension: { type: "string" },
                loadable: { type: "boolean" }
              },
              required: ["id", "title", "whenToUse", "stepCount", "extension", "loadable"]
            }
          }
        },
        required: ["flows"]
      },
      render: (_args, value) => text(value.flows.length === 0 ? "no extension flows" : value.flows.map((flow) => `- ${flow.id} (${flow.extension}) ${flow.stepCount} steps${flow.loadable ? "" : " [not loadable]"}: ${flow.title}`).join(`
`))
    },
    execute: async (_args, exec) => {
      const view = snapshot(exec);
      const flows = [];
      for (const entry of view.extensions) {
        if (!entry.enabled)
          continue;
        for (const flow of entry.flowDocs) {
          flows.push({
            id: flow.id,
            title: flow.title,
            whenToUse: flow.whenToUse ?? "",
            stepCount: flow.steps.length,
            extension: entry.id,
            loadable: entry.flowEntries.some((candidate) => candidate.document.name === flow.id)
          });
        }
      }
      return { flows };
    }
  }, warn);
  safeRegisterTool({
    name: "mpd_flow_show",
    description: "Show one contributed flow in full: its description, whenToUse hint and every step with its optional tool hint and expected output. An unknown id reports the known ids.",
    parameters: {
      type: "object",
      properties: { id: { type: "string", description: "flow id (see mpd_flow_list)" } },
      required: ["id"],
      additionalProperties: false
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string" },
          title: { type: "string" },
          description: { type: "string" },
          whenToUse: { type: "string" },
          extension: { type: "string" },
          steps: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                title: { type: "string" },
                detail: { type: "string" },
                tool: { type: "string" },
                output: { type: "string" }
              },
              required: ["title", "detail", "tool", "output"]
            }
          }
        },
        required: ["id", "title", "description", "whenToUse", "extension", "steps"]
      },
      render: (_args, value) => text([
        `${value.title} (${value.id}, extension ${value.extension})`,
        value.description,
        ...value.whenToUse ? [`when to use: ${value.whenToUse}`] : [],
        ...value.steps.map((step, index) => `${index + 1}. ${step.title}${step.tool ? ` [tool: ${step.tool}]` : ""}${step.detail ? `
   ${step.detail}` : ""}${step.output ? `
   expected output: ${step.output}` : ""}`)
      ].join(`
`))
    },
    execute: async (args, exec) => {
      const view = snapshot(exec);
      const wanted = String(args?.id ?? "");
      for (const entry of view.extensions) {
        const flow = entry.flowDocs.find((candidate) => candidate.id === wanted);
        if (flow === undefined)
          continue;
        return {
          id: flow.id,
          title: flow.title,
          description: flow.description,
          whenToUse: flow.whenToUse ?? "",
          extension: entry.id,
          steps: flow.steps.map((step) => ({
            title: step.title,
            detail: step.detail ?? "",
            tool: step.tool ?? "",
            output: step.output ?? ""
          }))
        };
      }
      const known = view.extensions.flatMap((entry) => entry.flowDocs.map((flow) => flow.id)).sort().join(", ") || "(none)";
      throw new Error(`mpd_flow_show: unknown flow "${wanted}"; known ids: ${known}`);
    }
  }, warn);
  try {
    bridge = await connectExtensionMcpServers({
      dsh,
      entries: keptEntries,
      config: () => extensionConfig(ctx),
      warn
    });
    const connected = bridge;
    if (typeof ctx?.effect === "function") {
      ctx.effect(() => () => {
        connected.dispose();
      }, "mpd-ext.mcp-bridge");
    }
  } catch (error) {
    warn("MCP bridge activation failed: " + errorMessage(error));
  }
  const missingTools = EXPECTED_TOOLS.filter((name2) => !registeredToolNames.includes(name2));
  if (missingTools.length > 0) {
    warn("FATAL: only " + registeredToolNames.length + "/" + EXPECTED_TOOLS.length + " tools registered (missing: " + missingTools.join(", ") + ") — the extension interface is NOT usable in this session;" + " the row declares inject: " + JSON.stringify([...REQUIRED_SEAMS]) + ", so check the harness seams above");
  } else if (config.quiet !== true) {
    rowLogLine("mpd-ext", "[mpd-ext] mpdExtensions provided (apiVersion " + MPD_EXT_API_VERSION + ")" + " | adapterIdentity=" + dshAdapterIdentity(ctx) + " | tools: " + registeredToolNames.join(", ") + " | skill providers: " + (registeredProviderNames.length === 0 ? "(none: no extension contributes skills or flows)" : registeredProviderNames.join(", ")) + " | project plane: <session workspace>/.mpd/extensions (per call)");
  }
}
export {
  ADAPTER_IDENTITY_FALLBACK,
  ADAPTER_IDENTITY_MOUNTED,
  ADAPTER_IDENTITY_PENDING,
  REQUIRED_SEAMS,
  apply,
  inject,
  name
};
