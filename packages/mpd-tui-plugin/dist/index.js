// packages/mpd-tui-plugin/src/index.ts
import { homedir as homedir5 } from "node:os";

// packages/mpd-tui-plugin/src/i18n.ts
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
var HOST_PREFS_DIR = ".dsh-tui";
var HOST_LANG_FILE = "lang.json";
var LANG_ENV = "DSH_TUI_LANG";
var LOCALE_ENV_VARS = ["LC_ALL", "LC_MESSAGES", "LANG"];
function isLang(value) {
  return value === "zh" || value === "en";
}
function detectLocaleLang(env) {
  let raw = "";
  for (const name of LOCALE_ENV_VARS) {
    const stated = env[name];
    if (typeof stated === "string" && stated.length > 0) {
      raw = stated;
      break;
    }
  }
  const locale = raw.split(".")[0]?.toLowerCase() ?? "";
  if (locale === "")
    return "zh";
  return locale.startsWith("zh") ? "zh" : "en";
}
function readLangPref(inputs = {}) {
  const read = inputs.readFile ?? ((path) => readFileSync(path, "utf8"));
  const dir = join(inputs.home ?? homedir(), HOST_PREFS_DIR);
  let text;
  try {
    text = read(join(dir, HOST_LANG_FILE));
  } catch {
    return;
  }
  try {
    const parsed = JSON.parse(text);
    const tag = typeof parsed === "object" && parsed !== null ? parsed.lang : undefined;
    return isLang(tag) ? tag : undefined;
  } catch {
    return;
  }
}
function resolveLang(inputs = {}) {
  const env = inputs.env ?? process.env;
  const pinned = env[LANG_ENV];
  if (isLang(pinned))
    return pinned;
  return readLangPref(inputs) ?? detectLocaleLang(env);
}
function pick(text, lang) {
  return lang === "en" ? text.en : text.zh;
}
var TUI_TEXT = {
  "scene.board": { zh: "MPD 面板", en: "MPD board" },
  "scene.team": { zh: "MPD 团队", en: "MPD team" },
  "scene.plan": { zh: "MPD 计划审批", en: "MPD plan approval" },
  "scene.subagents": { zh: "MPD 子代理 · 团队", en: "MPD subagents · team" },
  "command.boardMissing": { zh: "mpd: 该组合不提供面板场景", en: "mpd: the board scene is not available in this composition" },
  "command.teamMissing": { zh: "mpd: 该组合不提供团队工作流场景", en: "mpd: the team workflow scene is not available in this composition" },
  "command.subagentsMissing": { zh: "mpd: 该组合不提供子代理与团队合并面板", en: "mpd: the subagents + team panel is not available in this composition" },
  "command.planMissing": { zh: "mpd: 该组合不提供计划审批场景", en: "mpd: the plan approval scene is not available in this composition" },
  "command.unknownAction": { zh: "mpd: 未知动作“{action}” —— 用法：{usage}", en: 'mpd: unknown action "{action}" — usage: {usage}' },
  "command.workmatesNone": { zh: "mpd workmates：无", en: "mpd workmates: none" },
  "command.workmatesList": { zh: "mpd workmates（{count}）：{names}", en: "mpd workmates ({count}): {names}" },
  "panel.opened": {
    zh: "mpd 侧栏面板：宿主已接受 {id}；若没有出现面板，请在 /settings → 侧栏里把 {id} 加入面板列表，并按 Ctrl+B 展开（或开启“启动时展开侧栏”）",
    en: 'mpd sidebar panel: the host accepted {id}; if no panel appeared, add {id} to the panel list in /settings → side panel, then press Ctrl+B (or turn on "Side panel starts open")'
  },
  "panel.fallback": { zh: "mpd 侧栏面板：宿主拒绝了打开请求（{id}），已改为全屏面板", en: "mpd sidebar panel: the host refused the open request ({id}); opened the full-screen panel instead" },
  "panel.refused": { zh: "mpd 侧栏面板：宿主拒绝了该面板的注册，已改为全屏面板", en: "mpd sidebar panel: the host refused the panel registration; opened the full-screen panel instead" },
  "panel.unavailable": { zh: "mpd 侧栏面板：该宿主不提供面板接缝，使用全屏面板", en: "mpd sidebar panel: this host exposes no panel seam; using the full-screen panel" },
  "scene.planNeedsStaged": { zh: "计划审批需要一个待定计划", en: "plan approval needs a staged team" },
  "scene.planMissing": { zh: "该组合不提供计划审批界面", en: "the plan approval surface is not available in this composition" },
  "board.noTeam": { zh: "团队       （本工作区无）", en: "team       (none in this workspace)" },
  "board.noBoulder": { zh: "boulder    （无工作台账）", en: "boulder    (no work ledger)" },
  "status.teamRow": { zh: "团队 {name} {members}·{done}/{total}", en: "team {name} {members}·{done}/{total}" },
  "status.teamNone": { zh: "团队 -", en: "team -" },
  "status.failed": { zh: "失败 {n}", en: "failed {n}" },
  "status.boulder": { zh: "boulder {active}/{works}", en: "boulder {active}/{works}" },
  "status.plans": { zh: "计划 {n}", en: "plans {n}" },
  "status.workmates": { zh: "workmate {n}", en: "workmates {n}" },
  "status.notes": { zh: "提示 {n}", en: "notes {n}" },
  "watchdog.notice": { zh: "看门狗：{parts}", en: "watchdog: {parts}" },
  "watchdog.held": { zh: "已暂停 {teams}", en: "held {teams}" },
  "watchdog.unread": { zh: "{n} 条未读事件", en: "{n} unread incidents" },
  "watchdog.unreadOne": { zh: "{n} 条未读事件", en: "{n} unread incident" },
  "watchdog.holdDetail": { zh: "团队 {teams} 被团队看门狗暂停（有成员静默）。", en: "Team {teams} is held by the team watchdog (a member went silent)." },
  "watchdog.replayDetail": { zh: "团队看门狗在无人观看时记录了事件。", en: "The team watchdog recorded incidents while nobody was watching." },
  "watchdog.acknowledge": { zh: "确认", en: "Acknowledge" },
  "watchdog.acknowledgeHint": { zh: "把这些事件标记为已读，不再重复提示", en: "mark these incidents as read so they stop being replayed" },
  "watchdog.later": { zh: "稍后", en: "Later" },
  "watchdog.laterHint": { zh: "保持未读，下次启动再显示", en: "keep them unread; they will be shown again on the next start" },
  "watchdog.panelHeader": { zh: "看门狗 · 暂停 {held} · 未读 {unread}", en: "watchdog · {held} held · {unread} unread" },
  "watchdog.panelAbsent": { zh: "watchdog: 不可用（not available —— 该组合没有 mpdWatchdog 服务）", en: "watchdog: not available (no mpdWatchdog service in this composition)" },
  "watchdog.panelAbsentHint": { zh: "该面板只读看门狗服务；服务缺失时不显示任何事件", en: "this panel reads the watchdog service only; with the service absent it shows no incidents" },
  "watchdog.panelEmpty": { zh: "无事件 —— 没有未读记录", en: "no incidents — nothing unread" },
  "watchdog.panelTeamHeld": { zh: "团队 {team} · 已暂停 · 阶段 {phase}", en: "team {team} · held · phase {phase}" },
  "watchdog.panelTeamIdle": { zh: "团队 {team} · 未暂停 · 阶段 {phase}", en: "team {team} · not held · phase {phase}" },
  "watchdog.panelIncidents": { zh: "事件", en: "incidents" },
  "watchdog.panelCause": { zh: "原因 {cause} · {ms}ms", en: "cause {cause} · {ms}ms" },
  "watchdog.panelHold": { zh: "挂起 {outcome}", en: "hold {outcome}" },
  "watchdog.panelReleased": { zh: "释放 {how}", en: "release {how}" },
  "watchdog.panelKeys": { zh: "a 确认 · r 刷新 · ↑↓/jk 滚动", en: "a ack · r refresh · ↑↓/jk scroll" },
  "watchdog.panelLegend": { zh: "✓ 已确认 · ○ 未确认", en: "✓ acked · ○ unread" },
  "watchdog.panelAckDone": { zh: "已确认 {n} 条事件", en: "acknowledged {n} incident(s)" },
  "watchdog.panelAckNoop": { zh: "没有新的可确认事件", en: "nothing new to acknowledge" },
  "watchdog.panelAckFailed": { zh: "确认失败：{error}", en: "acknowledge failed: {error}" },
  "watchdog.commandOpened": {
    zh: "mpd 看门狗：宿主已接受 {id}；若没有出现面板，请在 /settings → 侧栏里把 {id} 加入面板列表，并按 Ctrl+B 展开",
    en: "mpd watchdog: the host accepted {id}; if no panel appeared, add {id} to the panel list in /settings → side panel, then press Ctrl+B"
  },
  "watchdog.commandSceneOpened": {
    zh: "mpd 看门狗：面板无法打开，已改用全屏看门狗场景（esc 返回）",
    en: "mpd watchdog: the panel could not open; opened the full-screen watchdog scene instead (esc to return)"
  },
  "watchdog.commandAbsent": {
    zh: "mpd 看门狗：该宿主不提供面板接缝（dsh-tui 0.13.0+），看门狗面板无法打开",
    en: "mpd watchdog: this host exposes no panel seam (dsh-tui 0.13.0+), so the watchdog panel cannot open"
  },
  "watchdog.commandRefused": {
    zh: "mpd 看门狗：宿主拒绝了该面板的注册，看门狗面板无法打开",
    en: "mpd watchdog: the host refused the panel registration, so the watchdog panel cannot open"
  },
  "watchdog.commandOpenRefused": {
    zh: "mpd 看门狗：宿主这次拒绝打开该面板（注册仍在）；请在侧栏面板列表里选择它，或稍后重试",
    en: "mpd watchdog: the host declined this open (the registration still stands); pick it in the side panel list, or try again"
  },
  "watchdog.commandDisabled": {
    zh: "mpd 看门狗：看门狗页面已被 mpd-tui 行配置关闭（watchdog: false），请启用后重试",
    en: "mpd watchdog: the watchdog page is disabled by the mpd-tui row config (watchdog: false); enable it and try again"
  }
};
var EFFORT_LABELS = {
  off: { zh: "关闭", en: "off" },
  low: { zh: "低", en: "low" },
  medium: { zh: "中", en: "medium" },
  high: { zh: "高", en: "high" },
  max: { zh: "最高", en: "max" }
};
function effortLabel(id, inputs = {}) {
  const known = EFFORT_LABELS[id];
  return known === undefined ? id : pick(known, resolveLang(inputs));
}
function t(key, params, inputs = {}) {
  return substitute(pick(TUI_TEXT[key], resolveLang(inputs)), params);
}
function substitute(text, params) {
  if (params === undefined)
    return text;
  let out = text;
  for (const [name, value] of Object.entries(params))
    out = out.split(`{${name}}`).join(String(value));
  return out;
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
function pick2(source, keys, forced) {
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
  const pattern2 = pick2(regexp, ["source", "flags"]);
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
Schema.extend = function extend(type, resolve) {
  resolvers[type] = resolve;
};
Schema.resolve = function resolve(data, schema, options = {}, strict = false) {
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

// packages/mpd-dsh-adapter-plugin/src/index.ts
import { randomUUID } from "node:crypto";

// packages/mpd-dsh-adapter-plugin/src/scoped-helper.ts
import { realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve as resolve2, sep } from "node:path";
function helperTarget(checkout, value) {
  try {
    const root = realpathSync(checkout);
    const path = resolve2(root, value);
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
import { resolve as resolve4, sep as sep3 } from "node:path";

// packages/mpd-dsh-adapter-plugin/src/shared.ts
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

// packages/mpd-mcp-shared/log-sink.ts
import { closeSync, mkdirSync, openSync, renameSync, rmSync, statSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute as isAbsolute2, join as join2, relative as relative2, resolve as resolve3, sep as sep2 } from "node:path";
var LOG_SUBDIR = join2(".mpd", "logs");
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
      absolute = resolve3(candidate);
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
    const dir = join2(root, LOG_SUBDIR);
    mkdirSync(dir, { recursive: true });
    const file = join2(dir, `${name}.log`);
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
    return resolve4(session);
  const override = process.env.DSH_WORKSPACE_ROOT;
  if (typeof override === "string" && override.length > 0)
    return resolve4(override);
  return process.cwd();
}
function workspaceRootOf(exec) {
  if (exec?.agent !== undefined && exec?.agent !== null)
    return workspaceRootOfAgent(exec.agent);
  const override = process.env.DSH_WORKSPACE_ROOT;
  if (typeof override === "string" && override.length > 0)
    return resolve4(override);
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
        roots.add(resolve4(cwd));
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
  const role2 = membership.role;
  if (role2 !== "lead" && role2 !== "teammate")
    return;
  return { teamId: String(membership.id ?? membership.teamId ?? ""), role: role2, name: String(membership.name ?? "") };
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
          const role2 = membership.role;
          if (role2 !== "lead" && role2 !== "teammate")
            return;
          return { teamId: String(membership.id ?? ""), role: role2, name: String(membership.name ?? "") };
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
      const offUpdated = adapter.onEvent("settings/updated", (ns, _next, _prev, from2) => {
        if (String(ns) !== namespace)
          return;
        pendingSource = from2 === undefined ? undefined : String(from2);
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

// packages/mpd-tui-plugin/src/log.ts
function createLog(logger, prefix, env = process.env, sink) {
  let fallback;
  const emit = (level, message) => {
    const text = `[${prefix}] ${message}`;
    if (sink !== undefined && !(level === "debug" && env.DSH_TUI_DEBUG === undefined)) {
      try {
        fallback ??= sink();
        fallback.write(text);
      } catch {}
    }
    try {
      const hostSink = logger?.[level];
      if (typeof hostSink === "function")
        hostSink.call(logger, text);
    } catch {}
  };
  return {
    info: (message) => emit("info", message),
    warn: (message) => emit("warn", message),
    debug: (message) => emit("debug", message)
  };
}

// packages/mpd-tui-adapter-plugin/src/index.ts
import { appendFileSync, mkdirSync as mkdirSync2, readdirSync as readdirSync2, readFileSync as readFileSync3, statSync as statSync2, writeFileSync } from "node:fs";

// packages/mpd-tui-adapter-plugin/src/host-module.ts
import { existsSync, readFileSync as readFileSync2, readdirSync } from "node:fs";
import { join as join3 } from "node:path";
var layouts = new Map;
function resolveTuiModule(root, moduleName, source = moduleName) {
  const legacy = join3(root, "lib", "types", moduleName + ".js");
  const bundle = join3(root, "lib", "bundle");
  if (existsSync(legacy) || !existsSync(bundle))
    return legacy;
  const entry = join3(bundle, moduleName + ".js");
  if (existsSync(entry))
    return entry;
  let paths = layouts.get(root);
  if (paths === undefined) {
    paths = new Map;
    const directory = join3(bundle, "chunks");
    if (!existsSync(directory))
      return legacy;
    for (const file of readdirSync(directory, { withFileTypes: true })) {
      if (!file.isFile() || !file.name.endsWith(".js"))
        continue;
      const path = join3(directory, file.name);
      for (const match of readFileSync2(path, "utf8").matchAll(/^\/\/ src\/([\w./-]+)\.tsx?$/gmu)) {
        const key = match[1];
        paths.set(key, paths.has(key) && paths.get(key) !== path ? null : path);
      }
    }
    layouts.set(root, paths);
  }
  return paths.get(source) ?? legacy;
}
function readPanelOrder(file) {
  return /^(?:export )?(?:var|const) DEFAULT_SIDE_PANEL_IDS\s*=\s*['"]([\w,-]+)['"]/mu.exec(readFileSync2(file, "utf8"))?.[1];
}

// packages/mpd-tui-adapter-plugin/src/index.ts
import { homedir as homedir2 } from "node:os";
import { dirname as dirname2, join as join4, relative as relative3 } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
var TUI_SEAMS = {
  scenes: "tuiScenes",
  status: "tuiStatus",
  renderers: "tuiRenderers",
  settingsSections: "tuiSettingsSections",
  shortcuts: "tuiShortcuts",
  dialogs: "tuiDialogs",
  commandTrees: "tuiCommandTrees",
  pluginHost: "tuiPluginHost",
  toast: "tuiToast",
  themes: "tuiThemes",
  pluginStorage: "tuiPluginStorage",
  messageObserver: "tuiMessageObserver",
  effectLedger: "tuiEffectLedger",
  workspaces: "tuiWorkspaces",
  panels: "tuiPanels",
  prompt: "tuiPrompt",
  commands: "commands",
  settings: "settings"
};
var TUI_SEAM_KEYS = [
  "scenes",
  "status",
  "renderers",
  "settingsSections",
  "shortcuts",
  "dialogs",
  "commandTrees",
  "pluginHost",
  "toast",
  "themes",
  "pluginStorage",
  "messageObserver",
  "effectLedger",
  "workspaces",
  "panels",
  "prompt",
  "commands",
  "settings"
];
var PHANTOM_SEAM_KEYS = ["prompt"];
function describeOutcome(outcome) {
  return outcome.detail === undefined ? `${outcome.id}(${outcome.state})` : `${outcome.id}(${outcome.state}: ${outcome.detail})`;
}
function reportOutcomes(sink, outcomes) {
  const attempted = outcomes.some((outcome) => outcome.state !== "absent");
  if (!attempted) {
    sink.warn("no DSH-TUI service is composed in this profile (web composition?): every mpd TUI surface was skipped");
    return "warned";
  }
  sink.info(`mpd TUI surfaces: ${outcomes.map((outcome) => describeOutcome(outcome)).join(" · ")}`);
  return "reported";
}
var DEFAULT_LOG_NAME = "mpd-tui.log";
var DEFAULT_LOG_CAP_BYTES = 1048576;
function defaultLogRoot() {
  const env = process.env.DSH_WORKSPACE_ROOT;
  if (typeof env === "string" && env.length > 0)
    return env;
  return process.cwd();
}
function createFileSink(options) {
  const fileName = typeof options.name === "string" && options.name.length > 0 ? options.name : DEFAULT_LOG_NAME;
  const cap = typeof options.capBytes === "number" && options.capBytes > 0 ? options.capBytes : DEFAULT_LOG_CAP_BYTES;
  const rootOf = () => {
    try {
      const resolved = typeof options.root === "function" ? options.root() : options.root;
      return typeof resolved === "string" && resolved.length > 0 ? resolved : defaultLogRoot();
    } catch {
      return defaultLogRoot();
    }
  };
  const pathOf = () => join4(rootOf(), ".mpd", "logs", fileName);
  return {
    path: pathOf,
    write(line) {
      try {
        const file = pathOf();
        mkdirSync2(dirname2(file), { recursive: true });
        try {
          if (statSync2(file).size > cap) {
            const existing = readFileSync3(file, "utf8");
            writeFileSync(file, existing.slice(Math.floor(existing.length / 2)), "utf8");
          }
        } catch {}
        appendFileSync(file, `${line}
`, "utf8");
      } catch {}
    }
  };
}
var HOST_PACKAGE_PATH = ["node_modules", "@deepseek-harness-tui", "dsh-tui"];
var HOST_UI_MODULE = "lib/types/ui.js";
var HOST_ROOT_ENV = "MPD_DSH_TUI_HOST_ROOT";
var HOST_HOME_DIRS = [".dsh", ".dsh-tui"];
var HOST_ANCHOR_LEVELS = 8;
var HOST_LIVE_CONTEXT_MARKER = "internal_querier";
function readHostStdinValue(value) {
  try {
    if (typeof value !== "object" || value === null)
      return { detail: "the host stdin hook answered no context value" };
    const record = value;
    const marker = HOST_LIVE_CONTEXT_MARKER in record ? record[HOST_LIVE_CONTEXT_MARKER] : undefined;
    if (marker === undefined || marker === null) {
      return {
        detail: `the host hook resolved the StdinContext DEFAULT (no ${HOST_LIVE_CONTEXT_MARKER}) — the host module instance is not the one the TUI runs; the take-over stays absent`
      };
    }
    const emitter = record.internal_eventEmitter;
    if (emitter === undefined || emitter === null)
      return { detail: "the host stdin context carries no input emitter" };
    const bus = emitter;
    if (typeof bus.prependListener !== "function")
      return { detail: "the host input emitter has no prependListener" };
    if (typeof bus.removeListener !== "function")
      return { detail: "the host input emitter has no removeListener" };
    if (typeof bus.on !== "function")
      return { detail: "the host input emitter has no on" };
    return { emitter: bus };
  } catch (error) {
    return { detail: `the host stdin context could not be read: ${String(error?.message ?? error)}` };
  }
}
function hostRootCandidates(env = process.env, home = homedir2()) {
  const pinned = env[HOST_ROOT_ENV];
  if (typeof pinned === "string" && pinned.length > 0)
    return [pinned];
  const roots = [];
  const anchors = [];
  try {
    anchors.push(dirname2(fileURLToPath(import.meta.url)));
  } catch {}
  const argv1 = process.argv[1];
  if (typeof argv1 === "string" && argv1.length > 0)
    anchors.push(dirname2(argv1));
  for (const anchor of anchors) {
    let dir = anchor;
    for (let level = 0;level < HOST_ANCHOR_LEVELS; level += 1) {
      roots.push(join4(dir, ...HOST_PACKAGE_PATH));
      const parent = dirname2(dir);
      if (parent === dir)
        break;
      dir = parent;
    }
  }
  const homes = [];
  if (typeof env.DSH_HOME === "string" && env.DSH_HOME.length > 0)
    homes.push(env.DSH_HOME);
  for (const name of HOST_HOME_DIRS)
    homes.push(join4(home, name));
  for (const root of homes) {
    let entries = [];
    try {
      entries = readdirSync2(join4(root, "profiles"), { withFileTypes: true });
    } catch {
      entries = [];
    }
    for (const entry of entries) {
      if (entry.isDirectory())
        roots.push(join4(root, "profiles", entry.name, ...HOST_PACKAGE_PATH));
    }
  }
  return [...new Set(roots)];
}
async function probeHostInput(candidates) {
  let skew = "";
  if (candidates.length === 0)
    return { detail: `no candidate host root (no DSH profile carries ${HOST_PACKAGE_PATH.join("/")})` };
  for (const root of candidates) {
    let file;
    try {
      file = resolveTuiModule(root, "ui");
      if (!statSync2(file).isFile())
        continue;
    } catch {
      continue;
    }
    try {
      const mod = await import(pathToFileURL(file).href);
      const hook = mod.useStdin ?? mod.ui_exports?.useStdin;
      if (typeof hook !== "function") {
        skew = `${file} carries no useStdin export`;
        continue;
      }
      return { input: { useStdin: () => hook() }, root, modulePath: relative3(root, file).split("\\").join("/") };
    } catch (error) {
      skew = `${file}: ${String(error?.message ?? error)}`;
    }
  }
  return { detail: skew.length > 0 ? skew : `no candidate carried a readable ${HOST_UI_MODULE} or bundled UI (${candidates.length} probed)` };
}
function defaultHostInputLog(line) {
  try {
    createFileSink({ root: defaultLogRoot }).write(line);
  } catch {}
}
var HOST_PREFS_MODULE = "lib/types/tuiDisplayPrefs.js";
async function probeHostPrefs(candidates) {
  let skew = "";
  if (candidates.length === 0)
    return { detail: `no candidate host root (no DSH profile carries ${HOST_PACKAGE_PATH.join("/")})` };
  for (const root of candidates) {
    let file;
    try {
      file = resolveTuiModule(root, "tuiDisplayPrefs");
      if (!statSync2(file).isFile())
        continue;
    } catch {
      continue;
    }
    try {
      const mod = await import(pathToFileURL(file).href);
      if (typeof mod.getSidePanelPanels !== "function" || typeof mod.applySidePanelPanels !== "function") {
        skew = `${file} carries no getSidePanelPanels/applySidePanelPanels pair`;
        continue;
      }
      const read = mod.getSidePanelPanels;
      const write = mod.applySidePanelPanels;
      const feed = typeof mod.subscribeSidePanelPanels === "function" ? mod.subscribeSidePanelPanels : undefined;
      const hostDefault = normalizePanelCsv(typeof mod.DEFAULT_SIDE_PANEL_IDS === "string" ? mod.DEFAULT_SIDE_PANEL_IDS : file === join4(root, HOST_PREFS_MODULE) ? "" : readPanelOrder(file) ?? "");
      return {
        prefs: {
          getSidePanelPanels: () => read(),
          applySidePanelPanels: (value) => write(value),
          ...feed === undefined ? {} : { subscribeSidePanelPanels: (listener) => feed(listener) }
        },
        root,
        hostVersion: readHostPackageVersion(root),
        ...hostDefault === "" ? {} : { defaultIds: hostDefault }
      };
    } catch (error) {
      skew = `${file}: ${String(error?.message ?? error)}`;
    }
  }
  return { detail: skew.length > 0 ? skew : `no candidate carried a readable ${HOST_PREFS_MODULE} or bundled preferences (${candidates.length} probed)` };
}
function panelSlugOf(id) {
  const at = id.indexOf(":");
  return at < 0 ? id : id.slice(at + 1);
}
var PANEL_ACT_ID_SHAPE = /^act\d+:/u;
var PANEL_ID_HISTORY_LIMIT = 32;
function panelHistoryAfter(current, past) {
  const kept = [];
  for (const id of past) {
    if (!PANEL_ACT_ID_SHAPE.test(id) || current.includes(id) || kept.includes(id))
      continue;
    kept.push(id);
  }
  return kept.slice(-PANEL_ID_HISTORY_LIMIT);
}
function panelTokenIsStaleMine(token, ours, past) {
  if (!PANEL_ACT_ID_SHAPE.test(token))
    return false;
  if (ours.includes(token))
    return false;
  return past.includes(token);
}
function normalizePanelCsv(value) {
  const tokens = [];
  for (const token of (typeof value === "string" ? value : "").split(",")) {
    const id = token.trim().toLowerCase();
    if (id !== "" && !tokens.includes(id))
      tokens.push(id);
  }
  return tokens.join(",");
}
var KNOWN_STALE_PANEL_DEFAULTS = ["todo,jobs,agents"];
function stalePanelDefaultResidue(residue, hostDefault) {
  if (hostDefault === undefined || hostDefault === "")
    return "";
  if (residue === "" || residue === hostDefault)
    return "";
  return KNOWN_STALE_PANEL_DEFAULTS.includes(residue) ? residue : "";
}
function mergePanelEnableIds(existing, ours, past, hostDefault) {
  const tokens = normalizePanelCsv(existing).split(",").filter((id) => id !== "");
  const pruned = tokens.filter((token) => panelTokenIsStaleMine(token, ours, past));
  const kept = tokens.filter((token) => !pruned.includes(token));
  const added = ours.filter((id) => !kept.includes(id));
  const residue = normalizePanelCsv(kept.filter((token) => !ours.includes(token)).join(","));
  const staleDefault = ours.length === 0 ? "" : stalePanelDefaultResidue(residue, hostDefault);
  const defaultTokens = staleDefault === "" ? [] : (hostDefault ?? "").split(",").filter((id) => id !== "");
  const csv = staleDefault === "" ? [...kept, ...added].join(",") : [...defaultTokens, ...ours.filter((id) => !defaultTokens.includes(id))].join(",");
  return { csv, added, present: ours.filter((id) => kept.includes(id)), kept, pruned, staleDefault };
}
var PANEL_CSV_SELF_HEAL_SINCE = "0.15.0";
function hostSelfHealsPanelCsv(version) {
  return hostVersionAtLeast(version, PANEL_CSV_SELF_HEAL_SINCE);
}
var PANEL_CSV_HOST_OWNED_SINCE = "0.16.1";
function hostOwnsPanelCsv(version) {
  return hostVersionAtLeast(version, PANEL_CSV_HOST_OWNED_SINCE);
}
function hostVersionAtLeast(version, since) {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version.trim());
  if (match === null)
    return false;
  const floor = since.split(".").map((part) => Number.parseInt(part, 10));
  const parsed = [Number(match[1]), Number(match[2]), Number(match[3])];
  for (let rank = 0;rank < 3; rank += 1) {
    if (parsed[rank] > floor[rank])
      return true;
    if (parsed[rank] < floor[rank])
      return false;
  }
  return true;
}
var PANEL_KEEPER_LADDER_MS = [1000, 2500, 5500, 9000, 16000, 25000];
function createPanelEnableKeeper(options) {
  const ours = [];
  const ladder = options.ladder ?? PANEL_KEEPER_LADDER_MS;
  const pending = [];
  let armed = false;
  let ticks = 0;
  let reasserted = 0;
  let onFeed = false;
  let releaseFeed;
  let releaseBelt;
  let writing = false;
  let stopped = false;
  let state = "requested";
  let detail = "no panel registered yet";
  let feedRefused = "";
  let defaultNoted = false;
  const announce = () => {
    if (options.onChange === undefined)
      return;
    try {
      options.onChange({ state, detail, ids: [...ours], reasserted, ticks });
    } catch {}
  };
  const settle = (next, nextDetail) => {
    state = next;
    detail = feedRefused === "" ? nextDetail : `${nextDetail}; the change feed was refused: ${feedRefused}`;
    announce();
    if (ticks < ladder.length)
      return;
    options.log?.(`mpd-tui panel enable keeper: ${next} — ${detail}; ${String(reasserted)} write(s) over ${String(ticks)} tick(s); ids ${ours.join(",") || "(none)"}`);
  };
  const cancelLadder = () => {
    for (const cancel of pending.splice(0)) {
      try {
        cancel();
      } catch {}
    }
  };
  const releaseFeedNow = () => {
    const release = releaseFeed;
    releaseFeed = undefined;
    onFeed = false;
    if (release === undefined)
      return;
    try {
      release();
    } catch {}
  };
  const writeList = (prefs, csv) => {
    writing = true;
    try {
      prefs.applySidePanelPanels(csv);
    } finally {
      writing = false;
    }
    reasserted += 1;
    const landed = normalizePanelCsv(prefs.getSidePanelPanels());
    if (landed !== normalizePanelCsv(csv)) {
      settle("refused", `the enable list read back as ${landed === "" ? "(empty)" : landed} instead of the ${csv} just written`);
      return false;
    }
    return true;
  };
  const provenPast = () => {
    try {
      return options.pastIds();
    } catch {
      return [];
    }
  };
  const noteInertDefault = (tail) => {
    if (defaultNoted)
      return;
    defaultNoted = true;
    options.log?.(`mpd-tui panel enable keeper: the host exposes no readable DEFAULT_SIDE_PANEL_IDS, so the stale-default migration stays inert and ${tail}`);
  };
  const migrateStaleDefaultOnSelfHealer = (prefs, hostDefault) => {
    if (hostDefault === undefined || hostDefault === "") {
      noteInertDefault("the keeper stands down to the host's own union");
      return "none";
    }
    const merge2 = mergePanelEnableIds(prefs.getSidePanelPanels(), ours, provenPast(), hostDefault);
    if (merge2.staleDefault === "")
      return "none";
    if (!writeList(prefs, merge2.csv)) {
      options.log?.(`mpd-tui panel enable keeper: the stale-default migration write was refused, so the keeper stands down without it; the belt retries on the host's next apply`);
      return "refused";
    }
    options.log?.(`mpd-tui panel enable keeper: migrated the stale default ${merge2.staleDefault} to ${merge2.csv} — the ONE write a self-healing host still gets, because its own union heals only registered plugin ids`);
    return "migrated";
  };
  const decide = (prefs, atArm, hostDefault) => {
    if (stopped)
      return;
    if (writing)
      return;
    ticks += 1;
    try {
      const past = provenPast();
      if (hostDefault === undefined || hostDefault === "")
        noteInertDefault("the enable list is merged as before");
      const merge2 = mergePanelEnableIds(prefs.getSidePanelPanels(), ours, past, hostDefault);
      if (merge2.present.length > 0) {
        if (merge2.staleDefault !== "") {
          if (!writeList(prefs, merge2.csv))
            return;
          settle("confirmed", `migrated the stale default ${merge2.staleDefault} to ${merge2.csv} (the list also named ${merge2.present.join(",")}, so nothing else was appended)`);
          return;
        }
        let prunedNote = "";
        if (merge2.pruned.length > 0) {
          const prunedCsv = merge2.kept.join(",");
          if (!writeList(prefs, prunedCsv))
            return;
          prunedNote = `pruned the stale ${merge2.pruned.join(",")}, and appended nothing; `;
        }
        if (atArm) {
          settle("confirmed", `${prunedNote}the enable list already names ${merge2.present.join(",")}; the keeper now follows the host's own change feed instead of standing down on this read`);
          return;
        }
        settle("confirmed", `${prunedNote}standing down: the enable list names ${merge2.present.join(",")}, so the configuration has taken a position on this bundle`);
        standDown();
        return;
      }
      if (merge2.added.length === 0 && merge2.pruned.length === 0) {
        settle("confirmed", "no id of ours is registered, so there is nothing to re-assert");
        return;
      }
      if (!writeList(prefs, merge2.csv))
        return;
      settle("confirmed", merge2.staleDefault === "" ? `re-asserted ${merge2.added.join(",")} (the list named none of our ids${merge2.pruned.length === 0 ? "" : `; pruned the stale ${merge2.pruned.join(",")}`})` : `migrated the stale default ${merge2.staleDefault} to ${merge2.csv} (the list named none of our ids, so the host's current default came back with ours)`);
    } catch (error) {
      settle("refused", String(error?.message ?? error));
    }
  };
  const standDown = () => {
    cancelLadder();
    releaseFeedNow();
    releaseBeltNow();
  };
  const releaseBeltNow = () => {
    if (releaseBelt === undefined)
      return;
    const release = releaseBelt;
    releaseBelt = undefined;
    try {
      release();
    } catch {}
  };
  const standDownOwnedByHost = (version) => {
    ticks += 1;
    settle("confirmed", `read-only: the host ${version} owns the enable list (>= ${PANEL_CSV_HOST_OWNED_SINCE}), so this keeper writes nothing — the stale-default migration included`);
    cancelLadder();
    releaseFeedNow();
    releaseBeltNow();
    options.log?.(`mpd-tui panel enable keeper: standing down READ-ONLY on host ${version} — the host owns the sidebar enable list (>= ${PANEL_CSV_HOST_OWNED_SINCE}); this keeper never writes it again`);
  };
  const standDownToHostUnion = (prefs, version, hostDefault, migration) => {
    ticks += 1;
    settle(migration === "refused" ? "refused" : "confirmed", migration === "refused" ? `standing down: the host ${version} self-heals the enable CSV (>= ${PANEL_CSV_SELF_HEAL_SINCE}), but the stale-default migration write was refused, so the stale list remains; the belt re-evaluates on the host's next apply` : `standing down: the host ${version} self-heals the enable CSV (>= ${PANEL_CSV_SELF_HEAL_SINCE}), so this keeper leaves the list to the host's own union (the stale-default migration aside)`);
    cancelLadder();
    options.log?.(`mpd-tui panel enable keeper: standing down on host ${version} — the host self-heals the sidebar enable CSV, so this keeper never writes it again (the stale-default migration aside)`);
    const subscribe = prefs.subscribeSidePanelPanels;
    if (typeof subscribe !== "function")
      return;
    let said = false;
    try {
      const release = subscribe(() => {
        if (stopped)
          return;
        if (writing)
          return;
        try {
          const csvNow = normalizePanelCsv(prefs.getSidePanelPanels());
          const merge2 = mergePanelEnableIds(csvNow, ours, provenPast(), hostDefault);
          if (merge2.staleDefault !== "") {
            if (writeList(prefs, merge2.csv)) {
              options.log?.(`mpd-tui panel enable keeper (stale-default belt): re-migrated the stale default ${merge2.staleDefault} to ${merge2.csv} after the host's own apply re-presented it`);
            } else {
              options.log?.(`mpd-tui panel enable keeper (stale-default belt): the re-migration write was refused; the next host apply is re-evaluated`);
            }
            return;
          }
          if (said)
            return;
          said = true;
          const kept = ours.filter((id) => csvNow.split(",").includes(id));
          options.log?.(`mpd-tui panel enable keeper (observe-only): after the host's own apply the enable list is "${csvNow}"; ${kept.length === ours.length ? `it still carries every id of ours (${kept.join(",")})` : kept.length === 0 ? "it carries NONE of our ids — the host union did not re-add them" : `it carries only ${kept.join(",")} of our ids — the union did not re-add the rest`}`);
        } catch {}
      });
      if (typeof release === "function")
        releaseBelt = release;
    } catch {}
  };
  const enterFeed = (prefs, hostDefault) => {
    const subscribe = prefs.subscribeSidePanelPanels;
    if (typeof subscribe !== "function")
      return false;
    let release;
    try {
      release = subscribe(() => decide(prefs, false, hostDefault));
    } catch (error) {
      feedRefused = String(error?.message ?? error);
      settle("refused", "the host's change feed refused this keeper");
      return false;
    }
    releaseFeed = typeof release === "function" ? release : undefined;
    onFeed = true;
    cancelLadder();
    decide(prefs, true, hostDefault);
    return true;
  };
  const runTick = () => {
    options.loadPrefs().then((probe) => {
      if (stopped)
        return;
      try {
        if (probe.prefs === undefined) {
          ticks += 1;
          settle("absent", probe.detail ?? "the host exposes no side-panel enable store");
          return;
        }
        if (hostSelfHealsPanelCsv(probe.hostVersion ?? "")) {
          if (hostOwnsPanelCsv(probe.hostVersion ?? "")) {
            standDownOwnedByHost(probe.hostVersion ?? "");
            return;
          }
          const migration = migrateStaleDefaultOnSelfHealer(probe.prefs, probe.defaultIds);
          standDownToHostUnion(probe.prefs, probe.hostVersion ?? "", probe.defaultIds, migration);
          return;
        }
        if (!onFeed && enterFeed(probe.prefs, probe.defaultIds))
          return;
        decide(probe.prefs, false, probe.defaultIds);
      } catch (error) {
        ticks += 1;
        settle("refused", `the migration decision path threw: ${String(error?.message ?? error)}`);
      }
    }, (error) => {
      ticks += 1;
      settle("absent", `the host store could not be read: ${String(error?.message ?? error)}`);
    });
  };
  const arm = () => {
    if (armed)
      return;
    armed = true;
    for (const delayMs of ladder) {
      try {
        pending.push(options.schedule(runTick, delayMs));
      } catch {
        break;
      }
    }
  };
  return {
    observe(id) {
      if (id.length === 0 || ours.includes(id))
        return;
      ours.push(id);
      state = "requested";
      detail = `settling ${String(ladder.length)} tick(s) for ${ours.join(",")}`;
      arm();
      announce();
    },
    outcome() {
      return { state, detail, ids: [...ours], reasserted, ticks };
    },
    stop() {
      stopped = true;
      standDown();
    }
  };
}
function defaultPanelKeeperSchedule(run, delayMs) {
  const timer = setTimeout(run, delayMs);
  timer.unref?.();
  return () => {
    clearTimeout(timer);
  };
}
var PANEL_IDS_RECORD_NAME = "mpd-tui-panels.json";
function readHostPackageVersion(root) {
  try {
    const manifest = JSON.parse(readFileSync3(join4(root, "package.json"), "utf8"));
    return typeof manifest.version === "string" ? manifest.version : "";
  } catch {
    return "";
  }
}
function panelRecordProvenance(host, readBack, ids) {
  if (host === undefined || host.root.trim() === "" || host.version.trim() === "") {
    return { refused: "no installed host package could be named (root and version), so the ids cannot be traced to a boot" };
  }
  if (readBack.trim() === "" || ids.length === 0) {
    return { refused: "the ids did not come from a host read-back, so the record would name panels nothing verified" };
  }
  const activation = ids[0].slice(0, ids[0].indexOf(":"));
  for (const id of ids) {
    if (id.slice(0, id.indexOf(":")) !== activation) {
      return { refused: `the ids do not share one activation (${activation} and ${id.slice(0, id.indexOf(":"))}), so they cannot have come from one registration` };
    }
  }
  if (/^act0$/u.test(activation)) {
    return { refused: `activation ${activation} is impossible: the host's pluginIdFor pre-increments its fallback counter, so the first composed activation is act1` };
  }
  return { provenance: { hostRoot: host.root, hostVersion: host.version, readBack, activation } };
}
function stringIdsOf(value) {
  return Array.isArray(value) ? value.filter((entry) => typeof entry === "string" && entry.length > 0) : [];
}
function readPanelIdRecordPast(root = defaultLogRoot()) {
  try {
    const file = join4(root, ".mpd", "logs", PANEL_IDS_RECORD_NAME);
    const parsed = JSON.parse(readFileSync3(file, "utf8"));
    const ids = stringIdsOf(parsed.panelIds);
    if (ids.length === 0)
      return [];
    const provenance = typeof parsed.provenance === "object" && parsed.provenance !== null ? parsed.provenance : {};
    const proved = panelRecordProvenance(typeof provenance.hostRoot === "string" && typeof provenance.hostVersion === "string" ? { root: provenance.hostRoot, version: provenance.hostVersion } : undefined, typeof provenance.readBack === "string" ? provenance.readBack : "", ids);
    if ("refused" in proved)
      return [];
    return panelHistoryAfter([], [...stringIdsOf(parsed.history), ...ids]);
  } catch {
    return [];
  }
}
function recordPanelIds(outcome, host, readBack) {
  const proved = panelRecordProvenance(host, readBack, outcome.ids);
  if ("refused" in proved)
    return;
  try {
    const file = join4(defaultLogRoot(), ".mpd", "logs", PANEL_IDS_RECORD_NAME);
    mkdirSync2(dirname2(file), { recursive: true });
    const record = {
      version: 3,
      panelIds: [...outcome.ids],
      slugs: outcome.ids.map(panelSlugOf),
      updatedAt: new Date().toISOString(),
      provenance: proved.provenance,
      history: panelHistoryAfter(outcome.ids, readPanelIdRecordPast(defaultLogRoot()))
    };
    writeFileSync(file, `${JSON.stringify(record, null, 2)}
`);
  } catch {}
}
function readableService(scoped, id) {
  if (scoped === undefined || scoped === null)
    return;
  if (typeof scoped.get === "function") {
    try {
      const found = scoped.get(id, false);
      if (found !== undefined && found !== null)
        return found;
    } catch {}
  }
  try {
    const property2 = scoped[id];
    if (property2 !== undefined && property2 !== null)
      return property2;
  } catch {}
  return;
}
function serviceOf(ctx, id) {
  if (ctx === undefined || ctx === null || typeof ctx.get !== "function")
    return;
  try {
    const found = ctx.get(id, false);
    return found === undefined || found === null ? undefined : found;
  } catch {
    return;
  }
}
function newBindingStatus() {
  return { registered: false, bound: false, pending: [] };
}
function bindSeam(ctx, id, status, onBound) {
  if (ctx === undefined || ctx === null || typeof ctx.inject !== "function")
    return;
  try {
    ctx.inject([id], (scoped) => {
      if (status.bound)
        return;
      const service = readableService(scoped, id);
      if (service === undefined)
        return;
      status.service = service;
      status.scope = scoped;
      status.bound = true;
      const queued = status.pending.splice(0);
      for (const work of queued) {
        try {
          work(service, scoped);
        } catch {}
      }
      try {
        onBound?.();
      } catch {}
    });
    status.registered = true;
  } catch (error) {
    status.error = String(error?.message ?? error);
  }
}
function onService(ctx, id, setup, onActivated) {
  const status = newBindingStatus();
  status.pending.push((service, scope) => {
    setup(scope, service);
  });
  bindSeam(ctx, id, status, onActivated);
}
function effectOn(scoped, cleanup, label) {
  try {
    if (typeof scoped.effect === "function")
      scoped.effect(() => cleanup, label);
  } catch {}
}
function createTuiAdapter(ctx, options = {}) {
  const bindings = {};
  for (const key of TUI_SEAM_KEYS)
    bindings[key] = newBindingStatus();
  for (const key of TUI_SEAM_KEYS) {
    const id = TUI_SEAMS[key];
    const binding = bindings[key];
    bindSeam(ctx, id, binding);
    if (key !== "pluginHost")
      continue;
    if (binding.bound || !binding.registered)
      continue;
    const probed = serviceOf(ctx, id);
    if (probed === undefined)
      continue;
    binding.service = probed;
    binding.scope = ctx;
    binding.bound = true;
    const queued = binding.pending.splice(0);
    for (const work of queued) {
      try {
        work(probed, ctx);
      } catch {}
    }
  }
  const fallbackIdentity = ctx;
  let hostContact = options.hostInput;
  let hostState = options.hostInput !== undefined ? { state: "bound", kit: "probed", detail: "injected by the caller" } : options.probeHostContact === true ? { state: "pending" } : { state: "absent", detail: "this adapter did not probe for the host contact" };
  const hostWaiters = [];
  const hostUpdates = new Set;
  let panelHostProvenance;
  let panelIdReadBack = "";
  const panelKeeperOptions = {
    loadPrefs: async () => {
      const probe = await probeHostPrefs(hostRootCandidates());
      if (probe.root !== undefined)
        panelHostProvenance = { root: probe.root, version: readHostPackageVersion(probe.root) };
      return probe;
    },
    schedule: defaultPanelKeeperSchedule,
    pastIds: () => readPanelIdRecordPast(),
    ...options.panelEnableLadder === undefined ? {} : { ladder: options.panelEnableLadder },
    log: options.panelEnableLog ?? options.hostInputLog ?? defaultHostInputLog,
    onChange: options.keepPanelEnable === true ? (outcome) => {
      if (!panelKeeperOwned) {
        panelKeeperOwned = true;
        effectOn(ctx, () => {
          panelKeeper.stop();
        }, "mpd-tui panel enable keeper");
      }
      recordPanelIds(outcome, panelHostProvenance, panelIdReadBack);
    } : undefined
  };
  const panelKeeper = options.keepPanelEnable === true ? createPanelEnableKeeper(panelKeeperOptions) : {
    observe: () => {},
    outcome: () => ({ state: "absent", detail: "this adapter did not keep the host panel enable list", ids: [], reasserted: 0, ticks: 0 }),
    stop: () => {}
  };
  let panelKeeperOwned = false;
  let rememberedHook;
  const currentHostInput = () => rememberedHook === undefined ? hostContact : { useStdin: () => rememberedHook?.() };
  const wakeHostWaiters = () => {
    const waiting = [...hostWaiters.splice(0), ...hostUpdates];
    if (rememberedHook !== undefined)
      hostUpdates.clear();
    const input = currentHostInput();
    for (const listener of waiting) {
      try {
        listener(input);
      } catch {}
    }
  };
  const settleHostContact = (result) => {
    if (rememberedHook !== undefined)
      return;
    hostContact = result.input;
    hostState = result.input === undefined ? { state: "absent", ...result.root === undefined ? {} : { root: result.root }, detail: result.detail ?? "the installed DSH-TUI was not reachable" } : { state: "bound", kit: "probed", ...result.root === undefined ? {} : { root: result.root }, detail: "the host's own useStdin was loaded by file URL" };
    wakeHostWaiters();
    try {
      (options.hostInputLog ?? defaultHostInputLog)(result.input === undefined ? `[mpd-tui-adapter] host contact ABSENT: ${hostState.detail ?? ""} — the surfaces that need it stay inactive` : `[mpd-tui-adapter] host contact bound: ${hostState.root ?? "?"} (${result.modulePath ?? HOST_UI_MODULE})`);
    } catch {}
  };
  if (options.hostInput === undefined && options.probeHostContact === true) {
    probeHostInput(hostRootCandidates()).then(settleHostContact, (error) => {
      settleHostContact({ detail: `host contact probe failed: ${String(error?.message ?? error)}` });
    });
  }
  const makeHandle = (key, initialDetail) => {
    const id = TUI_SEAMS[key];
    let outcome = { id, state: "absent", detail: initialDetail ?? `${id} was not injected` };
    return {
      outcome: () => outcome,
      bound: () => bindings[key].bound,
      record: (recorded) => {
        outcome = recorded.detail === undefined ? { id, state: recorded.state } : { id, state: recorded.state, detail: recorded.detail };
      }
    };
  };
  const whenBoundInternal = (key, work) => {
    const binding = bindings[key];
    if (binding.bound) {
      work(binding.service, binding.scope ?? ctx);
      return true;
    }
    binding.pending.push(work);
    return false;
  };
  const register = (key, handle, detail, call) => {
    whenBoundInternal(key, (service) => {
      try {
        call(service);
        handle.record({ state: "requested", detail });
      } catch (error) {
        handle.record({ state: "refused", detail: String(error?.message ?? error) });
      }
    });
  };
  const requestedDetail = (key, what) => `${what} requested for ${TUI_SEAMS[key]} (no host read-back)`;
  const adapter = {
    ctx,
    scenes: () => bindings.scenes.service,
    status: () => bindings.status.service,
    renderers: () => bindings.renderers.service,
    settingsSections: () => bindings.settingsSections.service,
    shortcuts: () => bindings.shortcuts.service,
    dialogs: () => bindings.dialogs.service,
    commandTrees: () => bindings.commandTrees.service,
    pluginHost: () => bindings.pluginHost.service,
    toast: () => bindings.toast.service,
    themes: () => bindings.themes.service,
    pluginStorage: () => bindings.pluginStorage.service,
    messageObserver: () => bindings.messageObserver.service,
    effectLedger: () => bindings.effectLedger.service,
    workspaces: () => bindings.workspaces.service,
    panels: () => bindings.panels.service,
    prompt: () => bindings.prompt.service,
    commands: () => bindings.commands.service,
    settings: () => bindings.settings.service,
    hostInput: () => currentHostInput(),
    rememberHostKit(kit) {
      const hook = typeof kit === "object" && kit !== null ? kit.useStdin : undefined;
      if (typeof hook !== "function")
        return false;
      const first = rememberedHook === undefined;
      rememberedHook = hook;
      hostState = { state: "bound", kit: "remembered", detail: "the host's own ui kit (handed to a scene render) carries useStdin" };
      if (!first)
        return true;
      Promise.resolve().then(wakeHostWaiters);
      try {
        (options.hostInputLog ?? defaultHostInputLog)(`[mpd-tui-adapter] host contact bound: remembered kit (a scene render handed us the host ui kit)`);
      } catch {}
      return true;
    },
    whenHostInput(listener, options2) {
      if (options2?.updates === true && rememberedHook === undefined)
        hostUpdates.add(listener);
      if (hostState.state !== "pending") {
        try {
          listener(currentHostInput());
        } catch {}
      } else if (options2?.updates !== true) {
        hostWaiters.push(listener);
      }
      return () => {
        hostUpdates.delete(listener);
        const at = hostWaiters.indexOf(listener);
        if (at >= 0)
          hostWaiters.splice(at, 1);
      };
    },
    registerStatusComponent(view) {
      const handle = makeHandle("status");
      whenBoundInternal("status", (service, scope) => {
        const status = service;
        if (typeof status?.registerView !== "function") {
          handle.record({ state: "refused", detail: `${TUI_SEAMS.status}.registerView is missing on this host build` });
          return;
        }
        try {
          const disposer = status.registerView({
            key: view.key,
            component: view.component,
            ...view.maxRows === undefined ? {} : { maxRows: view.maxRows }
          }, scope);
          if (typeof disposer !== "function") {
            handle.record({ state: "refused", detail: `the host refused view ${view.key} (see its own warning for the reason)` });
            return;
          }
          effectOn(scope, disposer, view.label ?? `mpd-tui status view ${view.key}`);
          handle.record({ state: "requested", detail: `view ${view.key} requested (no host read-back)` });
        } catch (error) {
          handle.record({ state: "refused", detail: String(error?.message ?? error) });
        }
      });
      return handle;
    },
    registerScene(descriptor, identity) {
      const handle = makeHandle("scenes");
      whenBoundInternal("scenes", (service) => {
        const registry = service;
        if (typeof registry?.register !== "function") {
          handle.record({ state: "refused", detail: `${TUI_SEAMS.scenes}.register is missing` });
          return;
        }
        try {
          const disposer = registry.register(descriptor, identity ?? fallbackIdentity);
          if (typeof disposer === "function")
            effectOn(bindings.scenes.scope ?? ctx, disposer, `mpd-tui scene ${descriptor.id}`);
          handle.record({ state: "requested", detail: `${descriptor.id} requested (no host read-back)` });
        } catch (error) {
          handle.record({ state: "refused", detail: String(error?.message ?? error) });
        }
      });
      return {
        outcome: handle.outcome,
        bound: handle.bound,
        record: handle.record,
        openScene: (id) => adapter.openScene(id),
        closeScene: (id) => adapter.closeScene(id)
      };
    },
    openScene(id) {
      const registry = bindings.scenes.service;
      if (registry === undefined || typeof registry.open !== "function")
        return false;
      try {
        return registry.open(id) === true;
      } catch {
        return false;
      }
    },
    closeScene(id) {
      const registry = bindings.scenes.service;
      if (registry === undefined || typeof registry.close !== "function")
        return false;
      let activeId;
      try {
        activeId = registry.active?.id;
      } catch {
        activeId = undefined;
      }
      if (activeId !== id)
        return false;
      try {
        registry.close();
        return true;
      } catch {
        return false;
      }
    },
    setStatus(key, text, identity) {
      const handle = makeHandle("status");
      whenBoundInternal("status", (service, scope) => {
        const status = service;
        if (typeof status?.set !== "function") {
          handle.record({ state: "refused", detail: `${TUI_SEAMS.status}.set is missing` });
          return;
        }
        try {
          const disposer = status.set(key, text, scope);
          if (typeof disposer === "function")
            effectOn(bindings.status.scope ?? ctx, disposer, `mpd-tui status ${key}`);
          handle.record({
            state: "requested",
            detail: "set() has no read-back; key grammar and the 200-cell budget are host-validated"
          });
        } catch (error) {
          handle.record({ state: "refused", detail: String(error?.message ?? error) });
        }
      });
      return handle;
    },
    registerStatusView(view) {
      const handle = makeHandle("status");
      let refresh = () => {};
      whenBoundInternal("status", (service, scope) => {
        const status = service;
        if (typeof status?.set !== "function") {
          handle.record({ state: "refused", detail: `${TUI_SEAMS.status}.set is missing` });
          return;
        }
        let disposer;
        let timer;
        let published;
        const publish = () => {
          try {
            const text = view.render();
            if (text === published)
              return;
            published = text;
            disposer = status.set(view.key, text, scope);
          } catch (error) {
            view.onError?.(error);
          }
        };
        publish();
        const intervalMs = typeof view.intervalMs === "number" ? view.intervalMs : 0;
        if (intervalMs > 0) {
          try {
            timer = setInterval(publish, intervalMs);
            timer.unref?.();
          } catch {
            timer = undefined;
          }
        }
        effectOn(scope, () => {
          if (timer !== undefined) {
            try {
              clearInterval(timer);
            } catch {}
            timer = undefined;
          }
          try {
            disposer?.();
          } catch {}
          try {
            status.set(view.key, undefined, scope);
          } catch {}
        }, view.label ?? `mpd-tui status ${view.key}`);
        refresh = publish;
        handle.record({
          state: "requested",
          detail: "set() has no read-back; key grammar and the 200-cell budget are host-validated"
        });
      });
      return { outcome: handle.outcome, bound: handle.bound, record: handle.record, refresh: () => refresh() };
    },
    registerRenderer(type, renderer, identity) {
      const handle = makeHandle("renderers");
      whenBoundInternal("renderers", (service) => {
        const registry = service;
        if (typeof registry?.register !== "function") {
          handle.record({ state: "refused", detail: `${TUI_SEAMS.renderers}.register is missing` });
          return;
        }
        try {
          const disposer = registry.register(type, renderer, identity ?? fallbackIdentity);
          if (typeof disposer === "function")
            effectOn(bindings.renderers.scope ?? ctx, disposer, `mpd-tui renderer ${type}`);
          handle.record({
            state: "requested",
            detail: `${type} requested (no host read-back; a refusal also returns a disposer)`
          });
        } catch (error) {
          handle.record({ state: "refused", detail: String(error?.message ?? error) });
        }
      });
      return handle;
    },
    registerSettingsSection(section, identity) {
      const handle = makeHandle("settingsSections");
      whenBoundInternal("settingsSections", (service) => {
        const registry = service;
        if (typeof registry?.register !== "function") {
          handle.record({ state: "refused", detail: `${TUI_SEAMS.settingsSections}.register is missing` });
          return;
        }
        const commit = (resolved) => {
          try {
            registry.register(resolved);
            handle.record({
              state: "requested",
              detail: `section ${resolved.ns} requested (no host read-back)`
            });
          } catch (error) {
            handle.record({ state: "refused", detail: String(error?.message ?? error) });
          }
        };
        if (typeof section !== "function") {
          commit(section);
          return;
        }
        handle.record({ state: "requested", detail: "section requested (awaiting the lazy section resolver)" });
        try {
          Promise.resolve(section()).then(commit, (error) => {
            handle.record({ state: "refused", detail: String(error?.message ?? error) });
          });
        } catch (error) {
          handle.record({ state: "refused", detail: String(error?.message ?? error) });
        }
      });
      return handle;
    },
    registerShortcut(combo, options2, identity) {
      const handle = makeHandle("shortcuts");
      whenBoundInternal("shortcuts", (service) => {
        const registry = service;
        if (typeof registry?.register !== "function") {
          handle.record({ state: "refused", detail: `${TUI_SEAMS.shortcuts}.register is missing` });
          return;
        }
        try {
          const disposer = registry.register(combo, options2, identity ?? fallbackIdentity);
          if (typeof disposer === "function")
            effectOn(bindings.shortcuts.scope ?? ctx, disposer, `mpd-tui shortcut ${combo}`);
          handle.record({ state: "requested", detail: `${combo} requested` });
        } catch (error) {
          handle.record({ state: "refused", detail: String(error?.message ?? error) });
        }
      });
      return handle;
    },
    registerCommandTree(provider) {
      const handle = makeHandle("commandTrees");
      register("commandTrees", handle, requestedDetail("commandTrees", `provider for /${provider.root}`), (service) => {
        if (typeof service?.register !== "function")
          throw new Error(`${TUI_SEAMS.commandTrees}.register is missing`);
        const disposer = service.register(provider);
        if (typeof disposer === "function")
          effectOn(bindings.commandTrees.scope ?? ctx, disposer, `mpd-tui command tree ${provider.root}`);
      });
      return handle;
    },
    registerPanel(descriptor) {
      const handle = makeHandle("panels");
      let finalId;
      let release;
      let disposed = false;
      const dispose = () => {
        if (disposed)
          return;
        disposed = true;
        const call = release;
        release = undefined;
        finalId = undefined;
        if (typeof call !== "function")
          return;
        try {
          call();
        } catch {}
      };
      whenBoundInternal("panels", (service, scope) => {
        const registry = service;
        if (typeof registry?.register !== "function") {
          handle.record({ state: "refused", detail: `${TUI_SEAMS.panels}.register is missing` });
          return;
        }
        try {
          const before = new Set((typeof registry.list === "function" ? registry.list() ?? [] : []).map((row) => row.id));
          const disposer = registry.register(descriptor, scope);
          if (typeof disposer === "function") {
            release = disposer;
            effectOn(scope, dispose, `mpd-tui panel ${descriptor.id}`);
          }
          const readBack = typeof registry.list === "function" ? registry.list.bind(registry) : undefined;
          if (readBack !== undefined) {
            finalId = (readBack() ?? []).map((row) => row.id).find((id) => !before.has(id));
          }
          handle.record(finalId !== undefined ? { state: "confirmed", detail: `${finalId} registered` } : readBack !== undefined ? { state: "refused", detail: `${descriptor.id} refused (the host added no id to its own list() read-back)` } : { state: "requested", detail: `${descriptor.id} requested (the host exposes no panel read-back to prove it)` });
          if (finalId !== undefined) {
            panelIdReadBack = readBack !== undefined ? "tuiPanels.list" : "";
            panelKeeper.observe(finalId);
          }
        } catch (error) {
          handle.record({ state: "refused", detail: String(error?.message ?? error) });
        }
      });
      return { ...handle, id: () => finalId, dispose };
    },
    openPanel(id) {
      const handle = makeHandle("panels");
      let opened;
      whenBoundInternal("panels", (service) => {
        const registry = service;
        if (typeof registry?.open !== "function") {
          opened = false;
          handle.record({ state: "refused", detail: `${TUI_SEAMS.panels}.open is missing on this host build` });
          return;
        }
        try {
          opened = registry.open(id) === true;
          handle.record(opened ? { state: "confirmed", detail: `${id} handed to the side panel` } : { state: "refused", detail: `${id} refused (not this activation's panel, one open per 5000 ms, or no live panel consumer)` });
        } catch (error) {
          opened = false;
          handle.record({ state: "refused", detail: String(error?.message ?? error) });
        }
      });
      return { ...handle, opened: () => opened };
    },
    panelSeamBound: () => bindings.panels.bound,
    requestDecisionEvent(event, listener, options2 = {}) {
      let supported = false;
      let granted;
      let disposerReturned = false;
      let error;
      let outcome = { id: TUI_SEAMS.pluginHost, state: "absent", detail: `${TUI_SEAMS.pluginHost} was not injected` };
      whenBoundInternal("pluginHost", (service, scope) => {
        const host = service;
        if (typeof host?.subscribeDecision !== "function") {
          outcome = { id: TUI_SEAMS.pluginHost, state: "refused", detail: `${TUI_SEAMS.pluginHost}.subscribeDecision is missing` };
          return;
        }
        supported = true;
        try {
          const facade = host.grants;
          if (facade !== undefined && typeof facade.allows === "function")
            granted = facade.allows(scope, event, options2.scope ?? event) === true;
        } catch {
          granted = undefined;
        }
        try {
          const disposer = host.subscribeDecision(scope, event, listener, {
            ...options2.scope === undefined ? {} : { scope: options2.scope },
            ...options2.order === undefined ? {} : { order: options2.order }
          });
          disposerReturned = typeof disposer === "function";
          if (disposerReturned)
            effectOn(scope, disposer, `mpd-tui decision ${event}`);
        } catch (caught) {
          error = String(caught?.message ?? caught).replace(/\s+/gu, " ").trim().slice(0, 160);
          disposerReturned = false;
        }
        if (error !== undefined)
          outcome = { id: TUI_SEAMS.pluginHost, state: "refused", detail: error };
        else if (!disposerReturned)
          outcome = { id: TUI_SEAMS.pluginHost, state: "refused", detail: "subscribeDecision returned no disposer" };
        else if (granted === true)
          outcome = { id: TUI_SEAMS.pluginHost, state: "confirmed", detail: `${event} subscribed and authorised` };
        else if (granted === false)
          outcome = { id: TUI_SEAMS.pluginHost, state: "refused", detail: `no grant for ${event}` };
        else
          outcome = { id: TUI_SEAMS.pluginHost, state: "requested", detail: "grant state not queryable in this composition" };
      });
      return {
        supported: () => supported,
        granted: () => granted,
        disposerReturned: () => disposerReturned,
        error: () => error,
        outcome: () => outcome
      };
    },
    grantsAllows(permission, scope, identity) {
      const host = bindings.pluginHost.service;
      try {
        const facade = host?.grants;
        if (facade === undefined || typeof facade.allows !== "function")
          return;
        return facade.allows(identity ?? fallbackIdentity, permission, scope) === true;
      } catch {
        return;
      }
    },
    registerCommand(definition) {
      const handle = makeHandle("commands");
      register("commands", handle, `/${definition.name} requested (no host read-back at apply time)`, (service) => {
        if (typeof service?.register !== "function")
          throw new Error(`${TUI_SEAMS.commands}.register is missing`);
        const disposer = service.register(definition);
        if (typeof disposer === "function")
          effectOn(bindings.commands.scope ?? ctx, disposer, `mpd-tui command /${definition.name}`);
      });
      return handle;
    },
    registerSettingsNamespace(ns, schema, options2) {
      const handle = makeHandle("settings");
      register("settings", handle, `namespace ${ns} requested (no host read-back)`, (service) => {
        if (typeof service?.register !== "function")
          throw new Error(`${TUI_SEAMS.settings}.register is missing`);
        service.register(ns, schema, options2);
      });
      return handle;
    },
    whenBound(key, setup) {
      const handle = makeHandle(key);
      whenBoundInternal(key, (service, scope) => {
        handle.record({ state: "available", detail: "bound through the deferred inject form" });
        setup(service, scope, handle);
      });
      return handle;
    },
    skipped(key, detail) {
      const handle = makeHandle(key, detail);
      return handle;
    },
    capabilities() {
      const seams = {};
      let bound = 0;
      for (const key of TUI_SEAM_KEYS) {
        const live = bindings[key].bound;
        seams[key] = live;
        if (live)
          bound += 1;
      }
      return { seams, bound, total: TUI_SEAM_KEYS.length, hostInput: { ...hostState }, panelEnable: panelKeeper.outcome() };
    },
    panelEnableOutcome() {
      return panelKeeper.outcome();
    },
    seamOutcomes() {
      return TUI_SEAM_KEYS.map((key) => {
        const binding = bindings[key];
        const id = TUI_SEAMS[key];
        if (binding.bound)
          return { id, state: "available", detail: "bound through the deferred inject form" };
        if (binding.error !== undefined)
          return { id, state: "refused", detail: binding.error };
        if (PHANTOM_SEAM_KEYS.includes(key))
          return { id, state: "absent", detail: "phantom seam: no measured dsh-tui build declares this service" };
        return { id, state: "absent", detail: "not composed in this profile" };
      });
    },
    diagnosticSink(options2 = {}) {
      const root = options2.root ?? defaultLogRoot;
      return createFileSink({
        root,
        ...options2.name === undefined ? {} : { name: options2.name },
        ...options2.capBytes === undefined ? {} : { capBytes: options2.capBytes }
      });
    }
  };
  return adapter;
}
var SERVICE_NAME = "mpdTui";
function resolveTuiAdapter(ctx, options = {}) {
  const get = ctx !== undefined && ctx !== null && typeof ctx.get === "function" ? ctx.get : undefined;
  if (!options.activationLocal && get !== undefined) {
    try {
      const mounted = get.call(ctx, SERVICE_NAME);
      if (mounted !== undefined && mounted !== null)
        return mounted;
    } catch {}
  }
  return createTuiAdapter(ctx, { keepPanelEnable: true });
}

// packages/mpd-tui-plugin/src/state.ts
import { readFileSync as readFileSync4, readdirSync as readdirSync3 } from "node:fs";
import { homedir as homedir3 } from "node:os";
import { join as join5 } from "node:path";

// packages/mpd-tui-plugin/src/sanitize.ts
var CONTROL = /[\u0000-\u001f\u007f-\u009f]/gu;
var WIDE = /[\u1100-\u115f\u2e80-\u303e\u3041-\u33ff\u3400-\u4dbf\u4e00-\u9fff\ua000-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe10-\ufe19\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/u;
function stripControl(value) {
  return value.replace(CONTROL, " ");
}
function collapse(value) {
  return value.replace(/\s+/gu, " ").trim();
}
function cellWidth(value) {
  let width = 0;
  for (const character of value)
    width += WIDE.test(character) ? 2 : 1;
  return width;
}
function clampCells(value, maxCells) {
  if (maxCells <= 0)
    return "";
  let out = "";
  let width = 0;
  for (const character of value) {
    const next = WIDE.test(character) ? 2 : 1;
    if (width + next > maxCells)
      break;
    out += character;
    width += next;
  }
  return out;
}
function sliceCells(text, offset, cols) {
  const width = Math.floor(Number.isFinite(cols) ? cols : 0);
  if (width <= 0)
    return "";
  const from2 = Math.max(0, Math.floor(Number.isFinite(offset) ? offset : 0));
  let out = "";
  let used = 0;
  let cursor = 0;
  for (const character of text) {
    if (used >= width)
      break;
    const span = WIDE.test(character) ? 2 : 1;
    const at = cursor - from2;
    cursor += span;
    if (at + span <= 0)
      continue;
    if (at < 0) {
      out += " ";
      used += 1;
      continue;
    }
    if (used + span > width)
      break;
    out += character;
    used += span;
  }
  return out + " ".repeat(width - used);
}
function scalarText(value, maxCells = 200) {
  const type = typeof value;
  if (type !== "string" && type !== "number" && type !== "boolean")
    return;
  if (type === "number" && !Number.isFinite(value))
    return;
  const raw = type === "string" ? value : String(value);
  return clampCells(collapse(stripControl(raw)), maxCells);
}
function scalarLines(value, maxLines = 100, maxCells = 400) {
  const items = Array.isArray(value) ? value : [value];
  const lines = [];
  for (const item of items) {
    if (lines.length >= maxLines)
      break;
    const text = scalarText(item, maxCells);
    if (text !== undefined && text !== "")
      lines.push(text);
  }
  return lines;
}
function field(payload, key, maxCells = 200) {
  if (payload === null || typeof payload !== "object")
    return;
  return scalarText(payload[key], maxCells);
}

// packages/mpd-graph-core/src/rank.ts
function deriveRanks(tasks, byId) {
  const settled = new Map;
  const walking = new Set;
  for (const root of tasks) {
    if (settled.has(root.id))
      continue;
    const stack = [{ id: root.id, next: 0 }];
    walking.add(root.id);
    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      const deps = (byId.get(frame.id)?.dependencies ?? []).filter((id) => byId.has(id));
      if (frame.next < deps.length) {
        const dependency = deps[frame.next];
        frame.next += 1;
        if (settled.has(dependency) || walking.has(dependency))
          continue;
        walking.add(dependency);
        stack.push({ id: dependency, next: 0 });
        continue;
      }
      let deepest = 0;
      for (const dependency of deps)
        deepest = Math.max(deepest, (settled.get(dependency) ?? 0) + 1);
      settled.set(frame.id, deepest);
      walking.delete(frame.id);
      stack.pop();
    }
  }
  return settled;
}
function servedRank(task) {
  return Number.isFinite(task.depth) && task.depth > 0 ? Math.floor(task.depth) : 0;
}
var ID_ORDER = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
function bucketRanks(tasks, rankOf) {
  const deepest = tasks.reduce((max, task) => Math.max(max, rankOf(task)), 0);
  const ranks = Array.from({ length: deepest + 1 }, () => []);
  for (const task of tasks)
    ranks[Math.min(Math.max(0, rankOf(task)), deepest)].push(task);
  for (const rank of ranks)
    rank.sort((left, right) => ID_ORDER.compare(left.id, right.id));
  return ranks;
}
function rankPlan(tasks, served) {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const missing = new Set;
  let resolved = 0;
  for (const task of tasks) {
    for (const id of task.dependencies) {
      if (byId.has(id))
        resolved += 1;
      else
        missing.add(id);
    }
  }
  const unresolved = [...missing].sort();
  if (served !== undefined) {
    return { ranks: bucketRanks(tasks, (task) => served.get(task.id) ?? 0), rankOf: served, derived: false, unresolved };
  }
  if (tasks.length === 0)
    return { ranks: [], rankOf: new Map, derived: true, unresolved };
  const servedVaries = new Set(tasks.map((task) => servedRank(task))).size > 1;
  if (resolved === 0 && servedVaries) {
    const ranks = bucketRanks(tasks, servedRank);
    const rankOf = new Map;
    ranks.forEach((rank, index) => {
      for (const task of rank)
        rankOf.set(task.id, index);
    });
    return { ranks, rankOf, derived: false, unresolved };
  }
  const derived = deriveRanks(tasks, byId);
  return { ranks: bucketRanks(tasks, (task) => derived.get(task.id) ?? 0), rankOf: derived, derived: true, unresolved };
}
function cycleIds(tasks) {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const done = new Set;
  const stack = [];
  const onStack = new Set;
  const cyclic = new Set;
  const visit = (id) => {
    if (done.has(id))
      return;
    if (onStack.has(id)) {
      for (const entry of stack.slice(stack.indexOf(id)))
        cyclic.add(entry);
      return;
    }
    const task = byId.get(id);
    if (task === undefined)
      return;
    onStack.add(id);
    stack.push(id);
    for (const dependency of task.dependencies)
      if (byId.has(dependency))
        visit(dependency);
    stack.pop();
    onStack.delete(id);
    done.add(id);
  };
  for (const task of tasks)
    visit(task.id);
  return [...cyclic].sort();
}

// packages/mpd-tui-plugin/src/team-state.ts
var MAX_TEAMS = 20;
var MAX_TASKS = 5000;
var MAX_PROBLEMS = 5;
var GROUP_VISUAL = "group";
var NO_SESSION_TEAM_MARKER = "no team in this session";
var WORKSPACE_SCOPE_MARKER = "workspace-level";
function workspaceCwdOf(carrier) {
  if (typeof carrier !== "object" || carrier === null || !("cwd" in carrier))
    return;
  return typeof carrier.cwd === "string" && carrier.cwd !== "" ? carrier.cwd : undefined;
}
function asString(value) {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}
function asText(value, maxCells) {
  return scalarText(value, maxCells);
}
function optional(key, value) {
  return value === undefined ? {} : { [key]: value };
}
function blockingDependencies(tasks, dependencies) {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const blocking = [];
  const failed = [];
  for (const id of dependencies) {
    const status = byId.get(id)?.status;
    if (status === "completed" || status === "cancelled")
      continue;
    if (status === "failed")
      failed.push(id);
    else
      blocking.push(id);
  }
  return { blocking, failed };
}
function taskVisualState(status, tasks, dependencies) {
  if (status === "completed")
    return "completed";
  if (status === "failed")
    return "failed";
  if (status === "cancelled")
    return "cancelled";
  if (status === "in_progress")
    return "running";
  return blockingDependencies(tasks, dependencies).blocking.length > 0 ? "blocked" : "open";
}
function taskDepths(tasks) {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const depths = new Map;
  const visiting = new Set;
  const depthOf = (taskId) => {
    const cached = depths.get(taskId);
    if (cached !== undefined)
      return cached;
    if (visiting.has(taskId))
      return 0;
    const task = byId.get(taskId);
    if (task === undefined)
      return 0;
    visiting.add(taskId);
    const dependencies = [...task.dependencies].filter((id) => byId.has(id)).sort();
    let deepest = 0;
    for (const id of dependencies) {
      const depth2 = depthOf(id);
      if (depth2 > deepest)
        deepest = depth2;
    }
    const depth = dependencies.length === 0 ? 0 : 1 + deepest;
    visiting.delete(taskId);
    depths.set(taskId, depth);
    return depth;
  };
  for (const task of tasks)
    depthOf(task.id);
  return depths;
}
function cycleIds2(tasks) {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const done = new Set;
  const stack = [];
  const inStack = new Set;
  const cyclic = new Set;
  const visit = (id) => {
    if (done.has(id))
      return;
    if (inStack.has(id)) {
      for (const entry of stack.slice(stack.indexOf(id)))
        cyclic.add(entry);
      return;
    }
    const task = byId.get(id);
    if (task === undefined)
      return;
    inStack.add(id);
    stack.push(id);
    for (const dependency of task.dependencies)
      if (byId.has(dependency))
        visit(dependency);
    stack.pop();
    inStack.delete(id);
    done.add(id);
  };
  for (const task of tasks)
    visit(task.id);
  return [...cyclic].sort();
}
function currentTaskOf(memberName, tasks) {
  for (const task of tasks) {
    if (task.status === "in_progress" && task.assignee === memberName)
      return task.id;
  }
  return;
}
function emptyWorkflow(workspace, problems, holds, source) {
  return {
    workspace,
    ...source === undefined ? {} : { source },
    members: [],
    tasks: [],
    counts: { total: 0, completed: 0, inProgress: 0, pending: 0, claimed: 0, failed: 0, cancelled: 0, other: 0 },
    mail: { unread: null, captainInbox: [] },
    holds,
    problems
  };
}
function liveTeamViews(dsh, workspace) {
  let views;
  try {
    views = dsh.teamLiveTeams() ?? [];
  } catch {
    return [];
  }
  let agents = [];
  try {
    agents = dsh.liveAgents() ?? [];
  } catch {
    agents = [];
  }
  if (agents.length === 0 || workspace === "")
    return views.slice(0, MAX_TEAMS);
  const cwdOf = new Map;
  for (const entry of agents) {
    const agent = entry;
    const id = typeof agent?.id === "string" ? agent.id : "";
    const cwd = agent?.session?.header?.cwd;
    if (id !== "" && typeof cwd === "string")
      cwdOf.set(id, cwd);
  }
  const own = views.filter((view) => cwdOf.get(String(view.leadSessionId ?? "")) === workspace);
  return (own.length > 0 ? own : views).slice(0, MAX_TEAMS);
}
function memberStatus(view, index) {
  const rows = Array.isArray(view.members) ? view.members : [];
  const row = rows[index];
  return typeof row?.status === "string" ? row.status : "unknown";
}
function teamActive(view) {
  const rows = Array.isArray(view.members) ? view.members : [];
  return rows.some((member) => member.role === "teammate" && (member.status === "running" || member.status === "provisioning"));
}
function principalView(views) {
  let best;
  for (const view of views) {
    const tasks = Array.isArray(view.tasks) ? view.tasks.length : 0;
    if (best === undefined || tasks > (Array.isArray(best.tasks) ? best.tasks.length : 0))
      best = view;
  }
  return best;
}
function readTeamWorkflow(workspace, holds = [], views = [], source) {
  const problems = [];
  const view = principalView(views.slice(0, MAX_TEAMS));
  if (view === undefined)
    return emptyWorkflow(workspace, problems, holds, source);
  const rawTasks = Array.isArray(view.tasks) ? view.tasks.slice(0, MAX_TASKS) : [];
  const tasks = [];
  for (const raw of rawTasks) {
    if (raw === null || typeof raw !== "object")
      continue;
    const id = asText(raw.id, 40);
    if (id === undefined)
      continue;
    const dependencies = (Array.isArray(raw.blockedBy) ? raw.blockedBy : []).map((entry) => asText(entry, 40)).filter((entry) => entry !== undefined);
    tasks.push({
      id,
      subject: asText(raw.subject, 160) ?? "",
      status: asText(raw.status, 40) ?? "pending",
      visual: "open",
      ...optional("assignee", asText(raw.ownerName, 80)),
      dependencies,
      failedDependencies: [],
      depth: 0
    });
  }
  const depths = taskDepths(tasks);
  for (const task of tasks) {
    task.depth = depths.get(task.id) ?? 0;
    task.failedDependencies = blockingDependencies(tasks, task.dependencies).failed;
    task.visual = taskVisualState(task.status, tasks, task.dependencies);
  }
  const creationIndex = new Map(tasks.map((task, index) => [task.id, index]));
  tasks.sort((left, right) => left.depth - right.depth || (creationIndex.get(left.id) ?? 0) - (creationIndex.get(right.id) ?? 0));
  const cycle = cycleIds2(tasks);
  if (cycle.length > 0)
    problems.push(`cycle ${cycle.join(",")}`);
  const counts = { total: 0, completed: 0, inProgress: 0, pending: 0, claimed: 0, failed: 0, cancelled: 0, other: 0 };
  for (const task of tasks) {
    counts.total += 1;
    switch (task.status) {
      case "completed":
        counts.completed += 1;
        break;
      case "in_progress":
        counts.inProgress += 1;
        break;
      case "pending":
        counts.pending += 1;
        break;
      case "claimed":
        counts.claimed += 1;
        break;
      case "failed":
        counts.failed += 1;
        break;
      case "cancelled":
        counts.cancelled += 1;
        break;
      default:
        counts.other += 1;
    }
  }
  const memberRows = Array.isArray(view.members) ? view.members : [];
  const members = [];
  memberRows.forEach((raw, index) => {
    if (raw === null || typeof raw !== "object")
      return;
    if (raw.role === "lead")
      return;
    if (raw.status === "removed")
      return;
    const name = asText(raw.name, 80) ?? "?";
    const status = memberStatus(view, index);
    const provider = asString(raw.provider)?.trim() ?? "";
    const model = asString(raw.model)?.trim() ?? "";
    const route = provider !== "" && model !== "" ? `${provider}/${model}` : model !== "" ? model : undefined;
    const owned = tasks.filter((task) => task.assignee === name);
    const done = owned.filter((task) => task.status === "completed").length;
    members.push({
      name,
      ...optional("role", asText(raw.description, 120)),
      ...optional("route", route),
      status,
      done,
      total: owned.length,
      progress: owned.length === 0 ? 0 : Math.round(done / owned.length * 100),
      ...optional("currentTask", currentTaskOf(name, tasks)),
      unread: null
    });
  });
  const phase = teamActive(view) ? "active" : "idle";
  const links = tasks.reduce((sum, task) => sum + task.dependencies.length, 0);
  const runnable = members.length > 0 && tasks.length > 0;
  return {
    workspace,
    ...source === undefined ? {} : { source },
    team: {
      id: asText(view.teamId, 60) ?? "?",
      name: asText(view.leadName, 80) ?? "?",
      phase,
      ...optional("captainSessionId", asText(view.leadSessionId, 80)),
      staged: false,
      runnable,
      links
    },
    members,
    tasks,
    counts,
    mail: { unread: null, captainInbox: [] },
    holds,
    problems: problems.slice(0, MAX_PROBLEMS)
  };
}
function approvalPhrase(teamId) {
  return `approve ${teamId}`;
}
function readPlanView(teams, workspace, sessionId) {
  if (teams === undefined || typeof teams.planFor !== "function" || sessionId === undefined || sessionId === "")
    return;
  try {
    return teams.planFor(workspace, sessionId)?.plan ?? undefined;
  } catch {
    return;
  }
}
function principalRecord(records) {
  return records.find((record) => record.endedAt === undefined) ?? records[0];
}
function mpdTeamRecords(teams, workspace) {
  try {
    const list = teams?.list;
    if (typeof list !== "function" || workspace === "")
      return [];
    return list(workspace) ?? [];
  } catch {
    return [];
  }
}
function sessionIdOf(carrier) {
  if (carrier === null || carrier === undefined || typeof carrier !== "object")
    return;
  const id = carrier.sessionId;
  return typeof id === "string" && id !== "" ? id : undefined;
}
function sessionRecord(teams, workspace, sessionId, records) {
  const active = teams?.active;
  if (typeof active === "function") {
    try {
      return active(workspace, sessionId) ?? undefined;
    } catch {}
  }
  return records.find((record) => record.leadSessionId === sessionId);
}
function sessionViewsOf(views, sessionId) {
  return views.filter((view) => scalarText(view.leadSessionId, 80) === sessionId);
}
function readScopedWorkflow(read) {
  const sessionId = typeof read.sessionId === "string" && read.sessionId !== "" ? read.sessionId : undefined;
  try {
    if (sessionId === undefined) {
      const principal = principalRecord(read.records);
      if (principal !== undefined)
        return attachModel(readRecordWorkflow(read.workspace, read.holds, principal, { scope: "workspace" }), read.teams, read.workspace, principal.teamId);
      return readTeamWorkflow(read.workspace, read.holds, read.views, { scope: "workspace" });
    }
    const record = sessionRecord(read.teams, read.workspace, sessionId, read.records);
    if (record !== undefined)
      return attachModel(readRecordWorkflow(read.workspace, read.holds, record, { scope: "session", sessionId }), read.teams, read.workspace, record.teamId);
    const mine = sessionViewsOf(read.views, sessionId);
    if (mine.length > 0)
      return readTeamWorkflow(read.workspace, read.holds, mine, { scope: "session", sessionId });
    return emptyWorkflow(read.workspace, [], read.holds, { scope: "none", sessionId, workspaceTeams: read.records.length });
  } catch (error) {
    const note = `the team read failed: ${String(error?.message ?? error)}`.slice(0, 200);
    return emptyWorkflow(read.workspace, [note], read.holds, {
      scope: sessionId === undefined ? "workspace" : "none",
      ...sessionId === undefined ? {} : { sessionId }
    });
  }
}
function attachModel(workflow, teams, workspace, teamId) {
  if (teams === undefined || typeof teams.graph !== "function")
    return workflow;
  let model;
  try {
    model = teams.graph(workspace, teamId);
  } catch {
    model = undefined;
  }
  if (model === undefined || !Array.isArray(model.nodes))
    return workflow;
  const boardIds = new Set(workflow.tasks.map((task) => task.id));
  const rootIds = model.nodes.filter((node) => node.planned === false && node.group === undefined && node.visual !== GROUP_VISUAL).map((node) => node.id);
  const rootSet = new Set(rootIds);
  const declaredGroups = new Set((model.groups ?? []).map((group) => group.id));
  const extrasExplained = model.nodes.every((node) => boardIds.has(node.id) || node.planned === true || node.group !== undefined && declaredGroups.has(node.group) || node.visual === GROUP_VISUAL);
  const sameBoard = rootSet.size === boardIds.size && rootIds.length === rootSet.size && [...boardIds].every((id) => rootSet.has(id)) && extrasExplained;
  return sameBoard ? { ...workflow, model } : workflow;
}
function rankOfNode(node) {
  return typeof node.depth === "number" && Number.isFinite(node.depth) ? Math.max(0, Math.floor(node.depth)) : 0;
}
function ghostRow(node) {
  return {
    id: node.id,
    subject: node.subject,
    ...node.kind === undefined ? {} : { kind: node.kind },
    status: node.status ?? "pending",
    visual: node.visual,
    ...node.assignee === undefined ? {} : { assignee: node.assignee },
    dependencies: [...node.dependencies],
    failedDependencies: [],
    depth: rankOfNode(node),
    planned: true,
    ...node.group === undefined ? {} : { group: node.group }
  };
}
function modelRows(workflow) {
  const model = workflow.model;
  if (model === undefined)
    return workflow.tasks;
  const byId = new Map(workflow.tasks.map((task) => [task.id, task]));
  const seen = new Set;
  const rows = [];
  for (const node of model.nodes) {
    if (node.visual === GROUP_VISUAL)
      continue;
    seen.add(node.id);
    const row = byId.get(node.id);
    if (row === undefined) {
      rows.push(ghostRow(node));
      continue;
    }
    rows.push({ ...row, dependencies: [...node.dependencies], depth: rankOfNode(node), ...node.group === undefined ? {} : { group: node.group } });
  }
  for (const task of workflow.tasks)
    if (!seen.has(task.id))
      rows.push(task);
  rows.sort((left, right) => ID_ORDER.compare(left.id, right.id));
  return rows;
}
function modelConsults(workflow) {
  const model = workflow.model;
  if (model === undefined)
    return [];
  const rows = [];
  for (const node of model.consults ?? []) {
    rows.push({
      id: node.id,
      subject: node.subject,
      ...node.kind === undefined ? {} : { kind: node.kind },
      status: node.status ?? "running",
      visual: node.visual,
      ...node.assignee === undefined ? {} : { assignee: node.assignee },
      dependencies: [],
      failedDependencies: [],
      depth: 0,
      planned: false,
      ...node.group === undefined ? {} : { group: node.group },
      consult: { consultId: node.consultId, state: node.status ?? "running", cellId: node.cellId, startedAt: node.startedAt, ...node.elapsedMs === undefined ? {} : { elapsedMs: node.elapsedMs } }
    });
  }
  return rows;
}
function modelRanks(workflow) {
  const model = workflow?.model;
  if (model === undefined)
    return;
  const ranks = new Map;
  for (const node of model.nodes)
    ranks.set(node.id, rankOfNode(node));
  return ranks;
}
function readRecordWorkflow(workspace, holds, record, source) {
  const problems = [];
  const board = record.tasks.slice(0, MAX_TASKS);
  const handleToName = new Map;
  for (const member of record.members) {
    const handle = scalarText(member.executorRef, 80);
    const name = scalarText(member.name, 80);
    if (handle !== undefined && name !== undefined)
      handleToName.set(handle, name);
  }
  const ownerName = (owner) => owner === undefined ? undefined : handleToName.get(owner) ?? owner;
  const tasks = board.map((task) => ({
    id: scalarText(task.id, 40) ?? "",
    subject: scalarText(task.subject, 160) ?? "",
    description: scalarText(task.description, 400),
    kind: scalarText(task.kind, 24),
    status: scalarText(task.status, 40) ?? "pending",
    visual: "open",
    assignee: ownerName(scalarText(task.owner, 80)),
    attempt: typeof task.attempt === "number" ? task.attempt : undefined,
    round: typeof task.round === "number" ? task.round : undefined,
    verdict: scalarText(task.verdict, 40),
    dependencies: task.blockedBy.map((id) => scalarText(id, 40)).filter((id) => id !== undefined),
    failedDependencies: [],
    depth: 0
  }));
  const depths = taskDepths(tasks);
  for (const task of tasks) {
    task.depth = depths.get(task.id) ?? 0;
    task.failedDependencies = blockingDependencies(tasks, task.dependencies).failed;
    task.visual = taskVisualState(task.status, tasks, task.dependencies);
  }
  const order = new Map(tasks.map((task, index) => [task.id, index]));
  tasks.sort((left, right) => left.depth - right.depth || (order.get(left.id) ?? 0) - (order.get(right.id) ?? 0));
  const cycle = cycleIds2(tasks);
  if (cycle.length > 0)
    problems.push(`cycle ${cycle.join(",")}`);
  const counts = { total: 0, completed: 0, inProgress: 0, pending: 0, claimed: 0, failed: 0, cancelled: 0, other: 0 };
  for (const task of tasks) {
    counts.total += 1;
    switch (task.status) {
      case "completed":
        counts.completed += 1;
        break;
      case "in_progress":
        counts.inProgress += 1;
        break;
      case "pending":
        counts.pending += 1;
        break;
      case "claimed":
        counts.claimed += 1;
        break;
      case "failed":
        counts.failed += 1;
        break;
      case "cancelled":
        counts.cancelled += 1;
        break;
      default:
        counts.other += 1;
    }
  }
  const members = record.members.map((member) => {
    const name = scalarText(member.name, 80) ?? "?";
    const owned = tasks.filter((task) => task.assignee === name);
    const done = owned.filter((task) => task.status === "completed").length;
    const current = owned.find((task) => task.status === "in_progress" || task.status === "claimed");
    return {
      name,
      role: scalarText(member.role ?? member.description, 120),
      route: scalarText(member.route, 80),
      status: scalarText(member.status, 40) ?? "unknown",
      done,
      total: owned.length,
      progress: owned.length === 0 ? 0 : Math.round(done / owned.length * 100),
      currentTask: current?.id,
      unread: null
    };
  });
  const active = record.members.some((member) => member.status === "running" || member.status === "provisioning") || record.tasks.some((task) => task.status === "in_progress" || task.status === "claimed");
  const links = tasks.reduce((sum, task) => sum + task.dependencies.length, 0);
  return {
    workspace,
    ...source === undefined ? {} : { source },
    team: {
      id: scalarText(record.teamId, 60) ?? "?",
      name: scalarText(record.name, 80) ?? "?",
      phase: record.endedAt !== undefined ? "ended" : record.approvedAt === undefined ? "staged" : active ? "active" : "idle",
      description: scalarText(record.description, 200),
      captainSessionId: scalarText(record.leadSessionId, 80),
      stagedAt: scalarText(record.approvedAt ?? record.createdAt, 40),
      staged: record.approvedAt === undefined,
      runnable: members.length > 0 && tasks.length > 0,
      links
    },
    members,
    tasks,
    counts,
    mail: { unread: null, captainInbox: [] },
    holds,
    problems: problems.slice(0, MAX_PROBLEMS)
  };
}
function teamWorkflowLines(workflow) {
  const scope = workflow.source?.scope;
  const held = workflow.source?.workspaceTeams;
  if (workflow.team === undefined) {
    const empty = [];
    if (scope === "none") {
      empty.push(`team       ${NO_SESSION_TEAM_MARKER}`);
      if (typeof held === "number" && held > 0)
        empty.push(`workspace  ${held} team(s) here, none bound to this session`);
      return empty;
    }
    return [scope === "workspace" ? `team       ${WORKSPACE_SCOPE_MARKER} (none in this workspace)` : "team       (none in this workspace)"];
  }
  const team = workflow.team;
  const lines = [];
  if (scope === "workspace")
    lines.push(`scope      ${WORKSPACE_SCOPE_MARKER} (no session id on this surface)`);
  lines.push(`team       ${team.name} (${team.id})`);
  lines.push(`phase      ${team.phase}`);
  if (team.staged && team.planReviewState !== undefined)
    lines.push(`plan       ${team.planReviewState}`);
  if (team.captainSessionId !== undefined)
    lines.push(`captain    ${team.captainSessionId}`);
  if (team.staged && team.stagedAt !== undefined)
    lines.push(`staged     ${team.stagedAt}`);
  if (workflow.holds.includes(team.id))
    lines.push(`watchdog   HELD (${workflow.holds.join(", ")})`);
  lines.push("");
  lines.push("roster");
  if (workflow.members.length === 0)
    lines.push("  (no members)");
  for (const member of workflow.members) {
    const parts = [member.name];
    if (member.role !== undefined)
      parts.push(member.role);
    if (member.route !== undefined)
      parts.push(member.route);
    parts.push(member.status);
    let row = `  ${parts.join(" · ")}`;
    row += ` · ${member.done}/${member.total}`;
    if (member.currentTask !== undefined)
      row += ` · ${member.currentTask}`;
    if (member.unread !== null && member.unread > 0)
      row += ` · ${member.unread} unread`;
    lines.push(row);
  }
  lines.push("");
  lines.push("tasks");
  if (workflow.tasks.length === 0)
    lines.push("  (no tasks)");
  for (const task of workflow.tasks) {
    const indent = "  ".repeat(Math.min(task.depth, 12));
    let row = `${indent}${task.id} [${task.kind ?? "-"}] ${task.subject} · ${task.status}`;
    if (task.assignee !== undefined)
      row += ` @${task.assignee}`;
    if (task.attempt !== undefined)
      row += ` attempt ${task.attempt}`;
    if (task.round !== undefined)
      row += ` r${task.round}`;
    if (task.verdict !== undefined)
      row += ` verdict ${task.verdict}`;
    if (task.dependencies.length > 0)
      row += ` deps=${task.dependencies.join(",")}`;
    for (const failed of task.failedDependencies)
      row += ` failed-dep=${failed}`;
    if (task.visual === "blocked")
      row += " BLOCKED";
    lines.push(row);
  }
  lines.push("");
  const tasks = workflow.counts;
  lines.push(`tasks      ${tasks.total} total · ${tasks.completed} completed · ${tasks.inProgress} in progress · ${tasks.pending} pending · ${tasks.claimed} claimed · ${tasks.failed} failed`);
  lines.push(workflow.mail.unread === null ? "mail       (not observable on the official team plane)" : `mail       ${workflow.mail.unread} unread`);
  for (const message of workflow.mail.captainInbox)
    lines.push(`  ${message.from}: ${message.content}`);
  if (workflow.problems.length > 0) {
    lines.push("");
    for (const problem of workflow.problems)
      lines.push(`note       ${problem}`);
  }
  return lines;
}
function planProjectionLines(workflow) {
  const scope = workflow.source?.scope;
  if (workflow.team === undefined) {
    if (scope === "none")
      return ["no staged plan for team (none)", `${NO_SESSION_TEAM_MARKER} — no DAG to draw here`];
    return ["no staged plan for team (none)"];
  }
  const team = workflow.team;
  const lines = [];
  if (scope === "workspace")
    lines.push(`scope      ${WORKSPACE_SCOPE_MARKER} (no session id on this surface)`);
  lines.push(`team       ${team.name} (${team.id}) · phase ${team.phase} · review ${team.planReviewState ?? "-"}`);
  lines.push(`members    ${workflow.members.length} · tasks ${workflow.tasks.length} · links ${team.links}`);
  lines.push(`runnable   ${team.runnable ? "yes" : "no"}`);
  lines.push("edits      none (the TUI has no inline plan editors)");
  lines.push("");
  lines.push("roster");
  if (workflow.members.length === 0)
    lines.push("  (no members)");
  for (const member of workflow.members) {
    const parts = [member.name];
    if (member.role !== undefined)
      parts.push(member.role);
    if (member.route !== undefined)
      parts.push(member.route);
    parts.push(member.status);
    lines.push(`  ${parts.join(" · ")} · ${member.done}/${member.total}`);
  }
  lines.push("");
  lines.push("tasks");
  if (workflow.tasks.length === 0)
    lines.push("  (no tasks)");
  for (const task of workflow.tasks) {
    const indent = "  ".repeat(Math.min(task.depth, 12));
    let row = `${indent}${task.id} [${task.kind ?? "-"}] ${task.subject} · ${task.status}`;
    if (task.assignee !== undefined)
      row += ` @${task.assignee}`;
    if (task.dependencies.length > 0)
      row += ` deps=${task.dependencies.join(",")}`;
    if (task.visual === "blocked")
      row += " BLOCKED";
    lines.push(row);
  }
  return lines;
}

// packages/mpd-tui-plugin/src/state.ts
var MAX_TEAMS2 = 20;
var MAX_WORKMATES = 200;
var MAX_TASKS2 = 5000;
var MAX_PROBLEMS2 = 5;
var MAX_PROBLEM_CHARS = 120;
function errnoOf(error) {
  const code = error?.code;
  return typeof code === "string" ? code : undefined;
}
function isMissing(error) {
  return errnoOf(error) === "ENOENT";
}
function problemNote(section, error) {
  const raw = errnoOf(error) ?? (error instanceof Error ? error.message : "unreadable");
  return `${section}: ${raw.slice(0, MAX_PROBLEM_CHARS)}`;
}
function readJson(path) {
  return JSON.parse(readFileSync4(path, "utf8"));
}
function asArray(value) {
  return Array.isArray(value) ? value : [];
}
function readTeam(views, problems) {
  let best;
  for (const view of views.slice(0, MAX_TEAMS2)) {
    const tasks = Array.isArray(view.tasks) ? view.tasks.length : 0;
    if (best === undefined || tasks > (Array.isArray(best.tasks) ? best.tasks.length : 0))
      best = view;
  }
  if (best === undefined)
    return;
  const rows = Array.isArray(best.members) ? best.members : [];
  if (rows.length === 0 && (Array.isArray(best.tasks) ? best.tasks.length : 0) === 0)
    return;
  const counts = { total: 0, completed: 0, inProgress: 0, pending: 0, failed: 0, claimed: 0, cancelled: 0, other: 0 };
  for (const task of (Array.isArray(best.tasks) ? best.tasks : []).slice(0, MAX_TASKS2)) {
    if (!isRecord(task))
      continue;
    counts.total += 1;
    switch (String(task.status ?? "pending")) {
      case "completed":
        counts.completed += 1;
        break;
      case "in_progress":
        counts.inProgress += 1;
        break;
      case "pending":
        counts.pending += 1;
        break;
      case "failed":
        counts.failed += 1;
        break;
      case "claimed":
        counts.claimed += 1;
        break;
      case "cancelled":
        counts.cancelled += 1;
        break;
      default:
        counts.other += 1;
    }
  }
  const teammates = rows.filter((member) => isRecord(member) && member.role !== "lead");
  const active = teammates.some((member) => member.status === "running" || member.status === "provisioning");
  if (views.length > MAX_TEAMS2)
    problems.push(`team readout truncated to ${MAX_TEAMS2} entries`);
  return {
    id: scalarText(best.teamId, 60) ?? "?",
    name: scalarText(best.leadName, 80) ?? "?",
    phase: active ? "active" : "idle",
    members: teammates.length,
    tasks: counts
  };
}
function readRecordTeam(record) {
  const counts = { total: 0, completed: 0, inProgress: 0, pending: 0, failed: 0, claimed: 0, cancelled: 0, other: 0 };
  for (const task of record.tasks.slice(0, MAX_TASKS2)) {
    counts.total += 1;
    switch (task.status) {
      case "completed":
        counts.completed += 1;
        break;
      case "in_progress":
        counts.inProgress += 1;
        break;
      case "pending":
        counts.pending += 1;
        break;
      case "claimed":
        counts.claimed += 1;
        break;
      case "failed":
        counts.failed += 1;
        break;
      case "cancelled":
        counts.cancelled += 1;
        break;
      default:
        counts.other += 1;
    }
  }
  return {
    id: scalarText(record.teamId, 60) ?? "?",
    name: scalarText(record.name, 80) ?? "?",
    phase: record.endedAt !== undefined ? "ended" : record.approvedAt === undefined ? "staged" : record.phase,
    description: scalarText(record.description, 200),
    members: record.members.length,
    tasks: counts
  };
}
function readBoulder(root, problems) {
  const path = join5(root, ".mpd", "boulder.json");
  let document;
  try {
    document = readJson(path);
  } catch (error) {
    const code = error?.code;
    if (code !== "ENOENT")
      problems.push(`boulder.json: ${code === undefined ? "unreadable" : "invalid JSON"}`);
    return;
  }
  if (!isRecord(document))
    return;
  const raw = isRecord(document.works) ? Object.values(document.works) : asArray(document.works);
  const summary = { works: 0, active: 0, completed: 0, paused: 0, abandoned: 0 };
  for (const work of raw) {
    if (!isRecord(work))
      continue;
    summary.works += 1;
    const status = String(work.status ?? "active");
    if (status === "active")
      summary.active += 1;
    else if (status === "completed")
      summary.completed += 1;
    else if (status === "paused")
      summary.paused += 1;
    else if (status === "abandoned")
      summary.abandoned += 1;
    const plan = scalarText(work.plan_name ?? work.active_plan, 120);
    if (plan !== undefined && (summary.newestPlan === undefined || plan > summary.newestPlan))
      summary.newestPlan = plan;
  }
  return summary;
}
function readPlans(root, problems) {
  const dir = join5(root, ".mpd", "plans");
  try {
    const names = readdirSync3(dir).filter((name) => name.endsWith(".md")).sort();
    return { count: names.length, newest: scalarText(names[names.length - 1], 120) };
  } catch (error) {
    if (!isMissing(error))
      problems.push(problemNote("plans", error));
    return { count: 0 };
  }
}
function readWorkmates(home, problems) {
  const dir = join5(home, ".mpd", "workmate");
  try {
    const names = readdirSync3(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory() && !entry.name.startsWith(".")).map((entry) => entry.name).slice(0, MAX_WORKMATES);
    const present = [];
    for (const name of names) {
      try {
        const meta = readJson(join5(dir, name, "meta.json"));
        const label = isRecord(meta) ? scalarText(meta.name ?? name, 60) : undefined;
        present.push(label ?? scalarText(name, 60) ?? "?");
      } catch (error) {
        if (!isMissing(error))
          problems.push(problemNote("workmate " + (scalarText(name, 60) ?? "?"), error));
      }
    }
    present.sort();
    return { count: present.length, names: present };
  } catch (error) {
    if (!isMissing(error))
      problems.push(problemNote("workmates", error));
    return { count: 0, names: [] };
  }
}
function readBoardState(workspace, home = homedir3(), views = [], records = []) {
  const problems = [];
  const state = {
    workspace,
    home,
    plans: readPlans(workspace, problems),
    workmates: readWorkmates(home, problems),
    problems
  };
  try {
    const principal = records.find((record) => record.endedAt === undefined) ?? records[0];
    state.team = principal === undefined ? readTeam(views, problems) : readRecordTeam(principal);
  } catch {
    problems.push("team state unreadable");
  }
  try {
    state.boulder = readBoulder(workspace, problems);
  } catch {
    problems.push("boulder state unreadable");
  }
  if (problems.length > MAX_PROBLEMS2)
    problems.length = MAX_PROBLEMS2;
  return state;
}
var NO_LIVE_SESSION_NOTICE = "saved to settings — not yet written to any .mpd/mpd.jsonc (no live session)";
var AMBIGUOUS_MULTI_ROOT_NOTICE = "saved to settings — not written to any file: several live workspaces, so the target is ambiguous (see the log for the candidates)";
function statusLine(state, notice) {
  const parts = [];
  if (state.team !== undefined) {
    const done = state.team.tasks.completed;
    const total = state.team.tasks.total;
    parts.push(`${t("status.teamRow", { name: state.team.name, members: state.team.members, done: String(done), total: String(total) })} (${WORKSPACE_SCOPE_MARKER})`);
    if (state.team.tasks.failed > 0)
      parts.push(t("status.failed", { n: String(state.team.tasks.failed) }));
  } else {
    parts.push(t("status.teamNone"));
  }
  if (state.boulder !== undefined && state.boulder.works > 0) {
    parts.push(t("status.boulder", { active: String(state.boulder.active), works: String(state.boulder.works) }));
  }
  parts.push(t("status.plans", { n: String(state.plans.count) }));
  parts.push(t("status.workmates", { n: String(state.workmates.count) }));
  if (state.problems.length > 0)
    parts.push(t("status.notes", { n: String(state.problems.length) }));
  if (notice !== undefined && notice.length > 0)
    parts.push(notice);
  return `mpd: ${parts.join(" · ")}`;
}
function boardLines(state, holds = []) {
  const lines = [];
  lines.push(`workspace  ${state.workspace}`);
  if (state.team !== undefined) {
    const tasks = state.team.tasks;
    lines.push("");
    lines.push(`team       ${state.team.name} (${state.team.id}) · phase ${state.team.phase}`);
    lines.push(`members    ${state.team.members}`);
    lines.push(`tasks      ${tasks.total} total · ${tasks.completed} completed · ${tasks.inProgress} in progress · ${tasks.pending} pending · ${tasks.claimed} claimed · ${tasks.failed} failed`);
    if (state.team.phase === "staged" && state.team.planReviewState !== undefined) {
      lines.push(`team-plan  ${state.team.planReviewState}`);
    }
  } else {
    lines.push("");
    lines.push(t("board.noTeam"));
  }
  if (holds.length > 0)
    lines.push(`team-hold  held (${holds.join(", ")})`);
  lines.push("");
  if (state.boulder !== undefined && state.boulder.works > 0) {
    lines.push(`boulder    ${state.boulder.works} work(s) · ${state.boulder.active} active · ${state.boulder.completed} completed${state.boulder.newestPlan === undefined ? "" : ` · newest ${state.boulder.newestPlan}`}`);
  } else {
    lines.push(t("board.noBoulder"));
  }
  lines.push(`plans      ${state.plans.count}${state.plans.newest === undefined ? "" : ` · newest ${state.plans.newest}`}`);
  lines.push(`workmates  ${state.workmates.count}${state.workmates.names.length === 0 ? "" : ` · ${state.workmates.names.slice(0, 6).join(", ")}`}`);
  if (state.problems.length > 0) {
    lines.push("");
    for (const problem of state.problems)
      lines.push(`note       ${problem}`);
  }
  return lines;
}

// packages/mpd-tui-plugin/src/dag-theme.ts
var DAG_STATE_TONES = Object.freeze([
  "completed",
  "running",
  "open",
  "failed",
  "blocked",
  "cancelled"
]);
var DAG_TONE_THEME = Object.freeze({
  completed: "success",
  running: "activity",
  failed: "error",
  blocked: "warning",
  cancelled: "inactive",
  open: "subtle",
  focus: "accentShimmer",
  chain: "accent",
  edge: "promptBorder",
  dim: "inactive",
  blank: "text"
});
var DAG_TONE_WEB_HEX = Object.freeze({
  completed: "#12a150",
  running: "#4d6bfe",
  failed: "#e5484d",
  blocked: "#e08700",
  cancelled: "#8a94a6",
  open: "#5b6472",
  focus: "#5b6472",
  chain: "#5b6472",
  edge: "#d8dde5",
  dim: "#8a94a6",
  blank: ""
});
var DAG_TONE_GLYPH = Object.freeze({
  completed: "✓",
  running: "◐",
  failed: "✗",
  blocked: "○",
  cancelled: "⊘",
  open: "○"
});
var DAG_KIND_ABBREV = Object.freeze({
  requirement: "REQ",
  work: "WRK",
  review: "REV",
  repair: "FIX",
  integration: "INT"
});
var DAG_CHARS = Object.freeze({
  cornerDownRight: "╭",
  cornerDownLeft: "╮",
  cornerUpRight: "╰",
  cornerUpLeft: "╯",
  vertical: "│",
  horizontal: "─",
  teeRight: "├",
  teeLeft: "┤",
  teeUp: "┴",
  teeDown: "┬",
  cross: "┼",
  arrowDown: "▼",
  arrowRight: "▸",
  focusMarker: "▶",
  railElbowLast: "└─",
  railElbowMid: "├─"
});
var DAG_CHARS_ONE_CELL = Object.values(DAG_CHARS).every((glyph) => [...glyph].every((character) => cellWidth(character) === 1));
var DAG_GROUP_CHARS = Object.freeze({
  cornerDownRight: "╔",
  cornerDownLeft: "╗",
  cornerUpRight: "╚",
  cornerUpLeft: "╝",
  vertical: "║",
  horizontal: "═",
  teeRight: "╠",
  teeLeft: "╣",
  teeUp: "╩",
  teeDown: "╦",
  cross: "╬",
  crossVertical: "╫",
  crossHorizontal: "╪",
  portDown: "╤",
  portUp: "╧",
  portRight: "╞",
  portLeft: "╡"
});
var DAG_GROUP_CHARS_ONE_CELL = Object.values(DAG_GROUP_CHARS).every((glyph) => [...glyph].every((character) => cellWidth(character) === 1));
var DAG_GHOST_MARKER = "+";
var DAG_CONSULT_MARKER = "@";
var DAG_CHROME = Object.freeze({
  nodeBorder: "round",
  frameBorder: "single",
  arrowDown: "▼",
  arrowRight: "▸",
  focusMarker: "▶",
  pinMarker: "◆",
  barFull: "█",
  barEmpty: "░"
});
var RUNNING_FRAMES = Object.freeze([DAG_TONE_GLYPH.running ?? "◐", "◓", "◑", "◒"]);
var DAG_ANIM = Object.freeze({
  intervalMs: 125,
  frames: RUNNING_FRAMES.length,
  staticPhase: 0,
  runningFrames: RUNNING_FRAMES
});
var WORKMATE_PANEL_SLUG = "workmate";
var WATCHDOG_PANEL_SLUG = "watchdog";
var DAG_PANEL_MIN_COLUMNS = 28;
var WORKMATE_PANEL_MIN_COLUMNS = 28;
var WATCHDOG_PANEL_MIN_COLUMNS = 28;

// packages/mpd-tui-plugin/src/panel-core.ts
var PANEL_ROW_MAX_CELLS = 4000;
function panelKit(React, ui) {
  if (React === null || React === undefined || ui === null || ui === undefined)
    return;
  if (typeof React.createElement !== "function")
    return;
  const kit = ui;
  if (typeof kit.Box !== "function" || typeof kit.Text !== "function")
    return;
  return { React, ui: kit };
}
function usePanelSize(ui, fallbackCols) {
  if (typeof ui.useTerminalSize !== "function")
    return { cols: fallbackCols, rows: undefined };
  try {
    const size = ui.useTerminalSize();
    const columns = size?.columns;
    if (typeof columns !== "number" || !Number.isFinite(columns) || columns <= 0)
      return { cols: fallbackCols, rows: undefined };
    const rows = size?.rows;
    return {
      cols: Math.floor(columns),
      rows: typeof rows === "number" && Number.isFinite(rows) && rows > 0 ? Math.floor(rows) : undefined
    };
  } catch {
    return { cols: fallbackCols, rows: undefined };
  }
}
function useRunningPhase(ui, active) {
  if (typeof ui.useAnimationTime !== "function")
    return DAG_ANIM.staticPhase;
  try {
    const time = ui.useAnimationTime(active ? DAG_ANIM.intervalMs : null);
    if (typeof time !== "number" || !Number.isFinite(time))
      return DAG_ANIM.staticPhase;
    const tick = Math.floor(Math.max(0, time) / DAG_ANIM.intervalMs);
    return tick % DAG_ANIM.frames;
  } catch {
    return DAG_ANIM.staticPhase;
  }
}
function panelSnapshot(host) {
  if (host === null || host === undefined)
    return;
  const api = host;
  if (typeof api.snapshot !== "function")
    return;
  try {
    return api.snapshot();
  } catch {
    return;
  }
}
function panelText(value, maxCells = PANEL_ROW_MAX_CELLS) {
  try {
    return clampCells(stripControl(value), maxCells);
  } catch {
    return "";
  }
}
function panelField(value, maxCells) {
  if (typeof value !== "string" && typeof value !== "number")
    return;
  if (typeof value === "number" && !Number.isFinite(value))
    return;
  try {
    return clampCells(collapse(stripControl(String(value))), maxCells);
  } catch {
    return;
  }
}
function toneColor(tone) {
  const key = DAG_TONE_THEME[tone];
  return typeof key === "string" && key !== "" ? key : DAG_TONE_THEME.blank;
}
function spanEmphasis(tone) {
  const color = toneColor(tone);
  if (tone === "focus" || tone === "chain")
    return { color, bold: true };
  if (tone === "dim")
    return { color, dimColor: true };
  return { color };
}
function textRow(kit, text, options) {
  const shown = panelText(text, options.maxCells ?? PANEL_ROW_MAX_CELLS);
  return kit.React.createElement(kit.ui.Text, {
    key: options.key,
    ...options.tone === undefined ? {} : { color: toneColor(options.tone) },
    ...options.dim === true ? { dimColor: true } : {},
    ...options.bold === true ? { bold: true } : {}
  }, options.joinNext === true ? `${shown} ` : shown);
}
function clampRowSpans(spans, cols) {
  const width = Number.isFinite(cols) ? Math.max(0, Math.floor(cols)) : 0;
  if (width <= 0)
    return [];
  const kept = [];
  let used = 0;
  for (const span of spans) {
    if (used >= width)
      break;
    const room = width - used;
    const spanWidth = cellWidth(span.text);
    if (spanWidth <= room) {
      kept.push(span);
      used += spanWidth;
      continue;
    }
    kept.push({ text: clampCells(span.text, room), tone: span.tone });
    used = width;
  }
  return kept;
}
function graphRow(kit, spans, options) {
  const fitted = clampRowSpans(spans, options.cols);
  const drawn = fitted.map((span, at) => kit.React.createElement(kit.ui.Text, { key: `s${at}`, ...spanEmphasis(span.tone) }, span.text));
  const row = kit.React.createElement(kit.ui.Text, { key: `t-${options.key}` }, ...drawn);
  if (options.onClick === undefined || typeof kit.ui.Box !== "function")
    return row;
  return kit.React.createElement(kit.ui.Box, { key: options.key, onClick: options.onClick, flexDirection: "row" }, row);
}
var PANEL_FRAME_BORDER_ROWS = 2;
function swallowWheelEvent(event) {
  if (event === null || typeof event !== "object")
    return;
  const stop = event.stopPropagation;
  if (typeof stop === "function")
    stop.call(event);
}
function panelFrame(kit, title, children, options = {}) {
  return kit.React.createElement(kit.ui.Box, {
    key: "frame",
    flexDirection: "column",
    width: "100%",
    height: "100%",
    borderStyle: DAG_CHROME.frameBorder,
    borderColor: toneColor("edge"),
    ...options.onWheel === undefined ? {} : { onWheel: options.onWheel },
    ...title === "" ? {} : { borderText: { content: panelText(title, 80), position: "top", align: "start" } }
  }, ...children);
}
function panelContentWidth(measuredColumns) {
  const columns = Math.floor(Number.isFinite(measuredColumns) ? measuredColumns : 0);
  return Math.max(1, columns - 2);
}
var SURFACE_FRAME_BORDER_X = 1;
var SURFACE_FRAME_PADDING_X = 1;
function panelSurfaceWidth(measuredColumns) {
  const columns = Math.floor(Number.isFinite(measuredColumns) ? measuredColumns : 0);
  return Math.max(1, columns - 2 * (SURFACE_FRAME_BORDER_X + SURFACE_FRAME_PADDING_X));
}
var PANEL_CHROME_ROWS = 2;
function normalizeWheelDelta(delta, invert) {
  if (delta === 0)
    return 0;
  return invert ? -delta : delta;
}
var wheelInvertRead = () => false;
function setWheelInvertRead(read) {
  wheelInvertRead = read;
}
function wheelInvertOn() {
  try {
    return wheelInvertRead() === true;
  } catch {
    return false;
  }
}
function clampScroll(offset, contentRows, viewportRows) {
  const viewport = Math.max(1, Math.floor(Number.isFinite(viewportRows) ? viewportRows : 1));
  const content = Math.max(0, Math.floor(Number.isFinite(contentRows) ? contentRows : 0));
  const max = Math.max(0, content - viewport);
  const wanted = Math.floor(Number.isFinite(offset) ? offset : 0);
  return { offset: Math.min(max, Math.max(0, wanted)), max, overflow: max > 0 };
}
function scrollByWheel(event, offset, contentRows, viewportRows, invert = wheelInvertOn()) {
  const band = clampScroll(offset, contentRows, viewportRows);
  if (!band.overflow)
    return band.offset;
  if (event === null || event === undefined || typeof event !== "object")
    return band.offset;
  const raw = event;
  if (typeof raw.deltaY !== "number" || !Number.isFinite(raw.deltaY))
    return band.offset;
  return clampScroll(band.offset + normalizeWheelDelta(raw.deltaY, invert), contentRows, viewportRows).offset;
}
function scrollByWheelX(event, offset, contentCols, viewportCols, invert = wheelInvertOn()) {
  const band = clampScroll(offset, contentCols, viewportCols);
  if (!band.overflow)
    return band.offset;
  if (event === null || event === undefined || typeof event !== "object")
    return band.offset;
  const raw = event;
  if (typeof raw.deltaX !== "number" || !Number.isFinite(raw.deltaX))
    return band.offset;
  return clampScroll(band.offset + normalizeWheelDelta(raw.deltaX, invert), contentCols, viewportCols).offset;
}
function gutterCells(offset, contentRows, viewportRows) {
  const band = clampScroll(offset, contentRows, viewportRows);
  if (!band.overflow)
    return [];
  const viewport = Math.min(Math.max(1, Math.floor(viewportRows)), contentRows);
  const thumb = Math.min(viewport, Math.max(1, Math.floor(viewport * viewport / contentRows)));
  const travel = viewport - thumb;
  const top = travel === 0 ? 0 : Math.round(band.offset / band.max * travel);
  const cells = [];
  for (let row = 0;row < viewport; row += 1)
    cells.push(row >= top && row < top + thumb ? DAG_CHROME.barFull : DAG_CHROME.barEmpty);
  return cells;
}
function gutterCellsX(colOffset, contentCols, viewportCols) {
  const viewport = Math.max(1, Math.floor(Number.isFinite(viewportCols) ? viewportCols : 1));
  const band = clampScroll(colOffset, contentCols, viewport);
  if (!band.overflow)
    return "";
  const span = Math.min(viewport, Math.max(1, Math.floor(Number.isFinite(contentCols) ? contentCols : 1)));
  const thumb = Math.min(span, Math.max(1, Math.floor(span * span / Math.max(1, Math.floor(contentCols)))));
  const travel = span - thumb;
  const left = travel === 0 ? 0 : Math.round(band.offset / band.max * travel);
  let rail = "";
  for (let col = 0;col < span; col += 1)
    rail += col >= left && col < left + thumb ? DAG_CHROME.barFull : DAG_CHROME.barEmpty;
  return rail;
}
function panelScrollGesture(event) {
  if (event === null || event === undefined || typeof event !== "object")
    return;
  const raw = event;
  const flags = raw.key !== null && raw.key !== undefined && typeof raw.key === "object" ? raw.key : {};
  const input = typeof raw.input === "string" ? raw.input : "";
  const ctrl = flags.ctrl === true;
  const shift = flags.shift === true;
  if (flags.pageUp === true || input === "\x1B[5~")
    return shift ? "colPageUp" : "pageUp";
  if (flags.pageDown === true || input === "\x1B[6~")
    return shift ? "colPageDown" : "pageDown";
  if (flags.home === true || ctrl && input === "a")
    return "top";
  if (flags.end === true || ctrl && input === "e")
    return "bottom";
  if (!shift)
    return;
  if (flags.upArrow === true || input === "K")
    return "colUp";
  if (flags.downArrow === true || input === "J")
    return "colDown";
  if (flags.leftArrow === true || input === "H")
    return "colLeft";
  if (flags.rightArrow === true || input === "L")
    return "colRight";
  return;
}
function panelScrollKey(event) {
  const gesture = panelScrollGesture(event);
  if (gesture === "top" || gesture === "bottom" || gesture === "pageUp" || gesture === "pageDown")
    return gesture;
  return;
}
function usePanelViewport(kit, read, initialOffset = 0) {
  const live = kit.React.useRef(initialOffset);
  const liveCol = kit.React.useRef(0);
  const cell = kit.React.useState(0);
  const set2 = cell[1];
  const tick = kit.React.useRef(0);
  const facts = kit.React.useRef({ contentRows: 1, viewportRows: 1 });
  const rowDrag = kit.React.useRef(undefined);
  const colDrag = kit.React.useRef(undefined);
  const measured = read();
  if (facts !== null && facts !== undefined)
    facts.current = measured;
  const position = () => typeof live?.current === "number" && Number.isFinite(live.current) ? live.current : initialOffset;
  const colPosition = () => typeof liveCol?.current === "number" && Number.isFinite(liveCol.current) ? liveCol.current : 0;
  const sizes = () => {
    const value = facts?.current;
    const contentRows = typeof value?.contentRows === "number" && Number.isFinite(value.contentRows) ? Math.max(1, Math.floor(value.contentRows)) : 1;
    const viewportRows = typeof value?.viewportRows === "number" && Number.isFinite(value.viewportRows) ? Math.max(1, Math.floor(value.viewportRows)) : 1;
    return { contentRows, viewportRows };
  };
  const band = () => {
    const now = sizes();
    return clampScroll(position(), now.contentRows, now.viewportRows);
  };
  const colBand = () => {
    const value = facts?.current;
    const contentCols = typeof value?.contentCols === "number" && Number.isFinite(value.contentCols) ? Math.max(1, Math.floor(value.contentCols)) : 1;
    const viewportCols = typeof value?.viewportCols === "number" && Number.isFinite(value.viewportCols) ? Math.max(1, Math.floor(value.viewportCols)) : 1;
    if (value?.contentCols === undefined || value?.viewportCols === undefined)
      return { offset: 0, max: 0, overflow: false };
    return clampScroll(colPosition(), contentCols, viewportCols);
  };
  const commit = (next) => {
    const now = sizes();
    const clamped = clampScroll(next, now.contentRows, now.viewportRows).offset;
    if (live !== null && live !== undefined)
      live.current = clamped;
    tick.current += 1;
    set2(tick.current);
  };
  const commitCol = (next) => {
    const clamped = colBand();
    const wanted = Math.floor(Number.isFinite(next) ? next : 0);
    const target = Math.min(clamped.max, Math.max(0, wanted));
    if (liveCol !== null && liveCol !== undefined)
      liveCol.current = target;
    tick.current += 1;
    set2(tick.current);
  };
  const handle = {
    get contentRows() {
      return sizes().contentRows;
    },
    get viewportRows() {
      return sizes().viewportRows;
    },
    get offset() {
      return band().offset;
    },
    get max() {
      return band().max;
    },
    get overflow() {
      return band().overflow;
    },
    scrollTo: (next) => {
      commit(next);
    },
    scrollBy: (delta) => {
      commit(position() + delta);
    },
    get colOffset() {
      return colBand().offset;
    },
    get colMax() {
      return colBand().max;
    },
    get colOverflow() {
      return colBand().overflow;
    },
    scrollToCol: (next) => {
      commitCol(next);
    },
    scrollColBy: (delta) => {
      commitCol(colPosition() + delta);
    },
    onWheel: (event) => {
      const now = sizes();
      commit(scrollByWheel(event, position(), now.contentRows, now.viewportRows));
    },
    onWheelX: (event) => {
      const value = facts?.current;
      if (value?.contentCols === undefined || value?.viewportCols === undefined)
        return;
      commitCol(scrollByWheelX(event, colPosition(), value.contentCols, value.viewportCols));
    },
    railDrag: (axis, phase, cell2, travel) => {
      const anchorRef = axis === "row" ? rowDrag : colDrag;
      const liveBand = axis === "row" ? band() : colBand();
      const at = Math.floor(Number.isFinite(cell2) ? cell2 : 0);
      if (phase === "start") {
        anchorRef.current = { cell: at, offset: liveBand.offset };
        return;
      }
      const anchor = anchorRef.current;
      if (anchor === undefined) {
        if (axis === "row")
          commit(railOffset(at, travel, liveBand.max));
        else
          commitCol(railOffset(at, travel, liveBand.max));
        return;
      }
      const moved = travel <= 0 ? 0 : Math.round((at - anchor.cell) / travel * liveBand.max);
      if (axis === "row")
        commit(anchor.offset + moved);
      else
        commitCol(anchor.offset + moved);
      if (phase === "end")
        anchorRef.current = undefined;
    },
    sync() {
      return handle;
    }
  };
  return handle;
}
function localCell(event, axis) {
  const raw = event === null || event === undefined ? undefined : event[axis === "row" ? "localRow" : "localCol"];
  return typeof raw === "number" && Number.isFinite(raw) ? Math.floor(raw) : 0;
}
function localStartCell(event, axis) {
  const at = localCell(event, axis);
  if (event === null || event === undefined || typeof event !== "object")
    return at;
  const raw = event;
  const now = raw[axis === "row" ? "row" : "col"];
  const origin = raw[axis === "row" ? "startRow" : "startCol"];
  if (typeof now !== "number" || !Number.isFinite(now) || typeof origin !== "number" || !Number.isFinite(origin))
    return at;
  return Math.floor(at + (origin - now));
}
function railTravel(extent, max) {
  const cells = Math.max(1, Math.floor(Number.isFinite(extent) ? extent : 1));
  const span = Math.max(0, Math.floor(Number.isFinite(max) ? max : 0));
  const content = cells + span;
  const thumb = Math.min(cells, Math.max(1, Math.floor(cells * cells / content)));
  return cells - thumb;
}
function railOffset(position, travel, max) {
  const span = Math.max(0, Math.floor(Number.isFinite(max) ? max : 0));
  if (span === 0)
    return 0;
  const cell = Math.floor(Number.isFinite(position) ? position : 0);
  if (cell <= 0)
    return 0;
  if (cell >= travel)
    return span;
  return Math.round(cell / travel * span);
}
function viewportGutter(kit, viewport, onTrackClick) {
  return gutterElement(kit, viewport, onTrackClick, false);
}
function gutterElement(kit, viewport, onTrackClick, clickToJump) {
  const cells = gutterCells(viewport.offset, viewport.contentRows, viewport.viewportRows);
  if (cells.length === 0)
    return;
  const rows = cells.map((cell, at) => kit.React.createElement(kit.ui.Text, { key: `g${at}`, color: cell === DAG_CHROME.barFull ? toneColor("chain") : toneColor("dim") }, cell));
  const travel = railTravel(viewport.viewportRows, viewport.max);
  const scrub = (phase) => (event) => {
    const row = localCell(event, "row");
    if (onTrackClick !== undefined) {
      onTrackClick(row);
      return;
    }
    viewport.railDrag("row", phase, phase === "start" ? localStartCell(event, "row") : row, travel);
  };
  const dragging = { onDragStart: scrub("start"), onDragMove: scrub("move"), onDragEnd: scrub("end") };
  if (onTrackClick !== undefined) {
    return kit.React.createElement(kit.ui.Box, {
      key: "gutter",
      flexDirection: "column",
      width: 1,
      onClick: (event) => {
        const row = typeof event?.localRow === "number" ? Math.floor(event.localRow) : 0;
        onTrackClick(row);
      },
      ...dragging
    }, ...rows);
  }
  if (clickToJump) {
    return kit.React.createElement(kit.ui.Box, {
      key: "gutter",
      flexDirection: "column",
      width: 1,
      ...dragging,
      onClick: (event) => {
        viewport.scrollTo(railOffset(localCell(event, "row"), travel, viewport.max));
      }
    }, ...rows);
  }
  return kit.React.createElement(kit.ui.Box, { key: "gutter", flexDirection: "column", width: 1, ...dragging }, ...rows);
}
function viewportRail(kit, viewport, cols) {
  if (!viewport.colOverflow)
    return;
  const extent = Math.max(1, Math.floor(Number.isFinite(cols) ? cols : 1));
  const contentCols = extent + viewport.colMax;
  const cells = gutterCellsX(viewport.colOffset, contentCols, extent);
  if (cells === "")
    return;
  const travel = railTravel(extent, viewport.colMax);
  const scrub = (phase) => (event) => {
    const col = localCell(event, "col");
    viewport.railDrag("col", phase, phase === "start" ? localStartCell(event, "col") : col, travel);
  };
  const row = textRow(kit, cells, { key: "hrail", tone: "edge", maxCells: extent });
  return kit.React.createElement(kit.ui.Box, { key: "hrail-track", flexDirection: "row", onDragStart: scrub("start"), onDragMove: scrub("move"), onDragEnd: scrub("end") }, row);
}
function viewportTrack(kit, viewport, axis, options = {}) {
  if (axis === "col")
    return viewportRail(kit, viewport, options.cols ?? viewport.viewportRows);
  return gutterElement(kit, viewport, undefined, true);
}
function panelViewportBody(kit, children, viewport, reserveGutter = true, rowWrapper) {
  const visible = children.slice(viewport.offset, viewport.offset + viewport.viewportRows);
  const rows = (rowWrapper === undefined ? undefined : rowWrapper(kit, visible)) ?? undefined;
  const drawn = rowWrapper === undefined ? [...visible] : [rows];
  if (!reserveGutter)
    return drawn;
  const rail = viewportGutter(kit, viewport);
  if (rail === undefined)
    return drawn;
  return [kit.React.createElement(kit.ui.Box, { key: "window", flexDirection: "row" }, kit.React.createElement(kit.ui.Box, { key: "rows", flexDirection: "column" }, ...drawn), rail)];
}
function usePanelKeys(kit, host, active, listener) {
  const handlerRef = kit.React.useRef(listener);
  if (handlerRef !== null && handlerRef !== undefined)
    handlerRef.current = listener;
  kit.React.useEffect(() => {
    if (!active || host === null || host === undefined)
      return;
    const api = host;
    if (typeof api.onKey !== "function")
      return;
    try {
      const dispose = api.onKey((event) => {
        try {
          const live = handlerRef.current;
          if (typeof live === "function")
            live(event);
        } catch {}
      });
      return () => {
        if (typeof dispose === "function")
          dispose();
      };
    } catch {
      return;
    }
  }, [active, host]);
}
function usePanelTick(kit, intervalMs, enabled = true) {
  const tick = kit.React.useState(0);
  const set2 = tick[1];
  kit.React.useEffect(() => {
    if (!enabled)
      return;
    try {
      const timer = setInterval(() => {
        set2(Date.now());
      }, intervalMs);
      return () => {
        try {
          clearInterval(timer);
        } catch {}
      };
    } catch {
      return;
    }
  }, [enabled, intervalMs]);
}
function useTeamFeed(React, feed, onNotify, sessionId, cwd) {
  const tick = React.useState(0);
  const set2 = tick[1];
  const latest = typeof React.useRef === "function" ? React.useRef(onNotify) : undefined;
  if (latest !== undefined && latest !== null)
    latest.current = onNotify;
  let subscribe;
  try {
    subscribe = feed?.(sessionId, cwd);
  } catch {
    subscribe = undefined;
  }
  React.useEffect(() => {
    if (typeof subscribe !== "function")
      return;
    try {
      const dispose = subscribe(() => {
        try {
          set2((previous) => previous + 1);
        } catch {}
        try {
          const notify = latest === undefined || latest === null ? onNotify : latest.current;
          if (typeof notify === "function")
            notify();
        } catch {}
      });
      return () => {
        try {
          if (typeof dispose === "function")
            dispose();
        } catch {}
      };
    } catch {
      return;
    }
  }, [subscribe]);
}
function panelKeysArmed(focused, visible, host) {
  if (focused !== true || visible !== true)
    return false;
  if (host === null || host === undefined)
    return false;
  return typeof host.onKey === "function";
}
function panelKeyEvent(event) {
  if (event === null || event === undefined || typeof event !== "object")
    return;
  const raw = event;
  const input = typeof raw.input === "string" ? raw.input : "";
  return {
    input,
    ...raw.key !== null && raw.key !== undefined && typeof raw.key === "object" ? { key: raw.key } : {},
    ...typeof raw.preventDefault === "function" ? { preventDefault: () => raw.preventDefault.call(raw) } : {}
  };
}
function runningGlyph(phase) {
  const frames = DAG_ANIM.runningFrames;
  if (frames.length === 0)
    return DAG_TONE_GLYPH.running ?? "◐";
  const index = (Math.floor(phase) % frames.length + frames.length) % frames.length;
  return frames[index] ?? DAG_TONE_GLYPH.running ?? "◐";
}
function visualGlyph(visual) {
  return DAG_TONE_GLYPH[visual] ?? "?";
}
function visualTone(visual) {
  return DAG_STATE_TONES.includes(visual) ? visual : "dim";
}
function legendLinesFor(cols, arrowLines) {
  const width = Number.isFinite(cols) ? Math.floor(cols) : 0;
  if (width <= 0)
    return [];
  const out = [];
  const push2 = (line) => {
    if (line !== "")
      out.push(clampCells(stripControl(line), width));
  };
  for (const line of arrowLines)
    push2(line);
  const groups = [];
  for (const state of DAG_STATE_TONES) {
    const glyph = DAG_TONE_GLYPH[state] ?? "?";
    const existing = groups.find((group) => group.glyph === glyph);
    if (existing === undefined)
      groups.push({ glyph, states: [state] });
    else
      existing.states.push(state);
  }
  const entries = groups.map((group) => `${group.glyph} ${group.states.join("/")}`);
  entries.push(`${DAG_GHOST_MARKER} planned`);
  const oneLine = entries.join(" · ");
  if (cellWidth(oneLine) <= width) {
    push2(oneLine);
    return out;
  }
  let current = "";
  for (const entry of entries) {
    const candidate = current === "" ? entry : `${current} · ${entry}`;
    if (cellWidth(candidate) <= width) {
      current = candidate;
      continue;
    }
    push2(current);
    current = entry;
  }
  push2(current);
  return out;
}
function panelFloorColumns(which) {
  if (which === "dag")
    return DAG_PANEL_MIN_COLUMNS;
  if (which === "workmate")
    return WORKMATE_PANEL_MIN_COLUMNS;
  if (which === "watchdog")
    return WATCHDOG_PANEL_MIN_COLUMNS;
  return DAG_PANEL_MIN_COLUMNS;
}
var PANEL_FULLSCREEN_GLYPH = "⤢";
var PANEL_FULLSCREEN_CELLS = 2;
var PANEL_TITLE_ROW_ROWS = 1;
function swallowPointerEvent(event) {
  if (event === null || typeof event !== "object")
    return;
  const stop = event.stopImmediatePropagation;
  if (typeof stop === "function")
    stop.call(event);
}
function usePanelTitleRow(kit, options) {
  const hoverState = kit.React.useState(false);
  const hovered = hoverState[0] === true;
  const setHovered = hoverState[1];
  const title = panelText(options.title, Math.max(1, options.cols - PANEL_FULLSCREEN_CELLS));
  return kit.React.createElement(kit.ui.Box, { key: options.key, flexDirection: "row", justifyContent: "space-between", flexShrink: 0 }, kit.React.createElement(kit.ui.Box, { key: `${options.key}-title`, flexShrink: 1, overflow: "hidden" }, kit.React.createElement(kit.ui.Text, { key: `${options.key}-text`, color: toneColor("dim") }, title)), kit.React.createElement(kit.ui.Box, {
    key: `${options.key}-fullscreen`,
    flexShrink: 0,
    onMouseEnter: () => setHovered(true),
    onMouseLeave: () => setHovered(false),
    ...options.open === undefined ? {} : {
      onClick: (event) => {
        swallowPointerEvent(event);
        options.open?.();
      }
    }
  }, kit.React.createElement(kit.ui.Text, { key: `${options.key}-glyph`, bold: hovered, color: hovered ? toneColor("focus") : toneColor("dim") }, PANEL_FULLSCREEN_GLYPH)));
}

// packages/mpd-tui-plugin/src/subagent-rows.ts
var MERGED_ROW_MAX_CELLS = 4000;
var SUBAGENT_ROW_GRACE_MS = 60000;
var KNOWN_STATUSES = ["starting", "running", "completed", "failed", "cancelled", "unknown"];
var KNOWN_MODES = ["one-shot", "continuable", "unknown"];
var SUBAGENT_GLYPHS = {
  live: "\uD83D\uDFE1",
  unknown: "⚪",
  failed: "\uD83D\uDD34",
  completed: "\uD83D\uDFE2"
};
function subagentRowAge(at, now) {
  if (typeof at !== "number" || !Number.isFinite(at) || at <= 0)
    return "?";
  const delta = Math.max(0, now - at);
  if (delta < 1000)
    return "<1s";
  if (delta < 60000)
    return `${String(Math.floor(delta / 1000))}s`;
  if (delta < 3600000)
    return `${String(Math.floor(delta / 60000))}m`;
  if (delta < 86400000)
    return `${String(Math.floor(delta / 3600000))}h`;
  return `${String(Math.floor(delta / 86400000))}d`;
}
function safeRow(value) {
  const type = typeof value;
  if (type !== "string" && type !== "number" && type !== "boolean")
    return "";
  if (type === "number" && !Number.isFinite(value))
    return "";
  const raw = type === "string" ? value : String(value);
  return clampCells(stripControl(raw), MERGED_ROW_MAX_CELLS);
}
function epochOf(value) {
  if (typeof value !== "number" || !Number.isFinite(value))
    return;
  if (Math.abs(value) > 8640000000000000)
    return;
  return value;
}
function subagentRowView(entry) {
  if (entry === null || typeof entry !== "object")
    return;
  const row = entry;
  const status = typeof row.status === "string" && KNOWN_STATUSES.includes(row.status) ? row.status : "unknown";
  const mode = typeof row.mode === "string" && KNOWN_MODES.includes(row.mode) ? row.mode : "unknown";
  const agentId = typeof row.agentId === "string" && row.agentId !== "" ? row.agentId : undefined;
  const parentSessionId = typeof row.parentSessionId === "string" && row.parentSessionId !== "" ? row.parentSessionId : undefined;
  const startedAt = epochOf(row.startedAt);
  const endedAt = epochOf(row.endedAt ?? row.completedAt);
  return {
    ...agentId === undefined ? {} : { agentId },
    description: safeRow(row.description) || "(no description)",
    mode,
    status,
    ...startedAt === undefined ? {} : { startedAt },
    ...endedAt === undefined ? {} : { endedAt },
    live: status === "running" || status === "starting",
    failed: status === "failed" || status === "cancelled",
    ...parentSessionId === undefined ? {} : { parentSessionId }
  };
}
function subagentRowEntries(source) {
  try {
    const raw = source?.subagents;
    if (!Array.isArray(raw))
      return [];
    const pairs = [];
    for (const entry of raw) {
      const view = subagentRowView(entry);
      if (view !== undefined)
        pairs.push({ view, entry });
    }
    return pairs;
  } catch {
    return [];
  }
}
function glyphOf(row) {
  if (row.live)
    return SUBAGENT_GLYPHS.live;
  if (row.failed)
    return SUBAGENT_GLYPHS.failed;
  if (row.status === "unknown")
    return SUBAGENT_GLYPHS.unknown;
  return SUBAGENT_GLYPHS.completed;
}
function terminalRow(row) {
  if (row.status === "completed" || row.status === "failed" || row.status === "cancelled")
    return true;
  return row.status === "unknown" && row.endedAt !== undefined;
}
function teamVerdict(description, teams) {
  if (teams === undefined || teams.length === 0)
    return "none";
  const wanted = description.trim();
  if (wanted === "")
    return "none";
  let ended = 0;
  let live = false;
  for (const team of teams) {
    const named = team.members.some((name) => name.trim() === wanted);
    if (!named)
      continue;
    if (team.ended)
      ended += 1;
    else
      live = true;
  }
  if (live)
    return "live";
  return ended === 1 ? "ended" : "none";
}
function foreignRow(row, sessionId) {
  if (sessionId === undefined || row.parentSessionId === undefined)
    return false;
  return row.parentSessionId !== sessionId;
}
function subagentRowVisible(view, filter) {
  if (filter === undefined)
    return true;
  if (view.live)
    return true;
  if (foreignRow(view, filter.sessionId))
    return true;
  const team = teamVerdict(view.description, filter.teams);
  if (team === "live")
    return true;
  if (team === "ended")
    return false;
  if (!terminalRow(view))
    return true;
  if (view.endedAt === undefined)
    return false;
  return filter.now - view.endedAt <= SUBAGENT_ROW_GRACE_MS;
}
function filterSubagentEntries(entries, filter) {
  if (filter === undefined)
    return [...entries];
  return entries.filter((pair) => subagentRowVisible(pair.view, filter));
}
function visibleSubagentEntries(source, filter) {
  return filterSubagentEntries(subagentRowEntries(source), filter);
}
function visibleSubagentRows(source, filter) {
  return visibleSubagentEntries(source, filter).map((pair) => pair.view);
}
function subagentRowLine(row, now = Date.now()) {
  const parts = [row.description, row.status];
  if (row.live) {
    if (row.startedAt !== undefined)
      parts.push(`started ${subagentRowAge(row.startedAt, now)}`);
  } else if (row.endedAt !== undefined) {
    parts.push(`ended ${subagentRowAge(row.endedAt, now)}`);
  } else if (row.startedAt !== undefined) {
    parts.push(`started ${subagentRowAge(row.startedAt, now)}`);
  }
  return safeRow(`${glyphOf(row)} ${parts.join(" · ")}`);
}
function subagentSectionOf(rows, now = Date.now()) {
  let live = 0;
  let completed = 0;
  let failed = 0;
  for (const row of rows) {
    if (row.live)
      live += 1;
    if (row.status === "completed")
      completed += 1;
    if (row.failed)
      failed += 1;
  }
  const section = [
    { text: `subagents  ${rows.length} total · ${live} running · ${completed} completed · ${failed} failed`, header: true }
  ];
  if (rows.length === 0) {
    section.push({ text: `${SUBAGENT_GLYPHS.unknown} No subagents in the current session`, dim: true });
    section.push({ text: "  Subagents appear here once the main agent starts Task delegations", dim: true });
    return section;
  }
  section.push({
    text: `${SUBAGENT_GLYPHS.live} ${live} running · ${SUBAGENT_GLYPHS.completed} ${completed} completed · ${SUBAGENT_GLYPHS.failed} ${failed} failed`,
    dim: true
  });
  for (let index = 0;index < rows.length; index += 1) {
    const row = rows[index];
    section.push({ text: subagentRowLine(row, now), rowIndex: index });
  }
  return section;
}
function subagentSectionRows(source, filter) {
  return subagentSectionOf(visibleSubagentRows(source, filter), filter?.now ?? Date.now());
}
function subagentTeamScope(workflow) {
  try {
    const head = workflow?.team;
    if (head === null || typeof head !== "object")
      return;
    const raw = workflow.members;
    if (!Array.isArray(raw))
      return;
    const members = [];
    for (const entry of raw) {
      if (entry === null || typeof entry !== "object")
        continue;
      const name = entry.name;
      if (typeof name === "string" && name.trim() !== "")
        members.push(name);
    }
    if (members.length === 0)
      return;
    return { members, ended: head.phase === "ended" };
  } catch {
    return;
  }
}
function subagentRowFilter(workflow, sessionId, now = Date.now()) {
  const scope = subagentTeamScope(workflow);
  return {
    now,
    ...scope === undefined ? {} : { teams: [scope] },
    ...sessionId === undefined || sessionId === "" ? {} : { sessionId }
  };
}
// packages/mpd-tui-plugin/src/dag-groups.ts
function sameFrame(left, right) {
  return left === right;
}
function buildFrameTree(tasks, groups) {
  const byId = new Map;
  for (const group of groups)
    if (!byId.has(group.id))
      byId.set(group.id, group);
  const taskIds = new Set(tasks.map((task) => task.id));
  const collapsed = [];
  const frameByGroup = new Map;
  const root = { id: null, label: null, parent: null, depth: 0, children: [], childFrames: new Map };
  const frames = new Map([[null, root]]);
  const frameOfTask = new Map;
  const reachable = (id) => {
    const seen = new Set;
    let cursor = id;
    while (cursor !== null) {
      if (seen.has(cursor))
        return false;
      seen.add(cursor);
      const group = byId.get(cursor);
      if (group === undefined)
        return false;
      cursor = group.parentId;
    }
    return true;
  };
  const order = [...byId.values()].map((group) => group.id).sort((left, right) => byId.get(left).depth - byId.get(right).depth || (left < right ? -1 : left > right ? 1 : 0));
  for (const id of order) {
    if (taskIds.has(id) || !reachable(id)) {
      collapsed.push(id);
      continue;
    }
    const group = byId.get(id);
    const parentFrame = group.parentId === null ? root : frames.get(group.parentId) ?? root;
    const frame = { id: group.id, label: group.label, parent: parentFrame, depth: parentFrame.depth + 1, children: [], childFrames: new Map };
    frames.set(group.id, frame);
    frameByGroup.set(group.id, frame);
    parentFrame.children.push({ kind: "group", id: group.id, group, frame });
    parentFrame.childFrames.set(group.id, frame);
  }
  for (const task of tasks) {
    const frame = task.group === undefined ? root : frames.get(task.group);
    const home = frame ?? root;
    home.children.push({ kind: "task", id: task.id });
    frameOfTask.set(task.id, home.id);
  }
  return { root, frames, frameOfTask, collapsed };
}
function anchorOf(endpoint, endpointFrame, drawnFrame) {
  let frame = endpointFrame;
  let id = endpoint;
  let deeper = false;
  while (!sameFrame(frame.id, drawnFrame.id)) {
    if (frame.parent === null)
      return { id, deeper: true };
    id = frame.id;
    frame = frame.parent;
    deeper = true;
  }
  return { id, deeper };
}
function frameEdges(tasks, tree, groups) {
  const frameOf = (id) => {
    const home = tree.frameOfTask.get(id);
    if (home !== undefined)
      return tree.frames.get(home);
    const boxIn = tree.frames.get(id);
    return boxIn === undefined ? undefined : boxIn.parent ?? undefined;
  };
  const merged = new Map;
  for (const task of tasks) {
    const toFrame = frameOf(task.id);
    if (toFrame === undefined)
      continue;
    for (const from2 of task.dependencies ?? []) {
      if (from2 === task.id)
        continue;
      const fromFrame = frameOf(from2);
      if (fromFrame === undefined)
        continue;
      const drawn = drawnFrameOf(fromFrame, toFrame);
      const anchorFrom = anchorOf(from2, fromFrame, drawn);
      const anchorTo = anchorOf(task.id, toFrame, drawn);
      const key = `${drawn.id ?? "\x00root"}\x00${anchorFrom.id}\x00${anchorTo.id}`;
      const held = merged.get(key);
      if (held !== undefined) {
        held.fromDeeper = held.fromDeeper || anchorFrom.deeper;
        held.toDeeper = held.toDeeper || anchorTo.deeper;
        continue;
      }
      merged.set(key, { frame: drawn.id, from: anchorFrom.id, to: anchorTo.id, fromDeeper: anchorFrom.deeper, toDeeper: anchorTo.deeper });
    }
  }
  const byFrame = new Map;
  for (const edge of merged.values()) {
    const list = byFrame.get(edge.frame) ?? [];
    list.push(edge);
    byFrame.set(edge.frame, list);
  }
  return byFrame;
}
function drawnFrameOf(left, right) {
  const chain = new Set;
  for (let cursor = left;cursor !== null; cursor = cursor.parent)
    chain.add(cursor.id);
  for (let cursor = right;cursor !== null; cursor = cursor.parent)
    if (chain.has(cursor.id))
      return cursor;
  return left;
}
function rankFrame(frame, edges, servedColumns) {
  const ids = frame.children.map((child) => child.id);
  const served = servedColumns !== undefined && ids.every((id) => servedColumns.has(id));
  const rankOf = new Map;
  if (served) {
    for (const id of ids)
      rankOf.set(id, Math.max(0, Math.floor(servedColumns.get(id))));
  } else {
    const blockers = new Map;
    const known = new Set(ids);
    for (const edge of edges) {
      if (!known.has(edge.from) || !known.has(edge.to))
        continue;
      const list = blockers.get(edge.to) ?? [];
      list.push(edge.from);
      blockers.set(edge.to, list);
    }
    const plan = rankPlan(ids.map((id) => ({ id, depth: 0, dependencies: blockers.get(id) ?? [] })));
    for (const id of ids)
      rankOf.set(id, plan.rankOf.get(id) ?? 0);
  }
  const count = ids.reduce((max, id) => Math.max(max, (rankOf.get(id) ?? 0) + 1), 0);
  const columns = Array.from({ length: count }, () => []);
  for (const child of frame.children)
    columns[rankOf.get(child.id) ?? 0].push(child);
  return { columns, rankOf };
}
var GROUP_COLUMN_GAP = 3;
var GROUP_BAND_ROWS = 4;
var GROUP_BORDER = 1;
function drawnColumns(columns) {
  return columns.filter((column) => column.length > 0);
}
function drawnRankOf(columns) {
  const used = drawnColumns(columns);
  const rankOf = new Map;
  used.forEach((column, index) => {
    for (const child of column)
      rankOf.set(child.id, index);
  });
  return { rankOf, count: used.length };
}
function measureFrame(columns, sizes, longEdges, bordered) {
  const used = drawnColumns(columns);
  const widest = used.reduce((max, column) => {
    let width = 0;
    column.forEach((child, index) => {
      width += (sizes.get(child.id)?.width ?? 0) + (index === 0 ? 0 : GROUP_COLUMN_GAP);
    });
    return Math.max(max, width);
  }, 0);
  const height = used.reduce((sum, column, index) => {
    const tallest = column.reduce((tall, child) => Math.max(tall, sizes.get(child.id)?.height ?? 0), 0);
    return sum + tallest + (index === 0 ? 0 : GROUP_BAND_ROWS);
  }, 0);
  const innerWidth = widest + Math.max(0, longEdges);
  const pad = bordered ? GROUP_BORDER : 0;
  return { width: innerWidth + pad * 2, height: height + pad * 2, innerWidth, innerHeight: height };
}

// packages/mpd-tui-plugin/src/graph.ts
var GRAPH_THEME = Object.freeze({
  completed: "success",
  running: "activity",
  failed: "error",
  blocked: "warning",
  cancelled: "inactive",
  open: "subtle",
  focus: "accentShimmer",
  dim: "inactive",
  edge: "promptBorder",
  chain: "accent",
  blank: "text"
});
var GLYPH = DAG_TONE_GLYPH;
var ARROW_DOWN = DAG_CHARS.arrowDown;
var ARROW_RIGHT = DAG_CHARS.arrowRight;
var FOCUS_MARKER = DAG_CHARS.focusMarker;
var GHOST_MARKER = DAG_GHOST_MARKER;
var CONSULT_MARKER = DAG_CONSULT_MARKER;
var LEGEND_ENTRY = Object.freeze([
  `${ARROW_DOWN}/${ARROW_RIGHT} blocker above → dependent below · ${FOCUS_MARKER} focus lights its chain`,
  `${ARROW_DOWN}/${ARROW_RIGHT} blocker → dependent · ${FOCUS_MARKER} focus`,
  `${ARROW_DOWN}/${ARROW_RIGHT} arrow · ${FOCUS_MARKER} focus`,
  `${ARROW_DOWN}/${ARROW_RIGHT} arrow`
]);
var MIN_LEGEND_COLS = 8;
function legendLines(cols) {
  const width = Number.isFinite(cols) ? Math.floor(cols) : 0;
  if (width < MIN_LEGEND_COLS)
    return [];
  const wording = LEGEND_ENTRY.find((variant) => cellWidth(variant) <= width);
  return wording === undefined ? [] : [clampCells(wording, width)];
}
var NATURAL_RAIL_FALLBACK_COLS = 80;
var NODE_GAP = 3;
var NATURAL_MAX_NODE_WIDTH = 64;
var NATURAL_MIN_NODE_WIDTH = 10;
function boxesFitWidth(view, cols) {
  const cells = Number.isFinite(cols) ? Math.floor(cols) : 0;
  if (view.width <= cells)
    return true;
  const nodeWidth = view.hits.length === 0 ? 0 : view.hits[0].colEnd - view.hits[0].col + 1;
  return 2 * nodeWidth + NODE_GAP <= cells;
}
var UP = 1;
var DOWN = 2;
var LEFT = 4;
var RIGHT = 8;
var JUNCTION = Object.freeze({
  0: " ",
  [UP]: DAG_CHARS.vertical,
  [DOWN]: DAG_CHARS.vertical,
  [UP | DOWN]: DAG_CHARS.vertical,
  [LEFT]: DAG_CHARS.horizontal,
  [RIGHT]: DAG_CHARS.horizontal,
  [LEFT | RIGHT]: DAG_CHARS.horizontal,
  [DOWN | RIGHT]: DAG_CHARS.cornerDownRight,
  [DOWN | LEFT]: DAG_CHARS.cornerDownLeft,
  [UP | RIGHT]: DAG_CHARS.cornerUpRight,
  [UP | LEFT]: DAG_CHARS.cornerUpLeft,
  [UP | DOWN | RIGHT]: DAG_CHARS.teeRight,
  [UP | DOWN | LEFT]: DAG_CHARS.teeLeft,
  [UP | LEFT | RIGHT]: DAG_CHARS.teeUp,
  [DOWN | LEFT | RIGHT]: DAG_CHARS.teeDown,
  [UP | DOWN | LEFT | RIGHT]: DAG_CHARS.cross
});
function clampSpans(spans, cols) {
  const kept = [];
  let used = 0;
  for (const span of spans) {
    if (used >= cols)
      break;
    const room = cols - used;
    if (cellWidth(span.text) <= room) {
      kept.push(span);
      used += cellWidth(span.text);
      continue;
    }
    kept.push({ text: clampCells(span.text, room), tone: span.tone });
    used = cols;
  }
  return kept;
}
function sliceSpans(spans, offset, cols) {
  const width = Math.floor(Number.isFinite(cols) ? cols : 0);
  if (width <= 0)
    return [];
  const from2 = Math.max(0, Math.floor(Number.isFinite(offset) ? offset : 0));
  const kept = [];
  let cursor = 0;
  let used = 0;
  for (const span of spans) {
    if (used >= width)
      break;
    const celly = cellWidth(span.text);
    const enter = Math.max(from2, cursor);
    const skip = enter - cursor;
    if (skip >= celly) {
      cursor += celly;
      continue;
    }
    const cut = sliceCells(span.text, skip, Math.min(celly - skip, width - used));
    if (cut !== "")
      kept.push({ text: cut, tone: span.tone });
    used += cellWidth(cut);
    cursor += celly;
  }
  if (used < width)
    kept.push({ text: " ".repeat(width - used), tone: "blank" });
  return kept;
}
function labelOf(task, focus) {
  const marker = task.id === focus ? FOCUS_MARKER : task.consult !== undefined ? CONSULT_MARKER : task.visual === "planned" ? GHOST_MARKER : GLYPH[task.visual] ?? "?";
  return `${marker} ${task.id}`;
}
function widestLabelCells(tasks, focus) {
  let widest = 0;
  for (const task of tasks)
    widest = Math.max(widest, cellWidth(labelOf(task, focus)));
  return widest;
}
function toneOf(task, focus, chain) {
  if (task.id === focus)
    return "focus";
  if (chain === undefined) {
    const visual = task.visual;
    return visual === "completed" || visual === "running" || visual === "failed" || visual === "blocked" || visual === "cancelled" ? visual : "open";
  }
  return chain.has(task.id) ? toneOf(task, undefined, undefined) : "dim";
}
function edgeToneOf(from2, to, focus, chain) {
  if (focus === undefined)
    return "edge";
  const lit = (id) => id === focus || chain?.has(id) === true;
  return lit(from2) && lit(to) ? "chain" : "edge";
}
function arrowToneOf(child, focus, chain, entryTone) {
  if (focus === undefined)
    return entryTone;
  return child.id === focus || chain?.has(child.id) === true ? entryTone : "edge";
}
function dependencyChain(tasks, id) {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const seen = new Set;
  const stack = [...byId.get(id)?.dependencies ?? []];
  while (stack.length > 0) {
    const current = stack.pop();
    if (seen.has(current) || !byId.has(current))
      continue;
    seen.add(current);
    for (const next of byId.get(current)?.dependencies ?? [])
      if (!seen.has(next))
        stack.push(next);
  }
  return seen;
}
function layoutBoxesNatural(tasks, focus, budget, servedRanks, groups) {
  const plan = rankPlan(tasks, servedRanks);
  const ranks = plan.ranks;
  const widest = ranks.reduce((max, rank) => Math.max(max, rank.length), 1);
  const label = widestLabelCells(tasks, focus);
  const nodeWidth = Math.max(NATURAL_MIN_NODE_WIDTH, Math.min(NATURAL_MAX_NODE_WIDTH, label + 4));
  if (tasks.length === 0) {
    const empty = { lines: [], hits: [], width: 0, mode: "boxes", cycles: [], chain: [], ranksDerived: plan.derived, unresolved: plan.unresolved, boxRows: 3 };
    if (focus !== undefined)
      empty.focus = focus;
    return empty;
  }
  if (groups !== undefined && groups.length > 0) {
    const nested = drawGroupedBoxes(tasks, groups, focus, nodeWidth, servedRanks, label, plan);
    if (nested !== undefined)
      return nested;
  }
  const flat = drawBoxes(tasks, ranks, widest, nodeWidth, 3, focus, plan, label);
  if (groups !== undefined && groups.length > 0) {
    const refused = buildFrameTree(tasks, groups);
    if (refused.collapsed.length > 0)
      flat.collapsedGroups = [...refused.collapsed].sort();
  }
  return flat;
}
function createCellCanvas(width) {
  const mask = [];
  const text = [];
  const tone = [];
  const wide = [];
  const order = ["blank", "dim", "edge", "open", "cancelled", "blocked", "chain", "running", "completed", "failed", "focus"];
  const toneAt = (row, col) => tone[row]?.[col] ?? undefined;
  const grow = (row) => {
    while (mask.length <= row) {
      mask.push(new Array(width).fill(0));
      text.push(new Array(width).fill(null));
      tone.push(new Array(width).fill(null));
      wide.push(new Array(width).fill(false));
    }
  };
  const link = (row, col, dir, at) => {
    if (col < 0 || col >= width || row < 0)
      return;
    grow(row);
    if (wide[row][col])
      return;
    mask[row][col] |= dir;
    const current = toneAt(row, col);
    if (current === undefined || order.indexOf(at) > order.indexOf(current))
      tone[row][col] = at;
  };
  const label = (row, col, char, at) => {
    if (col < 0 || col >= width)
      return;
    grow(row);
    if (wide[row][col])
      return;
    text[row][col] = char;
    tone[row][col] = at;
    for (let step = 1;step < cellWidth(char); step++) {
      const over = col + step;
      if (over >= width)
        break;
      text[row][over] = null;
      mask[row][over] = 0;
      tone[row][over] = at;
      wide[row][over] = true;
    }
  };
  const run = (fromRow, fromCol, toRow, toCol, at) => {
    const steps = Math.max(Math.abs(toRow - fromRow), Math.abs(toCol - fromCol));
    const stepRow = Math.sign(toRow - fromRow);
    const stepCol = Math.sign(toCol - fromCol);
    for (let step = 0;step <= steps; step += 1) {
      const row = fromRow + stepRow * step;
      const col = fromCol + stepCol * step;
      const ahead = step === steps ? 0 : stepRow < 0 ? UP : stepRow > 0 ? DOWN : stepCol < 0 ? LEFT : RIGHT;
      const behind = step === 0 ? 0 : stepRow < 0 ? DOWN : stepRow > 0 ? UP : stepCol < 0 ? RIGHT : LEFT;
      link(row, col, ahead | behind, at);
    }
  };
  const lines = () => {
    const out = [];
    for (let row = 0;row < mask.length; row++) {
      const cells = [];
      let accumulated = null;
      for (let col = 0;col < width; col++) {
        const char = wide[row][col] ? "" : text[row][col] ?? JUNCTION[mask[row][col]] ?? " ";
        const at = toneAt(row, col) ?? "blank";
        if (accumulated !== null && accumulated.tone === at)
          accumulated.text += char;
        else {
          accumulated = { text: char, tone: at };
          cells.push(accumulated);
        }
      }
      while (cells.length > 0 && (cells[cells.length - 1].text ?? "").trim() === "")
        cells.pop();
      out.push(clampSpans(cells, width));
    }
    while (out.length > 0 && out[out.length - 1].every((span) => span.text.trim() === ""))
      out.pop();
    return out;
  };
  return { link, label, run, lines };
}
function drawBoxes(tasks, ranks, widest, nodeWidth, form, focus, plan, widestLabel) {
  const chain = focus === undefined ? undefined : dependencyChain(tasks, focus);
  const padTop = form === 5 ? 1 : 0;
  const labelCells = nodeWidth - 2;
  const contentRow = padTop + 1;
  const bottomRow = form === 5 ? 4 : 2;
  const RANK_STRIDE = bottomRow + 4;
  const drawn = ranks.filter((rank) => rank.length > 0);
  const column = new Map;
  for (const rank of drawn) {
    const ordered = rank.map((task, index) => {
      const parents = task.dependencies.filter((id) => column.has(id)).map((id) => column.get(id));
      return { task, index, key: parents.length === 0 ? Number.MAX_SAFE_INTEGER : parents.reduce((sum, at) => sum + at, 0) / parents.length };
    }).sort((left, right) => left.key - right.key || left.index - right.index);
    ordered.forEach((entry, index) => column.set(entry.task.id, index * (nodeWidth + NODE_GAP)));
  }
  const rankOf = new Map;
  drawn.forEach((rank, index) => {
    for (const task of rank)
      rankOf.set(task.id, index);
  });
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const centreOf = (id) => (column.get(id) ?? 0) + Math.floor((nodeWidth - 1) / 2);
  const covered = drawn.map((rank) => {
    const cells = new Set;
    for (const task of rank) {
      const left = column.get(task.id) ?? 0;
      for (let col = left;col < left + nodeWidth; col++)
        cells.add(col);
    }
    return cells;
  });
  const boxCovers = (rank, col) => covered[rank].has(col);
  const edges = [];
  for (const task of tasks) {
    const toRank = rankOf.get(task.id);
    if (toRank === undefined)
      continue;
    for (const id of task.dependencies) {
      const fromRank = rankOf.get(id);
      if (fromRank === undefined || fromRank >= toRank)
        continue;
      edges.push({ from: id, to: task.id, fromRank, toRank });
    }
  }
  const lanes = [];
  const laneRows = new Map;
  const baseWidth = widest * (nodeWidth + NODE_GAP) - NODE_GAP;
  let extraLanes = 0;
  for (const edge of edges) {
    if (edge.toRank === edge.fromRank + 1)
      continue;
    const leaveRow = edge.fromRank * RANK_STRIDE + bottomRow + 2;
    const enterRow = edge.toRank * RANK_STRIDE - 2;
    const fromCentre = centreOf(edge.from);
    const toCentre = centreOf(edge.to);
    const middle = (fromCentre + toCentre) / 2;
    let best = -1;
    let bestCost = Number.POSITIVE_INFINITY;
    for (let col = 0;col <= baseWidth + extraLanes; col += 1) {
      let clear = true;
      for (let rank = edge.fromRank + 1;rank < edge.toRank && clear; rank += 1)
        clear = !boxCovers(rank, col);
      if (!clear)
        continue;
      const taken = laneRows.get(col);
      let free = true;
      for (let row = leaveRow;row <= enterRow && free; row += 1)
        free = taken?.has(row) !== true;
      if (!free)
        continue;
      const cost = Math.abs(col - middle);
      if (cost < bestCost) {
        best = col;
        bestCost = cost;
      }
    }
    if (best < 0) {
      best = baseWidth + extraLanes;
      extraLanes += 1;
    } else if (best >= baseWidth + extraLanes) {
      extraLanes = best - baseWidth + 1;
    }
    const claimed = laneRows.get(best) ?? new Set;
    for (let row = leaveRow;row <= enterRow; row += 1)
      claimed.add(row);
    laneRows.set(best, claimed);
    lanes.push({ ...edge, lane: best });
  }
  const width = baseWidth + extraLanes;
  const canvas = createCellCanvas(width);
  const { link, label, run } = canvas;
  const hits = [];
  for (let rank = 0;rank < drawn.length; rank++) {
    const top = rank * RANK_STRIDE;
    for (const task of drawn[rank]) {
      const left = column.get(task.id) ?? 0;
      const right = left + nodeWidth - 1;
      const at = toneOf(task, focus, chain);
      for (let col = left + 1;col < right; col++)
        link(top, col, LEFT | RIGHT, at);
      link(top, left, RIGHT | DOWN, at);
      link(top, right, LEFT | DOWN, at);
      for (let row = top + 1;row < top + bottomRow; row++) {
        link(row, left, UP | DOWN, at);
        link(row, right, UP | DOWN, at);
      }
      for (let col = left + 1;col < right; col++)
        link(top + bottomRow, col, LEFT | RIGHT, at);
      link(top + bottomRow, left, RIGHT | UP, at);
      link(top + bottomRow, right, LEFT | UP, at);
      const body = labelOf(task, focus);
      let cursor = left + 1;
      for (const char of clampCells(stripControl(" " + body), labelCells)) {
        label(top + contentRow, cursor, char, at);
        cursor += cellWidth(char);
      }
      if (edges.some((candidate) => candidate.from === task.id && candidate.fromRank === rank))
        link(top + bottomRow, centreOf(task.id), DOWN, at);
      hits.push({ taskId: task.id, row: top, rowEnd: top + bottomRow, col: left, colEnd: right });
    }
    if (rank + 1 >= drawn.length)
      break;
    const stubTop = top + bottomRow + 1, bus = top + bottomRow + 2, stubBottom = top + bottomRow + 3;
    const childTop = top + RANK_STRIDE;
    for (const child of drawn[rank + 1]) {
      const parents = child.dependencies.filter((id) => drawn[rank].some((parent) => parent.id === id));
      if (parents.length === 0)
        continue;
      const centre = centreOf(child.id);
      const entryTone = toneOf(child, focus, chain);
      link(childTop, centre, UP, entryTone);
      label(stubBottom, centre, ARROW_DOWN, arrowToneOf(child, focus, chain, entryTone));
      for (const id of parents) {
        const from2 = centreOf(id);
        const edgeTone = edgeToneOf(id, child.id, focus, chain);
        link(stubTop, from2, UP | DOWN, edgeTone);
        if (from2 === centre) {
          link(bus, from2, UP | DOWN, edgeTone);
          continue;
        }
        link(bus, from2, UP, edgeTone);
        link(bus, centre, DOWN, edgeTone);
        for (let col = Math.min(from2, centre) + 1;col < Math.max(from2, centre); col++)
          link(bus, col, LEFT | RIGHT, edgeTone);
        link(bus, Math.min(from2, centre), RIGHT, edgeTone);
        link(bus, Math.max(from2, centre), LEFT, edgeTone);
      }
    }
  }
  for (const edge of lanes) {
    const exitRow = edge.fromRank * RANK_STRIDE + bottomRow;
    const leaveRow = exitRow + 2;
    const enterRow = edge.toRank * RANK_STRIDE - 2;
    const arrowRow = edge.toRank * RANK_STRIDE - 1;
    const childTop = edge.toRank * RANK_STRIDE;
    const from2 = centreOf(edge.from);
    const to = centreOf(edge.to);
    const at = edgeToneOf(edge.from, edge.to, focus, chain);
    const child = byId.get(edge.to);
    const entryTone = toneOf(child, focus, chain);
    const points = [
      [exitRow, from2],
      [leaveRow, from2],
      [leaveRow, edge.lane],
      [enterRow, edge.lane],
      [enterRow, to],
      [arrowRow, to]
    ];
    for (let index = 1;index < points.length; index += 1) {
      const [fromRow, fromPoint] = points[index - 1];
      const [toRow, toPoint] = points[index];
      run(fromRow, fromPoint, toRow, toPoint, at);
    }
    link(childTop, to, UP, entryTone);
    label(arrowRow, to, ARROW_DOWN, arrowToneOf(child, focus, chain, entryTone));
  }
  const lines = canvas.lines();
  const chainList = chain === undefined ? [] : [...chain].sort();
  const view = { lines, hits, width, mode: "boxes", cycles: cycleIds(tasks), chain: chainList, ranksDerived: plan.derived, unresolved: plan.unresolved, boxRows: form };
  if (focus !== undefined)
    view.focus = focus;
  if (widestLabel !== undefined)
    view.labelOverflow = widestLabel > labelCells - 1;
  return view;
}
var TASK_BOX_ROWS = 3;
function boxCentre(rect) {
  return rect.col + Math.floor((rect.colEnd - rect.col) / 2);
}
function drawGroupedBoxes(tasks, groups, focus, nodeWidth, servedRanks, widestLabel, plan) {
  const tree = buildFrameTree(tasks, groups);
  if (tree.frames.size <= 1)
    return;
  const edges = frameEdges(tasks, tree, groups);
  const chain = focus === undefined ? undefined : dependencyChain(tasks, focus);
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const rankCache = new Map;
  const sizeCache = new Map;
  const rects = new Map;
  const groupHits = [];
  const lit = new Set;
  const childOf = new Map;
  const ranksOf = (frame) => {
    const held = rankCache.get(frame.id);
    if (held !== undefined)
      return held;
    const measured = rankFrame(frame, edges.get(frame.id) ?? [], servedRanks);
    rankCache.set(frame.id, measured);
    return measured;
  };
  const sizeOfChild = (child) => {
    if (child.kind === "task")
      return { width: nodeWidth, height: TASK_BOX_ROWS };
    const inner = sizeOf(child.frame);
    return { width: inner.width, height: inner.height };
  };
  function sizeOf(frame) {
    const held = sizeCache.get(frame.id);
    if (held !== undefined)
      return held;
    const columns = ranksOf(frame).columns;
    const childSizes = new Map;
    for (const child of frame.children)
      childSizes.set(child.id, sizeOfChild(child));
    const rankOfBox = drawnRankOf(columns).rankOf;
    const longEdges = (edges.get(frame.id) ?? []).filter((edge) => {
      const from2 = rankOfBox.get(edge.from);
      const to = rankOfBox.get(edge.to);
      return from2 !== undefined && to !== undefined && to > from2 + 1;
    }).length;
    const measured = measureFrame(columns, childSizes, longEdges, frame.id !== null);
    sizeCache.set(frame.id, measured);
    return measured;
  }
  if (focus !== undefined) {
    for (let cursor = tree.frames.get(tree.frameOfTask.get(focus) ?? null) ?? null;cursor !== null; cursor = cursor.parent)
      lit.add(cursor.id);
  }
  const width = sizeOf(tree.root).width;
  const canvas = createCellCanvas(width);
  const { link, label, run } = canvas;
  const frameTone = (frame) => lit.has(frame.id) ? "chain" : "dim";
  function drawTaskBox(task, rect, exits) {
    const at = toneOf(task, focus, chain);
    for (let col = rect.col + 1;col < rect.colEnd; col++)
      link(rect.row, col, LEFT | RIGHT, at);
    link(rect.row, rect.col, RIGHT | DOWN, at);
    link(rect.row, rect.colEnd, LEFT | DOWN, at);
    for (let col = rect.col + 1;col < rect.colEnd; col++)
      link(rect.rowEnd, col, LEFT | RIGHT, at);
    link(rect.rowEnd, rect.col, RIGHT | UP, at);
    link(rect.rowEnd, rect.colEnd, LEFT | UP, at);
    for (let row = rect.row + 1;row < rect.rowEnd; row += 1) {
      link(row, rect.col, UP | DOWN, at);
      link(row, rect.colEnd, UP | DOWN, at);
    }
    let cursor = rect.col + 1;
    for (const char of clampCells(stripControl(" " + labelOf(task, focus)), rect.colEnd - rect.col - 1)) {
      label(rect.row + 1, cursor, char, at);
      cursor += cellWidth(char);
    }
    if (exits)
      link(rect.rowEnd, boxCentre(rect), DOWN, at);
  }
  function drawGroupFrame(groupId, title, rect, frame, exits) {
    const at = frameTone(frame);
    for (let col = rect.col + 1;col < rect.colEnd; col += 1) {
      label(rect.row, col, DAG_GROUP_CHARS.horizontal, at);
      label(rect.rowEnd, col, DAG_GROUP_CHARS.horizontal, at);
    }
    for (let row = rect.row + 1;row < rect.rowEnd; row += 1) {
      label(row, rect.col, DAG_GROUP_CHARS.vertical, at);
      label(row, rect.colEnd, DAG_GROUP_CHARS.vertical, at);
    }
    label(rect.row, rect.col, DAG_GROUP_CHARS.cornerDownRight, at);
    label(rect.row, rect.colEnd, DAG_GROUP_CHARS.cornerDownLeft, at);
    label(rect.rowEnd, rect.col, DAG_GROUP_CHARS.cornerUpRight, at);
    label(rect.rowEnd, rect.colEnd, DAG_GROUP_CHARS.cornerUpLeft, at);
    let cursor = rect.col + 1;
    for (const char of clampCells(stripControl(" " + title + " "), rect.colEnd - rect.col - 1)) {
      label(rect.row, cursor, char, at);
      cursor += cellWidth(char);
    }
    if (exits)
      label(rect.rowEnd, boxCentre(rect), DAG_GROUP_CHARS.portDown, at);
    groupHits.push({ groupId, label: title, depth: frame.depth, row: rect.row, rowEnd: rect.rowEnd, col: rect.col, colEnd: rect.colEnd });
  }
  function drawFrame(frame, originRow, originCol) {
    const size = sizeOf(frame);
    const bordered = frame.id !== null;
    const innerRow = originRow + (bordered ? GROUP_BORDER : 0);
    const innerCol = originCol + (bordered ? GROUP_BORDER : 0);
    const columns = drawnColumns(ranksOf(frame).columns);
    const colTops = [];
    const colBottoms = [];
    const exits = new Set((edges.get(frame.id) ?? []).map((edge) => edge.from));
    let row = innerRow;
    for (const column of columns) {
      colTops.push(row);
      let cursor = innerCol;
      for (const child of column) {
        const childSize = sizeOfChild(child);
        rects.set(child.id, { row, rowEnd: row + childSize.height - 1, col: cursor, colEnd: cursor + childSize.width - 1 });
        childOf.set(child.id, child);
        cursor += childSize.width + GROUP_COLUMN_GAP;
      }
      const tallest = column.reduce((max, child) => Math.max(max, sizeOfChild(child).height), 0);
      colBottoms.push(row + tallest - 1);
      row += tallest + GROUP_BAND_ROWS;
    }
    for (const column of columns) {
      for (const child of column) {
        const rect = rects.get(child.id);
        if (child.kind === "task") {
          drawTaskBox(byId.get(child.id), rect, exits.has(child.id));
        } else {
          drawGroupFrame(child.id, child.group.label, rect, child.frame, exits.has(child.id));
          drawFrame(child.frame, rect.row, rect.col);
        }
      }
    }
    drawFrameEdges(frame, columns, colBottoms, innerCol, innerCol + size.innerWidth - 1);
  }
  function drawFrameEdges(frame, columns, colBottoms, innerLeft, innerRight) {
    const list = edges.get(frame.id) ?? [];
    if (list.length === 0)
      return;
    const rankOfBox = drawnRankOf(columns).rankOf;
    const covered = columns.map((column) => column.map((child) => rects.get(child.id)));
    const laneRows = new Map;
    for (const edge of list) {
      const fromRect = rects.get(edge.from);
      const toRect = rects.get(edge.to);
      if (fromRect === undefined || toRect === undefined)
        continue;
      const fromRank = rankOfBox.get(edge.from);
      const toRank = rankOfBox.get(edge.to);
      if (fromRank === undefined || toRank === undefined || toRank <= fromRank)
        continue;
      const fromCol = boxCentre(fromRect);
      const toCol = boxCentre(toRect);
      const at = edgeToneOf(edge.from, edge.to, focus, chain);
      const exitRow = fromRect.rowEnd;
      const toTop = toRect.row;
      const arrowRow = toTop - 1;
      if (edge.fromDeeper)
        label(exitRow, fromCol, DAG_GROUP_CHARS.crossVertical, at);
      if (toRank === fromRank + 1) {
        const busRow = colBottoms[fromRank] + 2;
        run(exitRow, fromCol, busRow, fromCol, at);
        if (fromCol !== toCol)
          run(busRow, fromCol, busRow, toCol, at);
        run(busRow, toCol, arrowRow - 1, toCol, at);
        link(toTop, toCol, UP, at);
        label(arrowRow, toCol, ARROW_DOWN, at);
        attach(toRect, toCol, edge.to, at);
        continue;
      }
      const leaveRow = colBottoms[fromRank] + 1;
      const enterRow = toTop - 2;
      let best = -1;
      let bestCost = Number.POSITIVE_INFINITY;
      for (let candidate = innerLeft;candidate <= innerRight; candidate += 1) {
        let clear = true;
        for (let column = fromRank + 1;column < toRank && clear; column += 1) {
          for (const rect of covered[column]) {
            if (candidate >= rect.col && candidate <= rect.colEnd) {
              clear = false;
              break;
            }
          }
        }
        if (!clear)
          continue;
        const taken = laneRows.get(candidate);
        let free = true;
        for (let probe = leaveRow;probe <= enterRow && free; probe += 1)
          free = taken?.has(probe) !== true;
        if (!free)
          continue;
        const cost = Math.abs(candidate - (fromCol + toCol) / 2);
        if (cost < bestCost) {
          best = candidate;
          bestCost = cost;
        }
      }
      if (best < 0)
        best = innerRight;
      const claimed = laneRows.get(best) ?? new Set;
      for (let probe = leaveRow;probe <= enterRow; probe += 1)
        claimed.add(probe);
      laneRows.set(best, claimed);
      run(exitRow, fromCol, leaveRow, fromCol, at);
      run(leaveRow, fromCol, leaveRow, best, at);
      run(leaveRow, best, enterRow, best, at);
      run(enterRow, best, enterRow, toCol, at);
      run(enterRow, toCol, arrowRow - 1, toCol, at);
      link(toTop, toCol, UP, at);
      label(arrowRow, toCol, ARROW_DOWN, at);
      attach(toRect, toCol, edge.to, at);
    }
  }
  function attach(rect, col, id, at) {
    const child = childOf.get(id);
    if (child === undefined || child.kind !== "group")
      return;
    label(rect.row, col, DAG_GROUP_CHARS.portUp, at);
  }
  drawFrame(tree.root, 0, 0);
  const lines = canvas.lines();
  const chainList = chain === undefined ? [] : [...chain].sort();
  const hits = [];
  for (const [id, rect] of rects) {
    const child = childOf.get(id);
    if (child === undefined || child.kind !== "task")
      continue;
    hits.push({ taskId: id, row: rect.row, rowEnd: rect.rowEnd, col: rect.col, colEnd: rect.colEnd });
  }
  const view = {
    lines,
    hits,
    width,
    mode: "boxes",
    cycles: cycleIds(tasks),
    chain: chainList,
    ranksDerived: plan.derived,
    unresolved: plan.unresolved,
    boxRows: 3,
    groups: groupHits
  };
  if (focus !== undefined)
    view.focus = focus;
  if (tree.collapsed.length > 0)
    view.collapsedGroups = [...tree.collapsed].sort();
  if (widestLabel > nodeWidth - 2 - 1)
    view.labelOverflow = true;
  return view;
}
function layoutRail(tasks, cols, focus, servedRanks) {
  const chain = focus === undefined ? undefined : dependencyChain(tasks, focus);
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const plan = rankPlan(tasks, servedRanks);
  const children = new Map;
  for (const task of tasks) {
    const parent = task.dependencies.filter((id) => byId.has(id)).sort((left, right) => (plan.rankOf.get(right) ?? 0) - (plan.rankOf.get(left) ?? 0))[0];
    if (parent === undefined)
      continue;
    if (!children.has(parent))
      children.set(parent, []);
    children.get(parent).push(task);
  }
  const drawn = [];
  const RAIL_LABEL_FLOOR = 16;
  const maxLevels = Math.max(0, Math.floor((Math.max(0, cols) - RAIL_LABEL_FLOOR) / 3));
  const prefixCells = maxLevels * 3;
  const seen = new Set;
  const walk = (task, prefix, leaf, depth) => {
    if (seen.has(task.id))
      return;
    seen.add(task.id);
    drawn.push({ task, prefix, leaf, depth });
    const kids = children.get(task.id) ?? [];
    const grown = depth === 0 ? "" : prefix + (leaf ? "   " : "│  ");
    const next = grown.length <= prefixCells ? grown : grown.slice(grown.length - prefixCells);
    kids.forEach((child, index) => walk(child, next, index === kids.length - 1, depth + 1));
  };
  for (const root of tasks.filter((task) => task.dependencies.filter((id) => byId.has(id)).length === 0))
    walk(root, "", true, 0);
  for (const task of tasks)
    walk(task, "", true, 0);
  const lines = [];
  const hits = [];
  drawn.forEach((entry, index) => {
    const at = toneOf(entry.task, focus, chain);
    const extra2 = entry.task.dependencies.length > 1 ? `  ⇠ ${entry.task.dependencies.join("+")}` : "";
    const tail = `${at === "dim" ? "" : entry.task.assignee ?? ""}${entry.task.attempt === undefined ? "" : ` a${entry.task.attempt}`}${extra2}`;
    const elbow = entry.leaf ? "└─" : "├─";
    const connector = entry.depth === 0 ? "" : `${entry.prefix}${elbow}${ARROW_RIGHT} `;
    const label = labelOf(entry.task, focus);
    const tailWidth = tail === "" ? 0 : cellWidth(tail) + 2;
    const useTail = tailWidth > 0 && cols - cellWidth(connector) - tailWidth >= 10;
    const labelRoom = Math.max(0, cols - cellWidth(connector) - (useTail ? tailWidth : 0));
    const shown = clampCells(stripControl(label), labelRoom).trimEnd();
    const gap = useTail ? " ".repeat(Math.max(0, labelRoom - cellWidth(shown))) : "";
    lines.push(clampSpans([
      { text: connector, tone: at },
      { text: shown + gap, tone: at },
      ...useTail ? [{ text: "  " + tail, tone: at }] : []
    ], cols));
    hits.push({ taskId: entry.task.id, row: index, rowEnd: index, col: 0, colEnd: Math.max(0, cols - 1) });
  });
  const chainList = chain === undefined ? [] : [...chain].sort();
  const view = { lines, hits, width: cols, mode: "rail", cycles: cycleIds(tasks), chain: chainList, ranksDerived: plan.derived, unresolved: plan.unresolved, boxRows: 3 };
  if (focus !== undefined)
    view.focus = focus;
  return view;
}
function layoutList(tasks, cols, focus, servedRanks) {
  const chain = focus === undefined ? undefined : dependencyChain(tasks, focus);
  const plan = rankPlan(tasks, servedRanks);
  const ranks = plan.ranks;
  const lines = [];
  const hits = [];
  for (let rank = 0;rank < ranks.length; rank++) {
    const rule = "─".repeat(Math.max(0, cols - 8));
    lines.push(clampSpans([{ text: `rank ${rank} `, tone: "edge" }, { text: rule, tone: "edge" }], cols));
    for (const task of ranks[rank]) {
      const at = toneOf(task, focus, chain);
      const suffix = task.dependencies.length === 0 ? "" : ` ⇠${task.dependencies.join(",")}`;
      const head = labelOf(task, focus);
      const tail = `${task.visual}${task.attempt === undefined ? "" : ` a${task.attempt}`}${task.assignee === undefined ? "" : `  @${task.assignee}`}${suffix}`;
      const shown = clampCells(stripControl(head), Math.max(8, cols - cellWidth(tail) - 3));
      lines.push(clampSpans([{ text: "  " + shown + " ".repeat(Math.max(0, cols - 2 - cellWidth(shown) - cellWidth(tail) - 1)), tone: at }, { text: tail, tone: at }], cols));
      hits.push({ taskId: task.id, row: lines.length - 1, rowEnd: lines.length - 1, col: 0, colEnd: Math.max(0, cols - 1) });
    }
  }
  const chainList = chain === undefined ? [] : [...chain].sort();
  const view = { lines, hits, width: cols, mode: "list", cycles: cycleIds(tasks), chain: chainList, ranksDerived: plan.derived, unresolved: plan.unresolved, boxRows: 3 };
  if (focus !== undefined)
    view.focus = focus;
  return view;
}
function layoutGraphNatural(tasks, focus, budget, servedRanks, groups) {
  return layoutBoxesNatural(tasks, focus, budget, servedRanks, groups) ?? layoutRail(tasks, NATURAL_RAIL_FALLBACK_COLS, focus, servedRanks);
}
function hitTest(view, row, col) {
  for (const hit of view.hits) {
    if (row >= hit.row && row <= hit.rowEnd && col >= hit.col && col <= hit.colEnd)
      return hit.taskId;
  }
  return;
}
function hitTestGroup(view, row, col) {
  let found;
  for (const frame of view.groups ?? []) {
    if (row < frame.row || row > frame.rowEnd || col < frame.col || col > frame.colEnd)
      continue;
    if (found === undefined || frame.depth > found.depth)
      found = frame;
  }
  return found?.groupId;
}

// packages/mpd-tui-plugin/src/subagent-scene.ts
var ROW_LABEL_TONE = Object.freeze({
  workspace: "dim",
  team: "focus",
  phase: "chain",
  plan: "chain",
  "team-plan": "chain",
  captain: "dim",
  staged: "blocked",
  watchdog: "blocked",
  "team-hold": "blocked",
  members: "dim",
  roster: "focus",
  tasks: "running",
  boulder: "chain",
  plans: "dim",
  workmates: "dim",
  mail: "dim",
  note: "blocked",
  confirm: "focus",
  required: "chain",
  runnable: "chain"
});
var LABEL_ROW = /^([a-z][a-z0-9-]*)( {2,})([\s\S]*)$/u;
function labelSplit(line) {
  const matched = LABEL_ROW.exec(line);
  if (matched === null)
    return;
  return { label: `${matched[1]}${matched[2]}`, rest: matched[3] };
}
function toneOfStatus(row) {
  if (row.live)
    return "running";
  if (row.failed)
    return "failed";
  return row.status === "completed" ? "completed" : "dim";
}
function toneOfTally(counts, states = []) {
  if (counts.failed > 0)
    return "failed";
  if (counts.inProgress > 0)
    return "running";
  if (counts.total > 0 && counts.completed >= counts.total)
    return "completed";
  const unfinished = states.filter((state) => state !== "completed" && state !== "cancelled");
  if (counts.total > 0 && unfinished.length > 0 && unfinished.every((state) => state === "blocked"))
    return "blocked";
  return "open";
}
var TONE_PRECEDENCE = Object.freeze([
  "failed",
  "running",
  "blocked",
  "completed",
  "cancelled",
  "open",
  "focus",
  "chain",
  "edge",
  "dim",
  "blank"
]);
function dominantTone(tones) {
  for (const tone of TONE_PRECEDENCE)
    if (tones.includes(tone))
      return tone;
  return "dim";
}
function barCells(filled, total, cells) {
  const width = Number.isFinite(cells) ? Math.max(0, Math.floor(cells)) : 0;
  if (width === 0)
    return "";
  const whole = Number.isFinite(total) ? Math.max(0, Math.floor(total)) : 0;
  const part = Number.isFinite(filled) ? Math.min(whole, Math.max(0, Math.floor(filled))) : 0;
  const lit = whole === 0 ? 0 : Math.min(width, Math.max(part > 0 ? 1 : 0, Math.round(part / whole * width)));
  return DAG_CHROME.barFull.repeat(lit) + DAG_CHROME.barEmpty.repeat(width - lit);
}
var RUNNING_FRAMES2 = DAG_ANIM.runningFrames;
function runningMarker(phase) {
  const index = Number.isFinite(phase) ? (Math.floor(phase) % RUNNING_FRAMES2.length + RUNNING_FRAMES2.length) % RUNNING_FRAMES2.length : DAG_ANIM.staticPhase;
  return RUNNING_FRAMES2[index] ?? DAG_TONE_GLYPH.running ?? "◐";
}
function animPhase(timeMs) {
  if (!Number.isFinite(timeMs) || timeMs <= 0)
    return DAG_ANIM.staticPhase;
  return Math.floor(timeMs / DAG_ANIM.intervalMs) % DAG_ANIM.frames;
}
function stateMarker(tone, phase) {
  return tone === "running" ? runningMarker(phase) : visualGlyph(tone);
}
function chromeTitle(parts) {
  return parts.filter((part) => part !== undefined && part !== "").join(" · ");
}
function useSurfaceClock(ui) {
  if (typeof ui.useAnimationFrame === "function") {
    const pair = ui.useAnimationFrame(DAG_ANIM.intervalMs);
    const ref = Array.isArray(pair) ? pair[0] : undefined;
    const time = Number(Array.isArray(pair) ? pair[1] : 0);
    return { time: Number.isFinite(time) ? time : 0, ref };
  }
  if (typeof ui.useAnimationTime === "function") {
    const time = Number(ui.useAnimationTime(DAG_ANIM.intervalMs));
    return { time: Number.isFinite(time) ? time : 0, ref: undefined };
  }
  return { time: 0, ref: undefined };
}
function surfaceText(kit, key, text, style = {}) {
  return textRow(kit, text, {
    key,
    ...style.tone === undefined ? {} : { tone: style.tone },
    ...style.bold === true ? { bold: true } : {},
    ...style.dim === true && style.tone === undefined ? { dim: true } : {},
    ...style.maxCells === undefined && kit.maxCells === undefined ? {} : { maxCells: style.maxCells ?? kit.maxCells }
  });
}
function surfaceBodyRow(kit, key, line, overrides) {
  const shown = kit.maxCells === undefined ? line : clampCells(line, kit.maxCells);
  if (shown === "")
    return surfaceText(kit, key, shown);
  const split = labelSplit(shown);
  if (split === undefined) {
    return surfaceText(kit, key, shown, shown.startsWith("  ") ? { dim: true } : {});
  }
  const label = split.label.trimEnd();
  const tone = overrides?.[label] ?? ROW_LABEL_TONE[label] ?? "dim";
  return kit.React.createElement(kit.ui.Text, { key }, kit.React.createElement(kit.ui.Text, { key: "label", color: toneColor(tone) }, split.label), kit.React.createElement(kit.ui.Text, { key: "value" }, split.rest));
}
function surfaceRule(kit, key, title, tone = "dim") {
  return kit.React.createElement(kit.ui.Box, {
    key,
    height: 1,
    flexShrink: 0,
    borderStyle: DAG_CHROME.frameBorder,
    borderTop: true,
    borderBottom: false,
    borderLeft: false,
    borderRight: false,
    borderColor: toneColor(tone),
    ...title === undefined || title === "" ? {} : { borderText: { content: safeRow(title), position: "top", align: "start" } }
  });
}
function surfaceFrame(kit, key, title, children, tone = "dim", ref) {
  return kit.React.createElement(kit.ui.Box, {
    key,
    flexDirection: "column",
    width: "100%",
    flexGrow: 1,
    paddingX: SURFACE_FRAME_PADDING_X,
    borderStyle: DAG_CHROME.frameBorder,
    borderColor: toneColor(tone),
    ...ref === undefined ? {} : { ref },
    ...title === "" ? {} : { borderText: { content: safeRow(title), position: "top", align: "start" } }
  }, children);
}
function surfaceHints(kit, key, hints) {
  return surfaceText(kit, key, chromeTitle(hints), { dim: true });
}
var SUBAGENT_SCENE_ID = "mpd-tui-subagents";
var FALLBACK_COLS = 100;
var FALLBACK_ROWS = 24;
var REFRESH_MS = 2000;
var DETAIL_TAIL_LINES = 12;
var DETAIL_LABEL_WIDTH = 12;
var DETAIL_TOOL_NAMES = 8;
function noopSubscribe() {
  return () => {};
}
function hostKit(React, ui, maxCells) {
  if (panelKit(React, ui) === undefined)
    return;
  return { React, ui, ...maxCells === undefined ? {} : { maxCells } };
}
function measureTerminal(ui) {
  if (typeof ui.useTerminalSize !== "function")
    return { size: "", cols: FALLBACK_COLS, rows: FALLBACK_ROWS };
  let columns = "?";
  let rows = "?";
  const measured = ui.useTerminalSize();
  if (measured !== null && measured !== undefined) {
    columns = measured.columns ?? "?";
    rows = measured.rows ?? "?";
  }
  const cols = Number(columns);
  const height = Number(rows);
  return {
    size: `${String(columns)}x${String(rows)}`,
    cols: Number.isFinite(cols) && cols > 0 ? Math.floor(cols) : FALLBACK_COLS,
    rows: Number.isFinite(height) && height > 5 ? Math.floor(height) : FALLBACK_ROWS
  };
}
function isReturn(input, key) {
  if (key?.isPasted === true)
    return false;
  const modified = key?.ctrl === true || key?.meta === true || key?.shift === true || key?.super === true;
  if (modified)
    return false;
  return key?.return === true || /^[\r\n]+$/u.test(input);
}
function counterOf(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0)
    return;
  return Math.floor(value);
}
function subagentDetailFacts(entry) {
  const row = subagentRowView(entry);
  if (row === undefined)
    return;
  const raw = entry;
  const provider = safeRow(raw.provider);
  const model = safeRow(raw.model);
  const usage = raw.tokens !== null && typeof raw.tokens === "object" ? raw.tokens : undefined;
  const inputTokens = counterOf(usage?.input);
  const outputTokens = counterOf(usage?.output);
  const totalTokens = counterOf(usage?.total);
  const calls = Array.isArray(raw.toolCalls) ? raw.toolCalls : undefined;
  const output = Array.isArray(raw.outputEvents) ? raw.outputEvents : Array.isArray(raw.output) ? raw.output : undefined;
  const toolNames = [];
  if (calls !== undefined) {
    for (const call of calls) {
      if (call === null || typeof call !== "object")
        continue;
      const name = safeRow(call.name);
      if (name !== "")
        toolNames.push(name);
    }
  }
  let outputLines;
  if (output !== undefined) {
    outputLines = [];
    for (const line of output) {
      const text = line !== null && typeof line === "object" ? safeRow(line.text) : safeRow(line);
      if (text !== "")
        outputLines.push(text);
    }
  }
  return {
    row,
    ...provider === "" ? {} : { provider },
    ...model === "" ? {} : { model },
    tokens: {
      ...inputTokens === undefined ? {} : { input: inputTokens },
      ...outputTokens === undefined ? {} : { output: outputTokens },
      ...totalTokens === undefined ? {} : { total: totalTokens }
    },
    ...calls === undefined ? {} : { toolCallCount: calls.length },
    toolNames,
    ...outputLines === undefined ? {} : { outputLines }
  };
}
function subagentDetailRows(facts, scroll, now = Date.now()) {
  const rows = [{ text: facts.row.description, title: true }];
  const pair = (label, value) => ({ text: safeRow(`${label.padEnd(DETAIL_LABEL_WIDTH)}${value}`) });
  rows.push(pair("status", facts.row.status));
  if (facts.model !== undefined)
    rows.push(pair("model", facts.model));
  if (facts.provider !== undefined)
    rows.push(pair("provider", facts.provider));
  if (facts.row.startedAt !== undefined)
    rows.push(pair("started", subagentRowAge(facts.row.startedAt, now)));
  if (facts.row.endedAt !== undefined)
    rows.push(pair("ended", subagentRowAge(facts.row.endedAt, now)));
  const tokenParts = [];
  if (facts.tokens.input !== undefined)
    tokenParts.push(`in ${facts.tokens.input}`);
  if (facts.tokens.output !== undefined)
    tokenParts.push(`out ${facts.tokens.output}`);
  if (facts.tokens.total !== undefined)
    tokenParts.push(`total ${facts.tokens.total}`);
  if (tokenParts.length > 0)
    rows.push(pair("tokens", tokenParts.join(" · ")));
  if (facts.toolCallCount !== undefined) {
    const shown = facts.toolNames.slice(0, DETAIL_TOOL_NAMES);
    const hidden = facts.toolNames.length - shown.length;
    rows.push(pair("tool calls", `${facts.toolCallCount}${shown.length === 0 ? "" : ` · ${shown.join(", ")}${hidden > 0 ? `, +${hidden} more` : ""}`}`));
  }
  if (facts.outputLines !== undefined) {
    const lines = facts.outputLines;
    rows.push(pair("output", `${lines.length} line(s)`));
    const wanted = Number.isFinite(scroll) ? Math.floor(scroll) : 0;
    const at = Math.max(0, Math.min(wanted, Math.max(0, lines.length - DETAIL_TAIL_LINES)));
    const end = lines.length - at;
    const start = Math.max(0, end - DETAIL_TAIL_LINES);
    if (lines.length > DETAIL_TAIL_LINES) {
      rows.push({ text: safeRow(`showing ${start + 1}-${end} of ${lines.length} · ↑↓ scroll`), dim: true });
    }
    for (let index = start;index < end; index += 1)
      rows.push({ text: safeRow(`  ${lines[index]}`) });
  }
  return rows;
}
function teamGraphView(workflow, cols, rows) {
  if (workflow === undefined)
    return;
  const graphTasks = modelRows(workflow);
  if (graphTasks.length === 0)
    return;
  try {
    return layoutGraphNatural(graphTasks, undefined, rows === undefined ? {} : { rows }, modelRanks(workflow), workflow.model?.groups);
  } catch {
    return;
  }
}
function interruptSubagent(channel, agentId) {
  try {
    const control = channel?.subagentControl;
    if (control === null || control === undefined || typeof control.interrupt !== "function")
      return false;
    return control.interrupt(agentId) === true;
  } catch {
    return false;
  }
}
var SUBAGENT_DETAIL_REQUEST_TTL_MS = 5000;
var pendingDetailRequest;
function requestSubagentDetail(agentId, atMs = Date.now()) {
  pendingDetailRequest = { agentId, at: atMs };
}
function takeSubagentDetailRequest(nowMs = Date.now()) {
  const request = pendingDetailRequest;
  pendingDetailRequest = undefined;
  if (request === undefined)
    return;
  if (request.agentId === "")
    return;
  if (!Number.isFinite(nowMs))
    return;
  const age = nowMs - request.at;
  if (age < 0 || age > SUBAGENT_DETAIL_REQUEST_TTL_MS)
    return;
  return request.agentId;
}
function createSubagentSceneComponent(readWorkflow, onHostKit, takePendingDetail = takeSubagentDetailRequest, subscribeTeams, now = () => Date.now()) {
  return function MpdTuiSubagents(props) {
    const kit = hostKit(props?.React, props?.ui);
    if (kit === undefined) {
      return null;
    }
    onHostKit?.(props?.ui);
    const React = kit.React;
    const ui = kit.ui;
    const close = typeof props.close === "function" ? props.close : () => {};
    const channel = props?.channel;
    const clock = useSurfaceClock(ui);
    const phase = animPhase(clock.time);
    const workflowState = React.useState(undefined);
    const workflow = workflowState[0];
    const setWorkflow = workflowState[1];
    const focusState = React.useState(0);
    const focus = focusState[0];
    const setFocus = focusState[1];
    const noticeState = React.useState("");
    const notice = noticeState[0];
    const setNotice = noticeState[1];
    const detailState = React.useState(() => takePendingDetail());
    const detailAgentId = detailState[0];
    const setDetailAgentId = detailState[1];
    const detailScrollState = React.useState(0);
    const detailScroll = detailScrollState[0];
    const setDetailScroll = detailScrollState[1];
    const graphYState = React.useState(0);
    const graphY = graphYState[0];
    const setGraphY = graphYState[1];
    const refresh = () => {
      let next;
      try {
        next = readWorkflow(sessionIdOf(channel), workspaceCwdOf(channel));
      } catch {
        next = undefined;
      }
      setWorkflow(next);
    };
    useTeamFeed(React, subscribeTeams, refresh, sessionIdOf(channel), workspaceCwdOf(channel));
    React.useEffect(() => {
      refresh();
      let timer;
      try {
        timer = setInterval(() => refresh(), REFRESH_MS);
      } catch {
        timer = undefined;
      }
      return () => {
        if (timer !== undefined) {
          try {
            clearInterval(timer);
          } catch {}
        }
      };
    }, [sessionIdOf(channel), workspaceCwdOf(channel)]);
    const subscribe = typeof channel?.subscribe === "function" ? (listener) => channel.subscribe(listener) : noopSubscribe;
    const getSnapshot = typeof channel?.version === "number" ? () => channel.version : () => 0;
    if (typeof React.useSyncExternalStore === "function") {
      try {
        React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
      } catch {}
    }
    const measured = measureTerminal(ui);
    const contentCols = panelSurfaceWidth(measured.cols);
    kit.maxCells = contentCols;
    const panel = panelKit(props?.React, props?.ui);
    const sizes = { contentRows: 1, viewportRows: 1 };
    const viewport = usePanelViewport(panel, () => sizes);
    const dagView = teamGraphView(workflow, contentCols);
    sizes.contentCols = dagView === undefined ? contentCols : Math.max(contentCols, dagView.width);
    sizes.viewportCols = contentCols;
    const dagYMax = dagView === undefined ? 0 : Math.max(0, dagView.lines.length - 1);
    const renderNow = now();
    const rowFilter = subagentRowFilter(workflow, sessionIdOf(channel), renderNow);
    const allPairs = subagentRowEntries(channel);
    const pairs = filterSubagentEntries(allPairs, rowFilter);
    const rows = pairs.map((pair) => pair.view);
    const selectedIndex = rows.length === 0 ? -1 : Math.min(Math.max(focus, 0), rows.length - 1);
    const selected = selectedIndex === -1 ? undefined : rows[selectedIndex];
    const detailAt = detailAgentId === undefined ? -1 : allPairs.findIndex((pair) => pair.view.agentId === detailAgentId);
    const detailOpen = detailAt >= 0;
    const detailRow = detailOpen ? allPairs[detailAt].view : undefined;
    const detailFacts = detailOpen ? subagentDetailFacts(allPairs[detailAt].entry) : undefined;
    const detailLines = detailFacts?.outputLines?.length ?? 0;
    const detailMaxScroll = Math.max(0, detailLines - DETAIL_TAIL_LINES);
    const detailGone = detailAgentId !== undefined && !detailOpen;
    const noticeLine = detailGone ? "details: that subagent is no longer in the channel" : notice;
    const interrupt = (row) => {
      if (row === undefined || row.agentId === undefined) {
        setNotice("interrupt: no subagent row is selected");
        return;
      }
      if (!row.live) {
        setNotice(`interrupt: ${row.description} is ${row.status}, not running`);
        return;
      }
      setNotice(interruptSubagent(channel, row.agentId) ? `interrupt requested for ${row.description}` : "interrupt: this composition exposes no subagent control");
    };
    const openDetail = () => {
      if (selected === undefined) {
        setNotice("details: no subagent row is selected");
        return;
      }
      if (selected.agentId === undefined) {
        setNotice("details: this row carries no agent id to re-read");
        return;
      }
      setNotice("");
      setDetailScroll(0);
      setDetailAgentId(selected.agentId);
    };
    if (typeof ui.useInput === "function") {
      ui.useInput((input, key) => {
        if (detailOpen) {
          if (key?.escape === true || key?.backspace === true || input === "q") {
            setDetailAgentId(undefined);
            setDetailScroll(0);
            setNotice("");
            return;
          }
          if (key?.upArrow === true) {
            setDetailScroll(Math.min(detailMaxScroll, detailScroll + 1));
            return;
          }
          if (key?.downArrow === true) {
            setDetailScroll(Math.max(0, detailScroll - 1));
            return;
          }
          if (input === "r" && key?.ctrl !== true) {
            refresh();
            return;
          }
          if (input === "i" && key?.ctrl !== true)
            interrupt(detailRow);
          return;
        }
        if (key?.escape === true || input === "q") {
          close();
          return;
        }
        if (dagView !== undefined && key?.shift === true && key?.leftArrow === true) {
          viewport.scrollColBy(-1);
          return;
        }
        if (dagView !== undefined && key?.shift === true && key?.rightArrow === true) {
          viewport.scrollColBy(1);
          return;
        }
        if (dagView !== undefined && key?.shift === true && key?.upArrow === true) {
          setGraphY(Math.max(0, Math.min(dagYMax, graphY - 1)));
          return;
        }
        if (dagView !== undefined && key?.shift === true && key?.downArrow === true) {
          setGraphY(Math.max(0, Math.min(dagYMax, graphY + 1)));
          return;
        }
        if (dagView !== undefined && key?.shift === true && key?.pageUp === true) {
          viewport.scrollColBy(-contentCols);
          return;
        }
        if (dagView !== undefined && key?.shift === true && key?.pageDown === true) {
          viewport.scrollColBy(contentCols);
          return;
        }
        if (dagView !== undefined && key?.pageUp === true) {
          setGraphY(Math.max(0, Math.min(dagYMax, graphY - measured.rows)));
          return;
        }
        if (dagView !== undefined && key?.pageDown === true) {
          setGraphY(Math.max(0, Math.min(dagYMax, graphY + measured.rows)));
          return;
        }
        if (dagView !== undefined && key?.home === true) {
          setGraphY(0);
          return;
        }
        if (dagView !== undefined && key?.end === true) {
          setGraphY(dagYMax);
          return;
        }
        if (key?.upArrow === true) {
          setFocus(Math.max(0, selectedIndex - 1));
          return;
        }
        if (key?.downArrow === true) {
          setFocus(Math.max(0, Math.min(selectedIndex, rows.length - 1) + 1));
          return;
        }
        if (isReturn(input, key)) {
          openDetail();
          return;
        }
        if (input === "r" && key?.ctrl !== true) {
          refresh();
          return;
        }
        if (input === "i" && key?.ctrl !== true)
          interrupt(selected);
      });
    }
    const sectionTone = dominantTone(rows.map((row) => toneOfStatus(row)));
    const teamTone = workflow === undefined ? "dim" : toneOfTally(workflow.counts, workflow.tasks.map((task) => task.visual));
    const surfaceTone = dominantTone([sectionTone, teamTone]);
    const frameTone = detailOpen && detailRow !== undefined ? toneOfStatus(detailRow) : surfaceTone;
    const children = [];
    children.push(surfaceText(kit, "title", chromeTitle([`${stateMarker(frameTone, phase)} ${t("scene.subagents")}`, measured.size === "" ? undefined : measured.size]), { bold: true, tone: frameTone }));
    if (detailOpen) {
      const detailRows = detailFacts === undefined ? [{ text: "details: this entry is unreadable", dim: true }] : subagentDetailRows(detailFacts, detailScroll, renderNow);
      for (let index = 0;index < detailRows.length; index += 1) {
        const row = detailRows[index];
        children.push(row.title === true ? surfaceText(kit, `detail-${index}`, row.text, { bold: true, tone: frameTone }) : surfaceBodyRow(kit, `detail-${index}`, row.text, row.dim === true ? undefined : { output: "dim" }));
        if (row.dim === true) {
          children[children.length - 1] = surfaceText(kit, `detail-${index}`, row.text, { dim: true });
        }
      }
    } else {
      const section = subagentSectionOf(rows, renderNow);
      for (let index = 0;index < section.length; index += 1) {
        const row = section[index];
        const view2 = row.rowIndex === undefined ? undefined : rows[row.rowIndex];
        const tone = view2 !== undefined ? toneOfStatus(view2) : row.dim === true ? undefined : sectionTone;
        const emphasis = {
          ...tone === undefined ? {} : { tone },
          bold: row.header === true || view2 !== undefined && row.rowIndex === selectedIndex,
          ...row.dim === true ? { dim: true } : {}
        };
        if (row.rowIndex === undefined) {
          children.push(surfaceText(kit, `sub-${index}`, row.text, emphasis));
          continue;
        }
        const clicked = row.rowIndex;
        children.push(React.createElement(ui.Box, { key: `sub-${index}`, onClick: () => setFocus(clicked) }, surfaceText(kit, "row", row.text, emphasis)));
      }
      children.push(surfaceRule(kit, "sep", undefined, surfaceTone));
      let teamLines;
      try {
        teamLines = workflow === undefined ? ["team state unreadable"] : teamWorkflowLines(workflow);
      } catch {
        teamLines = ["team state unreadable"];
      }
      for (let index = 0;index < teamLines.length; index += 1) {
        const overrides = { tasks: teamTone };
        children.push(surfaceBodyRow(kit, `team-${index}`, teamLines[index], overrides));
      }
      const view = dagView;
      if (view !== undefined) {
        const graphXAt = viewport.colOffset;
        const graphYAt = Math.min(Math.max(0, graphY), dagYMax);
        children.push(surfaceText(kit, "graphhead", `task dependency graph${view.mode === "rail" ? " (rail)" : ""}${viewport.colOverflow ? ` ⇠${graphXAt}/${view.width}→` : ""}`, { dim: true }));
        for (let index = graphYAt;index < view.lines.length; index += 1) {
          const spans = sliceSpans(view.lines[index], graphXAt, contentCols).map((span, at) => React.createElement(ui.Text, { key: `s${at}`, color: toneColor(span.tone) }, span.text));
          children.push(React.createElement(ui.Text, { key: `graph-${index}` }, ...spans));
        }
        const rail = viewportTrack(panel, viewport, "col", { cols: contentCols });
        if (rail !== undefined)
          children.push(rail);
        let arrow = [];
        try {
          arrow = legendLines(contentCols);
        } catch {
          arrow = [];
        }
        for (let index = 0;index < arrow.length; index += 1) {
          children.push(surfaceText(kit, `legend-${index}`, arrow[index], { dim: true }));
        }
        let legend = [];
        try {
          legend = legendLinesFor(contentCols, arrow);
        } catch {
          legend = [];
        }
        for (let index = arrow.length;index < legend.length; index += 1) {
          children.push(surfaceText(kit, `state-key-${index - arrow.length}`, legend[index], { dim: true }));
        }
      }
    }
    if (noticeLine !== "") {
      children.push(surfaceText(kit, "notice", noticeLine, { tone: noticeLine.startsWith("interrupt requested") ? "completed" : "blocked" }));
    }
    children.push(surfaceHints(kit, "footer", detailOpen ? ["esc/backspace/q back to the list", "↑↓ scroll the output", "i interrupt the selected run", "r refresh"] : ["esc/q close", "↑↓ select", "enter detail", "i interrupt the selected run", "r refresh", "alt+a this panel", "alt+t team", "alt+m board"]));
    const borderTitle = clampCells(chromeTitle([`${stateMarker(frameTone, phase)} ${t("scene.subagents")}`, measured.size === "" ? undefined : measured.size]), Math.max(8, contentCols - 2));
    return surfaceFrame(kit, "frame", borderTitle, children, frameTone, clock.ref);
  };
}

// packages/mpd-tui-plugin/src/status.ts
var STATUS_KEY = "mpd-tui";
var STATUS_MAX_CELLS = 200;
function statusMarker(state) {
  const tally = state.team?.tasks;
  return tally === undefined ? visualGlyph("dim") : visualGlyph(toneOfTally(tally, []));
}
function statusVisualLine(state, notice) {
  return clampCells(stripControl(statusLine(state, notice)), STATUS_MAX_CELLS);
}
function registerStatus(ctx, tui, log, workspaceRoot, home, intervalMs, bridgeNotice, teamViews, teamRecords) {
  const view = tui.registerStatusView({
    key: STATUS_KEY,
    intervalMs,
    identity: ctx,
    label: "mpd-tui status line",
    render: () => statusVisualLine(readBoardState(workspaceRoot(), home(), teamViews?.() ?? [], teamRecords?.() ?? []), bridgeNotice?.()),
    onError: (error) => log.debug(`status refresh failed: ${String(error?.message ?? error)}`)
  });
  return { outcome: () => view.outcome(), refresh: () => view.refresh() };
}
// packages/mpd-tui-plugin/src/registration.ts
import { createRequire } from "node:module";
import { readdirSync as readdirSync4 } from "node:fs";
import { homedir as homedir4 } from "node:os";
import { join as join6 } from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";
var BOARD_OPENED_EVENT = "mpd-tui/board-opened";
function candidateAnchors(env = process.env, home = homedir4()) {
  const anchors = [];
  try {
    anchors.push(fileURLToPath2(import.meta.url));
  } catch {}
  const argv1 = process.argv[1];
  if (typeof argv1 === "string" && argv1.length > 0)
    anchors.push(argv1);
  const homes = [];
  if (typeof env.DSH_HOME === "string" && env.DSH_HOME.length > 0)
    homes.push(env.DSH_HOME);
  homes.push(join6(home, ".dsh"), join6(home, ".dsh-tui"));
  for (const root of homes) {
    const profiles = join6(root, "profiles");
    try {
      for (const entry of readdirSync4(profiles, { withFileTypes: true })) {
        if (entry.isDirectory())
          anchors.push(join6(profiles, entry.name, "package.json"));
      }
    } catch {}
  }
  return [...new Set(anchors)];
}
function registerInto(moduleLike, type) {
  const set2 = moduleLike?.KNOWN_SESSION_EVENT_TYPES;
  if (!(set2 instanceof Set))
    return false;
  try {
    if (set2.has(type))
      return true;
  } catch {
    return false;
  }
  try {
    set2.add(type);
  } catch {}
  try {
    return set2.has(type) === true;
  } catch {
    return false;
  }
}
function registerLogOnlyEventType(type, log) {
  let verified = false;
  let resolved = 0;
  for (const anchor of candidateAnchors()) {
    try {
      const required = createRequire(anchor)("@deepseek-ai/dsh-session");
      resolved += 1;
      if (registerInto(required, type))
        verified = true;
    } catch {}
  }
  log.debug(`session event type ${type}: ${verified ? "registered" : "NOT registered"} (${resolved} dsh-session copy/copies reached)`);
  return verified;
}

// packages/mpd-tui-plugin/src/renderers.ts
var STATUS_VISUAL = Object.freeze({
  completed: "completed",
  failed: "failed",
  cancelled: "cancelled",
  in_progress: "running"
});
function statusGlyph(value) {
  if (typeof value !== "string")
    return;
  const visual = STATUS_VISUAL[value];
  return visual === undefined ? undefined : DAG_TONE_GLYPH[visual];
}
function isoInstantOf(milliseconds) {
  const instant = new Date(milliseconds);
  return Number.isFinite(instant.getTime()) ? instant.toISOString() : undefined;
}
function kindAbbrev(value) {
  if (typeof value !== "string")
    return;
  return Object.prototype.hasOwnProperty.call(DAG_KIND_ABBREV, value) ? DAG_KIND_ABBREV[value] : undefined;
}
var TRANSCRIPT_TYPES = [
  "agent-teams/team-created",
  "agent-teams/member-added",
  "agent-teams/member-removed",
  "agent-teams/task-created",
  "agent-teams/task-updated",
  "agent-teams/team-halted",
  "agent-teams/team-resumed",
  "agent-teams/team-deleted",
  "agent-teams/plan-discarded",
  "agent-teams/message-sent",
  BOARD_OPENED_EVENT
];
function bullet(payload, keys) {
  const parts = [];
  for (const key of keys) {
    const value = field(payload, key, 120);
    if (value !== undefined && value !== "")
      parts.push(`${key}=${value}`);
  }
  return parts;
}
var TRANSCRIPT_RENDERERS = {
  "agent-teams/team-created": (payload) => ({
    title: "mpd team created",
    lines: [field(payload, "name", 80) ?? "?", `team ${field(payload, "teamId", 60) ?? "?"}`, ...bullet(payload, ["profile", "captainSessionId"])]
  }),
  "agent-teams/member-added": (payload) => ({
    title: "mpd team member added",
    lines: [field(payload, "name", 80) ?? "?", ...bullet(payload, ["role", "memberId"])]
  }),
  "agent-teams/member-removed": (payload) => ({
    title: "mpd team member removed",
    lines: [field(payload, "name", 80) ?? field(payload, "memberId", 60) ?? "?"]
  }),
  "agent-teams/task-created": (payload) => {
    const id = field(payload, "taskId", 40) ?? "?";
    const abbrev = kindAbbrev(payload?.kind);
    const subject = field(payload, "subject", 160) ?? "";
    return {
      title: "mpd team task created",
      lines: [
        `${DAG_TONE_GLYPH.open ?? "○"} ${`${id}${abbrev === undefined ? "" : ` ${abbrev}`} ${subject}`.trim()}`,
        ...bullet(payload, ["assignee", "round"])
      ]
    };
  },
  "agent-teams/task-updated": (payload) => {
    const id = field(payload, "taskId", 40) ?? "?";
    const status = field(payload, "status", 40) ?? "?";
    const glyph = statusGlyph(payload?.status);
    return {
      title: "mpd team task updated",
      lines: [
        `${id} -> ${status}`,
        `${glyph === undefined ? "" : `${glyph} `}${status}`,
        ...bullet(payload, ["assignee", "attempt", "verdict"]),
        ...scalarLines(field(payload, "output", 400) ?? [], 6, 400)
      ]
    };
  },
  "agent-teams/team-halted": (payload) => ({
    title: "mpd team halted",
    lines: [`cancelled ${field(payload, "cancelledTasks", 20) ?? "?"} task(s)`]
  }),
  "agent-teams/team-resumed": (payload) => ({
    title: "mpd team resumed",
    lines: [field(payload, "reason", 200) ?? "(no reason recorded)"]
  }),
  "agent-teams/team-deleted": (payload) => ({
    title: "mpd team deleted",
    lines: [field(payload, "teamId", 60) ?? "?"]
  }),
  "agent-teams/plan-discarded": (payload) => ({
    title: "mpd staged plan discarded",
    lines: [field(payload, "teamId", 60) ?? "?"]
  }),
  "agent-teams/message-sent": (payload) => ({
    title: "mpd team message",
    lines: [
      `${field(payload, "from", 60) ?? "?"} -> ${field(payload, "to", 60) ?? "?"}`,
      ...scalarLines(field(payload, "content", 400) ?? [], 12, 400)
    ]
  }),
  [BOARD_OPENED_EVENT]: (payload) => {
    const view = field(payload, "view", 120) ?? "board";
    const via = field(payload, "via", 20) ?? "?";
    const stamp = payload?.at;
    const at = typeof stamp === "number" ? isoInstantOf(stamp) : undefined;
    return { title: "mpd board", lines: [`${view} opened via ${via}${at === undefined ? "" : ` at ${at}`}`] };
  }
};
function registerRenderers(ctx, tui, log) {
  const seam = tui.whenBound("renderers", (_service, _scope, handle) => {
    const registry = tui.renderers();
    if (typeof registry?.register !== "function") {
      handle.record({ state: "refused", detail: `${TUI_SEAMS.renderers}.register is missing` });
      return;
    }
    let requested = 0;
    let threw = 0;
    for (const type of TRANSCRIPT_TYPES) {
      const render = TRANSCRIPT_RENDERERS[type];
      if (render === undefined)
        continue;
      const registration = tui.registerRenderer(type, (payload) => {
        try {
          const result = render(payload);
          if (result === undefined)
            return;
          const title = scalarText(result.title, 120);
          return { ...title === undefined ? {} : { title }, lines: scalarLines(result.lines, 100, 400) };
        } catch {
          return;
        }
      }, ctx);
      const measured = registration.outcome();
      if (measured.state === "requested")
        requested += 1;
      else if (measured.state === "refused") {
        threw += 1;
        log.debug(`transcript renderer ${type} refused: ${measured.detail ?? "unknown"}`);
      }
    }
    handle.record(requested === 0 ? { state: "refused", detail: `every renderer registration was refused (${threw} threw)` } : { state: "requested", detail: `${requested}/${TRANSCRIPT_TYPES.length} renderer(s) requested (no host read-back; a refusal also returns a disposer)` });
  });
  return { outcome: () => seam.outcome() };
}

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
function teamModelMembers(slot, lang) {
  return TEAM_MODEL_SLOT_GROUPS[slot].members.join(lang === "zh" ? "、" : ", ");
}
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

// packages/mpd-tui-plugin/src/settings.ts
var SETTINGS_ENTRY = "mpd-config";
function knobHint2(key, semantics) {
  const pointer = `mpd.jsonc ${key}`;
  return semantics === undefined || semantics.length === 0 ? pointer : `${semantics} (${pointer})`;
}
function knobHintPair(knob) {
  const key = knob.path.join(".");
  return { zh: knobHint2(key, knob.semanticsZh), en: knobHint2(key, knob.semantics) };
}
var AGENT_ROUTES_PREFIX = "agentRoutes";
var TEAM_MODEL_LEAVES = ["provider", "model", "reasoningEffort"];
var AGENT_ROUTE_MEMBERS = ROSTER_AGENT_NAMES;
function dedupeOptions(pairs) {
  const seen = new Set;
  const out = [];
  for (const pair of pairs) {
    if (pair.value.length === 0 || seen.has(pair.value))
      continue;
    seen.add(pair.value);
    out.push(pair);
  }
  return out;
}
function declaredOptions(leaf) {
  return TEAM_MODEL_FALLBACK_OPTIONS[leaf].map((value) => ({ value, label: value }));
}
function optionLabel(name, id) {
  return typeof name === "string" && name.length > 0 ? name : id;
}
function teamModelOptionLists(catalog) {
  const providers = [];
  const models = [];
  const efforts = [];
  if (catalog !== undefined && catalog.degraded !== true) {
    const rawProviders = Array.isArray(catalog.providers) ? catalog.providers : [];
    for (const provider of rawProviders) {
      if (typeof provider?.id !== "string" || provider.id.length === 0)
        continue;
      providers.push({ value: provider.id, label: optionLabel(provider.name, provider.id) });
      const rawModels = Array.isArray(provider.models) ? provider.models : [];
      for (const model of rawModels) {
        if (typeof model?.id !== "string" || model.id.length === 0)
          continue;
        models.push({ value: model.id, label: optionLabel(model.name, model.id) });
        const rawEfforts = Array.isArray(model.efforts) ? model.efforts : [];
        for (const effort of rawEfforts) {
          if (typeof effort?.id !== "string" || effort.id.length === 0)
            continue;
          efforts.push({ value: effort.id, label: optionLabel(effort.name, effort.id) });
        }
      }
    }
  }
  const live = { provider: dedupeOptions(providers), model: dedupeOptions(models), reasoningEffort: dedupeOptions(efforts) };
  const pick3 = (leaf) => live[leaf].length > 0 ? live[leaf] : declaredOptions(leaf);
  return {
    provider: pick3("provider"),
    model: pick3("model"),
    reasoningEffort: pick3("reasoningEffort"),
    source: {
      provider: live.provider.length > 0 ? "live" : "declared",
      model: live.model.length > 0 ? "live" : "declared",
      reasoningEffort: live.reasoningEffort.length > 0 ? "live" : "declared"
    }
  };
}
function isServed(provider) {
  try {
    if (typeof provider.describe === "function") {
      const described = provider.describe();
      if (Array.isArray(described) && described.some((entry) => String(entry?.ns ?? "") === SETTINGS_NS))
        return true;
    }
  } catch {}
  try {
    return typeof provider.get === "function" && provider.get(SETTINGS_NS) !== undefined;
  } catch {
    return false;
  }
}
function configPluginPresent(ctx) {
  try {
    return typeof ctx.get === "function" && ctx.get("mpdConfig") !== undefined;
  } catch {
    return false;
  }
}
function agentRouteDisplay(service, member) {
  if (service === undefined || service === null || typeof service.agentRouteResolutionOf !== "function")
    return { state: "unavailable" };
  let raw;
  try {
    raw = service.agentRouteResolutionOf(member);
  } catch {
    return { state: "unavailable" };
  }
  if (!isPlainTable(raw))
    return { state: "unavailable" };
  if (raw.ok === true) {
    const route = raw.route;
    if (!isPlainTable(route) || typeof route.provider !== "string" || typeof route.model !== "string")
      return { state: "invalid" };
    const effort = typeof route.reasoningEffort === "string" && route.reasoningEffort !== "" ? ` / ${route.reasoningEffort}` : "";
    const routeText = stripControl(`${route.provider} / ${route.model}${effort}`);
    return {
      state: "ok",
      route: routeText,
      fallbacks: Array.isArray(route.fallbacks) ? route.fallbacks.length : 0
    };
  }
  if (raw.ok === false) {
    if (raw.reason === "invalid")
      return { state: "invalid" };
    if (raw.reason !== "unconfigured")
      return { state: "unavailable" };
    return {
      state: "unconfigured",
      missing: Array.isArray(raw.missing) ? raw.missing.filter((leaf) => typeof leaf === "string") : []
    };
  }
  return { state: "unavailable" };
}
function configServiceOf(ctx) {
  try {
    const service = typeof ctx.get === "function" ? ctx.get("mpdConfig") : undefined;
    return service !== null && typeof service === "object" ? service : undefined;
  } catch {
    return;
  }
}
function isPlainTable(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function summaryLeaf(block, leaf) {
  const found = isPlainTable(block) ? block[leaf] : undefined;
  return typeof found === "string" && found.length > 0 ? found : "";
}
function effectiveModelSummary(config) {
  if (config === undefined || config === null || typeof config.get !== "function") {
    return {
      en: "effective values unavailable (no mpdConfig service in this composition)",
      zh: "生效值不可用（该组合没有 mpdConfig 服务）"
    };
  }
  const MAX_ROUTES = 3;
  const MAX_AGENTS = 4;
  const routeTexts = [];
  const unconfiguredAgents = [];
  let readFailed = false;
  try {
    const table = config.get(AGENT_ROUTES_PREFIX);
    for (const member of AGENT_ROUTE_MEMBERS) {
      const display = agentRouteDisplay(config, member);
      if (display.state === "ok") {
        if (!routeTexts.includes(display.route))
          routeTexts.push(display.route);
        continue;
      }
      if (display.state === "unavailable" && isPlainTable(table)) {
        const entry = table[member];
        const provider = summaryLeaf(entry, "provider");
        const model = summaryLeaf(entry, "model");
        if (provider !== "" && model !== "") {
          const rawRoute = `${provider} / ${model}${summaryLeaf(entry, "reasoningEffort") === "" ? "" : ` / ${summaryLeaf(entry, "reasoningEffort")}`}`;
          if (!routeTexts.includes(rawRoute))
            routeTexts.push(rawRoute);
          continue;
        }
      }
      unconfiguredAgents.push(member);
    }
  } catch {
    readFailed = true;
    routeTexts.length = 0;
    unconfiguredAgents.length = 0;
  }
  const chainFragments = [];
  try {
    const chains = config.get("modelchain");
    if (isPlainTable(chains)) {
      for (const [key, chain] of Object.entries(chains)) {
        if (!Array.isArray(chain) || chain.length === 0)
          continue;
        const first = isPlainTable(chain[0]) && typeof chain[0].provider === "string" && typeof chain[0].model === "string" ? `${chain[0].provider}/${chain[0].model}` : "";
        if (first !== "")
          chainFragments.push(`${key}→${first}${chain.length > 1 ? ` (+${String(chain.length - 1)})` : ""}`);
      }
    }
  } catch {}
  const configured = readFailed ? 0 : AGENT_ROUTE_MEMBERS.length - unconfiguredAgents.length;
  const agentsText = readFailed ? "agent routes unreadable (the config read threw)" : `agents ${String(configured)}/${String(AGENT_ROUTE_MEMBERS.length)} configured` + (routeTexts.length > 0 ? ` · routes ${routeTexts.slice(0, MAX_ROUTES).join(" · ")}${routeTexts.length > MAX_ROUTES ? ` (+${String(routeTexts.length - MAX_ROUTES)} more)` : ""}` : "") + (unconfiguredAgents.length > 0 ? ` · <unconfigured> ${unconfiguredAgents.slice(0, MAX_AGENTS).join(", ")}${unconfiguredAgents.length > MAX_AGENTS ? ` (+${String(unconfiguredAgents.length - MAX_AGENTS)} more)` : ""}` : "");
  const agentsTextZh = readFailed ? "代理路由不可读（配置读取抛错）" : `代理 ${String(configured)}/${String(AGENT_ROUTE_MEMBERS.length)} 已配置${routeTexts.length > 0 ? ` · 路由 ${routeTexts.slice(0, MAX_ROUTES).join(" · ")}${routeTexts.length > MAX_ROUTES ? `（另有 ${String(routeTexts.length - MAX_ROUTES)} 条）` : ""}` : ""}${unconfiguredAgents.length > 0 ? ` · <unconfigured> ${unconfiguredAgents.slice(0, MAX_AGENTS).join("、")}${unconfiguredAgents.length > MAX_AGENTS ? `（另有 ${String(unconfiguredAgents.length - MAX_AGENTS)} 位）` : ""}` : ""}`;
  const chainsText = chainFragments.length > 0 ? chainFragments.join(" · ") : "none configured";
  return {
    en: `effective now — ${agentsText}; modelchain: ${chainsText}`,
    zh: `当前生效 —— ${agentsTextZh}；modelchain：${chainsText}`
  };
}
function declaredField(knob) {
  const hints = knobHintPair(knob);
  return {
    path: [...knob.path],
    label: knob.label,
    descriptions: { zh: knob.zh },
    hint: hints.en,
    ...hints.zh === hints.en ? {} : { hintDescriptions: { zh: hints.zh } },
    kind: knob.kind,
    ...knob.options === undefined ? {} : { options: knob.options.map((value) => ({ value, label: value })) }
  };
}
var DASHBOARD_TAKEOVER_KNOB = "tui.dashboardKey";
function wheelInvertFrom(config, floor) {
  const tui = typeof config === "object" && config !== null ? config.tui : undefined;
  const leaf = typeof tui === "object" && tui !== null ? tui.wheelInvert : undefined;
  return typeof leaf === "boolean" ? leaf : floor;
}
var TEAM_MODELS_PREFIX = "teamModels";
var SETTINGS_FIELDS = settingsFields(teamModelOptionLists(undefined));
function agentRouteLeafOf(path) {
  if (path[0] !== AGENT_ROUTES_PREFIX || path.length !== 3)
    return;
  const leaf = path[2];
  return TEAM_MODEL_LEAVES.find((candidate) => candidate === leaf);
}
function currentStatePair(member, service) {
  const display = agentRouteDisplay(service, member);
  if (display.state === "ok")
    return { en: `current: ${display.route}`, zh: `当前：${display.route}` };
  if (display.state === "invalid")
    return { en: "current: <invalid>", zh: "当前：<invalid>" };
  if (display.state === "unconfigured") {
    const missing = display.missing.length > 0 ? ` (missing: ${display.missing.join(", ")})` : "";
    return { en: `current: <unconfigured>${missing}`, zh: `当前：<unconfigured>${missing}` };
  }
  return { en: "current: <unavailable>", zh: "当前：<unavailable>" };
}
function settingsFields(lists, service) {
  const out = [];
  for (const knob of SETTINGS_KNOBS) {
    if (knob.path[0] === TEAM_MODELS_PREFIX)
      continue;
    const field2 = declaredField(knob);
    const agent = knob.path[0] === AGENT_ROUTES_PREFIX && knob.path.length === 3 ? knob.path[1] : undefined;
    const leaf = agentRouteLeafOf(knob.path);
    if (agent === undefined || leaf === undefined) {
      out.push(field2);
      continue;
    }
    const current = currentStatePair(agent, service);
    out.push({
      ...field2,
      options: lists[leaf],
      hint: `${field2.hint ?? ""} · ${current.en}`,
      hintDescriptions: { zh: `${field2.hintDescriptions?.zh ?? field2.hint ?? ""} · ${current.zh}` }
    });
  }
  return out;
}
var SECTION_NOTICE = `${BRIDGE_DISCLOSURE} ${BRIDGE_RESTART_LIMIT} ${BRIDGE_NOT_LOST}`;
var SETTINGS_SECTION = {
  ns: SETTINGS_ENTRY,
  title: "MPD bundle",
  descriptions: { zh: `MPD 插件包 · ${SECTION_NOTICE}`, en: `MPD bundle · ${SECTION_NOTICE}` },
  fields: SETTINGS_FIELDS
};
function resolveCatalogReader(ctx) {
  try {
    const mounted = serviceOf(ctx, "mpdDsh");
    if (mounted !== undefined)
      return mounted;
  } catch {}
  return createDshAdapter(ctx);
}
function registerSettingsSection(ctx, tui, log, adapterOverride) {
  let namespace = { state: "absent", detail: "settings was not injected" };
  let section;
  const catalogReader = adapterOverride ?? resolveCatalogReader(ctx);
  tui.whenBound("settings", (service, _scope, handle) => {
    const provider = service;
    if (typeof provider?.register !== "function") {
      namespace = { state: "refused", detail: "settings.register is missing" };
      handle.record(namespace);
      return;
    }
    if (configPluginPresent(ctx)) {
      namespace = { state: "absent", detail: `namespace ${SETTINGS_NS} is owned by mpd-config in this composition — the fallback registration was skipped` };
      log.info(`settings namespace ${SETTINGS_NS}: mpd-config owns the registration — fallback skipped (design §10.1)`);
      handle.record(namespace);
      return;
    }
    if (isServed(provider)) {
      namespace = { state: "absent", detail: `namespace ${SETTINGS_NS} is already served by mpd-config — the fallback registration was skipped` };
      log.info(`settings namespace ${SETTINGS_NS} is already served — fallback registration skipped (design §10.1)`);
      handle.record(namespace);
      return;
    }
    const registered = tui.registerSettingsNamespace(SETTINGS_NS, SettingsSchema, { applies: "restart" });
    const measured = registered.outcome();
    namespace = measured.state === "requested" ? { state: "requested", detail: `namespace ${SETTINGS_NS} requested by the fallback (no other registrant) (no host read-back)` } : { state: measured.state, detail: measured.detail };
    handle.record(namespace);
    if (namespace.state === "refused")
      log.warn(`settings namespace ${SETTINGS_NS} not registered: ${namespace.detail ?? ""}`);
  });
  const sectionHandle = tui.registerSettingsSection(async () => {
    let catalog;
    try {
      catalog = await catalogReader.llmCatalog?.();
    } catch {
      catalog = undefined;
    }
    const lists = teamModelOptionLists(catalog);
    const summary = effectiveModelSummary(configServiceOf(ctx));
    log.info(`settings section ${SETTINGS_NS} route options: provider=${lists.source.provider}(${lists.provider.length})` + ` model=${lists.source.model}(${lists.model.length})` + ` reasoningEffort=${lists.source.reasoningEffort}(${lists.reasoningEffort.length})` + ` catalog=${catalog === undefined ? "unavailable" : catalog.degraded === true ? "degraded" : "live"}`);
    section = { state: "requested", detail: `section ${SETTINGS_NS} requested (no host read-back; route options ${lists.source.provider}/${lists.source.model}/${lists.source.reasoningEffort})` };
    return {
      ...SETTINGS_SECTION,
      fields: settingsFields(lists, configServiceOf(ctx)),
      descriptions: { zh: `MPD 插件包 · ${SECTION_NOTICE} · ${summary.zh}`, en: `MPD bundle · ${SECTION_NOTICE} · ${summary.en}` }
    };
  }, ctx);
  return {
    outcome: () => {
      const measured = sectionHandle.outcome();
      const chosen = measured.state === "refused" ? { state: "refused", detail: measured.detail } : section ?? { state: measured.state, detail: measured.detail };
      return {
        id: measured.id,
        state: chosen.state,
        detail: `${chosen.detail ?? ""} · namespace ${SETTINGS_NS}: ${namespace.state}${namespace.detail === undefined ? "" : ` (${namespace.detail})`}`
      };
    }
  };
}

// packages/mpd-tui-plugin/src/panel-dag.ts
var DAG_PANEL_TITLE = "MPD";
var DAG_SECTION_HOST_TITLE = "Host subagents";
var DAG_SECTION_DAG_TITLE = "team DAG";
var DAG_PANEL_REFRESH_MS = 2000;
var DAG_DOUBLE_CLICK_MS = 350;
function dagPageOf(workflow) {
  if (workflow === undefined || !Array.isArray(workflow.tasks))
    return;
  if (workflow.tasks.length === 0 && workflow.team === undefined)
    return;
  const rows = modelRows(workflow);
  rows.push(...modelConsults(workflow));
  const tasks = [];
  for (const task of rows) {
    const id = panelField(task.id, 40);
    if (id === undefined || id === "")
      continue;
    tasks.push({
      id,
      subject: panelField(task.subject, 200) ?? "",
      ...task.description === undefined ? {} : { description: panelField(task.description, 400) ?? "" },
      ...task.kind === undefined ? {} : { kind: panelField(task.kind, 20) ?? "" },
      visual: panelField(task.visual, 20) ?? "open",
      ...task.assignee === undefined ? {} : { assignee: panelField(task.assignee, 60) ?? "" },
      dependencies: (Array.isArray(task.dependencies) ? task.dependencies : []).map((dep) => panelField(dep, 40) ?? "").filter((dep) => dep !== ""),
      depth: typeof task.depth === "number" && Number.isFinite(task.depth) ? Math.max(0, Math.floor(task.depth)) : 0,
      ...typeof task.attempt === "number" && Number.isFinite(task.attempt) ? { attempt: Math.floor(task.attempt) } : {},
      failedDependencies: (Array.isArray(task.failedDependencies) ? task.failedDependencies : []).map((dep) => panelField(dep, 40) ?? "").filter((dep) => dep !== ""),
      ...typeof task.round === "number" && Number.isFinite(task.round) ? { round: Math.floor(task.round) } : {},
      ...task.verdict === undefined ? {} : { verdict: panelField(task.verdict, 60) ?? "" },
      ...task.planned === true ? { planned: true } : {},
      ...task.group === undefined ? {} : { group: panelField(task.group, 60) ?? "" },
      ...task.consult === undefined ? {} : { consult: task.consult }
    });
  }
  if (tasks.length === 0 && workflow.team === undefined)
    return;
  const roster = [];
  if (Array.isArray(workflow.members)) {
    for (const member of workflow.members) {
      roster.push({
        name: panelField(member.name, 40) ?? "?",
        status: panelField(member.status, 20) ?? "unknown",
        done: typeof member.done === "number" ? member.done : 0,
        total: typeof member.total === "number" ? member.total : 0
      });
    }
  }
  const ranks = modelRanks(workflow);
  const ranksSource = workflow.model === undefined ? "local" : workflow.model.report.ranksDerived === true ? "derived-host" : "served-host";
  const groups = [];
  for (const group of workflow.model?.groups ?? []) {
    const id = panelField(group.id, 60);
    if (id === undefined || id === "")
      continue;
    const parentId = group.parentId === null ? null : panelField(group.parentId, 60) ?? null;
    groups.push({
      id,
      label: panelField(group.label, 60) ?? id,
      parentId,
      memberIds: (Array.isArray(group.memberIds) ? group.memberIds : []).map((member) => panelField(member, 60) ?? "").filter((member) => member !== ""),
      depth: typeof group.depth === "number" && Number.isFinite(group.depth) ? Math.max(0, Math.floor(group.depth)) : 0,
      ...group.originTaskId === undefined ? {} : { originTaskId: panelField(group.originTaskId, 60) ?? "" }
    });
  }
  return {
    tasks,
    ...ranks === undefined ? {} : { ranks },
    ...groups.length === 0 ? {} : { groups },
    ranksSource,
    workspace: panelField(workflow.workspace, 200) ?? "",
    teamName: panelField(workflow.team?.name, 60) ?? "(unnamed team)",
    phase: panelField(workflow.team?.phase, 20) ?? "unknown",
    completed: typeof workflow.counts?.completed === "number" ? workflow.counts.completed : 0,
    total: typeof workflow.counts?.total === "number" ? workflow.counts.total : workflow.tasks.length,
    members: roster.length,
    roster: roster.length === 0 ? "roster  (no members)" : "roster  " + roster.map((member) => `${member.status === "running" ? "◐" : "○"}${member.name} ${member.done}/${member.total}`).join(" · "),
    problems: (Array.isArray(workflow.problems) ? workflow.problems : []).map((problem) => panelField(problem, 120) ?? "").filter((problem) => problem !== "")
  };
}
function ranksPhrase(source, layoutDerived) {
  if (source === "derived-host")
    return "derived (host)";
  if (source === "served-host")
    return "served depth (host fallback)";
  return layoutDerived ? "derived" : "served depth";
}
function viewFacts(view) {
  return {
    ranksDerived: view.ranksDerived === true,
    unresolved: Array.isArray(view.unresolved) ? view.unresolved.filter((id) => typeof id === "string") : []
  };
}
var LIST_ROWS = 24;
function boxesFitPanel(view, cols) {
  return boxesFitWidth(view, cols);
}
function dagFooterText(facts) {
  const tokens = [];
  if (facts.vertical !== undefined && facts.vertical.max > 0) {
    tokens.push(`${Math.max(0, Math.floor(facts.vertical.offset)) + 1}/${Math.max(0, Math.floor(facts.vertical.max)) + 1}`);
  }
  if (facts.horizontal !== undefined && facts.horizontal.max > 0) {
    tokens.push(`col ${Math.max(0, Math.floor(facts.horizontal.offset)) + 1}/${Math.max(0, Math.floor(facts.horizontal.max)) + 1}`);
  }
  const place = tokens.length === 0 ? "" : `${tokens.join(" ")} · `;
  return `${place}${PANEL_FULLSCREEN_GLYPH} full · ↑↓/jk · ⏎ pin · esc · ⇧↑↓←→`;
}
function halfBoxRows(hits, dagStart, windowStart, windowRows) {
  const blank = new Set;
  if (!Array.isArray(hits) || hits.length === 0)
    return blank;
  const start = Math.max(0, Math.floor(Number.isFinite(windowStart) ? windowStart : 0));
  const end = start + Math.max(1, Math.floor(Number.isFinite(windowRows) ? windowRows : 1));
  for (const hit of hits) {
    const top = dagStart + hit.row;
    const bottom = dagStart + hit.rowEnd;
    if (bottom < start || top >= end)
      continue;
    if (top >= start && bottom < end)
      continue;
    for (let row = Math.max(top, start);row <= Math.min(bottom, end - 1); row += 1)
      blank.add(row - dagStart);
  }
  return blank;
}
function halfGroupCells(view, dagStart, windowStart, windowRows) {
  const blank = new Map;
  const start = Math.max(0, Math.floor(Number.isFinite(windowStart) ? windowStart : 0));
  const end = start + Math.max(1, Math.floor(Number.isFinite(windowRows) ? windowRows : 1));
  for (const frame of view.groups ?? []) {
    const top = dagStart + frame.row;
    const bottom = dagStart + frame.rowEnd;
    if (bottom < start || top >= end)
      continue;
    if (top >= start && bottom < end)
      continue;
    for (let row = Math.max(top, start);row <= Math.min(bottom, end - 1); row += 1) {
      const local = row - dagStart;
      const cols = new Set;
      if (local === frame.row || local === frame.rowEnd) {
        for (let col = frame.col;col <= frame.colEnd; col += 1)
          cols.add(col);
      } else {
        cols.add(frame.col);
        cols.add(frame.colEnd);
      }
      const held = blank.get(local) ?? new Set;
      for (const col of cols)
        held.add(col);
      blank.set(local, held);
    }
  }
  return blank;
}
function blankCells(spans, cells) {
  const out = [];
  let run = null;
  let col = 0;
  const push2 = (text, tone) => {
    if (run !== null && run.tone === tone)
      run.text += text;
    else {
      run = { text, tone };
      out.push(run);
    }
  };
  for (const span of spans) {
    for (const character of span.text) {
      const width = cellWidth(character);
      if (cells.has(col))
        push2(width > 1 ? "  " : " ", "blank");
      else
        push2(character, span.tone);
      col += width;
    }
  }
  return out;
}
function dagPanelLayout(tasks, cols, focus, rows, servedRanks, groups) {
  const width = Math.max(8, Math.floor(Number.isFinite(cols) ? cols : 8));
  const boxes = layoutBoxesNatural(tasks, focus, rows === undefined ? undefined : { rows }, servedRanks, groups);
  if (boxes !== undefined && boxes.labelOverflow !== true && boxesFitPanel(boxes, width)) {
    return { view: boxes, mode: "boxes", list: false, ...viewFacts(boxes) };
  }
  const collapsed = groups === undefined || groups.length === 0 ? undefined : groups.map((group) => group.id).sort();
  const withCollapse = (view) => collapsed === undefined ? view : { ...view, collapsedGroups: collapsed };
  if (tasks.length > LIST_ROWS) {
    const dense = withCollapse(layoutList(tasks, width, focus, servedRanks));
    return { view: dense, mode: "list", list: true, ...viewFacts(dense) };
  }
  const rail = withCollapse(layoutRail(tasks, width, focus, servedRanks));
  return { view: rail, mode: "rail", list: false, ...viewFacts(rail) };
}
function dagBadge(tasks) {
  let unread = 0;
  let failed = false;
  let blocked = false;
  let running = false;
  for (const task of tasks) {
    if (task.visual === "failed") {
      failed = true;
      unread += 1;
      continue;
    }
    if (task.visual === "blocked") {
      blocked = true;
      unread += 1;
      continue;
    }
    if (task.visual === "running")
      running = true;
  }
  if (failed)
    return { level: "error", unread };
  if (blocked)
    return { level: "warning", unread };
  if (running)
    return { level: "info", unread: 0 };
  return null;
}
function pinnedDetailLines(task, tasks, cols) {
  if (task.consult !== undefined)
    return consultDetailLines(task, task.consult, cols);
  const dependents = tasks.filter((other) => other.dependencies.includes(task.id)).map((other) => other.id);
  const facts = [
    ["subject", task.subject === "" ? "—" : task.subject],
    ...task.description === undefined || task.description === "" ? [] : [["description", task.description]],
    ["id", task.id],
    ["kind", task.kind ?? "—"],
    ["visual", task.visual],
    ["verdict", task.verdict ?? "—"],
    ["failedBy", task.failedDependencies.length === 0 ? "—" : task.failedDependencies.join(",")],
    ["owner", task.assignee ?? "—"],
    ["attempt", task.attempt === undefined ? "—" : String(task.attempt)],
    ["round", task.round === undefined ? "—" : String(task.round)],
    ["blockedBy", task.dependencies.length === 0 ? "—" : task.dependencies.join(",")],
    ["dependents", dependents.length === 0 ? "—" : dependents.join(",")]
  ];
  return facts.map(([label, value]) => panelText(`${label} ${value}`, cols));
}
function isoInstantOf2(milliseconds) {
  const instant = new Date(milliseconds);
  return Number.isFinite(instant.getTime()) ? instant.toISOString() : "—";
}
function consultDetailLines(task, badge, cols) {
  const started = isoInstantOf2(badge.startedAt);
  const facts = [
    ["subject", task.subject === "" ? "—" : task.subject],
    ["id", task.id],
    ["consult", badge.consultId],
    ["role", task.assignee === undefined || task.assignee === "" ? "—" : task.assignee],
    ["state", badge.state === "" ? "—" : badge.state],
    ["started", started],
    ["elapsed", badge.elapsedMs === undefined || !Number.isFinite(badge.elapsedMs) ? "—" : `${String(Math.max(0, Math.round(badge.elapsedMs / 1000)))}s`],
    ["cell", badge.cellId === "" ? "—" : badge.cellId]
  ];
  return facts.map(([label, value]) => panelText(`${label} ${value}`, cols));
}
function dagPanelKeyAction(event, order, focus, pinned = undefined) {
  if (event === undefined)
    return { consumed: false };
  const flags = event.key ?? {};
  const input = event.input;
  const forward = flags.downArrow === true || input === "j" || input === "J";
  const backward = flags.upArrow === true || input === "k" || input === "K";
  if (!forward && !backward) {
    const enter = flags.return_ === true || flags.return === true || input === "\r" || input === `
`;
    if (enter || input === " ")
      return { consumed: true, ...focus === undefined ? {} : { pin: true } };
    if (flags.escape === true || input === "\x1B") {
      return pinned === undefined ? { consumed: false } : { consumed: true, pin: false };
    }
    return { consumed: false };
  }
  if (order.length === 0)
    return { consumed: true };
  const at = focus === undefined ? -1 : order.indexOf(focus);
  const next = at < 0 ? forward ? 0 : order.length - 1 : (at + (forward ? 1 : -1) + order.length) % order.length;
  return { consumed: true, focus: order[next] };
}
var DAG_FALLBACK_ROWS = 24;
var DAG_FOOTER_ROWS = 1;
function scrollRowIntoView(viewport, row, height = 1) {
  if (row < viewport.offset) {
    viewport.scrollTo(row);
    return;
  }
  const last = row + Math.max(1, Math.floor(height)) - 1;
  if (last >= viewport.offset + viewport.viewportRows) {
    viewport.scrollTo(Math.min(last - viewport.viewportRows + 1, viewport.max));
  }
}
function headerFacts(page, cols) {
  const total = Math.max(1, page.total);
  const barCells2 = Math.max(0, Math.min(16, cols - 44));
  const filled = Math.min(barCells2, Math.round(Math.max(0, page.completed) / total * barCells2));
  return {
    facts: [
      { label: "team", value: page.teamName, tone: "chain" },
      { label: "phase", value: page.phase, tone: "dim" },
      { label: "tasks", value: `${page.completed}/${page.total}`, tone: "completed" },
      { label: "members", value: String(page.members), tone: "chain" }
    ],
    bar: DAG_CHROME.barFull.repeat(filled) + DAG_CHROME.barEmpty.repeat(Math.max(0, barCells2 - filled))
  };
}
function dagRowClick(view, row, colOffset, event) {
  const localCol = pointerCol(event);
  if (localCol !== undefined) {
    const col = (Number.isFinite(colOffset) ? Math.max(0, Math.floor(colOffset)) : 0) + localCol;
    const taskId = hitTest(view, row, col);
    if (taskId !== undefined)
      return { taskId, byColumn: true };
    const groupId = hitTestGroup(view, row, col);
    return { ...groupId === undefined ? {} : { groupId }, byColumn: true };
  }
  const band = view.hits.find((candidate) => row >= candidate.row && row <= candidate.rowEnd);
  return { ...band === undefined ? {} : { taskId: band.taskId }, byColumn: false };
}
function pointerCol(event) {
  if (event === null || typeof event !== "object")
    return;
  const col = event.localCol;
  if (typeof col !== "number" || !Number.isFinite(col) || col < 0)
    return;
  return Math.floor(col);
}
var NAME_CHAR = /[a-z0-9_]/u;
function foldName(value) {
  return typeof value === "string" ? value.toLowerCase().replace(/\s+/gu, " ").trim() : "";
}
function nameInside(description, name) {
  let from2 = 0;
  for (;; ) {
    const at = description.indexOf(name, from2);
    if (at < 0)
      return false;
    const before = description.slice(Math.max(0, at - 1), at);
    const after = description.slice(at + name.length, at + name.length + 1);
    if (!NAME_CHAR.test(before) && !NAME_CHAR.test(after))
      return true;
    from2 = at + 1;
  }
}
function agentIdForOwner(snapshot, owner) {
  const wanted = foldName(owner);
  if (wanted === "")
    return;
  try {
    const raw = snapshot?.subagents;
    if (!Array.isArray(raw))
      return;
    let contained;
    for (const entry of raw) {
      if (entry === null || typeof entry !== "object")
        continue;
      const row = entry;
      const agentId = typeof row.agentId === "string" && row.agentId !== "" ? row.agentId : undefined;
      if (agentId === undefined)
        continue;
      const description = foldName(typeof row.description === "string" ? row.description : undefined);
      if (description === "")
        continue;
      if (description === wanted)
        return agentId;
      if (contained === undefined && nameInside(description, wanted))
        contained = agentId;
    }
    return contained;
  } catch {
    return;
  }
}
function hostToast(host, message) {
  if (host === null || host === undefined)
    return;
  const api = host;
  if (typeof api.toast !== "function")
    return;
  try {
    api.toast(message);
  } catch {}
}
function openAgentWorkPage(host, task, options) {
  const owner = task?.assignee;
  const agentId = agentIdForOwner(panelSnapshot(host), owner);
  if (agentId === undefined) {
    hostToast(host, owner === undefined || owner === "" ? `no owner on ${task?.id ?? "that task"} — no agent page` : `no subagent page matches ${owner}`);
    return;
  }
  const reached = options?.openAgentPage?.(agentId) === true;
  if (!reached)
    hostToast(host, `no agent page for ${agentId}`);
}
function createDagPanelComponent(readWorkflow, options) {
  return function MpdTuiDagPanel(props) {
    const kit = panelKit(props?.React, props?.ui);
    if (kit === undefined) {
      return null;
    }
    const measured = usePanelSize(kit.ui, panelFloorColumns("dag"));
    const previousSizes = kit.React.useRef(undefined);
    const contentCols = Math.max(1, panelContentWidth(measured.cols) - 1);
    const snapshot = panelSnapshot(props?.host);
    const sessionId = sessionIdOf(snapshot);
    const cwd = workspaceCwdOf(snapshot);
    let workflow;
    try {
      workflow = readWorkflow(sessionId, cwd);
    } catch {
      workflow = undefined;
    }
    let page;
    try {
      page = dagPageOf(workflow);
    } catch {
      page = undefined;
    }
    useTeamFeed(kit.React, options?.subscribeTeams, undefined, sessionId, cwd);
    const keysArmed = panelKeysArmed(props?.focused, props?.visible, props?.host);
    const focused = kit.React.useState(undefined);
    const cursor = kit.React.useState(undefined);
    const pinned = typeof focused[0] === "string" ? focused[0] : undefined;
    const setPinned = focused[1];
    const pinLive = kit.React.useRef(undefined);
    const pinnedNow = () => typeof pinLive?.current === "string" ? pinLive.current : pinned;
    const movePin = (next) => {
      if (pinLive !== null && pinLive !== undefined)
        pinLive.current = next;
      setPinned(next);
    };
    const cursorId = typeof cursor[0] === "string" ? cursor[0] : undefined;
    const setCursor = cursor[1];
    const cursorLive = kit.React.useRef(undefined);
    const cursorNow = () => typeof cursorLive?.current === "string" ? cursorLive.current : cursorId;
    const moveCursor = (next) => {
      if (cursorLive !== null && cursorLive !== undefined)
        cursorLive.current = next;
      setCursor(next);
    };
    const lastClick = kit.React.useRef(undefined);
    const focus = pinnedNow() ?? cursorNow();
    const windowRows = Math.max(1, (measured.rows ?? DAG_FALLBACK_ROWS) - PANEL_FRAME_BORDER_ROWS - PANEL_TITLE_ROW_ROWS - DAG_FOOTER_ROWS);
    const sizes = { contentRows: previousSizes.current?.contentRows ?? 1, viewportRows: previousSizes.current?.viewportRows ?? windowRows, contentCols, viewportCols: contentCols };
    const layout = page === undefined ? undefined : dagPanelLayout(page.tasks, contentCols, focus, windowRows, page.ranks, page.groups);
    sizes.contentCols = layout?.view.width ?? contentCols;
    usePanelTick(kit, DAG_PANEL_REFRESH_MS, true);
    const animate = layout !== undefined && layout.view.lines.some((row) => row.some((span) => span.tone === "running"));
    const phase = useRunningPhase(kit.ui, animate);
    const order = layout === undefined ? [] : layout.view.hits.map((hit) => hit.taskId);
    const rowIndex = new Map;
    usePanelKeys(kit, props?.host, keysArmed, (event) => {
      const bare = panelKeyEvent(event);
      const gesture = panelScrollGesture(bare);
      if (gesture !== undefined) {
        if (bare?.preventDefault !== undefined)
          bare.preventDefault();
        if (gesture === "top")
          viewport.scrollTo(0);
        else if (gesture === "bottom")
          viewport.scrollTo(Number.MAX_SAFE_INTEGER);
        else if (gesture === "pageUp" || gesture === "pageDown")
          viewport.scrollBy((gesture === "pageUp" ? -1 : 1) * viewport.viewportRows);
        else if (gesture === "colLeft" || gesture === "colUp")
          viewport.scrollColBy(-1);
        else if (gesture === "colRight" || gesture === "colDown")
          viewport.scrollColBy(1);
        else
          viewport.scrollColBy((gesture === "colPageUp" ? -1 : 1) * contentCols);
        return;
      }
      const action = dagPanelKeyAction(bare, order, cursorNow(), pinnedNow());
      if (!action.consumed)
        return;
      if (bare?.preventDefault !== undefined)
        bare.preventDefault();
      if (action.focus !== undefined) {
        moveCursor(action.focus);
        const at = rowIndex.get(action.focus);
        if (at !== undefined)
          scrollRowIntoView(viewport, at, layout?.mode === "boxes" ? layout.view.boxRows : 1);
      }
      if (action.pin === true)
        movePin(cursorNow());
      if (action.pin === false)
        movePin(undefined);
    });
    const children = [];
    let section = [];
    try {
      const now = Date.now();
      section = subagentSectionRows(snapshot, subagentRowFilter(workflow, sessionId, now));
    } catch {
      section = [];
    }
    children.push(surfaceRule(kit, "section-host", DAG_SECTION_HOST_TITLE));
    for (let index = 0;index < section.length; index += 1) {
      const row = section[index];
      if (row === undefined)
        continue;
      children.push(textRow(kit, row.text, {
        key: `sub-${index}`,
        ...row.header === true ? { bold: true } : {},
        ...row.dim === true ? { dim: true } : {},
        maxCells: contentCols
      }));
    }
    children.push(surfaceRule(kit, "section-dag", DAG_SECTION_DAG_TITLE));
    const viewport = usePanelViewport(kit, () => sizes);
    const header = page === undefined ? undefined : headerFacts(page, contentCols);
    const scope = workflow?.source?.scope;
    if (header === undefined && scope === "none") {
      children.push(textRow(kit, `${NO_SESSION_TEAM_MARKER} — \`agent_teams_plan\` binds one here`, { key: "empty-session", dim: true, maxCells: contentCols }));
      const held = workflow?.source?.workspaceTeams;
      if (typeof held === "number" && held > 0) {
        children.push(textRow(kit, `this workspace holds ${held} team(s), none bound to this session`, { key: "empty-session-count", dim: true, maxCells: contentCols }));
      }
    } else if (header !== undefined) {
      const spans = [];
      for (const fact of header.facts)
        spans.push({ text: `${fact.label} `, tone: "dim" }, { text: `${fact.value}  `, tone: fact.tone });
      if (header.bar !== "")
        spans.push({ text: header.bar, tone: "completed" });
      children.push(graphRow(kit, spans.map((span) => ({ text: panelText(span.text, contentCols), tone: span.tone })), { key: "header", cols: contentCols }));
      if (scope === "workspace") {
        children.push(textRow(kit, `${WORKSPACE_SCOPE_MARKER}: no session id on this surface, showing the workspace's newest team`, { key: "scope", dim: true, maxCells: contentCols }));
      }
      if (page !== undefined && (workflow?.tasks.length ?? 0) === 0) {
        children.push(textRow(kit, page.roster, { key: "roster", dim: true, maxCells: contentCols }));
        children.push(textRow(kit, scope === "session" ? "this session's team has no tasks yet — `agent_teams_plan` posts them" : "the workspace's team has no tasks yet — `agent_teams_plan` posts them", { key: "empty-board", dim: true, maxCells: contentCols }));
      }
    } else if (scope === "session") {
      children.push(textRow(kit, "this session's team has no tasks yet — `agent_teams_plan` posts them", { key: "empty-session-board", dim: true, maxCells: contentCols }));
    } else {
      children.push(textRow(kit, "no team in this workspace — `agent_teams_plan` stages one", { key: "empty", dim: true, maxCells: contentCols }));
    }
    if (layout !== undefined && page !== undefined) {
      const baseGlyph = DAG_TONE_GLYPH.running ?? "◐";
      const breathe = runningGlyph(phase);
      const breathing = breathe !== baseGlyph;
      const dagStart = children.length;
      const blankRows = layout.mode === "boxes" ? halfBoxRows(layout.view.hits, dagStart, viewport.offset, windowRows) : new Set;
      const cutFrameCells = layout.mode === "boxes" ? halfGroupCells(layout.view, dagStart, viewport.offset, windowRows) : new Map;
      for (let index = 0;index < layout.view.lines.length; index += 1) {
        for (const candidate of layout.view.hits) {
          if (index >= candidate.row && index <= candidate.rowEnd && !rowIndex.has(candidate.taskId))
            rowIndex.set(candidate.taskId, children.length);
        }
        const row = layout.view.lines[index];
        const running = row.some((span) => span.tone === "running");
        const phased = running && breathing ? row.map((span) => span.text.includes(baseGlyph) ? { text: span.text.replace(baseGlyph, breathe), tone: span.tone } : span) : row;
        const cutFrame = cutFrameCells.get(index);
        const spans = blankRows.has(index) ? [{ text: " ".repeat(contentCols), tone: "blank" }] : sliceSpans(cutFrame === undefined ? phased : blankCells(phased, cutFrame), viewport.colOffset, contentCols);
        children.push(graphRow(kit, spans, {
          key: `row-${index}`,
          cols: contentCols,
          onClick: (event) => {
            const resolved = dagRowClick(layout.view, index, viewport.colOffset, event);
            const at = Date.now();
            if (resolved.taskId === undefined) {
              movePin(undefined);
              lastClick.current = undefined;
              return;
            }
            const taskId = resolved.taskId;
            const previous = lastClick.current;
            if (previous !== undefined && previous.taskId === taskId && at - previous.at <= DAG_DOUBLE_CLICK_MS) {
              movePin(undefined);
              if (cursorNow() === taskId)
                moveCursor(undefined);
              lastClick.current = undefined;
              openAgentWorkPage(props?.host, page?.tasks.find((task) => task.id === taskId), options);
              return;
            }
            if (taskId === pinnedNow()) {
              movePin(undefined);
              if (cursorNow() === taskId)
                moveCursor(undefined);
              lastClick.current = undefined;
              return;
            }
            movePin(taskId);
            moveCursor(taskId);
            lastClick.current = { taskId, at };
          }
        }));
      }
      if (viewport.colOverflow) {
        const coreRail = viewportRail;
        const rail = typeof coreRail === "function" ? coreRail(kit, viewport, contentCols) : textRow(kit, gutterCellsX(viewport.colOffset, sizes.contentCols ?? contentCols, contentCols), { key: "hrail", tone: "edge", maxCells: contentCols });
        if (rail !== undefined)
          children.push(rail);
      }
      const consultIds = new Set(page.tasks.filter((task) => task.consult !== undefined).map((task) => task.id));
      const taskNodes = order.filter((id) => !consultIds.has(id)).length;
      const consultNodes = order.length - taskNodes;
      const consultsPhrase = consultNodes === 0 ? "" : ` · ${String(consultNodes)} consult${consultNodes === 1 ? "" : "s"}`;
      children.push(textRow(kit, `view ${layout.mode}${layout.list ? " (dense)" : ""} · ${String(taskNodes)} tasks${consultsPhrase} · ranks ${ranksPhrase(page.ranksSource, layout.ranksDerived)}`, { key: "mode", dim: true, maxCells: contentCols }));
      if (layout.unresolved.length > 0) {
        children.push(textRow(kit, `unresolved blockers: ${layout.unresolved.join(", ")}`, { key: "unresolved", tone: "warning", maxCells: contentCols }));
      }
      if (layout.view.cycles.length > 0) {
        children.push(textRow(kit, `dependency cycle: ${layout.view.cycles.join(", ")}`, { key: "cycle", tone: "failed", maxCells: contentCols }));
      }
    }
    const pinnedTask = pinned === undefined ? undefined : page?.tasks.find((task) => task.id === pinned);
    if (pinnedTask !== undefined) {
      children.push(textRow(kit, `${DAG_CHROME.pinMarker} ${pinnedTask.id}`, { key: "pin-head", tone: "focus", bold: true, maxCells: contentCols }));
      let detailRow = 0;
      for (const line of pinnedDetailLines(pinnedTask, page?.tasks ?? [], contentCols)) {
        children.push(textRow(kit, line, { key: `pin-${detailRow}`, dim: true, maxCells: contentCols }));
        detailRow += 1;
      }
    }
    let arrow = [];
    try {
      arrow = legendLines(contentCols);
    } catch {
      arrow = [];
    }
    let legendRow = 0;
    for (const line of legendLinesFor(contentCols, arrow)) {
      children.push(textRow(kit, line, { key: `legend-${legendRow}`, dim: true, maxCells: contentCols }));
      legendRow += 1;
    }
    const contentRows = Math.max(children.length, 1);
    sizes.contentRows = contentRows;
    sizes.viewportRows = windowRows;
    previousSizes.current = { contentRows, viewportRows: windowRows };
    const scroller = viewport;
    const wheelBound = (boundKit, rows) => boundKit.React.createElement(boundKit.ui.Box, { key: "scroll", flexDirection: "column", onWheel: (event) => {
      swallowWheelEvent(event);
      scroller.onWheel(event);
    } }, ...rows);
    const footer = textRow(kit, dagFooterText({
      ...scroller.overflow ? { vertical: { offset: scroller.offset, max: scroller.max } } : {},
      ...scroller.colOverflow ? { horizontal: { offset: scroller.colOffset, max: scroller.colMax } } : {}
    }), { key: "keys", dim: true, maxCells: contentCols });
    const body = panelViewportBody(kit, children, scroller, true, wheelBound);
    const titleRow = usePanelTitleRow(kit, { key: "title", title: DAG_PANEL_TITLE, cols: contentCols, ...options?.openFullscreen === undefined ? {} : { open: options.openFullscreen } });
    return panelFrame(kit, "", [titleRow, ...body, footer], { onWheel: (event) => {
      swallowWheelEvent(event);
      scroller.onWheel(event);
    } });
  };
}

// packages/mpd-tui-plugin/src/panel-attention.ts
var WATCHDOG_BADGE_POLL_MS = 5000;
function sameBadge(left, right) {
  if (left === null || right === null)
    return left === right;
  return left.level === right.level && left.unread === right.unread;
}
function attentionBadge(workflow) {
  if (workflow === undefined)
    return null;
  const fromTasks = dagBadge(workflow.tasks);
  const teamId = workflow.team?.id;
  const holds = teamId !== undefined && Array.isArray(workflow.holds) ? workflow.holds.filter((held) => held === teamId).length : 0;
  if (fromTasks === null)
    return holds > 0 ? { level: "warning", unread: holds } : null;
  if (holds > 0 && fromTasks.level === "info")
    return { level: "warning", unread: Math.max(fromTasks.unread, holds) };
  return fromTasks;
}
function watchdogAttentionBadge(view) {
  const held = view.holds.length;
  const unread = view.unread.length;
  if (held === 0 && unread === 0)
    return null;
  return { level: held > 0 ? "warning" : "info", unread: held + unread };
}
function armPanelAttention(deps) {
  let last = null;
  let settled = false;
  let lastWatchdog = null;
  let settledWatchdog = false;
  let opened = false;
  let wasLive = false;
  let stopped = false;
  let pollTimer = undefined;
  let release;
  let badgeMissing = false;
  const id = () => {
    try {
      return deps.panelId();
    } catch {
      return;
    }
  };
  const watchdogId = () => {
    if (deps.watchdogPanelId === undefined)
      return;
    try {
      return deps.watchdogPanelId();
    } catch {
      return;
    }
  };
  const read = () => {
    try {
      return deps.readWorkflow();
    } catch {
      return;
    }
  };
  const readWatchdog = () => {
    if (deps.readWatchdog === undefined)
      return { holds: [], unread: [] };
    try {
      return deps.readWatchdog();
    } catch {
      return { holds: [], unread: [] };
    }
  };
  const publishTo = (address, next) => {
    if (address === undefined)
      return false;
    try {
      const accepted = deps.badgePanel(address, next);
      if (accepted === undefined && !badgeMissing) {
        badgeMissing = true;
        deps.log.debug(`panel badge: ${address} has no badge member on this host; the panel keeps its tab chip only`);
      }
      return accepted;
    } catch {
      return false;
    }
  };
  const publish = (next) => publishTo(id(), next);
  const publishBadges = (workflow) => {
    const next = attentionBadge(workflow);
    if (!settled || !sameBadge(last, next)) {
      const result = publish(next);
      if (result === true || result === undefined && badgeMissing) {
        last = next;
        settled = true;
      }
    }
    if (deps.readWatchdog !== undefined) {
      const watchdogAddress = watchdogId();
      const nextWatchdog = watchdogAttentionBadge(readWatchdog());
      if (watchdogAddress !== undefined && (!settledWatchdog || !sameBadge(lastWatchdog, nextWatchdog))) {
        const result = publishTo(watchdogAddress, nextWatchdog);
        if (result === true || result === undefined && badgeMissing) {
          lastWatchdog = nextWatchdog;
          settledWatchdog = true;
        }
      }
    }
  };
  const observeBadges = () => {
    if (stopped)
      return;
    publishBadges(read());
  };
  const observe = (event) => {
    if (stopped)
      return;
    const workflow = read();
    publishBadges(workflow);
    const live = workflow !== undefined && workflow.tasks.length > 0;
    const appeared = live && !wasLive;
    wasLive = live;
    if (!event || !deps.autoOpen || opened || deps.autoOpenLatch?.spent === true || !appeared)
      return;
    const address = id();
    if (address === undefined)
      return;
    opened = true;
    if (deps.autoOpenLatch !== undefined)
      deps.autoOpenLatch.spent = true;
    try {
      if (deps.openPanel(address))
        deps.log.info(`panel auto-open: opened ${address} on the first live team`);
      else
        deps.log.debug(`panel auto-open: the host refused the one auto-open of ${address}; the panel stays reachable through the command and the panel bar`);
    } catch (error) {
      deps.log.debug(`panel auto-open: the open of ${address} threw (${String(error?.message ?? error)}); the panel stays reachable through the command and the panel bar`);
    }
  };
  const attach = () => {
    const previous = release;
    release = undefined;
    if (previous !== undefined) {
      try {
        previous();
      } catch {}
    }
    let subscribe;
    try {
      subscribe = deps.feed === undefined ? undefined : deps.feed();
    } catch {
      subscribe = undefined;
    }
    if (typeof subscribe !== "function")
      return;
    try {
      release = subscribe(() => observe(true));
    } catch {
      release = undefined;
    }
  };
  attach();
  observe(false);
  if (deps.readWatchdog !== undefined) {
    const period = deps.watchdogPollMs ?? WATCHDOG_BADGE_POLL_MS;
    if (period > 0) {
      try {
        pollTimer = setInterval(() => observeBadges(), period);
        const unref = pollTimer.unref;
        if (typeof unref === "function")
          unref.call(pollTimer);
      } catch {
        pollTimer = undefined;
      }
    }
  }
  return {
    observe,
    resubscribe() {
      if (stopped)
        return;
      attach();
      observe(false);
    },
    current() {
      return last;
    },
    opened() {
      return opened;
    },
    stop() {
      if (stopped)
        return;
      stopped = true;
      if (pollTimer !== undefined) {
        try {
          clearInterval(pollTimer);
        } catch {}
        pollTimer = undefined;
      }
      const disposer = release;
      release = undefined;
      if (disposer === undefined)
        return;
      try {
        disposer();
      } catch {}
    }
  };
}
function panelsSummaryLine(facts) {
  const ids = ["team=" + (facts.teamId ?? "unregistered"), "workmate=" + (facts.workmateId ?? "unregistered")];
  return "panels: " + ids.join(" ") + " · " + (facts.seamBound ? "seam bound" : "no panel seam") + " · keeper " + facts.keeper.state + " — " + facts.keeper.detail;
}

// packages/mpd-tui-plugin/src/dashboard-key.ts
var DASHBOARD_KEY_VIEW = "mpd-tui-keyhook";
var DASHBOARD_KEY_MAX_ROWS = 1;
function reactHooksOf(value) {
  if (value === undefined || value === null)
    return;
  const candidate = value;
  if (typeof candidate.useState !== "function")
    return;
  if (typeof candidate.useEffect !== "function")
    return;
  if (typeof candidate.createElement !== "function")
    return;
  return candidate;
}
function readHostInputBus(tui) {
  try {
    return readHostStdinValue(tui.hostInput()?.useStdin());
  } catch (error) {
    return { detail: `the host stdin hook threw: ${String(error?.message ?? error)}` };
  }
}
function interceptDashboardKey(event, deps) {
  const candidate = event;
  if (candidate === undefined || candidate === null)
    return false;
  if (candidate.input !== "a")
    return false;
  const key = candidate.key;
  if (key === undefined || key === null)
    return false;
  if (key.ctrl !== true || key.meta === true)
    return false;
  if (!deps.enabled())
    return false;
  if (!deps.mergedSceneAvailable())
    return false;
  const workflow = deps.readWorkflow();
  if (workflow === undefined || workflow.team === undefined || workflow.tasks.length === 0)
    return false;
  const stop = candidate.stopImmediatePropagation;
  if (typeof stop !== "function")
    return false;
  stop.call(event);
  const opened = deps.openMergedScene();
  deps.log.debug(`Ctrl+A takeover: ${opened ? "opened" : "FAILED to open"} ${SUBAGENT_SCENE_ID} (${workflow.tasks.length} task(s))`);
  return true;
}
function readDashboardWorkflow(workspaceRoot, holds, teamViews, teamRecords, teams, sessionId, cwd) {
  try {
    const workspace = workspaceRoot(sessionId, cwd);
    if (workspace === "")
      return;
    let holdIds = [];
    try {
      holdIds = holds(workspace) ?? [];
    } catch {
      holdIds = [];
    }
    let records = [];
    try {
      records = teamRecords?.(workspace) ?? [];
    } catch {
      records = [];
    }
    let views = [];
    try {
      views = teamViews?.(workspace) ?? [];
    } catch {
      views = [];
    }
    let service;
    try {
      service = teams?.();
    } catch {
      service = undefined;
    }
    return readScopedWorkflow({
      workspace,
      ...sessionId === undefined || sessionId === "" ? {} : { sessionId },
      holds: holdIds,
      ...service === undefined ? {} : { teams: service },
      records,
      views
    });
  } catch {
    return;
  }
}
function createDashboardKeyComponent(tui, deps) {
  return function MpdTuiDashboardKey(props) {
    const React = reactHooksOf(props?.React);
    if (React === undefined) {
      return null;
    }
    const ui = props?.ui;
    const armed = React.useState(0);
    const setArmed = armed[1];
    React.useEffect(() => tui.whenHostInput(() => setArmed((previous) => previous + 1), { updates: true }), []);
    const bus = readHostInputBus(tui);
    const emitter = bus.emitter;
    const unavailable = bus.detail;
    React.useEffect(() => {
      if (emitter === undefined) {
        if (unavailable !== undefined)
          deps.log.debug(`Ctrl+A takeover: ${unavailable}`);
        return;
      }
      const listener = (event) => {
        try {
          interceptDashboardKey(event, deps);
        } catch (error) {
          deps.log.debug(`Ctrl+A takeover handler failed: ${String(error?.message ?? error)}`);
        }
      };
      try {
        emitter.prependListener("input", listener);
      } catch {
        return;
      }
      return () => {
        try {
          emitter.removeListener("input", listener);
        } catch {}
      };
    }, [emitter, unavailable]);
    if (typeof ui?.Box !== "function")
      return null;
    return React.createElement(ui.Box, {}, null);
  };
}
function registerDashboardKey(ctx, tui, deps) {
  const view = tui.registerStatusComponent({
    key: DASHBOARD_KEY_VIEW,
    component: createDashboardKeyComponent(tui, deps),
    maxRows: DASHBOARD_KEY_MAX_ROWS,
    identity: ctx,
    label: "mpd-tui Ctrl+A keyhook"
  });
  return { outcome: () => view.outcome() };
}

// packages/mpd-tui-plugin/src/panel.ts
var PANEL_SLUG = "team";
var PANEL_TITLE = "MPD";
var PANEL_ICON = "❖";
var PANEL_MIN_COLUMNS = 28;
var PANEL_ORDER = 10;
var PANEL_DESCRIPTOR_FROZEN = {
  apiVersion: 1,
  id: PANEL_SLUG,
  title: PANEL_TITLE,
  icon: PANEL_ICON,
  minColumns: PANEL_MIN_COLUMNS,
  order: PANEL_ORDER
};
function takeoverArmed(seamBound, savedKnob, floor) {
  if (seamBound)
    return false;
  return typeof savedKnob === "boolean" ? savedKnob : floor;
}
function createPanelComponent(readWorkflow, options) {
  return createDagPanelComponent(readWorkflow, {
    ...options?.openFullscreen === undefined ? {} : { openFullscreen: options.openFullscreen },
    ...options?.openAgentPage === undefined ? {} : { openAgentPage: options.openAgentPage },
    ...options?.subscribeTeams === undefined ? {} : { subscribeTeams: options.subscribeTeams }
  });
}
function registerPanelSurface(tui, deps) {
  const panel = deps.enabled ? tui.registerPanel({
    ...PANEL_DESCRIPTOR_FROZEN,
    component: createPanelComponent(deps.readWorkflow, {
      openFullscreen: deps.openFullscreenScene ?? (() => deps.openMergedScene()),
      ...deps.openAgentPage === undefined ? {} : { openAgentPage: deps.openAgentPage },
      ...deps.subscribeTeams === undefined ? {} : { subscribeTeams: deps.subscribeTeams }
    })
  }) : undefined;
  return {
    panel,
    registered: () => panel !== undefined && panel.id() !== undefined,
    id: () => panel?.id(),
    outcome: () => {
      if (panel !== undefined)
        return panel.outcome();
      return tui.skipped("panels", "the sidebar panel is disabled by the mpd-tui row config (panel: false)").outcome();
    },
    openOrScene: () => {
      const id = panel?.id();
      if (!tui.panelSeamBound() || id === undefined) {
        const refused = panel !== undefined && tui.panelSeamBound() && panel.outcome().state === "refused";
        return { outcome: refused ? "refused" : "unavailable", sceneOpened: deps.openMergedScene() };
      }
      if (typeof tui.panels()?.open !== "function") {
        deps.log.debug(`the bound panel seam exposes no open() member; using the full-screen merged scene`);
        return { outcome: "unavailable", sceneOpened: deps.openMergedScene() };
      }
      const result = tui.openPanel(id);
      if (result.opened() === true)
        return { outcome: "opened", sceneOpened: false };
      deps.log.debug(`panel open(${id}) refused; falling back to the full-screen merged scene`);
      return { outcome: "fallback", sceneOpened: deps.openMergedScene() };
    }
  };
}
function panelStatusLine(outcome, id) {
  if (outcome === "opened")
    return t("panel.opened", { id: id ?? "?" });
  if (outcome === "fallback")
    return t("panel.fallback", { id: id ?? "?" });
  if (outcome === "refused")
    return t("panel.refused");
  return t("panel.unavailable");
}

// packages/mpd-tui-plugin/src/panel-workmate.ts
import { lstatSync, readdirSync as readdirSync5, readFileSync as readFileSync5 } from "node:fs";
import { join as join7 } from "node:path";
var WORKMATE_PANEL_ID = WORKMATE_PANEL_SLUG;
var WORKMATE_PANEL_TITLE = "MPD workmate";
var WORKMATE_PANEL_ICON = "⬢";
var WORKMATE_PANEL_ORDER = 12;
var WORKMATE_PANEL_REFRESH_MS = 2000;
var WORKMATE_PANEL_DESCRIPTOR_FROZEN = {
  apiVersion: 1,
  id: WORKMATE_PANEL_ID,
  title: WORKMATE_PANEL_TITLE,
  icon: WORKMATE_PANEL_ICON,
  minColumns: WORKMATE_PANEL_MIN_COLUMNS,
  order: WORKMATE_PANEL_ORDER
};
var WORKMATE_FALLBACK_ROWS = 24;
function scrollRowIntoView2(viewport, row) {
  if (row < viewport.offset) {
    viewport.scrollTo(row);
    return;
  }
  if (row >= viewport.offset + viewport.viewportRows)
    viewport.scrollTo(row - viewport.viewportRows + 1);
}
var ARCHIVE_DIR = ".archive";
var MAX_ENTRIES = 200;
var NOTE_CELLS = 120;
function readJsonObject(path) {
  try {
    const parsed = JSON.parse(readFileSync5(path, "utf8"));
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed))
      return;
    return parsed;
  } catch {
    return;
  }
}
function readFirstLine(path) {
  try {
    const lines = readFileSync5(path, "utf8").split(`
`);
    for (const line of lines) {
      const bare = line.replace(/^[#>\s*-]+/u, "").trim();
      if (bare === "")
        continue;
      const shown = panelField(bare, NOTE_CELLS);
      if (shown !== undefined && shown !== "")
        return shown;
    }
    return;
  } catch {
    return;
  }
}
function readEntry(root, key) {
  const dir = join7(root, key);
  try {
    lstatSync(dir);
  } catch {
    return;
  }
  const meta = readJsonObject(join7(dir, "meta.json"));
  if (meta === undefined)
    return;
  const note = readFirstLine(join7(dir, "note.md"));
  const shownKey = panelField(key, 60) ?? key;
  const name = panelField(meta.name, 60) ?? shownKey;
  const base = panelField(meta.baseName, 60);
  const description = panelField(meta.description, 120);
  const updatedAt = panelField(meta.updatedAt, 40);
  const provider = panelField(meta.provider, 40);
  const model = panelField(meta.model, 60);
  const route = model === undefined ? provider : provider === undefined ? model : `${provider}/${model}`;
  return {
    key: shownKey,
    name,
    base: base === undefined || base === "" ? "(unknown base)" : base,
    ...description === undefined ? {} : { description },
    ...note === undefined ? {} : { note },
    ...typeof meta.uses === "number" && Number.isFinite(meta.uses) ? { uses: Math.max(0, Math.floor(meta.uses)) } : {},
    ...updatedAt === undefined ? {} : { updatedAt },
    readonlyBase: meta.readonly === true,
    ...route === undefined || route === "" ? {} : { route }
  };
}
function readWorkmateLibrary(home) {
  const root = join7(panelField(home, 400) ?? "", ".mpd", "workmate");
  const problems = [];
  let keys = [];
  try {
    keys = readdirSync5(root, { withFileTypes: true }).filter((entry) => (entry.isDirectory() || entry.isSymbolicLink()) && !entry.name.startsWith(".")).map((entry) => entry.name);
  } catch {
    return { entries: [], archived: 0, root, problems };
  }
  const entries = [];
  for (const key of keys) {
    if (entries.length >= MAX_ENTRIES) {
      problems.push(`library truncated at ${MAX_ENTRIES} instances`);
      break;
    }
    try {
      const entry = readEntry(root, key);
      if (entry === undefined) {
        problems.push(`${panelField(key, 40) ?? "?"}: no meta.json (orphan directory)`);
        continue;
      }
      entries.push(entry);
    } catch {
      problems.push(`${panelField(key, 40) ?? "?"}: unreadable`);
    }
  }
  entries.sort((left, right) => {
    const byTime = (right.updatedAt ?? "").localeCompare(left.updatedAt ?? "");
    return byTime !== 0 ? byTime : left.key.localeCompare(right.key);
  });
  let archived = 0;
  try {
    archived = readdirSync5(join7(root, ARCHIVE_DIR), { withFileTypes: true }).filter((entry) => entry.isDirectory()).length;
  } catch {
    archived = 0;
  }
  return { entries, archived, root, problems };
}
function headerLine(library, cols) {
  const counts = `${library.entries.length} instance${library.entries.length === 1 ? "" : "s"}${library.archived > 0 ? ` · ${library.archived} archived` : ""}`;
  return panelText(`${counts} · read-only`, cols);
}
function entryLines(entry, cols) {
  const title = `${DAG_CHROME.pinMarker} ${entry.name} · ${entry.key}`;
  const base = `base ${entry.base}${entry.readonlyBase ? " (read-only)" : ""}${entry.route === undefined ? "" : ` · ${entry.route}`}`;
  const uses = `uses ${entry.uses ?? 0}${entry.updatedAt === undefined ? "" : ` · updated ${entry.updatedAt}`}`;
  const rows = [title, base, uses];
  if (entry.description !== undefined && entry.description !== "")
    rows.push(entry.description);
  if (entry.note !== undefined)
    rows.push(entry.note);
  return rows.map((row) => panelText(row, cols));
}
function createWorkmatePanelComponent(readLibrary, options) {
  return function MpdTuiWorkmatePanel(props) {
    const kit = panelKit(props?.React, props?.ui);
    if (kit === undefined) {
      return null;
    }
    const measured = usePanelSize(kit.ui, panelFloorColumns("workmate"));
    const contentCols = Math.max(1, panelContentWidth(measured.cols) - 1);
    let library;
    try {
      library = readLibrary();
    } catch {
      library = { entries: [], archived: 0, root: "", problems: ["library unreadable"] };
    }
    const cursor = kit.React.useState(undefined);
    const cursorKey = typeof cursor[0] === "string" ? cursor[0] : undefined;
    const setCursor = cursor[1];
    const keysArmed = panelKeysArmed(props?.focused, props?.visible, props?.host);
    usePanelTick(kit, WORKMATE_PANEL_REFRESH_MS, true);
    const order = library.entries.map((entry) => entry.key);
    const rowIndex = new Map;
    const sizes = { contentRows: 1, viewportRows: 1 };
    const windowRows = Math.max(1, (measured.rows ?? WORKMATE_FALLBACK_ROWS) - PANEL_CHROME_ROWS - PANEL_TITLE_ROW_ROWS);
    const viewport = usePanelViewport(kit, () => sizes);
    usePanelKeys(kit, props?.host, keysArmed, (event) => {
      const bare = event;
      if (bare === null || bare === undefined || typeof bare !== "object")
        return;
      const gesture = panelScrollKey(bare);
      if (gesture !== undefined) {
        if (typeof bare.preventDefault === "function")
          bare.preventDefault();
        if (gesture === "top")
          viewport.scrollTo(0);
        else if (gesture === "bottom")
          viewport.scrollTo(Number.MAX_SAFE_INTEGER);
        else
          viewport.scrollBy((gesture === "pageUp" ? -1 : 1) * viewport.viewportRows);
        return;
      }
      const flags = bare.key ?? {};
      const input = typeof bare.input === "string" ? bare.input : "";
      const forward = flags.downArrow === true || input === "j" || input === "J";
      const backward = flags.upArrow === true || input === "k" || input === "K";
      if (!forward && !backward)
        return;
      if (order.length === 0)
        return;
      if (typeof bare.preventDefault === "function")
        bare.preventDefault();
      const at = cursorKey === undefined ? -1 : order.indexOf(cursorKey);
      const next = at < 0 ? forward ? 0 : order.length - 1 : (at + (forward ? 1 : -1) + order.length) % order.length;
      setCursor(order[next]);
      const row = rowIndex.get(order[next]);
      if (row !== undefined)
        scrollRowIntoView2(viewport, row);
    });
    const children = [textRow(kit, headerLine(library, contentCols), { key: "header", dim: true, maxCells: contentCols })];
    if (library.entries.length === 0) {
      children.push(textRow(kit, "no workmates yet — `mpd_workmate_init` creates one", { key: "empty", dim: true, maxCells: contentCols }));
      if (library.root !== "")
        children.push(textRow(kit, `library ${library.root}`, { key: "root", dim: true, maxCells: contentCols }));
    } else {
      for (const entry of library.entries) {
        const focused = entry.key === cursorKey;
        const rows = entryLines(entry, contentCols);
        rowIndex.set(entry.key, children.length);
        for (let index = 0;index < rows.length; index += 1) {
          children.push(textRow(kit, rows[index], {
            key: `${entry.key}-${index}`,
            bold: index === 0,
            dim: index !== 0,
            ...index !== 0 ? {} : { tone: focused ? "focus" : "chain" },
            maxCells: contentCols
          }));
        }
        children.push(kit.React.createElement(kit.ui.Text, { key: `${entry.key}-gap` }, ""));
      }
      let problemRow = 0;
      for (const problem of library.problems) {
        children.push(textRow(kit, problem, { key: `p-${problemRow}`, tone: "failed", maxCells: contentCols }));
        problemRow += 1;
      }
    }
    const contentRows = Math.max(children.length, 1);
    const band = clampScroll(viewport.offset, contentRows, viewport.viewportRows);
    sizes.contentRows = contentRows;
    sizes.viewportRows = windowRows;
    const scroller = viewport;
    const wheelBound = (boundKit, rows) => boundKit.React.createElement(boundKit.ui.Box, { key: "scroll", flexDirection: "column", onWheel: (event) => {
      swallowWheelEvent(event);
      scroller.onWheel(event);
    } }, ...rows);
    const footer = textRow(kit, `${PANEL_FULLSCREEN_GLYPH} fullscreen · ↑↓/jk move · PgUp/PgDn${scroller.overflow ? ` ${scroller.offset + 1}/${scroller.max + 1}` : ""}`, { key: "keys", dim: true, maxCells: contentCols });
    const body = panelViewportBody(kit, children, scroller, true, wheelBound);
    const titleRow = usePanelTitleRow(kit, { key: "title", title: WORKMATE_PANEL_TITLE, cols: contentCols, ...options?.openFullscreen === undefined ? {} : { open: options.openFullscreen } });
    return panelFrame(kit, WORKMATE_PANEL_TITLE, [titleRow, ...body, footer], { onWheel: (event) => {
      swallowWheelEvent(event);
      scroller.onWheel(event);
    } });
  };
}
function registerWorkmatePanel(tui, deps) {
  const panel = deps.enabled ? tui.registerPanel({
    ...WORKMATE_PANEL_DESCRIPTOR_FROZEN,
    component: createWorkmatePanelComponent(() => readWorkmateLibrary(deps.home()), { openFullscreen: () => deps.openScene() })
  }) : undefined;
  return {
    panel,
    registered: () => panel !== undefined && panel.id() !== undefined,
    id: () => panel?.id(),
    outcome: () => {
      if (panel !== undefined)
        return panel.outcome();
      return tui.skipped("panels", "the workmate sidebar page is disabled by the mpd-tui row config (workmate: false)").outcome();
    },
    openScene: () => deps.openScene()
  };
}

// packages/mpd-tui-plugin/src/panel-watchdog.ts
var WATCHDOG_PANEL_ID = WATCHDOG_PANEL_SLUG;
var WATCHDOG_PANEL_TITLE = "MPD watchdog";
var WATCHDOG_PANEL_ICON = "⚠";
var WATCHDOG_PANEL_ORDER = 13;
var WATCHDOG_PANEL_REFRESH_MS = 2000;
var WATCHDOG_FALLBACK_ROWS = 24;
var WATCHDOG_FOOTER_ROWS = 1;
var WATCHDOG_PANEL_DESCRIPTOR_FROZEN = {
  apiVersion: 1,
  id: WATCHDOG_PANEL_ID,
  title: WATCHDOG_PANEL_TITLE,
  icon: WATCHDOG_PANEL_ICON,
  minColumns: WATCHDOG_PANEL_MIN_COLUMNS,
  order: WATCHDOG_PANEL_ORDER
};
function incidentAge(at, now) {
  if (typeof at !== "number" || !Number.isFinite(at) || at <= 0)
    return "?";
  const delta = Math.max(0, now - at);
  if (delta < 1000)
    return "<1s";
  if (delta < 60000)
    return `${String(Math.floor(delta / 1000))}s`;
  if (delta < 3600000)
    return `${String(Math.floor(delta / 60000))}m`;
  if (delta < 86400000)
    return `${String(Math.floor(delta / 3600000))}h`;
  return `${String(Math.floor(delta / 86400000))}d`;
}
function watchdogTeamRows(view, readTeam2) {
  const ids = new Set;
  for (const team2 of view.holds)
    ids.add(team2);
  for (const record of view.unread)
    ids.add(record.teamId);
  let team;
  try {
    team = readTeam2?.();
  } catch {
    team = undefined;
  }
  const rows = [];
  for (const id of [...ids].sort((left, right) => left.localeCompare(right))) {
    rows.push({ id, held: view.holds.includes(id), phase: team !== undefined && team.id === id ? team.phase : "?" });
  }
  return rows;
}
function watchdogTeamLine(row) {
  return row.held ? t("watchdog.panelTeamHeld", { team: row.id, phase: row.phase }) : t("watchdog.panelTeamIdle", { team: row.id, phase: row.phase });
}
function watchdogIncidentLines(record, now) {
  const acknowledged = record.acknowledgedBy.includes("mpd-tui");
  return {
    first: `${record.kind} · ${incidentAge(record.at, now)} · ${acknowledged ? "✓" : "○"}`,
    second: [record.teamId, record.taskId ?? "", record.attemptId ?? ""].filter((part) => part !== "").join(" · "),
    third: [
      t("watchdog.panelCause", { cause: record.cause.kind, ms: record.cause.ms }),
      t("watchdog.panelHold", { outcome: record.hold }),
      ...record.cause.release === undefined ? [] : [t("watchdog.panelReleased", { how: record.cause.release })]
    ].join(" · ")
  };
}
function watchdogAckPress(press) {
  if (press.unread.length === 0)
    return { flash: t("watchdog.panelAckNoop"), lastAck: press.lastAck };
  const retireable = press.unread.filter((record) => typeof record.at === "number" && Number.isFinite(record.at));
  const upTo = retireable.reduce((max, record) => Math.max(max, record.at), 0);
  if (upTo <= press.lastAck)
    return { flash: t("watchdog.panelAckNoop"), lastAck: press.lastAck };
  try {
    const result = press.acknowledge(upTo);
    if (result.ok) {
      return { flash: t("watchdog.panelAckDone", { n: retireable.length }), lastAck: Math.max(press.lastAck, upTo) };
    }
    return { flash: t("watchdog.panelAckFailed", { error: result.error ?? "?" }), lastAck: press.lastAck };
  } catch (error) {
    return { flash: t("watchdog.panelAckFailed", { error: String(error?.message ?? error) }), lastAck: press.lastAck };
  }
}
function watchdogBodyRows(input) {
  const rows = [];
  if (!input.available) {
    rows.push({ key: "absent", text: t("watchdog.panelAbsent"), tone: "failed" });
    rows.push({ key: "absent-hint", text: t("watchdog.panelAbsentHint"), dim: true });
    return input.flash === undefined ? rows : [...rows, { key: "flash", text: input.flash, tone: "completed" }];
  }
  rows.push({
    key: "header",
    text: t("watchdog.panelHeader", { held: input.view.holds.length, unread: input.view.unread.length }),
    bold: true,
    tone: "chain"
  });
  for (const team of input.teams) {
    rows.push({
      key: `team-${team.id}`,
      text: watchdogTeamLine(team),
      ...team.held ? { tone: "blocked" } : { dim: true }
    });
  }
  rows.push({ key: "incidents", text: t("watchdog.panelIncidents"), dim: true, bold: true });
  if (input.view.unread.length === 0) {
    rows.push({ key: "empty", text: t("watchdog.panelEmpty"), dim: true });
  } else {
    for (const record of input.view.unread) {
      const lines = watchdogIncidentLines(record, input.now);
      rows.push({ key: `${record.id}-1`, text: lines.first, bold: true });
      rows.push({ key: `${record.id}-2`, text: lines.second });
      rows.push({ key: `${record.id}-3`, text: lines.third, dim: true });
    }
  }
  if (input.flash !== undefined)
    rows.push({ key: "flash", text: input.flash, tone: "completed" });
  return rows;
}
function createWatchdogPanelComponent(deps, options) {
  return function MpdTuiWatchdogPanel(props) {
    const kit = panelKit(props?.React, props?.ui);
    if (kit === undefined) {
      return null;
    }
    const measured = usePanelSize(kit.ui, panelFloorColumns("watchdog"));
    const contentCols = Math.max(1, panelContentWidth(measured.cols) - 1);
    const flash = kit.React.useState(undefined);
    const flashText = typeof flash[0] === "string" ? flash[0] : undefined;
    const setFlash = flash[1];
    const refresh = kit.React.useState(0);
    const setRefresh = refresh[1];
    const snapshot = panelSnapshot(props?.host);
    const sessionId = sessionIdOf(snapshot);
    const cwd = workspaceCwdOf(snapshot);
    const lastAck = kit.React.useRef({ sessionId, cwd, watermark: 0 });
    if (lastAck.current.sessionId !== sessionId || lastAck.current.cwd !== cwd)
      lastAck.current = { sessionId, cwd, watermark: 0 };
    let view;
    let available = false;
    try {
      available = deps.available();
      view = available ? deps.read(sessionId, cwd) : { holds: [], unread: [] };
    } catch {
      available = false;
      view = { holds: [], unread: [] };
    }
    const teams = watchdogTeamRows(view, () => deps.readTeam?.(sessionId, cwd));
    const keysArmed = panelKeysArmed(props?.focused, props?.visible, props?.host);
    usePanelTick(kit, WATCHDOG_PANEL_REFRESH_MS, true);
    const windowRows = Math.max(1, (measured.rows ?? WATCHDOG_FALLBACK_ROWS) - PANEL_FRAME_BORDER_ROWS - PANEL_TITLE_ROW_ROWS - WATCHDOG_FOOTER_ROWS);
    const sizes = { contentRows: 1, viewportRows: 1 };
    const viewport = usePanelViewport(kit, () => sizes);
    const acknowledgeShown = () => {
      if (!available)
        return;
      const outcome = watchdogAckPress({ unread: view.unread, lastAck: lastAck.current.watermark, acknowledge: (upTo) => deps.acknowledge(upTo, sessionId, cwd) });
      lastAck.current.watermark = outcome.lastAck;
      setFlash(outcome.flash);
    };
    usePanelKeys(kit, props?.host, keysArmed, (event) => {
      const bare = event;
      if (bare === null || bare === undefined || typeof bare !== "object")
        return;
      const gesture = panelScrollKey(bare);
      if (gesture !== undefined) {
        if (typeof bare.preventDefault === "function")
          bare.preventDefault();
        if (gesture === "top")
          viewport.scrollTo(0);
        else if (gesture === "bottom")
          viewport.scrollTo(Number.MAX_SAFE_INTEGER);
        else
          viewport.scrollBy((gesture === "pageUp" ? -1 : 1) * viewport.viewportRows);
        return;
      }
      const input = typeof bare.input === "string" ? bare.input : "";
      const flags = bare.key ?? {};
      const wantsAck = input === "a" || input === "A";
      const wantsRefresh = input === "r" || input === "R";
      const forward = flags.downArrow === true || input === "j" || input === "J";
      const backward = flags.upArrow === true || input === "k" || input === "K";
      if (!wantsAck && !wantsRefresh && !forward && !backward)
        return;
      if (typeof bare.preventDefault === "function")
        bare.preventDefault();
      if (wantsAck) {
        acknowledgeShown();
        return;
      }
      if (wantsRefresh) {
        setFlash(undefined);
        setRefresh(Date.now());
        return;
      }
      viewport.scrollBy(forward ? 1 : -1);
    });
    const now = Date.now();
    const bodyRows = watchdogBodyRows({
      view,
      available,
      teams,
      ...flashText === undefined ? {} : { flash: flashText },
      now
    });
    const children = bodyRows.map((row) => textRow(kit, row.text, {
      key: row.key,
      ...row.tone === undefined ? {} : { tone: row.tone },
      ...row.bold === true ? { bold: true } : {},
      ...row.dim === true ? { dim: true } : {},
      maxCells: contentCols
    }));
    const contentRows = Math.max(children.length, 1);
    const band = clampScroll(viewport.offset, contentRows, viewport.viewportRows);
    sizes.contentRows = contentRows;
    sizes.viewportRows = windowRows;
    const wheelBound = (boundKit, rows) => boundKit.React.createElement(boundKit.ui.Box, { key: "scroll", flexDirection: "column", onWheel: (event) => {
      swallowWheelEvent(event);
      viewport.onWheel(event);
    } }, ...rows);
    const footer = textRow(kit, `${t("watchdog.panelKeys")}${viewport.overflow ? ` ${String(viewport.offset + 1)}/${String(viewport.max + 1)}` : ""} · ${t("watchdog.panelLegend")}`, { key: "keys", dim: true, maxCells: contentCols });
    const body = panelViewportBody(kit, children, viewport, true, wheelBound);
    const titleRow = usePanelTitleRow(kit, {
      key: "title",
      title: WATCHDOG_PANEL_TITLE,
      cols: contentCols,
      ...options?.openFullscreen === undefined ? {} : { open: options.openFullscreen }
    });
    return panelFrame(kit, WATCHDOG_PANEL_TITLE, [titleRow, ...body, footer], {
      onWheel: (event) => {
        swallowWheelEvent(event);
        viewport.onWheel(event);
      }
    });
  };
}
function registerWatchdogPanel(tui, deps) {
  const panel = deps.enabled ? tui.registerPanel({
    ...WATCHDOG_PANEL_DESCRIPTOR_FROZEN,
    component: createWatchdogPanelComponent(deps, deps.openFullscreen === undefined ? undefined : { openFullscreen: deps.openFullscreen })
  }) : undefined;
  return {
    panel,
    registered: () => panel !== undefined && panel.id() !== undefined,
    id: () => panel?.id(),
    outcome: () => {
      if (panel !== undefined)
        return panel.outcome();
      return tui.skipped("panels", "the watchdog sidebar page is disabled by the mpd-tui row config (watchdog: false)").outcome();
    }
  };
}

// packages/mpd-tui-plugin/src/scene-watchdog.ts
var WATCHDOG_SCENE_ID = "mpd-tui-watchdog";
var WATCHDOG_SCENE_EMPTY_VIEW = { holds: [], unread: [] };
var WATCHDOG_SCENE_CHROME_ROWS = 5;
function watchdogSceneRead(deps, sessionId, cwd) {
  try {
    const available = deps.available();
    const view = available ? deps.read(sessionId, cwd) : WATCHDOG_SCENE_EMPTY_VIEW;
    let team;
    try {
      team = deps.readTeam?.(sessionId, cwd);
    } catch {
      team = undefined;
    }
    return { view, available, sessionId, cwd, ...team === undefined ? {} : { team } };
  } catch {
    return { view: WATCHDOG_SCENE_EMPTY_VIEW, available: false };
  }
}
function createWatchdogSceneComponent(deps) {
  return function MpdTuiWatchdogScene(props) {
    const React = props?.React;
    const ui = props?.ui;
    const close = typeof props?.close === "function" ? props.close : () => {};
    const panel = panelKit(React, ui);
    if (panel === undefined || React === undefined || ui === undefined || typeof React.useState !== "function" || typeof React.useEffect !== "function" || typeof React.useRef !== "function") {
      return null;
    }
    const surface = { React, ui };
    const readState = React.useState({ view: WATCHDOG_SCENE_EMPTY_VIEW, available: false });
    const sessionId = sessionIdOf(props?.channel);
    const cwd = workspaceCwdOf(props?.channel);
    const stored = readState[0];
    const read = stored.sessionId === sessionId && stored.cwd === cwd ? stored : { view: WATCHDOG_SCENE_EMPTY_VIEW, available: false };
    const setRead = readState[1];
    const flashState = React.useState(undefined);
    const flashText = typeof flashState[0] === "string" ? flashState[0] : undefined;
    const setFlash = flashState[1];
    const lastAck = React.useRef({ sessionId, cwd, watermark: 0 });
    if (lastAck.current.sessionId !== sessionId || lastAck.current.cwd !== cwd)
      lastAck.current = { sessionId, cwd, watermark: 0 };
    const refreshState = React.useState(0);
    const refreshToken = typeof refreshState[0] === "number" ? refreshState[0] : 0;
    const setRefresh = refreshState[1];
    React.useEffect(() => {
      setRead(watchdogSceneRead(deps, sessionId, cwd));
      let timer;
      try {
        timer = setInterval(() => setRead(watchdogSceneRead(deps, sessionId, cwd)), WATCHDOG_PANEL_REFRESH_MS);
      } catch {
        timer = undefined;
      }
      return () => {
        if (timer !== undefined)
          clearInterval(timer);
      };
    }, [refreshToken, sessionId, cwd]);
    const measured = typeof ui.useTerminalSize === "function" ? ui.useTerminalSize() : { columns: 80, rows: 24 };
    const contentCols = panelSurfaceWidth(measured.columns);
    surface.maxCells = contentCols;
    const viewportRows = Math.max(1, measured.rows - WATCHDOG_SCENE_CHROME_ROWS);
    const teams = watchdogTeamRows(read.view, () => read.team);
    const rows = watchdogBodyRows({
      view: read.view,
      available: read.available,
      teams,
      ...flashText === undefined ? {} : { flash: flashText },
      now: Date.now()
    });
    const sizes = { contentRows: Math.max(1, rows.length), viewportRows };
    const viewport = usePanelViewport(panel, () => sizes);
    const scrollMax = viewport.max;
    const scrollAt = viewport.offset;
    const visible = rows.slice(scrollAt, scrollAt + viewportRows);
    const acknowledgeShown = () => {
      if (!read.available)
        return;
      const outcome = watchdogAckPress({ unread: read.view.unread, lastAck: lastAck.current.watermark, acknowledge: (upTo) => deps.acknowledge(upTo, sessionId, cwd) });
      lastAck.current.watermark = outcome.lastAck;
      setFlash(outcome.flash);
    };
    if (typeof ui.useInput === "function") {
      ui.useInput((input, key) => {
        if (key?.escape === true || input === "q") {
          close();
          return;
        }
        if (input === "a") {
          acknowledgeShown();
          return;
        }
        if (input === "r") {
          setFlash(undefined);
          setRefresh(Date.now());
          return;
        }
        if (key?.upArrow === true && key?.shift === true)
          viewport.scrollBy(-1);
        else if (key?.downArrow === true && key?.shift === true)
          viewport.scrollBy(1);
        else if (key?.pageUp === true)
          viewport.scrollBy(-viewportRows);
        else if (key?.pageDown === true)
          viewport.scrollBy(viewportRows);
        else if (key?.home === true)
          viewport.scrollTo(0);
        else if (key?.end === true)
          viewport.scrollTo(Number.MAX_SAFE_INTEGER);
        else if (input === "j")
          viewport.scrollBy(1);
        else if (input === "k")
          viewport.scrollBy(-1);
      });
    }
    const tone = read.view.holds.length > 0 ? "blocked" : read.view.unread.length > 0 ? "chain" : "dim";
    const rowCells = Math.max(8, contentCols - 2);
    const head = [
      surfaceText(surface, "title", chromeTitle([`${stateMarker(tone, 0)} ${WATCHDOG_PANEL_TITLE}`, `${String(rows.length)} row(s)`]), { bold: true, tone }),
      surfaceRule(surface, "rule", undefined, tone)
    ];
    const drawn = visible.map((row) => surfaceText(surface, row.key, clampCells(row.text, rowCells), {
      ...row.tone === undefined ? {} : { tone: row.tone },
      ...row.bold === true ? { bold: true } : {},
      ...row.dim === true ? { dim: true } : {}
    }));
    const rail = viewportTrack(panel, viewport, "row");
    const window = React.createElement(ui.Box, { key: "body-window", flexDirection: "row", flexGrow: 1 }, React.createElement(ui.Box, {
      key: "body-rows",
      flexDirection: "column",
      flexGrow: 1,
      onWheel: (event) => {
        swallowWheelEvent(event);
        const raw = event?.deltaY;
        const deltaY = normalizeWheelDelta(Number(raw ?? 0), wheelInvertOn());
        if (deltaY === 0)
          return;
        viewport.scrollBy(deltaY > 0 ? 1 : -1);
      }
    }, ...drawn), ...rail === undefined ? [] : [rail]);
    const footer = [
      surfaceHints(surface, "footer", [
        "esc/q close",
        "⇧↑↓ scroll",
        "PgUp/PgDn page",
        "a ack",
        "r refresh",
        ...scrollMax > 0 ? [`${String(scrollAt + 1)}/${String(scrollMax + 1)}`] : []
      ])
    ];
    const borderTitle = clampCells(chromeTitle([stateMarker(tone, 0), WATCHDOG_PANEL_TITLE]), Math.max(8, contentCols - 2));
    return surfaceFrame(surface, "frame", borderTitle, [...head, window, ...footer], tone);
  };
}
function registerWatchdogScene(tui, ctx, deps) {
  const scene = deps.enabled ? tui.registerScene({ id: WATCHDOG_SCENE_ID, title: WATCHDOG_PANEL_TITLE, component: createWatchdogSceneComponent(deps) }, ctx) : undefined;
  return {
    scene,
    registered: () => scene !== undefined && scene.outcome().state === "requested",
    open: () => scene === undefined ? false : scene.openScene(WATCHDOG_SCENE_ID),
    outcome: () => {
      if (scene !== undefined)
        return scene.outcome();
      return tui.skipped("scenes", "the watchdog scene is disabled by the mpd-tui row config (scene: false)").outcome();
    }
  };
}

// packages/mpd-tui-plugin/src/scenes.ts
var BOARD_SCENE_ID = "mpd-tui-board";
var TEAM_SCENE_ID = "mpd-tui-team";
var PLAN_SCENE_ID = "mpd-tui-plan";
var FALLBACK_COLS2 = 100;
var BOARD_REFRESH_MS = 2000;
var DISCARD_WINDOW_MS = 1e4;
var PLAN_MUTATION_UNAVAILABLE = "no plan approval exists on the official Agent Teams plane (0.1.7): a team is its Lead session and its board is live";
var UNAVAILABLE_PLAN_ACTIONS = {
  available: () => false,
  approve: async () => ({ ok: false, error: PLAN_MUTATION_UNAVAILABLE }),
  discard: async () => ({ ok: false, error: PLAN_MUTATION_UNAVAILABLE })
};
function noopSubscribe2() {
  return () => {};
}
function usableKit(React, ui) {
  if (React === undefined || React === null)
    return false;
  if (ui === undefined || ui === null)
    return false;
  return typeof ui.Box === "function" && typeof ui.Text === "function";
}
function surfaceKit(React, ui) {
  return { React, ui };
}
function channelSessionOf(props) {
  return sessionIdOf(props?.channel);
}
function scopedRecordsFor(teamDeps, workspace, sessionId, records) {
  let service;
  try {
    service = teamDeps?.teams?.();
  } catch {
    service = undefined;
  }
  const mine = sessionRecord(service, workspace, sessionId, records);
  return mine === undefined ? [] : [mine];
}
function readWorkflow(workspaceRoot, holds, teamViews, teamRecords, teams, sessionId, cwd) {
  try {
    const workspace = workspaceRoot(sessionId, cwd);
    if (workspace === "")
      return;
    let holdIds = [];
    try {
      holdIds = holds(workspace) ?? [];
    } catch {
      holdIds = [];
    }
    let views = [];
    try {
      views = teamViews?.(workspace) ?? [];
    } catch {
      views = [];
    }
    let records = [];
    try {
      records = teamRecords?.(workspace) ?? [];
    } catch {
      records = [];
    }
    let service;
    try {
      service = teams?.();
    } catch {
      service = undefined;
    }
    return readScopedWorkflow({
      workspace,
      ...sessionId === undefined || sessionId === "" ? {} : { sessionId },
      holds: holdIds,
      ...service === undefined ? {} : { teams: service },
      records,
      views
    });
  } catch {
    return;
  }
}
function wrapCells(value, cols) {
  const out = [];
  let line = "";
  for (const word of value.split(" ")) {
    const next = line === "" ? word : `${line} ${word}`;
    if (cellWidth(next) > cols && line !== "") {
      out.push(line);
      line = word;
    } else
      line = next;
  }
  if (line !== "")
    out.push(line);
  return out;
}
function measureTerminal2(ui) {
  if (typeof ui?.useTerminalSize !== "function")
    return { size: "", cols: FALLBACK_COLS2, window: 20, rows: 26 };
  let columns = "?";
  let rows = "?";
  const measured = ui.useTerminalSize();
  if (measured !== undefined && measured !== null) {
    columns = measured.columns ?? "?";
    rows = measured.rows ?? "?";
  }
  const terminalRows = Number(rows);
  const size = `${String(columns)}x${String(rows)}`;
  const terminalCols = Number(columns);
  const usableRows = Number.isFinite(terminalRows) && terminalRows > 8;
  return {
    size,
    cols: Number.isFinite(terminalCols) && terminalCols > 0 ? Math.floor(terminalCols) : FALLBACK_COLS2,
    window: usableRows ? terminalRows - 6 : 20,
    rows: usableRows ? terminalRows : 26
  };
}
function useSceneClock(ui, live) {
  if (typeof ui?.useAnimationFrame === "function") {
    const pair = ui.useAnimationFrame(live ? DAG_ANIM.intervalMs : null);
    const ref = Array.isArray(pair) ? pair[0] : undefined;
    const time = Number(Array.isArray(pair) ? pair[1] : 0);
    return { time: Number.isFinite(time) ? time : 0, ref };
  }
  if (typeof ui?.useAnimationTime === "function") {
    const time = Number(ui.useAnimationTime(live ? DAG_ANIM.intervalMs : null));
    return { time: Number.isFinite(time) ? time : 0, ref: undefined };
  }
  return { time: 0, ref: undefined };
}
function windowedBody(surface, panel, viewport, head, region, footer) {
  const rows = surface.React.createElement(surface.ui.Box, { key: "body-rows", flexDirection: "column", flexGrow: 1 }, ...region);
  const gutter = viewportTrack(panel, viewport, "row");
  const window = gutter === undefined ? rows : surface.React.createElement(surface.ui.Box, { key: "body-window", flexDirection: "row", flexGrow: 1 }, rows, gutter);
  return [...head, window, ...footer];
}
function createBoardComponent(workspaceRoot, home, holds, nav, openScene, teamViews, teamRecords, onHostKit, teamDeps) {
  return function MpdTuiBoard(props) {
    const React = props?.React;
    const ui = props?.ui;
    const close = typeof props?.close === "function" ? props.close : () => {};
    if (!usableKit(React, ui)) {
      return null;
    }
    onHostKit?.(ui);
    const surface = surfaceKit(React, ui);
    const read = () => {
      try {
        const sessionId = channelSessionOf(props);
        const workspace = workspaceRoot(sessionId, workspaceCwdOf(props?.channel));
        if (workspace === "")
          return { rows: ["workspace unavailable for this session"] };
        const records = teamRecords?.(workspace) ?? [];
        const scopedRecords = sessionId === undefined ? records : scopedRecordsFor(teamDeps, workspace, sessionId, records);
        const scopedViews = teamViews?.(workspace) ?? [];
        const state2 = readBoardState(workspace, home(), sessionId === undefined ? scopedViews : sessionViewsOf(scopedViews, sessionId), scopedRecords);
        return { rows: boardLines(state2, holds(workspace)), state: state2 };
      } catch {
        return { rows: ["board state unreadable"] };
      }
    };
    const state = React.useState({ rows: [] });
    const board = state[0];
    const rows = board.rows;
    const setBoard = state[1];
    useTeamFeed(React, teamDeps?.subscribeTeams, () => setBoard(read()), channelSessionOf(props), workspaceCwdOf(props?.channel));
    React.useEffect(() => {
      setBoard(read());
      let timer;
      try {
        timer = setInterval(() => setBoard(read()), BOARD_REFRESH_MS);
      } catch {
        timer = undefined;
      }
      return () => {
        if (timer !== undefined) {
          try {
            clearInterval(timer);
          } catch {}
        }
      };
    }, [channelSessionOf(props), workspaceCwdOf(props?.channel)]);
    const clock = useSurfaceClock(ui);
    const phase = animPhase(clock.time);
    const measured = measureTerminal2(ui);
    const contentCols = panelSurfaceWidth(measured.cols);
    surface.maxCells = contentCols;
    const panel = panelKit(React, ui);
    const sizes = { contentRows: 1, viewportRows: 1 };
    const viewport = usePanelViewport(panel, () => sizes);
    const size = measured.size;
    const viewportRows = Math.max(1, measured.rows - 2 - 3 - 1);
    sizes.contentRows = Math.max(1, rows.length);
    sizes.viewportRows = viewportRows;
    const scrollMax = viewport.max;
    const scrollAt = viewport.offset;
    if (typeof ui.useInput === "function") {
      ui.useInput((input, key) => {
        if (key?.escape === true || input === "q")
          close();
        else if (key?.upArrow === true && key?.shift === true)
          viewport.scrollBy(-1);
        else if (key?.downArrow === true && key?.shift === true)
          viewport.scrollBy(1);
        else if (key?.pageUp === true)
          viewport.scrollBy(-viewportRows);
        else if (key?.pageDown === true)
          viewport.scrollBy(viewportRows);
        else if (key?.home === true)
          viewport.scrollTo(0);
        else if (key?.end === true)
          viewport.scrollTo(Number.MAX_SAFE_INTEGER);
        else if (input === "r") {
          viewport.scrollTo(0);
          setBoard(read());
        } else if (input === "a") {
          nav.planFromTeam = false;
          openScene(TEAM_SCENE_ID);
        }
      });
    }
    const channel = props?.channel;
    const subscribe = typeof channel?.subscribe === "function" ? (listener) => channel.subscribe(listener) : noopSubscribe2;
    const getSnapshot = typeof channel?.version === "number" ? () => channel.version : () => 0;
    let sessionRows = 0;
    if (typeof React.useSyncExternalStore === "function") {
      try {
        React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
        sessionRows = Array.isArray(channel?.rows) ? channel.rows.length : 0;
      } catch {
        sessionRows = 0;
      }
    }
    const tally = board.state?.team?.tasks;
    const tone = tally === undefined ? "dim" : toneOfTally(tally, []);
    const barWidth = Math.max(4, Math.min(24, contentCols - 64));
    const head = [];
    head.push(surfaceText(surface, "title", chromeTitle([`${stateMarker(tone, phase)} MPD board — ${rows.length} line(s)`, size]), { bold: true, tone }));
    head.push(surfaceText(surface, "meta", chromeTitle([`${sessionRows} transcript row(s)`, tally === undefined ? undefined : `${barCells(tally.completed, tally.total, barWidth)} ${tally.completed}/${tally.total}`]), { dim: true }));
    head.push(surfaceRule(surface, "rule", undefined, tone));
    const visible = [];
    for (let index = scrollAt;index < Math.min(rows.length, scrollAt + viewportRows); index += 1) {
      visible.push(surfaceBodyRow(surface, `line-${index}`, rows[index], { tasks: tone }));
    }
    const body = React.createElement(ui.Box, {
      key: "board-window-rows",
      flexDirection: "column",
      flexGrow: 1,
      onWheel: (event) => {
        swallowWheelEvent(event);
        const deltaY = normalizeWheelDelta(Number(event?.deltaY ?? 0), wheelInvertOn());
        if (deltaY !== 0)
          viewport.scrollBy(deltaY > 0 ? 1 : -1);
      }
    }, ...visible);
    const footer = [surfaceHints(surface, "footer", ["esc/q close", "⇧↑↓ scroll", "r refresh", "a team workflow"])];
    const borderTitle = clampCells(chromeTitle([stateMarker(tone, phase), "MPD board", size]), Math.max(8, contentCols - 2));
    return surfaceFrame(surface, "frame", borderTitle, windowedBody(surface, panel, viewport, head, [body], footer), tone, clock.ref);
  };
}
function createTeamComponent(workspaceRoot, holds, nav, openScene, teamViews, teamRecords, onHostKit, teamDeps) {
  return function MpdTuiTeam(props) {
    const React = props?.React;
    const ui = props?.ui;
    const close = typeof props?.close === "function" ? props.close : () => {};
    if (!usableKit(React, ui))
      return null;
    onHostKit?.(ui);
    const surface = surfaceKit(React, ui);
    const workflowState = React.useState(undefined);
    const workflow = workflowState[0];
    const setWorkflow = workflowState[1];
    const noticeState = React.useState("");
    const notice = noticeState[0];
    const setNotice = noticeState[1];
    const pinnedState = React.useState(undefined);
    const pinned = pinnedState[0];
    const setPinned = pinnedState[1];
    const hoverState = React.useState(undefined);
    const hover = hoverState[0];
    const setHover = hoverState[1];
    const latestRef = React.useRef?.(undefined);
    const viewRef = React.useRef?.(undefined);
    const animate = workflow !== undefined && (workflow.tasks.some((task) => task.visual === "running") || workflow.members.some((member) => member.status === "running"));
    const clock = useSceneClock(ui, animate);
    const phase = animPhase(clock.time);
    const refresh = () => {
      let next;
      try {
        next = readWorkflow(workspaceRoot, holds, teamViews, teamRecords, teamDeps?.teams, channelSessionOf(props), workspaceCwdOf(props?.channel));
      } catch {
        next = undefined;
      }
      setWorkflow(next);
      if (latestRef !== undefined && latestRef !== null) {
        latestRef.current = { staged: next?.team?.staged === true, ...next?.team?.id === undefined ? {} : { teamId: next.team.id } };
      }
    };
    useTeamFeed(React, teamDeps?.subscribeTeams, refresh, channelSessionOf(props), workspaceCwdOf(props?.channel));
    React.useEffect(() => {
      refresh();
      let timer;
      try {
        timer = setInterval(() => refresh(), BOARD_REFRESH_MS);
      } catch {
        timer = undefined;
      }
      return () => {
        if (timer !== undefined) {
          try {
            clearInterval(timer);
          } catch {}
        }
      };
    }, [channelSessionOf(props), workspaceCwdOf(props?.channel)]);
    const graphTasks = workflow === undefined ? [] : modelRows(workflow);
    const focus = hover ?? pinned;
    const measured = measureTerminal2(ui);
    const contentCols = panelSurfaceWidth(measured.cols);
    surface.maxCells = contentCols;
    const panel = panelKit(React, ui);
    const sizes = { contentRows: 1, viewportRows: 1 };
    const viewport = usePanelViewport(panel, () => sizes);
    const team = workflow?.team;
    const tone = workflow === undefined ? "dim" : toneOfTally(workflow.counts, workflow.tasks.map((task) => task.visual));
    const drawAt = (drawCols) => {
      const graphWidth = drawCols;
      const servedRanks = modelRanks(workflow);
      const groups = workflow?.model?.groups;
      const boxes = layoutGraphNatural(graphTasks, focus, { rows: measured.window }, servedRanks, groups);
      const view = boxesFitWidth(boxes, graphWidth) ? boxes : layoutRail(graphTasks, graphWidth, focus, servedRanks);
      sizes.contentCols = view.width;
      sizes.viewportCols = graphWidth;
      const scrollXMax = viewport.colMax;
      const scrollXAt = viewport.colOffset;
      const head = [];
      const tail = [];
      const barWidth = Math.max(4, Math.min(16, graphWidth - 46));
      const barFits = graphWidth >= 50;
      head.push(surfaceText(surface, "title", chromeTitle([`${stateMarker(tone, phase)} MPD team${team === undefined ? " — (none)" : ` — ${team.name} (${team.id})`}`, measured.size]), {
        bold: true,
        tone
      }));
      if (workflow?.source?.scope === "workspace") {
        head.push(surfaceBodyRow(surface, "scope", `scope      ${WORKSPACE_SCOPE_MARKER} (no session id on this surface)`));
      }
      let graphLines = 0;
      if (workflow === undefined) {
        tail.push(surfaceText(surface, "unreadable", "team state unreadable", { tone: "failed" }));
      } else if (team === undefined) {
        if (workflow.source?.scope === "none") {
          tail.push(surfaceText(surface, "none-session", `${NO_SESSION_TEAM_MARKER} — stage one with agent_teams_plan, then approve it`, { dim: true }));
          const held = workflow.source?.workspaceTeams;
          if (typeof held === "number" && held > 0) {
            tail.push(surfaceText(surface, "none-session-count", `this workspace holds ${held} team(s), none bound to this session`, { dim: true }));
          }
        } else if (workflow.source?.scope === "workspace") {
          tail.push(surfaceText(surface, "none", `${WORKSPACE_SCOPE_MARKER} (no session id on this surface) — no team in this workspace; stage one with agent_teams_plan, then approve it`, { dim: true }));
        } else {
          tail.push(surfaceText(surface, "none", "no team in this workspace — stage one with agent_teams_plan, then approve it", { dim: true }));
        }
      } else {
        const counts = workflow.counts;
        head.push(surfaceText(surface, "phase", chromeTitle([
          barFits ? `${barCells(counts.completed, counts.total, barWidth)} ${counts.completed}/${counts.total}` : undefined,
          `${team.phase} · ${counts.total} task(s) · ${counts.completed} done · ${counts.inProgress} running · ${counts.pending} pending · ${counts.failed} failed · ${team.links} link(s)`
        ]), { tone }));
        const roster = workflow.members.length === 0 ? "roster  (no members)" : "roster  " + workflow.members.map((member) => `${member.status === "running" ? runningMarker(phase) : "○"}${member.name} ${member.done}/${member.total}`).join(" · ");
        const rosterChunks = wrapCells(roster, graphWidth);
        for (let index = 0;index < rosterChunks.length; index += 1) {
          head.push(surfaceBodyRow(surface, `roster-${index}`, rosterChunks[index]));
        }
        if (workflow.holds.includes(team.id))
          head.push(surfaceBodyRow(surface, "hold", `watchdog   HELD (${workflow.holds.join(", ")})`));
        const focusLabel = focus === undefined ? "" : ` · focus ${focus}${view.chain.length === 0 ? "" : ` ⇠ ${view.chain.join(",")}`}`;
        head.push(surfaceText(surface, "graphhead", `task dependency graph${view.mode === "rail" ? " (rail)" : ""}${focusLabel}`, { dim: true }));
        graphLines = view.lines.length;
        if (viewport.colOverflow) {
          const rail = viewportTrack(panel, viewport, "col", { cols: graphWidth });
          if (rail !== undefined)
            tail.push(rail);
        }
        let arrow = [];
        try {
          arrow = legendLines(graphWidth);
        } catch {
          arrow = [];
        }
        for (let index = 0;index < arrow.length; index += 1) {
          tail.push(surfaceText(surface, `legend-${index}`, arrow[index], { dim: true }));
        }
        let legend = [];
        try {
          legend = legendLinesFor(graphWidth, arrow);
        } catch {
          legend = [];
        }
        for (let index = arrow.length;index < legend.length; index += 1) {
          tail.push(surfaceText(surface, `state-key-${index - arrow.length}`, legend[index], { dim: true }));
        }
        const detail = focus === undefined ? undefined : graphTasks.find((task) => task.id === focus);
        if (detail !== undefined) {
          tail.push(surfaceText(surface, "detail", `${detail.id} · ${detail.kind ?? "?"} · ${detail.subject}`, { bold: true, tone: visualTone(detail.visual) }));
          tail.push(surfaceText(surface, "detail-meta", `${detail.visual}${detail.attempt === undefined ? "" : ` · attempt ${detail.attempt}`}${detail.round === undefined ? "" : ` · round ${detail.round}`}${detail.verdict === undefined ? "" : ` · ${detail.verdict}`}${detail.assignee === undefined ? "" : ` · @${detail.assignee}`}${detail.dependencies.length === 0 ? "" : ` · ⇠ ${detail.dependencies.join(",")}`}`, { dim: true }));
        }
        for (const problem of workflow.problems)
          tail.push(surfaceBodyRow(surface, `problem-${problem}`, `note       ${problem}`));
      }
      if (notice !== "")
        tail.push(surfaceText(surface, "notice", notice, { tone: "blocked" }));
      const baseMarker = DAG_TONE_GLYPH.running ?? "◐";
      const breathe = runningGlyph(phase);
      const breathing = breathe !== baseMarker;
      const graphRow2 = (index) => {
        const row = view.lines[index] ?? [];
        const running = row.some((span) => span.tone === "running");
        const phased = running && breathing ? row.map((span) => span.text.includes(baseMarker) ? { text: span.text.replace(baseMarker, breathe), tone: span.tone } : span) : row;
        const spans = sliceSpans(phased, scrollXAt, graphWidth).map((span, at) => React.createElement(ui.Text, { key: `s${at}`, color: toneColor(span.tone) }, span.text));
        return React.createElement(ui.Text, { key: `g${index}` }, ...spans);
      };
      return { head, tail, graphLines, graphRow: graphRow2, view, graphWidth, scrollXAt, scrollXMax };
    };
    const full = drawAt(contentCols);
    const capacityOf = (draw) => Math.max(1, measured.rows - 2 - draw.head.length - 1);
    const contentOf = (draw) => draw.graphLines + draw.tail.length;
    const scrolling = contentOf(full) > capacityOf(full);
    const body = scrolling ? drawAt(contentCols - 1) : full;
    const viewportRows = capacityOf(body);
    const contentRows = contentOf(body);
    sizes.contentRows = contentRows;
    sizes.viewportRows = viewportRows;
    const scrollMax = viewport.max;
    const scrollAt = viewport.offset;
    if (viewRef !== undefined && viewRef !== null)
      viewRef.current = body.view;
    const ordered = body.view.hits.map((hit) => hit.taskId);
    const moveFocus = (delta) => {
      if (ordered.length === 0)
        return;
      const at = focus === undefined ? -1 : ordered.indexOf(focus);
      const next = at < 0 ? delta > 0 ? 0 : ordered.length - 1 : (at + delta + ordered.length) % ordered.length;
      setHover(undefined);
      setPinned(ordered[next]);
    };
    if (typeof ui.useInput === "function") {
      ui.useInput((input, key) => {
        if (key?.escape === true && pinned !== undefined) {
          setPinned(undefined);
          setHover(undefined);
          return;
        }
        if (key?.escape === true || input === "q")
          close();
        else if (input === "r") {
          viewport.scrollTo(0);
          viewport.scrollToCol(0);
          refresh();
        } else if (key?.upArrow === true || input === "k")
          key?.shift === true ? viewport.scrollBy(-1) : moveFocus(-1);
        else if (key?.downArrow === true || input === "j")
          key?.shift === true ? viewport.scrollBy(1) : moveFocus(1);
        else if (key?.leftArrow === true || input === "h")
          key?.shift === true ? viewport.scrollColBy(-1) : moveFocus(-1);
        else if (key?.rightArrow === true || input === "l")
          key?.shift === true ? viewport.scrollColBy(1) : moveFocus(1);
        else if (key?.pageUp === true)
          key?.shift === true ? viewport.scrollColBy(-body.graphWidth) : viewport.scrollBy(-viewportRows);
        else if (key?.pageDown === true)
          key?.shift === true ? viewport.scrollColBy(body.graphWidth) : viewport.scrollBy(viewportRows);
        else if (key?.home === true)
          viewport.scrollTo(0);
        else if (key?.end === true)
          viewport.scrollTo(Number.MAX_SAFE_INTEGER);
        else if (input === "g") {
          viewport.scrollTo(0);
          viewport.scrollToCol(0);
        } else if (input === "p") {
          nav.planFromTeam = false;
          openScene(BOARD_SCENE_ID);
        } else if (input === "a") {
          const staged = latestRef?.current?.staged === true;
          if (!staged) {
            setNotice(t("scene.planNeedsStaged"));
            return;
          }
          setNotice("");
          nav.planFromTeam = true;
          nav.planTeamId = latestRef?.current?.teamId;
          if (!openScene(PLAN_SCENE_ID))
            setNotice(t("scene.planMissing"));
        }
      });
    }
    const graphFrom = Math.min(scrollAt, body.graphLines);
    const graphTo = Math.min(body.graphLines, scrollAt + viewportRows);
    const graphRows = [];
    for (let index = graphFrom;index < graphTo; index += 1)
      graphRows.push(body.graphRow(index));
    const tailStart = Math.max(0, scrollAt - body.graphLines);
    const tailRoom = viewportRows - (graphTo - graphFrom);
    const tailRows = [];
    for (let index = 0;index < tailRoom && tailStart + index < body.tail.length; index += 1)
      tailRows.push(body.tail[tailStart + index]);
    const visible = [];
    if (body.graphLines > 0) {
      visible.push(React.createElement(ui.Box, {
        key: "graph",
        flexDirection: "column",
        onMouseEnter: (event) => {
          const drawn = viewRef?.current;
          if (drawn === undefined)
            return;
          const under = hitTest(drawn, Number(event?.localRow ?? -1) + graphFrom, Number(event?.localCol ?? -1) + body.scrollXAt);
          setHover(under);
        },
        onMouseLeave: () => setHover(undefined),
        onClick: (event) => {
          const drawn = viewRef?.current;
          if (drawn === undefined)
            return;
          const under = hitTest(drawn, Number(event?.localRow ?? -1) + graphFrom, Number(event?.localCol ?? -1) + body.scrollXAt);
          setPinned(under === undefined || under === pinned ? undefined : under);
          setHover(under);
        },
        onWheel: (event) => {
          swallowWheelEvent(event);
          const deltaY = normalizeWheelDelta(Number(event?.deltaY ?? 0), wheelInvertOn());
          if (deltaY !== 0)
            viewport.scrollBy(deltaY > 0 ? 1 : -1);
          const deltaX = normalizeWheelDelta(Number(event?.deltaX ?? 0), wheelInvertOn());
          if (deltaX !== 0)
            viewport.scrollColBy(deltaX > 0 ? 1 : -1);
        }
      }, graphRows));
    }
    for (const row of tailRows)
      visible.push(row);
    const footer = [surfaceHints(surface, "footer", ["esc/q close", "↑↓ focus", "click pins", "hover previews", "⇧↑↓ scroll", "r refresh", "a plan", "p board"])];
    const borderTitle = clampCells(chromeTitle([`${stateMarker(tone, phase)} MPD team${team === undefined ? "" : ` — ${team.name}`}`, measured.size]), Math.max(8, contentCols - 2));
    return surfaceFrame(surface, "frame", borderTitle, windowedBody(surface, panel, viewport, body.head, visible, footer), tone, clock.ref);
  };
}
function planActionLines(workflow, echo, armed, message, servedPhrase = "") {
  const team = workflow?.team;
  const phrase = servedPhrase !== "" ? servedPhrase : team === undefined ? "" : approvalPhrase(team.id);
  const rows = [];
  rows.push("");
  rows.push(servedPhrase !== "" ? "approval needs the exact phrase typed below, then Ctrl+X" : "approval needs the exact team id typed below, then Ctrl+X");
  rows.push(`confirm    ${echo}`);
  rows.push(`required   ${phrase === "" ? "(no staged plan)" : phrase}`);
  rows.push(`runnable   ${team?.runnable === true ? "yes" : "no"}`);
  if (armed)
    rows.push("DISCARD ARMED — press Ctrl+D again within 10s to archive this staged plan");
  if (message !== "")
    rows.push(message);
  rows.push("");
  rows.push("to change this plan: press Esc and tell the captain what to change in the chat");
  rows.push("Ctrl+X approve · Ctrl+D discard ×2 · Ctrl+R re-read · esc back");
  return rows;
}
function createPlanComponent(workspaceRoot, holds, nav, openScene, actions, planFor, teamViews, teamRecords, onHostKit, teamDeps) {
  return function MpdTuiPlan(props) {
    const React = props?.React;
    const ui = props?.ui;
    const close = typeof props?.close === "function" ? props.close : () => {};
    if (!usableKit(React, ui))
      return null;
    onHostKit?.(ui);
    const surface = surfaceKit(React, ui);
    const measured = measureTerminal2(ui);
    const contentCols = panelSurfaceWidth(measured.cols);
    surface.maxCells = contentCols;
    const panel = panelKit(React, ui);
    const viewportRows = Math.max(1, measured.window);
    const sizes = { contentRows: 1, viewportRows };
    const viewport = usePanelViewport(panel, () => sizes);
    const clock = useSurfaceClock(ui);
    const phase = animPhase(clock.time);
    const channelSession = () => channelSessionOf(props);
    const targetState = React.useState(() => ({ teamId: nav.planTeamId, fromTeam: nav.planFromTeam }));
    const target = targetState[0];
    const viewState = React.useState(undefined);
    const view = viewState[0];
    const setView = viewState[1];
    const echoState = React.useState("");
    const echo = echoState[0];
    const setEcho = echoState[1];
    const busyState = React.useState(false);
    const busy = busyState[0];
    const setBusy = busyState[1];
    const messageState = React.useState("");
    const message = messageState[0];
    const setMessage = messageState[1];
    const armedState = React.useState(0);
    const armedAt = armedState[0];
    const setArmedAt = armedState[1];
    const refresh = () => {
      setView(readWorkflow(workspaceRoot, holds, teamViews, teamRecords, teamDeps?.teams, channelSession(), workspaceCwdOf(props?.channel)));
      setEcho("");
      setArmedAt(0);
      viewport.scrollTo(0);
    };
    useTeamFeed(React, teamDeps?.subscribeTeams, () => setView(readWorkflow(workspaceRoot, holds, teamViews, teamRecords, teamDeps?.teams, channelSession(), workspaceCwdOf(props?.channel))), channelSession(), workspaceCwdOf(props?.channel));
    React.useEffect(() => {
      refresh();
      let timer;
      try {
        timer = setInterval(() => {
          setView(readWorkflow(workspaceRoot, holds, teamViews, teamRecords, teamDeps?.teams, channelSession(), workspaceCwdOf(props?.channel)));
        }, BOARD_REFRESH_MS);
      } catch {
        timer = undefined;
      }
      return () => {
        if (timer !== undefined) {
          try {
            clearInterval(timer);
          } catch {}
        }
      };
    }, [channelSessionOf(props), workspaceCwdOf(props?.channel)]);
    React.useEffect(() => {
      if (armedAt === 0)
        return;
      let timer;
      try {
        timer = setTimeout(() => setArmedAt(0), DISCARD_WINDOW_MS);
      } catch {
        timer = undefined;
      }
      return () => {
        if (timer !== undefined) {
          try {
            clearTimeout(timer);
          } catch {}
        }
      };
    }, [armedAt]);
    const team = view?.team;
    const rawPlan = planFor === undefined ? undefined : planFor(channelSession() ?? "", workspaceCwdOf(props?.channel));
    const stagedPlan = rawPlan ?? undefined;
    const phrase = stagedPlan === undefined ? team === undefined ? "" : approvalPhrase(team.id) : stagedPlan.phrase;
    const usable = view !== undefined && team !== undefined && team.staged || stagedPlan !== undefined && stagedPlan !== null && stagedPlan.approved !== true;
    const leave = () => {
      setEcho("");
      viewport.scrollTo(0);
      if (target.fromTeam) {
        if (!openScene(TEAM_SCENE_ID))
          close();
      } else {
        close();
      }
    };
    const runApprove = async () => {
      if (team === undefined)
        return;
      if (phrase === "" || echo !== phrase) {
        setMessage("confirmation does not match this team");
        return;
      }
      if (!actions.available()) {
        setMessage(`approve failed: ${PLAN_MUTATION_UNAVAILABLE}`);
        return;
      }
      setBusy(true);
      setMessage("working…");
      try {
        const result = await actions.approve({
          teamId: stagedPlan?.planId ?? team.id,
          confirmation: echo,
          ...channelSession() === undefined ? {} : { sessionId: channelSession() },
          ...team.captainSessionId === undefined ? {} : { captainSessionId: team.captainSessionId }
        });
        if (result.ok) {
          const value = result.value;
          const id = typeof value?.team_id === "string" ? value.team_id : team.id;
          const status = typeof value?.status === "string" ? value.status : "running";
          const memberCount = typeof value?.members === "number" ? value.members : view?.members.length ?? 0;
          const taskCount = typeof value?.tasks === "number" ? value.tasks : view?.tasks.length ?? 0;
          setMessage(`approved: ${id} ${status} · members ${memberCount} · tasks ${taskCount}`);
          setEcho("");
        } else {
          setMessage(`approve failed: ${result.error ?? "the tool refused the call"}`);
        }
      } catch (error) {
        setMessage(`approve failed: ${String(error?.message ?? error)}`);
      } finally {
        setBusy(false);
        setView(readWorkflow(workspaceRoot, holds, teamViews, teamRecords, teamDeps?.teams, channelSession(), workspaceCwdOf(props?.channel)));
      }
    };
    const runDiscard = async () => {
      const now = Date.now();
      if (armedAt === 0 || now - armedAt > DISCARD_WINDOW_MS) {
        setArmedAt(now);
        setMessage("");
        return;
      }
      setArmedAt(0);
      if (!actions.available()) {
        setMessage(`discard failed: ${PLAN_MUTATION_UNAVAILABLE}`);
        return;
      }
      setBusy(true);
      setMessage("working…");
      try {
        const result = await actions.discard({
          ...team?.captainSessionId === undefined ? {} : { captainSessionId: team.captainSessionId },
          ...channelSession() === undefined ? {} : { sessionId: channelSession() }
        });
        setMessage(result.ok ? "discarded: team archived" : `discard failed: ${result.error ?? "the tool refused the call"}`);
        if (result.ok)
          setEcho("");
      } catch (error) {
        setMessage(`discard failed: ${String(error?.message ?? error)}`);
      } finally {
        setBusy(false);
        setView(readWorkflow(workspaceRoot, holds, teamViews, teamRecords, teamDeps?.teams, channelSession(), workspaceCwdOf(props?.channel)));
      }
    };
    if (typeof ui.useInput === "function") {
      ui.useInput((input, key) => {
        if (busy)
          return;
        if (!usable) {
          if (key?.escape === true)
            leave();
          return;
        }
        if (key?.ctrl === true && input === "x") {
          runApprove();
          return;
        }
        if (key?.ctrl === true && input === "d") {
          runDiscard();
          return;
        }
        if (armedAt !== 0)
          setArmedAt(0);
        if (key?.escape === true) {
          leave();
          return;
        }
        if (key?.ctrl === true && input === "r") {
          refresh();
          return;
        }
        if (input === "r" && echo === "") {
          refresh();
          return;
        }
        if (key?.backspace === true) {
          setEcho(echo === "" ? "" : [...echo].slice(0, -1).join(""));
          return;
        }
        if (key?.upArrow === true || input === "k") {
          viewport.scrollBy(-1);
          return;
        }
        if (key?.downArrow === true || input === "j") {
          viewport.scrollBy(1);
          return;
        }
        if (key?.return === true || key?.tab === true || key?.meta === true)
          return;
        if (typeof input === "string" && input.length >= 1 && input >= " " && key?.ctrl !== true)
          setEcho(echo + input);
      });
    }
    const body = view === undefined ? ["reading the team record…"] : planProjectionLines(view);
    if (usable && target.teamId !== undefined && team !== undefined && target.teamId !== team.id) {
      body.push(`note       team ${target.teamId} is not the newest record — showing ${team.id}`);
    }
    if (usable)
      for (const row of planActionLines(view, echo, armedAt !== 0, message, stagedPlan?.phrase ?? ""))
        body.push(row);
    sizes.contentRows = Math.max(1, body.length);
    const scrollAt = viewport.offset;
    const visible = body.slice(scrollAt, scrollAt + viewportRows);
    const size = measured.size;
    const tone = busy ? "running" : message.startsWith("approve failed") || message.startsWith("discard failed") ? "failed" : message.startsWith("approved:") ? "completed" : message.startsWith("discarded:") ? "cancelled" : usable ? "focus" : "dim";
    const settled = message !== "";
    const verdict = !usable && settled;
    const title = !usable ? verdict ? `MPD plan approval — ${team?.name ?? "(none)"}` : `MPD plan approval — ${team === undefined ? "(none)" : `no staged plan for team ${team.id} (phase ${team.phase})`}` : `MPD plan approval — ${team?.name ?? stagedPlan?.name ?? "(none)"}${busy ? " · working…" : ""}`;
    const children = [surfaceText(surface, "title", chromeTitle([`${stateMarker(tone, phase)} ${title}`, size]), { bold: true, tone })];
    if (!usable) {
      if (verdict) {
        children.push(surfaceText(surface, "verdict", message, { bold: true, tone }));
        children.push(surfaceText(surface, "context", team === undefined ? "the staged plan is no longer current" : `team ${team.id} · phase ${team.phase}`, { dim: true }));
      } else {
        const detail = team === undefined ? "no staged plan for team (none)" : `no staged plan for team ${team.id} (phase ${team.phase})`;
        children.push(surfaceText(surface, "empty", detail, { dim: true }));
      }
      children.push(surfaceHints(surface, "footer", ["esc back"]));
      return surfaceFrame(surface, "frame", clampCells(chromeTitle([`${stateMarker(tone, phase)} MPD plan approval`, size]), Math.max(8, contentCols - 2)), children, tone, clock.ref);
    }
    const bodyRows = [];
    for (let index = 0;index < visible.length; index += 1) {
      bodyRows.push(surfaceBodyRow(surface, `line-${index}`, visible[index], { runnable: team?.runnable === true ? "completed" : "failed" }));
    }
    const rail = viewportTrack(panel, viewport, "row");
    const rowsColumn = React.createElement(ui.Box, {
      key: "body-rows",
      flexDirection: "column",
      flexGrow: 1,
      onWheel: (event) => {
        swallowWheelEvent(event);
        const deltaY = normalizeWheelDelta(Number(event?.deltaY ?? 0), wheelInvertOn());
        if (deltaY !== 0)
          viewport.scrollBy(deltaY > 0 ? 1 : -1);
      }
    }, ...bodyRows);
    children.push(rail === undefined ? rowsColumn : React.createElement(ui.Box, { key: "body-window", flexDirection: "row", flexGrow: 1 }, rowsColumn, rail));
    if (busy)
      children.push(surfaceText(surface, "busy", "working…", { tone: "running" }));
    return surfaceFrame(surface, "frame", clampCells(chromeTitle([`${stateMarker(tone, phase)} MPD plan approval`, size]), Math.max(8, contentCols - 2)), children, tone, clock.ref);
  };
}
function registerScene(ctx, tui, log, workspaceRoot, home, holds = () => [], planActions = UNAVAILABLE_PLAN_ACTIONS, planReader, teamViews, teamRecords, onHostKit, teamDeps) {
  const nav = { planFromTeam: false };
  const openScene = (id) => {
    if (!tui.openScene(id)) {
      log.debug(`scene open(${id}) skipped: this composition does not serve the scene seam or the id`);
      return false;
    }
    return true;
  };
  const seam = tui.whenBound("scenes", (_service, _scope, handle) => {
    const runtime = tui.scenes();
    if (typeof runtime?.register !== "function") {
      handle.record({ state: "refused", detail: `${TUI_SEAMS.scenes}.register is missing` });
      return;
    }
    try {
      tui.registerScene({ id: BOARD_SCENE_ID, title: t("scene.board"), component: createBoardComponent(workspaceRoot, home, holds, nav, openScene, teamViews, teamRecords, onHostKit, teamDeps) }, ctx);
      tui.registerScene({ id: TEAM_SCENE_ID, title: t("scene.team"), component: createTeamComponent(workspaceRoot, holds, nav, openScene, teamViews, teamRecords, onHostKit, teamDeps) }, ctx);
      tui.registerScene({ id: PLAN_SCENE_ID, title: t("scene.plan"), component: createPlanComponent(workspaceRoot, holds, nav, openScene, planActions, planReader, teamViews, teamRecords, onHostKit, teamDeps) }, ctx);
      tui.registerScene({
        id: SUBAGENT_SCENE_ID,
        title: t("scene.subagents"),
        component: createSubagentSceneComponent((sessionId, cwd) => readWorkflow(workspaceRoot, holds, teamViews, teamRecords, teamDeps?.teams, sessionId, cwd), onHostKit, undefined, teamDeps?.subscribeTeams)
      }, ctx);
      handle.record({ state: "requested", detail: `${BOARD_SCENE_ID}, ${TEAM_SCENE_ID}, ${PLAN_SCENE_ID}, ${SUBAGENT_SCENE_ID} requested (no host read-back)` });
    } catch (error) {
      const detail = String(error?.message ?? error);
      handle.record({ state: "refused", detail });
      log.debug(`scene registration refused: ${detail}`);
    }
  });
  const open = () => openScene(BOARD_SCENE_ID);
  return {
    outcome: () => seam.outcome(),
    open,
    openScene,
    openTeam: () => {
      nav.planFromTeam = false;
      nav.planTeamId = undefined;
      return openScene(TEAM_SCENE_ID);
    },
    openPlan: (options) => {
      nav.planFromTeam = options?.returnToTeam === true;
      nav.planTeamId = options?.teamId;
      return openScene(PLAN_SCENE_ID);
    },
    openSubagents: () => openScene(SUBAGENT_SCENE_ID)
  };
}
function boardSummary(workspaceRoot, home, teamViews, teamRecords) {
  try {
    const state = readBoardState(workspaceRoot(), home(), teamViews?.() ?? [], teamRecords?.() ?? []);
    return `${statusLine(state)} ${statusMarker(state)}`;
  } catch {
    return "mpd: state unreadable ?";
  }
}

// packages/mpd-tui-plugin/src/command-trees.ts
var COMMAND_ROOT = "mpd";
var MODEL_COMMAND = "mpd-model";
var COMMAND_ACTIONS = ["board", "team", "plan", "subagents", "panel", "dag", "workmate", "workmates", "watchdog", "status"];
var COMMAND_CHILDREN = [
  { name: "board", description: "Open the mpd board scene", descriptions: { zh: "打开 MPD 面板", en: "Open the mpd board scene" } },
  { name: "team", description: "Open the team workflow scene", descriptions: { zh: "打开团队工作流面板", en: "Open the team workflow scene" } },
  { name: "plan", description: "Review and approve a staged plan", descriptions: { zh: "审阅并批准待定计划", en: "Review and approve a staged plan" } },
  { name: "subagents", description: "Open the subagents + team panel", descriptions: { zh: "打开子代理与团队合并面板", en: "Open the subagents + team panel" } },
  { name: "panel", description: "Open the sidebar panel, or the full-screen merged panel where the host has no panel seam", descriptions: { zh: "打开侧栏面板；宿主无面板接缝时使用全屏合并面板", en: "Open the sidebar panel, or the full-screen merged panel where the host has no panel seam" } },
  { name: "dag", description: "Open the MPD panel on its dependency DAG, or the full-screen DAG scene", descriptions: { zh: "打开 MPD 面板的依赖 DAG 视图；无接缝时使用全屏 DAG 场景", en: "Open the MPD panel on its dependency DAG, or the full-screen DAG scene" } },
  { name: "workmate", description: "Open the workmate page (its own sidebar panel), or the full-screen fallback", descriptions: { zh: "打开 workmate 页面（独立侧栏面板）；无接缝时使用全屏回退", en: "Open the workmate page (its own sidebar panel), or the full-screen fallback" } },
  { name: "workmates", description: "List the durable workmate library", descriptions: { zh: "列出 workmate 库", en: "List the durable workmate library" } },
  { name: "watchdog", description: "Open the watchdog page: holds, unread incidents and their acknowledgement", descriptions: { zh: "打开看门狗页面：暂停、未读事件与确认", en: "Open the watchdog page: holds, unread incidents and their acknowledgement" } },
  { name: "status", description: "Print the mpd status line", descriptions: { zh: "输出 MPD 状态行", en: "Print the mpd status line" } }
];
var COMMAND_ROOT_DESCRIPTIONS = {
  zh: "MPD 面板与状态",
  en: "MPD surfaces: the board, the team workflow and the status line"
};
var MODEL_COMMAND_DESCRIPTIONS = {
  zh: "选择式模型设置：分组 → 整组或单个代理 → 提供商 → 模型 → 推理强度（整组写入需确认）",
  en: "Pick-list model settings: group → whole group or one agent → provider → model → reasoning effort (a group write asks for confirmation)"
};
var MODEL_COMMAND_DESCRIPTION = MODEL_COMMAND_DESCRIPTIONS.en;
function registerCommandTrees(tui) {
  const handle = tui.registerCommandTree({
    root: COMMAND_ROOT,
    descriptions: COMMAND_ROOT_DESCRIPTIONS,
    children: (canonicalPath) => canonicalPath.length <= 1 ? COMMAND_CHILDREN : []
  });
  tui.registerCommandTree({
    root: MODEL_COMMAND,
    descriptions: MODEL_COMMAND_DESCRIPTIONS,
    children: () => []
  });
  return { outcome: () => handle.outcome() };
}

// packages/mpd-tui-plugin/src/shortcuts.ts
var SHORTCUT_BINDINGS = [
  { combo: "alt+m", description: "mpd: open the board", action: "openBoard" },
  { combo: "alt+a", description: "mpd: open the subagents + team panel", action: "openSubagents" },
  { combo: "alt+t", description: "mpd: open the team workflow", action: "openTeam" },
  { combo: "alt+w", description: "mpd: pick a workmate", action: "pickWorkmate" },
  { combo: "alt+r", description: "mpd: refresh the status line", action: "refreshStatus" }
];
function registerShortcuts(ctx, tui, log, actions) {
  const seam = tui.whenBound("shortcuts", (_service, _scope, handle) => {
    const registry = tui.shortcuts();
    if (typeof registry?.register !== "function") {
      handle.record({ state: "refused", detail: `${TUI_SEAMS.shortcuts}.register is missing` });
      return;
    }
    let requested = 0;
    for (const binding of SHORTCUT_BINDINGS) {
      const registration = tui.registerShortcut(binding.combo, {
        description: binding.description,
        handler: () => {
          try {
            if (binding.action === "openBoard")
              actions.openBoard("shortcut");
            else if (binding.action === "openSubagents")
              actions.openSubagents();
            else if (binding.action === "openTeam")
              actions.openTeam();
            else if (binding.action === "refreshStatus")
              actions.refreshStatus();
            else
              actions.pickWorkmate();
          } catch (error) {
            log.debug(`shortcut ${binding.combo} handler failed: ${String(error?.message ?? error)}`);
          }
        }
      }, ctx);
      const measured = registration.outcome();
      if (measured.state === "requested")
        requested += 1;
      else if (measured.state === "refused")
        log.debug(`shortcut ${binding.combo} refused: ${measured.detail ?? "unknown"}`);
    }
    let listed;
    if (typeof registry.list === "function") {
      try {
        listed = registry.list() ?? [];
      } catch {
        listed = undefined;
      }
    }
    if (listed === undefined) {
      handle.record({ state: "requested", detail: `${requested} binding(s) requested; the host exposes no list() read-back` });
      return;
    }
    const confirmed = SHORTCUT_BINDINGS.filter((binding) => listed?.some((entry) => entry.description === binding.description)).map((binding) => binding.combo);
    handle.record(confirmed.length === 0 ? { state: "refused", detail: `list() shows none of our bindings — every combo was refused (reserved or duplicate): ${requested} no-op disposer(s)` } : confirmed.length === SHORTCUT_BINDINGS.length ? { state: "confirmed", detail: `${confirmed.join(", ")} confirmed via ${TUI_SEAMS.shortcuts}.list()` } : { state: "requested", detail: `${confirmed.join(", ")} confirmed; ${SHORTCUT_BINDINGS.length - confirmed.length} not visible in list()` });
  });
  return { outcome: () => seam.outcome() };
}

// packages/mpd-tui-plugin/src/dialogs.ts
function createDialogs(tui, log, defaultTimeoutMs = 30000) {
  let dialogs;
  const seam = tui.whenBound("dialogs", (service, _scope, handle) => {
    const runtime = service;
    const usable = runtime !== undefined && runtime !== null && typeof runtime.select === "function" && typeof runtime.confirm === "function" && typeof runtime.input === "function";
    if (!usable) {
      handle.record({ state: "refused", detail: `${TUI_SEAMS.dialogs} is missing select/confirm/input` });
      return;
    }
    dialogs = runtime;
    handle.record({ state: "available", detail: "request-based seam; nothing to register" });
  });
  const available = () => dialogs !== undefined;
  const select = async (title, options, timeoutMs = defaultTimeoutMs) => {
    if (dialogs === undefined)
      return;
    try {
      return await dialogs.select({ title, options, timeoutMs });
    } catch (error) {
      log.debug(`dialog select failed: ${String(error?.message ?? error)}`);
      return;
    }
  };
  const confirm = async (title, message, timeoutMs = defaultTimeoutMs) => {
    if (dialogs === undefined)
      return;
    try {
      return await dialogs.confirm({ title, message, timeoutMs });
    } catch (error) {
      log.debug(`dialog confirm failed: ${String(error?.message ?? error)}`);
      return;
    }
  };
  return { available, outcome: () => seam.outcome(), select, confirm };
}

// packages/mpd-tui-plugin/src/watchdog.ts
var WATCHDOG_SERVICE = "mpdWatchdog";
var WATCHDOG_READER = "mpd-tui";
var WATCHDOG_NOTICE_PREFIX = "watchdog";
var ACKNOWLEDGE_OPTION = "acknowledge";
var EMPTY_WATCHDOG_VIEW = { holds: [], unread: [] };
function readWatchdogView(service, reader, workspace) {
  if (service === undefined || service === null)
    return EMPTY_WATCHDOG_VIEW;
  try {
    if (typeof service.view === "function") {
      const view = service.view(reader, workspace);
      if (view !== undefined && view !== null)
        return { holds: [...view.holds ?? []], unread: [...view.unread ?? []] };
    }
    const holds = typeof service.heldTeams === "function" ? service.heldTeams(workspace) ?? [] : [];
    const unread = typeof service.unread === "function" ? service.unread(reader, workspace) ?? [] : [];
    return { holds: [...holds], unread: [...unread] };
  } catch {
    return EMPTY_WATCHDOG_VIEW;
  }
}
function watchdogNotice(view) {
  const parts = [];
  if (view.holds.length > 0)
    parts.push(t("watchdog.held", { teams: view.holds.join(", ") }));
  if (view.unread.length > 0) {
    const n = String(view.unread.length);
    parts.push(t(view.unread.length === 1 ? "watchdog.unreadOne" : "watchdog.unread", { n }));
  }
  return parts.length === 0 ? undefined : t("watchdog.notice", { parts: parts.join(" · ") });
}
function composeNotices(...notices) {
  const parts = notices.filter((notice) => typeof notice === "string" && notice.length > 0);
  return parts.length === 0 ? undefined : parts.join(" · ");
}
function watchdogDialog(view) {
  const detail = view.holds.length > 0 ? t("watchdog.holdDetail", { teams: view.holds.join(", ") }) : t("watchdog.replayDetail");
  return {
    title: `${watchdogNotice(view) ?? WATCHDOG_NOTICE_PREFIX} — ${detail}`,
    options: [
      { id: ACKNOWLEDGE_OPTION, label: t("watchdog.acknowledge"), description: t("watchdog.acknowledgeHint") },
      { id: "later", label: t("watchdog.later"), description: t("watchdog.laterHint") }
    ]
  };
}
function attachWatchdogFrontDoor(ctx, tui, log, options) {
  let service;
  let dialogsReady = false;
  let warnedAbsent = false;
  let replayed = false;
  const available = () => service !== undefined && service !== null;
  const read = (workspace = options.workspaceRoot()) => {
    if (workspace === "")
      return EMPTY_WATCHDOG_VIEW;
    try {
      return readWatchdogView(service, WATCHDOG_READER, workspace);
    } catch (error) {
      log.debug(`watchdog read failed: ${String(error?.message ?? error)}`);
      return EMPTY_WATCHDOG_VIEW;
    }
  };
  const acknowledge = (upTo, workspace = options.workspaceRoot()) => {
    if (workspace === "")
      return { ok: false, watermark: 0, error: "The workspace for this session is unavailable" };
    if (!available() || typeof service?.acknowledge !== "function") {
      return { ok: false, watermark: 0, error: `the ${WATCHDOG_SERVICE} service is not mounted — the watchdog store was not written` };
    }
    try {
      const result = service.acknowledge(WATCHDOG_READER, upTo, workspace);
      if (result !== undefined && result !== null && result.ok === true)
        options.onAcknowledged?.();
      return result ?? { ok: false, watermark: 0, error: "the acknowledge returned nothing" };
    } catch (error) {
      return { ok: false, watermark: 0, error: String(error?.message ?? error) };
    }
  };
  const offer = async () => {
    if (!available()) {
      if (!warnedAbsent) {
        warnedAbsent = true;
        log.warn(`the ${WATCHDOG_SERVICE} service is not mounted: the watchdog notice and its acknowledge are unavailable (no held team or unread incident can be shown)`);
      }
      return;
    }
    const workspace = options.workspaceRoot();
    const view = read(workspace);
    if (view.unread.length === 0)
      return;
    if (!options.dialogs.available())
      return;
    const request = watchdogDialog(view);
    const choice = await options.dialogs.select(request.title, request.options);
    if (choice === ACKNOWLEDGE_OPTION) {
      const upTo = view.unread.reduce((max, record) => Math.max(max, record.at), 0);
      acknowledge(upTo, workspace);
    }
    return choice;
  };
  const maybeReplay = () => {
    if (replayed || !dialogsReady || !available())
      return;
    replayed = true;
    offer().catch((error) => {
      log.debug(`watchdog replay failed: ${String(error?.message ?? error)}`);
    });
  };
  onService(ctx, WATCHDOG_SERVICE, (_scoped, resolved) => {
    service = resolved;
    if (options.replayOnAttach !== false)
      maybeReplay();
  });
  if (options.replayOnAttach !== false) {
    tui.whenBound("dialogs", () => {
      dialogsReady = true;
      maybeReplay();
    });
  }
  return { available, notice: () => watchdogNotice(read()), view: read, offer, acknowledge };
}

// packages/mpd-tui-plugin/src/decisions.ts
var DECISION_EVENTS = [
  { event: "tui/input", permission: "session.input.intercept" },
  { event: "tui/rewind-prompt", permission: "session.rewind.intercept" },
  { event: "tui/session-switch", permission: "session.switch.intercept" },
  { event: "tui/compact", permission: "session.compact.intercept" }
];
var DECISION_ORDER = "mpd-tui";
function attemptDecisionEvents(ctx, tui, log) {
  const subs = DECISION_EVENTS.map(({ event, permission }) => ({
    event,
    permission,
    sub: tui.requestDecisionEvent(event, () => {
      return;
    }, { scope: event, order: DECISION_ORDER })
  }));
  const unsupported = () => subs.find(({ sub }) => sub.outcome().state !== "absent" && !sub.supported());
  const unbound = () => subs.every(({ sub }) => sub.outcome().state === "absent");
  const attempts = () => {
    if (unsupported() !== undefined || unbound())
      return [];
    return subs.map(({ event, permission, sub }) => {
      const thrown = sub.error();
      if (thrown !== undefined)
        return { event, state: "refused", reason: thrown };
      if (!sub.disposerReturned())
        return { event, state: "refused", reason: "subscribeDecision returned no disposer" };
      const granted = sub.granted();
      if (granted === true)
        return { event, state: "confirmed", reason: `${permission} granted` };
      if (granted === false)
        return { event, state: "refused", reason: `no grant for ${permission}@${event}` };
      return { event, state: "requested", reason: "grant state not queryable in this composition" };
    });
  };
  const outcome = () => {
    const missing = unsupported();
    if (missing !== undefined)
      return { id: missing.sub.outcome().id, state: "refused", detail: `${missing.sub.outcome().detail ?? "subscribeDecision is missing"}` };
    if (unbound())
      return { id: subs[0]?.sub.outcome().id ?? "", state: "absent", detail: "the mediated plugin host was not injected" };
    const measured = attempts();
    const confirmed = measured.filter((attempt) => attempt.state === "confirmed");
    const refused = measured.filter((attempt) => attempt.state === "refused");
    const first = refused[0] ?? measured[0];
    const id = subs[0]?.sub.outcome().id ?? "";
    if (confirmed.length > 0)
      return { id, state: "confirmed", detail: `${confirmed.length}/${measured.length} intercept point(s) registered` };
    if (refused.length === measured.length)
      return { id, state: "refused", detail: `${refused.length}/${measured.length} refused — ${first?.reason ?? "unknown"}` };
    return { id, state: "requested", detail: `unconfirmed — ${first?.reason ?? "unknown"}` };
  };
  const disclose = () => {
    const measured = attempts();
    if (measured.length === 0)
      return;
    const confirmed = measured.filter((attempt) => attempt.state === "confirmed");
    if (confirmed.length > 0) {
      log.info(`decision-event seam ACTIVE for ${confirmed.length} intercept point(s); handlers express no opinion`);
      return;
    }
    const first = measured.find((attempt) => attempt.state === "refused") ?? measured[0];
    log.warn("decision-event seam is ready but NOT activated: tui.dsh/v1alpha1#DecisionEvents registration was refused " + `(first refusal: ${first?.reason ?? "unknown"}). No input/rewind/session-switch/compact interception is claimed.`);
    return first?.reason;
  };
  tui.whenBound("pluginHost", () => {
    disclose();
  });
  return { outcome, attempts };
}

// packages/mpd-tui-plugin/src/theme.ts
var MPD_THEME = Object.freeze({
  name: "mpd-tui",
  displayName: "MPD 终端 (MPD terminal)",
  base: "dark",
  colors: Object.freeze({
    accent: "#7FB6E8",
    accentShimmer: "#A9D0F5",
    permission: "#E0B36A",
    promptBorder: "#5C7A99",
    text: "#E6EAF0",
    inactive: "#9AA6B2",
    subtle: "#7C8894",
    selectionBg: "#2C3E50",
    success: "#8FD1A4",
    error: "#E08A8A",
    warning: "#E3C77E"
  })
});
function registerTheme(ctx, tui, log) {
  let outcome = { id: "themes", state: "absent", detail: "the theme registry is not composed" };
  tui.whenBound("themes", (service, scope) => {
    const owner = scope ?? ctx;
    const registry = service;
    if (typeof registry?.register !== "function") {
      outcome = { id: "themes", state: "refused", detail: "the bound theme registry exposes no register()" };
      return;
    }
    try {
      const disposer = registry.register(MPD_THEME, owner);
      if (typeof disposer === "function")
        effectOn(owner, disposer, `mpd-tui theme ${MPD_THEME.name}`);
      outcome = { id: "themes", state: "requested", detail: `theme ${MPD_THEME.name} handed to the registry (the plugin face has no read-back)` };
    } catch (error) {
      outcome = { id: "themes", state: "refused", detail: String(error?.message ?? error) };
    }
  });
  log.debug(`theme ${MPD_THEME.name}: registration requested through the theme seam`);
  return { outcome: () => outcome };
}

// packages/mpd-tui-plugin/src/commands.ts
var USAGE = `/${COMMAND_ROOT} [${COMMAND_ACTIONS.join("|")}]`;
function registerCommands(tui, actions) {
  const handle = tui.registerCommand({
    name: COMMAND_ROOT,
    description: "MPD: open the board or the team surfaces, list the workmate library, or print the status line",
    handler: async (invocation) => {
      const raw = typeof invocation?.rawInput === "string" ? invocation.rawInput.trim().toLowerCase() : "";
      const session = invocation?.agent?.session;
      if (raw === "") {
        const picked = await actions.pickAction();
        return runAction(picked ?? "board", actions, session);
      }
      const head = raw.split(/\s+/u)[0] ?? "";
      return runAction(head, actions, session);
    }
  });
  tui.registerCommand({
    name: MODEL_COMMAND,
    description: MODEL_COMMAND_DESCRIPTION,
    handler: async () => actions.openModelMenu()
  });
  return { outcome: () => handle.outcome() };
}
function runAction(action, actions, session) {
  if (action === "board") {
    actions.recordBoardOpened("command", session);
    const opened = actions.openBoard("command");
    return opened ? { kind: "success" } : { kind: "error", text: t("command.boardMissing") };
  }
  if (action === "workmates")
    return { kind: "success", text: clamp(actions.workmatesText()) };
  if (action === "status")
    return { kind: "success", text: clamp(actions.statusText()) };
  if (action === "team") {
    return actions.openTeam() ? { kind: "success" } : { kind: "error", text: t("command.teamMissing") };
  }
  if (action === "subagents") {
    return actions.openSubagents() ? { kind: "success" } : { kind: "error", text: t("command.subagentsMissing") };
  }
  if (action === "panel") {
    const route = actions.openPanel();
    return { kind: "success", text: clamp(panelStatusLine(route.outcome, route.id)) };
  }
  if (action === "dag")
    return { kind: "success", text: clamp(pageLine("dag", actions.openDag())) };
  if (action === "workmate")
    return { kind: "success", text: clamp(pageLine("workmate", actions.openWorkmate())) };
  if (action === "watchdog") {
    const route = actions.openWatchdog();
    if (route.outcome === "opened")
      return { kind: "success", text: clamp(t("watchdog.commandOpened", { id: route.id ?? "?" })) };
    if (route.sceneOpened === true)
      return { kind: "success", text: clamp(t("watchdog.commandSceneOpened")) };
    if (route.outcome === "fallback")
      return { kind: "error", text: clamp(t("watchdog.commandOpenRefused")) };
    if (route.outcome === "refused")
      return { kind: "error", text: clamp(t("watchdog.commandRefused")) };
    if (route.reason === "disabled")
      return { kind: "error", text: clamp(t("watchdog.commandDisabled")) };
    return { kind: "error", text: clamp(t("watchdog.commandAbsent")) };
  }
  if (action === "plan") {
    return actions.openPlan() ? { kind: "success" } : { kind: "error", text: t("command.planMissing") };
  }
  return { kind: "error", text: t("command.unknownAction", { action: clamp(action, 40), usage: USAGE }) };
}
function appendBoardOpened(session, typeKnown, via, view, log) {
  if (session === undefined || typeof session.append !== "function")
    return false;
  if (!typeKnown) {
    log.debug("board-opened record skipped: the event type is not known to the live dsh-session copy");
    return false;
  }
  try {
    session.append(BOARD_OPENED_EVENT, { view, via, at: Date.now() });
    return true;
  } catch (error) {
    log.debug(`board-opened record failed: ${String(error?.message ?? error)}`);
    return false;
  }
}
function clamp(value, maxCells = 800) {
  return scalarText(value, maxCells) ?? "";
}
function pageLine(slug, route) {
  return `${slug} · ${panelStatusLine(route.outcome, route.id)}`;
}

// packages/mpd-tui-plugin/src/model-menu.ts
var MODEL_NAMESPACE = "mpd";
var ROUTE_LEAVES = ["provider", "model", "reasoningEffort"];
var GROUP_SCOPE_ID = "group";
var ACTION_SET = "set";
var ACTION_CLEAR = "clear";
var MAX_GROUP_ROUTES = 3;
var PANEL_TIMEOUT_MS = 120000;
var MENU_TEXT = {
  titleGroup: { zh: "MPD 模型分组", en: "MPD model group" },
  titleScope: { zh: "MPD 编辑范围", en: "MPD edit scope" },
  titleAction: { zh: "MPD 路由操作", en: "MPD route action" },
  titleProvider: { zh: "MPD 提供商 · {target}", en: "MPD provider · {target}" },
  titleModel: { zh: "MPD 模型 · {target}", en: "MPD model · {target}" },
  titleEffort: { zh: "MPD 推理强度 · {target}", en: "MPD reasoning effort · {target}" },
  titleConfirm: { zh: "把同一路由写入 {group} 的 {n} 个代理？", en: "write the same route to {n} agents in {group}?" },
  groupMembers: { zh: "成员：{members}", en: "members: {members}" },
  groupCount: { zh: "已配置 {configured}/{total}", en: "{configured}/{total} configured" },
  groupRoutes: { zh: "当前：{routes}", en: "current: {routes}" },
  groupRoutesMore: { zh: "（另有 {n} 条不同路由）", en: " (+{n} more distinct)" },
  routeCurrent: { zh: "当前：{route}", en: "current: {route}" },
  routeFallbacks: { zh: "（另有 {n} 个回退）", en: " (+{n} fallbacks)" },
  routeUnconfigured: { zh: "当前：<unconfigured>", en: "current: <unconfigured>" },
  routeInvalid: { zh: "当前：<invalid>", en: "current: <invalid>" },
  routeUnavailable: { zh: "当前：<unavailable>", en: "current: <unavailable>" },
  unconfiguredToken: { zh: "<unconfigured>", en: "<unconfigured>" },
  scopeGroup: { zh: "整组（{n} 个代理）", en: "whole group ({n} agents)" },
  scopeGroupHint: {
    zh: "把同一路由写入全部 {n} 个代理；写入前会列出每个代理的当前路由并请求确认",
    en: "write the SAME route to all {n} agents — every current route is listed and confirmed before anything is written"
  },
  actionSet: { zh: "设置一条新路由", en: "set a new route" },
  actionSetHint: { zh: "接下来选择提供商、模型与推理强度", en: "choose a provider, a model and a reasoning effort next" },
  actionClear: { zh: "清除该代理的路由（移除 {key}）", en: "clear this agent's route (removes {key})" },
  actionClearHint: {
    zh: "移除 {key} —— 之后该代理的每次派生都会被拒绝，直到重新配置",
    en: "removes {key} — every spawn of this agent is then REFUSED until it is configured again"
  },
  confirmHead: {
    zh: "整组写入会用同一路由覆盖下列代理；下面列出的是覆盖前的当前生效路由。",
    en: "a whole-group write OVERWRITES the agents below with the same route; the routes listed are what is there NOW."
  },
  confirmLine: { zh: "{agent}：{state}", en: "{agent}: {state}" },
  providerHint: { zh: "该代理的提供商；模型列表来自它", en: "this agent's provider; the model list comes from it" },
  modelHint: { zh: "该代理的模型", en: "this agent's model" },
  effortHint: { zh: "该代理的推理强度", en: "this agent's reasoning effort" },
  sealedByDialogs: {
    zh: "mpd-model: 该组合没有对话框接缝（无界面嵌入），未打开菜单，也未写入任何设置",
    en: "mpd-model: this composition has no dialogs seam (a headless embedder) — no menu was opened and nothing was written"
  },
  sealedByCancelGroup: { zh: "mpd-model: 已取消分组选择，未写入任何设置", en: "mpd-model: the group panel was cancelled — nothing was written" },
  sealedByCancelScope: { zh: "mpd-model: 已取消范围选择，未写入任何设置", en: "mpd-model: the scope panel was cancelled — nothing was written" },
  sealedByCancelAction: { zh: "mpd-model: 已取消操作选择，未写入任何设置", en: "mpd-model: the action panel was cancelled — nothing was written" },
  sealedByCancelProvider: { zh: "mpd-model: 已取消提供商选择，未写入任何设置", en: "mpd-model: the provider panel was cancelled — nothing was written" },
  sealedByCancelModel: { zh: "mpd-model: 已取消模型选择，未写入任何设置", en: "mpd-model: the model panel was cancelled — nothing was written" },
  sealedByCancelEffort: { zh: "mpd-model: 已取消推理强度选择，未写入任何设置", en: "mpd-model: the reasoning-effort panel was cancelled — nothing was written" },
  sealedByCancelConfirm: { zh: "mpd-model: 未确认整组写入，未写入任何设置", en: "mpd-model: the group write was not confirmed — nothing was written" },
  sealedByNoNamespace: {
    zh: "mpd-model: 该组合没有可写的设置接缝，未写入任何设置",
    en: "mpd-model: this composition exposes no settings write seam — nothing was written"
  },
  sealedByRefused: { zh: "mpd-model: 设置写入被拒绝（{error}）", en: "mpd-model: the settings write was refused ({error})" },
  sealedByNoGroup: { zh: "mpd-model: 未知分组“{group}”，未写入任何设置", en: 'mpd-model: unknown group "{group}" — nothing was written' },
  sealedByNoAgent: { zh: "mpd-model: 未知代理“{agent}”，未写入任何设置", en: 'mpd-model: unknown agent "{agent}" — nothing was written' },
  sealedByUnknownAction: { zh: "mpd-model: 未知操作“{action}”，未写入任何设置", en: 'mpd-model: unknown action "{action}" — nothing was written' },
  catalogFallback: {
    zh: "实时模型目录不可用（{why}）——面板列出的是内置回退清单，不是实时目录",
    en: "the live model catalog is unavailable ({why}) — the panels list the declared fallback, not the live catalog"
  },
  catalogDegraded: { zh: "模型目录读取不完整", en: "the catalog read was incomplete" },
  catalogAbsent: { zh: "该组合没有 llmCatalog 接缝", en: "this composition exposes no llmCatalog seam" },
  catalogThrew: { zh: "读取抛错：{error}", en: "the read threw: {error}" },
  wroteAgent: {
    zh: "mpd-model: 代理 {agent} 已设置 提供商 {provider} · 模型 {model} · 推理强度 {effort}；{disclosure}。{notLost}",
    en: "mpd-model: agent {agent} set to provider {provider} · model {model} · reasoning effort {effort}; {disclosure}. {notLost}"
  },
  wroteGroup: {
    zh: "mpd-model: 分组 {group} 的 {n} 个代理已设置同一路由（{leaves} 个叶子写入各自 agentRoutes 条目）：提供商 {provider} · 模型 {model} · 推理强度 {effort}；{disclosure}。{notLost}",
    en: "mpd-model: group {group} — {n} agents set to the same route ({leaves} leaves under each agent's own agentRoutes entry): provider {provider} · model {model} · reasoning effort {effort}; {disclosure}. {notLost}"
  },
  cleared: {
    zh: "mpd-model: 代理 {agent} 的路由已清除（移除 {key}）—— 该代理的派生将被拒绝，直到重新配置；{disclosure}。{notLost}",
    en: "mpd-model: agent {agent} cleared (removed {key}) — spawns for this agent will be REFUSED until it is configured again; {disclosure}. {notLost}"
  }
};
function fill(text, params) {
  let out = text;
  for (const [name, value] of Object.entries(params))
    out = out.split(`{${name}}`).join(value);
  return out;
}
function say(key, lang, params = {}) {
  return fill(pick(MENU_TEXT[key], lang), params);
}
function short(value) {
  return scalarText(value, 60) ?? value;
}
function agentRouteText(lang, display) {
  if (display.state === "ok") {
    return say("routeCurrent", lang, { route: display.route }) + (display.fallbacks > 0 ? say("routeFallbacks", lang, { n: String(display.fallbacks) }) : "");
  }
  if (display.state === "unconfigured")
    return pick(MENU_TEXT.routeUnconfigured, lang);
  if (display.state === "invalid")
    return pick(MENU_TEXT.routeInvalid, lang);
  return pick(MENU_TEXT.routeUnavailable, lang);
}
function groupSummary(lang, members, displays) {
  if (displays === undefined)
    return "";
  const configured = members.filter((member) => displays[member]?.state === "ok").length;
  const routes = [];
  for (const member of members) {
    const display = displays[member];
    if (display === undefined || display.state !== "ok")
      continue;
    if (!routes.includes(display.route))
      routes.push(display.route);
  }
  const count = say("groupCount", lang, { configured: String(configured), total: String(members.length) });
  const routeText = routes.length === 0 ? say("groupRoutes", lang, { routes: pick(MENU_TEXT.unconfiguredToken, lang) }) : say("groupRoutes", lang, {
    routes: routes.slice(0, MAX_GROUP_ROUTES).join(" · ") + (routes.length > MAX_GROUP_ROUTES ? say("groupRoutesMore", lang, { n: String(routes.length - MAX_GROUP_ROUTES) }) : "")
  });
  return `${count} · ${routeText}`;
}
function groupPanelOptions(lang, displays) {
  return TEAM_MODEL_SLOTS.map((slot, index) => {
    const group = TEAM_MODEL_SLOT_GROUPS[slot];
    const membersText = say("groupMembers", lang, { members: teamModelMembers(slot, lang) });
    const summary = groupSummary(lang, group.members, displays);
    return {
      id: slot,
      label: `${index + 1}. ${lang === "en" ? group.en : group.zh}`,
      description: summary === "" ? membersText : `${membersText} · ${summary}`
    };
  });
}
function scopePanelOptions(lang, slot, displays) {
  const members = TEAM_MODEL_SLOT_GROUPS[slot].members;
  const out = [{
    id: GROUP_SCOPE_ID,
    label: say("scopeGroup", lang, { n: String(members.length) }),
    description: say("scopeGroupHint", lang, { n: String(members.length) })
  }];
  for (const member of members) {
    const display = displays?.[member];
    out.push({ id: member, label: member, description: display === undefined ? undefined : agentRouteText(lang, display) });
  }
  return out;
}
function actionPanelOptions(lang, member) {
  const key = `${AGENT_ROUTES_PREFIX}.${member}`;
  return [
    { id: ACTION_SET, label: say("actionSet", lang), description: say("actionSetHint", lang) },
    { id: ACTION_CLEAR, label: say("actionClear", lang, { key }), description: say("actionClearHint", lang, { key }) }
  ];
}
function confirmationLines(lang, members, displays) {
  const head = pick(MENU_TEXT.confirmHead, lang);
  const lines = members.map((member) => {
    const display = displays[member] ?? { state: "unavailable" };
    return say("confirmLine", lang, { agent: member, state: agentRouteText(lang, display) });
  });
  return [head, ...lines].join(`
`);
}
function panelOptions(lists, provider, model, catalog) {
  const providers = isRecord2(catalog) && Array.isArray(catalog.providers) ? catalog.providers : [];
  const providerRow = provider === undefined ? undefined : providers.find((entry) => isRecord2(entry) && entry.id === provider);
  const keyedModels = [];
  if (isRecord2(providerRow) && Array.isArray(providerRow.models)) {
    for (const entry of providerRow.models) {
      if (isRecord2(entry) && typeof entry.id === "string" && entry.id.length > 0) {
        keyedModels.push({ value: entry.id, label: typeof entry.name === "string" && entry.name.length > 0 ? entry.name : entry.id });
      }
    }
  }
  const modelRow = model === undefined ? undefined : findModel(providers, model);
  const keyedEfforts = [];
  if (isRecord2(modelRow) && Array.isArray(modelRow.efforts)) {
    for (const entry of modelRow.efforts) {
      if (isRecord2(entry) && typeof entry.id === "string" && entry.id.length > 0) {
        keyedEfforts.push({ value: entry.id, label: typeof entry.name === "string" && entry.name.length > 0 ? entry.name : effortLabel(entry.id) });
      }
    }
  }
  return {
    provider: lists.provider,
    model: keyedModels.length > 0 ? keyedModels : lists.model,
    reasoningEffort: keyedEfforts.length > 0 ? keyedEfforts : lists.reasoningEffort
  };
}
function findModel(providers, model) {
  for (const provider of providers) {
    if (!isRecord2(provider) || !Array.isArray(provider.models))
      continue;
    for (const entry of provider.models) {
      if (isRecord2(entry) && entry.id === model)
        return entry;
    }
  }
  return;
}
function isRecord2(value) {
  return typeof value === "object" && value !== null;
}
function routeTableOf(value) {
  if (!isRecord2(value))
    return {};
  for (const candidate of [value, value.user, value.value]) {
    if (!isRecord2(candidate))
      continue;
    const routes = candidate[AGENT_ROUTES_PREFIX];
    if (isRecord2(routes))
      return routes;
  }
  return {};
}
function routeKeyFor(table, member) {
  const key = agentNameKey(member);
  if (key === "")
    return member;
  for (const candidate of Object.keys(table)) {
    if (agentNameKey(candidate) === key)
      return candidate;
  }
  return member;
}
function hasStoredRoute(adapter, member) {
  const key = agentNameKey(member);
  if (key === "")
    return false;
  for (const namespace of [SETTINGS_ENTRY, MODEL_NAMESPACE]) {
    const reader = adapter.settingsReader?.(namespace);
    if (reader === undefined)
      continue;
    let value;
    try {
      value = reader.get();
    } catch {
      continue;
    }
    if (Object.keys(routeTableOf(value)).some((candidate) => agentNameKey(candidate) === key))
      return true;
  }
  return false;
}
function locateNamespace(adapter, member) {
  const key = agentNameKey(member);
  let revision;
  for (const namespace of [SETTINGS_ENTRY, MODEL_NAMESPACE]) {
    const reader = adapter.settingsReader?.(namespace);
    if (reader === undefined)
      continue;
    try {
      revision = reader.describe()?.revision;
    } catch {}
    let value;
    try {
      value = reader.get();
    } catch {
      continue;
    }
    const table = routeTableOf(value);
    if (key !== "" && Object.keys(table).some((candidate) => agentNameKey(candidate) === key))
      return { namespace, revision, table };
  }
  return { namespace: SETTINGS_ENTRY, revision, table: {} };
}
function routeTargetForGroup(adapter, members) {
  for (const member of members) {
    const located = locateNamespace(adapter, member);
    if (located.namespace === SETTINGS_ENTRY && Object.keys(located.table).length > 0)
      return located;
  }
  for (const member of members) {
    const located = locateNamespace(adapter, member);
    if (Object.keys(located.table).length > 0)
      return located;
  }
  return locateNamespace(adapter, members[0] ?? "");
}
async function openModelMenu(tui, log, options = {}) {
  const lang = resolveLang(options.langInputs);
  const dialogs = options.dialogs ?? createDialogs(tui, log);
  if (!dialogs.available())
    return { kind: "error", text: say("sealedByDialogs", lang) };
  const adapter = options.adapter ?? resolveCatalogReader(options.ctx);
  let catalog;
  let catalogWhy;
  if (typeof adapter.llmCatalog !== "function") {
    catalogWhy = say("catalogAbsent", lang);
  } else {
    try {
      catalog = await adapter.llmCatalog();
      if (catalog === undefined || catalog === null)
        catalogWhy = say("catalogAbsent", lang);
      else if (catalog.degraded === true)
        catalogWhy = say("catalogDegraded", lang);
    } catch (error) {
      catalogWhy = say("catalogThrew", lang, { error: String(error?.message ?? error) });
    }
  }
  const lists = teamModelOptionLists(catalog);
  log.info(`/${MODEL_COMMAND} catalog=${catalogWhy === undefined ? "live" : "fallback"}` + ` provider=${lists.source.provider}(${lists.provider.length}) model=${lists.source.model}(${lists.model.length})` + ` reasoningEffort=${lists.source.reasoningEffort}(${lists.reasoningEffort.length})`);
  const service = options.configService ?? configServiceOf(options.ctx);
  const displays = {};
  for (const member2 of AGENT_ROUTE_MEMBERS)
    displays[member2] = agentRouteDisplay(service, member2);
  const slot = await dialogs.select(say("titleGroup", lang), groupPanelOptions(lang, displays), PANEL_TIMEOUT_MS);
  if (slot === undefined)
    return { kind: "error", text: say("sealedByCancelGroup", lang) };
  if (!TEAM_MODEL_SLOTS.includes(slot))
    return { kind: "error", text: say("sealedByNoGroup", lang, { group: short(slot) }) };
  const slotId = slot;
  const group = TEAM_MODEL_SLOT_GROUPS[slotId];
  const groupName = lang === "en" ? group.en : group.zh;
  const scope = await dialogs.select(say("titleScope", lang), scopePanelOptions(lang, slotId, displays), PANEL_TIMEOUT_MS);
  if (scope === undefined)
    return { kind: "error", text: say("sealedByCancelScope", lang) };
  const wholeGroup = scope === GROUP_SCOPE_ID;
  let member;
  if (!wholeGroup) {
    member = group.members.find((candidate) => candidate === scope);
    if (member === undefined)
      return { kind: "error", text: say("sealedByNoAgent", lang, { agent: short(scope) }) };
  }
  let action = ACTION_SET;
  if (member !== undefined && hasStoredRoute(adapter, member)) {
    const picked = await dialogs.select(say("titleAction", lang), actionPanelOptions(lang, member), PANEL_TIMEOUT_MS);
    if (picked === undefined)
      return { kind: "error", text: say("sealedByCancelAction", lang) };
    if (picked !== ACTION_SET && picked !== ACTION_CLEAR)
      return { kind: "error", text: say("sealedByUnknownAction", lang, { action: short(picked) }) };
    action = picked;
  }
  const fallback = catalogWhy === undefined ? "" : ` · ${say("catalogFallback", lang, { why: catalogWhy })}`;
  if (action === ACTION_CLEAR && member !== undefined) {
    const clearTarget = locateNamespace(adapter, member);
    if (typeof adapter.settingsMutate !== "function")
      return { kind: "error", text: say("sealedByNoNamespace", lang) };
    const clearKey = routeKeyFor(clearTarget.table, member);
    const cleared = await adapter.settingsMutate(clearTarget.namespace, [{ op: "unset", path: [AGENT_ROUTES_PREFIX, clearKey] }], clearTarget.revision);
    if (!cleared.ok)
      return { kind: "error", text: say("sealedByRefused", lang, { error: short(cleared.error) }) };
    log.info(`/${MODEL_COMMAND} cleared ${clearTarget.namespace}.${AGENT_ROUTES_PREFIX}.${clearKey}`);
    return {
      kind: "success",
      text: `${say("cleared", lang, {
        agent: member,
        key: `${AGENT_ROUTES_PREFIX}.${clearKey}`,
        disclosure: BRIDGE_DISCLOSURE,
        notLost: BRIDGE_NOT_LOST
      })}${fallback}`
    };
  }
  const targetName = wholeGroup ? groupName : member ?? "";
  const provider = await dialogs.select(say("titleProvider", lang, { target: short(targetName) }), lists.provider.map((option) => ({ id: option.value, label: option.label, description: say("providerHint", lang) })), PANEL_TIMEOUT_MS);
  if (provider === undefined)
    return { kind: "error", text: say("sealedByCancelProvider", lang) };
  const models = panelOptions(lists, provider, undefined, catalog).model;
  const model = await dialogs.select(say("titleModel", lang, { target: short(targetName) }), models.map((option) => ({ id: option.value, label: option.label, description: say("modelHint", lang) })), PANEL_TIMEOUT_MS);
  if (model === undefined)
    return { kind: "error", text: say("sealedByCancelModel", lang) };
  const efforts = panelOptions(lists, provider, model, catalog).reasoningEffort;
  const effort = await dialogs.select(say("titleEffort", lang, { target: short(targetName) }), efforts.map((option) => ({ id: option.value, label: option.label, description: say("effortHint", lang) })), PANEL_TIMEOUT_MS);
  if (effort === undefined)
    return { kind: "error", text: say("sealedByCancelEffort", lang) };
  const agents = wholeGroup ? group.members : [member ?? ""];
  if (wholeGroup) {
    const confirmed = await dialogs.confirm(say("titleConfirm", lang, { group: groupName, n: String(agents.length) }), confirmationLines(lang, agents, displays));
    if (confirmed !== true)
      return { kind: "error", text: say("sealedByCancelConfirm", lang) };
  }
  if (typeof adapter.settingsMutate !== "function")
    return { kind: "error", text: say("sealedByNoNamespace", lang) };
  const target = wholeGroup ? routeTargetForGroup(adapter, agents) : locateNamespace(adapter, agents[0] ?? "");
  const ops = [];
  for (const agent of agents) {
    const key = routeKeyFor(target.table, agent);
    for (const leaf of ROUTE_LEAVES) {
      ops.push({ op: "set", path: [AGENT_ROUTES_PREFIX, key, leaf], value: leaf === "provider" ? provider : leaf === "model" ? model : effort });
    }
  }
  const written = await adapter.settingsMutate(target.namespace, ops, target.revision);
  if (!written.ok)
    return { kind: "error", text: say("sealedByRefused", lang, { error: short(written.error) }) };
  log.info(wholeGroup ? `/${MODEL_COMMAND} wrote ${target.namespace}.${AGENT_ROUTES_PREFIX} (${String(agents.length)} agents, ${String(ops.length)} leaves) = ${provider}/${model}/${effort}` : `/${MODEL_COMMAND} wrote ${target.namespace}.${AGENT_ROUTES_PREFIX}.${agents[0] ?? ""} = ${provider}/${model}/${effort}`);
  return {
    kind: "success",
    text: overallSentence(lang, { wholeGroup, groupName, agents, provider, model, effort, disclosure: BRIDGE_DISCLOSURE, notLost: BRIDGE_NOT_LOST }) + fallback
  };
}
function overallSentence(lang, write) {
  if (write.wholeGroup) {
    return say("wroteGroup", lang, {
      group: write.groupName,
      n: String(write.agents.length),
      leaves: String(ROUTE_LEAVES.length),
      provider: short(write.provider),
      model: short(write.model),
      effort: short(write.effort),
      disclosure: write.disclosure,
      notLost: write.notLost
    });
  }
  return say("wroteAgent", lang, {
    agent: write.agents[0] ?? "",
    provider: short(write.provider),
    model: short(write.model),
    effort: short(write.effort),
    disclosure: write.disclosure,
    notLost: write.notLost
  });
}

// packages/mpd-tui-plugin/src/index.ts
var name = "mpd-tui";
var Config = markVolatile(Schema.object({
  statusLine: Schema.boolean().default(true),
  statusIntervalMs: Schema.number().default(3000),
  renderers: Schema.boolean().default(true),
  settingsSection: Schema.boolean().default(true),
  scene: Schema.boolean().default(true),
  commandTrees: Schema.boolean().default(true),
  commands: Schema.boolean().default(true),
  shortcuts: Schema.boolean().default(true),
  dialogs: Schema.boolean().default(true),
  panel: Schema.boolean().default(true),
  workmate: Schema.boolean().default(true),
  watchdog: Schema.boolean().default(true),
  panelAutoOpen: Schema.boolean().default(true),
  dashboardKey: Schema.boolean().default(true),
  wheelInvert: Schema.boolean().default(false),
  sessionEvents: Schema.boolean().default(true),
  decisionEvents: Schema.boolean().default(true),
  logPrefix: Schema.string().default("mpd-tui")
}));
function resolveConfig(config = {}) {
  const bool = (value, fallback) => typeof value === "boolean" ? value : fallback;
  const valid = typeof config.statusIntervalMs === "number" && Number.isFinite(config.statusIntervalMs) && config.statusIntervalMs >= 0;
  return {
    statusLine: bool(config.statusLine, true),
    statusIntervalMs: valid ? config.statusIntervalMs : 3000,
    renderers: bool(config.renderers, true),
    settingsSection: bool(config.settingsSection, true),
    scene: bool(config.scene, true),
    commandTrees: bool(config.commandTrees, true),
    commands: bool(config.commands, true),
    shortcuts: bool(config.shortcuts, true),
    dialogs: bool(config.dialogs, true),
    panel: bool(config.panel, true),
    workmate: bool(config.workmate, true),
    watchdog: bool(config.watchdog, true),
    panelAutoOpen: bool(config.panelAutoOpen, true),
    dashboardKey: bool(config.dashboardKey, true),
    wheelInvert: bool(config.wheelInvert, false),
    sessionEvents: bool(config.sessionEvents, true),
    decisionEvents: bool(config.decisionEvents, true),
    logPrefix: typeof config.logPrefix === "string" && config.logPrefix.length > 0 ? config.logPrefix : "mpd-tui"
  };
}
function resolveAdapter(ctx) {
  try {
    const mounted = serviceOf(ctx, "mpdDsh");
    if (mounted !== undefined)
      return mounted;
  } catch {}
  return createDshAdapter(ctx);
}
function workspaceResolver(ctx, adapter) {
  const resolved = adapter ?? resolveAdapter(ctx);
  return (sessionId, cwd) => {
    if (cwd !== undefined && cwd !== "")
      return cwd;
    try {
      const sessionRoot = sessionId === undefined ? undefined : resolved.workspaceRootForSession?.(sessionId);
      if (sessionRoot !== undefined)
        return sessionRoot;
      const roots = resolved.workspaceRootsAll() ?? [];
      if (sessionId && roots.length > 1)
        return "";
      return roots.length === 1 ? roots[0] ?? resolved.workspaceRoot() : resolved.workspaceRoot();
    } catch {
      return createDshAdapter(ctx).workspaceRoot();
    }
  };
}
function createPlanActions(adapter, log) {
  const PLAN_TOOL = "agent_teams_plan";
  const sessionIdOfAgent = (agent) => {
    const session = agent?.session;
    return typeof session?.id === "string" ? session.id : undefined;
  };
  const liveAgentFor = (sessionId) => {
    if (typeof adapter.liveAgent !== "function" || typeof adapter.liveAgents !== "function")
      return;
    const wanted = typeof sessionId === "string" ? sessionId : "";
    try {
      if (wanted !== "") {
        const byId = adapter.liveAgent(wanted);
        if (byId !== undefined)
          return byId;
        return adapter.liveAgents().find((candidate) => sessionIdOfAgent(candidate) === wanted);
      }
      const live = adapter.liveAgents();
      return live.length === 1 ? live[0] : undefined;
    } catch {
      return;
    }
  };
  const call = async (args, sessionId) => {
    const agent = liveAgentFor(sessionId);
    if (agent === undefined) {
      const error = typeof sessionId === "string" && sessionId !== "" ? `session "${scalarText(sessionId, 80) ?? sessionId}" is not live in this process — no live agent to speak as, so nothing was called` : "no live agent to speak as and no session id on this surface — nothing was called";
      log.warn(`plan ${String(args.action)} refused: ${scalarText(error, 200) ?? error}`);
      return { ok: false, error };
    }
    try {
      const result = await adapter.executeTool({ name: PLAN_TOOL, arguments: args, agent });
      if (result.ok && !result.isError)
        return { ok: true, ...result.value === undefined ? {} : { value: result.value } };
      return { ok: false, error: typeof result.error === "string" ? result.error : JSON.stringify(result.error ?? result.raw ?? "the call failed") };
    } catch (error) {
      log.warn(`plan ${String(args.action)} failed: ${String(error?.message ?? error)}`);
      return { ok: false, error: String(error?.message ?? error) };
    }
  };
  return {
    available: () => {
      try {
        return adapter.hasTool(PLAN_TOOL);
      } catch {
        return false;
      }
    },
    approve: async (input) => call({ action: "approve", confirmation: input.confirmation }, input.sessionId ?? input.captainSessionId),
    discard: async (input) => call({ action: "delete" }, input.sessionId ?? input.captainSessionId)
  };
}
function homeDir() {
  const env = process.env.HOME;
  if (typeof env === "string" && env.length > 0)
    return env;
  try {
    return homedir5();
  } catch {
    return "";
  }
}
function apply(ctx, config = {}) {
  const resolved = resolveConfig(config);
  const adapter = resolveAdapter(ctx);
  const tui = resolveTuiAdapter(ctx, { activationLocal: true });
  const workspaceRoot = workspaceResolver(ctx, adapter);
  const log = createLog(ctx?.logger, resolved.logPrefix, process.env, () => tui.diagnosticSink({ root: workspaceRoot }));
  const home = () => homeDir();
  const teamViews = (workspace = workspaceRoot()) => liveTeamViews(adapter, workspace);
  let teamsService;
  let panelAttention;
  const autoOpenLatch = { spent: false };
  onService(ctx, "mpdTeams", (_scoped, service) => {
    teamsService = service;
    try {
      panelAttention?.resubscribe();
    } catch {}
  });
  const teamRecords = (workspace = workspaceRoot()) => mpdTeamRecords(teamsService, workspace);
  const feeds = new Map;
  let feedService;
  const teamFeed = (sessionId, cwd) => {
    const service = teamsService;
    if (feedService !== service) {
      feeds.clear();
      feedService = service;
    }
    if (typeof service?.subscribe !== "function")
      return;
    const workspace = workspaceRoot(sessionId, cwd);
    if (workspace === "")
      return;
    const existing = feeds.get(workspace);
    if (existing !== undefined)
      return existing;
    const subscribe = (listener) => service.subscribe?.(workspace, listener) ?? (() => {});
    feeds.set(workspace, subscribe);
    return subscribe;
  };
  const sceneTeamDeps = {
    teams: () => teamsService,
    subscribeTeams: teamFeed
  };
  const planReader = (sessionId, cwd) => {
    const workspace = workspaceRoot(sessionId, cwd);
    return workspace === "" ? undefined : readPlanView(teamsService, workspace, sessionId);
  };
  const sessionEventTypeKnown = resolved.sessionEvents ? registerLogOnlyEventType(BOARD_OPENED_EVENT, log) : false;
  const outcomes = [];
  const record = (handle) => {
    const measured = handle.outcome();
    outcomes.push({ id: measured.id, outcome: measured });
  };
  const skipped = (key, detail) => tui.skipped(key, detail);
  let configHandle;
  const bridgeRead = () => {
    try {
      const skipped2 = configHandle?.states?.()?.writeback?.skipped;
      if (skipped2 === "no-live-session")
        return NO_LIVE_SESSION_NOTICE;
      if (skipped2 === "ambiguous-multi-root")
        return AMBIGUOUS_MULTI_ROOT_NOTICE;
      return;
    } catch {
      return;
    }
  };
  onService(ctx, "mpdConfig", (_scoped, service) => {
    configHandle = service;
  });
  setWheelInvertRead(() => {
    try {
      return wheelInvertFrom(configHandle?.get?.(), resolved.wheelInvert);
    } catch {
      return resolved.wheelInvert;
    }
  });
  const dialogs = createDialogs(tui, log);
  let status = {
    ...tui.skipped("status", "not wired yet"),
    refresh: () => {}
  };
  const watchdogFrontDoor = attachWatchdogFrontDoor(ctx, tui, log, {
    workspaceRoot,
    dialogs,
    onAcknowledged: () => status.refresh()
  });
  const noticeRead = () => composeNotices(bridgeRead(), watchdogFrontDoor.notice());
  status = resolved.statusLine ? registerStatus(ctx, tui, log, workspaceRoot, home, resolved.statusIntervalMs, noticeRead, teamViews, teamRecords) : { ...skipped("status", "disabled by config"), refresh: () => {} };
  const scene = resolved.scene ? registerScene(ctx, tui, log, workspaceRoot, home, (workspace) => watchdogFrontDoor.view(workspace).holds, createPlanActions(adapter, log), planReader, teamViews, teamRecords, (ui) => tui.rememberHostKit(ui), sceneTeamDeps) : {
    ...skipped("scenes", "disabled by config"),
    open: () => false,
    openScene: () => false,
    openTeam: () => false,
    openPlan: () => false,
    openSubagents: () => false
  };
  const panel = registerPanelSurface(tui, {
    enabled: resolved.panel,
    readWorkflow: (sessionId, cwd) => readDashboardWorkflow(workspaceRoot, (workspace) => watchdogFrontDoor.view(workspace).holds, teamViews, teamRecords, () => teamsService, sessionId, cwd),
    subscribeTeams: teamFeed,
    openMergedScene: () => scene.openSubagents(),
    openFullscreenScene: () => scene.openTeam(),
    openAgentPage: (agentId) => openAgentPage(agentId),
    log
  });
  const openAgentPage = (agentId) => {
    requestSubagentDetail(agentId);
    if (scene.openSubagents())
      return true;
    takeSubagentDetailRequest();
    log.debug(`openAgentPage(${agentId}): no subagent scene is reachable here; the request was cleared`);
    return false;
  };
  const workmatePanel = registerWorkmatePanel(tui, {
    enabled: resolved.workmate,
    home,
    openScene: () => scene.open(),
    log
  });
  const watchdogTeamHead = (sessionId, cwd) => {
    const workflow = readDashboardWorkflow(workspaceRoot, () => [], teamViews, teamRecords, () => teamsService, sessionId, cwd);
    return workflow?.team === undefined ? undefined : { id: workflow.team.id, phase: workflow.team.phase };
  };
  const watchdogScene = registerWatchdogScene(tui, ctx, {
    enabled: resolved.scene,
    available: () => watchdogFrontDoor.available(),
    read: (sessionId, cwd) => watchdogFrontDoor.view(workspaceRoot(sessionId, cwd)),
    acknowledge: (upTo, sessionId, cwd) => watchdogFrontDoor.acknowledge(upTo, workspaceRoot(sessionId, cwd)),
    readTeam: watchdogTeamHead,
    log
  });
  const watchdogPanel = registerWatchdogPanel(tui, {
    enabled: resolved.watchdog,
    available: () => watchdogFrontDoor.available(),
    read: (sessionId, cwd) => watchdogFrontDoor.view(workspaceRoot(sessionId, cwd)),
    acknowledge: (upTo, sessionId, cwd) => watchdogFrontDoor.acknowledge(upTo, workspaceRoot(sessionId, cwd)),
    readTeam: watchdogTeamHead,
    ...resolved.scene ? { openFullscreen: () => watchdogScene.open() } : {},
    log
  });
  if (resolved.panel || resolved.watchdog) {
    tui.whenBound("panels", (_service, scope) => {
      try {
        panelAttention?.stop();
      } catch {}
      const surface = armPanelAttention({
        panelId: () => panel.id(),
        openPanel: (id) => {
          try {
            return tui.openPanel(id).opened() === true;
          } catch {
            return false;
          }
        },
        badgePanel: (id, badge) => {
          try {
            const seam = tui.panels();
            if (seam === undefined || typeof seam.badge !== "function")
              return;
            return seam.badge(id, badge) === true;
          } catch {
            return false;
          }
        },
        readWorkflow: () => readDashboardWorkflow(workspaceRoot, (workspace) => watchdogFrontDoor.view(workspace).holds, teamViews, teamRecords, () => teamsService),
        watchdogPanelId: () => watchdogPanel.id(),
        readWatchdog: () => watchdogFrontDoor.view(),
        feed: teamFeed,
        autoOpen: resolved.panelAutoOpen,
        autoOpenLatch,
        log
      });
      panelAttention = surface;
      if (typeof scope.effect === "function")
        scope.effect(() => () => surface.stop(), "mpd-tui: panel attention");
    });
  }
  const dashboardKeyEnabled = () => {
    let saved;
    try {
      const live = configHandle?.get?.(DASHBOARD_TAKEOVER_KNOB);
      if (typeof live === "boolean")
        saved = live;
    } catch {}
    return takeoverArmed(tui.panelSeamBound(), saved, resolved.dashboardKey);
  };
  const dashboardKey = !tui.panelSeamBound() ? resolved.dashboardKey ? registerDashboardKey(ctx, tui, {
    enabled: dashboardKeyEnabled,
    mergedSceneAvailable: () => resolved.scene && tui.scenes() !== undefined,
    readWorkflow: () => readDashboardWorkflow(workspaceRoot, (workspace) => watchdogFrontDoor.view(workspace).holds, teamViews, teamRecords),
    openMergedScene: () => scene.openSubagents(),
    log
  }) : tui.skipped("status", "the Ctrl+A takeover is disabled by the mpd-tui row config (dashboardKey: false)") : tui.skipped("status", "the host exposes the sidebar panel seam (dsh-tui 0.13.0+), so the legacy Ctrl+A host-input contact stays inert: Ctrl+A keeps its host dashboard meaning and the merged view opens through alt+a and /mpd panel");
  const renderers = resolved.renderers ? registerRenderers(ctx, tui, log) : skipped("renderers", "disabled by config");
  const settings = resolved.settingsSection ? registerSettingsSection(ctx, tui, log) : skipped("settingsSections", "disabled by config");
  const trees = resolved.commandTrees ? registerCommandTrees(tui) : skipped("commandTrees", "disabled by config");
  const openMergedPanel = () => {
    const routed = panel.openOrScene();
    return { ...routed, id: panel.id() };
  };
  const openPage = (page) => {
    if (page.disabled?.() === true)
      return { outcome: "unavailable", sceneOpened: false, id: undefined, reason: "disabled" };
    const id = page.id();
    if (tui.panelSeamBound() && id === undefined && page.outcome?.().state === "refused") {
      return { outcome: "refused", sceneOpened: page.openScene(), id };
    }
    if (!tui.panelSeamBound())
      return { outcome: "unavailable", sceneOpened: page.openScene(), id, reason: "seam-absent" };
    if (id === undefined)
      return { outcome: "unavailable", sceneOpened: page.openScene(), id, reason: "not-yet" };
    if (typeof tui.panels()?.open !== "function") {
      return { outcome: "unavailable", sceneOpened: page.openScene(), id, reason: "seam-absent" };
    }
    const result = tui.openPanel(id);
    if (result.opened() === true)
      return { outcome: "opened", sceneOpened: false, id };
    return { outcome: "fallback", sceneOpened: page.openScene(), id };
  };
  const shortcuts = resolved.shortcuts ? registerShortcuts(ctx, tui, log, {
    openBoard: () => scene.open(),
    openTeam: () => scene.openTeam(),
    openSubagents: () => {
      const route = openMergedPanel();
      return route.outcome === "opened" || route.sceneOpened;
    },
    refreshStatus: () => status.refresh(),
    pickWorkmate: () => {
      pickWorkmate(log, dialogs, workspaceRoot, home, scene, teamViews, teamRecords);
    }
  }) : skipped("shortcuts", "disabled by config");
  const panelsSummary = () => panelsSummaryLine({
    teamId: panel.id(),
    workmateId: workmatePanel.id(),
    seamBound: tui.panelSeamBound(),
    keeper: tui.panelEnableOutcome()
  });
  const commands = resolved.commands ? registerCommands(tui, {
    openBoard: () => scene.open(),
    openTeam: () => scene.openTeam(),
    openPlan: () => scene.openPlan(),
    openSubagents: () => {
      const route = openMergedPanel();
      return route.outcome === "opened" || route.sceneOpened;
    },
    openPanel: () => {
      const route = openMergedPanel();
      return { outcome: route.outcome, id: route.id };
    },
    openDag: () => {
      const route = openPage({ id: () => panel.id(), openScene: () => scene.openTeam(), disabled: () => panel.panel === undefined, outcome: () => panel.outcome() });
      return { outcome: route.outcome, id: route.id };
    },
    openWorkmate: () => {
      const route = openPage({ id: () => workmatePanel.id(), openScene: () => workmatePanel.openScene(), disabled: () => workmatePanel.panel === undefined, outcome: () => workmatePanel.outcome() });
      return { outcome: route.outcome, id: route.id };
    },
    openWatchdog: () => {
      const route = openPage({ id: () => watchdogPanel.id(), openScene: () => watchdogScene.open(), disabled: () => watchdogPanel.panel === undefined, outcome: () => watchdogPanel.outcome() });
      return { outcome: route.outcome, id: route.id, sceneOpened: route.sceneOpened };
    },
    statusText: () => boardSummary(workspaceRoot, home, teamViews, teamRecords) + String.fromCharCode(10) + panelsSummary(),
    workmatesText: () => {
      const state = readBoardState(workspaceRoot(), home(), teamViews(), teamRecords());
      return state.workmates.count === 0 ? t("command.workmatesNone") : t("command.workmatesList", { count: String(state.workmates.count), names: state.workmates.names.join(", ") });
    },
    pickAction: () => pickAction(log, dialogs),
    openModelMenu: () => openModelMenu(tui, log, { dialogs, ctx }),
    recordBoardOpened: (via, session) => {
      if (!resolved.sessionEvents)
        return;
      appendBoardOpened(session, sessionEventTypeKnown, via, "board", log);
    }
  }) : skipped("commands", "disabled by config");
  const decisions = resolved.decisionEvents ? attemptDecisionEvents(ctx, tui, log) : { ...skipped("pluginHost", "disabled by config"), attempts: () => [] };
  const theme = registerTheme(ctx, tui, log);
  const decisionOutcome = decisions.outcome();
  if (decisionOutcome.state === "absent") {
    log.info(`decision-event seam: no intercept point attempted — ${decisionOutcome.detail ?? "the mediated plugin host was not injected"} ` + "(read at apply time; the seam discloses its own verdict once it binds)");
  }
  record(status);
  record(renderers);
  record(settings);
  record(scene);
  outcomes.push({ id: "panel", outcome: panel.outcome() });
  log.debug(`sidebar panel id: ${panel.id() ?? "(not discovered)"}`);
  outcomes.push({ id: "workmatePanel", outcome: workmatePanel.outcome() });
  log.debug(`sidebar workmate page id: ${workmatePanel.id() ?? "(not discovered)"}`);
  outcomes.push({ id: "watchdogPanel", outcome: watchdogPanel.outcome() });
  log.debug(`sidebar watchdog page id: ${watchdogPanel.id() ?? "(not discovered)"}`);
  outcomes.push({ id: "dashboardKey", outcome: dashboardKey.outcome() });
  record(trees);
  record(shortcuts);
  record(dialogs);
  record(commands);
  outcomes.push({ id: "decisionEvents", outcome: decisions.outcome() });
  outcomes.push({ id: "theme", outcome: theme.outcome() });
  reportOutcomes(log, outcomes.map((entry) => entry.outcome));
  log.debug(`session event type ${BOARD_OPENED_EVENT}: ${sessionEventTypeKnown ? "verified known" : "NOT verified (records will be skipped)"}`);
  return { outcomes, sessionEventTypeKnown };
}
async function pickAction(log, dialogs) {
  if (!dialogs.available())
    return;
  const choice = await dialogs.select("mpd", [
    { id: "board", label: "Board", description: "team, tasks, boulder, plans, workmates" },
    { id: "team", label: "Team", description: "team workflow: phase, roster, task DAG" },
    { id: "plan", label: "Plan", description: "review and approve a staged plan" },
    { id: "subagents", label: "Subagents", description: "the host's subagent rows above the team panel" },
    { id: "panel", label: "Panel", description: "the sidebar panel (dsh-tui 0.13.0), or the full-screen fallback" },
    { id: "dag", label: "DAG", description: "the dependency DAG as its own sidebar page" },
    { id: "workmate", label: "Workmate", description: "the workmate library as its own sidebar page" },
    { id: "workmates", label: "Workmates", description: "list the durable workmate library" },
    { id: "watchdog", label: "Watchdog", description: "the watchdog page: holds, unread incidents, acknowledge" },
    { id: "status", label: "Status", description: "print the mpd status line" }
  ]);
  if (choice !== undefined)
    log.debug(`/mpd picker chose ${scalarText(choice, 40) ?? "?"}`);
  return choice;
}
async function pickWorkmate(log, dialogs, workspaceRoot, home, scene, teamViews, teamRecords = () => []) {
  const names = readBoardState(workspaceRoot(), home(), teamViews(), teamRecords()).workmates.names;
  if (!dialogs.available() || names.length === 0) {
    scene.open();
    return;
  }
  const id = await dialogs.select("mpd workmates", names.slice(0, 50).map((entry) => ({ id: entry, label: entry })));
  if (id !== undefined)
    log.debug(`workmate picked: ${scalarText(id, 60) ?? "?"}`);
  scene.open();
}
export {
  Config,
  apply,
  createPlanActions,
  name,
  resolveConfig,
  workspaceResolver
};
