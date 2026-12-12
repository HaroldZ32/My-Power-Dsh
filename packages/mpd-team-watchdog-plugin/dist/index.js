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
function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

// packages/mpd-mcp-shared/log-sink.ts
import { closeSync, mkdirSync, openSync, renameSync, rmSync, statSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute as isAbsolute2, join, relative as relative2, resolve as resolve3, sep as sep2 } from "node:path";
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
var DSH_SEAM_AGENTS = "agents";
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

// packages/mpd-team-watchdog-plugin/src/actions.ts
import { randomUUID as randomUUID2 } from "node:crypto";
import { join as join4 } from "node:path";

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

// packages/mpd-team-watchdog-plugin/src/dshgo-cards.ts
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
function clip(value, max) {
  return value.length <= max ? value : value.slice(0, max - 1) + "…";
}
function buildWatchdogStatusCard(_args, value) {
  const v = recordOf(value);
  const predicate = recordOf(v.predicate);
  const knobs = recordOf(v.knobs);
  const teams = recordsAt(v, "teams");
  const held = teams.filter((team) => team.held === true).length;
  const children = [
    row([
      metric({ label: "Teams", value: teams.length }),
      metric({ label: "Held", value: held, tone: held > 0 ? "warn" : "muted" })
    ]),
    keyValue([
      ["Predicate", stringOf(predicate.source, "unknown")],
      ["Reason", clip(stringOf(predicate.reason, "(none)"), 100)]
    ])
  ];
  if (teams.length > 0) {
    children.push(table({
      columns: ["Team", "Held", "Paused"],
      rows: teams.slice(0, 20).map((team) => {
        const pause = recordOf(team.pause);
        return [clip(stringOf(team.teamId, "?"), 32), team.held === true ? "yes" : "no", pause.paused === true ? "yes" : "no"];
      })
    }));
  }
  if (knobs.restartRequired === true) {
    children.push(callout("a .mpd/mpd.jsonc edit is waiting for the next dsh boot", { tone: "warn" }));
  }
  return stack(children, { title: "Watchdog status" });
}
var WATCHDOG_STATUS_CARD = toolCard(buildWatchdogStatusCard);

// packages/mpd-team-watchdog-plugin/src/paths.ts
import { createHash } from "node:crypto";
import { join as join2 } from "node:path";
var DEFAULT_STATE_DIR = join2(".mpd", "team");
var WATCHDOG_DIR = "watchdog";
var DEFAULT_KEEP_GENERATIONS = 3;
function safeSegment(value) {
  const text = String(value ?? "");
  const cleaned = text.normalize("NFC").trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
  if (cleaned === "")
    return "k-" + digest(text);
  const points = [...cleaned];
  if (points.length > 48)
    return points.slice(0, 48).join("") + "-" + digest(text);
  return cleaned;
}
function digest(text) {
  return createHash("sha256").update(text).digest("hex").slice(0, 8);
}
function stateRoot(workspace, stateDir = DEFAULT_STATE_DIR) {
  return join2(workspace, stateDir);
}
function watchdogRoot(workspace, stateDir = DEFAULT_STATE_DIR) {
  return join2(stateRoot(workspace, stateDir), WATCHDOG_DIR);
}
function heartbeatDir(workspace, stateDir = DEFAULT_STATE_DIR) {
  return join2(watchdogRoot(workspace, stateDir), "heartbeat");
}
function heartbeatPath(workspace, stateDir, memberKey) {
  return join2(heartbeatDir(workspace, stateDir), safeSegment(memberKey) + ".jsonl");
}
function sceneDir(workspace, stateDir, teamId) {
  return join2(watchdogRoot(workspace, stateDir), "scene", safeSegment(teamId));
}
function holdDir(workspace, stateDir = DEFAULT_STATE_DIR) {
  return join2(watchdogRoot(workspace, stateDir), "hold");
}
function holdPath(workspace, stateDir, teamId) {
  return join2(holdDir(workspace, stateDir), safeSegment(teamId) + ".json");
}
function incidentsPath(workspace, stateDir = DEFAULT_STATE_DIR) {
  return join2(watchdogRoot(workspace, stateDir), "incidents.jsonl");
}
function watermarkPath(workspace, stateDir = DEFAULT_STATE_DIR) {
  return join2(watchdogRoot(workspace, stateDir), "read-watermark.json");
}

// packages/mpd-team-watchdog-plugin/src/sidecars.ts
import { appendFileSync as appendFileSync2, existsSync as existsSync2, mkdirSync as mkdirSync3, readFileSync as readFileSync2, rmSync as rmSync2 } from "node:fs";
import { dirname as dirname3 } from "node:path";

// packages/mpd-team-watchdog-plugin/src/store.ts
import { appendFileSync, existsSync, mkdirSync as mkdirSync2, readFileSync, readdirSync, renameSync as renameSync2, writeFileSync } from "node:fs";
import { basename, dirname as dirname2, join as join3 } from "node:path";
function appendHeartbeat(workspace, stateDir, memberKey, stamp) {
  const path = heartbeatPath(workspace, stateDir, memberKey);
  try {
    mkdirSync2(dirname2(path), { recursive: true });
    appendFileSync(path, JSON.stringify(stamp) + `
`, "utf8");
    return { ok: true, path };
  } catch (error) {
    return { ok: false, path, error: errorMessage(error) };
  }
}
function readHeartbeats(workspace, stateDir, memberKey) {
  const path = heartbeatPath(workspace, stateDir, memberKey);
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return [];
  }
  const stamps = [];
  for (const line of text.split(`
`)) {
    const trimmed = line.trim();
    if (trimmed === "")
      continue;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed !== null && typeof parsed === "object" && typeof parsed.at === "number")
        stamps.push(parsed);
    } catch {}
  }
  return stamps;
}
function listHeartbeatKeys(workspace, stateDir) {
  const dir = heartbeatDir(workspace, stateDir);
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  return entries.filter((name) => name.endsWith(".jsonl")).map((name) => name.slice(0, -".jsonl".length)).sort();
}
function newestOverall(stamps) {
  let newest;
  for (const stamp of stamps) {
    if (newest === undefined || stamp.at >= newest.at)
      newest = stamp;
  }
  return newest;
}
function rotateHeartbeats(workspace, stateDir, memberKey, keep = DEFAULT_KEEP_GENERATIONS) {
  const path = heartbeatPath(workspace, stateDir, memberKey);
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return { rotated: false, before: 0, after: 0, path };
  }
  const lines = text.split(`
`).filter((line) => line.trim() !== "");
  const teamOfLine = (line) => {
    try {
      const parsed = JSON.parse(line);
      const team = parsed?.teamId;
      return team === undefined || team === null || team === "" ? "\x00no-team" : String(team);
    } catch {
      return "\x00unparseable";
    }
  };
  const groups = new Map;
  for (let index = 0;index < lines.length; index += 1) {
    const key = teamOfLine(lines[index]);
    const bucket = groups.get(key);
    if (bucket === undefined)
      groups.set(key, [index]);
    else
      bucket.push(index);
  }
  const dropped = new Set;
  for (const indices of groups.values()) {
    const starts = [];
    for (const index of indices) {
      try {
        const parsed = JSON.parse(lines[index]);
        if (parsed?.kind === "turn-start")
          starts.push(index);
      } catch {}
    }
    if (starts.length <= keep)
      continue;
    const cut = starts[starts.length - keep];
    for (const index of indices)
      if (index < cut)
        dropped.add(index);
  }
  if (dropped.size === 0)
    return { rotated: false, before: lines.length, after: lines.length, path };
  const kept = lines.filter((_line, index) => !dropped.has(index));
  try {
    writeFileSync(path, kept.join(`
`) + `
`, "utf8");
    return { rotated: true, before: lines.length, after: kept.length, path };
  } catch {
    return { rotated: false, before: lines.length, after: lines.length, path };
  }
}
function writeFileAtomic(path, text) {
  try {
    if (existsSync(path)) {
      let current;
      try {
        current = readFileSync(path, "utf8");
      } catch {
        current = undefined;
      }
      if (current === text)
        return { changed: false, path };
    }
    mkdirSync2(dirname2(path), { recursive: true });
    const temp = join3(dirname2(path), "." + basename(path) + ".tmp-" + process.pid);
    writeFileSync(temp, text, "utf8");
    renameSync2(temp, path);
    return { changed: true, path };
  } catch (error) {
    return { changed: false, path, error: errorMessage(error) };
  }
}

// packages/mpd-team-watchdog-plugin/src/sidecars.ts
function readHold(workspace, stateDir, teamId) {
  let text;
  try {
    text = readFileSync2(holdPath(workspace, stateDir, teamId), "utf8");
  } catch {
    return;
  }
  try {
    const parsed = JSON.parse(text);
    if (parsed === null || typeof parsed !== "object" || typeof parsed.id !== "string")
      return;
    return { ...parsed, ttlMs: typeof parsed.ttlMs === "number" && Number.isFinite(parsed.ttlMs) ? parsed.ttlMs : 0 };
  } catch {
    return;
  }
}
function writeHold(workspace, stateDir, hold) {
  const path = holdPath(workspace, stateDir, hold.teamId);
  const written = writeFileAtomic(path, JSON.stringify(hold, null, 2) + `
`);
  if (written.error !== undefined)
    return { ok: false, changed: false, path, error: written.error };
  return { ok: true, changed: written.changed, path };
}
function clearHold(workspace, stateDir, teamId) {
  const path = holdPath(workspace, stateDir, teamId);
  let cleared = false;
  try {
    if (existsSync2(path)) {
      rmSync2(path);
      cleared = true;
    }
  } catch {}
  return { cleared, path };
}
function appendIncident(workspace, stateDir, incident) {
  const path = incidentsPath(workspace, stateDir);
  try {
    mkdirSync3(dirname3(path), { recursive: true });
    appendFileSync2(path, JSON.stringify(incident) + `
`, "utf8");
    return { ok: true, path };
  } catch (error) {
    return { ok: false, path, error: errorMessage(error) };
  }
}
function readIncidents(workspace, stateDir) {
  let text;
  try {
    text = readFileSync2(incidentsPath(workspace, stateDir), "utf8");
  } catch {
    return [];
  }
  const records = [];
  for (const raw of text.split(`
`)) {
    const line = raw.trim();
    if (line === "")
      continue;
    try {
      const parsed = JSON.parse(line);
      if (parsed !== null && typeof parsed === "object" && typeof parsed.id === "string")
        records.push(parsed);
    } catch {}
  }
  return records;
}
function readWatermarks(workspace, stateDir) {
  let text;
  try {
    text = readFileSync2(watermarkPath(workspace, stateDir), "utf8");
  } catch {
    return {};
  }
  try {
    const parsed = JSON.parse(text);
    if (parsed === null || typeof parsed !== "object")
      return {};
    const out = {};
    for (const [reader, value] of Object.entries(parsed))
      if (typeof value === "number")
        out[reader] = value;
    return out;
  } catch {
    return {};
  }
}
function ackIncidents(workspace, stateDir, reader, upTo) {
  const current = readWatermarks(workspace, stateDir);
  const path = watermarkPath(workspace, stateDir);
  if (typeof upTo !== "number" || !Number.isFinite(upTo)) {
    return { ok: false, watermark: current[reader] ?? 0, path, error: `the watermark to acknowledge must be a finite number, got ${String(upTo)}` };
  }
  const next = Math.max(current[reader] ?? 0, upTo);
  const written = writeFileAtomic(path, JSON.stringify({ ...current, [reader]: next }, null, 2) + `
`);
  if (written.error !== undefined)
    return { ok: false, watermark: current[reader] ?? 0, path, error: written.error };
  return { ok: true, watermark: next, path };
}

// packages/mpd-team-watchdog-plugin/src/team.ts
var TERMINAL_STATUSES = ["completed", "deleted", "failed", "cancelled"];
var CAPTAIN_KEY = "captain";
var OFFICIAL_LEAD_NAME = "lead";
function agentIds(agent) {
  const candidate = agent ?? {};
  const id = typeof candidate.id === "string" ? candidate.id : "";
  const sessionId = typeof candidate.session?.id === "string" ? candidate.session.id : "";
  const cwd = typeof candidate.session?.header?.cwd === "string" ? candidate.session.header.cwd : undefined;
  return { agentId: id, sessionId, cwd };
}
function isWatchedTeam(view) {
  const members = Array.isArray(view.members) ? view.members : [];
  if (members.some((member) => member.role === "teammate"))
    return true;
  return Array.isArray(view.tasks) && view.tasks.length > 0;
}
function generationToken(task) {
  return typeof task.revision === "number" && Number.isFinite(task.revision) ? String(task.revision) : undefined;
}
function leadRow(members) {
  return members.find((member) => member.role === "lead");
}
function projectTeamView(view) {
  const rawMembers = (Array.isArray(view.members) ? view.members : []).filter((member) => member !== null && typeof member === "object");
  const lead = leadRow(rawMembers);
  const teammates = rawMembers.filter((member) => member.role !== "lead");
  const rawTasks = (Array.isArray(view.tasks) ? view.tasks : []).filter((task) => task !== null && typeof task === "object");
  const tasks = rawTasks.map((task) => {
    const owner = typeof task.ownerName === "string" && task.ownerName !== "" ? task.ownerName : undefined;
    const assignee = owner === OFFICIAL_LEAD_NAME ? CAPTAIN_KEY : owner;
    const token = generationToken(task);
    return {
      id: String(task.id ?? ""),
      status: String(task.status ?? ""),
      ...assignee === undefined ? {} : { assignee },
      ...typeof task.revision === "number" && Number.isFinite(task.revision) ? { attempt: task.revision } : {},
      ...token === undefined ? {} : { attemptId: token },
      ...owner === undefined ? {} : { dispatched: true },
      ...Array.isArray(task.blockedBy) ? { dependencies: task.blockedBy.filter((id) => typeof id === "string") } : {}
    };
  });
  const running = teammates.some((member) => member.status === "running" || member.status === "provisioning");
  return {
    id: String(view.teamId ?? ""),
    name: String(lead?.name ?? view.leadName ?? ""),
    phase: running ? "active" : "idle",
    ...typeof view.leadSessionId === "string" && view.leadSessionId !== "" ? { captainSessionId: view.leadSessionId } : {},
    members: teammates.map((member) => ({
      id: String(member.id ?? ""),
      name: String(member.name ?? ""),
      ...typeof member.status === "string" ? { status: member.status } : {}
    })),
    tasks,
    activityAt: null,
    createdAt: null,
    approvedAt: null,
    raw: view
  };
}
function isWatchedMpdRecord(record) {
  const members = Array.isArray(record.members) ? record.members : [];
  if (members.length > 0)
    return true;
  return Array.isArray(record.tasks) && record.tasks.length > 0;
}
function epochOf(iso) {
  const parsed = typeof iso === "string" ? Date.parse(iso) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : null;
}
function projectMpdTeam(record) {
  const members = (Array.isArray(record.members) ? record.members : []).map((member) => ({
    id: typeof member.executorRef === "string" ? member.executorRef : "",
    name: String(member.name ?? ""),
    ...typeof member.status === "string" ? { status: member.status } : {}
  }));
  const tasks = (Array.isArray(record.tasks) ? record.tasks : []).map((task) => {
    const revision = typeof task.revision === "number" && Number.isFinite(task.revision) ? task.revision : undefined;
    const owner = typeof task.owner === "string" && task.owner !== "" ? task.owner : undefined;
    const startedAt = epochOf(task.startedAt);
    const updatedAt = epochOf(task.updatedAt);
    return {
      id: String(task.id ?? ""),
      status: String(task.status ?? ""),
      ...owner === undefined ? {} : { assignee: owner, dispatched: true },
      ...revision === undefined ? {} : { attempt: revision, attemptId: String(revision) },
      ...startedAt === null ? {} : { startedAt },
      ...updatedAt === null ? {} : { updatedAt },
      ...Array.isArray(task.blockedBy) ? { dependencies: task.blockedBy.filter((id) => typeof id === "string") } : {}
    };
  });
  return {
    id: String(record.teamId ?? ""),
    name: String(record.name ?? ""),
    ...typeof record.phase === "string" ? { phase: record.phase } : {},
    ...typeof record.leadSessionId === "string" && record.leadSessionId !== "" ? { captainSessionId: record.leadSessionId } : {},
    members,
    tasks,
    activityAt: null,
    createdAt: epochOf(record.createdAt),
    approvedAt: epochOf(record.approvedAt),
    raw: record
  };
}
function readTeams(dsh, workspace, mpdTeams) {
  if (mpdTeams !== undefined) {
    try {
      const records = mpdTeams.list(workspace);
      if (Array.isArray(records) && records.length > 0) {
        return records.filter(isWatchedMpdRecord).map(projectMpdTeam);
      }
    } catch {}
  }
  let views;
  try {
    views = dsh.teamLiveTeams() ?? [];
  } catch {
    return [];
  }
  return views.filter(isWatchedTeam).map(projectTeamView);
}
function readTeam(dsh, workspace, teamId, mpdTeams) {
  const wanted = String(teamId);
  return readTeams(dsh, workspace, mpdTeams).find((team) => team.id === wanted);
}
function listTeamIds(dsh, workspace, mpdTeams) {
  return readTeams(dsh, workspace, mpdTeams).map((team) => team.id).sort();
}
function liveTasks(team) {
  return team.tasks.filter((task) => !TERMINAL_STATUSES.includes(task.status));
}
function dependencyBlocked(team, assignee) {
  const owned = liveTasks(team).filter((task) => task.assignee === assignee);
  if (owned.length === 0)
    return { blocked: false, waiting: [] };
  const waiting = [];
  const blocked = owned.every((task) => {
    const deps = task.dependencies ?? [];
    const unfinished = deps.filter((id) => {
      const target = team.tasks.find((candidate) => candidate.id === id);
      return target === undefined || !TERMINAL_STATUSES.includes(target.status);
    });
    waiting.push(...unfinished);
    return unfinished.length > 0;
  });
  return { blocked, waiting: [...new Set(waiting)].sort() };
}
function currentTask(team, assignee) {
  const owned = liveTasks(team).filter((task) => task.assignee === assignee);
  if (owned.length === 0)
    return;
  for (const status of ["in_progress", "claimed", "pending"]) {
    const found = owned.filter((task) => task.status === status);
    if (found.length > 0)
      return found[found.length - 1];
  }
  return owned[owned.length - 1];
}
function resolveIdentity(team, agent) {
  const ids = agentIds(agent);
  if (team === undefined)
    return { member: null, isCaptain: false, ...ids };
  if (ids.sessionId !== "" && team.captainSessionId === ids.sessionId) {
    return { member: CAPTAIN_KEY, isCaptain: true, ...ids };
  }
  const byAgent = team.members.find((entry) => entry.id !== "" && entry.id === ids.agentId);
  if (byAgent !== undefined)
    return { member: byAgent.name, isCaptain: false, ...ids };
  return { member: null, isCaptain: false, ...ids };
}
function teamOf(teams, agent) {
  for (const team of teams) {
    const identity = resolveIdentity(team, agent);
    if (identity.member !== null)
      return team;
  }
  return;
}

// packages/mpd-team-watchdog-plugin/src/lossless.ts
function losslessJson2(value, seen = new Set) {
  if (value === null)
    return null;
  switch (typeof value) {
    case "boolean":
    case "string":
      return value;
    case "number":
      if (!Number.isFinite(value))
        return null;
      return Object.is(value, -0) ? 0 : value;
    case "bigint":
      return value.toString();
    case "undefined":
    case "function":
    case "symbol":
      return null;
    default:
      break;
  }
  const node2 = value;
  if (seen.has(node2))
    return null;
  if (node2 instanceof Map) {
    const next2 = new Set(seen);
    next2.add(node2);
    const out2 = {};
    for (const [key, entry] of node2.entries())
      out2[String(key)] = losslessJson2(entry, next2);
    return out2;
  }
  if (node2 instanceof Set) {
    const next2 = new Set(seen);
    next2.add(node2);
    return [...node2.values()].map((entry) => losslessJson2(entry, next2));
  }
  if (node2 instanceof Date) {
    return Number.isNaN(node2.getTime()) ? null : node2.toISOString();
  }
  const next = new Set(seen);
  next.add(node2);
  if (Array.isArray(node2)) {
    const out2 = [];
    for (let index = 0;index < node2.length; index += 1)
      out2.push(losslessJson2(node2[index], next));
    return out2;
  }
  const out = {};
  for (const key of Object.keys(node2)) {
    let raw;
    try {
      raw = node2[key];
    } catch {
      raw = null;
    }
    if (raw === undefined || typeof raw === "function" || typeof raw === "symbol")
      continue;
    out[key] = losslessJson2(raw, next);
  }
  return out;
}

// packages/mpd-team-watchdog-plugin/src/actions.ts
var HOLD_TOOL = "session-watchdog-hold";
var RESUME_TOOL = "session-watchdog-resume";
var STATUS_TOOL = "session-watchdog-status";
function applyHold(workspace, stateDir, args, registry, defaultTtlMs = 0) {
  const teamId = String(args.team_id ?? "").trim();
  if (teamId === "")
    return { applied: false, error: "team_id is required", path: holdPath(workspace, stateDir, "") };
  const existing = readHold(workspace, stateDir, teamId);
  const hold = {
    id: existing?.id ?? randomUUID2(),
    teamId,
    since: existing?.since ?? Date.now(),
    cause: args.cause ?? existing?.cause ?? "silence",
    taskId: args.task_id ?? existing?.taskId ?? null,
    attemptId: args.attempt_id ?? existing?.attemptId ?? null,
    sceneAt: args.scene_at ?? existing?.sceneAt ?? 0,
    ttlMs: typeof args.ttl_ms === "number" && Number.isFinite(args.ttl_ms) && args.ttl_ms >= 0 ? args.ttl_ms : existing?.ttlMs ?? defaultTtlMs
  };
  const written = writeHold(workspace, stateDir, hold);
  if (!written.ok)
    return { applied: false, error: written.error, path: written.path };
  registry?.record(workspace, hold);
  return { applied: true, hold, path: written.path, changed: written.changed };
}
function applyResume(workspace, stateDir, args, registry) {
  const teamId = String(args.team_id ?? "").trim();
  if (teamId === "")
    return { resumed: false, reason: "team_id is required", path: holdPath(workspace, stateDir, "") };
  const hold = readHold(workspace, stateDir, teamId);
  if (hold === undefined)
    return { resumed: false, reason: "not-held", path: holdPath(workspace, stateDir, teamId) };
  const cleared = clearHold(workspace, stateDir, teamId);
  const stillHeld = readHold(workspace, stateDir, teamId);
  if (stillHeld !== undefined) {
    return { resumed: false, reason: "hold could not be cleared", hold, path: cleared.path };
  }
  registry?.forget(workspace, teamId);
  return { resumed: true, hold, path: cleared.path };
}
function registerWatchdogActions(dsh, stateDir, registry, surfaces = {}) {
  const predicateSource = surfaces.predicate;
  dsh.registerTool({
    name: HOLD_TOOL,
    description: "Persist the team watchdog's PRESERVING hold for one team. It is the ONLY pause this bundle implements (the official Agent Teams service exposes no halt), and it stops NEW dispatch into that team without cancelling anything: every non-terminal task keeps its status, owner and revision. Returns applied:false (never a throw) when the hold could not be written, so a caller must not report a pause that did not land.",
    parameters: {
      type: "object",
      properties: {
        team_id: { type: "string", description: "The team to hold." },
        task_id: { type: "string", description: "The task whose silence caused the hold." },
        attempt_id: { type: "string", description: "That task's attempt id at escalation time." },
        cause: { type: "string", description: "Why the hold was raised (default: silence)." },
        scene_at: { type: "number", description: "Epoch ms of the scene written for this escalation." },
        ttl_ms: {
          type: "number",
          description: "T-17: auto-release bound in ms. Omitted, the resolved watchdog.holdTtlMs applies; 0 means no TTL (only the activity path can release it). Both paths append a hold-auto-released incident."
        }
      },
      required: ["team_id"],
      additionalProperties: false
    },
    output: {
      schema: { type: "object", properties: { applied: { type: "boolean" }, hold: { type: "object" }, error: { type: "string" } } },
      render: (_args, raw) => {
        const value = raw ?? {};
        return value.applied ? [{ type: "text", text: "watchdog hold applied for " + String(value.hold?.teamId) + " (since " + String(value.hold?.since) + ")" }] : [{ type: "text", text: "watchdog hold NOT applied: " + String(value.error ?? "unknown error") }];
      }
    },
    execute: (args, exec) => {
      const workspace = dsh.workspaceRoot(exec);
      let fallbackTtl = 0;
      try {
        fallbackTtl = surfaces.holdTtlMs?.() ?? 0;
      } catch {
        fallbackTtl = 0;
      }
      return applyHold(workspace, stateDir, args ?? {}, registry, fallbackTtl);
    }
  });
  dsh.registerTool({
    name: RESUME_TOOL,
    description: "Clear the team watchdog's preserving hold for one team. A team that is not held is a no-op (resumed:false, reason:'not-held'), never an error; a second resume is likewise a no-op. Clearing the hold is the watchdog-side release only — the dispatch gates that honour it are wired by w7.",
    parameters: {
      type: "object",
      properties: { team_id: { type: "string", description: "The team whose internal watchdog hold to clear." } },
      required: ["team_id"],
      additionalProperties: false
    },
    output: {
      schema: { type: "object", properties: { resumed: { type: "boolean" }, reason: { type: "string" }, hold: { type: "object" } } },
      render: (_args, raw) => {
        const value = raw ?? {};
        return value.resumed ? [{ type: "text", text: "watchdog hold cleared" }] : [{ type: "text", text: "watchdog hold not cleared: " + String(value.reason ?? "unknown") }];
      }
    },
    execute: (args, exec) => {
      const workspace = dsh.workspaceRoot(exec);
      return applyResume(workspace, stateDir, args ?? {}, registry);
    }
  });
  dsh.registerTool({
    name: STATUS_TOOL,
    description: "READ-ONLY: show the team watchdog's durable store for this workspace — the hold per team, the heartbeat tails, the incident log, the per-reader watermark, (contract §4) which PREDICATE is running (`channel` = the session/event four-state fold, `heartbeat` = the report-only degradation which can never hold or escalate), (§7.2) the per-knob LIVE vs FILE value with a restartRequired flag (T-18: a `.mpd/mpd.jsonc` edit is applied LIVE once this process has observed it), and the ONE pause state per team: the watchdog's preserving hold, which is the only pause mechanism this bundle has (the official Agent Teams service exposes no halt). Team rows come from the MPD TEAM RECORD first (`mpdTeams.list(workspace)`, the authoritative plane, so a team appears as soon as it is created and its id is the one dispatch asks about), with the live OFFICIAL readout (`dsh.teamLiveTeams()`) as the fallback for a composition that runs the official executor. Use it to inspect what a lane or a restarting process would read from disk.",
    parameters: {
      type: "object",
      properties: { team_id: { type: "string", description: "Limit to one team." } },
      additionalProperties: false
    },
    output: {
      presentationMeta: WATCHDOG_STATUS_CARD,
      schema: {
        type: "object",
        properties: {
          workspace: { type: "string" },
          paths: { type: "object" },
          predicate: { type: "object" },
          knobs: { type: "object" },
          teams: { type: "array", items: { type: "object" } }
        }
      },
      render: (_args, raw) => {
        const value = raw ?? {};
        const lines = [];
        const predicate = value.predicate;
        lines.push(predicate === undefined ? "predicate: channel (unknown to this renderer)" : "predicate: " + predicate.source + " — " + predicate.reason);
        const knobs = value.knobs;
        if (knobs !== undefined) {
          lines.push("knobs (live" + (knobs.fileFound ? " vs " + String(knobs.file) : ", no " + String(knobs.file)) + "): " + knobs.readings.map((reading) => reading.file === undefined || !reading.differs ? reading.knob + "=" + String(reading.live) : reading.knob + "=" + String(reading.live) + " (file " + String(reading.file) + ", restartRequired)").join(" | ") + (knobs.fileApplied ? "  ✔ the file layer is applied LIVE (T-18)" : "") + (knobs.restartRequired ? "  ⟵ a .mpd/mpd.jsonc edit is waiting for the next dsh boot" : ""));
        }
        for (const team of value.teams) {
          const pause = team.pause;
          if (pause?.paused === true) {
            lines.push(team.teamId + ": PAUSED — the watchdog's preserving hold (the only pause mechanism; the official team service exposes no halt)");
          } else
            lines.push(team.teamId + ": not paused");
        }
        return [{ type: "text", text: lines.join(`
`) }];
      }
    },
    execute: (args, exec) => {
      const workspace = dsh.workspaceRoot(exec);
      const ids = args?.team_id === undefined || args.team_id === "" ? listTeamIds(dsh, workspace, surfaces.mpdTeams?.()) : [args.team_id];
      return losslessJson2({
        workspace,
        predicate: predicateSource?.() ?? { source: "unknown", reason: "the engine did not publish a predicate source", enrichment: false, events: 0, sessions: 0, states: {}, announced: false },
        knobs: surfaces.knobs?.() ?? { readings: [], divergent: [], restartRequired: false, file: null, fileFound: false, fileApplied: false, liveLayer: "namespace" },
        paths: {
          heartbeat: heartbeatDir(workspace, stateDir),
          hold: join4(workspace, stateDir, "watchdog", "hold"),
          incidents: incidentsPath(workspace, stateDir),
          watermark: watermarkPath(workspace, stateDir)
        },
        teams: ids.map((teamId) => {
          const hold = readHold(workspace, stateDir, teamId);
          const team = readTeam(dsh, workspace, teamId, surfaces.mpdTeams?.());
          const held = hold !== undefined;
          const pause = {
            paused: held,
            mechanism: "watchdog-hold",
            implementation: held ? "watchdog-hold" : "none",
            halted: false,
            held
          };
          return {
            teamId,
            held: hold !== undefined,
            hold: hold ?? null,
            phase: team?.phase ?? null,
            halted: false,
            halt: { halted: false, haltedAt: null },
            pause,
            heartbeatKeys: listHeartbeatKeys(workspace, stateDir),
            heartbeatTails: Object.fromEntries(listHeartbeatKeys(workspace, stateDir).map((key) => {
              const stamps = readHeartbeats(workspace, stateDir, key);
              return [key, { count: stamps.length, newest: newestOverall(stamps) ?? null }];
            })),
            incidents: readIncidents(workspace, stateDir).filter((record) => record.teamId === teamId),
            watermarks: readWatermarks(workspace, stateDir),
            isHeld: registry?.isHeld(teamId, workspace) ?? null
          };
        })
      });
    }
  });
}

// packages/mpd-team-watchdog-plugin/src/web.ts
var HOLD_PATH = "/plugins/mpd-team-watchdog/hold";
var RESUME_PATH = "/plugins/mpd-team-watchdog/resume";
var WATCHDOG_ROUTES = [HOLD_PATH, RESUME_PATH];
var MAX_BODY_BYTES = 64 * 1024;
var encoder = new TextEncoder;
var decoder = new TextDecoder;
function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}
function warnLine(deps, line) {
  try {
    deps.warn?.(line);
  } catch {}
}
async function readBody(request) {
  const req = request;
  if (req === undefined || typeof req[Symbol.asyncIterator] !== "function")
    return { ok: false, status: 400 };
  const parts = [];
  let size = 0;
  for await (const chunk of req) {
    const part = typeof chunk === "string" ? encoder.encode(chunk) : chunk instanceof Uint8Array ? chunk : encoder.encode(String(chunk));
    size += part.byteLength;
    if (size > MAX_BODY_BYTES)
      return { ok: false, status: 413 };
    parts.push(part);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.byteLength;
  }
  const raw = decoder.decode(bytes);
  if (raw.trim() === "")
    return { ok: false, status: 400 };
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false, status: 400 };
  }
}
function recordOf2(body) {
  return body !== null && typeof body === "object" && !Array.isArray(body) ? body : undefined;
}
function parseHoldBody(body) {
  const record = recordOf2(body);
  if (record === undefined)
    return { ok: false, error: "the request body must be a JSON object" };
  const teamId = typeof record.teamId === "string" ? record.teamId.trim() : "";
  if (teamId === "")
    return { ok: false, error: "teamId must be a non-empty string" };
  if (record.reason !== undefined && typeof record.reason !== "string")
    return { ok: false, error: "reason must be a string when present" };
  if (record.ttlMs !== undefined && !(typeof record.ttlMs === "number" && Number.isFinite(record.ttlMs) && record.ttlMs >= 0)) {
    return { ok: false, error: "ttlMs must be a finite number >= 0 when present" };
  }
  return { ok: true, value: { teamId, reason: record.reason, ttlMs: record.ttlMs } };
}
function parseResumeBody(body) {
  const record = recordOf2(body);
  if (record === undefined)
    return { ok: false, error: "the request body must be a JSON object" };
  const teamId = typeof record.teamId === "string" ? record.teamId.trim() : "";
  if (teamId === "")
    return { ok: false, error: "teamId must be a non-empty string" };
  return { ok: true, value: { teamId } };
}
function workspaceForRequest(dsh) {
  const live = new Set;
  try {
    for (const root2 of dsh.workspaceRootsAll() ?? []) {
      if (typeof root2 === "string" && root2 !== "")
        live.add(root2);
    }
  } catch {}
  if (live.size === 1)
    return [...live][0];
  if (live.size > 1)
    throw new Error("this host serves several workspaces and the request names none");
  let root = "";
  try {
    root = dsh.workspaceRoot();
  } catch {
    root = "";
  }
  if (typeof root !== "string" || root === "")
    throw new Error("no workspace root is resolvable");
  return root;
}
function handlerFor(dsh, path, deps, parse, mutate) {
  return async (req, res) => {
    const out = res;
    const json = (status, body, headers = {}) => {
      out.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers });
      out.end(JSON.stringify(body));
    };
    try {
      const rejection = dsh.webRequestRejection(req);
      if (rejection !== undefined) {
        json(rejection, { ok: false, error: `mpd-team-watchdog: the request is not authenticated for ${path}` });
        return;
      }
      if (req?.method !== "POST") {
        json(405, { ok: false, error: "mpd-team-watchdog: this route accepts POST only" }, { allow: "POST" });
        return;
      }
      const read = await readBody(req);
      if (!read.ok) {
        json(read.status, {
          ok: false,
          error: read.status === 413 ? `mpd-team-watchdog: the request body exceeds ${MAX_BODY_BYTES} bytes` : "mpd-team-watchdog: the request body is not valid JSON"
        });
        return;
      }
      const body = parse(read.value);
      if (!body.ok) {
        json(400, { ok: false, error: `mpd-team-watchdog: ${body.error}` });
        return;
      }
      let workspace = "";
      try {
        workspace = workspaceForRequest(dsh);
      } catch {
        json(400, { ok: false, error: "mpd-team-watchdog: the request cannot be attributed to one workspace" });
        return;
      }
      const answer = mutate(workspace, body.value);
      json(answer.status, answer.body);
    } catch (error) {
      warnLine(deps, `route ${path} failed: ${messageOf(error)}`);
      try {
        json(500, { ok: false, error: "mpd-team-watchdog: the request could not be completed" });
      } catch {}
    }
  };
}
function registerWatchdogWeb(dsh, effect, deps) {
  const mountedByServer = new WeakMap;
  const serverOf = () => {
    try {
      const server = dsh.webServerOf();
      return server !== undefined && server !== null && typeof server.register === "function" ? server : undefined;
    } catch {
      return;
    }
  };
  const hold = (workspace, body) => {
    let fallbackTtl = 0;
    try {
      fallbackTtl = deps.holdTtlMs?.() ?? 0;
    } catch {
      fallbackTtl = 0;
    }
    const applied = applyHold(workspace, deps.stateDir, { team_id: body.teamId, cause: body.reason, ttl_ms: body.ttlMs }, deps.registry, fallbackTtl);
    if (!applied.applied) {
      warnLine(deps, `the hold for ${body.teamId} was not persisted: ${applied.error ?? "unknown error"}`);
      return { status: 500, body: { ok: false, error: "mpd-team-watchdog: the hold could not be persisted" } };
    }
    return { status: 200, body: { ok: true, hold: { applied: true, hold: applied.hold, changed: applied.changed } } };
  };
  const resume = (workspace, body) => {
    const cleared = applyResume(workspace, deps.stateDir, { team_id: body.teamId }, deps.registry);
    if (cleared.resumed || cleared.reason === "not-held")
      return { status: 200, body: { ok: true, resumed: cleared.resumed } };
    warnLine(deps, `the hold for ${body.teamId} was not cleared: ${cleared.reason ?? "unknown reason"}`);
    return { status: 500, body: { ok: false, error: "mpd-team-watchdog: the hold could not be cleared" } };
  };
  const routes = [
    { path: HOLD_PATH, handler: handlerFor(dsh, HOLD_PATH, deps, parseHoldBody, hold) },
    { path: RESUME_PATH, handler: handlerFor(dsh, RESUME_PATH, deps, parseResumeBody, resume) }
  ];
  const attempt = () => {
    const server = serverOf();
    if (server === undefined)
      return false;
    if (typeof effect !== "function")
      return false;
    const mounted = mountedByServer.get(server) ?? new Set;
    mountedByServer.set(server, mounted);
    for (const route of routes) {
      if (mounted.has(route.path))
        continue;
      try {
        effect(() => server.register({ kind: "exact", path: route.path, handler: route.handler }));
        mounted.add(route.path);
      } catch (error) {
        warnLine(deps, `registering ${route.path} failed: ${messageOf(error)}`);
      }
    }
    return mounted.size === WATCHDOG_ROUTES.length;
  };
  const first = attempt();
  try {
    dsh.onServiceBound(["webServer", "httpServer"], () => {
      attempt();
    });
  } catch (error) {
    warnLine(deps, "the web-server binding subscription is unavailable: " + messageOf(error));
  }
  return first;
}

// packages/mpd-team-watchdog-plugin/src/channel.ts
function stepKey(turn, step) {
  return String(turn) + "/" + String(step);
}
function asRecord(value) {
  return value !== null && typeof value === "object" ? value : null;
}
function asNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function asString(value) {
  return typeof value === "string" && value !== "" ? value : null;
}
function eventTypeOf(event) {
  return asString(asRecord(event)?.type);
}
function dataOf(event) {
  return asRecord(asRecord(event)?.data) ?? {};
}
function eventTimeOf(event) {
  const record = asRecord(event);
  return asNumber(record?.time) ?? asNumber(dataOf(event).time);
}
function callIdOf(event) {
  const data = dataOf(event);
  const message = asRecord(data.message);
  const content = Array.isArray(message?.content) ? message?.content : [];
  const first = asRecord(content[0]);
  return asString(data.callId) ?? asString(data.toolCallId) ?? asString(first?.toolCallId) ?? asString(message?.toolCallId) ?? asString(message?.callId);
}
function toolNameOf(event) {
  const data = dataOf(event);
  return asString(data.name) ?? asString(asRecord(data.message)?.name);
}
var TOOL_EXCERPT_MAX = 160;
var RECENT_CALLS_MAX = 5;
function toolExcerptOf(event) {
  const data = dataOf(event);
  const message = asRecord(data.message);
  const first = Array.isArray(message?.content) ? asRecord((message?.content)[0]) : null;
  const raw = data.arguments ?? data.args ?? data.input ?? first?.input ?? data.params;
  if (raw === undefined || raw === null)
    return "";
  let text;
  try {
    text = typeof raw === "string" ? raw : JSON.stringify(raw);
  } catch {
    text = "(unserializable arguments)";
  }
  if (typeof text !== "string")
    return "";
  const line = text.replace(/\s+/g, " ").trim();
  return line.length <= TOOL_EXCERPT_MAX ? line : line.slice(0, TOOL_EXCERPT_MAX - 1) + "…";
}
var ASSISTANT_TEXT_MAX = 1200;
function assistantTextOf(event) {
  const data = dataOf(event);
  const message = asRecord(data.message);
  const blocks = Array.isArray(message?.content) ? message?.content : Array.isArray(data.content) ? data.content : [];
  const parts = [];
  for (const block of blocks) {
    if (typeof block === "string") {
      parts.push(block);
      continue;
    }
    const text = asString(asRecord(block)?.text) ?? asString(asRecord(block)?.content);
    if (text !== null)
      parts.push(text);
  }
  if (parts.length === 0) {
    const bare = asString(data.text) ?? asString(message?.text);
    if (bare === null)
      return null;
    parts.push(bare);
  }
  const joined = parts.join(" ").replace(/\s+/g, " ").trim();
  if (joined === "")
    return null;
  return joined.length <= ASSISTANT_TEXT_MAX ? joined : joined.slice(0, ASSISTANT_TEXT_MAX - 1) + "…";
}

class ChannelFold {
  folds = new Map;
  applied = 0;
  unattributed = 0;
  apply(sessionId, event) {
    const id = asString(sessionId);
    if (id === null) {
      this.unattributed += 1;
      return null;
    }
    const fold = this.foldOf(id);
    this.applied += 1;
    const type = eventTypeOf(event);
    const at = eventTimeOf(event);
    fold.events += 1;
    if (type !== null)
      fold.lastEventType = type;
    if (at !== null)
      fold.lastEventAt = at;
    if (type === null)
      return this.view(id);
    const data = dataOf(event);
    const turn = asNumber(data.turn);
    const step = asNumber(data.step);
    const time = at ?? 0;
    try {
      switch (type) {
        case "turn/start": {
          fold.openTurn = turn;
          fold.openStep = null;
          break;
        }
        case "turn/end": {
          if (fold.openTurn === null || turn === null || turn === fold.openTurn) {
            fold.openTurn = null;
            fold.openStep = null;
          }
          break;
        }
        case "step/start": {
          if (turn !== null && step !== null)
            fold.openStep = { turn, step, at: time };
          break;
        }
        case "step/end": {
          if (fold.openStep !== null && (turn === null || turn === fold.openStep.turn && step === fold.openStep.step)) {
            fold.openStep = null;
          }
          break;
        }
        case "assistant/message":
        case "assistant/attempt": {
          const key = turn !== null && step !== null ? stepKey(turn, step) : fold.openStep === null ? null : stepKey(fold.openStep.turn, fold.openStep.step);
          if (key !== null) {
            fold.answered.set(key, time);
            fold.streaming.delete(key);
          }
          const text = assistantTextOf(event);
          if (text !== null)
            fold.lastAssistant = { at: time, text };
          break;
        }
        case "tool/call": {
          const callId = callIdOf(event);
          if (callId !== null)
            fold.openCalls.set(callId, { since: time, tool: toolNameOf(event) });
          const callTool = toolNameOf(event);
          if (callTool !== null) {
            fold.recentCalls.push({ tool: callTool, excerpt: toolExcerptOf(event), at: time });
            if (fold.recentCalls.length > RECENT_CALLS_MAX)
              fold.recentCalls.splice(0, fold.recentCalls.length - RECENT_CALLS_MAX);
          }
          break;
        }
        case "tool/result": {
          const callId = callIdOf(event);
          if (callId !== null)
            fold.openCalls.delete(callId);
          else
            this.completeOldest(fold);
          break;
        }
        default:
          break;
      }
    } catch {}
    return this.view(id);
  }
  noteStreamFrame(sessionId, frame) {
    const id = asString(sessionId);
    if (id === null) {
      this.unattributed += 1;
      return false;
    }
    const fold = this.folds.get(id);
    if (fold === undefined)
      return false;
    const record = asRecord(frame);
    const type = asString(record?.type);
    const turn = asNumber(record?.turn) ?? fold.openStep?.turn ?? null;
    const step = asNumber(record?.step) ?? fold.openStep?.step ?? null;
    if (turn === null || step === null)
      return false;
    const key = stepKey(turn, step);
    if (type === "start") {
      fold.streaming.set(key, asNumber(record?.time) ?? fold.lastEventAt ?? 0);
      return true;
    }
    if (type === "end" || type === "settled")
      fold.streaming.delete(key);
    return false;
  }
  has(sessionId) {
    const fold = this.folds.get(sessionId);
    return fold !== undefined && fold.events > 0;
  }
  view(sessionId) {
    const id = asString(sessionId);
    if (id === null)
      return null;
    const fold = this.folds.get(id);
    if (fold === undefined || fold.events === 0)
      return null;
    let state;
    let outstandingSince = null;
    let inFlightSince = null;
    let inFlightTool = null;
    if (fold.openTurn === null) {
      state = "PARKED";
    } else if (fold.openStep === null) {
      state = "ALIVE";
    } else {
      const key = stepKey(fold.openStep.turn, fold.openStep.step);
      const answered = fold.answered.has(key);
      const streaming = fold.streaming.has(key);
      if (!answered && !streaming) {
        state = "OUTSTANDING";
        outstandingSince = fold.openStep.at;
      } else if (fold.openCalls.size > 0) {
        state = "IN-FLIGHT";
        let oldest = null;
        for (const call of fold.openCalls.values())
          if (oldest === null || call.since < oldest.since)
            oldest = call;
        inFlightSince = oldest === null ? null : oldest.since;
        inFlightTool = oldest === null ? null : oldest.tool;
      } else {
        state = "ALIVE";
      }
    }
    return {
      state,
      outstandingSince,
      inFlightSince,
      inFlightTool,
      turn: fold.openStep?.turn ?? fold.openTurn,
      step: fold.openStep?.step ?? null,
      lastEventAt: fold.lastEventAt,
      lastEventType: fold.lastEventType,
      events: fold.events,
      firstToken: state === "OUTSTANDING" ? false : state === "ALIVE" || state === "IN-FLIGHT",
      lastAssistantMessage: fold.lastAssistant === null ? null : fold.lastAssistant.text,
      recentToolCalls: fold.recentCalls
    };
  }
  sessions() {
    return [...this.folds.keys()].sort();
  }
  snapshot() {
    const states = {};
    for (const id of this.sessions()) {
      const view = this.view(id);
      if (view !== null)
        states[id] = view.state;
    }
    return { events: this.applied, unattributed: this.unattributed, sessions: this.folds.size, states };
  }
  forget(sessionId) {
    this.folds.delete(sessionId);
  }
  foldOf(sessionId) {
    let fold = this.folds.get(sessionId);
    if (fold === undefined) {
      fold = {
        openTurn: null,
        openStep: null,
        answered: new Map,
        streaming: new Map,
        openCalls: new Map,
        lastEventAt: null,
        lastEventType: null,
        events: 0,
        lastAssistant: null,
        recentCalls: []
      };
      this.folds.set(sessionId, fold);
    }
    return fold;
  }
  completeOldest(fold) {
    if (fold.openCalls.size === 0)
      return;
    let oldestId = null;
    let oldestSince = Number.POSITIVE_INFINITY;
    for (const [callId, call] of fold.openCalls) {
      if (call.since < oldestSince) {
        oldestSince = call.since;
        oldestId = callId;
      }
    }
    if (oldestId !== null)
      fold.openCalls.delete(oldestId);
  }
}

// packages/mpd-team-watchdog-plugin/src/config-file.ts
import { readFileSync as readFileSync3 } from "node:fs";
import { join as join5 } from "node:path";
var PROJECT_CONFIG_FILE = join5(".mpd", "mpd.jsonc");
function stripJsonComments(text) {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let index = 0;index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];
    if (inString) {
      out += char;
      if (escaped)
        escaped = false;
      else if (char === "\\")
        escaped = true;
      else if (char === '"')
        inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      out += char;
      continue;
    }
    if (char === "/" && next === "/") {
      while (index < text.length && text[index] !== `
`)
        index += 1;
      out += `
`;
      continue;
    }
    if (char === "/" && next === "*") {
      index += 2;
      while (index < text.length && !(text[index] === "*" && text[index + 1] === "/"))
        index += 1;
      index += 1;
      continue;
    }
    out += char;
  }
  return out;
}
function stripTrailingCommas(text) {
  return text.replace(/,(\s*[}\]])/g, "$1");
}
function readWatchdogSection(workspace) {
  const path = join5(workspace, PROJECT_CONFIG_FILE);
  let text;
  try {
    text = readFileSync3(path, "utf8");
  } catch {
    return { found: false, path, section: undefined };
  }
  try {
    const parsed = JSON.parse(stripTrailingCommas(stripJsonComments(text)));
    const root = parsed !== null && typeof parsed === "object" ? parsed : {};
    const section = root.watchdog;
    return {
      found: true,
      path,
      section: section !== null && typeof section === "object" ? section : undefined
    };
  } catch {
    return { found: false, path, section: undefined };
  }
}

// packages/mpd-team-watchdog-plugin/src/holds.ts
import { existsSync as existsSync3, readFileSync as readFileSync4, readdirSync as readdirSync2, statSync as statSync2 } from "node:fs";
import { join as join6, resolve as resolve5 } from "node:path";
var HOLD_SERVICE = "mpdWatchdog";
function readHoldFile(workspace, stateDir, teamId) {
  let text;
  try {
    text = readFileSync4(holdPath(workspace, stateDir, teamId), "utf8");
  } catch {
    return;
  }
  try {
    const parsed = JSON.parse(text);
    if (parsed === null || typeof parsed !== "object" || typeof parsed.id !== "string")
      return;
    return parsed;
  } catch {
    return;
  }
}

class HoldRegistry {
  stateDir;
  entries = new Map;
  hydrated = new Set;
  fallbackWorkspace = null;
  constructor(stateDir, fallbackWorkspace = null) {
    this.stateDir = stateDir;
    this.fallbackWorkspace = fallbackWorkspace === null ? null : resolve5(fallbackWorkspace);
  }
  key(workspace, teamId) {
    return resolve5(workspace) + "\x00" + teamId;
  }
  hydrate(roots) {
    let loaded = 0;
    for (const root of roots) {
      if (typeof root !== "string" || root === "")
        continue;
      const workspace = resolve5(root);
      if (this.fallbackWorkspace === null)
        this.fallbackWorkspace = workspace;
      if (this.hydrated.has(workspace))
        continue;
      this.hydrated.add(workspace);
      let files;
      try {
        files = readdirSync2(holdDir(workspace, this.stateDir));
      } catch {
        continue;
      }
      for (const file of files) {
        if (!file.endsWith(".json"))
          continue;
        const teamId = file.slice(0, -".json".length);
        const hold = readHoldFile(workspace, this.stateDir, teamId);
        if (hold === undefined)
          continue;
        this.entries.set(this.key(workspace, teamId), hold);
        loaded += 1;
      }
    }
    return loaded;
  }
  record(workspace, hold) {
    this.entries.set(this.key(workspace, hold.teamId), hold);
    this.hydrated.add(resolve5(workspace));
  }
  forget(workspace, teamId) {
    this.entries.delete(this.key(workspace, teamId));
  }
  isHeld(teamId, workspace) {
    const id = String(teamId ?? "");
    const notHeld = (from2, where2 = null) => ({
      held: false,
      holdId: null,
      at: null,
      reason: null,
      taskId: null,
      attemptId: null,
      workspace: where2,
      source: from2
    });
    if (id === "")
      return notHeld("none");
    const where = workspace !== undefined && workspace !== "" ? workspace : this.fallbackWorkspace;
    if (where !== null) {
      const known = this.entries.get(this.key(where, id));
      if (known !== undefined)
        return this.holdView(known, where, "memory");
      try {
        const hold = readHoldFile(where, this.stateDir, id);
        if (hold !== undefined) {
          this.entries.set(this.key(where, id), hold);
          return this.holdView(hold, where, "file");
        }
      } catch {
        return notHeld("none");
      }
      return notHeld("none", resolve5(where));
    }
    for (const [key, hold] of this.entries) {
      const [root, team] = key.split("\x00");
      if (team === id)
        return this.holdView(hold, root, "memory");
    }
    return notHeld("none");
  }
  holds(teamId, workspace) {
    return this.isHeld(teamId, workspace).held;
  }
  list() {
    const out = [];
    for (const [key, hold] of this.entries) {
      const [workspace, teamId] = key.split("\x00");
      out.push({ workspace, teamId, holdId: hold.id, since: hold.since, cause: hold.cause, taskId: hold.taskId, attemptId: hold.attemptId });
    }
    return out.sort((a, b) => (a.workspace + a.teamId).localeCompare(b.workspace + b.teamId));
  }
  hydratedRoots() {
    return [...this.hydrated].sort();
  }
  heldTeams(workspace) {
    const where = this.workspaceOf(workspace);
    if (where === null)
      return [];
    let files;
    try {
      files = readdirSync2(holdDir(where, this.stateDir));
    } catch {
      return [];
    }
    const held = [];
    for (const file of files) {
      if (!file.endsWith(".json"))
        continue;
      try {
        if (readHoldFile(where, this.stateDir, file.slice(0, -".json".length)) !== undefined)
          held.push(file.slice(0, -".json".length));
      } catch {}
    }
    return held.sort();
  }
  unread(reader, workspace) {
    const where = this.workspaceOf(workspace);
    if (where === null)
      return [];
    try {
      const watermark = readWatermarks(where, this.stateDir)[String(reader)] ?? 0;
      return readIncidents(where, this.stateDir).filter((record) => record.at > watermark);
    } catch {
      return [];
    }
  }
  acknowledge(reader, upTo, workspace) {
    const where = this.workspaceOf(workspace);
    if (where === null)
      return { ok: false, watermark: 0, error: "no workspace resolved" };
    try {
      const result = ackIncidents(where, this.stateDir, String(reader), Number(upTo));
      return result.error === undefined ? { ok: result.ok, watermark: result.watermark } : { ok: result.ok, watermark: result.watermark, error: result.error };
    } catch (error) {
      return { ok: false, watermark: 0, error: String(error?.message ?? error) };
    }
  }
  view(reader, workspace) {
    const where = this.workspaceOf(workspace);
    if (where === null)
      return { workspace: null, holds: [], unread: [] };
    return { workspace: where, holds: this.heldTeams(where), unread: this.unread(reader, where) };
  }
  workspaceOf(workspace) {
    if (typeof workspace === "string" && workspace !== "")
      return resolve5(workspace);
    return this.fallbackWorkspace;
  }
  holdView(hold, workspace, source) {
    return {
      held: true,
      holdId: hold.id,
      at: typeof hold.since === "number" ? hold.since : null,
      reason: typeof hold.cause === "string" ? hold.cause : null,
      taskId: hold.taskId ?? null,
      attemptId: hold.attemptId ?? null,
      workspace,
      source
    };
  }
}
var HOLD_GATE_CALL = 'ctx.get("mpdWatchdog", false)?.isHeld(teamId, workspace)?.held === true';
function heldTeamIds(workspace, stateDir) {
  let files;
  try {
    files = readdirSync2(holdDir(workspace, stateDir));
  } catch {
    return [];
  }
  const held = [];
  for (const file of files) {
    if (!file.endsWith(".json"))
      continue;
    const teamId = file.slice(0, -".json".length);
    try {
      if (readHoldFile(workspace, stateDir, teamId) !== undefined)
        held.push(teamId);
    } catch {}
  }
  return held.sort();
}

// packages/mpd-team-watchdog-plugin/src/machine.ts
var WATCHDOG_DEFAULTS = {
  enabled: true,
  warnSilenceMs: 600000,
  tickIntervalMs: 15000,
  warnStreakToEscalate: 6,
  actionOnEscalate: "warn-only",
  toolInFlightMaxMs: 900000,
  holdTtlMs: 900000,
  forceAfterMs: 900000,
  maxTaskAgeMs: 0,
  graceMs: 90000
};
function knobReadings(live, fileSection) {
  const file = fileSection !== null && typeof fileSection === "object" ? fileSection : {};
  const knobs = ["warnSilenceMs", "tickIntervalMs", "warnStreakToEscalate", "actionOnEscalate", "toolInFlightMaxMs", "holdTtlMs", "forceAfterMs", "maxTaskAgeMs", "graceMs", "enabled"];
  return knobs.map((knob) => {
    const liveValue = live[knob];
    const raw = file[knob];
    const fileValue = typeof raw === "number" || typeof raw === "boolean" || typeof raw === "string" ? raw : undefined;
    const differs = fileValue !== undefined && fileValue !== liveValue;
    return { knob: String(knob), live: liveValue, file: fileValue, differs, restartRequired: differs };
  });
}
function watchdogSectionOf(namespaceValue) {
  const root = namespaceValue !== null && typeof namespaceValue === "object" ? namespaceValue : {};
  const sectionRaw = root.watchdog;
  return sectionRaw !== null && typeof sectionRaw === "object" ? sectionRaw : {};
}
function sectionDigest(section) {
  if (section === null || typeof section !== "object")
    return null;
  const record = section;
  const keys = Object.keys(record).sort();
  if (keys.length === 0)
    return null;
  const ordered = {};
  for (const key of keys)
    ordered[key] = record[key];
  return JSON.stringify(ordered);
}
function overlayWatchdogSection(namespaceValue, fileSection) {
  const base = namespaceValue !== null && typeof namespaceValue === "object" ? { ...namespaceValue } : {};
  const file = fileSection !== null && typeof fileSection === "object" ? fileSection : {};
  return { ...base, watchdog: { ...watchdogSectionOf(namespaceValue), ...file } };
}
function readKnobs(namespaceValue, env = process.env, defaults = WATCHDOG_DEFAULTS) {
  const section = watchdogSectionOf(namespaceValue);
  const issues = [];
  const number = (key, min) => {
    const raw = section[key];
    if (raw === undefined)
      return defaults[key];
    if (typeof raw !== "number" || !Number.isFinite(raw) || raw < min) {
      issues.push({ path: "watchdog." + String(key), problem: "expected a finite number >= " + min, fallback: defaults[key] });
      return defaults[key];
    }
    return raw;
  };
  const warnSilenceMs = number("warnSilenceMs", 1);
  let tickIntervalMs = number("tickIntervalMs", 1);
  if (tickIntervalMs >= warnSilenceMs) {
    const clamped = Math.max(1, Math.floor(warnSilenceMs / 3));
    issues.push({
      path: "watchdog.tickIntervalMs",
      problem: "must be < watchdog.warnSilenceMs (" + warnSilenceMs + "); clamped",
      fallback: clamped
    });
    tickIntervalMs = clamped;
  }
  let warnStreakToEscalate = number("warnStreakToEscalate", 1);
  if (!Number.isInteger(warnStreakToEscalate)) {
    const clamped = Math.max(1, Math.round(warnStreakToEscalate));
    issues.push({ path: "watchdog.warnStreakToEscalate", problem: "expected an integer; rounded", fallback: clamped });
    warnStreakToEscalate = clamped;
  }
  let actionOnEscalate = defaults.actionOnEscalate;
  if (section.actionOnEscalate !== undefined) {
    if (section.actionOnEscalate === "pause" || section.actionOnEscalate === "warn-only") {
      actionOnEscalate = section.actionOnEscalate;
    } else {
      issues.push({ path: "watchdog.actionOnEscalate", problem: "expected 'pause' | 'warn-only'", fallback: defaults.actionOnEscalate });
    }
  }
  const toolInFlightMaxMs = number("toolInFlightMaxMs", 0);
  const holdTtlMs = number("holdTtlMs", 0);
  const forceAfterMs = number("forceAfterMs", 0);
  const maxTaskAgeMs = number("maxTaskAgeMs", 0);
  const graceMs = number("graceMs", 0);
  let enabled = defaults.enabled;
  if (section.enabled !== undefined) {
    if (typeof section.enabled === "boolean")
      enabled = section.enabled;
    else {
      issues.push({ path: "watchdog.enabled", problem: "expected a boolean", fallback: defaults.enabled });
    }
  }
  if (env.MPD_DSH_TEAM_WATCHDOG === "off" || env.MPD_DSH_TEAM_WATCHDOG === "0" || env.MPD_DSH_TEAM_WATCHDOG === "false") {
    enabled = false;
  }
  return { enabled, warnSilenceMs, tickIntervalMs, warnStreakToEscalate, actionOnEscalate, toolInFlightMaxMs, holdTtlMs, forceAfterMs, maxTaskAgeMs, graceMs, issues };
}
function streakKey(teamId, taskId, attemptId) {
  return teamId + "\x00" + taskId + "\x00" + attemptId;
}

class WatchdogMachine {
  streaks = new Map;
  escalated = new Set;
  neverStarted = new Set;
  toolExpired = new Set;
  reportedFallback = new Set;
  inFlightSuppressed = 0;
  wedgeForced = new Set;
  longBashReported = new Set;
  graceSentAt = new Map;
  observe(candidates, now, knobs) {
    if (!knobs.enabled)
      return [];
    const decisions = [];
    for (const candidate of candidates) {
      const key = streakKey(candidate.teamId, candidate.taskId, candidate.attemptId);
      if (this.observeWedge(candidate, key, now, knobs, decisions))
        continue;
      if (this.escalated.has(key))
        continue;
      const channel = candidate.channelState;
      if (channel === "ALIVE" || channel === "PARKED") {
        this.streaks.delete(key);
        continue;
      }
      if (channel === "IN-FLIGHT") {
        this.observeInFlight(candidate, key, now, knobs, decisions);
        continue;
      }
      if (channel === "OUTSTANDING") {
        const silentMs2 = this.silenceOf(candidate, now);
        if (silentMs2 === null) {
          this.streaks.delete(key);
          continue;
        }
        this.observeSilence(candidate, key, silentMs2, now, knobs, "silence-channel", "OUTSTANDING", false, decisions);
        continue;
      }
      if (candidate.lastKind === "turn-end") {
        this.streaks.delete(key);
        continue;
      }
      if (candidate.lastSeen === null || !candidate.everStampedForTask) {
        if (!this.neverStarted.has(key)) {
          this.neverStarted.add(key);
          decisions.push({
            type: "never-started",
            teamId: candidate.teamId,
            taskId: candidate.taskId,
            attemptId: candidate.attemptId,
            assignee: candidate.assignee,
            memberKey: candidate.memberKey
          });
        }
        this.streaks.delete(key);
        continue;
      }
      if (typeof candidate.inFlightSince === "number" && knobs.toolInFlightMaxMs > 0) {
        this.observeInFlight(candidate, key, now, knobs, decisions);
        continue;
      }
      const silentMs = this.silenceOf(candidate, now);
      if (silentMs === null) {
        this.streaks.delete(key);
        continue;
      }
      this.observeSilence(candidate, key, silentMs, now, knobs, "silence-heartbeat", null, candidate.heartbeatFallback === true, decisions);
    }
    return decisions;
  }
  observeWedge(candidate, key, now, knobs, decisions) {
    if (knobs.forceAfterMs <= 0)
      return false;
    if (candidate.status !== "in_progress")
      return false;
    if (candidate.assignee === CAPTAIN_KEY || candidate.lead === true)
      return false;
    const startedAt = typeof candidate.startedAt === "number" && Number.isFinite(candidate.startedAt) ? candidate.startedAt : null;
    const elapsedMs = startedAt === null ? 0 : now - startedAt;
    const tool = this.openToolOf(candidate);
    const silentMs = this.silenceOf(candidate, now);
    const ageExceeded = knobs.maxTaskAgeMs > 0 && startedAt !== null && now - startedAt >= knobs.maxTaskAgeMs;
    const crossed = silentMs !== null && silentMs >= knobs.forceAfterMs || ageExceeded;
    if (!crossed) {
      this.graceSentAt.delete(key);
      return false;
    }
    if (tool.tool === "bash") {
      if (!this.longBashReported.has(key)) {
        this.longBashReported.add(key);
        decisions.push({
          type: "long-bash",
          teamId: candidate.teamId,
          taskId: candidate.taskId,
          attemptId: candidate.attemptId,
          assignee: candidate.assignee,
          memberKey: candidate.memberKey,
          startedAt,
          elapsedMs,
          inFlightMs: tool.since === null ? 0 : now - tool.since,
          tool: tool.tool
        });
      }
      return true;
    }
    if (tool.tool !== null) {
      if (tool.since === null)
        return false;
      if (knobs.toolInFlightMaxMs > 0 && now - tool.since <= knobs.toolInFlightMaxMs)
        return false;
    }
    if (this.wedgeForced.has(key))
      return false;
    const graceSentAt = this.graceSentAt.get(key);
    if (knobs.graceMs > 0 && graceSentAt === undefined) {
      this.graceSentAt.set(key, now);
      decisions.push({
        type: "grace",
        teamId: candidate.teamId,
        taskId: candidate.taskId,
        attemptId: candidate.attemptId,
        assignee: candidate.assignee,
        memberKey: candidate.memberKey,
        silentMs: silentMs ?? elapsedMs,
        startedAt,
        elapsedMs,
        deadline: now + knobs.graceMs
      });
      return true;
    }
    if (knobs.graceMs > 0 && graceSentAt !== undefined && now - graceSentAt < knobs.graceMs)
      return true;
    this.wedgeForced.add(key);
    decisions.push({
      type: "wedged",
      teamId: candidate.teamId,
      taskId: candidate.taskId,
      attemptId: candidate.attemptId,
      assignee: candidate.assignee,
      memberKey: candidate.memberKey,
      silentMs: silentMs ?? elapsedMs,
      startedAt,
      elapsedMs,
      graceSentAt: graceSentAt ?? now,
      lastToolCalls: [...candidate.recentTools ?? []],
      toolCalls: [...candidate.recentToolCalls ?? []],
      assistantMessage: candidate.assistantMessage ?? null
    });
    return true;
  }
  silenceOf(candidate, now) {
    if (candidate.channelState === "OUTSTANDING") {
      const since = typeof candidate.outstandingSince === "number" ? candidate.outstandingSince : candidate.lastSeen;
      return since === null ? null : now - since;
    }
    if (candidate.channelState === "IN-FLIGHT") {
      const since = candidate.inFlightSince ?? candidate.channelInFlightSince ?? null;
      return since === null ? null : now - since;
    }
    if (candidate.channelState === "ALIVE" || candidate.channelState === "PARKED") {
      return null;
    }
    if (candidate.lastKind === "turn-end")
      return null;
    if (candidate.lastSeen === null || !candidate.everStampedForTask)
      return null;
    return now - candidate.lastSeen;
  }
  openToolOf(candidate) {
    if (typeof candidate.inFlightTool === "string" && candidate.inFlightTool !== "") {
      return { tool: candidate.inFlightTool, since: typeof candidate.inFlightSince === "number" ? candidate.inFlightSince : null };
    }
    if (typeof candidate.channelInFlightTool === "string" && candidate.channelInFlightTool !== "") {
      return { tool: candidate.channelInFlightTool, since: typeof candidate.channelInFlightSince === "number" ? candidate.channelInFlightSince : null };
    }
    return { tool: null, since: null };
  }
  rearmWedge(teamId, taskId, attemptId) {
    this.wedgeForced.delete(streakKey(teamId, taskId, attemptId));
  }
  observeInFlight(candidate, key, now, knobs, decisions) {
    this.streaks.delete(key);
    const since = typeof candidate.inFlightSince === "number" ? candidate.inFlightSince : typeof candidate.channelInFlightSince === "number" ? candidate.channelInFlightSince : null;
    if (since === null || knobs.toolInFlightMaxMs <= 0) {
      this.inFlightSuppressed += 1;
      return;
    }
    const inFlightMs = now - since;
    if (inFlightMs <= knobs.toolInFlightMaxMs) {
      this.inFlightSuppressed += 1;
      return;
    }
    if (this.toolExpired.has(key))
      return;
    this.toolExpired.add(key);
    decisions.push({
      type: "tool-expired",
      teamId: candidate.teamId,
      taskId: candidate.taskId,
      attemptId: candidate.attemptId,
      assignee: candidate.assignee,
      memberKey: candidate.memberKey,
      inFlightMs,
      since,
      tool: candidate.inFlightTool ?? candidate.channelInFlightTool ?? null
    });
  }
  observeSilence(candidate, key, silenceMs, now, knobs, cause, state, reportOnly, decisions) {
    if (silenceMs <= knobs.warnSilenceMs) {
      this.streaks.delete(key);
      return;
    }
    const streak = (this.streaks.get(key) ?? 0) + 1;
    this.streaks.set(key, streak);
    const base = {
      teamId: candidate.teamId,
      taskId: candidate.taskId,
      attemptId: candidate.attemptId,
      assignee: candidate.assignee,
      memberKey: candidate.memberKey,
      silenceMs,
      lastSeen: candidate.lastSeen ?? candidate.outstandingSince ?? now,
      streak,
      cause,
      state
    };
    if (streak >= knobs.warnStreakToEscalate && !reportOnly) {
      this.escalated.add(key);
      this.streaks.delete(key);
      decisions.push({ type: "escalate", ...base });
      return;
    }
    if (reportOnly) {
      if (this.reportedFallback.has(key))
        return;
      this.reportedFallback.add(key);
    }
    decisions.push({ type: "warn", ...base });
  }
  clear(teamId, taskId, attemptId) {
    const key = streakKey(teamId, taskId, attemptId);
    this.streaks.delete(key);
    this.neverStarted.delete(key);
    this.toolExpired.delete(key);
    this.reportedFallback.delete(key);
    this.wedgeForced.delete(key);
    this.longBashReported.delete(key);
    this.graceSentAt.delete(key);
  }
  hasEscalated(teamId, taskId, attemptId) {
    return this.escalated.has(streakKey(teamId, taskId, attemptId));
  }
  snapshot() {
    return {
      streaks: Object.fromEntries(this.streaks),
      escalated: [...this.escalated].sort(),
      toolExpired: [...this.toolExpired].sort(),
      inFlightSuppressed: this.inFlightSuppressed,
      wedged: [...this.wedgeForced].sort(),
      longBash: [...this.longBashReported].sort(),
      grace: Object.fromEntries(this.graceSentAt)
    };
  }
}
function inFlightFor(stamps) {
  const completed = new Set;
  const starts = [];
  for (const stamp of stamps) {
    if (stamp.kind === "tool" && typeof stamp.callId === "string" && stamp.callId !== "")
      completed.add(stamp.callId);
    if (stamp.kind === "tool-start")
      starts.push(stamp);
  }
  const pairable = starts.some((stamp) => typeof stamp.callId === "string" && stamp.callId !== "");
  if (pairable) {
    let newestStart;
    for (const stamp of starts) {
      const callId = typeof stamp.callId === "string" && stamp.callId !== "" ? stamp.callId : null;
      if (callId !== null && completed.has(callId))
        continue;
      if (newestStart === undefined || stamp.at >= newestStart.at)
        newestStart = stamp;
    }
    return newestStart === undefined ? null : { since: newestStart.at, tool: newestStart.tool ?? null };
  }
  let newest;
  for (const stamp of stamps)
    if (newest === undefined || stamp.at >= newest.at)
      newest = stamp;
  if (newest === undefined || newest.kind !== "tool-start")
    return null;
  return { since: newest.at, tool: newest.tool ?? null };
}
function generationFloorOf(team) {
  const stamps = [team.createdAt, team.approvedAt].filter((value) => typeof value === "number" && Number.isFinite(value));
  return stamps.length === 0 ? null : Math.max(...stamps);
}
function candidateFor(team, stampSource, memberKeyOf) {
  const generationFloor = generationFloorOf(team);
  const candidates = [];
  for (const task of team.tasks) {
    if (task.assignee === undefined || TERMINAL_STATUSES.includes(task.status))
      continue;
    const memberKey = memberKeyOf(task.assignee);
    const attemptId = task.attemptId ?? "";
    const stamps = stampSource(memberKey);
    const taskAttempt = task.attemptId ?? "";
    const forTask = stamps.filter((stamp) => {
      if (stamp.taskId !== task.id)
        return false;
      if (generationFloor !== null && typeof stamp.at === "number" && stamp.at < generationFloor)
        return false;
      const stampTeam = stamp.teamId;
      if (stampTeam !== undefined && stampTeam !== null && stampTeam !== "" && stampTeam !== team.id)
        return false;
      const stampAttempt = stamp.attemptId;
      if (stampAttempt === undefined || stampAttempt === null || stampAttempt === "")
        return true;
      return stampAttempt === taskAttempt;
    });
    const dispatched = task.dispatched === true || taskAttempt !== "";
    const workedOn = stamps.some((stamp) => stamp.taskId === task.id && (stamp.teamId === undefined || stamp.teamId === null || stamp.teamId === "" || stamp.teamId === team.id));
    if (!dispatched && !workedOn)
      continue;
    const newest = forTask.reduce((best, stamp) => best === undefined || stamp.at >= best.at ? stamp : best, undefined);
    const recentTools = forTask.filter((stamp) => typeof stamp.tool === "string" && stamp.tool !== "").slice(-5).map((stamp) => stamp.tool);
    const inFlight = inFlightFor(forTask);
    candidates.push({
      teamId: team.id,
      taskId: task.id,
      attemptId,
      assignee: task.assignee,
      memberKey,
      lastSeen: newest === undefined ? null : newest.at,
      lastKind: newest === undefined ? null : newest.kind,
      everStampedForTask: forTask.length > 0,
      inFlightSince: inFlight === null ? null : inFlight.since,
      inFlightTool: inFlight === null ? null : inFlight.tool,
      status: task.status,
      startedAt: typeof task.startedAt === "number" && Number.isFinite(task.startedAt) ? task.startedAt : null,
      recentTools
    });
  }
  return candidates;
}

// packages/mpd-team-watchdog-plugin/src/scene.ts
import { existsSync as existsSync4, readFileSync as readFileSync5 } from "node:fs";
import { join as join7 } from "node:path";
var SCENE_SCHEMA_VERSION = 1;
function newestForTask(stamps, taskId, attemptId, teamId) {
  let newest = null;
  for (const stamp of stamps) {
    if (stamp.taskId !== taskId)
      continue;
    if (teamId !== undefined && stamp.teamId !== undefined && stamp.teamId !== null && stamp.teamId !== "" && stamp.teamId !== teamId)
      continue;
    if (attemptId !== null && stamp.attemptId !== null && stamp.attemptId !== attemptId)
      continue;
    if (newest === null || stamp.at >= newest)
      newest = stamp.at;
  }
  return newest;
}
function newestOverall2(stamps) {
  let newest = null;
  for (const stamp of stamps)
    if (newest === null || stamp.at >= newest)
      newest = stamp.at;
  return newest;
}
function buildScene(input) {
  const { team } = input;
  const tasks = team.tasks.map((task) => ({
    id: task.id,
    status: task.status,
    assignee: task.assignee ?? null,
    attempt: task.attempt ?? null,
    attemptId: task.attemptId ?? null,
    lastSeen: newestForTask(input.heartbeat(safeSegment(task.assignee ?? "")), task.id, task.attemptId ?? null, team.id),
    streak: input.streaks[team.id + "\x00" + task.id + "\x00" + (task.attemptId ?? "")] ?? 0
  }));
  const members = team.members.map((member) => {
    const key = safeSegment(member.name);
    const stamps = input.heartbeat(key);
    const owned = team.tasks.filter((task) => task.assignee === member.name && !TERMINAL_STATUSES.includes(task.status));
    return {
      id: member.id,
      name: member.name,
      status: member.status ?? null,
      unread: input.unread(key),
      currentTask: owned.length === 0 ? null : owned[owned.length - 1].id,
      lastSeen: newestOverall2(stamps)
    };
  });
  const parkedAttempts = {};
  for (const task of team.tasks) {
    if (TERMINAL_STATUSES.includes(task.status))
      continue;
    if (task.assignee === undefined || task.attemptId === undefined)
      continue;
    const member = team.members.find((entry) => entry.name === task.assignee);
    parkedAttempts[member?.id ?? task.assignee] = task.attemptId;
  }
  return {
    schemaVersion: SCENE_SCHEMA_VERSION,
    at: input.at,
    reason: input.reason,
    cause: { kind: "silence", ms: input.silenceMs },
    team: {
      id: team.id,
      name: team.name,
      phase: team.phase ?? null,
      halted: team.halted ?? null,
      haltedAt: team.haltedAt ?? null,
      hold: input.hold === null ? null : {
        id: input.hold.id,
        since: input.hold.since,
        cause: input.hold.cause,
        taskId: input.hold.taskId,
        attemptId: input.hold.attemptId
      }
    },
    tasks,
    members,
    mailbox: input.mailbox,
    parkedAttempts,
    incidents: input.incidents
  };
}
function isoBasic(at) {
  return new Date(at).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}
function writeScene(workspace, stateDir, teamId, scene, at) {
  const dir = sceneDir(workspace, stateDir, teamId);
  const base = isoBasic(at) + "-" + scene.reason;
  let path = join7(dir, base + ".json");
  let suffix = 1;
  try {
    while (existsSync4(path)) {
      suffix += 1;
      path = join7(dir, base + "-" + suffix + ".json");
      if (suffix > 1000)
        break;
    }
  } catch {}
  const text = JSON.stringify(scene, null, 2) + `
`;
  const written = writeFileAtomic(path, text);
  if (written.error !== undefined) {
    return { ok: false, path: null, latestPath: null, bytes: 0, error: written.error };
  }
  const latest = writeFileAtomic(join7(dir, "latest.json"), text);
  if (latest.error !== undefined) {
    return { ok: false, path, latestPath: null, bytes: Buffer.byteLength(text), error: latest.error };
  }
  return { ok: true, path, latestPath: latest.path, bytes: Buffer.byteLength(text) };
}
function mailboxUnreadObservable() {
  return null;
}

// packages/mpd-team-watchdog-plugin/src/engine.ts
function readNamespaceValue(dsh) {
  try {
    const reader = dsh.settingsReader("mpd");
    return { value: reader?.get(), error: null };
  } catch (error) {
    return { value: undefined, error: errorMessage(error) };
  }
}
function namespaceReadIssue(error) {
  return { path: "watchdog", problem: "settings read failed: " + error, fallback: "defaults" };
}
function readNamespaceKnobs(dsh, env, defaults) {
  const { value, error } = readNamespaceValue(dsh);
  const base = readKnobs(value, env, defaults);
  if (error === null)
    return base;
  return { ...base, issues: [...base.issues, namespaceReadIssue(error)] };
}
function toolValue(raw) {
  if (raw === null || typeof raw !== "object")
    return;
  const candidate = raw.value;
  if (candidate !== null && typeof candidate === "object")
    return candidate;
  return raw;
}
function sessionIdOf(value) {
  if (value === null || typeof value !== "object")
    return null;
  const record = value;
  const direct = record.id;
  if (typeof direct === "string" && direct !== "")
    return direct;
  const session = record.session;
  if (session !== null && typeof session === "object") {
    const id = session.id;
    if (typeof id === "string" && id !== "")
      return id;
  }
  return null;
}
function report(text) {
  try {
    rowLogLine("mpd-team-watchdog", "[mpd-team-watchdog] " + text);
  } catch {}
}
function subscribe(dsh, event, handler) {
  try {
    const wrapped = (...args) => {
      try {
        return handler(...args);
      } catch (error) {
        report("[" + event + "] handler threw: " + errorMessage(error));
        return;
      }
    };
    const disposer = dsh.onEvent(event, wrapped);
    if (typeof disposer === "function")
      return disposer;
    if (disposer !== undefined && typeof disposer.dispose === "function") {
      const target = disposer;
      return () => target.dispose();
    }
    return () => {};
  } catch (error) {
    report("could not subscribe to " + event + ": " + errorMessage(error));
    return () => {};
  }
}

class WatchdogEngine {
  dsh;
  ctx;
  config;
  machine = new WatchdogMachine;
  registry;
  forceSeam;
  forceRecorded = new Set;
  roots = new Set;
  teamCache = new Map;
  knobs;
  ticking = false;
  stopped = false;
  turnSeq = 0;
  fold = new ChannelFold;
  enrichment = false;
  predicateSource = "heartbeat";
  predicateReason = "not installed yet";
  fallbackAnnounced = false;
  divergenceAnnounced = false;
  knobView = {
    readings: [],
    divergent: [],
    restartRequired: false,
    file: null,
    fileFound: false,
    fileApplied: false,
    liveLayer: "namespace"
  };
  layerDigests = { namespace: null, file: null };
  layersSeen = false;
  liveLayer = "namespace";
  liveFile = null;
  onKnobsChanged;
  stats = {
    ticks: 0,
    tickErrors: 0,
    tickSkips: 0,
    heartbeatWrites: 0,
    heartbeatFailures: 0,
    rotations: 0,
    scenes: 0,
    sceneFailures: 0,
    holdsApplied: 0,
    holdsFailed: 0,
    incidents: 0,
    incidentFailures: 0,
    neverStarted: 0,
    skippedTeams: 0,
    toolStarts: 0,
    toolExpired: 0,
    channelEvents: 0,
    channelFallbacks: 0,
    streamFrames: 0,
    channelDetached: 0,
    channelDependencyBlocked: 0,
    holdsAutoReleased: 0,
    holdsAutoReleaseFailures: 0,
    forced: 0,
    graceSent: 0,
    graceFailures: 0,
    forceSkipped: 0,
    forceFailures: 0,
    longBash: 0,
    lastError: null
  };
  constructor(dsh, ctx, config, registry, forceSeam) {
    this.dsh = dsh;
    this.ctx = ctx;
    this.config = config;
    this.registry = registry;
    this.forceSeam = forceSeam;
    this.knobs = readNamespaceKnobs(dsh, process.env, this.knobDefaults());
    this.remember(this.workspaceOf(undefined));
  }
  getKnobs() {
    return this.knobs;
  }
  getStats() {
    return { ...this.stats };
  }
  getMachineState() {
    return this.machine.snapshot();
  }
  predicateStatus() {
    const snapshot = this.fold.snapshot();
    return {
      source: this.predicateSource,
      reason: this.predicateReason,
      enrichment: this.enrichment,
      events: snapshot.events,
      sessions: snapshot.sessions,
      states: snapshot.states,
      announced: this.fallbackAnnounced
    };
  }
  channelViewOf(sessionId) {
    return this.fold.view(sessionId);
  }
  knownRoots() {
    const roots = new Set(this.roots);
    try {
      for (const root of this.dsh.workspaceRootsAll() ?? [])
        roots.add(root);
    } catch {}
    try {
      roots.add(this.dsh.workspaceRoot());
    } catch {}
    return [...roots].sort();
  }
  refreshKnobs(env = process.env) {
    const { value: namespaceValue, error } = readNamespaceValue(this.dsh);
    const namespaceDigest = sectionDigest(watchdogSectionOf(namespaceValue));
    const file = readWatchdogSection(this.workspaceOf(undefined));
    const fileDigest = file.found ? sectionDigest(file.section) : null;
    if (this.layersSeen) {
      const namespaceChanged = namespaceDigest !== this.layerDigests.namespace;
      const fileChanged = fileDigest !== this.layerDigests.file;
      if (fileChanged && !namespaceChanged) {
        this.liveLayer = "file";
        this.liveFile = file.path;
      } else if (namespaceChanged) {
        this.liveLayer = "namespace";
        this.liveFile = null;
      }
    } else {
      this.layersSeen = true;
    }
    this.layerDigests.namespace = namespaceDigest;
    this.layerDigests.file = fileDigest;
    const base = this.liveLayer === "file" && fileDigest !== null ? overlayWatchdogSection(namespaceValue, file.section) : namespaceValue;
    const resolved = readKnobs(base, env, this.knobDefaults());
    this.knobs = error === null ? resolved : { ...resolved, issues: [...resolved.issues, namespaceReadIssue(error)] };
    return this.knobs;
  }
  knobDefaults() {
    return {
      enabled: this.config.enabled,
      warnSilenceMs: this.config.warnSilenceMs,
      tickIntervalMs: this.config.tickIntervalMs,
      warnStreakToEscalate: this.config.warnStreakToEscalate,
      actionOnEscalate: this.config.actionOnEscalate,
      toolInFlightMaxMs: this.config.toolInFlightMaxMs,
      holdTtlMs: this.config.holdTtlMs,
      forceAfterMs: this.config.forceAfterMs,
      maxTaskAgeMs: this.config.maxTaskAgeMs,
      graceMs: this.config.graceMs
    };
  }
  noteFallback(reason) {
    this.stats.channelFallbacks += 1;
    this.predicateSource = "heartbeat";
    this.predicateReason = reason;
    if (this.fallbackAnnounced)
      return;
    this.fallbackAnnounced = true;
    this.warn("PREDICATE FALLBACK (§4): " + reason + " — the engine now runs the heartbeat rule in REPORT-ONLY mode: it may WARN (cause `silence-heartbeat`) " + "and it can NEVER hold or escalate a team while this lasts. The `session/event` fold is the intended authority.");
  }
  liveIds() {
    const ids = new Set;
    let known = false;
    try {
      const capabilities = this.dsh.capabilities?.();
      known = capabilities?.agents === true;
      if (known) {
        for (const agent of this.dsh.liveAgents() ?? []) {
          const id = agent?.id;
          if (typeof id === "string" && id !== "")
            ids.add(id);
        }
      }
    } catch {
      return { known: false, ids: new Set };
    }
    return { known: known && ids.size > 0, ids };
  }
  invalidate() {
    this.teamCache.clear();
  }
  stop() {
    this.stopped = true;
  }
  isStopped() {
    return this.stopped;
  }
  remember(workspace) {
    if (typeof workspace === "string" && workspace !== "")
      this.roots.add(workspace);
  }
  teams(workspace, now = Date.now()) {
    const key = workspace + "\x00" + this.config.stateDir;
    const cached = this.teamCache.get(key);
    if (this.config.teamCacheMs > 0 && cached !== undefined && now - cached.at < this.config.teamCacheMs)
      return cached.teams;
    const teams = readTeams(this.dsh, workspace, this.mpdTeams());
    if (teams.length > 0)
      this.teamCache.set(key, { at: now, teams });
    return teams;
  }
  mpdTeams() {
    try {
      const get = this.ctx.get;
      if (typeof get !== "function")
        return;
      const service = get.call(this.ctx, "mpdTeams", false);
      if (service === null || typeof service !== "object")
        return;
      return typeof service.list === "function" ? service : undefined;
    } catch {
      return;
    }
  }
  workspaceOf(agent) {
    return this.dsh.workspaceRoot(agent === undefined ? undefined : { agent });
  }
  stamp(kind, agent, extra2 = {}) {
    const ids = agentIds(agent);
    const workspace = this.workspaceOf(ids.cwd !== undefined ? agent : undefined);
    this.remember(workspace);
    const team = teamOf(this.teams(workspace), agent);
    const identity = resolveIdentity(team, agent);
    if (kind === "turn-start")
      this.turnSeq += 1;
    const memberKey = identity.member ?? "session-" + (ids.sessionId.slice(0, 8) || ids.agentId.slice(0, 8) || "unknown");
    const task = team !== undefined && identity.member !== null ? currentTask(team, identity.member) : undefined;
    const at = Date.now();
    const stamp = {
      kind,
      at,
      member: identity.member,
      memberKey,
      teamId: team?.id ?? null,
      taskId: task?.id ?? null,
      attemptId: task?.attemptId ?? null,
      turnId: memberKey + "#" + String(this.turnSeq),
      ...extra2.tool === undefined ? {} : { tool: extra2.tool },
      ...extra2.callId === undefined ? {} : { callId: extra2.callId },
      ...extra2.ok === undefined ? {} : { ok: extra2.ok },
      workspace
    };
    const written = appendHeartbeat(workspace, this.config.stateDir, memberKey, stamp);
    if (written.ok) {
      this.stats.heartbeatWrites += 1;
      if (kind === "tool-start")
        this.stats.toolStarts += 1;
    } else {
      this.stats.heartbeatFailures += 1;
      this.stats.lastError = written.error ?? "heartbeat write failed";
      this.warn("heartbeat write failed at " + written.path + ": " + String(written.error));
    }
    return stamp;
  }
  install() {
    const disposers = [];
    const agentOf = (payload) => payload?.agent;
    if (typeof this.dsh.onEvent === "function") {
      disposers.push(subscribe(this.dsh, "agent/pre-step", (payload, next) => {
        try {
          this.stamp("step", agentOf(payload));
        } catch (error) {
          this.warn("pre-step heartbeat failed (the step decision is unaffected): " + errorMessage(error));
        }
        return typeof next === "function" ? next() : undefined;
      }));
      disposers.push(subscribe(this.dsh, "agent/session-start", (payload) => {
        this.stamp("turn-start", agentOf(payload) ?? payload);
      }));
      disposers.push(subscribe(this.dsh, "agent/turn-stopping", (payload) => {
        const stamp = this.stamp("turn-end", agentOf(payload) ?? payload);
        const rotated = rotateHeartbeats(stamp.workspace, this.config.stateDir, stamp.memberKey, this.config.keepGenerations);
        if (rotated.rotated)
          this.stats.rotations += 1;
      }));
    } else {
      this.warn("the adapter exposes no event seam — heartbeat writers not installed");
    }
    if (typeof this.dsh.onEvent === "function") {
      const offSession = this.dsh.onEvent("session/event", (session, event) => {
        try {
          const sessionId = sessionIdOf(session);
          if (sessionId === null)
            return;
          const view = this.fold.apply(sessionId, event);
          if (view === null)
            return;
          this.stats.channelEvents += 1;
        } catch (error) {
          this.warn("the session/event fold threw (the tick keeps its last state): " + errorMessage(error));
        }
      });
      if (typeof offSession === "function") {
        disposers.push(offSession);
        this.predicateSource = "channel";
        this.predicateReason = "session/event firehose subscribed (§1 fold is the authority)";
      } else {
        this.noteFallback("the adapter's onEvent seam answered undefined for session/event");
      }
    } else {
      this.noteFallback("the adapter exposes no onEvent seam");
    }
    if (typeof this.dsh.onEvent === "function") {
      const offStream = this.dsh.onEvent("agent/assistant-stream", (payload) => {
        try {
          const record = payload !== null && typeof payload === "object" ? payload : {};
          const sessionId = sessionIdOf(record.agent);
          if (sessionId === null)
            return;
          if (this.fold.noteStreamFrame(sessionId, record.frame ?? payload))
            this.stats.streamFrames += 1;
        } catch (error) {
          this.warn("the assistant-stream enrichment threw: " + errorMessage(error));
        }
      });
      if (typeof offStream === "function") {
        disposers.push(offStream);
        this.enrichment = true;
      } else {
        this.info("enrichment unavailable (no agent/assistant-stream): a long streaming answer stays OUTSTANDING until its assistant/message commits (§1 rule 3)");
      }
    }
    const post = this.dsh.onPostToolExecute((exec) => {
      const name = typeof exec?.name === "string" ? exec.name : undefined;
      const rawCallId = exec?.callId;
      this.stamp("tool", exec?.agent, {
        ...name === undefined ? {} : { tool: name },
        ...typeof rawCallId === "string" ? { callId: rawCallId } : {},
        ok: true
      });
      return;
    });
    if (typeof post === "function")
      disposers.push(post);
    if (typeof this.dsh.onPreToolExecute === "function") {
      const pre = this.dsh.onPreToolExecute((exec, decision) => {
        if (decision !== undefined && decision.kind === "deny")
          return;
        const name = typeof exec?.name === "string" ? exec.name : undefined;
        const rawCallId = exec?.callId;
        this.stamp("tool-start", exec?.agent, {
          ...name === undefined ? {} : { tool: name },
          ...typeof rawCallId === "string" ? { callId: rawCallId } : {}
        });
      });
      if (typeof pre === "function")
        disposers.push(pre);
    } else {
      this.warn("the adapter exposes no pre-tool hook — a long tool call stays indistinguishable from silence (r6 unavailable)");
    }
    if (typeof this.dsh.onSettingsDocumentUpdated === "function") {
      disposers.push(this.dsh.onSettingsDocumentUpdated("mpd", () => {
        try {
          const next = this.refreshKnobs();
          this.info("knobs re-read (enabled=" + next.enabled + ", warnSilenceMs=" + next.warnSilenceMs + ", tickIntervalMs=" + next.tickIntervalMs + ", warnStreakToEscalate=" + next.warnStreakToEscalate + ", actionOnEscalate=" + next.actionOnEscalate + ")");
          this.onKnobsChanged?.(next);
        } catch (error) {
          this.warn("knob re-read failed: " + errorMessage(error));
        }
      }));
    } else {
      this.warn("the adapter exposes no settings/document-updated seam — live tuning unavailable");
    }
    return disposers;
  }
  async tickOnce(now = Date.now()) {
    if (this.ticking) {
      this.stats.tickSkips += 1;
      return { decisions: [], scenes: [], holds: [], skipped: "previous tick still running" };
    }
    this.ticking = true;
    this.stats.ticks += 1;
    const decisions = [];
    const scenes = [];
    const holds = [];
    try {
      try {
        const next = this.refreshKnobs();
        this.onKnobsChanged?.(next);
      } catch (error) {
        this.warn("knob re-read failed: " + errorMessage(error));
      }
      if (!this.knobs.enabled)
        return { decisions, scenes, holds, skipped: "disabled" };
      try {
        this.noteKnobDivergence();
      } catch (error) {
        this.warn("knob divergence check failed: " + errorMessage(error));
      }
      for (const workspace of this.knownRoots()) {
        try {
          await this.autoReleaseHolds(workspace, now);
        } catch (error) {
          this.warn("auto-release pass failed for " + workspace + ": " + errorMessage(error));
        }
        for (const team of this.teams(workspace, now)) {
          const liveness = this.liveness(team, now);
          if (!liveness.tickable) {
            this.stats.skippedTeams += 1;
            this.skipNote(team, liveness.reason);
            continue;
          }
          for (const decision of this.machine.observe(this.candidates(workspace, team), now, this.knobs)) {
            if (decision.type === "never-started") {
              await this.recordNeverStarted(workspace, team, decision, now);
              continue;
            }
            if (decision.type === "tool-expired") {
              await this.recordToolExpired(workspace, team, decision, now);
              continue;
            }
            if (decision.type === "grace") {
              await this.graceWedge(workspace, team, decision, now);
              continue;
            }
            if (decision.type === "wedged") {
              await this.forceWedge(workspace, team, decision, now);
              continue;
            }
            if (decision.type === "long-bash") {
              await this.recordLongBash(workspace, team, decision, now);
              continue;
            }
            decisions.push(decision);
            const outcome = await this.act(workspace, team, decision, now);
            if (outcome.scene !== null)
              scenes.push(outcome.scene);
            if (outcome.held)
              holds.push(team.id);
          }
        }
      }
      return { decisions, scenes, holds };
    } catch (error) {
      this.stats.tickErrors += 1;
      this.stats.lastError = errorMessage(error);
      this.warn("tick threw " + this.stats.tickErrors + " time(s): " + errorMessage(error));
      return { decisions, scenes, holds, skipped: "tick error: " + errorMessage(error) };
    } finally {
      this.ticking = false;
    }
  }
  liveness(team, now) {
    const desc = "team " + team.id + " (phase " + (team.phase ?? "?") + ", " + team.tasks.length + " task(s))";
    let agentsKnown = false;
    const live = new Set;
    try {
      const capabilities = this.dsh.capabilities?.();
      agentsKnown = capabilities?.agents === true;
      if (agentsKnown) {
        for (const agent of this.dsh.liveAgents() ?? []) {
          const id = agent?.id;
          if (typeof id === "string" && id !== "")
            live.add(id);
        }
      }
    } catch {
      agentsKnown = false;
    }
    if (agentsKnown && live.size > 0) {
      if (team.captainSessionId !== undefined && live.has(team.captainSessionId))
        return { tickable: true, reason: desc + " has a LIVE captain session" };
      const member = team.members.find((entry) => entry.id !== "" && live.has(entry.id));
      if (member !== undefined)
        return { tickable: true, reason: desc + " has the LIVE member " + member.name };
      return {
        tickable: false,
        reason: desc + " has NO live agent: neither the captain session nor any of its " + team.members.length + " member id(s) is in this process's live registry (" + live.size + " live agent(s))"
      };
    }
    const configured = this.config.deadTeamGraceMs;
    const grace = typeof configured === "number" && Number.isFinite(configured) ? configured : 0;
    if (grace <= 0 || team.activityAt === null) {
      return { tickable: true, reason: desc + " ticked: the live readout is the only source and the agent registry answered nothing (registry " + (agentsKnown ? "empty" : "absent") + ", bound " + grace + "ms)" };
    }
    const age = now - team.activityAt;
    if (age <= grace)
      return { tickable: true, reason: desc + " activity " + age + "ms ago is within the " + grace + "ms grace window" };
    return {
      tickable: false,
      reason: desc + " has no live agent and its newest activity is " + age + "ms old (> " + grace + "ms grace): a dead record, not a dispatch problem"
    };
  }
  async autoReleaseHolds(workspace, now) {
    let held = [];
    try {
      held = this.registry?.heldTeams(workspace) ?? [];
    } catch {
      held = [];
    }
    if (held.length === 0)
      held = heldTeamIds(workspace, this.config.stateDir);
    if (held.length === 0)
      return;
    let stampsByTeam = null;
    for (const teamId of held) {
      const hold = readHold(workspace, this.config.stateDir, teamId);
      if (hold === undefined)
        continue;
      const age = now - hold.since;
      let release = null;
      if (hold.ttlMs > 0 && age >= hold.ttlMs)
        release = "ttl";
      else {
        if (stampsByTeam === null)
          stampsByTeam = this.teamStamps(workspace);
        if (stampsByTeam.some((stamp) => stamp.teamId === teamId && Number.isFinite(stamp.at) && stamp.at > hold.since))
          release = "activity";
      }
      if (release === null)
        continue;
      const resumed = applyResume(workspace, this.config.stateDir, { team_id: teamId }, this.registry);
      if (!resumed.resumed) {
        this.stats.holdsAutoReleaseFailures += 1;
        this.warn("hold auto-release FAILED for " + teamId + " (" + String(resumed.reason) + "): the internal hold is still persisted, so new dispatch into the team stays stopped");
        continue;
      }
      this.stats.holdsAutoReleased += 1;
      const incident = {
        id: teamId + "#hold-auto-released#" + release + "#" + now,
        teamId,
        kind: "hold-auto-released",
        at: now,
        cause: { kind: "hold-auto-released", ms: age, release },
        taskId: hold.taskId,
        attemptId: hold.attemptId,
        scene: null,
        hold: "not-requested",
        acknowledgedBy: []
      };
      const logged = appendIncident(workspace, this.config.stateDir, incident);
      if (logged.ok)
        this.stats.incidents += 1;
      else {
        this.stats.incidentFailures += 1;
        this.warn("hold-auto-released incident append failed at " + logged.path + ": " + String(logged.error));
      }
      this.info("HOLD AUTO-RELEASED team=" + teamId + " cause=" + release + " age=" + age + "ms" + " ttl=" + (hold.ttlMs === 0 ? "none" : hold.ttlMs + "ms") + " since=" + hold.since + " — the internal hold lifted itself; every team byte is untouched (PRESERVING)" + (logged.ok ? " record=" + logged.path : " record=FAILED"));
    }
  }
  teamStamps(workspace) {
    const out = [];
    for (const key of listHeartbeatKeys(workspace, this.config.stateDir)) {
      for (const stamp of readHeartbeats(workspace, this.config.stateDir, key))
        out.push(stamp);
    }
    return out;
  }
  noteKnobDivergence() {
    const workspace = this.workspaceOf(undefined);
    const { found, path, section } = readWatchdogSection(workspace);
    const readings = knobReadings(this.knobs, section);
    const divergent = readings.filter((reading) => reading.differs).map((reading) => reading.knob);
    const fileApplied = this.liveLayer === "file" && this.liveFile === path;
    this.knobView = { readings, divergent, restartRequired: divergent.length > 0, file: path, fileFound: found, fileApplied, liveLayer: this.liveLayer };
    if (divergent.length === 0 || this.divergenceAnnounced)
      return;
    this.divergenceAnnounced = true;
    const detail = readings.filter((reading) => reading.differs).map((reading) => reading.knob + ": live=" + String(reading.live) + " file=" + String(reading.file)).join(", ");
    this.warn("KNOBS DIVERGE (§7.3): " + path + " states " + divergent.length + " value(s) the running process is NOT using (" + detail + ") — " + (fileApplied ? "the file layer was applied live for its other values; these could not be applied and wait for the next dsh boot" : "a .mpd/mpd.jsonc edit applies live once this process has observed the file, and at the NEXT dsh boot otherwise"));
  }
  knobDivergence() {
    return { ...this.knobView, readings: this.knobView.readings.map((reading) => ({ ...reading })) };
  }
  skipNote(team, reason) {
    try {
      const logger = this.ctx.logger;
      if (typeof logger?.debug === "function")
        logger.debug("[mpd-team-watchdog] skipping " + reason);
    } catch {}
    if (this.config.verboseSkips) {
      try {
        rowLogLine("mpd-team-watchdog", "[" + this.config.logPrefix + "] skipped " + reason);
      } catch {}
    }
  }
  candidates(workspace, team) {
    const cache = new Map;
    const stampsOf = (memberKey) => {
      const cached = cache.get(memberKey);
      if (cached !== undefined)
        return cached;
      const stamps = readHeartbeats(workspace, this.config.stateDir, memberKey);
      cache.set(memberKey, stamps);
      return stamps;
    };
    const memberSessions = new Map;
    const memberNames = new Map;
    for (const member of team.members) {
      if (member.id === "" || member.name === "")
        continue;
      memberSessions.set(member.name, member.id);
      memberSessions.set(member.id, member.id);
      memberNames.set(member.name, member.name);
      memberNames.set(member.id, member.name);
    }
    const base = candidateFor({ id: team.id, tasks: team.tasks, createdAt: team.createdAt, approvedAt: team.approvedAt }, stampsOf, (assignee) => memberNames.get(assignee) ?? assignee);
    const live = this.liveIds();
    const blockedOf = new Map;
    const registryKnowsTeam = live.known && team.members.some((member) => member.id !== "" && live.ids.has(member.id));
    return base.map((candidate) => {
      const isLead = candidate.assignee === CAPTAIN_KEY || team.captainSessionId !== undefined && team.captainSessionId !== "" && candidate.assignee === team.captainSessionId;
      let blocked = blockedOf.get(candidate.assignee);
      if (blocked === undefined) {
        blocked = dependencyBlocked(team, candidate.assignee);
        blockedOf.set(candidate.assignee, blocked);
      }
      if (blocked.blocked) {
        this.stats.channelDependencyBlocked += 1;
        return {
          ...candidate,
          channelState: "PARKED",
          outstandingSince: null,
          channelInFlightSince: null,
          channelInFlightTool: null,
          heartbeatFallback: false,
          lead: isLead
        };
      }
      const owner = candidate.assignee;
      const sessionId = owner === CAPTAIN_KEY || team.captainSessionId !== undefined && team.captainSessionId !== "" && owner === team.captainSessionId ? team.captainSessionId ?? null : memberSessions.get(owner) ?? null;
      if (sessionId === null) {
        this.noteFallback("team " + team.id + " carries no session id for task owner " + candidate.assignee);
        return { ...candidate, channelState: null, heartbeatFallback: true, lead: isLead };
      }
      const view = this.fold.view(sessionId);
      if (view === null) {
        this.noteFallback("no session/event fold data for member " + candidate.assignee + " (session " + sessionId + ")");
        return { ...candidate, channelState: null, heartbeatFallback: true, lead: isLead };
      }
      const channelState = registryKnowsTeam && view.state !== "PARKED" && !live.ids.has(sessionId) ? "PARKED" : view.state;
      if (channelState !== view.state)
        this.stats.channelDetached += 1;
      return {
        ...candidate,
        channelState,
        outstandingSince: view.outstandingSince,
        channelInFlightSince: view.inFlightSince,
        channelInFlightTool: view.inFlightTool,
        recentToolCalls: view.recentToolCalls,
        assistantMessage: view.lastAssistantMessage,
        heartbeatFallback: false,
        lead: isLead
      };
    });
  }
  async act(workspace, team, decision, now) {
    const alreadyHeld = readHold(workspace, this.config.stateDir, team.id);
    let holdState = alreadyHeld === undefined ? "not-requested" : "applied";
    let held = alreadyHeld !== undefined;
    let holdForScene = alreadyHeld ?? null;
    if (decision.type === "escalate" && alreadyHeld === undefined && this.knobs.actionOnEscalate === "pause") {
      const applied = await this.performHold(workspace, team.id, decision, now);
      holdState = applied.applied ? "applied" : "not-applied";
      held = applied.applied;
      holdForScene = applied.applied ? readHold(workspace, this.config.stateDir, team.id) ?? null : null;
      if (applied.applied)
        this.stats.holdsApplied += 1;
      else {
        this.stats.holdsFailed += 1;
        this.warn("hold NOT applied for " + team.id + " (" + applied.via + "): " + String(applied.error));
      }
    }
    const incidents = readIncidents(workspace, this.config.stateDir).filter((record) => record.teamId === team.id).map((record) => ({ id: record.id, kind: record.kind, at: record.at, taskId: record.taskId, attemptId: record.attemptId, scene: record.scene }));
    const scene = buildScene({
      team,
      reason: decision.type,
      at: now,
      silenceMs: decision.silenceMs,
      hold: holdForScene,
      mailbox: readWatermarks(workspace, this.config.stateDir),
      incidents,
      streaks: this.machine.snapshot().streaks,
      heartbeat: (memberKey) => readHeartbeats(workspace, this.config.stateDir, memberKey),
      unread: () => mailboxUnreadObservable()
    });
    let scenePath = null;
    if (alreadyHeld === undefined) {
      const written = writeScene(workspace, this.config.stateDir, team.id, scene, now);
      if (written.ok) {
        this.stats.scenes += 1;
        scenePath = written.path;
      } else {
        this.stats.sceneFailures += 1;
        this.stats.lastError = written.error ?? "scene write failed";
        this.warn("scene write failed at " + sceneDir(workspace, this.config.stateDir, team.id) + ": " + String(written.error) + " — the hold was still attempted and the incident is still recorded");
      }
    }
    const incident = {
      id: decision.taskId + "@" + decision.attemptId + "#" + now,
      teamId: team.id,
      kind: decision.type,
      at: now,
      cause: { kind: decision.cause, ms: decision.silenceMs },
      taskId: decision.taskId,
      attemptId: decision.attemptId,
      scene: scenePath,
      hold: holdState,
      acknowledgedBy: []
    };
    const logged = appendIncident(workspace, this.config.stateDir, incident);
    if (logged.ok)
      this.stats.incidents += 1;
    else {
      this.stats.incidentFailures += 1;
      this.warn("incident append failed at " + logged.path + ": " + String(logged.error));
    }
    this.info(decision.type.toUpperCase() + " " + team.id + " task=" + decision.taskId + " member=" + decision.assignee + " cause=" + decision.cause + " state=" + (decision.state ?? "heartbeat") + " silence=" + decision.silenceMs + "ms" + " streak=" + decision.streak + " hold=" + holdState + (scenePath === null ? " scene=none" : " scene=" + scenePath));
    return { scene: scenePath, held };
  }
  async recordNeverStarted(workspace, team, decision, now) {
    this.stats.neverStarted += 1;
    const incident = {
      id: decision.taskId + "@" + decision.attemptId + "#never-started#" + now,
      teamId: team.id,
      kind: "never-started",
      at: now,
      cause: { kind: "never-started", ms: 0 },
      taskId: decision.taskId,
      attemptId: decision.attemptId,
      scene: null,
      hold: "not-requested",
      acknowledgedBy: []
    };
    const logged = appendIncident(workspace, this.config.stateDir, incident);
    if (logged.ok)
      this.stats.incidents += 1;
    else {
      this.stats.incidentFailures += 1;
      this.warn("never-started record append failed at " + logged.path + ": " + String(logged.error));
    }
    this.info("NEVER-STARTED " + team.id + " task=" + decision.taskId + " member=" + decision.assignee + " attempt=" + (decision.attemptId === "" ? "(none)" : decision.attemptId) + " — the owner never stamped this task: a dispatch problem, not a wedge; recorded for replay, NO hold, NO escalation" + (logged.ok ? " record=" + logged.path : " record=FAILED"));
  }
  async recordToolExpired(workspace, team, decision, now) {
    this.stats.toolExpired += 1;
    const incident = {
      id: decision.taskId + "@" + decision.attemptId + "#tool-expired#" + now,
      teamId: team.id,
      kind: "tool-expired",
      at: now,
      cause: {
        kind: "tool-expired",
        ms: decision.inFlightMs,
        ...decision.tool === null ? {} : { tool: decision.tool }
      },
      taskId: decision.taskId,
      attemptId: decision.attemptId,
      scene: null,
      hold: "not-requested",
      acknowledgedBy: []
    };
    const logged = appendIncident(workspace, this.config.stateDir, incident);
    if (logged.ok)
      this.stats.incidents += 1;
    else {
      this.stats.incidentFailures += 1;
      this.warn("tool-expired record append failed at " + logged.path + ": " + String(logged.error));
    }
    this.info("TOOL-EXPIRED " + team.id + " task=" + decision.taskId + " member=" + decision.assignee + " tool=" + (decision.tool ?? "(unnamed)") + " inFlight=" + decision.inFlightMs + "ms (since " + decision.since + ", bound=" + this.knobs.toolInFlightMaxMs + "ms)" + " — the call outlived the in-flight bound; reported ONCE, NO hold, NO escalation, the team is left alone" + (logged.ok ? " record=" + logged.path : " record=FAILED"));
  }
  async graceWedge(workspace, team, decision, now) {
    const sessionId = team.captainSessionId ?? "";
    let failure = sessionId === "" ? "the team record names no lead session — the grace directive cannot be authorised" : null;
    let outcome;
    if (failure === null && this.forceSeam === undefined) {
      failure = "no team plane is mounted (`mpdTeamActions` absent) — the grace directive was not delivered";
    } else if (failure === null && this.forceSeam !== undefined) {
      try {
        outcome = await this.forceSeam.graceWedged({
          workspace,
          teamId: team.id,
          taskId: decision.taskId,
          attemptId: decision.attemptId,
          member: decision.assignee,
          sessionId,
          silentMs: decision.silentMs,
          graceMs: this.knobs.graceMs
        });
      } catch (error) {
        failure = errorMessage(error);
      }
      if (failure === null && outcome !== undefined && !outcome.ok)
        failure = outcome.error ?? "the grace action refused";
    }
    if (failure !== null) {
      this.stats.graceFailures += 1;
      this.warn("WEDGED-GRACE NOT DELIVERED " + team.id + " task=" + decision.taskId + " member=" + decision.assignee + " silent=" + decision.silentMs + "ms: " + failure + " (the kill phase is still due at " + decision.deadline + ")");
      return;
    }
    this.stats.graceSent += 1;
    this.appendGraceIncident(workspace, team, decision, now, outcome);
    this.info("WEDGED-GRACE " + team.id + " task=" + decision.taskId + " attempt=" + decision.attemptId + " member=" + decision.assignee + " silent=" + decision.silentMs + "ms (bound=" + this.knobs.forceAfterMs + "ms)" + " deadline=" + decision.deadline + " handoff=" + (outcome?.path ?? "none") + " mail=" + (outcome?.mail ?? "none") + " delivered=" + (outcome?.delivered === true ? "yes" : "no") + " — the member was asked to write its handoff and end its turn; NOTHING was interrupted");
  }
  async forceWedge(workspace, team, decision, now) {
    const sessionId = team.captainSessionId ?? "";
    if (sessionId === "") {
      this.failForce(workspace, team, decision, now, "the team record names no lead session — the force supervisor is skipped", false);
      return;
    }
    if (this.forceSeam === undefined) {
      this.failForce(workspace, team, decision, now, "no team plane is mounted (`mpdTeamActions` absent) — the wedge is reported and not forced", false);
      return;
    }
    let outcome;
    try {
      outcome = await this.forceSeam.forceWedged({
        workspace,
        teamId: team.id,
        taskId: decision.taskId,
        attemptId: decision.attemptId,
        member: decision.assignee,
        sessionId,
        startedAt: decision.startedAt,
        elapsedMs: decision.elapsedMs,
        silentMs: decision.silentMs,
        graceSentAt: decision.graceSentAt,
        graceMs: this.knobs.graceMs,
        lastToolCalls: decision.lastToolCalls,
        toolCalls: decision.toolCalls,
        assistantMessage: decision.assistantMessage
      });
    } catch (error) {
      outcome = { ok: false, error: errorMessage(error), retryable: false };
    }
    if (!outcome.ok) {
      this.failForce(workspace, team, decision, now, outcome.error ?? "the force action refused", outcome.retryable === true);
      return;
    }
    if (outcome.skipped !== undefined) {
      this.stats.forceSkipped += 1;
      this.forceRecorded.add(streakKey(team.id, decision.taskId, decision.attemptId));
      this.appendForceIncident(workspace, team, decision, now, "skipped", outcome);
      this.info("WEDGED-FORCE SKIPPED " + team.id + " task=" + decision.taskId + " attempt=" + decision.attemptId + " member=" + decision.assignee + " status=" + outcome.skipped.status + " revision=" + outcome.skipped.revision + " — a terminal state won the race; the row was not requeued and no split row was written");
      return;
    }
    this.stats.forced += 1;
    this.forceRecorded.add(streakKey(team.id, decision.taskId, decision.attemptId));
    this.appendForceIncident(workspace, team, decision, now, "applied", outcome);
    this.info("WEDGED-FORCE " + team.id + " task=" + decision.taskId + " attempt=" + decision.attemptId + " member=" + decision.assignee + " silent=" + decision.silentMs + "ms (bound=" + this.knobs.forceAfterMs + "ms)" + " elapsed=" + decision.elapsedMs + "ms" + " handoff=" + (outcome.handoff ?? "none") + " handoffSource=" + (outcome.handoffSource ?? "supervisor") + " requeued=" + (outcome.requeued === undefined ? "no" : outcome.requeued.taskId + "/" + outcome.requeued.attempt) + " split=" + (outcome.split === undefined || outcome.split.length === 0 ? "none" : outcome.split.join(",")) + " — the member was interrupted, the row requeued and the work split");
  }
  failForce(workspace, team, decision, now, reason, retryable) {
    this.stats.forceFailures += 1;
    if (retryable)
      this.machine.rearmWedge(team.id, decision.taskId, decision.attemptId);
    const key = streakKey(team.id, decision.taskId, decision.attemptId);
    if (this.forceRecorded.has(key))
      return;
    this.forceRecorded.add(key);
    this.appendForceIncident(workspace, team, decision, now, "not-applied", {});
    this.warn("WEDGED-FORCE NOT APPLIED " + team.id + " task=" + decision.taskId + " member=" + decision.assignee + " elapsed=" + decision.elapsedMs + "ms: " + reason + (retryable ? " (retryable: the next tick decides this task again)" : " (final for this attempt)"));
  }
  appendForceIncident(workspace, team, decision, now, force, outcome) {
    const incident = {
      id: decision.taskId + "@" + decision.attemptId + "#wedged-force#" + now,
      teamId: team.id,
      kind: "wedged-force",
      at: now,
      cause: { kind: "wedged-force", ms: decision.silentMs },
      taskId: decision.taskId,
      attemptId: decision.attemptId,
      scene: null,
      hold: "not-requested",
      force,
      ...outcome.handoff === undefined ? {} : { handoff: outcome.handoff },
      ...outcome.handoffSource === undefined ? {} : { handoffSource: outcome.handoffSource },
      ...outcome.skipped === undefined ? {} : { status: outcome.skipped.status, revision: outcome.skipped.revision },
      ...outcome.split === undefined || outcome.split.length === 0 ? {} : { split: outcome.split },
      acknowledgedBy: []
    };
    const logged = appendIncident(workspace, this.config.stateDir, incident);
    if (logged.ok)
      this.stats.incidents += 1;
    else {
      this.stats.incidentFailures += 1;
      this.warn("wedged-force record append failed at " + logged.path + ": " + String(logged.error));
    }
  }
  appendGraceIncident(workspace, team, decision, now, outcome) {
    const incident = {
      id: decision.taskId + "@" + decision.attemptId + "#wedged-grace#" + now,
      teamId: team.id,
      kind: "wedged-grace",
      at: now,
      cause: { kind: "wedged-grace", ms: decision.silentMs },
      taskId: decision.taskId,
      attemptId: decision.attemptId,
      scene: null,
      hold: "not-requested",
      graceSentAt: now,
      deadline: decision.deadline,
      ...outcome?.path === undefined ? {} : { handoff: outcome.path },
      acknowledgedBy: []
    };
    const logged = appendIncident(workspace, this.config.stateDir, incident);
    if (logged.ok)
      this.stats.incidents += 1;
    else {
      this.stats.incidentFailures += 1;
      this.warn("wedged-grace record append failed at " + logged.path + ": " + String(logged.error));
    }
  }
  async recordLongBash(workspace, team, decision, now) {
    this.stats.longBash += 1;
    const incident = {
      id: decision.taskId + "@" + decision.attemptId + "#long-bash#" + now,
      teamId: team.id,
      kind: "long-bash",
      at: now,
      cause: {
        kind: "long-bash",
        ms: decision.elapsedMs,
        ...decision.tool === null ? {} : { tool: decision.tool }
      },
      taskId: decision.taskId,
      attemptId: decision.attemptId,
      scene: null,
      hold: "not-requested",
      acknowledgedBy: []
    };
    const logged = appendIncident(workspace, this.config.stateDir, incident);
    if (logged.ok)
      this.stats.incidents += 1;
    else {
      this.stats.incidentFailures += 1;
      this.warn("long-bash record append failed at " + logged.path + ": " + String(logged.error));
    }
    this.info("LONG-BASH " + team.id + " task=" + decision.taskId + " member=" + decision.assignee + " elapsed=" + decision.elapsedMs + "ms (bound=" + this.knobs.forceAfterMs + "ms)" + " bashOpenFor=" + decision.inFlightMs + "ms" + " — EXEMPT from the force rule while the bash call is open; nothing interrupted, re-evaluated when it returns");
  }
  async performHold(workspace, teamId, decision, now) {
    const args = {
      team_id: teamId,
      task_id: decision.taskId,
      attempt_id: decision.attemptId,
      cause: "silence",
      scene_at: now,
      ttl_ms: this.knobs.holdTtlMs
    };
    try {
      const runtime = this.dsh.toolRuntime();
      if (runtime !== undefined && typeof runtime.execute === "function") {
        const value = toolValue(await runtime.execute({ name: HOLD_TOOL, arguments: args }));
        if (value !== undefined && value.applied === true)
          return { applied: true, via: "tool-seam" };
        if (value !== undefined && value.applied === false) {
          return { applied: false, via: "tool-seam", error: String(value.error ?? "hold action refused") };
        }
      }
    } catch (error) {
      this.warn("the hold action was unreachable through the tool seam (" + errorMessage(error) + ") — falling back to a direct write");
    }
    const direct = applyHold(workspace, this.config.stateDir, args, this.registry);
    if (direct.applied)
      return { applied: true, via: "direct" };
    return { applied: false, via: "direct", error: direct.error };
  }
  warn(text) {
    this.emit("warn", text);
  }
  info(text) {
    this.emit("info", text);
  }
  emit(level, text) {
    const line = "[" + this.config.logPrefix + "] " + text;
    try {
      if (level === "warn" && typeof this.ctx.logger?.warn === "function")
        this.ctx.logger.warn(line);
      else if (level === "info" && typeof this.ctx.logger?.info === "function")
        this.ctx.logger.info(line);
    } catch {}
    try {
      if (level === "warn")
        rowLogLine("mpd-team-watchdog", line);
      else
        rowLogLine("mpd-team-watchdog", line);
    } catch {}
  }
}

// packages/mpd-team-watchdog-plugin/src/index.ts
var name = "mpd-team-watchdog";
var inject = dshSeamInject(DSH_SEAM_TOOLS, DSH_SEAM_AGENTS);
var Config = Schema.object({
  enabled: Schema.boolean().default(true),
  warnSilenceMs: Schema.number().default(WATCHDOG_DEFAULTS.warnSilenceMs),
  tickIntervalMs: Schema.number().default(WATCHDOG_DEFAULTS.tickIntervalMs),
  warnStreakToEscalate: Schema.number().default(WATCHDOG_DEFAULTS.warnStreakToEscalate),
  actionOnEscalate: Schema.string().default(WATCHDOG_DEFAULTS.actionOnEscalate),
  stateDir: Schema.string().default(DEFAULT_STATE_DIR),
  teamCacheMs: Schema.number().default(2000),
  keepGenerations: Schema.number().default(3),
  deadTeamGraceMs: Schema.number().default(86400000),
  toolInFlightMaxMs: Schema.number().default(WATCHDOG_DEFAULTS.toolInFlightMaxMs),
  holdTtlMs: Schema.number().default(WATCHDOG_DEFAULTS.holdTtlMs),
  forceAfterMs: Schema.number().default(WATCHDOG_DEFAULTS.forceAfterMs),
  maxTaskAgeMs: Schema.number().default(WATCHDOG_DEFAULTS.maxTaskAgeMs),
  graceMs: Schema.number().default(WATCHDOG_DEFAULTS.graceMs),
  verboseSkips: Schema.boolean().default(false),
  logPrefix: Schema.string().default("mpd-team-watchdog")
});
function resolveConfig(config = {}) {
  const bool = (value, fallback) => typeof value === "boolean" ? value : fallback;
  const num = (value, fallback, min) => typeof value === "number" && Number.isFinite(value) && value >= min ? value : fallback;
  return {
    enabled: bool(config.enabled, WATCHDOG_DEFAULTS.enabled),
    warnSilenceMs: num(config.warnSilenceMs, WATCHDOG_DEFAULTS.warnSilenceMs, 1),
    tickIntervalMs: num(config.tickIntervalMs, WATCHDOG_DEFAULTS.tickIntervalMs, 1),
    warnStreakToEscalate: num(config.warnStreakToEscalate, WATCHDOG_DEFAULTS.warnStreakToEscalate, 1),
    actionOnEscalate: config.actionOnEscalate === "pause" ? "pause" : "warn-only",
    stateDir: typeof config.stateDir === "string" && config.stateDir !== "" ? config.stateDir : DEFAULT_STATE_DIR,
    teamCacheMs: num(config.teamCacheMs, 2000, 0),
    keepGenerations: num(config.keepGenerations, 3, 1),
    deadTeamGraceMs: num(config.deadTeamGraceMs, 86400000, 0),
    toolInFlightMaxMs: num(config.toolInFlightMaxMs, WATCHDOG_DEFAULTS.toolInFlightMaxMs, 0),
    holdTtlMs: num(config.holdTtlMs, WATCHDOG_DEFAULTS.holdTtlMs, 0),
    forceAfterMs: num(config.forceAfterMs, WATCHDOG_DEFAULTS.forceAfterMs, 0),
    maxTaskAgeMs: num(config.maxTaskAgeMs, WATCHDOG_DEFAULTS.maxTaskAgeMs, 0),
    graceMs: num(config.graceMs, WATCHDOG_DEFAULTS.graceMs, 0),
    verboseSkips: bool(config.verboseSkips, false),
    logPrefix: typeof config.logPrefix === "string" && config.logPrefix !== "" ? config.logPrefix : "mpd-team-watchdog"
  };
}
function mpdTeamsOf(ctx) {
  try {
    const get = ctx?.get;
    if (typeof get !== "function")
      return;
    const service = get.call(ctx, "mpdTeams", false);
    if (service === null || typeof service !== "object")
      return;
    return typeof service.list === "function" ? service : undefined;
  } catch {
    return;
  }
}
var TEAM_ACTIONS_SERVICE_ID = "mpdTeamActions";
function normaliseForceOutcome(answer) {
  const record = answer !== null && typeof answer === "object" ? answer : {};
  if (record.ok !== true) {
    return {
      ok: false,
      error: typeof record.error === "string" && record.error !== "" ? record.error : "the force action answered without a reason",
      ...record.retryable === true ? { retryable: true } : {}
    };
  }
  const requeued = record.requeued !== null && typeof record.requeued === "object" ? record.requeued : undefined;
  const skipped = record.skipped !== null && typeof record.skipped === "object" ? record.skipped : undefined;
  return {
    ok: true,
    ...typeof record.handoff === "string" && record.handoff !== "" ? { handoff: record.handoff } : {},
    ...record.handoffSource === "member" || record.handoffSource === "supervisor" ? { handoffSource: record.handoffSource } : {},
    ...skipped === undefined || typeof skipped.status !== "string" ? {} : { skipped: { status: skipped.status, revision: typeof skipped.revision === "number" ? skipped.revision : 0 } },
    ...requeued === undefined || typeof requeued.taskId !== "string" ? {} : { requeued: { taskId: requeued.taskId, attempt: typeof requeued.attempt === "number" ? requeued.attempt : 0 } },
    ...Array.isArray(record.split) ? { split: record.split.filter((id) => typeof id === "string") } : {}
  };
}
function forceSeamOf(ctx) {
  const normaliseGrace = (answer) => {
    const record = answer !== null && typeof answer === "object" ? answer : {};
    if (record.ok !== true) {
      return {
        ok: false,
        error: typeof record.error === "string" && record.error !== "" ? record.error : "the grace action answered without a reason"
      };
    }
    return {
      ok: true,
      ...typeof record.directive === "string" && record.directive !== "" ? { directive: record.directive } : {},
      ...typeof record.path === "string" && record.path !== "" ? { path: record.path } : {},
      ...typeof record.mail === "string" && record.mail !== "" ? { mail: record.mail } : {},
      ...record.delivered === true ? { delivered: true } : {}
    };
  };
  return {
    graceWedged: async (request) => {
      try {
        const get = ctx?.get;
        if (typeof get !== "function")
          return { ok: false, error: "the plugin context exposes no service lookup" };
        const service = get.call(ctx, TEAM_ACTIONS_SERVICE_ID, false);
        const grace = service?.grace;
        if (typeof grace !== "function")
          return { ok: false, error: "the `mpdTeamActions` service is absent or exposes no grace()" };
        const input = {
          sessionId: request.sessionId,
          teamId: request.teamId,
          taskId: request.taskId,
          workspace: request.workspace,
          evidence: { member: request.member, attemptId: request.attemptId, silentMs: request.silentMs, graceMs: request.graceMs }
        };
        const answer = await grace.call(service, input);
        return normaliseGrace(answer);
      } catch (error) {
        return { ok: false, error: errorMessage(error) };
      }
    },
    forceWedged: async (request) => {
      try {
        const get = ctx?.get;
        if (typeof get !== "function")
          return { ok: false, error: "the plugin context exposes no service lookup" };
        const service = get.call(ctx, TEAM_ACTIONS_SERVICE_ID, false);
        const force = service?.force;
        if (typeof force !== "function")
          return { ok: false, error: "the `mpdTeamActions` service is absent or exposes no force()" };
        const input = {
          sessionId: request.sessionId,
          teamId: request.teamId,
          taskId: request.taskId,
          workspace: request.workspace,
          evidence: {
            member: request.member,
            attemptId: request.attemptId,
            startedAt: request.startedAt,
            elapsedMs: request.elapsedMs,
            silentMs: request.silentMs,
            graceSentAt: request.graceSentAt,
            graceMs: request.graceMs,
            lastToolCalls: request.lastToolCalls,
            toolCalls: request.toolCalls,
            assistantMessage: request.assistantMessage
          }
        };
        const answer = await force.call(service, input);
        return normaliseForceOutcome(answer);
      } catch (error) {
        return { ok: false, error: errorMessage(error) };
      }
    }
  };
}
function warn(prefix, text) {
  try {
    rowLogLine("mpd-team-watchdog", "[" + prefix + "] " + text);
  } catch {}
}
function apply(ctx, config = {}) {
  const context = ctx ?? {};
  const resolved = resolveConfig(config);
  let dsh;
  try {
    dsh = context.get?.("mpdDsh", false) ?? createDshAdapter(context);
  } catch (error) {
    warn(resolved.logPrefix, "no adapter available — the row is inert: " + errorMessage(error));
    return { applied: false, engine: null, knobs: readKnobs(undefined), intervalMs: 0, disposers: 0, holdService: null, hydratedHolds: 0, error: errorMessage(error) };
  }
  const registry = new HoldRegistry(resolved.stateDir);
  let hydratedHolds = 0;
  try {
    const roots = new Set;
    try {
      for (const root of dsh.workspaceRootsAll() ?? [])
        roots.add(root);
    } catch {}
    try {
      roots.add(dsh.workspaceRoot());
    } catch {}
    hydratedHolds = registry.hydrate([...roots]);
  } catch (error) {
    warn(resolved.logPrefix, "hold hydration at apply failed (the file fallback still answers): " + errorMessage(error));
  }
  let engine;
  try {
    engine = new WatchdogEngine(dsh, context, resolved, registry, forceSeamOf(context));
  } catch (error) {
    warn(resolved.logPrefix, "engine construction failed — the row is inert: " + errorMessage(error));
    return { applied: false, engine: null, knobs: readKnobs(undefined), intervalMs: 0, disposers: 0, holdService: null, hydratedHolds, error: errorMessage(error) };
  }
  let holdService = null;
  try {
    const provide = context.provide;
    if (typeof provide === "function") {
      provide.call(context, HOLD_SERVICE, {
        isHeld: (teamId, workspace) => registry.isHeld(teamId, workspace),
        holds: (teamId, workspace) => registry.holds(teamId, workspace),
        list: () => registry.list(),
        hydratedRoots: () => registry.hydratedRoots(),
        hydrate: (roots) => registry.hydrate(roots ?? engine.knownRoots()),
        heldTeams: (workspace) => registry.heldTeams(workspace),
        unread: (reader, workspace) => registry.unread(reader, workspace),
        acknowledge: (reader, upTo, workspace) => registry.acknowledge(reader, upTo, workspace),
        view: (reader, workspace) => registry.view(reader, workspace),
        gateCall: HOLD_GATE_CALL
      });
      holdService = HOLD_SERVICE;
    } else {
      warn(resolved.logPrefix, "ctx.provide is unavailable — the hold reader is not published and the w7 gates stay fail-open");
    }
  } catch (error) {
    warn(resolved.logPrefix, "publishing the " + HOLD_SERVICE + " service failed: " + errorMessage(error));
  }
  let disposers = [];
  try {
    registerWatchdogActions(dsh, resolved.stateDir, registry, {
      predicate: () => engine.predicateStatus(),
      knobs: () => engine.knobDivergence(),
      holdTtlMs: () => engine.getKnobs().holdTtlMs,
      mpdTeams: () => mpdTeamsOf(context)
    });
    disposers = engine.install();
  } catch (error) {
    warn(resolved.logPrefix, "registration degraded: " + errorMessage(error));
  }
  try {
    const effect = typeof context.effect === "function" ? (register) => context.effect?.(register) : undefined;
    const mounted = registerWatchdogWeb(dsh, effect, {
      stateDir: resolved.stateDir,
      registry,
      holdTtlMs: () => engine.getKnobs().holdTtlMs,
      warn: (line) => warn(resolved.logPrefix, line)
    });
    if (mounted)
      warn(resolved.logPrefix, "web routes: " + WATCHDOG_ROUTES.join(" "));
  } catch (error) {
    warn(resolved.logPrefix, "web route registration degraded: " + errorMessage(error));
  }
  let timer;
  let intervalMs = engine.getKnobs().tickIntervalMs;
  const stopTimer = () => {
    if (timer !== undefined) {
      try {
        clearInterval(timer);
      } catch {}
      timer = undefined;
    }
  };
  const startTimer = (next) => {
    stopTimer();
    intervalMs = next;
    try {
      timer = setInterval(() => {
        engine.tickOnce().catch((error) => warn(resolved.logPrefix, "tick rejected: " + errorMessage(error)));
      }, next);
      timer.unref?.();
    } catch (error) {
      timer = undefined;
      warn(resolved.logPrefix, "could not start the tick timer: " + errorMessage(error));
    }
  };
  engine.onKnobsChanged = (knobs) => {
    if (knobs.enabled && knobs.tickIntervalMs !== intervalMs)
      startTimer(knobs.tickIntervalMs);
  };
  if (engine.getKnobs().enabled)
    startTimer(intervalMs);
  else
    warn(resolved.logPrefix, "disabled by configuration — no heartbeat tick will run");
  const cleanup = () => {
    stopTimer();
    for (const dispose of disposers) {
      try {
        dispose();
      } catch {}
    }
    engine.stop();
  };
  try {
    if (typeof context.effect === "function")
      context.effect(() => cleanup);
  } catch (error) {
    warn(resolved.logPrefix, "ctx.effect unavailable (" + errorMessage(error) + ") — the tick will not be cleaned up on dispose");
  }
  const issues = engine.getKnobs().issues;
  for (const issue of issues)
    warn(resolved.logPrefix, "knob " + issue.path + ": " + issue.problem + " — using " + JSON.stringify(issue.fallback));
  try {
    rowLogLine("mpd-team-watchdog", "[mpd-team-watchdog] applied: enabled=" + engine.getKnobs().enabled + " warnSilenceMs=" + engine.getKnobs().warnSilenceMs + " tickIntervalMs=" + intervalMs + " warnStreakToEscalate=" + engine.getKnobs().warnStreakToEscalate + " actionOnEscalate=" + engine.getKnobs().actionOnEscalate + " stateDir=" + resolved.stateDir + " disposers=" + disposers.length + " holdService=" + (holdService ?? "none") + " hydratedHolds=" + hydratedHolds + " deadTeamGraceMs=" + (resolved.deadTeamGraceMs === 0 ? "off" : resolved.deadTeamGraceMs) + " toolInFlightMaxMs=" + (resolved.toolInFlightMaxMs === 0 ? "off" : resolved.toolInFlightMaxMs) + " holdTtlMs=" + (resolved.holdTtlMs === 0 ? "off" : resolved.holdTtlMs) + " predicate=" + engine.predicateStatus().source + " enrichment=" + (engine.predicateStatus().enrichment ? "on" : "off"));
  } catch {}
  return { applied: true, engine, knobs: engine.getKnobs(), intervalMs, disposers: disposers.length, holdService, hydratedHolds };
}
export {
  Config,
  apply,
  forceSeamOf,
  inject,
  name,
  resolveConfig
};
