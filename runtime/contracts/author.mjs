import {createRequire} from 'node:module';const require=createRequire(import.meta.url)
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key3 of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key3) && key3 !== except)
        __defProp(to, key3, { get: () => from[key3], enumerable: !(desc = __getOwnPropDesc(from, key3)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/ajv/dist/compile/codegen/code.js
var require_code = __commonJS({
  "node_modules/ajv/dist/compile/codegen/code.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.regexpCode = exports.getEsmExportName = exports.getProperty = exports.safeStringify = exports.stringify = exports.strConcat = exports.addCodeArg = exports.str = exports._ = exports.nil = exports._Code = exports.Name = exports.IDENTIFIER = exports._CodeOrName = void 0;
    var _CodeOrName = class {
    };
    exports._CodeOrName = _CodeOrName;
    exports.IDENTIFIER = /^[a-z$_][a-z$_0-9]*$/i;
    var Name = class extends _CodeOrName {
      constructor(s) {
        super();
        if (!exports.IDENTIFIER.test(s))
          throw new Error("CodeGen: name must be a valid identifier");
        this.str = s;
      }
      toString() {
        return this.str;
      }
      emptyStr() {
        return false;
      }
      get names() {
        return { [this.str]: 1 };
      }
    };
    exports.Name = Name;
    var _Code = class extends _CodeOrName {
      constructor(code) {
        super();
        this._items = typeof code === "string" ? [code] : code;
      }
      toString() {
        return this.str;
      }
      emptyStr() {
        if (this._items.length > 1)
          return false;
        const item = this._items[0];
        return item === "" || item === '""';
      }
      get str() {
        var _a;
        return (_a = this._str) !== null && _a !== void 0 ? _a : this._str = this._items.reduce((s, c) => `${s}${c}`, "");
      }
      get names() {
        var _a;
        return (_a = this._names) !== null && _a !== void 0 ? _a : this._names = this._items.reduce((names, c) => {
          if (c instanceof Name)
            names[c.str] = (names[c.str] || 0) + 1;
          return names;
        }, {});
      }
    };
    exports._Code = _Code;
    exports.nil = new _Code("");
    function _(strs, ...args) {
      const code = [strs[0]];
      let i = 0;
      while (i < args.length) {
        addCodeArg(code, args[i]);
        code.push(strs[++i]);
      }
      return new _Code(code);
    }
    exports._ = _;
    var plus = new _Code("+");
    function str(strs, ...args) {
      const expr = [safeStringify(strs[0])];
      let i = 0;
      while (i < args.length) {
        expr.push(plus);
        addCodeArg(expr, args[i]);
        expr.push(plus, safeStringify(strs[++i]));
      }
      optimize(expr);
      return new _Code(expr);
    }
    exports.str = str;
    function addCodeArg(code, arg) {
      if (arg instanceof _Code)
        code.push(...arg._items);
      else if (arg instanceof Name)
        code.push(arg);
      else
        code.push(interpolate(arg));
    }
    exports.addCodeArg = addCodeArg;
    function optimize(expr) {
      let i = 1;
      while (i < expr.length - 1) {
        if (expr[i] === plus) {
          const res = mergeExprItems(expr[i - 1], expr[i + 1]);
          if (res !== void 0) {
            expr.splice(i - 1, 3, res);
            continue;
          }
          expr[i++] = "+";
        }
        i++;
      }
    }
    function mergeExprItems(a, b) {
      if (b === '""')
        return a;
      if (a === '""')
        return b;
      if (typeof a == "string") {
        if (b instanceof Name || a[a.length - 1] !== '"')
          return;
        if (typeof b != "string")
          return `${a.slice(0, -1)}${b}"`;
        if (b[0] === '"')
          return a.slice(0, -1) + b.slice(1);
        return;
      }
      if (typeof b == "string" && b[0] === '"' && !(a instanceof Name))
        return `"${a}${b.slice(1)}`;
      return;
    }
    function strConcat(c1, c2) {
      return c2.emptyStr() ? c1 : c1.emptyStr() ? c2 : str`${c1}${c2}`;
    }
    exports.strConcat = strConcat;
    function interpolate(x) {
      return typeof x == "number" || typeof x == "boolean" || x === null ? x : safeStringify(Array.isArray(x) ? x.join(",") : x);
    }
    function stringify(x) {
      return new _Code(safeStringify(x));
    }
    exports.stringify = stringify;
    function safeStringify(x) {
      return JSON.stringify(x).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
    }
    exports.safeStringify = safeStringify;
    function getProperty(key3) {
      return typeof key3 == "string" && exports.IDENTIFIER.test(key3) ? new _Code(`.${key3}`) : _`[${key3}]`;
    }
    exports.getProperty = getProperty;
    function getEsmExportName(key3) {
      if (typeof key3 == "string" && exports.IDENTIFIER.test(key3)) {
        return new _Code(`${key3}`);
      }
      throw new Error(`CodeGen: invalid export name: ${key3}, use explicit $id name mapping`);
    }
    exports.getEsmExportName = getEsmExportName;
    function regexpCode(rx) {
      return new _Code(rx.toString());
    }
    exports.regexpCode = regexpCode;
  }
});

// node_modules/ajv/dist/compile/codegen/scope.js
var require_scope = __commonJS({
  "node_modules/ajv/dist/compile/codegen/scope.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.ValueScope = exports.ValueScopeName = exports.Scope = exports.varKinds = exports.UsedValueState = void 0;
    var code_1 = require_code();
    var ValueError = class extends Error {
      constructor(name) {
        super(`CodeGen: "code" for ${name} not defined`);
        this.value = name.value;
      }
    };
    var UsedValueState;
    (function(UsedValueState2) {
      UsedValueState2[UsedValueState2["Started"] = 0] = "Started";
      UsedValueState2[UsedValueState2["Completed"] = 1] = "Completed";
    })(UsedValueState || (exports.UsedValueState = UsedValueState = {}));
    exports.varKinds = {
      const: new code_1.Name("const"),
      let: new code_1.Name("let"),
      var: new code_1.Name("var")
    };
    var Scope = class {
      constructor({ prefixes, parent } = {}) {
        this._names = {};
        this._prefixes = prefixes;
        this._parent = parent;
      }
      toName(nameOrPrefix) {
        return nameOrPrefix instanceof code_1.Name ? nameOrPrefix : this.name(nameOrPrefix);
      }
      name(prefix) {
        return new code_1.Name(this._newName(prefix));
      }
      _newName(prefix) {
        const ng = this._names[prefix] || this._nameGroup(prefix);
        return `${prefix}${ng.index++}`;
      }
      _nameGroup(prefix) {
        var _a, _b;
        if (((_b = (_a = this._parent) === null || _a === void 0 ? void 0 : _a._prefixes) === null || _b === void 0 ? void 0 : _b.has(prefix)) || this._prefixes && !this._prefixes.has(prefix)) {
          throw new Error(`CodeGen: prefix "${prefix}" is not allowed in this scope`);
        }
        return this._names[prefix] = { prefix, index: 0 };
      }
    };
    exports.Scope = Scope;
    var ValueScopeName = class extends code_1.Name {
      constructor(prefix, nameStr) {
        super(nameStr);
        this.prefix = prefix;
      }
      setValue(value, { property, itemIndex }) {
        this.value = value;
        this.scopePath = (0, code_1._)`.${new code_1.Name(property)}[${itemIndex}]`;
      }
    };
    exports.ValueScopeName = ValueScopeName;
    var line = (0, code_1._)`\n`;
    var ValueScope = class extends Scope {
      constructor(opts) {
        super(opts);
        this._values = {};
        this._scope = opts.scope;
        this.opts = { ...opts, _n: opts.lines ? line : code_1.nil };
      }
      get() {
        return this._scope;
      }
      name(prefix) {
        return new ValueScopeName(prefix, this._newName(prefix));
      }
      value(nameOrPrefix, value) {
        var _a;
        if (value.ref === void 0)
          throw new Error("CodeGen: ref must be passed in value");
        const name = this.toName(nameOrPrefix);
        const { prefix } = name;
        const valueKey = (_a = value.key) !== null && _a !== void 0 ? _a : value.ref;
        let vs = this._values[prefix];
        if (vs) {
          const _name = vs.get(valueKey);
          if (_name)
            return _name;
        } else {
          vs = this._values[prefix] = /* @__PURE__ */ new Map();
        }
        vs.set(valueKey, name);
        const s = this._scope[prefix] || (this._scope[prefix] = []);
        const itemIndex = s.length;
        s[itemIndex] = value.ref;
        name.setValue(value, { property: prefix, itemIndex });
        return name;
      }
      getValue(prefix, keyOrRef) {
        const vs = this._values[prefix];
        if (!vs)
          return;
        return vs.get(keyOrRef);
      }
      scopeRefs(scopeName, values = this._values) {
        return this._reduceValues(values, (name) => {
          if (name.scopePath === void 0)
            throw new Error(`CodeGen: name "${name}" has no value`);
          return (0, code_1._)`${scopeName}${name.scopePath}`;
        });
      }
      scopeCode(values = this._values, usedValues, getCode) {
        return this._reduceValues(values, (name) => {
          if (name.value === void 0)
            throw new Error(`CodeGen: name "${name}" has no value`);
          return name.value.code;
        }, usedValues, getCode);
      }
      _reduceValues(values, valueCode, usedValues = {}, getCode) {
        let code = code_1.nil;
        for (const prefix in values) {
          const vs = values[prefix];
          if (!vs)
            continue;
          const nameSet = usedValues[prefix] = usedValues[prefix] || /* @__PURE__ */ new Map();
          vs.forEach((name) => {
            if (nameSet.has(name))
              return;
            nameSet.set(name, UsedValueState.Started);
            let c = valueCode(name);
            if (c) {
              const def = this.opts.es5 ? exports.varKinds.var : exports.varKinds.const;
              code = (0, code_1._)`${code}${def} ${name} = ${c};${this.opts._n}`;
            } else if (c = getCode === null || getCode === void 0 ? void 0 : getCode(name)) {
              code = (0, code_1._)`${code}${c}${this.opts._n}`;
            } else {
              throw new ValueError(name);
            }
            nameSet.set(name, UsedValueState.Completed);
          });
        }
        return code;
      }
    };
    exports.ValueScope = ValueScope;
  }
});

// node_modules/ajv/dist/compile/codegen/index.js
var require_codegen = __commonJS({
  "node_modules/ajv/dist/compile/codegen/index.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.or = exports.and = exports.not = exports.CodeGen = exports.operators = exports.varKinds = exports.ValueScopeName = exports.ValueScope = exports.Scope = exports.Name = exports.regexpCode = exports.stringify = exports.getProperty = exports.nil = exports.strConcat = exports.str = exports._ = void 0;
    var code_1 = require_code();
    var scope_1 = require_scope();
    var code_2 = require_code();
    Object.defineProperty(exports, "_", { enumerable: true, get: function() {
      return code_2._;
    } });
    Object.defineProperty(exports, "str", { enumerable: true, get: function() {
      return code_2.str;
    } });
    Object.defineProperty(exports, "strConcat", { enumerable: true, get: function() {
      return code_2.strConcat;
    } });
    Object.defineProperty(exports, "nil", { enumerable: true, get: function() {
      return code_2.nil;
    } });
    Object.defineProperty(exports, "getProperty", { enumerable: true, get: function() {
      return code_2.getProperty;
    } });
    Object.defineProperty(exports, "stringify", { enumerable: true, get: function() {
      return code_2.stringify;
    } });
    Object.defineProperty(exports, "regexpCode", { enumerable: true, get: function() {
      return code_2.regexpCode;
    } });
    Object.defineProperty(exports, "Name", { enumerable: true, get: function() {
      return code_2.Name;
    } });
    var scope_2 = require_scope();
    Object.defineProperty(exports, "Scope", { enumerable: true, get: function() {
      return scope_2.Scope;
    } });
    Object.defineProperty(exports, "ValueScope", { enumerable: true, get: function() {
      return scope_2.ValueScope;
    } });
    Object.defineProperty(exports, "ValueScopeName", { enumerable: true, get: function() {
      return scope_2.ValueScopeName;
    } });
    Object.defineProperty(exports, "varKinds", { enumerable: true, get: function() {
      return scope_2.varKinds;
    } });
    exports.operators = {
      GT: new code_1._Code(">"),
      GTE: new code_1._Code(">="),
      LT: new code_1._Code("<"),
      LTE: new code_1._Code("<="),
      EQ: new code_1._Code("==="),
      NEQ: new code_1._Code("!=="),
      NOT: new code_1._Code("!"),
      OR: new code_1._Code("||"),
      AND: new code_1._Code("&&"),
      ADD: new code_1._Code("+")
    };
    var Node = class {
      optimizeNodes() {
        return this;
      }
      optimizeNames(_names, _constants) {
        return this;
      }
    };
    var Def = class extends Node {
      constructor(varKind, name, rhs) {
        super();
        this.varKind = varKind;
        this.name = name;
        this.rhs = rhs;
      }
      render({ es5, _n }) {
        const varKind = es5 ? scope_1.varKinds.var : this.varKind;
        const rhs = this.rhs === void 0 ? "" : ` = ${this.rhs}`;
        return `${varKind} ${this.name}${rhs};` + _n;
      }
      optimizeNames(names, constants) {
        if (!names[this.name.str])
          return;
        if (this.rhs)
          this.rhs = optimizeExpr(this.rhs, names, constants);
        return this;
      }
      get names() {
        return this.rhs instanceof code_1._CodeOrName ? this.rhs.names : {};
      }
    };
    var Assign = class extends Node {
      constructor(lhs, rhs, sideEffects) {
        super();
        this.lhs = lhs;
        this.rhs = rhs;
        this.sideEffects = sideEffects;
      }
      render({ _n }) {
        return `${this.lhs} = ${this.rhs};` + _n;
      }
      optimizeNames(names, constants) {
        if (this.lhs instanceof code_1.Name && !names[this.lhs.str] && !this.sideEffects)
          return;
        this.rhs = optimizeExpr(this.rhs, names, constants);
        return this;
      }
      get names() {
        const names = this.lhs instanceof code_1.Name ? {} : { ...this.lhs.names };
        return addExprNames(names, this.rhs);
      }
    };
    var AssignOp = class extends Assign {
      constructor(lhs, op, rhs, sideEffects) {
        super(lhs, rhs, sideEffects);
        this.op = op;
      }
      render({ _n }) {
        return `${this.lhs} ${this.op}= ${this.rhs};` + _n;
      }
    };
    var Label = class extends Node {
      constructor(label) {
        super();
        this.label = label;
        this.names = {};
      }
      render({ _n }) {
        return `${this.label}:` + _n;
      }
    };
    var Break = class extends Node {
      constructor(label) {
        super();
        this.label = label;
        this.names = {};
      }
      render({ _n }) {
        const label = this.label ? ` ${this.label}` : "";
        return `break${label};` + _n;
      }
    };
    var Throw = class extends Node {
      constructor(error2) {
        super();
        this.error = error2;
      }
      render({ _n }) {
        return `throw ${this.error};` + _n;
      }
      get names() {
        return this.error.names;
      }
    };
    var AnyCode = class extends Node {
      constructor(code) {
        super();
        this.code = code;
      }
      render({ _n }) {
        return `${this.code};` + _n;
      }
      optimizeNodes() {
        return `${this.code}` ? this : void 0;
      }
      optimizeNames(names, constants) {
        this.code = optimizeExpr(this.code, names, constants);
        return this;
      }
      get names() {
        return this.code instanceof code_1._CodeOrName ? this.code.names : {};
      }
    };
    var ParentNode = class extends Node {
      constructor(nodes = []) {
        super();
        this.nodes = nodes;
      }
      render(opts) {
        return this.nodes.reduce((code, n) => code + n.render(opts), "");
      }
      optimizeNodes() {
        const { nodes } = this;
        let i = nodes.length;
        while (i--) {
          const n = nodes[i].optimizeNodes();
          if (Array.isArray(n))
            nodes.splice(i, 1, ...n);
          else if (n)
            nodes[i] = n;
          else
            nodes.splice(i, 1);
        }
        return nodes.length > 0 ? this : void 0;
      }
      optimizeNames(names, constants) {
        const { nodes } = this;
        let i = nodes.length;
        while (i--) {
          const n = nodes[i];
          if (n.optimizeNames(names, constants))
            continue;
          subtractNames(names, n.names);
          nodes.splice(i, 1);
        }
        return nodes.length > 0 ? this : void 0;
      }
      get names() {
        return this.nodes.reduce((names, n) => addNames(names, n.names), {});
      }
    };
    var BlockNode = class extends ParentNode {
      render(opts) {
        return "{" + opts._n + super.render(opts) + "}" + opts._n;
      }
    };
    var Root = class extends ParentNode {
    };
    var Else = class extends BlockNode {
    };
    Else.kind = "else";
    var If = class _If extends BlockNode {
      constructor(condition, nodes) {
        super(nodes);
        this.condition = condition;
      }
      render(opts) {
        let code = `if(${this.condition})` + super.render(opts);
        if (this.else)
          code += "else " + this.else.render(opts);
        return code;
      }
      optimizeNodes() {
        super.optimizeNodes();
        const cond = this.condition;
        if (cond === true)
          return this.nodes;
        let e = this.else;
        if (e) {
          const ns = e.optimizeNodes();
          e = this.else = Array.isArray(ns) ? new Else(ns) : ns;
        }
        if (e) {
          if (cond === false)
            return e instanceof _If ? e : e.nodes;
          if (this.nodes.length)
            return this;
          return new _If(not(cond), e instanceof _If ? [e] : e.nodes);
        }
        if (cond === false || !this.nodes.length)
          return void 0;
        return this;
      }
      optimizeNames(names, constants) {
        var _a;
        this.else = (_a = this.else) === null || _a === void 0 ? void 0 : _a.optimizeNames(names, constants);
        if (!(super.optimizeNames(names, constants) || this.else))
          return;
        this.condition = optimizeExpr(this.condition, names, constants);
        return this;
      }
      get names() {
        const names = super.names;
        addExprNames(names, this.condition);
        if (this.else)
          addNames(names, this.else.names);
        return names;
      }
    };
    If.kind = "if";
    var For = class extends BlockNode {
    };
    For.kind = "for";
    var ForLoop = class extends For {
      constructor(iteration) {
        super();
        this.iteration = iteration;
      }
      render(opts) {
        return `for(${this.iteration})` + super.render(opts);
      }
      optimizeNames(names, constants) {
        if (!super.optimizeNames(names, constants))
          return;
        this.iteration = optimizeExpr(this.iteration, names, constants);
        return this;
      }
      get names() {
        return addNames(super.names, this.iteration.names);
      }
    };
    var ForRange = class extends For {
      constructor(varKind, name, from, to) {
        super();
        this.varKind = varKind;
        this.name = name;
        this.from = from;
        this.to = to;
      }
      render(opts) {
        const varKind = opts.es5 ? scope_1.varKinds.var : this.varKind;
        const { name, from, to } = this;
        return `for(${varKind} ${name}=${from}; ${name}<${to}; ${name}++)` + super.render(opts);
      }
      get names() {
        const names = addExprNames(super.names, this.from);
        return addExprNames(names, this.to);
      }
    };
    var ForIter = class extends For {
      constructor(loop, varKind, name, iterable) {
        super();
        this.loop = loop;
        this.varKind = varKind;
        this.name = name;
        this.iterable = iterable;
      }
      render(opts) {
        return `for(${this.varKind} ${this.name} ${this.loop} ${this.iterable})` + super.render(opts);
      }
      optimizeNames(names, constants) {
        if (!super.optimizeNames(names, constants))
          return;
        this.iterable = optimizeExpr(this.iterable, names, constants);
        return this;
      }
      get names() {
        return addNames(super.names, this.iterable.names);
      }
    };
    var Func = class extends BlockNode {
      constructor(name, args, async) {
        super();
        this.name = name;
        this.args = args;
        this.async = async;
      }
      render(opts) {
        const _async = this.async ? "async " : "";
        return `${_async}function ${this.name}(${this.args})` + super.render(opts);
      }
    };
    Func.kind = "func";
    var Return = class extends ParentNode {
      render(opts) {
        return "return " + super.render(opts);
      }
    };
    Return.kind = "return";
    var Try = class extends BlockNode {
      render(opts) {
        let code = "try" + super.render(opts);
        if (this.catch)
          code += this.catch.render(opts);
        if (this.finally)
          code += this.finally.render(opts);
        return code;
      }
      optimizeNodes() {
        var _a, _b;
        super.optimizeNodes();
        (_a = this.catch) === null || _a === void 0 ? void 0 : _a.optimizeNodes();
        (_b = this.finally) === null || _b === void 0 ? void 0 : _b.optimizeNodes();
        return this;
      }
      optimizeNames(names, constants) {
        var _a, _b;
        super.optimizeNames(names, constants);
        (_a = this.catch) === null || _a === void 0 ? void 0 : _a.optimizeNames(names, constants);
        (_b = this.finally) === null || _b === void 0 ? void 0 : _b.optimizeNames(names, constants);
        return this;
      }
      get names() {
        const names = super.names;
        if (this.catch)
          addNames(names, this.catch.names);
        if (this.finally)
          addNames(names, this.finally.names);
        return names;
      }
    };
    var Catch = class extends BlockNode {
      constructor(error2) {
        super();
        this.error = error2;
      }
      render(opts) {
        return `catch(${this.error})` + super.render(opts);
      }
    };
    Catch.kind = "catch";
    var Finally = class extends BlockNode {
      render(opts) {
        return "finally" + super.render(opts);
      }
    };
    Finally.kind = "finally";
    var CodeGen = class {
      constructor(extScope, opts = {}) {
        this._values = {};
        this._blockStarts = [];
        this._constants = {};
        this.opts = { ...opts, _n: opts.lines ? "\n" : "" };
        this._extScope = extScope;
        this._scope = new scope_1.Scope({ parent: extScope });
        this._nodes = [new Root()];
      }
      toString() {
        return this._root.render(this.opts);
      }
      // returns unique name in the internal scope
      name(prefix) {
        return this._scope.name(prefix);
      }
      // reserves unique name in the external scope
      scopeName(prefix) {
        return this._extScope.name(prefix);
      }
      // reserves unique name in the external scope and assigns value to it
      scopeValue(prefixOrName, value) {
        const name = this._extScope.value(prefixOrName, value);
        const vs = this._values[name.prefix] || (this._values[name.prefix] = /* @__PURE__ */ new Set());
        vs.add(name);
        return name;
      }
      getScopeValue(prefix, keyOrRef) {
        return this._extScope.getValue(prefix, keyOrRef);
      }
      // return code that assigns values in the external scope to the names that are used internally
      // (same names that were returned by gen.scopeName or gen.scopeValue)
      scopeRefs(scopeName) {
        return this._extScope.scopeRefs(scopeName, this._values);
      }
      scopeCode() {
        return this._extScope.scopeCode(this._values);
      }
      _def(varKind, nameOrPrefix, rhs, constant) {
        const name = this._scope.toName(nameOrPrefix);
        if (rhs !== void 0 && constant)
          this._constants[name.str] = rhs;
        this._leafNode(new Def(varKind, name, rhs));
        return name;
      }
      // `const` declaration (`var` in es5 mode)
      const(nameOrPrefix, rhs, _constant) {
        return this._def(scope_1.varKinds.const, nameOrPrefix, rhs, _constant);
      }
      // `let` declaration with optional assignment (`var` in es5 mode)
      let(nameOrPrefix, rhs, _constant) {
        return this._def(scope_1.varKinds.let, nameOrPrefix, rhs, _constant);
      }
      // `var` declaration with optional assignment
      var(nameOrPrefix, rhs, _constant) {
        return this._def(scope_1.varKinds.var, nameOrPrefix, rhs, _constant);
      }
      // assignment code
      assign(lhs, rhs, sideEffects) {
        return this._leafNode(new Assign(lhs, rhs, sideEffects));
      }
      // `+=` code
      add(lhs, rhs) {
        return this._leafNode(new AssignOp(lhs, exports.operators.ADD, rhs));
      }
      // appends passed SafeExpr to code or executes Block
      code(c) {
        if (typeof c == "function")
          c();
        else if (c !== code_1.nil)
          this._leafNode(new AnyCode(c));
        return this;
      }
      // returns code for object literal for the passed argument list of key-value pairs
      object(...keyValues) {
        const code = ["{"];
        for (const [key3, value] of keyValues) {
          if (code.length > 1)
            code.push(",");
          code.push(key3);
          if (key3 !== value || this.opts.es5) {
            code.push(":");
            (0, code_1.addCodeArg)(code, value);
          }
        }
        code.push("}");
        return new code_1._Code(code);
      }
      // `if` clause (or statement if `thenBody` and, optionally, `elseBody` are passed)
      if(condition, thenBody, elseBody) {
        this._blockNode(new If(condition));
        if (thenBody && elseBody) {
          this.code(thenBody).else().code(elseBody).endIf();
        } else if (thenBody) {
          this.code(thenBody).endIf();
        } else if (elseBody) {
          throw new Error('CodeGen: "else" body without "then" body');
        }
        return this;
      }
      // `else if` clause - invalid without `if` or after `else` clauses
      elseIf(condition) {
        return this._elseNode(new If(condition));
      }
      // `else` clause - only valid after `if` or `else if` clauses
      else() {
        return this._elseNode(new Else());
      }
      // end `if` statement (needed if gen.if was used only with condition)
      endIf() {
        return this._endBlockNode(If, Else);
      }
      _for(node, forBody) {
        this._blockNode(node);
        if (forBody)
          this.code(forBody).endFor();
        return this;
      }
      // a generic `for` clause (or statement if `forBody` is passed)
      for(iteration, forBody) {
        return this._for(new ForLoop(iteration), forBody);
      }
      // `for` statement for a range of values
      forRange(nameOrPrefix, from, to, forBody, varKind = this.opts.es5 ? scope_1.varKinds.var : scope_1.varKinds.let) {
        const name = this._scope.toName(nameOrPrefix);
        return this._for(new ForRange(varKind, name, from, to), () => forBody(name));
      }
      // `for-of` statement (in es5 mode replace with a normal for loop)
      forOf(nameOrPrefix, iterable, forBody, varKind = scope_1.varKinds.const) {
        const name = this._scope.toName(nameOrPrefix);
        if (this.opts.es5) {
          const arr = iterable instanceof code_1.Name ? iterable : this.var("_arr", iterable);
          return this.forRange("_i", 0, (0, code_1._)`${arr}.length`, (i) => {
            this.var(name, (0, code_1._)`${arr}[${i}]`);
            forBody(name);
          });
        }
        return this._for(new ForIter("of", varKind, name, iterable), () => forBody(name));
      }
      // `for-in` statement.
      // With option `ownProperties` replaced with a `for-of` loop for object keys
      forIn(nameOrPrefix, obj, forBody, varKind = this.opts.es5 ? scope_1.varKinds.var : scope_1.varKinds.const) {
        if (this.opts.ownProperties) {
          return this.forOf(nameOrPrefix, (0, code_1._)`Object.keys(${obj})`, forBody);
        }
        const name = this._scope.toName(nameOrPrefix);
        return this._for(new ForIter("in", varKind, name, obj), () => forBody(name));
      }
      // end `for` loop
      endFor() {
        return this._endBlockNode(For);
      }
      // `label` statement
      label(label) {
        return this._leafNode(new Label(label));
      }
      // `break` statement
      break(label) {
        return this._leafNode(new Break(label));
      }
      // `return` statement
      return(value) {
        const node = new Return();
        this._blockNode(node);
        this.code(value);
        if (node.nodes.length !== 1)
          throw new Error('CodeGen: "return" should have one node');
        return this._endBlockNode(Return);
      }
      // `try` statement
      try(tryBody, catchCode, finallyCode) {
        if (!catchCode && !finallyCode)
          throw new Error('CodeGen: "try" without "catch" and "finally"');
        const node = new Try();
        this._blockNode(node);
        this.code(tryBody);
        if (catchCode) {
          const error2 = this.name("e");
          this._currNode = node.catch = new Catch(error2);
          catchCode(error2);
        }
        if (finallyCode) {
          this._currNode = node.finally = new Finally();
          this.code(finallyCode);
        }
        return this._endBlockNode(Catch, Finally);
      }
      // `throw` statement
      throw(error2) {
        return this._leafNode(new Throw(error2));
      }
      // start self-balancing block
      block(body, nodeCount) {
        this._blockStarts.push(this._nodes.length);
        if (body)
          this.code(body).endBlock(nodeCount);
        return this;
      }
      // end the current self-balancing block
      endBlock(nodeCount) {
        const len = this._blockStarts.pop();
        if (len === void 0)
          throw new Error("CodeGen: not in self-balancing block");
        const toClose = this._nodes.length - len;
        if (toClose < 0 || nodeCount !== void 0 && toClose !== nodeCount) {
          throw new Error(`CodeGen: wrong number of nodes: ${toClose} vs ${nodeCount} expected`);
        }
        this._nodes.length = len;
        return this;
      }
      // `function` heading (or definition if funcBody is passed)
      func(name, args = code_1.nil, async, funcBody) {
        this._blockNode(new Func(name, args, async));
        if (funcBody)
          this.code(funcBody).endFunc();
        return this;
      }
      // end function definition
      endFunc() {
        return this._endBlockNode(Func);
      }
      optimize(n = 1) {
        while (n-- > 0) {
          this._root.optimizeNodes();
          this._root.optimizeNames(this._root.names, this._constants);
        }
      }
      _leafNode(node) {
        this._currNode.nodes.push(node);
        return this;
      }
      _blockNode(node) {
        this._currNode.nodes.push(node);
        this._nodes.push(node);
      }
      _endBlockNode(N1, N2) {
        const n = this._currNode;
        if (n instanceof N1 || N2 && n instanceof N2) {
          this._nodes.pop();
          return this;
        }
        throw new Error(`CodeGen: not in block "${N2 ? `${N1.kind}/${N2.kind}` : N1.kind}"`);
      }
      _elseNode(node) {
        const n = this._currNode;
        if (!(n instanceof If)) {
          throw new Error('CodeGen: "else" without "if"');
        }
        this._currNode = n.else = node;
        return this;
      }
      get _root() {
        return this._nodes[0];
      }
      get _currNode() {
        const ns = this._nodes;
        return ns[ns.length - 1];
      }
      set _currNode(node) {
        const ns = this._nodes;
        ns[ns.length - 1] = node;
      }
    };
    exports.CodeGen = CodeGen;
    function addNames(names, from) {
      for (const n in from)
        names[n] = (names[n] || 0) + (from[n] || 0);
      return names;
    }
    function addExprNames(names, from) {
      return from instanceof code_1._CodeOrName ? addNames(names, from.names) : names;
    }
    function optimizeExpr(expr, names, constants) {
      if (expr instanceof code_1.Name)
        return replaceName(expr);
      if (!canOptimize(expr))
        return expr;
      return new code_1._Code(expr._items.reduce((items, c) => {
        if (c instanceof code_1.Name)
          c = replaceName(c);
        if (c instanceof code_1._Code)
          items.push(...c._items);
        else
          items.push(c);
        return items;
      }, []));
      function replaceName(n) {
        const c = constants[n.str];
        if (c === void 0 || names[n.str] !== 1)
          return n;
        delete names[n.str];
        return c;
      }
      function canOptimize(e) {
        return e instanceof code_1._Code && e._items.some((c) => c instanceof code_1.Name && names[c.str] === 1 && constants[c.str] !== void 0);
      }
    }
    function subtractNames(names, from) {
      for (const n in from)
        names[n] = (names[n] || 0) - (from[n] || 0);
    }
    function not(x) {
      return typeof x == "boolean" || typeof x == "number" || x === null ? !x : (0, code_1._)`!${par(x)}`;
    }
    exports.not = not;
    var andCode = mappend(exports.operators.AND);
    function and(...args) {
      return args.reduce(andCode);
    }
    exports.and = and;
    var orCode = mappend(exports.operators.OR);
    function or(...args) {
      return args.reduce(orCode);
    }
    exports.or = or;
    function mappend(op) {
      return (x, y) => x === code_1.nil ? y : y === code_1.nil ? x : (0, code_1._)`${par(x)} ${op} ${par(y)}`;
    }
    function par(x) {
      return x instanceof code_1.Name ? x : (0, code_1._)`(${x})`;
    }
  }
});

// node_modules/ajv/dist/compile/util.js
var require_util = __commonJS({
  "node_modules/ajv/dist/compile/util.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.checkStrictMode = exports.getErrorPath = exports.Type = exports.useFunc = exports.setEvaluated = exports.evaluatedPropsToName = exports.mergeEvaluated = exports.eachItem = exports.unescapeJsonPointer = exports.escapeJsonPointer = exports.escapeFragment = exports.unescapeFragment = exports.schemaRefOrVal = exports.schemaHasRulesButRef = exports.schemaHasRules = exports.checkUnknownRules = exports.alwaysValidSchema = exports.toHash = void 0;
    var codegen_1 = require_codegen();
    var code_1 = require_code();
    function toHash(arr) {
      const hash = {};
      for (const item of arr)
        hash[item] = true;
      return hash;
    }
    exports.toHash = toHash;
    function alwaysValidSchema(it, schema) {
      if (typeof schema == "boolean")
        return schema;
      if (Object.keys(schema).length === 0)
        return true;
      checkUnknownRules(it, schema);
      return !schemaHasRules(schema, it.self.RULES.all);
    }
    exports.alwaysValidSchema = alwaysValidSchema;
    function checkUnknownRules(it, schema = it.schema) {
      const { opts, self } = it;
      if (!opts.strictSchema)
        return;
      if (typeof schema === "boolean")
        return;
      const rules = self.RULES.keywords;
      for (const key3 in schema) {
        if (!rules[key3])
          checkStrictMode(it, `unknown keyword: "${key3}"`);
      }
    }
    exports.checkUnknownRules = checkUnknownRules;
    function schemaHasRules(schema, rules) {
      if (typeof schema == "boolean")
        return !schema;
      for (const key3 in schema)
        if (rules[key3])
          return true;
      return false;
    }
    exports.schemaHasRules = schemaHasRules;
    function schemaHasRulesButRef(schema, RULES) {
      if (typeof schema == "boolean")
        return !schema;
      for (const key3 in schema)
        if (key3 !== "$ref" && RULES.all[key3])
          return true;
      return false;
    }
    exports.schemaHasRulesButRef = schemaHasRulesButRef;
    function schemaRefOrVal({ topSchemaRef, schemaPath }, schema, keyword, $data) {
      if (!$data) {
        if (typeof schema == "number" || typeof schema == "boolean")
          return schema;
        if (typeof schema == "string")
          return (0, codegen_1._)`${schema}`;
      }
      return (0, codegen_1._)`${topSchemaRef}${schemaPath}${(0, codegen_1.getProperty)(keyword)}`;
    }
    exports.schemaRefOrVal = schemaRefOrVal;
    function unescapeFragment(str) {
      return unescapeJsonPointer(decodeURIComponent(str));
    }
    exports.unescapeFragment = unescapeFragment;
    function escapeFragment(str) {
      return encodeURIComponent(escapeJsonPointer(str));
    }
    exports.escapeFragment = escapeFragment;
    function escapeJsonPointer(str) {
      if (typeof str == "number")
        return `${str}`;
      return str.replace(/~/g, "~0").replace(/\//g, "~1");
    }
    exports.escapeJsonPointer = escapeJsonPointer;
    function unescapeJsonPointer(str) {
      return str.replace(/~1/g, "/").replace(/~0/g, "~");
    }
    exports.unescapeJsonPointer = unescapeJsonPointer;
    function eachItem(xs, f) {
      if (Array.isArray(xs)) {
        for (const x of xs)
          f(x);
      } else {
        f(xs);
      }
    }
    exports.eachItem = eachItem;
    function makeMergeEvaluated({ mergeNames, mergeToName, mergeValues, resultToName }) {
      return (gen, from, to, toName) => {
        const res = to === void 0 ? from : to instanceof codegen_1.Name ? (from instanceof codegen_1.Name ? mergeNames(gen, from, to) : mergeToName(gen, from, to), to) : from instanceof codegen_1.Name ? (mergeToName(gen, to, from), from) : mergeValues(from, to);
        return toName === codegen_1.Name && !(res instanceof codegen_1.Name) ? resultToName(gen, res) : res;
      };
    }
    exports.mergeEvaluated = {
      props: makeMergeEvaluated({
        mergeNames: (gen, from, to) => gen.if((0, codegen_1._)`${to} !== true && ${from} !== undefined`, () => {
          gen.if((0, codegen_1._)`${from} === true`, () => gen.assign(to, true), () => gen.assign(to, (0, codegen_1._)`${to} || {}`).code((0, codegen_1._)`Object.assign(${to}, ${from})`));
        }),
        mergeToName: (gen, from, to) => gen.if((0, codegen_1._)`${to} !== true`, () => {
          if (from === true) {
            gen.assign(to, true);
          } else {
            gen.assign(to, (0, codegen_1._)`${to} || {}`);
            setEvaluated(gen, to, from);
          }
        }),
        mergeValues: (from, to) => from === true ? true : { ...from, ...to },
        resultToName: evaluatedPropsToName
      }),
      items: makeMergeEvaluated({
        mergeNames: (gen, from, to) => gen.if((0, codegen_1._)`${to} !== true && ${from} !== undefined`, () => gen.assign(to, (0, codegen_1._)`${from} === true ? true : ${to} > ${from} ? ${to} : ${from}`)),
        mergeToName: (gen, from, to) => gen.if((0, codegen_1._)`${to} !== true`, () => gen.assign(to, from === true ? true : (0, codegen_1._)`${to} > ${from} ? ${to} : ${from}`)),
        mergeValues: (from, to) => from === true ? true : Math.max(from, to),
        resultToName: (gen, items) => gen.var("items", items)
      })
    };
    function evaluatedPropsToName(gen, ps) {
      if (ps === true)
        return gen.var("props", true);
      const props = gen.var("props", (0, codegen_1._)`{}`);
      if (ps !== void 0)
        setEvaluated(gen, props, ps);
      return props;
    }
    exports.evaluatedPropsToName = evaluatedPropsToName;
    function setEvaluated(gen, props, ps) {
      Object.keys(ps).forEach((p) => gen.assign((0, codegen_1._)`${props}${(0, codegen_1.getProperty)(p)}`, true));
    }
    exports.setEvaluated = setEvaluated;
    var snippets = {};
    function useFunc(gen, f) {
      return gen.scopeValue("func", {
        ref: f,
        code: snippets[f.code] || (snippets[f.code] = new code_1._Code(f.code))
      });
    }
    exports.useFunc = useFunc;
    var Type;
    (function(Type2) {
      Type2[Type2["Num"] = 0] = "Num";
      Type2[Type2["Str"] = 1] = "Str";
    })(Type || (exports.Type = Type = {}));
    function getErrorPath(dataProp, dataPropType, jsPropertySyntax) {
      if (dataProp instanceof codegen_1.Name) {
        const isNumber = dataPropType === Type.Num;
        return jsPropertySyntax ? isNumber ? (0, codegen_1._)`"[" + ${dataProp} + "]"` : (0, codegen_1._)`"['" + ${dataProp} + "']"` : isNumber ? (0, codegen_1._)`"/" + ${dataProp}` : (0, codegen_1._)`"/" + ${dataProp}.replace(/~/g, "~0").replace(/\\//g, "~1")`;
      }
      return jsPropertySyntax ? (0, codegen_1.getProperty)(dataProp).toString() : "/" + escapeJsonPointer(dataProp);
    }
    exports.getErrorPath = getErrorPath;
    function checkStrictMode(it, msg, mode = it.opts.strictSchema) {
      if (!mode)
        return;
      msg = `strict mode: ${msg}`;
      if (mode === true)
        throw new Error(msg);
      it.self.logger.warn(msg);
    }
    exports.checkStrictMode = checkStrictMode;
  }
});

// node_modules/ajv/dist/compile/names.js
var require_names = __commonJS({
  "node_modules/ajv/dist/compile/names.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var names = {
      // validation function arguments
      data: new codegen_1.Name("data"),
      // data passed to validation function
      // args passed from referencing schema
      valCxt: new codegen_1.Name("valCxt"),
      // validation/data context - should not be used directly, it is destructured to the names below
      instancePath: new codegen_1.Name("instancePath"),
      parentData: new codegen_1.Name("parentData"),
      parentDataProperty: new codegen_1.Name("parentDataProperty"),
      rootData: new codegen_1.Name("rootData"),
      // root data - same as the data passed to the first/top validation function
      dynamicAnchors: new codegen_1.Name("dynamicAnchors"),
      // used to support recursiveRef and dynamicRef
      // function scoped variables
      vErrors: new codegen_1.Name("vErrors"),
      // null or array of validation errors
      errors: new codegen_1.Name("errors"),
      // counter of validation errors
      this: new codegen_1.Name("this"),
      // "globals"
      self: new codegen_1.Name("self"),
      scope: new codegen_1.Name("scope"),
      // JTD serialize/parse name for JSON string and position
      json: new codegen_1.Name("json"),
      jsonPos: new codegen_1.Name("jsonPos"),
      jsonLen: new codegen_1.Name("jsonLen"),
      jsonPart: new codegen_1.Name("jsonPart")
    };
    exports.default = names;
  }
});

// node_modules/ajv/dist/compile/errors.js
var require_errors = __commonJS({
  "node_modules/ajv/dist/compile/errors.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.extendErrors = exports.resetErrorsCount = exports.reportExtraError = exports.reportError = exports.keyword$DataError = exports.keywordError = void 0;
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var names_1 = require_names();
    exports.keywordError = {
      message: ({ keyword }) => (0, codegen_1.str)`must pass "${keyword}" keyword validation`
    };
    exports.keyword$DataError = {
      message: ({ keyword, schemaType }) => schemaType ? (0, codegen_1.str)`"${keyword}" keyword must be ${schemaType} ($data)` : (0, codegen_1.str)`"${keyword}" keyword is invalid ($data)`
    };
    function reportError(cxt, error2 = exports.keywordError, errorPaths, overrideAllErrors) {
      const { it } = cxt;
      const { gen, compositeRule, allErrors } = it;
      const errObj = errorObjectCode(cxt, error2, errorPaths);
      if (overrideAllErrors !== null && overrideAllErrors !== void 0 ? overrideAllErrors : compositeRule || allErrors) {
        addError(gen, errObj);
      } else {
        returnErrors(it, (0, codegen_1._)`[${errObj}]`);
      }
    }
    exports.reportError = reportError;
    function reportExtraError(cxt, error2 = exports.keywordError, errorPaths) {
      const { it } = cxt;
      const { gen, compositeRule, allErrors } = it;
      const errObj = errorObjectCode(cxt, error2, errorPaths);
      addError(gen, errObj);
      if (!(compositeRule || allErrors)) {
        returnErrors(it, names_1.default.vErrors);
      }
    }
    exports.reportExtraError = reportExtraError;
    function resetErrorsCount(gen, errsCount) {
      gen.assign(names_1.default.errors, errsCount);
      gen.if((0, codegen_1._)`${names_1.default.vErrors} !== null`, () => gen.if(errsCount, () => gen.assign((0, codegen_1._)`${names_1.default.vErrors}.length`, errsCount), () => gen.assign(names_1.default.vErrors, null)));
    }
    exports.resetErrorsCount = resetErrorsCount;
    function extendErrors({ gen, keyword, schemaValue, data, errsCount, it }) {
      if (errsCount === void 0)
        throw new Error("ajv implementation error");
      const err = gen.name("err");
      gen.forRange("i", errsCount, names_1.default.errors, (i) => {
        gen.const(err, (0, codegen_1._)`${names_1.default.vErrors}[${i}]`);
        gen.if((0, codegen_1._)`${err}.instancePath === undefined`, () => gen.assign((0, codegen_1._)`${err}.instancePath`, (0, codegen_1.strConcat)(names_1.default.instancePath, it.errorPath)));
        gen.assign((0, codegen_1._)`${err}.schemaPath`, (0, codegen_1.str)`${it.errSchemaPath}/${keyword}`);
        if (it.opts.verbose) {
          gen.assign((0, codegen_1._)`${err}.schema`, schemaValue);
          gen.assign((0, codegen_1._)`${err}.data`, data);
        }
      });
    }
    exports.extendErrors = extendErrors;
    function addError(gen, errObj) {
      const err = gen.const("err", errObj);
      gen.if((0, codegen_1._)`${names_1.default.vErrors} === null`, () => gen.assign(names_1.default.vErrors, (0, codegen_1._)`[${err}]`), (0, codegen_1._)`${names_1.default.vErrors}.push(${err})`);
      gen.code((0, codegen_1._)`${names_1.default.errors}++`);
    }
    function returnErrors(it, errs) {
      const { gen, validateName, schemaEnv } = it;
      if (schemaEnv.$async) {
        gen.throw((0, codegen_1._)`new ${it.ValidationError}(${errs})`);
      } else {
        gen.assign((0, codegen_1._)`${validateName}.errors`, errs);
        gen.return(false);
      }
    }
    var E = {
      keyword: new codegen_1.Name("keyword"),
      schemaPath: new codegen_1.Name("schemaPath"),
      // also used in JTD errors
      params: new codegen_1.Name("params"),
      propertyName: new codegen_1.Name("propertyName"),
      message: new codegen_1.Name("message"),
      schema: new codegen_1.Name("schema"),
      parentSchema: new codegen_1.Name("parentSchema")
    };
    function errorObjectCode(cxt, error2, errorPaths) {
      const { createErrors } = cxt.it;
      if (createErrors === false)
        return (0, codegen_1._)`{}`;
      return errorObject(cxt, error2, errorPaths);
    }
    function errorObject(cxt, error2, errorPaths = {}) {
      const { gen, it } = cxt;
      const keyValues = [
        errorInstancePath(it, errorPaths),
        errorSchemaPath(cxt, errorPaths)
      ];
      extraErrorProps(cxt, error2, keyValues);
      return gen.object(...keyValues);
    }
    function errorInstancePath({ errorPath }, { instancePath }) {
      const instPath = instancePath ? (0, codegen_1.str)`${errorPath}${(0, util_1.getErrorPath)(instancePath, util_1.Type.Str)}` : errorPath;
      return [names_1.default.instancePath, (0, codegen_1.strConcat)(names_1.default.instancePath, instPath)];
    }
    function errorSchemaPath({ keyword, it: { errSchemaPath } }, { schemaPath, parentSchema }) {
      let schPath = parentSchema ? errSchemaPath : (0, codegen_1.str)`${errSchemaPath}/${keyword}`;
      if (schemaPath) {
        schPath = (0, codegen_1.str)`${schPath}${(0, util_1.getErrorPath)(schemaPath, util_1.Type.Str)}`;
      }
      return [E.schemaPath, schPath];
    }
    function extraErrorProps(cxt, { params, message }, keyValues) {
      const { keyword, data, schemaValue, it } = cxt;
      const { opts, propertyName, topSchemaRef, schemaPath } = it;
      keyValues.push([E.keyword, keyword], [E.params, typeof params == "function" ? params(cxt) : params || (0, codegen_1._)`{}`]);
      if (opts.messages) {
        keyValues.push([E.message, typeof message == "function" ? message(cxt) : message]);
      }
      if (opts.verbose) {
        keyValues.push([E.schema, schemaValue], [E.parentSchema, (0, codegen_1._)`${topSchemaRef}${schemaPath}`], [names_1.default.data, data]);
      }
      if (propertyName)
        keyValues.push([E.propertyName, propertyName]);
    }
  }
});

// node_modules/ajv/dist/compile/validate/boolSchema.js
var require_boolSchema = __commonJS({
  "node_modules/ajv/dist/compile/validate/boolSchema.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.boolOrEmptySchema = exports.topBoolOrEmptySchema = void 0;
    var errors_1 = require_errors();
    var codegen_1 = require_codegen();
    var names_1 = require_names();
    var boolError = {
      message: "boolean schema is false"
    };
    function topBoolOrEmptySchema(it) {
      const { gen, schema, validateName } = it;
      if (schema === false) {
        falseSchemaError(it, false);
      } else if (typeof schema == "object" && schema.$async === true) {
        gen.return(names_1.default.data);
      } else {
        gen.assign((0, codegen_1._)`${validateName}.errors`, null);
        gen.return(true);
      }
    }
    exports.topBoolOrEmptySchema = topBoolOrEmptySchema;
    function boolOrEmptySchema(it, valid) {
      const { gen, schema } = it;
      if (schema === false) {
        gen.var(valid, false);
        falseSchemaError(it);
      } else {
        gen.var(valid, true);
      }
    }
    exports.boolOrEmptySchema = boolOrEmptySchema;
    function falseSchemaError(it, overrideAllErrors) {
      const { gen, data } = it;
      const cxt = {
        gen,
        keyword: "false schema",
        data,
        schema: false,
        schemaCode: false,
        schemaValue: false,
        params: {},
        it
      };
      (0, errors_1.reportError)(cxt, boolError, void 0, overrideAllErrors);
    }
  }
});

// node_modules/ajv/dist/compile/rules.js
var require_rules = __commonJS({
  "node_modules/ajv/dist/compile/rules.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.getRules = exports.isJSONType = void 0;
    var _jsonTypes = ["string", "number", "integer", "boolean", "null", "object", "array"];
    var jsonTypes = new Set(_jsonTypes);
    function isJSONType(x) {
      return typeof x == "string" && jsonTypes.has(x);
    }
    exports.isJSONType = isJSONType;
    function getRules() {
      const groups2 = {
        number: { type: "number", rules: [] },
        string: { type: "string", rules: [] },
        array: { type: "array", rules: [] },
        object: { type: "object", rules: [] }
      };
      return {
        types: { ...groups2, integer: true, boolean: true, null: true },
        rules: [{ rules: [] }, groups2.number, groups2.string, groups2.array, groups2.object],
        post: { rules: [] },
        all: {},
        keywords: {}
      };
    }
    exports.getRules = getRules;
  }
});

// node_modules/ajv/dist/compile/validate/applicability.js
var require_applicability = __commonJS({
  "node_modules/ajv/dist/compile/validate/applicability.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.shouldUseRule = exports.shouldUseGroup = exports.schemaHasRulesForType = void 0;
    function schemaHasRulesForType({ schema, self }, type) {
      const group = self.RULES.types[type];
      return group && group !== true && shouldUseGroup(schema, group);
    }
    exports.schemaHasRulesForType = schemaHasRulesForType;
    function shouldUseGroup(schema, group) {
      return group.rules.some((rule) => shouldUseRule(schema, rule));
    }
    exports.shouldUseGroup = shouldUseGroup;
    function shouldUseRule(schema, rule) {
      var _a;
      return schema[rule.keyword] !== void 0 || ((_a = rule.definition.implements) === null || _a === void 0 ? void 0 : _a.some((kwd) => schema[kwd] !== void 0));
    }
    exports.shouldUseRule = shouldUseRule;
  }
});

// node_modules/ajv/dist/compile/validate/dataType.js
var require_dataType = __commonJS({
  "node_modules/ajv/dist/compile/validate/dataType.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.reportTypeError = exports.checkDataTypes = exports.checkDataType = exports.coerceAndCheckDataType = exports.getJSONTypes = exports.getSchemaTypes = exports.DataType = void 0;
    var rules_1 = require_rules();
    var applicability_1 = require_applicability();
    var errors_1 = require_errors();
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var DataType;
    (function(DataType2) {
      DataType2[DataType2["Correct"] = 0] = "Correct";
      DataType2[DataType2["Wrong"] = 1] = "Wrong";
    })(DataType || (exports.DataType = DataType = {}));
    function getSchemaTypes(schema) {
      const types = getJSONTypes(schema.type);
      const hasNull = types.includes("null");
      if (hasNull) {
        if (schema.nullable === false)
          throw new Error("type: null contradicts nullable: false");
      } else {
        if (!types.length && schema.nullable !== void 0) {
          throw new Error('"nullable" cannot be used without "type"');
        }
        if (schema.nullable === true)
          types.push("null");
      }
      return types;
    }
    exports.getSchemaTypes = getSchemaTypes;
    function getJSONTypes(ts) {
      const types = Array.isArray(ts) ? ts : ts ? [ts] : [];
      if (types.every(rules_1.isJSONType))
        return types;
      throw new Error("type must be JSONType or JSONType[]: " + types.join(","));
    }
    exports.getJSONTypes = getJSONTypes;
    function coerceAndCheckDataType(it, types) {
      const { gen, data, opts } = it;
      const coerceTo = coerceToTypes(types, opts.coerceTypes);
      const checkTypes = types.length > 0 && !(coerceTo.length === 0 && types.length === 1 && (0, applicability_1.schemaHasRulesForType)(it, types[0]));
      if (checkTypes) {
        const wrongType = checkDataTypes(types, data, opts.strictNumbers, DataType.Wrong);
        gen.if(wrongType, () => {
          if (coerceTo.length)
            coerceData(it, types, coerceTo);
          else
            reportTypeError(it);
        });
      }
      return checkTypes;
    }
    exports.coerceAndCheckDataType = coerceAndCheckDataType;
    var COERCIBLE = /* @__PURE__ */ new Set(["string", "number", "integer", "boolean", "null"]);
    function coerceToTypes(types, coerceTypes) {
      return coerceTypes ? types.filter((t) => COERCIBLE.has(t) || coerceTypes === "array" && t === "array") : [];
    }
    function coerceData(it, types, coerceTo) {
      const { gen, data, opts } = it;
      const dataType = gen.let("dataType", (0, codegen_1._)`typeof ${data}`);
      const coerced = gen.let("coerced", (0, codegen_1._)`undefined`);
      if (opts.coerceTypes === "array") {
        gen.if((0, codegen_1._)`${dataType} == 'object' && Array.isArray(${data}) && ${data}.length == 1`, () => gen.assign(data, (0, codegen_1._)`${data}[0]`).assign(dataType, (0, codegen_1._)`typeof ${data}`).if(checkDataTypes(types, data, opts.strictNumbers), () => gen.assign(coerced, data)));
      }
      gen.if((0, codegen_1._)`${coerced} !== undefined`);
      for (const t of coerceTo) {
        if (COERCIBLE.has(t) || t === "array" && opts.coerceTypes === "array") {
          coerceSpecificType(t);
        }
      }
      gen.else();
      reportTypeError(it);
      gen.endIf();
      gen.if((0, codegen_1._)`${coerced} !== undefined`, () => {
        gen.assign(data, coerced);
        assignParentData(it, coerced);
      });
      function coerceSpecificType(t) {
        switch (t) {
          case "string":
            gen.elseIf((0, codegen_1._)`${dataType} == "number" || ${dataType} == "boolean"`).assign(coerced, (0, codegen_1._)`"" + ${data}`).elseIf((0, codegen_1._)`${data} === null`).assign(coerced, (0, codegen_1._)`""`);
            return;
          case "number":
            gen.elseIf((0, codegen_1._)`${dataType} == "boolean" || ${data} === null
              || (${dataType} == "string" && ${data} && ${data} == +${data})`).assign(coerced, (0, codegen_1._)`+${data}`);
            return;
          case "integer":
            gen.elseIf((0, codegen_1._)`${dataType} === "boolean" || ${data} === null
              || (${dataType} === "string" && ${data} && ${data} == +${data} && !(${data} % 1))`).assign(coerced, (0, codegen_1._)`+${data}`);
            return;
          case "boolean":
            gen.elseIf((0, codegen_1._)`${data} === "false" || ${data} === 0 || ${data} === null`).assign(coerced, false).elseIf((0, codegen_1._)`${data} === "true" || ${data} === 1`).assign(coerced, true);
            return;
          case "null":
            gen.elseIf((0, codegen_1._)`${data} === "" || ${data} === 0 || ${data} === false`);
            gen.assign(coerced, null);
            return;
          case "array":
            gen.elseIf((0, codegen_1._)`${dataType} === "string" || ${dataType} === "number"
              || ${dataType} === "boolean" || ${data} === null`).assign(coerced, (0, codegen_1._)`[${data}]`);
        }
      }
    }
    function assignParentData({ gen, parentData, parentDataProperty }, expr) {
      gen.if((0, codegen_1._)`${parentData} !== undefined`, () => gen.assign((0, codegen_1._)`${parentData}[${parentDataProperty}]`, expr));
    }
    function checkDataType(dataType, data, strictNums, correct = DataType.Correct) {
      const EQ = correct === DataType.Correct ? codegen_1.operators.EQ : codegen_1.operators.NEQ;
      let cond;
      switch (dataType) {
        case "null":
          return (0, codegen_1._)`${data} ${EQ} null`;
        case "array":
          cond = (0, codegen_1._)`Array.isArray(${data})`;
          break;
        case "object":
          cond = (0, codegen_1._)`${data} && typeof ${data} == "object" && !Array.isArray(${data})`;
          break;
        case "integer":
          cond = numCond((0, codegen_1._)`!(${data} % 1) && !isNaN(${data})`);
          break;
        case "number":
          cond = numCond();
          break;
        default:
          return (0, codegen_1._)`typeof ${data} ${EQ} ${dataType}`;
      }
      return correct === DataType.Correct ? cond : (0, codegen_1.not)(cond);
      function numCond(_cond = codegen_1.nil) {
        return (0, codegen_1.and)((0, codegen_1._)`typeof ${data} == "number"`, _cond, strictNums ? (0, codegen_1._)`isFinite(${data})` : codegen_1.nil);
      }
    }
    exports.checkDataType = checkDataType;
    function checkDataTypes(dataTypes, data, strictNums, correct) {
      if (dataTypes.length === 1) {
        return checkDataType(dataTypes[0], data, strictNums, correct);
      }
      let cond;
      const types = (0, util_1.toHash)(dataTypes);
      if (types.array && types.object) {
        const notObj = (0, codegen_1._)`typeof ${data} != "object"`;
        cond = types.null ? notObj : (0, codegen_1._)`!${data} || ${notObj}`;
        delete types.null;
        delete types.array;
        delete types.object;
      } else {
        cond = codegen_1.nil;
      }
      if (types.number)
        delete types.integer;
      for (const t in types)
        cond = (0, codegen_1.and)(cond, checkDataType(t, data, strictNums, correct));
      return cond;
    }
    exports.checkDataTypes = checkDataTypes;
    var typeError = {
      message: ({ schema }) => `must be ${schema}`,
      params: ({ schema, schemaValue }) => typeof schema == "string" ? (0, codegen_1._)`{type: ${schema}}` : (0, codegen_1._)`{type: ${schemaValue}}`
    };
    function reportTypeError(it) {
      const cxt = getTypeErrorContext(it);
      (0, errors_1.reportError)(cxt, typeError);
    }
    exports.reportTypeError = reportTypeError;
    function getTypeErrorContext(it) {
      const { gen, data, schema } = it;
      const schemaCode = (0, util_1.schemaRefOrVal)(it, schema, "type");
      return {
        gen,
        keyword: "type",
        data,
        schema: schema.type,
        schemaCode,
        schemaValue: schemaCode,
        parentSchema: schema,
        params: {},
        it
      };
    }
  }
});

// node_modules/ajv/dist/compile/validate/defaults.js
var require_defaults = __commonJS({
  "node_modules/ajv/dist/compile/validate/defaults.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.assignDefaults = void 0;
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    function assignDefaults(it, ty) {
      const { properties, items } = it.schema;
      if (ty === "object" && properties) {
        for (const key3 in properties) {
          assignDefault(it, key3, properties[key3].default);
        }
      } else if (ty === "array" && Array.isArray(items)) {
        items.forEach((sch, i) => assignDefault(it, i, sch.default));
      }
    }
    exports.assignDefaults = assignDefaults;
    function assignDefault(it, prop, defaultValue) {
      const { gen, compositeRule, data, opts } = it;
      if (defaultValue === void 0)
        return;
      const childData = (0, codegen_1._)`${data}${(0, codegen_1.getProperty)(prop)}`;
      if (compositeRule) {
        (0, util_1.checkStrictMode)(it, `default is ignored for: ${childData}`);
        return;
      }
      let condition = (0, codegen_1._)`${childData} === undefined`;
      if (opts.useDefaults === "empty") {
        condition = (0, codegen_1._)`${condition} || ${childData} === null || ${childData} === ""`;
      }
      gen.if(condition, (0, codegen_1._)`${childData} = ${(0, codegen_1.stringify)(defaultValue)}`);
    }
  }
});

// node_modules/ajv/dist/vocabularies/code.js
var require_code2 = __commonJS({
  "node_modules/ajv/dist/vocabularies/code.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.validateUnion = exports.validateArray = exports.usePattern = exports.callValidateCode = exports.schemaProperties = exports.allSchemaProperties = exports.noPropertyInData = exports.propertyInData = exports.isOwnProperty = exports.hasPropFunc = exports.reportMissingProp = exports.checkMissingProp = exports.checkReportMissingProp = void 0;
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var names_1 = require_names();
    var util_2 = require_util();
    function checkReportMissingProp(cxt, prop) {
      const { gen, data, it } = cxt;
      gen.if(noPropertyInData(gen, data, prop, it.opts.ownProperties), () => {
        cxt.setParams({ missingProperty: (0, codegen_1._)`${prop}` }, true);
        cxt.error();
      });
    }
    exports.checkReportMissingProp = checkReportMissingProp;
    function checkMissingProp({ gen, data, it: { opts } }, properties, missing) {
      return (0, codegen_1.or)(...properties.map((prop) => (0, codegen_1.and)(noPropertyInData(gen, data, prop, opts.ownProperties), (0, codegen_1._)`${missing} = ${prop}`)));
    }
    exports.checkMissingProp = checkMissingProp;
    function reportMissingProp(cxt, missing) {
      cxt.setParams({ missingProperty: missing }, true);
      cxt.error();
    }
    exports.reportMissingProp = reportMissingProp;
    function hasPropFunc(gen) {
      return gen.scopeValue("func", {
        // eslint-disable-next-line @typescript-eslint/unbound-method
        ref: Object.prototype.hasOwnProperty,
        code: (0, codegen_1._)`Object.prototype.hasOwnProperty`
      });
    }
    exports.hasPropFunc = hasPropFunc;
    function isOwnProperty(gen, data, property) {
      return (0, codegen_1._)`${hasPropFunc(gen)}.call(${data}, ${property})`;
    }
    exports.isOwnProperty = isOwnProperty;
    function propertyInData(gen, data, property, ownProperties) {
      const cond = (0, codegen_1._)`${data}${(0, codegen_1.getProperty)(property)} !== undefined`;
      return ownProperties ? (0, codegen_1._)`${cond} && ${isOwnProperty(gen, data, property)}` : cond;
    }
    exports.propertyInData = propertyInData;
    function noPropertyInData(gen, data, property, ownProperties) {
      const cond = (0, codegen_1._)`${data}${(0, codegen_1.getProperty)(property)} === undefined`;
      return ownProperties ? (0, codegen_1.or)(cond, (0, codegen_1.not)(isOwnProperty(gen, data, property))) : cond;
    }
    exports.noPropertyInData = noPropertyInData;
    function allSchemaProperties(schemaMap) {
      return schemaMap ? Object.keys(schemaMap).filter((p) => p !== "__proto__") : [];
    }
    exports.allSchemaProperties = allSchemaProperties;
    function schemaProperties(it, schemaMap) {
      return allSchemaProperties(schemaMap).filter((p) => !(0, util_1.alwaysValidSchema)(it, schemaMap[p]));
    }
    exports.schemaProperties = schemaProperties;
    function callValidateCode({ schemaCode, data, it: { gen, topSchemaRef, schemaPath, errorPath }, it }, func, context, passSchema) {
      const dataAndSchema = passSchema ? (0, codegen_1._)`${schemaCode}, ${data}, ${topSchemaRef}${schemaPath}` : data;
      const valCxt = [
        [names_1.default.instancePath, (0, codegen_1.strConcat)(names_1.default.instancePath, errorPath)],
        [names_1.default.parentData, it.parentData],
        [names_1.default.parentDataProperty, it.parentDataProperty],
        [names_1.default.rootData, names_1.default.rootData]
      ];
      if (it.opts.dynamicRef)
        valCxt.push([names_1.default.dynamicAnchors, names_1.default.dynamicAnchors]);
      const args = (0, codegen_1._)`${dataAndSchema}, ${gen.object(...valCxt)}`;
      return context !== codegen_1.nil ? (0, codegen_1._)`${func}.call(${context}, ${args})` : (0, codegen_1._)`${func}(${args})`;
    }
    exports.callValidateCode = callValidateCode;
    var newRegExp = (0, codegen_1._)`new RegExp`;
    function usePattern({ gen, it: { opts } }, pattern) {
      const u = opts.unicodeRegExp ? "u" : "";
      const { regExp } = opts.code;
      const rx = regExp(pattern, u);
      return gen.scopeValue("pattern", {
        key: rx.toString(),
        ref: rx,
        code: (0, codegen_1._)`${regExp.code === "new RegExp" ? newRegExp : (0, util_2.useFunc)(gen, regExp)}(${pattern}, ${u})`
      });
    }
    exports.usePattern = usePattern;
    function validateArray(cxt) {
      const { gen, data, keyword, it } = cxt;
      const valid = gen.name("valid");
      if (it.allErrors) {
        const validArr = gen.let("valid", true);
        validateItems(() => gen.assign(validArr, false));
        return validArr;
      }
      gen.var(valid, true);
      validateItems(() => gen.break());
      return valid;
      function validateItems(notValid) {
        const len = gen.const("len", (0, codegen_1._)`${data}.length`);
        gen.forRange("i", 0, len, (i) => {
          cxt.subschema({
            keyword,
            dataProp: i,
            dataPropType: util_1.Type.Num
          }, valid);
          gen.if((0, codegen_1.not)(valid), notValid);
        });
      }
    }
    exports.validateArray = validateArray;
    function validateUnion(cxt) {
      const { gen, schema, keyword, it } = cxt;
      if (!Array.isArray(schema))
        throw new Error("ajv implementation error");
      const alwaysValid = schema.some((sch) => (0, util_1.alwaysValidSchema)(it, sch));
      if (alwaysValid && !it.opts.unevaluated)
        return;
      const valid = gen.let("valid", false);
      const schValid = gen.name("_valid");
      gen.block(() => schema.forEach((_sch, i) => {
        const schCxt = cxt.subschema({
          keyword,
          schemaProp: i,
          compositeRule: true
        }, schValid);
        gen.assign(valid, (0, codegen_1._)`${valid} || ${schValid}`);
        const merged = cxt.mergeValidEvaluated(schCxt, schValid);
        if (!merged)
          gen.if((0, codegen_1.not)(valid));
      }));
      cxt.result(valid, () => cxt.reset(), () => cxt.error(true));
    }
    exports.validateUnion = validateUnion;
  }
});

// node_modules/ajv/dist/compile/validate/keyword.js
var require_keyword = __commonJS({
  "node_modules/ajv/dist/compile/validate/keyword.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.validateKeywordUsage = exports.validSchemaType = exports.funcKeywordCode = exports.macroKeywordCode = void 0;
    var codegen_1 = require_codegen();
    var names_1 = require_names();
    var code_1 = require_code2();
    var errors_1 = require_errors();
    function macroKeywordCode(cxt, def) {
      const { gen, keyword, schema, parentSchema, it } = cxt;
      const macroSchema = def.macro.call(it.self, schema, parentSchema, it);
      const schemaRef = useKeyword(gen, keyword, macroSchema);
      if (it.opts.validateSchema !== false)
        it.self.validateSchema(macroSchema, true);
      const valid = gen.name("valid");
      cxt.subschema({
        schema: macroSchema,
        schemaPath: codegen_1.nil,
        errSchemaPath: `${it.errSchemaPath}/${keyword}`,
        topSchemaRef: schemaRef,
        compositeRule: true
      }, valid);
      cxt.pass(valid, () => cxt.error(true));
    }
    exports.macroKeywordCode = macroKeywordCode;
    function funcKeywordCode(cxt, def) {
      var _a;
      const { gen, keyword, schema, parentSchema, $data, it } = cxt;
      checkAsyncKeyword(it, def);
      const validate2 = !$data && def.compile ? def.compile.call(it.self, schema, parentSchema, it) : def.validate;
      const validateRef = useKeyword(gen, keyword, validate2);
      const valid = gen.let("valid");
      cxt.block$data(valid, validateKeyword);
      cxt.ok((_a = def.valid) !== null && _a !== void 0 ? _a : valid);
      function validateKeyword() {
        if (def.errors === false) {
          assignValid();
          if (def.modifying)
            modifyData(cxt);
          reportErrs(() => cxt.error());
        } else {
          const ruleErrs = def.async ? validateAsync() : validateSync();
          if (def.modifying)
            modifyData(cxt);
          reportErrs(() => addErrs(cxt, ruleErrs));
        }
      }
      function validateAsync() {
        const ruleErrs = gen.let("ruleErrs", null);
        gen.try(() => assignValid((0, codegen_1._)`await `), (e) => gen.assign(valid, false).if((0, codegen_1._)`${e} instanceof ${it.ValidationError}`, () => gen.assign(ruleErrs, (0, codegen_1._)`${e}.errors`), () => gen.throw(e)));
        return ruleErrs;
      }
      function validateSync() {
        const validateErrs = (0, codegen_1._)`${validateRef}.errors`;
        gen.assign(validateErrs, null);
        assignValid(codegen_1.nil);
        return validateErrs;
      }
      function assignValid(_await = def.async ? (0, codegen_1._)`await ` : codegen_1.nil) {
        const passCxt = it.opts.passContext ? names_1.default.this : names_1.default.self;
        const passSchema = !("compile" in def && !$data || def.schema === false);
        gen.assign(valid, (0, codegen_1._)`${_await}${(0, code_1.callValidateCode)(cxt, validateRef, passCxt, passSchema)}`, def.modifying);
      }
      function reportErrs(errors) {
        var _a2;
        gen.if((0, codegen_1.not)((_a2 = def.valid) !== null && _a2 !== void 0 ? _a2 : valid), errors);
      }
    }
    exports.funcKeywordCode = funcKeywordCode;
    function modifyData(cxt) {
      const { gen, data, it } = cxt;
      gen.if(it.parentData, () => gen.assign(data, (0, codegen_1._)`${it.parentData}[${it.parentDataProperty}]`));
    }
    function addErrs(cxt, errs) {
      const { gen } = cxt;
      gen.if((0, codegen_1._)`Array.isArray(${errs})`, () => {
        gen.assign(names_1.default.vErrors, (0, codegen_1._)`${names_1.default.vErrors} === null ? ${errs} : ${names_1.default.vErrors}.concat(${errs})`).assign(names_1.default.errors, (0, codegen_1._)`${names_1.default.vErrors}.length`);
        (0, errors_1.extendErrors)(cxt);
      }, () => cxt.error());
    }
    function checkAsyncKeyword({ schemaEnv }, def) {
      if (def.async && !schemaEnv.$async)
        throw new Error("async keyword in sync schema");
    }
    function useKeyword(gen, keyword, result) {
      if (result === void 0)
        throw new Error(`keyword "${keyword}" failed to compile`);
      return gen.scopeValue("keyword", typeof result == "function" ? { ref: result } : { ref: result, code: (0, codegen_1.stringify)(result) });
    }
    function validSchemaType(schema, schemaType, allowUndefined = false) {
      return !schemaType.length || schemaType.some((st) => st === "array" ? Array.isArray(schema) : st === "object" ? schema && typeof schema == "object" && !Array.isArray(schema) : typeof schema == st || allowUndefined && typeof schema == "undefined");
    }
    exports.validSchemaType = validSchemaType;
    function validateKeywordUsage({ schema, opts, self, errSchemaPath }, def, keyword) {
      if (Array.isArray(def.keyword) ? !def.keyword.includes(keyword) : def.keyword !== keyword) {
        throw new Error("ajv implementation error");
      }
      const deps = def.dependencies;
      if (deps === null || deps === void 0 ? void 0 : deps.some((kwd) => !Object.prototype.hasOwnProperty.call(schema, kwd))) {
        throw new Error(`parent schema must have dependencies of ${keyword}: ${deps.join(",")}`);
      }
      if (def.validateSchema) {
        const valid = def.validateSchema(schema[keyword]);
        if (!valid) {
          const msg = `keyword "${keyword}" value is invalid at path "${errSchemaPath}": ` + self.errorsText(def.validateSchema.errors);
          if (opts.validateSchema === "log")
            self.logger.error(msg);
          else
            throw new Error(msg);
        }
      }
    }
    exports.validateKeywordUsage = validateKeywordUsage;
  }
});

// node_modules/ajv/dist/compile/validate/subschema.js
var require_subschema = __commonJS({
  "node_modules/ajv/dist/compile/validate/subschema.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.extendSubschemaMode = exports.extendSubschemaData = exports.getSubschema = void 0;
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    function getSubschema(it, { keyword, schemaProp, schema, schemaPath, errSchemaPath, topSchemaRef }) {
      if (keyword !== void 0 && schema !== void 0) {
        throw new Error('both "keyword" and "schema" passed, only one allowed');
      }
      if (keyword !== void 0) {
        const sch = it.schema[keyword];
        return schemaProp === void 0 ? {
          schema: sch,
          schemaPath: (0, codegen_1._)`${it.schemaPath}${(0, codegen_1.getProperty)(keyword)}`,
          errSchemaPath: `${it.errSchemaPath}/${keyword}`
        } : {
          schema: sch[schemaProp],
          schemaPath: (0, codegen_1._)`${it.schemaPath}${(0, codegen_1.getProperty)(keyword)}${(0, codegen_1.getProperty)(schemaProp)}`,
          errSchemaPath: `${it.errSchemaPath}/${keyword}/${(0, util_1.escapeFragment)(schemaProp)}`
        };
      }
      if (schema !== void 0) {
        if (schemaPath === void 0 || errSchemaPath === void 0 || topSchemaRef === void 0) {
          throw new Error('"schemaPath", "errSchemaPath" and "topSchemaRef" are required with "schema"');
        }
        return {
          schema,
          schemaPath,
          topSchemaRef,
          errSchemaPath
        };
      }
      throw new Error('either "keyword" or "schema" must be passed');
    }
    exports.getSubschema = getSubschema;
    function extendSubschemaData(subschema, it, { dataProp, dataPropType: dpType, data, dataTypes, propertyName }) {
      if (data !== void 0 && dataProp !== void 0) {
        throw new Error('both "data" and "dataProp" passed, only one allowed');
      }
      const { gen } = it;
      if (dataProp !== void 0) {
        const { errorPath, dataPathArr, opts } = it;
        const nextData = gen.let("data", (0, codegen_1._)`${it.data}${(0, codegen_1.getProperty)(dataProp)}`, true);
        dataContextProps(nextData);
        subschema.errorPath = (0, codegen_1.str)`${errorPath}${(0, util_1.getErrorPath)(dataProp, dpType, opts.jsPropertySyntax)}`;
        subschema.parentDataProperty = (0, codegen_1._)`${dataProp}`;
        subschema.dataPathArr = [...dataPathArr, subschema.parentDataProperty];
      }
      if (data !== void 0) {
        const nextData = data instanceof codegen_1.Name ? data : gen.let("data", data, true);
        dataContextProps(nextData);
        if (propertyName !== void 0)
          subschema.propertyName = propertyName;
      }
      if (dataTypes)
        subschema.dataTypes = dataTypes;
      function dataContextProps(_nextData) {
        subschema.data = _nextData;
        subschema.dataLevel = it.dataLevel + 1;
        subschema.dataTypes = [];
        it.definedProperties = /* @__PURE__ */ new Set();
        subschema.parentData = it.data;
        subschema.dataNames = [...it.dataNames, _nextData];
      }
    }
    exports.extendSubschemaData = extendSubschemaData;
    function extendSubschemaMode(subschema, { jtdDiscriminator, jtdMetadata, compositeRule, createErrors, allErrors }) {
      if (compositeRule !== void 0)
        subschema.compositeRule = compositeRule;
      if (createErrors !== void 0)
        subschema.createErrors = createErrors;
      if (allErrors !== void 0)
        subschema.allErrors = allErrors;
      subschema.jtdDiscriminator = jtdDiscriminator;
      subschema.jtdMetadata = jtdMetadata;
    }
    exports.extendSubschemaMode = extendSubschemaMode;
  }
});

// node_modules/fast-deep-equal/index.js
var require_fast_deep_equal = __commonJS({
  "node_modules/fast-deep-equal/index.js"(exports, module) {
    "use strict";
    module.exports = function equal(a, b) {
      if (a === b) return true;
      if (a && b && typeof a == "object" && typeof b == "object") {
        if (a.constructor !== b.constructor) return false;
        var length, i, keys;
        if (Array.isArray(a)) {
          length = a.length;
          if (length != b.length) return false;
          for (i = length; i-- !== 0; )
            if (!equal(a[i], b[i])) return false;
          return true;
        }
        if (a.constructor === RegExp) return a.source === b.source && a.flags === b.flags;
        if (a.valueOf !== Object.prototype.valueOf) return a.valueOf() === b.valueOf();
        if (a.toString !== Object.prototype.toString) return a.toString() === b.toString();
        keys = Object.keys(a);
        length = keys.length;
        if (length !== Object.keys(b).length) return false;
        for (i = length; i-- !== 0; )
          if (!Object.prototype.hasOwnProperty.call(b, keys[i])) return false;
        for (i = length; i-- !== 0; ) {
          var key3 = keys[i];
          if (!equal(a[key3], b[key3])) return false;
        }
        return true;
      }
      return a !== a && b !== b;
    };
  }
});

// node_modules/json-schema-traverse/index.js
var require_json_schema_traverse = __commonJS({
  "node_modules/json-schema-traverse/index.js"(exports, module) {
    "use strict";
    var traverse = module.exports = function(schema, opts, cb) {
      if (typeof opts == "function") {
        cb = opts;
        opts = {};
      }
      cb = opts.cb || cb;
      var pre = typeof cb == "function" ? cb : cb.pre || function() {
      };
      var post = cb.post || function() {
      };
      _traverse(opts, pre, post, schema, "", schema);
    };
    traverse.keywords = {
      additionalItems: true,
      items: true,
      contains: true,
      additionalProperties: true,
      propertyNames: true,
      not: true,
      if: true,
      then: true,
      else: true
    };
    traverse.arrayKeywords = {
      items: true,
      allOf: true,
      anyOf: true,
      oneOf: true
    };
    traverse.propsKeywords = {
      $defs: true,
      definitions: true,
      properties: true,
      patternProperties: true,
      dependencies: true
    };
    traverse.skipKeywords = {
      default: true,
      enum: true,
      const: true,
      required: true,
      maximum: true,
      minimum: true,
      exclusiveMaximum: true,
      exclusiveMinimum: true,
      multipleOf: true,
      maxLength: true,
      minLength: true,
      pattern: true,
      format: true,
      maxItems: true,
      minItems: true,
      uniqueItems: true,
      maxProperties: true,
      minProperties: true
    };
    function _traverse(opts, pre, post, schema, jsonPtr, rootSchema, parentJsonPtr, parentKeyword, parentSchema, keyIndex) {
      if (schema && typeof schema == "object" && !Array.isArray(schema)) {
        pre(schema, jsonPtr, rootSchema, parentJsonPtr, parentKeyword, parentSchema, keyIndex);
        for (var key3 in schema) {
          var sch = schema[key3];
          if (Array.isArray(sch)) {
            if (key3 in traverse.arrayKeywords) {
              for (var i = 0; i < sch.length; i++)
                _traverse(opts, pre, post, sch[i], jsonPtr + "/" + key3 + "/" + i, rootSchema, jsonPtr, key3, schema, i);
            }
          } else if (key3 in traverse.propsKeywords) {
            if (sch && typeof sch == "object") {
              for (var prop in sch)
                _traverse(opts, pre, post, sch[prop], jsonPtr + "/" + key3 + "/" + escapeJsonPtr(prop), rootSchema, jsonPtr, key3, schema, prop);
            }
          } else if (key3 in traverse.keywords || opts.allKeys && !(key3 in traverse.skipKeywords)) {
            _traverse(opts, pre, post, sch, jsonPtr + "/" + key3, rootSchema, jsonPtr, key3, schema);
          }
        }
        post(schema, jsonPtr, rootSchema, parentJsonPtr, parentKeyword, parentSchema, keyIndex);
      }
    }
    function escapeJsonPtr(str) {
      return str.replace(/~/g, "~0").replace(/\//g, "~1");
    }
  }
});

// node_modules/ajv/dist/compile/resolve.js
var require_resolve = __commonJS({
  "node_modules/ajv/dist/compile/resolve.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.getSchemaRefs = exports.resolveUrl = exports.normalizeId = exports._getFullPath = exports.getFullPath = exports.inlineRef = void 0;
    var util_1 = require_util();
    var equal = require_fast_deep_equal();
    var traverse = require_json_schema_traverse();
    var SIMPLE_INLINED = /* @__PURE__ */ new Set([
      "type",
      "format",
      "pattern",
      "maxLength",
      "minLength",
      "maxProperties",
      "minProperties",
      "maxItems",
      "minItems",
      "maximum",
      "minimum",
      "uniqueItems",
      "multipleOf",
      "required",
      "enum",
      "const"
    ]);
    function inlineRef(schema, limit = true) {
      if (typeof schema == "boolean")
        return true;
      if (limit === true)
        return !hasRef(schema);
      if (!limit)
        return false;
      return countKeys(schema) <= limit;
    }
    exports.inlineRef = inlineRef;
    var REF_KEYWORDS = /* @__PURE__ */ new Set([
      "$ref",
      "$recursiveRef",
      "$recursiveAnchor",
      "$dynamicRef",
      "$dynamicAnchor"
    ]);
    function hasRef(schema) {
      for (const key3 in schema) {
        if (REF_KEYWORDS.has(key3))
          return true;
        const sch = schema[key3];
        if (Array.isArray(sch) && sch.some(hasRef))
          return true;
        if (typeof sch == "object" && hasRef(sch))
          return true;
      }
      return false;
    }
    function countKeys(schema) {
      let count = 0;
      for (const key3 in schema) {
        if (key3 === "$ref")
          return Infinity;
        count++;
        if (SIMPLE_INLINED.has(key3))
          continue;
        if (typeof schema[key3] == "object") {
          (0, util_1.eachItem)(schema[key3], (sch) => count += countKeys(sch));
        }
        if (count === Infinity)
          return Infinity;
      }
      return count;
    }
    function getFullPath(resolver, id = "", normalize) {
      if (normalize !== false)
        id = normalizeId(id);
      const p = resolver.parse(id);
      return _getFullPath(resolver, p);
    }
    exports.getFullPath = getFullPath;
    function _getFullPath(resolver, p) {
      const serialized = resolver.serialize(p);
      return serialized.split("#")[0] + "#";
    }
    exports._getFullPath = _getFullPath;
    var TRAILING_SLASH_HASH = /#\/?$/;
    function normalizeId(id) {
      return id ? id.replace(TRAILING_SLASH_HASH, "") : "";
    }
    exports.normalizeId = normalizeId;
    function resolveUrl(resolver, baseId, id) {
      id = normalizeId(id);
      return resolver.resolve(baseId, id);
    }
    exports.resolveUrl = resolveUrl;
    var ANCHOR = /^[a-z_][-a-z0-9._]*$/i;
    function getSchemaRefs(schema, baseId) {
      if (typeof schema == "boolean")
        return {};
      const { schemaId, uriResolver } = this.opts;
      const schId = normalizeId(schema[schemaId] || baseId);
      const baseIds = { "": schId };
      const pathPrefix = getFullPath(uriResolver, schId, false);
      const localRefs = {};
      const schemaRefs = /* @__PURE__ */ new Set();
      traverse(schema, { allKeys: true }, (sch, jsonPtr, _, parentJsonPtr) => {
        if (parentJsonPtr === void 0)
          return;
        const fullPath = pathPrefix + jsonPtr;
        let innerBaseId = baseIds[parentJsonPtr];
        if (typeof sch[schemaId] == "string")
          innerBaseId = addRef.call(this, sch[schemaId]);
        addAnchor.call(this, sch.$anchor);
        addAnchor.call(this, sch.$dynamicAnchor);
        baseIds[jsonPtr] = innerBaseId;
        function addRef(ref) {
          const _resolve = this.opts.uriResolver.resolve;
          ref = normalizeId(innerBaseId ? _resolve(innerBaseId, ref) : ref);
          if (schemaRefs.has(ref))
            throw ambiguos(ref);
          schemaRefs.add(ref);
          let schOrRef = this.refs[ref];
          if (typeof schOrRef == "string")
            schOrRef = this.refs[schOrRef];
          if (typeof schOrRef == "object") {
            checkAmbiguosRef(sch, schOrRef.schema, ref);
          } else if (ref !== normalizeId(fullPath)) {
            if (ref[0] === "#") {
              checkAmbiguosRef(sch, localRefs[ref], ref);
              localRefs[ref] = sch;
            } else {
              this.refs[ref] = fullPath;
            }
          }
          return ref;
        }
        function addAnchor(anchor) {
          if (typeof anchor == "string") {
            if (!ANCHOR.test(anchor))
              throw new Error(`invalid anchor "${anchor}"`);
            addRef.call(this, `#${anchor}`);
          }
        }
      });
      return localRefs;
      function checkAmbiguosRef(sch1, sch2, ref) {
        if (sch2 !== void 0 && !equal(sch1, sch2))
          throw ambiguos(ref);
      }
      function ambiguos(ref) {
        return new Error(`reference "${ref}" resolves to more than one schema`);
      }
    }
    exports.getSchemaRefs = getSchemaRefs;
  }
});

// node_modules/ajv/dist/compile/validate/index.js
var require_validate = __commonJS({
  "node_modules/ajv/dist/compile/validate/index.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.getData = exports.KeywordCxt = exports.validateFunctionCode = void 0;
    var boolSchema_1 = require_boolSchema();
    var dataType_1 = require_dataType();
    var applicability_1 = require_applicability();
    var dataType_2 = require_dataType();
    var defaults_1 = require_defaults();
    var keyword_1 = require_keyword();
    var subschema_1 = require_subschema();
    var codegen_1 = require_codegen();
    var names_1 = require_names();
    var resolve_1 = require_resolve();
    var util_1 = require_util();
    var errors_1 = require_errors();
    function validateFunctionCode(it) {
      if (isSchemaObj(it)) {
        checkKeywords(it);
        if (schemaCxtHasRules(it)) {
          topSchemaObjCode(it);
          return;
        }
      }
      validateFunction(it, () => (0, boolSchema_1.topBoolOrEmptySchema)(it));
    }
    exports.validateFunctionCode = validateFunctionCode;
    function validateFunction({ gen, validateName, schema, schemaEnv, opts }, body) {
      if (opts.code.es5) {
        gen.func(validateName, (0, codegen_1._)`${names_1.default.data}, ${names_1.default.valCxt}`, schemaEnv.$async, () => {
          gen.code((0, codegen_1._)`"use strict"; ${funcSourceUrl(schema, opts)}`);
          destructureValCxtES5(gen, opts);
          gen.code(body);
        });
      } else {
        gen.func(validateName, (0, codegen_1._)`${names_1.default.data}, ${destructureValCxt(opts)}`, schemaEnv.$async, () => gen.code(funcSourceUrl(schema, opts)).code(body));
      }
    }
    function destructureValCxt(opts) {
      return (0, codegen_1._)`{${names_1.default.instancePath}="", ${names_1.default.parentData}, ${names_1.default.parentDataProperty}, ${names_1.default.rootData}=${names_1.default.data}${opts.dynamicRef ? (0, codegen_1._)`, ${names_1.default.dynamicAnchors}={}` : codegen_1.nil}}={}`;
    }
    function destructureValCxtES5(gen, opts) {
      gen.if(names_1.default.valCxt, () => {
        gen.var(names_1.default.instancePath, (0, codegen_1._)`${names_1.default.valCxt}.${names_1.default.instancePath}`);
        gen.var(names_1.default.parentData, (0, codegen_1._)`${names_1.default.valCxt}.${names_1.default.parentData}`);
        gen.var(names_1.default.parentDataProperty, (0, codegen_1._)`${names_1.default.valCxt}.${names_1.default.parentDataProperty}`);
        gen.var(names_1.default.rootData, (0, codegen_1._)`${names_1.default.valCxt}.${names_1.default.rootData}`);
        if (opts.dynamicRef)
          gen.var(names_1.default.dynamicAnchors, (0, codegen_1._)`${names_1.default.valCxt}.${names_1.default.dynamicAnchors}`);
      }, () => {
        gen.var(names_1.default.instancePath, (0, codegen_1._)`""`);
        gen.var(names_1.default.parentData, (0, codegen_1._)`undefined`);
        gen.var(names_1.default.parentDataProperty, (0, codegen_1._)`undefined`);
        gen.var(names_1.default.rootData, names_1.default.data);
        if (opts.dynamicRef)
          gen.var(names_1.default.dynamicAnchors, (0, codegen_1._)`{}`);
      });
    }
    function topSchemaObjCode(it) {
      const { schema, opts, gen } = it;
      validateFunction(it, () => {
        if (opts.$comment && schema.$comment)
          commentKeyword(it);
        checkNoDefault(it);
        gen.let(names_1.default.vErrors, null);
        gen.let(names_1.default.errors, 0);
        if (opts.unevaluated)
          resetEvaluated(it);
        typeAndKeywords(it);
        returnResults(it);
      });
      return;
    }
    function resetEvaluated(it) {
      const { gen, validateName } = it;
      it.evaluated = gen.const("evaluated", (0, codegen_1._)`${validateName}.evaluated`);
      gen.if((0, codegen_1._)`${it.evaluated}.dynamicProps`, () => gen.assign((0, codegen_1._)`${it.evaluated}.props`, (0, codegen_1._)`undefined`));
      gen.if((0, codegen_1._)`${it.evaluated}.dynamicItems`, () => gen.assign((0, codegen_1._)`${it.evaluated}.items`, (0, codegen_1._)`undefined`));
    }
    function funcSourceUrl(schema, opts) {
      const schId = typeof schema == "object" && schema[opts.schemaId];
      return schId && (opts.code.source || opts.code.process) ? (0, codegen_1._)`/*# sourceURL=${schId} */` : codegen_1.nil;
    }
    function subschemaCode(it, valid) {
      if (isSchemaObj(it)) {
        checkKeywords(it);
        if (schemaCxtHasRules(it)) {
          subSchemaObjCode(it, valid);
          return;
        }
      }
      (0, boolSchema_1.boolOrEmptySchema)(it, valid);
    }
    function schemaCxtHasRules({ schema, self }) {
      if (typeof schema == "boolean")
        return !schema;
      for (const key3 in schema)
        if (self.RULES.all[key3])
          return true;
      return false;
    }
    function isSchemaObj(it) {
      return typeof it.schema != "boolean";
    }
    function subSchemaObjCode(it, valid) {
      const { schema, gen, opts } = it;
      if (opts.$comment && schema.$comment)
        commentKeyword(it);
      updateContext(it);
      checkAsyncSchema(it);
      const errsCount = gen.const("_errs", names_1.default.errors);
      typeAndKeywords(it, errsCount);
      gen.var(valid, (0, codegen_1._)`${errsCount} === ${names_1.default.errors}`);
    }
    function checkKeywords(it) {
      (0, util_1.checkUnknownRules)(it);
      checkRefsAndKeywords(it);
    }
    function typeAndKeywords(it, errsCount) {
      if (it.opts.jtd)
        return schemaKeywords(it, [], false, errsCount);
      const types = (0, dataType_1.getSchemaTypes)(it.schema);
      const checkedTypes = (0, dataType_1.coerceAndCheckDataType)(it, types);
      schemaKeywords(it, types, !checkedTypes, errsCount);
    }
    function checkRefsAndKeywords(it) {
      const { schema, errSchemaPath, opts, self } = it;
      if (schema.$ref && opts.ignoreKeywordsWithRef && (0, util_1.schemaHasRulesButRef)(schema, self.RULES)) {
        self.logger.warn(`$ref: keywords ignored in schema at path "${errSchemaPath}"`);
      }
    }
    function checkNoDefault(it) {
      const { schema, opts } = it;
      if (schema.default !== void 0 && opts.useDefaults && opts.strictSchema) {
        (0, util_1.checkStrictMode)(it, "default is ignored in the schema root");
      }
    }
    function updateContext(it) {
      const schId = it.schema[it.opts.schemaId];
      if (schId)
        it.baseId = (0, resolve_1.resolveUrl)(it.opts.uriResolver, it.baseId, schId);
    }
    function checkAsyncSchema(it) {
      if (it.schema.$async && !it.schemaEnv.$async)
        throw new Error("async schema in sync schema");
    }
    function commentKeyword({ gen, schemaEnv, schema, errSchemaPath, opts }) {
      const msg = schema.$comment;
      if (opts.$comment === true) {
        gen.code((0, codegen_1._)`${names_1.default.self}.logger.log(${msg})`);
      } else if (typeof opts.$comment == "function") {
        const schemaPath = (0, codegen_1.str)`${errSchemaPath}/$comment`;
        const rootName = gen.scopeValue("root", { ref: schemaEnv.root });
        gen.code((0, codegen_1._)`${names_1.default.self}.opts.$comment(${msg}, ${schemaPath}, ${rootName}.schema)`);
      }
    }
    function returnResults(it) {
      const { gen, schemaEnv, validateName, ValidationError, opts } = it;
      if (schemaEnv.$async) {
        gen.if((0, codegen_1._)`${names_1.default.errors} === 0`, () => gen.return(names_1.default.data), () => gen.throw((0, codegen_1._)`new ${ValidationError}(${names_1.default.vErrors})`));
      } else {
        gen.assign((0, codegen_1._)`${validateName}.errors`, names_1.default.vErrors);
        if (opts.unevaluated)
          assignEvaluated(it);
        gen.return((0, codegen_1._)`${names_1.default.errors} === 0`);
      }
    }
    function assignEvaluated({ gen, evaluated, props, items }) {
      if (props instanceof codegen_1.Name)
        gen.assign((0, codegen_1._)`${evaluated}.props`, props);
      if (items instanceof codegen_1.Name)
        gen.assign((0, codegen_1._)`${evaluated}.items`, items);
    }
    function schemaKeywords(it, types, typeErrors, errsCount) {
      const { gen, schema, data, allErrors, opts, self } = it;
      const { RULES } = self;
      if (schema.$ref && (opts.ignoreKeywordsWithRef || !(0, util_1.schemaHasRulesButRef)(schema, RULES))) {
        gen.block(() => keywordCode(it, "$ref", RULES.all.$ref.definition));
        return;
      }
      if (!opts.jtd)
        checkStrictTypes(it, types);
      gen.block(() => {
        for (const group of RULES.rules)
          groupKeywords(group);
        groupKeywords(RULES.post);
      });
      function groupKeywords(group) {
        if (!(0, applicability_1.shouldUseGroup)(schema, group))
          return;
        if (group.type) {
          gen.if((0, dataType_2.checkDataType)(group.type, data, opts.strictNumbers));
          iterateKeywords(it, group);
          if (types.length === 1 && types[0] === group.type && typeErrors) {
            gen.else();
            (0, dataType_2.reportTypeError)(it);
          }
          gen.endIf();
        } else {
          iterateKeywords(it, group);
        }
        if (!allErrors)
          gen.if((0, codegen_1._)`${names_1.default.errors} === ${errsCount || 0}`);
      }
    }
    function iterateKeywords(it, group) {
      const { gen, schema, opts: { useDefaults } } = it;
      if (useDefaults)
        (0, defaults_1.assignDefaults)(it, group.type);
      gen.block(() => {
        for (const rule of group.rules) {
          if ((0, applicability_1.shouldUseRule)(schema, rule)) {
            keywordCode(it, rule.keyword, rule.definition, group.type);
          }
        }
      });
    }
    function checkStrictTypes(it, types) {
      if (it.schemaEnv.meta || !it.opts.strictTypes)
        return;
      checkContextTypes(it, types);
      if (!it.opts.allowUnionTypes)
        checkMultipleTypes(it, types);
      checkKeywordTypes(it, it.dataTypes);
    }
    function checkContextTypes(it, types) {
      if (!types.length)
        return;
      if (!it.dataTypes.length) {
        it.dataTypes = types;
        return;
      }
      types.forEach((t) => {
        if (!includesType(it.dataTypes, t)) {
          strictTypesError(it, `type "${t}" not allowed by context "${it.dataTypes.join(",")}"`);
        }
      });
      narrowSchemaTypes(it, types);
    }
    function checkMultipleTypes(it, ts) {
      if (ts.length > 1 && !(ts.length === 2 && ts.includes("null"))) {
        strictTypesError(it, "use allowUnionTypes to allow union type keyword");
      }
    }
    function checkKeywordTypes(it, ts) {
      const rules = it.self.RULES.all;
      for (const keyword in rules) {
        const rule = rules[keyword];
        if (typeof rule == "object" && (0, applicability_1.shouldUseRule)(it.schema, rule)) {
          const { type } = rule.definition;
          if (type.length && !type.some((t) => hasApplicableType(ts, t))) {
            strictTypesError(it, `missing type "${type.join(",")}" for keyword "${keyword}"`);
          }
        }
      }
    }
    function hasApplicableType(schTs, kwdT) {
      return schTs.includes(kwdT) || kwdT === "number" && schTs.includes("integer");
    }
    function includesType(ts, t) {
      return ts.includes(t) || t === "integer" && ts.includes("number");
    }
    function narrowSchemaTypes(it, withTypes) {
      const ts = [];
      for (const t of it.dataTypes) {
        if (includesType(withTypes, t))
          ts.push(t);
        else if (withTypes.includes("integer") && t === "number")
          ts.push("integer");
      }
      it.dataTypes = ts;
    }
    function strictTypesError(it, msg) {
      const schemaPath = it.schemaEnv.baseId + it.errSchemaPath;
      msg += ` at "${schemaPath}" (strictTypes)`;
      (0, util_1.checkStrictMode)(it, msg, it.opts.strictTypes);
    }
    var KeywordCxt = class {
      constructor(it, def, keyword) {
        (0, keyword_1.validateKeywordUsage)(it, def, keyword);
        this.gen = it.gen;
        this.allErrors = it.allErrors;
        this.keyword = keyword;
        this.data = it.data;
        this.schema = it.schema[keyword];
        this.$data = def.$data && it.opts.$data && this.schema && this.schema.$data;
        this.schemaValue = (0, util_1.schemaRefOrVal)(it, this.schema, keyword, this.$data);
        this.schemaType = def.schemaType;
        this.parentSchema = it.schema;
        this.params = {};
        this.it = it;
        this.def = def;
        if (this.$data) {
          this.schemaCode = it.gen.const("vSchema", getData(this.$data, it));
        } else {
          this.schemaCode = this.schemaValue;
          if (!(0, keyword_1.validSchemaType)(this.schema, def.schemaType, def.allowUndefined)) {
            throw new Error(`${keyword} value must be ${JSON.stringify(def.schemaType)}`);
          }
        }
        if ("code" in def ? def.trackErrors : def.errors !== false) {
          this.errsCount = it.gen.const("_errs", names_1.default.errors);
        }
      }
      result(condition, successAction, failAction) {
        this.failResult((0, codegen_1.not)(condition), successAction, failAction);
      }
      failResult(condition, successAction, failAction) {
        this.gen.if(condition);
        if (failAction)
          failAction();
        else
          this.error();
        if (successAction) {
          this.gen.else();
          successAction();
          if (this.allErrors)
            this.gen.endIf();
        } else {
          if (this.allErrors)
            this.gen.endIf();
          else
            this.gen.else();
        }
      }
      pass(condition, failAction) {
        this.failResult((0, codegen_1.not)(condition), void 0, failAction);
      }
      fail(condition) {
        if (condition === void 0) {
          this.error();
          if (!this.allErrors)
            this.gen.if(false);
          return;
        }
        this.gen.if(condition);
        this.error();
        if (this.allErrors)
          this.gen.endIf();
        else
          this.gen.else();
      }
      fail$data(condition) {
        if (!this.$data)
          return this.fail(condition);
        const { schemaCode } = this;
        this.fail((0, codegen_1._)`${schemaCode} !== undefined && (${(0, codegen_1.or)(this.invalid$data(), condition)})`);
      }
      error(append, errorParams, errorPaths) {
        if (errorParams) {
          this.setParams(errorParams);
          this._error(append, errorPaths);
          this.setParams({});
          return;
        }
        this._error(append, errorPaths);
      }
      _error(append, errorPaths) {
        ;
        (append ? errors_1.reportExtraError : errors_1.reportError)(this, this.def.error, errorPaths);
      }
      $dataError() {
        (0, errors_1.reportError)(this, this.def.$dataError || errors_1.keyword$DataError);
      }
      reset() {
        if (this.errsCount === void 0)
          throw new Error('add "trackErrors" to keyword definition');
        (0, errors_1.resetErrorsCount)(this.gen, this.errsCount);
      }
      ok(cond) {
        if (!this.allErrors)
          this.gen.if(cond);
      }
      setParams(obj, assign) {
        if (assign)
          Object.assign(this.params, obj);
        else
          this.params = obj;
      }
      block$data(valid, codeBlock, $dataValid = codegen_1.nil) {
        this.gen.block(() => {
          this.check$data(valid, $dataValid);
          codeBlock();
        });
      }
      check$data(valid = codegen_1.nil, $dataValid = codegen_1.nil) {
        if (!this.$data)
          return;
        const { gen, schemaCode, schemaType, def } = this;
        gen.if((0, codegen_1.or)((0, codegen_1._)`${schemaCode} === undefined`, $dataValid));
        if (valid !== codegen_1.nil)
          gen.assign(valid, true);
        if (schemaType.length || def.validateSchema) {
          gen.elseIf(this.invalid$data());
          this.$dataError();
          if (valid !== codegen_1.nil)
            gen.assign(valid, false);
        }
        gen.else();
      }
      invalid$data() {
        const { gen, schemaCode, schemaType, def, it } = this;
        return (0, codegen_1.or)(wrong$DataType(), invalid$DataSchema());
        function wrong$DataType() {
          if (schemaType.length) {
            if (!(schemaCode instanceof codegen_1.Name))
              throw new Error("ajv implementation error");
            const st = Array.isArray(schemaType) ? schemaType : [schemaType];
            return (0, codegen_1._)`${(0, dataType_2.checkDataTypes)(st, schemaCode, it.opts.strictNumbers, dataType_2.DataType.Wrong)}`;
          }
          return codegen_1.nil;
        }
        function invalid$DataSchema() {
          if (def.validateSchema) {
            const validateSchemaRef = gen.scopeValue("validate$data", { ref: def.validateSchema });
            return (0, codegen_1._)`!${validateSchemaRef}(${schemaCode})`;
          }
          return codegen_1.nil;
        }
      }
      subschema(appl, valid) {
        const subschema = (0, subschema_1.getSubschema)(this.it, appl);
        (0, subschema_1.extendSubschemaData)(subschema, this.it, appl);
        (0, subschema_1.extendSubschemaMode)(subschema, appl);
        const nextContext = { ...this.it, ...subschema, items: void 0, props: void 0 };
        subschemaCode(nextContext, valid);
        return nextContext;
      }
      mergeEvaluated(schemaCxt, toName) {
        const { it, gen } = this;
        if (!it.opts.unevaluated)
          return;
        if (it.props !== true && schemaCxt.props !== void 0) {
          it.props = util_1.mergeEvaluated.props(gen, schemaCxt.props, it.props, toName);
        }
        if (it.items !== true && schemaCxt.items !== void 0) {
          it.items = util_1.mergeEvaluated.items(gen, schemaCxt.items, it.items, toName);
        }
      }
      mergeValidEvaluated(schemaCxt, valid) {
        const { it, gen } = this;
        if (it.opts.unevaluated && (it.props !== true || it.items !== true)) {
          gen.if(valid, () => this.mergeEvaluated(schemaCxt, codegen_1.Name));
          return true;
        }
      }
    };
    exports.KeywordCxt = KeywordCxt;
    function keywordCode(it, keyword, def, ruleType) {
      const cxt = new KeywordCxt(it, def, keyword);
      if ("code" in def) {
        def.code(cxt, ruleType);
      } else if (cxt.$data && def.validate) {
        (0, keyword_1.funcKeywordCode)(cxt, def);
      } else if ("macro" in def) {
        (0, keyword_1.macroKeywordCode)(cxt, def);
      } else if (def.compile || def.validate) {
        (0, keyword_1.funcKeywordCode)(cxt, def);
      }
    }
    var JSON_POINTER = /^\/(?:[^~]|~0|~1)*$/;
    var RELATIVE_JSON_POINTER = /^([0-9]+)(#|\/(?:[^~]|~0|~1)*)?$/;
    function getData($data, { dataLevel, dataNames, dataPathArr }) {
      let jsonPointer;
      let data;
      if ($data === "")
        return names_1.default.rootData;
      if ($data[0] === "/") {
        if (!JSON_POINTER.test($data))
          throw new Error(`Invalid JSON-pointer: ${$data}`);
        jsonPointer = $data;
        data = names_1.default.rootData;
      } else {
        const matches = RELATIVE_JSON_POINTER.exec($data);
        if (!matches)
          throw new Error(`Invalid JSON-pointer: ${$data}`);
        const up = +matches[1];
        jsonPointer = matches[2];
        if (jsonPointer === "#") {
          if (up >= dataLevel)
            throw new Error(errorMsg("property/index", up));
          return dataPathArr[dataLevel - up];
        }
        if (up > dataLevel)
          throw new Error(errorMsg("data", up));
        data = dataNames[dataLevel - up];
        if (!jsonPointer)
          return data;
      }
      let expr = data;
      const segments = jsonPointer.split("/");
      for (const segment of segments) {
        if (segment) {
          data = (0, codegen_1._)`${data}${(0, codegen_1.getProperty)((0, util_1.unescapeJsonPointer)(segment))}`;
          expr = (0, codegen_1._)`${expr} && ${data}`;
        }
      }
      return expr;
      function errorMsg(pointerType, up) {
        return `Cannot access ${pointerType} ${up} levels up, current level is ${dataLevel}`;
      }
    }
    exports.getData = getData;
  }
});

// node_modules/ajv/dist/runtime/validation_error.js
var require_validation_error = __commonJS({
  "node_modules/ajv/dist/runtime/validation_error.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var ValidationError = class extends Error {
      constructor(errors) {
        super("validation failed");
        this.errors = errors;
        this.ajv = this.validation = true;
      }
    };
    exports.default = ValidationError;
  }
});

// node_modules/ajv/dist/compile/ref_error.js
var require_ref_error = __commonJS({
  "node_modules/ajv/dist/compile/ref_error.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var resolve_1 = require_resolve();
    var MissingRefError = class extends Error {
      constructor(resolver, baseId, ref, msg) {
        super(msg || `can't resolve reference ${ref} from id ${baseId}`);
        this.missingRef = (0, resolve_1.resolveUrl)(resolver, baseId, ref);
        this.missingSchema = (0, resolve_1.normalizeId)((0, resolve_1.getFullPath)(resolver, this.missingRef));
      }
    };
    exports.default = MissingRefError;
  }
});

// node_modules/ajv/dist/compile/index.js
var require_compile = __commonJS({
  "node_modules/ajv/dist/compile/index.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.resolveSchema = exports.getCompilingSchema = exports.resolveRef = exports.compileSchema = exports.SchemaEnv = void 0;
    var codegen_1 = require_codegen();
    var validation_error_1 = require_validation_error();
    var names_1 = require_names();
    var resolve_1 = require_resolve();
    var util_1 = require_util();
    var validate_1 = require_validate();
    var SchemaEnv = class {
      constructor(env) {
        var _a;
        this.refs = {};
        this.dynamicAnchors = {};
        let schema;
        if (typeof env.schema == "object")
          schema = env.schema;
        this.schema = env.schema;
        this.schemaId = env.schemaId;
        this.root = env.root || this;
        this.baseId = (_a = env.baseId) !== null && _a !== void 0 ? _a : (0, resolve_1.normalizeId)(schema === null || schema === void 0 ? void 0 : schema[env.schemaId || "$id"]);
        this.schemaPath = env.schemaPath;
        this.localRefs = env.localRefs;
        this.meta = env.meta;
        this.$async = schema === null || schema === void 0 ? void 0 : schema.$async;
        this.refs = {};
      }
    };
    exports.SchemaEnv = SchemaEnv;
    function compileSchema(sch) {
      const _sch = getCompilingSchema.call(this, sch);
      if (_sch)
        return _sch;
      const rootId = (0, resolve_1.getFullPath)(this.opts.uriResolver, sch.root.baseId);
      const { es5, lines } = this.opts.code;
      const { ownProperties } = this.opts;
      const gen = new codegen_1.CodeGen(this.scope, { es5, lines, ownProperties });
      let _ValidationError;
      if (sch.$async) {
        _ValidationError = gen.scopeValue("Error", {
          ref: validation_error_1.default,
          code: (0, codegen_1._)`require("ajv/dist/runtime/validation_error").default`
        });
      }
      const validateName = gen.scopeName("validate");
      sch.validateName = validateName;
      const schemaCxt = {
        gen,
        allErrors: this.opts.allErrors,
        data: names_1.default.data,
        parentData: names_1.default.parentData,
        parentDataProperty: names_1.default.parentDataProperty,
        dataNames: [names_1.default.data],
        dataPathArr: [codegen_1.nil],
        // TODO can its length be used as dataLevel if nil is removed?
        dataLevel: 0,
        dataTypes: [],
        definedProperties: /* @__PURE__ */ new Set(),
        topSchemaRef: gen.scopeValue("schema", this.opts.code.source === true ? { ref: sch.schema, code: (0, codegen_1.stringify)(sch.schema) } : { ref: sch.schema }),
        validateName,
        ValidationError: _ValidationError,
        schema: sch.schema,
        schemaEnv: sch,
        rootId,
        baseId: sch.baseId || rootId,
        schemaPath: codegen_1.nil,
        errSchemaPath: sch.schemaPath || (this.opts.jtd ? "" : "#"),
        errorPath: (0, codegen_1._)`""`,
        opts: this.opts,
        self: this
      };
      let sourceCode;
      try {
        this._compilations.add(sch);
        (0, validate_1.validateFunctionCode)(schemaCxt);
        gen.optimize(this.opts.code.optimize);
        const validateCode = gen.toString();
        sourceCode = `${gen.scopeRefs(names_1.default.scope)}return ${validateCode}`;
        if (this.opts.code.process)
          sourceCode = this.opts.code.process(sourceCode, sch);
        const makeValidate = new Function(`${names_1.default.self}`, `${names_1.default.scope}`, sourceCode);
        const validate2 = makeValidate(this, this.scope.get());
        this.scope.value(validateName, { ref: validate2 });
        validate2.errors = null;
        validate2.schema = sch.schema;
        validate2.schemaEnv = sch;
        if (sch.$async)
          validate2.$async = true;
        if (this.opts.code.source === true) {
          validate2.source = { validateName, validateCode, scopeValues: gen._values };
        }
        if (this.opts.unevaluated) {
          const { props, items } = schemaCxt;
          validate2.evaluated = {
            props: props instanceof codegen_1.Name ? void 0 : props,
            items: items instanceof codegen_1.Name ? void 0 : items,
            dynamicProps: props instanceof codegen_1.Name,
            dynamicItems: items instanceof codegen_1.Name
          };
          if (validate2.source)
            validate2.source.evaluated = (0, codegen_1.stringify)(validate2.evaluated);
        }
        sch.validate = validate2;
        return sch;
      } catch (e) {
        delete sch.validate;
        delete sch.validateName;
        if (sourceCode)
          this.logger.error("Error compiling schema, function code:", sourceCode);
        throw e;
      } finally {
        this._compilations.delete(sch);
      }
    }
    exports.compileSchema = compileSchema;
    function resolveRef(root, baseId, ref) {
      var _a;
      ref = (0, resolve_1.resolveUrl)(this.opts.uriResolver, baseId, ref);
      const schOrFunc = root.refs[ref];
      if (schOrFunc)
        return schOrFunc;
      let _sch = resolve2.call(this, root, ref);
      if (_sch === void 0) {
        const schema = (_a = root.localRefs) === null || _a === void 0 ? void 0 : _a[ref];
        const { schemaId } = this.opts;
        if (schema)
          _sch = new SchemaEnv({ schema, schemaId, root, baseId });
      }
      if (_sch === void 0)
        return;
      return root.refs[ref] = inlineOrCompile.call(this, _sch);
    }
    exports.resolveRef = resolveRef;
    function inlineOrCompile(sch) {
      if ((0, resolve_1.inlineRef)(sch.schema, this.opts.inlineRefs))
        return sch.schema;
      return sch.validate ? sch : compileSchema.call(this, sch);
    }
    function getCompilingSchema(schEnv) {
      for (const sch of this._compilations) {
        if (sameSchemaEnv(sch, schEnv))
          return sch;
      }
    }
    exports.getCompilingSchema = getCompilingSchema;
    function sameSchemaEnv(s1, s2) {
      return s1.schema === s2.schema && s1.root === s2.root && s1.baseId === s2.baseId;
    }
    function resolve2(root, ref) {
      let sch;
      while (typeof (sch = this.refs[ref]) == "string")
        ref = sch;
      return sch || this.schemas[ref] || resolveSchema.call(this, root, ref);
    }
    function resolveSchema(root, ref) {
      const p = this.opts.uriResolver.parse(ref);
      const refPath = (0, resolve_1._getFullPath)(this.opts.uriResolver, p);
      let baseId = (0, resolve_1.getFullPath)(this.opts.uriResolver, root.baseId, void 0);
      if (Object.keys(root.schema).length > 0 && refPath === baseId) {
        return getJsonPointer.call(this, p, root);
      }
      const id = (0, resolve_1.normalizeId)(refPath);
      const schOrRef = this.refs[id] || this.schemas[id];
      if (typeof schOrRef == "string") {
        const sch = resolveSchema.call(this, root, schOrRef);
        if (typeof (sch === null || sch === void 0 ? void 0 : sch.schema) !== "object")
          return;
        return getJsonPointer.call(this, p, sch);
      }
      if (typeof (schOrRef === null || schOrRef === void 0 ? void 0 : schOrRef.schema) !== "object")
        return;
      if (!schOrRef.validate)
        compileSchema.call(this, schOrRef);
      if (id === (0, resolve_1.normalizeId)(ref)) {
        const { schema } = schOrRef;
        const { schemaId } = this.opts;
        const schId = schema[schemaId];
        if (schId)
          baseId = (0, resolve_1.resolveUrl)(this.opts.uriResolver, baseId, schId);
        return new SchemaEnv({ schema, schemaId, root, baseId });
      }
      return getJsonPointer.call(this, p, schOrRef);
    }
    exports.resolveSchema = resolveSchema;
    var PREVENT_SCOPE_CHANGE = /* @__PURE__ */ new Set([
      "properties",
      "patternProperties",
      "enum",
      "dependencies",
      "definitions"
    ]);
    function getJsonPointer(parsedRef, { baseId, schema, root }) {
      var _a;
      if (((_a = parsedRef.fragment) === null || _a === void 0 ? void 0 : _a[0]) !== "/")
        return;
      for (const part of parsedRef.fragment.slice(1).split("/")) {
        if (typeof schema === "boolean")
          return;
        const partSchema = schema[(0, util_1.unescapeFragment)(part)];
        if (partSchema === void 0)
          return;
        schema = partSchema;
        const schId = typeof schema === "object" && schema[this.opts.schemaId];
        if (!PREVENT_SCOPE_CHANGE.has(part) && schId) {
          baseId = (0, resolve_1.resolveUrl)(this.opts.uriResolver, baseId, schId);
        }
      }
      let env;
      if (typeof schema != "boolean" && schema.$ref && !(0, util_1.schemaHasRulesButRef)(schema, this.RULES)) {
        const $ref = (0, resolve_1.resolveUrl)(this.opts.uriResolver, baseId, schema.$ref);
        env = resolveSchema.call(this, root, $ref);
      }
      const { schemaId } = this.opts;
      env = env || new SchemaEnv({ schema, schemaId, root, baseId });
      if (env.schema !== env.root.schema)
        return env;
      return void 0;
    }
  }
});

// node_modules/ajv/dist/refs/data.json
var require_data = __commonJS({
  "node_modules/ajv/dist/refs/data.json"(exports, module) {
    module.exports = {
      $id: "https://raw.githubusercontent.com/ajv-validator/ajv/master/lib/refs/data.json#",
      description: "Meta-schema for $data reference (JSON AnySchema extension proposal)",
      type: "object",
      required: ["$data"],
      properties: {
        $data: {
          type: "string",
          anyOf: [{ format: "relative-json-pointer" }, { format: "json-pointer" }]
        }
      },
      additionalProperties: false
    };
  }
});

// node_modules/fast-uri/lib/utils.js
var require_utils = __commonJS({
  "node_modules/fast-uri/lib/utils.js"(exports, module) {
    "use strict";
    var isUUID = RegExp.prototype.test.bind(/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/iu);
    var isIPv4 = RegExp.prototype.test.bind(/^(?:(?:25[0-5]|2[0-4]\d|1\d{2}|[1-9]\d|\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d{2}|[1-9]\d|\d)$/u);
    var isPort = RegExp.prototype.test.bind(/^\d*$/u);
    var isHexPair = RegExp.prototype.test.bind(/^[\da-f]{2}$/iu);
    var isUnreserved = RegExp.prototype.test.bind(/^[\da-z\-._~]$/iu);
    var isPathCharacter = RegExp.prototype.test.bind(/^[A-Za-z0-9\-._~!$&'()*+,;=:@/]$/u);
    var isQueryFragmentCharacter = RegExp.prototype.test.bind(/^[A-Za-z0-9\-._~!$&'()*+,;=:@/?]$/u);
    var isUserinfoCharacter = RegExp.prototype.test.bind(/^[A-Za-z0-9\-._~!$&'()*+,;=:]$/u);
    var BYTE_HEX = new Array(256);
    {
      const HEX_DIGITS = "0123456789ABCDEF";
      for (let i = 0; i < 256; i++) {
        BYTE_HEX[i] = "%" + HEX_DIGITS[i >> 4] + HEX_DIGITS[i & 15];
      }
    }
    function percentEncodeNonAscii(cp) {
      if (cp < 2048) {
        return BYTE_HEX[192 | cp >> 6] + BYTE_HEX[128 | cp & 63];
      }
      if (cp < 65536) {
        return BYTE_HEX[224 | cp >> 12] + BYTE_HEX[128 | cp >> 6 & 63] + BYTE_HEX[128 | cp & 63];
      }
      return BYTE_HEX[240 | cp >> 18] + BYTE_HEX[128 | cp >> 12 & 63] + BYTE_HEX[128 | cp >> 6 & 63] + BYTE_HEX[128 | cp & 63];
    }
    function stringArrayToHexStripped(input) {
      let acc = "";
      let code = 0;
      let i = 0;
      for (i = 0; i < input.length; i++) {
        code = input[i].charCodeAt(0);
        if (code === 48) {
          continue;
        }
        if (!(code >= 48 && code <= 57 || code >= 65 && code <= 70 || code >= 97 && code <= 102)) {
          return "";
        }
        acc += input[i];
        break;
      }
      for (i += 1; i < input.length; i++) {
        code = input[i].charCodeAt(0);
        if (!(code >= 48 && code <= 57 || code >= 65 && code <= 70 || code >= 97 && code <= 102)) {
          return "";
        }
        acc += input[i];
      }
      return acc;
    }
    var isHextet = RegExp.prototype.test.bind(/^[\dA-Fa-f]{1,4}$/);
    var isIPvFuture = RegExp.prototype.test.bind(/^[vV][\dA-Fa-f]+\.[A-Za-z\d\-._~!$&'()*+,;=:]+$/);
    var isZoneCharacter = RegExp.prototype.test.bind(/^[A-Za-z\d\-._~]$/);
    var nonSimpleDomain = RegExp.prototype.test.bind(/[^!"$&'()*+,\-.;=_`a-z{}~]/u);
    function isZoneIdentifier(zone) {
      if (zone.length === 0) return false;
      for (let i = 0; i < zone.length; i++) {
        if (isZoneCharacter(zone[i])) continue;
        if (zone[i] === "%" && i + 2 < zone.length && isHexPair(zone.slice(i + 1, i + 3))) {
          i += 2;
          continue;
        }
        return false;
      }
      return true;
    }
    function compressIPv6ZeroRun(hextets) {
      let bestStart = -1;
      let bestLength = 0;
      let runStart = -1;
      let runLength = 0;
      for (let i = 0; i < hextets.length; i++) {
        if (hextets[i] === "0") {
          if (runStart === -1) runStart = i;
          runLength++;
          if (runLength > bestLength) {
            bestLength = runLength;
            bestStart = runStart;
          }
        } else {
          runStart = -1;
          runLength = 0;
        }
      }
      if (bestLength < 2) return hextets.join(":");
      const head = hextets.slice(0, bestStart).join(":");
      const tail = hextets.slice(bestStart + bestLength).join(":");
      return head + "::" + tail;
    }
    function normalizeIPv6Address(input) {
      const compression = input.indexOf("::");
      if (compression !== -1 && input.indexOf("::", compression + 1) !== -1) return void 0;
      const left = compression === -1 ? input.split(":") : input.slice(0, compression).split(":");
      const right = compression === -1 ? [] : input.slice(compression + 2).split(":");
      if (compression !== -1) {
        if (left.length === 1 && left[0] === "") left.length = 0;
        if (right.length === 1 && right[0] === "") right.length = 0;
      }
      const parts = left.concat(right);
      let hextetCount = 0;
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (part === "") return void 0;
        if (part.indexOf(".") !== -1) {
          if (i !== parts.length - 1 || compression !== -1 && right.length === 0 || !isIPv4(part)) return void 0;
          hextetCount += 2;
          continue;
        }
        if (!isHextet(part)) return void 0;
        parts[i] = parseInt(part, 16).toString(16);
        hextetCount++;
      }
      if (compression === -1) {
        if (hextetCount !== 8) return void 0;
        return compressIPv6ZeroRun(parts);
      }
      if (hextetCount >= 8) return void 0;
      const expanded = parts.slice(0, left.length);
      for (let i = hextetCount; i < 8; i++) expanded.push("0");
      for (let i = left.length; i < parts.length; i++) expanded.push(parts[i]);
      return compressIPv6ZeroRun(expanded);
    }
    function normalizeIPv6(host) {
      const bracketed = host[0] === "[" && host[host.length - 1] === "]";
      const hasBracket = host[0] === "[" || host[host.length - 1] === "]";
      if (hasBracket && !bracketed) return { host, isIPV6: false, error: true };
      let input = bracketed ? host.slice(1, -1) : host;
      if (bracketed && isIPvFuture(input)) {
        input = input.toLowerCase();
        return { host: `[${input}]`, escapedHost: input, isIPV6: false, isIPVFuture: true };
      }
      if (findToken(input, ":") < 2) {
        return { host, isIPV6: false, error: bracketed };
      }
      let zoneIdentifier = "";
      const zoneSeparator = input.indexOf("%");
      if (zoneSeparator !== -1) {
        const separatorLength = input.slice(zoneSeparator, zoneSeparator + 3).toLowerCase() === "%25" ? 3 : 1;
        zoneIdentifier = input.slice(zoneSeparator + separatorLength);
        if (!isZoneIdentifier(zoneIdentifier)) return { host, isIPV6: false, error: true };
        input = input.slice(0, zoneSeparator);
      }
      const address = normalizeIPv6Address(input);
      if (address === void 0) return { host, isIPV6: false, error: true };
      return {
        host: address + (zoneIdentifier ? "%" + zoneIdentifier : ""),
        escapedHost: address + (zoneIdentifier ? "%25" + zoneIdentifier : ""),
        isIPV6: true
      };
    }
    function findToken(str, token) {
      let ind = 0;
      for (let i = 0; i < str.length; i++) {
        if (str[i] === token) ind++;
      }
      return ind;
    }
    function removeDotSegments(path) {
      let input = path;
      const output = [];
      let nextSlash = -1;
      let len = 0;
      while (len = input.length) {
        if (len === 1) {
          if (input === ".") {
            break;
          } else if (input === "/") {
            output.push("/");
            break;
          } else {
            output.push(input);
            break;
          }
        } else if (len === 2) {
          if (input[0] === ".") {
            if (input[1] === ".") {
              break;
            } else if (input[1] === "/") {
              input = input.slice(2);
              continue;
            }
          } else if (input[0] === "/") {
            if (input[1] === "." || input[1] === "/") {
              output.push("/");
              break;
            }
          }
        } else if (len === 3) {
          if (input === "/..") {
            if (output.length !== 0) {
              output.pop();
            }
            output.push("/");
            break;
          }
        }
        if (input[0] === ".") {
          if (input[1] === ".") {
            if (input[2] === "/") {
              input = input.slice(3);
              continue;
            }
          } else if (input[1] === "/") {
            input = input.slice(2);
            continue;
          }
        } else if (input[0] === "/") {
          if (input[1] === ".") {
            if (input[2] === "/") {
              input = input.slice(2);
              continue;
            } else if (input[2] === ".") {
              if (input[3] === "/") {
                input = input.slice(3);
                if (output.length !== 0) {
                  output.pop();
                }
                continue;
              }
            }
          }
        }
        if ((nextSlash = input.indexOf("/", 1)) === -1) {
          output.push(input);
          break;
        } else {
          output.push(input.slice(0, nextSlash));
          input = input.slice(nextSlash);
        }
      }
      return output.join("");
    }
    function removeDotSegmentsRelative(path) {
      if (path === "" || path[0] === "/") {
        return removeDotSegments(path);
      }
      const segments = path.split("/");
      const last = segments.length - 1;
      const output = [];
      let trailingDirectory = false;
      for (let i = 0; i <= last; i++) {
        const segment = segments[i];
        if (segment === "." || segment === "..") {
          if (segment === "..") {
            if (output.length !== 0 && output[output.length - 1] !== "..") {
              output.pop();
            } else {
              output.push("..");
            }
          }
          trailingDirectory = i === last;
        } else {
          output.push(segment);
        }
      }
      if (trailingDirectory && output[output.length - 1] !== "..") {
        output.push("");
      }
      if (output.length === 0 || output[0] === "" || output[0].includes(":")) {
        output.unshift(".");
      }
      return output.join("/");
    }
    var HOST_DELIMS = { "@": "%40", "/": "%2F", "?": "%3F", "#": "%23", ":": "%3A" };
    var HOST_DELIM_RE = /[@/?#:]/g;
    var HOST_DELIM_NO_COLON_RE = /[@/?#]/g;
    function reescapeHostDelimiters(host, isIP) {
      const re = isIP ? HOST_DELIM_NO_COLON_RE : HOST_DELIM_RE;
      re.lastIndex = 0;
      return host.replace(re, (ch) => HOST_DELIMS[ch]);
    }
    function normalizePercentEncoding(input, decodeUnreserved = false) {
      if (input.indexOf("%") === -1) {
        return input;
      }
      let output = "";
      for (let i = 0; i < input.length; i++) {
        if (input[i] === "%" && i + 2 < input.length) {
          const hex = input.slice(i + 1, i + 3);
          if (isHexPair(hex)) {
            const normalizedHex = hex.toUpperCase();
            const decoded = String.fromCharCode(parseInt(normalizedHex, 16));
            if (decodeUnreserved && isUnreserved(decoded)) {
              output += decoded;
            } else {
              output += "%" + normalizedHex;
            }
            i += 2;
            continue;
          }
        }
        output += input[i];
      }
      return output;
    }
    function normalizePathEncoding(input) {
      let output = "";
      for (let i = 0; i < input.length; i++) {
        const ch = input[i];
        if (ch === "%" && i + 2 < input.length) {
          const hex = input.slice(i + 1, i + 3);
          if (isHexPair(hex)) {
            const normalizedHex = hex.toUpperCase();
            const decoded = String.fromCharCode(parseInt(normalizedHex, 16));
            if (decoded !== "." && isUnreserved(decoded)) {
              output += decoded;
            } else {
              output += "%" + normalizedHex;
            }
            i += 2;
            continue;
          }
        }
        if (isPathCharacter(ch)) {
          output += ch;
        } else {
          const code = input.charCodeAt(i);
          if (code < 128) {
            output += isEscapeSafe(code) ? ch : BYTE_HEX[code];
          } else if (code < 55296 || code > 57343) {
            output += percentEncodeNonAscii(code);
          } else if (code <= 56319 && i + 1 < input.length) {
            const low = input.charCodeAt(i + 1);
            if (low >= 56320 && low <= 57343) {
              output += percentEncodeNonAscii(65536 + (code - 55296 << 10) + (low - 56320));
              i++;
            } else {
              output += percentEncodeNonAscii(65533);
            }
          } else {
            output += percentEncodeNonAscii(65533);
          }
        }
      }
      return output;
    }
    function serializePathEncoding(input, pathNoScheme = false) {
      let output = "";
      let firstSegment = pathNoScheme && input[0] !== "/";
      for (let i = 0; i < input.length; i++) {
        const ch = input[i];
        if (ch === "%" && i + 2 < input.length) {
          const hex = input.slice(i + 1, i + 3);
          if (isHexPair(hex)) {
            output += "%" + hex.toUpperCase();
            i += 2;
            continue;
          }
        }
        if (ch === "/") {
          firstSegment = false;
        }
        if (isPathCharacter(ch) && (ch !== ":" || !firstSegment)) {
          output += ch;
        } else {
          const code = input.charCodeAt(i);
          if (code < 128) {
            output += BYTE_HEX[code];
          } else if (code < 55296 || code > 57343) {
            output += percentEncodeNonAscii(code);
          } else if (code <= 56319 && i + 1 < input.length) {
            const low = input.charCodeAt(i + 1);
            if (low >= 56320 && low <= 57343) {
              output += percentEncodeNonAscii(65536 + (code - 55296 << 10) + (low - 56320));
              i++;
            } else {
              output += percentEncodeNonAscii(65533);
            }
          } else {
            output += percentEncodeNonAscii(65533);
          }
        }
      }
      return output;
    }
    function encodeComponent(input, isAllowed) {
      let output = "";
      for (let i = 0; i < input.length; i++) {
        const ch = input[i];
        if (ch === "%" && i + 2 < input.length) {
          const hex = input.slice(i + 1, i + 3);
          if (isHexPair(hex)) {
            output += "%" + hex.toUpperCase();
            i += 2;
            continue;
          }
        }
        if (isAllowed(ch)) {
          output += ch;
        } else {
          const code = input.charCodeAt(i);
          if (code < 128) {
            output += BYTE_HEX[code];
          } else if (code < 55296 || code > 57343) {
            output += percentEncodeNonAscii(code);
          } else if (code <= 56319 && i + 1 < input.length) {
            const low = input.charCodeAt(i + 1);
            if (low >= 56320 && low <= 57343) {
              output += percentEncodeNonAscii(65536 + (code - 55296 << 10) + (low - 56320));
              i++;
            } else {
              output += percentEncodeNonAscii(65533);
            }
          } else {
            output += percentEncodeNonAscii(65533);
          }
        }
      }
      return output;
    }
    function encodeUserinfo(input) {
      return encodeComponent(input, isUserinfoCharacter);
    }
    function encodeQuery(input) {
      return encodeComponent(input, isQueryFragmentCharacter);
    }
    function encodeFragment(input) {
      return encodeComponent(input, isQueryFragmentCharacter);
    }
    function isEscapeSafe(cp) {
      return cp >= 48 && cp <= 57 || cp >= 65 && cp <= 90 || cp >= 97 && cp <= 122 || cp === 42 || cp === 43 || cp === 45 || cp === 46 || cp === 47 || cp === 64 || cp === 95;
    }
    function normalizeQueryFragmentEncoding(input) {
      let output = "";
      for (let i = 0; i < input.length; i++) {
        const ch = input[i];
        if (ch === "%" && i + 2 < input.length) {
          const hex = input.slice(i + 1, i + 3);
          if (isHexPair(hex)) {
            const normalizedHex = hex.toUpperCase();
            const decoded = String.fromCharCode(parseInt(normalizedHex, 16));
            if (isUnreserved(decoded)) {
              output += decoded;
            } else {
              output += "%" + normalizedHex;
            }
            i += 2;
            continue;
          }
        }
        if (isQueryFragmentCharacter(ch)) {
          output += ch;
        } else {
          const code = input.charCodeAt(i);
          if (code < 128) {
            output += isEscapeSafe(code) ? ch : BYTE_HEX[code];
          } else if (code < 55296 || code > 57343) {
            output += percentEncodeNonAscii(code);
          } else if (code <= 56319 && i + 1 < input.length) {
            const low = input.charCodeAt(i + 1);
            if (low >= 56320 && low <= 57343) {
              output += percentEncodeNonAscii(65536 + (code - 55296 << 10) + (low - 56320));
              i++;
            } else {
              output += percentEncodeNonAscii(65533);
            }
          } else {
            output += percentEncodeNonAscii(65533);
          }
        }
      }
      return output;
    }
    function escapePreservingEscapes(input) {
      let output = "";
      for (let i = 0; i < input.length; i++) {
        if (input[i] === "%" && i + 2 < input.length) {
          const hex = input.slice(i + 1, i + 3);
          if (isHexPair(hex)) {
            output += "%" + hex.toUpperCase();
            i += 2;
            continue;
          }
        }
        output += escape(input[i]);
      }
      return output;
    }
    function recomposeAuthority(component) {
      const uriTokens = [];
      if (component.userinfo !== void 0) {
        uriTokens.push(encodeUserinfo(component.userinfo));
        uriTokens.push("@");
      }
      if (component.host !== void 0) {
        let host = component.host;
        if (!isIPv4(host)) {
          let ipV6res = normalizeIPv6(host);
          if (ipV6res.isIPV6 !== true && ipV6res.isIPVFuture !== true) {
            host = normalizePercentEncoding(host, true);
            ipV6res = normalizeIPv6(host);
          }
          if (ipV6res.isIPV6 === true || ipV6res.isIPVFuture === true) {
            host = `[${ipV6res.escapedHost}]`;
          } else {
            host = reescapeHostDelimiters(host, false);
          }
        }
        uriTokens.push(host);
      }
      if (typeof component.port === "number" || typeof component.port === "string") {
        const port = String(component.port);
        if (!isPort(port)) {
          throw new TypeError("URI port is malformed.");
        }
        uriTokens.push(":");
        uriTokens.push(port);
      }
      return uriTokens.length ? uriTokens.join("") : void 0;
    }
    module.exports = {
      nonSimpleDomain,
      recomposeAuthority,
      reescapeHostDelimiters,
      normalizePercentEncoding,
      normalizePathEncoding,
      serializePathEncoding,
      normalizeQueryFragmentEncoding,
      encodeUserinfo,
      encodeQuery,
      encodeFragment,
      escapePreservingEscapes,
      removeDotSegments,
      removeDotSegmentsRelative,
      isIPv4,
      isUUID,
      normalizeIPv6,
      stringArrayToHexStripped
    };
  }
});

// node_modules/fast-uri/lib/schemes.js
var require_schemes = __commonJS({
  "node_modules/fast-uri/lib/schemes.js"(exports, module) {
    "use strict";
    var { isUUID } = require_utils();
    var URN_REG = /^([\da-z][\d\-a-z]{0,31}):((?:[\w!$'()*+,\-./:;=@]|%[\da-f]{2})+)$/iu;
    var supportedSchemeNames = (
      /** @type {const} */
      [
        "http",
        "https",
        "ws",
        "wss",
        "urn",
        "urn:uuid"
      ]
    );
    function isValidSchemeName(name) {
      return supportedSchemeNames.indexOf(
        /** @type {*} */
        name
      ) !== -1;
    }
    function wsIsSecure(wsComponent) {
      if (wsComponent.secure === true) {
        return true;
      } else if (wsComponent.secure === false) {
        return false;
      } else if (wsComponent.scheme) {
        return wsComponent.scheme.length === 3 && (wsComponent.scheme[0] === "w" || wsComponent.scheme[0] === "W") && (wsComponent.scheme[1] === "s" || wsComponent.scheme[1] === "S") && (wsComponent.scheme[2] === "s" || wsComponent.scheme[2] === "S");
      } else {
        return false;
      }
    }
    function httpParse(component) {
      if (!component.host) {
        component.error = component.error || "HTTP URIs must have a host.";
      }
      return component;
    }
    function httpSerialize(component) {
      const secure = String(component.scheme).toLowerCase() === "https";
      if (component.port === (secure ? 443 : 80) || component.port === "") {
        component.port = void 0;
      }
      if (!component.path) {
        component.path = "/";
      }
      return component;
    }
    function wsParse(wsComponent) {
      wsComponent.secure = wsIsSecure(wsComponent);
      wsComponent.resourceName = (wsComponent.path || "/") + (wsComponent.query ? "?" + wsComponent.query : "");
      wsComponent.path = void 0;
      wsComponent.query = void 0;
      return wsComponent;
    }
    function wsSerialize(wsComponent) {
      if (wsComponent.port === (wsIsSecure(wsComponent) ? 443 : 80) || wsComponent.port === "") {
        wsComponent.port = void 0;
      }
      if (typeof wsComponent.secure === "boolean") {
        wsComponent.scheme = wsComponent.secure ? "wss" : "ws";
        wsComponent.secure = void 0;
      }
      if (wsComponent.resourceName) {
        const queryIndex = wsComponent.resourceName.indexOf("?");
        const path = queryIndex === -1 ? wsComponent.resourceName : wsComponent.resourceName.slice(0, queryIndex);
        wsComponent.path = path && path !== "/" ? path : void 0;
        wsComponent.query = queryIndex === -1 ? void 0 : wsComponent.resourceName.slice(queryIndex + 1);
        wsComponent.resourceName = void 0;
      }
      wsComponent.fragment = void 0;
      return wsComponent;
    }
    function urnParse(urnComponent, options) {
      if (!urnComponent.path) {
        urnComponent.error = "URN can not be parsed";
        return urnComponent;
      }
      const matches = urnComponent.path.match(URN_REG);
      if (matches && matches[0] === urnComponent.path) {
        const scheme = options.scheme || urnComponent.scheme || "urn";
        urnComponent.nid = matches[1].toLowerCase();
        urnComponent.nss = matches[2];
        const urnScheme = `${scheme}:${options.nid || urnComponent.nid}`;
        const schemeHandler = getSchemeHandler(urnScheme);
        urnComponent.path = void 0;
        if (schemeHandler) {
          urnComponent = schemeHandler.parse(urnComponent, options);
        }
      } else {
        urnComponent.error = urnComponent.error || "URN can not be parsed.";
      }
      return urnComponent;
    }
    function urnSerialize(urnComponent, options) {
      if (urnComponent.nid === void 0) {
        throw new Error("URN without nid cannot be serialized");
      }
      const scheme = options.scheme || urnComponent.scheme || "urn";
      const nid = urnComponent.nid.toLowerCase();
      const urnScheme = `${scheme}:${options.nid || nid}`;
      const schemeHandler = getSchemeHandler(urnScheme);
      if (schemeHandler) {
        urnComponent = schemeHandler.serialize(urnComponent, options);
      }
      const uriComponent = urnComponent;
      const nss = urnComponent.nss;
      uriComponent.path = `${nid || options.nid}:${nss}`;
      options.skipEscape = true;
      return uriComponent;
    }
    function urnuuidParse(urnComponent, options) {
      const uuidComponent = urnComponent;
      uuidComponent.uuid = uuidComponent.nss;
      uuidComponent.nss = void 0;
      if (!options.tolerant && (!uuidComponent.uuid || !isUUID(uuidComponent.uuid))) {
        uuidComponent.error = uuidComponent.error || "UUID is not valid.";
      }
      return uuidComponent;
    }
    function urnuuidSerialize(uuidComponent) {
      const urnComponent = uuidComponent;
      urnComponent.nss = (uuidComponent.uuid || "").toLowerCase();
      return urnComponent;
    }
    var http = (
      /** @type {SchemeHandler} */
      {
        scheme: "http",
        domainHost: true,
        parse: httpParse,
        serialize: httpSerialize
      }
    );
    var https = (
      /** @type {SchemeHandler} */
      {
        scheme: "https",
        domainHost: http.domainHost,
        parse: httpParse,
        serialize: httpSerialize
      }
    );
    var ws = (
      /** @type {SchemeHandler} */
      {
        scheme: "ws",
        domainHost: true,
        parse: wsParse,
        serialize: wsSerialize
      }
    );
    var wss = (
      /** @type {SchemeHandler} */
      {
        scheme: "wss",
        domainHost: ws.domainHost,
        parse: ws.parse,
        serialize: ws.serialize
      }
    );
    var urn = (
      /** @type {SchemeHandler} */
      {
        scheme: "urn",
        parse: urnParse,
        serialize: urnSerialize,
        skipNormalize: true
      }
    );
    var urnuuid = (
      /** @type {SchemeHandler} */
      {
        scheme: "urn:uuid",
        parse: urnuuidParse,
        serialize: urnuuidSerialize,
        skipNormalize: true
      }
    );
    var SCHEMES = (
      /** @type {Record<SchemeName, SchemeHandler>} */
      {
        http,
        https,
        ws,
        wss,
        urn,
        "urn:uuid": urnuuid
      }
    );
    Object.setPrototypeOf(SCHEMES, null);
    function getSchemeHandler(scheme) {
      return scheme && (SCHEMES[
        /** @type {SchemeName} */
        scheme
      ] || SCHEMES[
        /** @type {SchemeName} */
        scheme.toLowerCase()
      ]) || void 0;
    }
    module.exports = {
      wsIsSecure,
      SCHEMES,
      isValidSchemeName,
      getSchemeHandler
    };
  }
});

// node_modules/fast-uri/index.js
var require_fast_uri = __commonJS({
  "node_modules/fast-uri/index.js"(exports, module) {
    "use strict";
    var { normalizeIPv6, removeDotSegments, removeDotSegmentsRelative, recomposeAuthority, normalizePercentEncoding, normalizePathEncoding, serializePathEncoding, normalizeQueryFragmentEncoding, encodeQuery, encodeFragment, reescapeHostDelimiters, isIPv4, nonSimpleDomain } = require_utils();
    var { SCHEMES, getSchemeHandler } = require_schemes();
    var VALID_SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*$/u;
    var MALFORMED_SCHEME_ERROR = "URI scheme is malformed.";
    var MALFORMED_HOST_ERROR = "URI host is malformed.";
    var FORBIDDEN_DOMAIN_HOST_CHARACTER = /[\0-\x20"#/:<>?@[\\\]^`{|}\x7F]/u;
    function validateScheme(scheme) {
      const stringScheme = String(scheme);
      if (!VALID_SCHEME.test(stringScheme)) {
        throw new TypeError(MALFORMED_SCHEME_ERROR);
      }
      return stringScheme;
    }
    function normalize(uri, options) {
      if (typeof uri === "string") {
        uri = /** @type {T} */
        normalizeString(uri, options);
      } else if (typeof uri === "object") {
        uri = /** @type {T} */
        parse(serialize(uri, options), options);
      }
      return uri;
    }
    function resolve2(baseURI, relativeURI, options) {
      const schemelessOptions = options ? Object.assign({ scheme: "null" }, options) : { scheme: "null" };
      const {
        parsed: baseParsed,
        malformedAuthorityOrPort: baseMalformed,
        malformedPercentEncoding: baseMalformedPercentEncoding,
        malformedSchemeSpecific: baseMalformedSchemeSpecific,
        malformedHost: baseMalformedHost,
        malformedScheme: baseMalformedScheme
      } = parseWithStatus(baseURI, schemelessOptions);
      const {
        parsed: relativeParsed,
        malformedAuthorityOrPort: relativeMalformed,
        malformedPercentEncoding: relativeMalformedPercentEncoding,
        malformedSchemeSpecific: relativeMalformedSchemeSpecific,
        malformedHost: relativeMalformedHost,
        malformedScheme: relativeMalformedScheme
      } = parseWithStatus(relativeURI, schemelessOptions);
      if (baseMalformed || relativeMalformed || baseMalformedPercentEncoding || relativeMalformedPercentEncoding || baseMalformedSchemeSpecific || relativeMalformedSchemeSpecific || baseMalformedHost || relativeMalformedHost || baseMalformedScheme || relativeMalformedScheme) {
        throw new Error(baseParsed.error || relativeParsed.error || "URI is malformed.");
      }
      const resolved = resolveComponent(baseParsed, relativeParsed, schemelessOptions, true);
      const resolvedSchemeHandler = getSchemeHandler(options && options.scheme || resolved.scheme);
      const resolvedHost = resolved.host;
      const resolvedHostIsIP = resolvedHost !== void 0 && resolvedHost !== "" && (isIPv4(resolvedHost) || normalizeIPv6(resolvedHost).isIPV6);
      if (hasForbiddenDomainHost(resolved, options || {}, resolvedSchemeHandler, resolvedHostIsIP)) {
        throw new Error(MALFORMED_HOST_ERROR);
      }
      canonicalizeHost(resolved, options || {}, resolvedSchemeHandler, resolvedHostIsIP);
      const encodedASCIIHost = resolvedHost && resolvedHost.indexOf("%") !== -1 && !new RegExp("\\P{ASCII}", "u").test(resolvedHost);
      if (resolved.error && !encodedASCIIHost) {
        throw new Error(resolved.error);
      }
      schemelessOptions.skipEscape = true;
      return serialize(resolved, schemelessOptions);
    }
    function resolveComponent(base, relative, options, skipNormalization) {
      const target = {};
      if (!skipNormalization) {
        base = parse(serialize(base, options), options);
        relative = parse(serialize(relative, options), options);
      }
      options = options || {};
      if (!options.tolerant && relative.scheme) {
        target.scheme = relative.scheme;
        target.userinfo = relative.userinfo;
        target.host = relative.host;
        target.port = relative.port;
        target.path = removeDotSegments(relative.path || "");
        target.query = relative.query;
      } else {
        if (relative.userinfo !== void 0 || relative.host !== void 0 || relative.port !== void 0) {
          target.userinfo = relative.userinfo;
          target.host = relative.host;
          target.port = relative.port;
          target.path = removeDotSegments(relative.path || "");
          target.query = relative.query;
        } else {
          if (!relative.path) {
            target.path = base.path;
            if (relative.query !== void 0) {
              target.query = relative.query;
            } else {
              target.query = base.query;
            }
          } else {
            if (relative.path[0] === "/") {
              target.path = removeDotSegments(relative.path);
            } else {
              const baseHasAuthority = base.userinfo !== void 0 || base.host !== void 0 || base.port !== void 0;
              if (baseHasAuthority && !base.path) {
                target.path = "/" + relative.path;
              } else if (!base.path) {
                target.path = relative.path;
              } else {
                target.path = base.path.slice(0, base.path.lastIndexOf("/") + 1) + relative.path;
              }
              target.path = base.scheme === void 0 && !baseHasAuthority && target.path[0] !== "/" ? removeDotSegmentsRelative(target.path) : removeDotSegments(target.path);
            }
            target.query = relative.query;
          }
          target.userinfo = base.userinfo;
          target.host = base.host;
          target.port = base.port;
        }
        target.scheme = base.scheme;
      }
      target.fragment = relative.fragment;
      return target;
    }
    function equal(uriA, uriB, options) {
      const normalizedA = normalizeComparableURI(uriA, options);
      const normalizedB = normalizeComparableURI(uriB, options);
      return normalizedA !== void 0 && normalizedB !== void 0 && normalizedA === normalizedB;
    }
    function serialize(cmpts, opts) {
      const component = {
        host: cmpts.host,
        scheme: cmpts.scheme,
        userinfo: cmpts.userinfo,
        port: cmpts.port,
        path: cmpts.path,
        query: cmpts.query,
        nid: cmpts.nid,
        nss: cmpts.nss,
        uuid: cmpts.uuid,
        fragment: cmpts.fragment,
        reference: cmpts.reference,
        resourceName: cmpts.resourceName,
        secure: cmpts.secure,
        error: ""
      };
      const options = Object.assign({}, opts);
      const uriTokens = [];
      if (component.scheme) {
        component.scheme = validateScheme(component.scheme);
      }
      const schemeHandler = getSchemeHandler(options.scheme || component.scheme);
      if (schemeHandler && schemeHandler.serialize) schemeHandler.serialize(component, options);
      const hasAuthority = component.userinfo !== void 0 || component.host !== void 0 || component.port !== void 0;
      const schemelessReference = (component.scheme === void 0 || options.reference === "suffix") && !hasAuthority;
      const pathNoScheme = !options.skipEscape && schemelessReference;
      if (component.path !== void 0) {
        if (!options.skipEscape) {
          component.path = serializePathEncoding(component.path, pathNoScheme);
        } else {
          component.path = normalizePercentEncoding(component.path);
        }
      }
      if (options.reference !== "suffix" && component.scheme) {
        component.scheme = validateScheme(component.scheme);
        uriTokens.push(component.scheme, ":");
      }
      const authority = recomposeAuthority(component);
      if (authority !== void 0) {
        if (options.reference !== "suffix") {
          uriTokens.push("//");
        }
        uriTokens.push(authority);
        if (component.path && component.path[0] !== "/") {
          uriTokens.push("/");
        }
      }
      if (component.path !== void 0) {
        let s = component.path;
        if (!options.absolutePath && (!schemeHandler || !schemeHandler.absolutePath)) {
          s = schemelessReference && s[0] !== "/" ? removeDotSegmentsRelative(s) : removeDotSegments(s);
        }
        if (schemelessReference) {
          s = serializePathEncoding(s, true);
        }
        if (authority === void 0 && s[0] === "/" && s[1] === "/") {
          s = "/%2F" + s.slice(2);
        }
        uriTokens.push(s);
      }
      if (component.query !== void 0) {
        uriTokens.push("?", encodeQuery(component.query));
      }
      if (component.fragment !== void 0) {
        uriTokens.push("#", encodeFragment(component.fragment));
      }
      return uriTokens.join("");
    }
    var URI_PARSE = /^(?:([^#/:?]+):)?(?:\/\/((?:([^#/?@]*)@)?(\[[^#/?\]]+\]|[^#/:?]*)(?::(\d*))?))?([^#?]*)(?:\?([^#]*))?(?:#((?:.|[\n\r])*))?/u;
    var AUTHORITY_PREFIX = /^(?:[^#/:?]+:)?\/\/([^/?#]*)/;
    var AUTHORITY_INTRODUCER_REGION = /^(?:[^#/:?]+:)?([/\\\t\n\r]*)/;
    function getParseError(parsed, matches) {
      if (matches[2] !== void 0 && parsed.path && parsed.path[0] !== "/") {
        return 'URI path must start with "/" when authority is present.';
      }
      if (typeof parsed.port === "number" && (parsed.port < 0 || parsed.port > 65535)) {
        return "URI port is malformed.";
      }
      return void 0;
    }
    function hasMalformedPercentEncoding(component) {
      if (component === void 0) return false;
      let percent = component.indexOf("%");
      while (percent !== -1) {
        if (percent + 2 >= component.length || !/^[\da-f]{2}$/iu.test(component.slice(percent + 1, percent + 3))) {
          return true;
        }
        percent = component.indexOf("%", percent + 3);
      }
      return false;
    }
    function isIPLiteral(host) {
      return host[0] === "[" && host[host.length - 1] === "]";
    }
    function hasMalformedComponentPercentEncoding(matches) {
      const host = matches[4];
      return hasMalformedPercentEncoding(matches[3]) || host !== void 0 && !isIPLiteral(host) && hasMalformedPercentEncoding(host) || hasMalformedPercentEncoding(matches[6]) || hasMalformedPercentEncoding(matches[7]) || hasMalformedPercentEncoding(matches[8]);
    }
    function canonicalizeHost(parsed, options, schemeHandler, isIP) {
      if (hasForbiddenDomainHost(parsed, options, schemeHandler, isIP)) {
        parsed.error = parsed.error || MALFORMED_HOST_ERROR;
        return true;
      }
      if (!options.unicodeSupport && (!schemeHandler || !schemeHandler.unicodeSupport) && parsed.host && !isIPLiteral(parsed.host) && (options.domainHost || schemeHandler && schemeHandler.domainHost) && isIP === false && nonSimpleDomain(parsed.host)) {
        let url;
        try {
          url = new URL("http://" + parsed.host);
        } catch (e) {
          parsed.error = parsed.error || "Host's domain name can not be converted to ASCII: " + e;
          return true;
        }
        if (!isHostOnlyURL(url)) {
          parsed.error = parsed.error || MALFORMED_HOST_ERROR;
          return true;
        }
        parsed.host = url.hostname;
      }
      return false;
    }
    function hasForbiddenDomainHost(parsed, options, schemeHandler, isIP) {
      return Boolean(
        parsed.host && isIP === false && !isIPLiteral(parsed.host) && (options.domainHost || schemeHandler && schemeHandler.domainHost) && FORBIDDEN_DOMAIN_HOST_CHARACTER.test(parsed.host)
      );
    }
    function isHostOnlyURL(url) {
      return url.username === "" && url.password === "" && url.port === "" && url.pathname === "/" && url.search === "" && url.hash === "" && url.hostname !== "";
    }
    function parseWithStatus(uri, opts) {
      const options = Object.assign({}, opts);
      const parsed = {
        scheme: void 0,
        userinfo: void 0,
        host: "",
        port: void 0,
        path: "",
        query: void 0,
        fragment: void 0
      };
      let malformedAuthorityOrPort = false;
      let malformedPercentEncoding = false;
      let malformedSchemeSpecific = false;
      let malformedHost = false;
      let malformedIPLiteral = false;
      let malformedScheme = false;
      let isIP = false;
      if (options.reference === "suffix") {
        if (options.scheme) {
          uri = options.scheme + ":" + uri;
        } else {
          uri = "//" + uri;
        }
      }
      const authorityMatch = uri.match(AUTHORITY_PREFIX);
      if (authorityMatch !== null && authorityMatch[1].indexOf("\\") !== -1) {
        parsed.error = "URI authority must not contain a literal backslash.";
        malformedAuthorityOrPort = true;
      }
      const introducerMatch = uri.match(AUTHORITY_INTRODUCER_REGION);
      if (introducerMatch !== null) {
        const region = introducerMatch[1];
        const normalizedRegion = region.replace(/[\t\n\r]/g, "");
        if (normalizedRegion.length >= 2) {
          if (normalizedRegion.slice(0, 2) !== "//") {
            parsed.error = parsed.error || "URI authority must not contain a literal backslash.";
            malformedAuthorityOrPort = true;
          } else if (region.length !== normalizedRegion.length) {
            parsed.error = parsed.error || "URI authority introducer must not contain whitespace.";
            malformedAuthorityOrPort = true;
          }
        }
      }
      const matches = uri.match(URI_PARSE);
      if (matches) {
        parsed.scheme = matches[1];
        parsed.userinfo = matches[3];
        parsed.host = matches[4];
        parsed.port = parseInt(matches[5], 10);
        parsed.path = matches[6] || "";
        parsed.query = matches[7];
        parsed.fragment = matches[8];
        if (parsed.scheme !== void 0) {
          if (VALID_SCHEME.test(parsed.scheme)) {
            parsed.scheme = parsed.scheme.toLowerCase();
          } else {
            parsed.error = parsed.error || MALFORMED_SCHEME_ERROR;
            malformedScheme = true;
          }
        }
        malformedPercentEncoding = hasMalformedComponentPercentEncoding(matches);
        if (malformedPercentEncoding) {
          parsed.error = parsed.error || "URI contains malformed percent-encoding.";
        }
        if (isNaN(parsed.port)) {
          parsed.port = matches[5];
        }
        const parseError = getParseError(parsed, matches);
        if (parseError !== void 0) {
          parsed.error = parsed.error || parseError;
          malformedAuthorityOrPort = true;
        }
        if (parsed.host) {
          const ipv4result = isIPv4(parsed.host);
          if (ipv4result === false) {
            const bracketedIPLiteral = isIPLiteral(parsed.host);
            const hasIPLiteralBracket = parsed.host.indexOf("[") !== -1 || parsed.host.indexOf("]") !== -1;
            const ipv6result = normalizeIPv6(parsed.host);
            isIP = ipv6result.isIPV6 || ipv6result.isIPVFuture === true;
            malformedIPLiteral = hasIPLiteralBracket && (!bracketedIPLiteral || ipv6result.error === true);
            parsed.host = isIP ? ipv6result.host : ipv6result.host.toLowerCase();
            if (malformedIPLiteral) {
              parsed.error = parsed.error || MALFORMED_HOST_ERROR;
              malformedAuthorityOrPort = true;
            }
          } else {
            isIP = true;
          }
        }
        if (parsed.scheme === void 0 && parsed.userinfo === void 0 && parsed.host === void 0 && parsed.port === void 0 && parsed.query === void 0 && !parsed.path) {
          parsed.reference = "same-document";
        } else if (parsed.scheme === void 0) {
          parsed.reference = "relative";
        } else if (parsed.fragment === void 0) {
          parsed.reference = "absolute";
        } else {
          parsed.reference = "uri";
        }
        if (options.reference && options.reference !== "suffix" && options.reference !== parsed.reference) {
          parsed.error = parsed.error || "URI is not a " + options.reference + " reference.";
        }
        const schemeHandler = getSchemeHandler(options.scheme || parsed.scheme);
        if (!malformedIPLiteral) {
          malformedHost = canonicalizeHost(parsed, options, schemeHandler, isIP);
        }
        if (uri.indexOf("%") !== -1 && parsed.host !== void 0 && !malformedIPLiteral) {
          let host = isIP ? parsed.host : normalizePercentEncoding(parsed.host, true);
          if (!isIP) {
            host = normalizePercentEncoding(host.toLowerCase());
          }
          parsed.host = isIP || options.scheme !== "null" ? reescapeHostDelimiters(host, isIP) : host;
        }
        if (!schemeHandler || schemeHandler && !schemeHandler.skipNormalize) {
          if (parsed.path) {
            parsed.path = normalizePathEncoding(parsed.path);
          }
          if (parsed.query) {
            parsed.query = normalizeQueryFragmentEncoding(parsed.query);
          }
          if (parsed.fragment) {
            parsed.fragment = normalizeQueryFragmentEncoding(parsed.fragment);
          }
        }
        if (schemeHandler && schemeHandler.parse) {
          schemeHandler.parse(parsed, options);
          if (schemeHandler === SCHEMES.urn && parsed.nid === void 0) {
            malformedSchemeSpecific = true;
          }
        }
      } else {
        parsed.error = parsed.error || "URI can not be parsed.";
      }
      return { parsed, malformedAuthorityOrPort, malformedPercentEncoding, malformedSchemeSpecific, malformedHost, malformedScheme };
    }
    function parse(uri, opts) {
      return parseWithStatus(uri, opts).parsed;
    }
    function normalizeString(uri, opts) {
      return normalizeStringWithStatus(uri, opts).normalized;
    }
    function normalizeStringWithStatus(uri, opts) {
      const { parsed, malformedAuthorityOrPort, malformedPercentEncoding, malformedSchemeSpecific, malformedHost, malformedScheme } = parseWithStatus(uri, opts);
      return {
        normalized: malformedAuthorityOrPort || malformedPercentEncoding || malformedSchemeSpecific || malformedHost || malformedScheme ? uri : serialize(parsed, opts),
        malformedAuthorityOrPort,
        malformedPercentEncoding,
        malformedSchemeSpecific,
        malformedHost,
        malformedScheme
      };
    }
    function normalizeComparableURI(uri, opts) {
      if (typeof uri !== "string" && typeof uri !== "object") {
        return void 0;
      }
      let value;
      try {
        value = typeof uri === "string" ? uri : serialize(uri, opts);
      } catch {
        return void 0;
      }
      const { normalized, malformedAuthorityOrPort, malformedPercentEncoding, malformedSchemeSpecific, malformedHost, malformedScheme } = normalizeStringWithStatus(value, opts);
      return malformedAuthorityOrPort || malformedPercentEncoding || malformedSchemeSpecific || malformedHost || malformedScheme ? void 0 : normalized;
    }
    var fastUri = {
      SCHEMES,
      normalize,
      resolve: resolve2,
      resolveComponent,
      equal,
      serialize,
      parse
    };
    module.exports = fastUri;
    module.exports.default = fastUri;
    module.exports.fastUri = fastUri;
  }
});

// node_modules/ajv/dist/runtime/uri.js
var require_uri = __commonJS({
  "node_modules/ajv/dist/runtime/uri.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var uri = require_fast_uri();
    uri.code = 'require("ajv/dist/runtime/uri").default';
    exports.default = uri;
  }
});

// node_modules/ajv/dist/core.js
var require_core = __commonJS({
  "node_modules/ajv/dist/core.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.CodeGen = exports.Name = exports.nil = exports.stringify = exports.str = exports._ = exports.KeywordCxt = void 0;
    var validate_1 = require_validate();
    Object.defineProperty(exports, "KeywordCxt", { enumerable: true, get: function() {
      return validate_1.KeywordCxt;
    } });
    var codegen_1 = require_codegen();
    Object.defineProperty(exports, "_", { enumerable: true, get: function() {
      return codegen_1._;
    } });
    Object.defineProperty(exports, "str", { enumerable: true, get: function() {
      return codegen_1.str;
    } });
    Object.defineProperty(exports, "stringify", { enumerable: true, get: function() {
      return codegen_1.stringify;
    } });
    Object.defineProperty(exports, "nil", { enumerable: true, get: function() {
      return codegen_1.nil;
    } });
    Object.defineProperty(exports, "Name", { enumerable: true, get: function() {
      return codegen_1.Name;
    } });
    Object.defineProperty(exports, "CodeGen", { enumerable: true, get: function() {
      return codegen_1.CodeGen;
    } });
    var validation_error_1 = require_validation_error();
    var ref_error_1 = require_ref_error();
    var rules_1 = require_rules();
    var compile_1 = require_compile();
    var codegen_2 = require_codegen();
    var resolve_1 = require_resolve();
    var dataType_1 = require_dataType();
    var util_1 = require_util();
    var $dataRefSchema = require_data();
    var uri_1 = require_uri();
    var defaultRegExp = (str, flags) => new RegExp(str, flags);
    defaultRegExp.code = "new RegExp";
    var META_IGNORE_OPTIONS = ["removeAdditional", "useDefaults", "coerceTypes"];
    var EXT_SCOPE_NAMES = /* @__PURE__ */ new Set([
      "validate",
      "serialize",
      "parse",
      "wrapper",
      "root",
      "schema",
      "keyword",
      "pattern",
      "formats",
      "validate$data",
      "func",
      "obj",
      "Error"
    ]);
    var removedOptions = {
      errorDataPath: "",
      format: "`validateFormats: false` can be used instead.",
      nullable: '"nullable" keyword is supported by default.',
      jsonPointers: "Deprecated jsPropertySyntax can be used instead.",
      extendRefs: "Deprecated ignoreKeywordsWithRef can be used instead.",
      missingRefs: "Pass empty schema with $id that should be ignored to ajv.addSchema.",
      processCode: "Use option `code: {process: (code, schemaEnv: object) => string}`",
      sourceCode: "Use option `code: {source: true}`",
      strictDefaults: "It is default now, see option `strict`.",
      strictKeywords: "It is default now, see option `strict`.",
      uniqueItems: '"uniqueItems" keyword is always validated.',
      unknownFormats: "Disable strict mode or pass `true` to `ajv.addFormat` (or `formats` option).",
      cache: "Map is used as cache, schema object as key.",
      serialize: "Map is used as cache, schema object as key.",
      ajvErrors: "It is default now."
    };
    var deprecatedOptions = {
      ignoreKeywordsWithRef: "",
      jsPropertySyntax: "",
      unicode: '"minLength"/"maxLength" account for unicode characters by default.'
    };
    var MAX_EXPRESSION = 200;
    function requiredOptions(o) {
      var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q, _r, _s, _t, _u, _v, _w, _x, _y, _z, _0;
      const s = o.strict;
      const _optz = (_a = o.code) === null || _a === void 0 ? void 0 : _a.optimize;
      const optimize = _optz === true || _optz === void 0 ? 1 : _optz || 0;
      const regExp = (_c = (_b = o.code) === null || _b === void 0 ? void 0 : _b.regExp) !== null && _c !== void 0 ? _c : defaultRegExp;
      const uriResolver = (_d = o.uriResolver) !== null && _d !== void 0 ? _d : uri_1.default;
      return {
        strictSchema: (_f = (_e = o.strictSchema) !== null && _e !== void 0 ? _e : s) !== null && _f !== void 0 ? _f : true,
        strictNumbers: (_h = (_g = o.strictNumbers) !== null && _g !== void 0 ? _g : s) !== null && _h !== void 0 ? _h : true,
        strictTypes: (_k = (_j = o.strictTypes) !== null && _j !== void 0 ? _j : s) !== null && _k !== void 0 ? _k : "log",
        strictTuples: (_m = (_l = o.strictTuples) !== null && _l !== void 0 ? _l : s) !== null && _m !== void 0 ? _m : "log",
        strictRequired: (_p = (_o = o.strictRequired) !== null && _o !== void 0 ? _o : s) !== null && _p !== void 0 ? _p : false,
        code: o.code ? { ...o.code, optimize, regExp } : { optimize, regExp },
        loopRequired: (_q = o.loopRequired) !== null && _q !== void 0 ? _q : MAX_EXPRESSION,
        loopEnum: (_r = o.loopEnum) !== null && _r !== void 0 ? _r : MAX_EXPRESSION,
        meta: (_s = o.meta) !== null && _s !== void 0 ? _s : true,
        messages: (_t = o.messages) !== null && _t !== void 0 ? _t : true,
        inlineRefs: (_u = o.inlineRefs) !== null && _u !== void 0 ? _u : true,
        schemaId: (_v = o.schemaId) !== null && _v !== void 0 ? _v : "$id",
        addUsedSchema: (_w = o.addUsedSchema) !== null && _w !== void 0 ? _w : true,
        validateSchema: (_x = o.validateSchema) !== null && _x !== void 0 ? _x : true,
        validateFormats: (_y = o.validateFormats) !== null && _y !== void 0 ? _y : true,
        unicodeRegExp: (_z = o.unicodeRegExp) !== null && _z !== void 0 ? _z : true,
        int32range: (_0 = o.int32range) !== null && _0 !== void 0 ? _0 : true,
        uriResolver
      };
    }
    var Ajv2 = class {
      constructor(opts = {}) {
        this.schemas = {};
        this.refs = {};
        this.formats = /* @__PURE__ */ Object.create(null);
        this._compilations = /* @__PURE__ */ new Set();
        this._loading = {};
        this._cache = /* @__PURE__ */ new Map();
        opts = this.opts = { ...opts, ...requiredOptions(opts) };
        const { es5, lines } = this.opts.code;
        this.scope = new codegen_2.ValueScope({ scope: {}, prefixes: EXT_SCOPE_NAMES, es5, lines });
        this.logger = getLogger(opts.logger);
        const formatOpt = opts.validateFormats;
        opts.validateFormats = false;
        this.RULES = (0, rules_1.getRules)();
        checkOptions.call(this, removedOptions, opts, "NOT SUPPORTED");
        checkOptions.call(this, deprecatedOptions, opts, "DEPRECATED", "warn");
        this._metaOpts = getMetaSchemaOptions.call(this);
        if (opts.formats)
          addInitialFormats.call(this);
        this._addVocabularies();
        this._addDefaultMetaSchema();
        if (opts.keywords)
          addInitialKeywords.call(this, opts.keywords);
        if (typeof opts.meta == "object")
          this.addMetaSchema(opts.meta);
        addInitialSchemas.call(this);
        opts.validateFormats = formatOpt;
      }
      _addVocabularies() {
        this.addKeyword("$async");
      }
      _addDefaultMetaSchema() {
        const { $data, meta, schemaId } = this.opts;
        let _dataRefSchema = $dataRefSchema;
        if (schemaId === "id") {
          _dataRefSchema = { ...$dataRefSchema };
          _dataRefSchema.id = _dataRefSchema.$id;
          delete _dataRefSchema.$id;
        }
        if (meta && $data)
          this.addMetaSchema(_dataRefSchema, _dataRefSchema[schemaId], false);
      }
      defaultMeta() {
        const { meta, schemaId } = this.opts;
        return this.opts.defaultMeta = typeof meta == "object" ? meta[schemaId] || meta : void 0;
      }
      validate(schemaKeyRef, data) {
        let v;
        if (typeof schemaKeyRef == "string") {
          v = this.getSchema(schemaKeyRef);
          if (!v)
            throw new Error(`no schema with key or ref "${schemaKeyRef}"`);
        } else {
          v = this.compile(schemaKeyRef);
        }
        const valid = v(data);
        if (!("$async" in v))
          this.errors = v.errors;
        return valid;
      }
      compile(schema, _meta) {
        const sch = this._addSchema(schema, _meta);
        return sch.validate || this._compileSchemaEnv(sch);
      }
      compileAsync(schema, meta) {
        if (typeof this.opts.loadSchema != "function") {
          throw new Error("options.loadSchema should be a function");
        }
        const { loadSchema } = this.opts;
        return runCompileAsync.call(this, schema, meta);
        async function runCompileAsync(_schema, _meta) {
          await loadMetaSchema.call(this, _schema.$schema);
          const sch = this._addSchema(_schema, _meta);
          return sch.validate || _compileAsync.call(this, sch);
        }
        async function loadMetaSchema($ref) {
          if ($ref && !this.getSchema($ref)) {
            await runCompileAsync.call(this, { $ref }, true);
          }
        }
        async function _compileAsync(sch) {
          try {
            return this._compileSchemaEnv(sch);
          } catch (e) {
            if (!(e instanceof ref_error_1.default))
              throw e;
            checkLoaded.call(this, e);
            await loadMissingSchema.call(this, e.missingSchema);
            return _compileAsync.call(this, sch);
          }
        }
        function checkLoaded({ missingSchema: ref, missingRef }) {
          if (this.refs[ref]) {
            throw new Error(`AnySchema ${ref} is loaded but ${missingRef} cannot be resolved`);
          }
        }
        async function loadMissingSchema(ref) {
          const _schema = await _loadSchema.call(this, ref);
          if (!this.refs[ref])
            await loadMetaSchema.call(this, _schema.$schema);
          if (!this.refs[ref])
            this.addSchema(_schema, ref, meta);
        }
        async function _loadSchema(ref) {
          const p = this._loading[ref];
          if (p)
            return p;
          try {
            return await (this._loading[ref] = loadSchema(ref));
          } finally {
            delete this._loading[ref];
          }
        }
      }
      // Adds schema to the instance
      addSchema(schema, key3, _meta, _validateSchema = this.opts.validateSchema) {
        if (Array.isArray(schema)) {
          for (const sch of schema)
            this.addSchema(sch, void 0, _meta, _validateSchema);
          return this;
        }
        let id;
        if (typeof schema === "object") {
          const { schemaId } = this.opts;
          id = schema[schemaId];
          if (id !== void 0 && typeof id != "string") {
            throw new Error(`schema ${schemaId} must be string`);
          }
        }
        key3 = (0, resolve_1.normalizeId)(key3 || id);
        this._checkUnique(key3);
        this.schemas[key3] = this._addSchema(schema, _meta, key3, _validateSchema, true);
        return this;
      }
      // Add schema that will be used to validate other schemas
      // options in META_IGNORE_OPTIONS are alway set to false
      addMetaSchema(schema, key3, _validateSchema = this.opts.validateSchema) {
        this.addSchema(schema, key3, true, _validateSchema);
        return this;
      }
      //  Validate schema against its meta-schema
      validateSchema(schema, throwOrLogError) {
        if (typeof schema == "boolean")
          return true;
        let $schema;
        $schema = schema.$schema;
        if ($schema !== void 0 && typeof $schema != "string") {
          throw new Error("$schema must be a string");
        }
        $schema = $schema || this.opts.defaultMeta || this.defaultMeta();
        if (!$schema) {
          this.logger.warn("meta-schema not available");
          this.errors = null;
          return true;
        }
        const valid = this.validate($schema, schema);
        if (!valid && throwOrLogError) {
          const message = "schema is invalid: " + this.errorsText();
          if (this.opts.validateSchema === "log")
            this.logger.error(message);
          else
            throw new Error(message);
        }
        return valid;
      }
      // Get compiled schema by `key` or `ref`.
      // (`key` that was passed to `addSchema` or full schema reference - `schema.$id` or resolved id)
      getSchema(keyRef) {
        let sch;
        while (typeof (sch = getSchEnv.call(this, keyRef)) == "string")
          keyRef = sch;
        if (sch === void 0) {
          const { schemaId } = this.opts;
          const root = new compile_1.SchemaEnv({ schema: {}, schemaId });
          sch = compile_1.resolveSchema.call(this, root, keyRef);
          if (!sch)
            return;
          this.refs[keyRef] = sch;
        }
        return sch.validate || this._compileSchemaEnv(sch);
      }
      // Remove cached schema(s).
      // If no parameter is passed all schemas but meta-schemas are removed.
      // If RegExp is passed all schemas with key/id matching pattern but meta-schemas are removed.
      // Even if schema is referenced by other schemas it still can be removed as other schemas have local references.
      removeSchema(schemaKeyRef) {
        if (schemaKeyRef instanceof RegExp) {
          this._removeAllSchemas(this.schemas, schemaKeyRef);
          this._removeAllSchemas(this.refs, schemaKeyRef);
          return this;
        }
        switch (typeof schemaKeyRef) {
          case "undefined":
            this._removeAllSchemas(this.schemas);
            this._removeAllSchemas(this.refs);
            this._cache.clear();
            return this;
          case "string": {
            const sch = getSchEnv.call(this, schemaKeyRef);
            if (typeof sch == "object")
              this._cache.delete(sch.schema);
            delete this.schemas[schemaKeyRef];
            delete this.refs[schemaKeyRef];
            return this;
          }
          case "object": {
            const cacheKey = schemaKeyRef;
            this._cache.delete(cacheKey);
            let id = schemaKeyRef[this.opts.schemaId];
            if (id) {
              id = (0, resolve_1.normalizeId)(id);
              delete this.schemas[id];
              delete this.refs[id];
            }
            return this;
          }
          default:
            throw new Error("ajv.removeSchema: invalid parameter");
        }
      }
      // add "vocabulary" - a collection of keywords
      addVocabulary(definitions) {
        for (const def of definitions)
          this.addKeyword(def);
        return this;
      }
      addKeyword(kwdOrDef, def) {
        let keyword;
        if (typeof kwdOrDef == "string") {
          keyword = kwdOrDef;
          if (typeof def == "object") {
            this.logger.warn("these parameters are deprecated, see docs for addKeyword");
            def.keyword = keyword;
          }
        } else if (typeof kwdOrDef == "object" && def === void 0) {
          def = kwdOrDef;
          keyword = def.keyword;
          if (Array.isArray(keyword) && !keyword.length) {
            throw new Error("addKeywords: keyword must be string or non-empty array");
          }
        } else {
          throw new Error("invalid addKeywords parameters");
        }
        checkKeyword.call(this, keyword, def);
        if (!def) {
          (0, util_1.eachItem)(keyword, (kwd) => addRule.call(this, kwd));
          return this;
        }
        keywordMetaschema.call(this, def);
        const definition = {
          ...def,
          type: (0, dataType_1.getJSONTypes)(def.type),
          schemaType: (0, dataType_1.getJSONTypes)(def.schemaType)
        };
        (0, util_1.eachItem)(keyword, definition.type.length === 0 ? (k) => addRule.call(this, k, definition) : (k) => definition.type.forEach((t) => addRule.call(this, k, definition, t)));
        return this;
      }
      getKeyword(keyword) {
        const rule = this.RULES.all[keyword];
        return typeof rule == "object" ? rule.definition : !!rule;
      }
      // Remove keyword
      removeKeyword(keyword) {
        const { RULES } = this;
        delete RULES.keywords[keyword];
        delete RULES.all[keyword];
        for (const group of RULES.rules) {
          const i = group.rules.findIndex((rule) => rule.keyword === keyword);
          if (i >= 0)
            group.rules.splice(i, 1);
        }
        return this;
      }
      // Add format
      addFormat(name, format) {
        if (typeof format == "string")
          format = new RegExp(format);
        this.formats[name] = format;
        return this;
      }
      errorsText(errors = this.errors, { separator = ", ", dataVar = "data" } = {}) {
        if (!errors || errors.length === 0)
          return "No errors";
        return errors.map((e) => `${dataVar}${e.instancePath} ${e.message}`).reduce((text, msg) => text + separator + msg);
      }
      $dataMetaSchema(metaSchema, keywordsJsonPointers) {
        const rules = this.RULES.all;
        metaSchema = JSON.parse(JSON.stringify(metaSchema));
        for (const jsonPointer of keywordsJsonPointers) {
          const segments = jsonPointer.split("/").slice(1);
          let keywords = metaSchema;
          for (const seg of segments)
            keywords = keywords[seg];
          for (const key3 in rules) {
            const rule = rules[key3];
            if (typeof rule != "object")
              continue;
            const { $data } = rule.definition;
            const schema = keywords[key3];
            if ($data && schema)
              keywords[key3] = schemaOrData(schema);
          }
        }
        return metaSchema;
      }
      _removeAllSchemas(schemas, regex) {
        for (const keyRef in schemas) {
          const sch = schemas[keyRef];
          if (!regex || regex.test(keyRef)) {
            if (typeof sch == "string") {
              delete schemas[keyRef];
            } else if (sch && !sch.meta) {
              this._cache.delete(sch.schema);
              delete schemas[keyRef];
            }
          }
        }
      }
      _addSchema(schema, meta, baseId, validateSchema = this.opts.validateSchema, addSchema = this.opts.addUsedSchema) {
        let id;
        const { schemaId } = this.opts;
        if (typeof schema == "object") {
          id = schema[schemaId];
        } else {
          if (this.opts.jtd)
            throw new Error("schema must be object");
          else if (typeof schema != "boolean")
            throw new Error("schema must be object or boolean");
        }
        let sch = this._cache.get(schema);
        if (sch !== void 0)
          return sch;
        baseId = (0, resolve_1.normalizeId)(id || baseId);
        const localRefs = resolve_1.getSchemaRefs.call(this, schema, baseId);
        sch = new compile_1.SchemaEnv({ schema, schemaId, meta, baseId, localRefs });
        this._cache.set(sch.schema, sch);
        if (addSchema && !baseId.startsWith("#")) {
          if (baseId)
            this._checkUnique(baseId);
          this.refs[baseId] = sch;
        }
        if (validateSchema)
          this.validateSchema(schema, true);
        return sch;
      }
      _checkUnique(id) {
        if (this.schemas[id] || this.refs[id]) {
          throw new Error(`schema with key or id "${id}" already exists`);
        }
      }
      _compileSchemaEnv(sch) {
        if (sch.meta)
          this._compileMetaSchema(sch);
        else
          compile_1.compileSchema.call(this, sch);
        if (!sch.validate)
          throw new Error("ajv implementation error");
        return sch.validate;
      }
      _compileMetaSchema(sch) {
        const currentOpts = this.opts;
        this.opts = this._metaOpts;
        try {
          compile_1.compileSchema.call(this, sch);
        } finally {
          this.opts = currentOpts;
        }
      }
    };
    Ajv2.ValidationError = validation_error_1.default;
    Ajv2.MissingRefError = ref_error_1.default;
    exports.default = Ajv2;
    function checkOptions(checkOpts, options, msg, log = "error") {
      for (const key3 in checkOpts) {
        const opt = key3;
        if (opt in options)
          this.logger[log](`${msg}: option ${key3}. ${checkOpts[opt]}`);
      }
    }
    function getSchEnv(keyRef) {
      keyRef = (0, resolve_1.normalizeId)(keyRef);
      return this.schemas[keyRef] || this.refs[keyRef];
    }
    function addInitialSchemas() {
      const optsSchemas = this.opts.schemas;
      if (!optsSchemas)
        return;
      if (Array.isArray(optsSchemas))
        this.addSchema(optsSchemas);
      else
        for (const key3 in optsSchemas)
          this.addSchema(optsSchemas[key3], key3);
    }
    function addInitialFormats() {
      for (const name in this.opts.formats) {
        const format = this.opts.formats[name];
        if (format)
          this.addFormat(name, format);
      }
    }
    function addInitialKeywords(defs) {
      if (Array.isArray(defs)) {
        this.addVocabulary(defs);
        return;
      }
      this.logger.warn("keywords option as map is deprecated, pass array");
      for (const keyword in defs) {
        const def = defs[keyword];
        if (!def.keyword)
          def.keyword = keyword;
        this.addKeyword(def);
      }
    }
    function getMetaSchemaOptions() {
      const metaOpts = { ...this.opts };
      for (const opt of META_IGNORE_OPTIONS)
        delete metaOpts[opt];
      return metaOpts;
    }
    var noLogs = { log() {
    }, warn() {
    }, error() {
    } };
    function getLogger(logger) {
      if (logger === false)
        return noLogs;
      if (logger === void 0)
        return console;
      if (logger.log && logger.warn && logger.error)
        return logger;
      throw new Error("logger must implement log, warn and error methods");
    }
    var KEYWORD_NAME = /^[a-z_$][a-z0-9_$:-]*$/i;
    function checkKeyword(keyword, def) {
      const { RULES } = this;
      (0, util_1.eachItem)(keyword, (kwd) => {
        if (RULES.keywords[kwd])
          throw new Error(`Keyword ${kwd} is already defined`);
        if (!KEYWORD_NAME.test(kwd))
          throw new Error(`Keyword ${kwd} has invalid name`);
      });
      if (!def)
        return;
      if (def.$data && !("code" in def || "validate" in def)) {
        throw new Error('$data keyword must have "code" or "validate" function');
      }
    }
    function addRule(keyword, definition, dataType) {
      var _a;
      const post = definition === null || definition === void 0 ? void 0 : definition.post;
      if (dataType && post)
        throw new Error('keyword with "post" flag cannot have "type"');
      const { RULES } = this;
      let ruleGroup = post ? RULES.post : RULES.rules.find(({ type: t }) => t === dataType);
      if (!ruleGroup) {
        ruleGroup = { type: dataType, rules: [] };
        RULES.rules.push(ruleGroup);
      }
      RULES.keywords[keyword] = true;
      if (!definition)
        return;
      const rule = {
        keyword,
        definition: {
          ...definition,
          type: (0, dataType_1.getJSONTypes)(definition.type),
          schemaType: (0, dataType_1.getJSONTypes)(definition.schemaType)
        }
      };
      if (definition.before)
        addBeforeRule.call(this, ruleGroup, rule, definition.before);
      else
        ruleGroup.rules.push(rule);
      RULES.all[keyword] = rule;
      (_a = definition.implements) === null || _a === void 0 ? void 0 : _a.forEach((kwd) => this.addKeyword(kwd));
    }
    function addBeforeRule(ruleGroup, rule, before) {
      const i = ruleGroup.rules.findIndex((_rule) => _rule.keyword === before);
      if (i >= 0) {
        ruleGroup.rules.splice(i, 0, rule);
      } else {
        ruleGroup.rules.push(rule);
        this.logger.warn(`rule ${before} is not defined`);
      }
    }
    function keywordMetaschema(def) {
      let { metaSchema } = def;
      if (metaSchema === void 0)
        return;
      if (def.$data && this.opts.$data)
        metaSchema = schemaOrData(metaSchema);
      def.validateSchema = this.compile(metaSchema, true);
    }
    var $dataRef = {
      $ref: "https://raw.githubusercontent.com/ajv-validator/ajv/master/lib/refs/data.json#"
    };
    function schemaOrData(schema) {
      return { anyOf: [schema, $dataRef] };
    }
  }
});

// node_modules/ajv/dist/vocabularies/core/id.js
var require_id = __commonJS({
  "node_modules/ajv/dist/vocabularies/core/id.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var def = {
      keyword: "id",
      code() {
        throw new Error('NOT SUPPORTED: keyword "id", use "$id" for schema ID');
      }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/core/ref.js
var require_ref = __commonJS({
  "node_modules/ajv/dist/vocabularies/core/ref.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.callRef = exports.getValidate = void 0;
    var ref_error_1 = require_ref_error();
    var code_1 = require_code2();
    var codegen_1 = require_codegen();
    var names_1 = require_names();
    var compile_1 = require_compile();
    var util_1 = require_util();
    var def = {
      keyword: "$ref",
      schemaType: "string",
      code(cxt) {
        const { gen, schema: $ref, it } = cxt;
        const { baseId, schemaEnv: env, validateName, opts, self } = it;
        const { root } = env;
        if (($ref === "#" || $ref === "#/") && baseId === root.baseId)
          return callRootRef();
        const schOrEnv = compile_1.resolveRef.call(self, root, baseId, $ref);
        if (schOrEnv === void 0)
          throw new ref_error_1.default(it.opts.uriResolver, baseId, $ref);
        if (schOrEnv instanceof compile_1.SchemaEnv)
          return callValidate(schOrEnv);
        return inlineRefSchema(schOrEnv);
        function callRootRef() {
          if (env === root)
            return callRef(cxt, validateName, env, env.$async);
          const rootName = gen.scopeValue("root", { ref: root });
          return callRef(cxt, (0, codegen_1._)`${rootName}.validate`, root, root.$async);
        }
        function callValidate(sch) {
          const v = getValidate(cxt, sch);
          callRef(cxt, v, sch, sch.$async);
        }
        function inlineRefSchema(sch) {
          const schName = gen.scopeValue("schema", opts.code.source === true ? { ref: sch, code: (0, codegen_1.stringify)(sch) } : { ref: sch });
          const valid = gen.name("valid");
          const schCxt = cxt.subschema({
            schema: sch,
            dataTypes: [],
            schemaPath: codegen_1.nil,
            topSchemaRef: schName,
            errSchemaPath: $ref
          }, valid);
          cxt.mergeEvaluated(schCxt);
          cxt.ok(valid);
        }
      }
    };
    function getValidate(cxt, sch) {
      const { gen } = cxt;
      return sch.validate ? gen.scopeValue("validate", { ref: sch.validate }) : (0, codegen_1._)`${gen.scopeValue("wrapper", { ref: sch })}.validate`;
    }
    exports.getValidate = getValidate;
    function callRef(cxt, v, sch, $async) {
      const { gen, it } = cxt;
      const { allErrors, schemaEnv: env, opts } = it;
      const passCxt = opts.passContext ? names_1.default.this : codegen_1.nil;
      if ($async)
        callAsyncRef();
      else
        callSyncRef();
      function callAsyncRef() {
        if (!env.$async)
          throw new Error("async schema referenced by sync schema");
        const valid = gen.let("valid");
        gen.try(() => {
          gen.code((0, codegen_1._)`await ${(0, code_1.callValidateCode)(cxt, v, passCxt)}`);
          addEvaluatedFrom(v);
          if (!allErrors)
            gen.assign(valid, true);
        }, (e) => {
          gen.if((0, codegen_1._)`!(${e} instanceof ${it.ValidationError})`, () => gen.throw(e));
          addErrorsFrom(e);
          if (!allErrors)
            gen.assign(valid, false);
        });
        cxt.ok(valid);
      }
      function callSyncRef() {
        cxt.result((0, code_1.callValidateCode)(cxt, v, passCxt), () => addEvaluatedFrom(v), () => addErrorsFrom(v));
      }
      function addErrorsFrom(source) {
        const errs = (0, codegen_1._)`${source}.errors`;
        gen.assign(names_1.default.vErrors, (0, codegen_1._)`${names_1.default.vErrors} === null ? ${errs} : ${names_1.default.vErrors}.concat(${errs})`);
        gen.assign(names_1.default.errors, (0, codegen_1._)`${names_1.default.vErrors}.length`);
      }
      function addEvaluatedFrom(source) {
        var _a;
        if (!it.opts.unevaluated)
          return;
        const schEvaluated = (_a = sch === null || sch === void 0 ? void 0 : sch.validate) === null || _a === void 0 ? void 0 : _a.evaluated;
        if (it.props !== true) {
          if (schEvaluated && !schEvaluated.dynamicProps) {
            if (schEvaluated.props !== void 0) {
              it.props = util_1.mergeEvaluated.props(gen, schEvaluated.props, it.props);
            }
          } else {
            const props = gen.var("props", (0, codegen_1._)`${source}.evaluated.props`);
            it.props = util_1.mergeEvaluated.props(gen, props, it.props, codegen_1.Name);
          }
        }
        if (it.items !== true) {
          if (schEvaluated && !schEvaluated.dynamicItems) {
            if (schEvaluated.items !== void 0) {
              it.items = util_1.mergeEvaluated.items(gen, schEvaluated.items, it.items);
            }
          } else {
            const items = gen.var("items", (0, codegen_1._)`${source}.evaluated.items`);
            it.items = util_1.mergeEvaluated.items(gen, items, it.items, codegen_1.Name);
          }
        }
      }
    }
    exports.callRef = callRef;
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/core/index.js
var require_core2 = __commonJS({
  "node_modules/ajv/dist/vocabularies/core/index.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var id_1 = require_id();
    var ref_1 = require_ref();
    var core = [
      "$schema",
      "$id",
      "$defs",
      "$vocabulary",
      { keyword: "$comment" },
      "definitions",
      id_1.default,
      ref_1.default
    ];
    exports.default = core;
  }
});

// node_modules/ajv/dist/vocabularies/validation/limitNumber.js
var require_limitNumber = __commonJS({
  "node_modules/ajv/dist/vocabularies/validation/limitNumber.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var ops = codegen_1.operators;
    var KWDs = {
      maximum: { okStr: "<=", ok: ops.LTE, fail: ops.GT },
      minimum: { okStr: ">=", ok: ops.GTE, fail: ops.LT },
      exclusiveMaximum: { okStr: "<", ok: ops.LT, fail: ops.GTE },
      exclusiveMinimum: { okStr: ">", ok: ops.GT, fail: ops.LTE }
    };
    var error2 = {
      message: ({ keyword, schemaCode }) => (0, codegen_1.str)`must be ${KWDs[keyword].okStr} ${schemaCode}`,
      params: ({ keyword, schemaCode }) => (0, codegen_1._)`{comparison: ${KWDs[keyword].okStr}, limit: ${schemaCode}}`
    };
    var def = {
      keyword: Object.keys(KWDs),
      type: "number",
      schemaType: "number",
      $data: true,
      error: error2,
      code(cxt) {
        const { keyword, data, schemaCode } = cxt;
        cxt.fail$data((0, codegen_1._)`${data} ${KWDs[keyword].fail} ${schemaCode} || isNaN(${data})`);
      }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/validation/multipleOf.js
var require_multipleOf = __commonJS({
  "node_modules/ajv/dist/vocabularies/validation/multipleOf.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var error2 = {
      message: ({ schemaCode }) => (0, codegen_1.str)`must be multiple of ${schemaCode}`,
      params: ({ schemaCode }) => (0, codegen_1._)`{multipleOf: ${schemaCode}}`
    };
    var def = {
      keyword: "multipleOf",
      type: "number",
      schemaType: "number",
      $data: true,
      error: error2,
      code(cxt) {
        const { gen, data, schemaCode, it } = cxt;
        const prec = it.opts.multipleOfPrecision;
        const res = gen.let("res");
        const invalid = prec ? (0, codegen_1._)`Math.abs(Math.round(${res}) - ${res}) > 1e-${prec}` : (0, codegen_1._)`${res} !== parseInt(${res})`;
        cxt.fail$data((0, codegen_1._)`(${schemaCode} === 0 || (${res} = ${data}/${schemaCode}, ${invalid}))`);
      }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/runtime/ucs2length.js
var require_ucs2length = __commonJS({
  "node_modules/ajv/dist/runtime/ucs2length.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    function ucs2length(str) {
      const len = str.length;
      let length = 0;
      let pos = 0;
      let value;
      while (pos < len) {
        length++;
        value = str.charCodeAt(pos++);
        if (value >= 55296 && value <= 56319 && pos < len) {
          value = str.charCodeAt(pos);
          if ((value & 64512) === 56320)
            pos++;
        }
      }
      return length;
    }
    exports.default = ucs2length;
    ucs2length.code = 'require("ajv/dist/runtime/ucs2length").default';
  }
});

// node_modules/ajv/dist/vocabularies/validation/limitLength.js
var require_limitLength = __commonJS({
  "node_modules/ajv/dist/vocabularies/validation/limitLength.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var ucs2length_1 = require_ucs2length();
    var error2 = {
      message({ keyword, schemaCode }) {
        const comp = keyword === "maxLength" ? "more" : "fewer";
        return (0, codegen_1.str)`must NOT have ${comp} than ${schemaCode} characters`;
      },
      params: ({ schemaCode }) => (0, codegen_1._)`{limit: ${schemaCode}}`
    };
    var def = {
      keyword: ["maxLength", "minLength"],
      type: "string",
      schemaType: "number",
      $data: true,
      error: error2,
      code(cxt) {
        const { keyword, data, schemaCode, it } = cxt;
        const op = keyword === "maxLength" ? codegen_1.operators.GT : codegen_1.operators.LT;
        const len = it.opts.unicode === false ? (0, codegen_1._)`${data}.length` : (0, codegen_1._)`${(0, util_1.useFunc)(cxt.gen, ucs2length_1.default)}(${data})`;
        cxt.fail$data((0, codegen_1._)`${len} ${op} ${schemaCode}`);
      }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/validation/pattern.js
var require_pattern = __commonJS({
  "node_modules/ajv/dist/vocabularies/validation/pattern.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var code_1 = require_code2();
    var util_1 = require_util();
    var codegen_1 = require_codegen();
    var error2 = {
      message: ({ schemaCode }) => (0, codegen_1.str)`must match pattern "${schemaCode}"`,
      params: ({ schemaCode }) => (0, codegen_1._)`{pattern: ${schemaCode}}`
    };
    var def = {
      keyword: "pattern",
      type: "string",
      schemaType: "string",
      $data: true,
      error: error2,
      code(cxt) {
        const { gen, data, $data, schema, schemaCode, it } = cxt;
        const u = it.opts.unicodeRegExp ? "u" : "";
        if ($data) {
          const { regExp } = it.opts.code;
          const regExpCode = regExp.code === "new RegExp" ? (0, codegen_1._)`new RegExp` : (0, util_1.useFunc)(gen, regExp);
          const valid = gen.let("valid");
          gen.try(() => gen.assign(valid, (0, codegen_1._)`${regExpCode}(${schemaCode}, ${u}).test(${data})`), () => gen.assign(valid, false));
          cxt.fail$data((0, codegen_1._)`!${valid}`);
        } else {
          const regExp = (0, code_1.usePattern)(cxt, schema);
          cxt.fail$data((0, codegen_1._)`!${regExp}.test(${data})`);
        }
      }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/validation/limitProperties.js
var require_limitProperties = __commonJS({
  "node_modules/ajv/dist/vocabularies/validation/limitProperties.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var error2 = {
      message({ keyword, schemaCode }) {
        const comp = keyword === "maxProperties" ? "more" : "fewer";
        return (0, codegen_1.str)`must NOT have ${comp} than ${schemaCode} properties`;
      },
      params: ({ schemaCode }) => (0, codegen_1._)`{limit: ${schemaCode}}`
    };
    var def = {
      keyword: ["maxProperties", "minProperties"],
      type: "object",
      schemaType: "number",
      $data: true,
      error: error2,
      code(cxt) {
        const { keyword, data, schemaCode } = cxt;
        const op = keyword === "maxProperties" ? codegen_1.operators.GT : codegen_1.operators.LT;
        cxt.fail$data((0, codegen_1._)`Object.keys(${data}).length ${op} ${schemaCode}`);
      }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/validation/required.js
var require_required = __commonJS({
  "node_modules/ajv/dist/vocabularies/validation/required.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var code_1 = require_code2();
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var error2 = {
      message: ({ params: { missingProperty } }) => (0, codegen_1.str)`must have required property '${missingProperty}'`,
      params: ({ params: { missingProperty } }) => (0, codegen_1._)`{missingProperty: ${missingProperty}}`
    };
    var def = {
      keyword: "required",
      type: "object",
      schemaType: "array",
      $data: true,
      error: error2,
      code(cxt) {
        const { gen, schema, schemaCode, data, $data, it } = cxt;
        const { opts } = it;
        if (!$data && schema.length === 0)
          return;
        const useLoop = schema.length >= opts.loopRequired;
        if (it.allErrors)
          allErrorsMode();
        else
          exitOnErrorMode();
        if (opts.strictRequired) {
          const props = cxt.parentSchema.properties;
          const { definedProperties } = cxt.it;
          for (const requiredKey of schema) {
            if ((props === null || props === void 0 ? void 0 : props[requiredKey]) === void 0 && !definedProperties.has(requiredKey)) {
              const schemaPath = it.schemaEnv.baseId + it.errSchemaPath;
              const msg = `required property "${requiredKey}" is not defined at "${schemaPath}" (strictRequired)`;
              (0, util_1.checkStrictMode)(it, msg, it.opts.strictRequired);
            }
          }
        }
        function allErrorsMode() {
          if (useLoop || $data) {
            cxt.block$data(codegen_1.nil, loopAllRequired);
          } else {
            for (const prop of schema) {
              (0, code_1.checkReportMissingProp)(cxt, prop);
            }
          }
        }
        function exitOnErrorMode() {
          const missing = gen.let("missing");
          if (useLoop || $data) {
            const valid = gen.let("valid", true);
            cxt.block$data(valid, () => loopUntilMissing(missing, valid));
            cxt.ok(valid);
          } else {
            gen.if((0, code_1.checkMissingProp)(cxt, schema, missing));
            (0, code_1.reportMissingProp)(cxt, missing);
            gen.else();
          }
        }
        function loopAllRequired() {
          gen.forOf("prop", schemaCode, (prop) => {
            cxt.setParams({ missingProperty: prop });
            gen.if((0, code_1.noPropertyInData)(gen, data, prop, opts.ownProperties), () => cxt.error());
          });
        }
        function loopUntilMissing(missing, valid) {
          cxt.setParams({ missingProperty: missing });
          gen.forOf(missing, schemaCode, () => {
            gen.assign(valid, (0, code_1.propertyInData)(gen, data, missing, opts.ownProperties));
            gen.if((0, codegen_1.not)(valid), () => {
              cxt.error();
              gen.break();
            });
          }, codegen_1.nil);
        }
      }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/validation/limitItems.js
var require_limitItems = __commonJS({
  "node_modules/ajv/dist/vocabularies/validation/limitItems.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var error2 = {
      message({ keyword, schemaCode }) {
        const comp = keyword === "maxItems" ? "more" : "fewer";
        return (0, codegen_1.str)`must NOT have ${comp} than ${schemaCode} items`;
      },
      params: ({ schemaCode }) => (0, codegen_1._)`{limit: ${schemaCode}}`
    };
    var def = {
      keyword: ["maxItems", "minItems"],
      type: "array",
      schemaType: "number",
      $data: true,
      error: error2,
      code(cxt) {
        const { keyword, data, schemaCode } = cxt;
        const op = keyword === "maxItems" ? codegen_1.operators.GT : codegen_1.operators.LT;
        cxt.fail$data((0, codegen_1._)`${data}.length ${op} ${schemaCode}`);
      }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/runtime/equal.js
var require_equal = __commonJS({
  "node_modules/ajv/dist/runtime/equal.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var equal = require_fast_deep_equal();
    equal.code = 'require("ajv/dist/runtime/equal").default';
    exports.default = equal;
  }
});

// node_modules/ajv/dist/vocabularies/validation/uniqueItems.js
var require_uniqueItems = __commonJS({
  "node_modules/ajv/dist/vocabularies/validation/uniqueItems.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var dataType_1 = require_dataType();
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var equal_1 = require_equal();
    var error2 = {
      message: ({ params: { i, j } }) => (0, codegen_1.str)`must NOT have duplicate items (items ## ${j} and ${i} are identical)`,
      params: ({ params: { i, j } }) => (0, codegen_1._)`{i: ${i}, j: ${j}}`
    };
    var def = {
      keyword: "uniqueItems",
      type: "array",
      schemaType: "boolean",
      $data: true,
      error: error2,
      code(cxt) {
        const { gen, data, $data, schema, parentSchema, schemaCode, it } = cxt;
        if (!$data && !schema)
          return;
        const valid = gen.let("valid");
        const itemTypes = parentSchema.items ? (0, dataType_1.getSchemaTypes)(parentSchema.items) : [];
        cxt.block$data(valid, validateUniqueItems, (0, codegen_1._)`${schemaCode} === false`);
        cxt.ok(valid);
        function validateUniqueItems() {
          const i = gen.let("i", (0, codegen_1._)`${data}.length`);
          const j = gen.let("j");
          cxt.setParams({ i, j });
          gen.assign(valid, true);
          gen.if((0, codegen_1._)`${i} > 1`, () => (canOptimize() ? loopN : loopN2)(i, j));
        }
        function canOptimize() {
          return itemTypes.length > 0 && !itemTypes.some((t) => t === "object" || t === "array");
        }
        function loopN(i, j) {
          const item = gen.name("item");
          const wrongType = (0, dataType_1.checkDataTypes)(itemTypes, item, it.opts.strictNumbers, dataType_1.DataType.Wrong);
          const indices = gen.const("indices", (0, codegen_1._)`{}`);
          gen.for((0, codegen_1._)`;${i}--;`, () => {
            gen.let(item, (0, codegen_1._)`${data}[${i}]`);
            gen.if(wrongType, (0, codegen_1._)`continue`);
            if (itemTypes.length > 1)
              gen.if((0, codegen_1._)`typeof ${item} == "string"`, (0, codegen_1._)`${item} += "_"`);
            gen.if((0, codegen_1._)`typeof ${indices}[${item}] == "number"`, () => {
              gen.assign(j, (0, codegen_1._)`${indices}[${item}]`);
              cxt.error();
              gen.assign(valid, false).break();
            }).code((0, codegen_1._)`${indices}[${item}] = ${i}`);
          });
        }
        function loopN2(i, j) {
          const eql = (0, util_1.useFunc)(gen, equal_1.default);
          const outer = gen.name("outer");
          gen.label(outer).for((0, codegen_1._)`;${i}--;`, () => gen.for((0, codegen_1._)`${j} = ${i}; ${j}--;`, () => gen.if((0, codegen_1._)`${eql}(${data}[${i}], ${data}[${j}])`, () => {
            cxt.error();
            gen.assign(valid, false).break(outer);
          })));
        }
      }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/validation/const.js
var require_const = __commonJS({
  "node_modules/ajv/dist/vocabularies/validation/const.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var equal_1 = require_equal();
    var error2 = {
      message: "must be equal to constant",
      params: ({ schemaCode }) => (0, codegen_1._)`{allowedValue: ${schemaCode}}`
    };
    var def = {
      keyword: "const",
      $data: true,
      error: error2,
      code(cxt) {
        const { gen, data, $data, schemaCode, schema } = cxt;
        if ($data || schema && typeof schema == "object") {
          cxt.fail$data((0, codegen_1._)`!${(0, util_1.useFunc)(gen, equal_1.default)}(${data}, ${schemaCode})`);
        } else {
          cxt.fail((0, codegen_1._)`${schema} !== ${data}`);
        }
      }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/validation/enum.js
var require_enum = __commonJS({
  "node_modules/ajv/dist/vocabularies/validation/enum.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var equal_1 = require_equal();
    var error2 = {
      message: "must be equal to one of the allowed values",
      params: ({ schemaCode }) => (0, codegen_1._)`{allowedValues: ${schemaCode}}`
    };
    var def = {
      keyword: "enum",
      schemaType: "array",
      $data: true,
      error: error2,
      code(cxt) {
        const { gen, data, $data, schema, schemaCode, it } = cxt;
        if (!$data && schema.length === 0)
          throw new Error("enum must have non-empty array");
        const useLoop = schema.length >= it.opts.loopEnum;
        let eql;
        const getEql = () => eql !== null && eql !== void 0 ? eql : eql = (0, util_1.useFunc)(gen, equal_1.default);
        let valid;
        if (useLoop || $data) {
          valid = gen.let("valid");
          cxt.block$data(valid, loopEnum);
        } else {
          if (!Array.isArray(schema))
            throw new Error("ajv implementation error");
          const vSchema = gen.const("vSchema", schemaCode);
          valid = (0, codegen_1.or)(...schema.map((_x, i) => equalCode(vSchema, i)));
        }
        cxt.pass(valid);
        function loopEnum() {
          gen.assign(valid, false);
          gen.forOf("v", schemaCode, (v) => gen.if((0, codegen_1._)`${getEql()}(${data}, ${v})`, () => gen.assign(valid, true).break()));
        }
        function equalCode(vSchema, i) {
          const sch = schema[i];
          return typeof sch === "object" && sch !== null ? (0, codegen_1._)`${getEql()}(${data}, ${vSchema}[${i}])` : (0, codegen_1._)`${data} === ${sch}`;
        }
      }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/validation/index.js
var require_validation = __commonJS({
  "node_modules/ajv/dist/vocabularies/validation/index.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var limitNumber_1 = require_limitNumber();
    var multipleOf_1 = require_multipleOf();
    var limitLength_1 = require_limitLength();
    var pattern_1 = require_pattern();
    var limitProperties_1 = require_limitProperties();
    var required_1 = require_required();
    var limitItems_1 = require_limitItems();
    var uniqueItems_1 = require_uniqueItems();
    var const_1 = require_const();
    var enum_1 = require_enum();
    var validation = [
      // number
      limitNumber_1.default,
      multipleOf_1.default,
      // string
      limitLength_1.default,
      pattern_1.default,
      // object
      limitProperties_1.default,
      required_1.default,
      // array
      limitItems_1.default,
      uniqueItems_1.default,
      // any
      { keyword: "type", schemaType: ["string", "array"] },
      { keyword: "nullable", schemaType: "boolean" },
      const_1.default,
      enum_1.default
    ];
    exports.default = validation;
  }
});

// node_modules/ajv/dist/vocabularies/applicator/additionalItems.js
var require_additionalItems = __commonJS({
  "node_modules/ajv/dist/vocabularies/applicator/additionalItems.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.validateAdditionalItems = void 0;
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var error2 = {
      message: ({ params: { len } }) => (0, codegen_1.str)`must NOT have more than ${len} items`,
      params: ({ params: { len } }) => (0, codegen_1._)`{limit: ${len}}`
    };
    var def = {
      keyword: "additionalItems",
      type: "array",
      schemaType: ["boolean", "object"],
      before: "uniqueItems",
      error: error2,
      code(cxt) {
        const { parentSchema, it } = cxt;
        const { items } = parentSchema;
        if (!Array.isArray(items)) {
          (0, util_1.checkStrictMode)(it, '"additionalItems" is ignored when "items" is not an array of schemas');
          return;
        }
        validateAdditionalItems(cxt, items);
      }
    };
    function validateAdditionalItems(cxt, items) {
      const { gen, schema, data, keyword, it } = cxt;
      it.items = true;
      const len = gen.const("len", (0, codegen_1._)`${data}.length`);
      if (schema === false) {
        cxt.setParams({ len: items.length });
        cxt.pass((0, codegen_1._)`${len} <= ${items.length}`);
      } else if (typeof schema == "object" && !(0, util_1.alwaysValidSchema)(it, schema)) {
        const valid = gen.var("valid", (0, codegen_1._)`${len} <= ${items.length}`);
        gen.if((0, codegen_1.not)(valid), () => validateItems(valid));
        cxt.ok(valid);
      }
      function validateItems(valid) {
        gen.forRange("i", items.length, len, (i) => {
          cxt.subschema({ keyword, dataProp: i, dataPropType: util_1.Type.Num }, valid);
          if (!it.allErrors)
            gen.if((0, codegen_1.not)(valid), () => gen.break());
        });
      }
    }
    exports.validateAdditionalItems = validateAdditionalItems;
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/applicator/items.js
var require_items = __commonJS({
  "node_modules/ajv/dist/vocabularies/applicator/items.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.validateTuple = void 0;
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var code_1 = require_code2();
    var def = {
      keyword: "items",
      type: "array",
      schemaType: ["object", "array", "boolean"],
      before: "uniqueItems",
      code(cxt) {
        const { schema, it } = cxt;
        if (Array.isArray(schema))
          return validateTuple(cxt, "additionalItems", schema);
        it.items = true;
        if ((0, util_1.alwaysValidSchema)(it, schema))
          return;
        cxt.ok((0, code_1.validateArray)(cxt));
      }
    };
    function validateTuple(cxt, extraItems, schArr = cxt.schema) {
      const { gen, parentSchema, data, keyword, it } = cxt;
      checkStrictTuple(parentSchema);
      if (it.opts.unevaluated && schArr.length && it.items !== true) {
        it.items = util_1.mergeEvaluated.items(gen, schArr.length, it.items);
      }
      const valid = gen.name("valid");
      const len = gen.const("len", (0, codegen_1._)`${data}.length`);
      schArr.forEach((sch, i) => {
        if ((0, util_1.alwaysValidSchema)(it, sch))
          return;
        gen.if((0, codegen_1._)`${len} > ${i}`, () => cxt.subschema({
          keyword,
          schemaProp: i,
          dataProp: i
        }, valid));
        cxt.ok(valid);
      });
      function checkStrictTuple(sch) {
        const { opts, errSchemaPath } = it;
        const l = schArr.length;
        const fullTuple = l === sch.minItems && (l === sch.maxItems || sch[extraItems] === false);
        if (opts.strictTuples && !fullTuple) {
          const msg = `"${keyword}" is ${l}-tuple, but minItems or maxItems/${extraItems} are not specified or different at path "${errSchemaPath}"`;
          (0, util_1.checkStrictMode)(it, msg, opts.strictTuples);
        }
      }
    }
    exports.validateTuple = validateTuple;
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/applicator/prefixItems.js
var require_prefixItems = __commonJS({
  "node_modules/ajv/dist/vocabularies/applicator/prefixItems.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var items_1 = require_items();
    var def = {
      keyword: "prefixItems",
      type: "array",
      schemaType: ["array"],
      before: "uniqueItems",
      code: (cxt) => (0, items_1.validateTuple)(cxt, "items")
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/applicator/items2020.js
var require_items2020 = __commonJS({
  "node_modules/ajv/dist/vocabularies/applicator/items2020.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var code_1 = require_code2();
    var additionalItems_1 = require_additionalItems();
    var error2 = {
      message: ({ params: { len } }) => (0, codegen_1.str)`must NOT have more than ${len} items`,
      params: ({ params: { len } }) => (0, codegen_1._)`{limit: ${len}}`
    };
    var def = {
      keyword: "items",
      type: "array",
      schemaType: ["object", "boolean"],
      before: "uniqueItems",
      error: error2,
      code(cxt) {
        const { schema, parentSchema, it } = cxt;
        const { prefixItems } = parentSchema;
        it.items = true;
        if ((0, util_1.alwaysValidSchema)(it, schema))
          return;
        if (prefixItems)
          (0, additionalItems_1.validateAdditionalItems)(cxt, prefixItems);
        else
          cxt.ok((0, code_1.validateArray)(cxt));
      }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/applicator/contains.js
var require_contains = __commonJS({
  "node_modules/ajv/dist/vocabularies/applicator/contains.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var error2 = {
      message: ({ params: { min, max } }) => max === void 0 ? (0, codegen_1.str)`must contain at least ${min} valid item(s)` : (0, codegen_1.str)`must contain at least ${min} and no more than ${max} valid item(s)`,
      params: ({ params: { min, max } }) => max === void 0 ? (0, codegen_1._)`{minContains: ${min}}` : (0, codegen_1._)`{minContains: ${min}, maxContains: ${max}}`
    };
    var def = {
      keyword: "contains",
      type: "array",
      schemaType: ["object", "boolean"],
      before: "uniqueItems",
      trackErrors: true,
      error: error2,
      code(cxt) {
        const { gen, schema, parentSchema, data, it } = cxt;
        let min;
        let max;
        const { minContains, maxContains } = parentSchema;
        if (it.opts.next) {
          min = minContains === void 0 ? 1 : minContains;
          max = maxContains;
        } else {
          min = 1;
        }
        const len = gen.const("len", (0, codegen_1._)`${data}.length`);
        cxt.setParams({ min, max });
        if (max === void 0 && min === 0) {
          (0, util_1.checkStrictMode)(it, `"minContains" == 0 without "maxContains": "contains" keyword ignored`);
          return;
        }
        if (max !== void 0 && min > max) {
          (0, util_1.checkStrictMode)(it, `"minContains" > "maxContains" is always invalid`);
          cxt.fail();
          return;
        }
        if ((0, util_1.alwaysValidSchema)(it, schema)) {
          let cond = (0, codegen_1._)`${len} >= ${min}`;
          if (max !== void 0)
            cond = (0, codegen_1._)`${cond} && ${len} <= ${max}`;
          cxt.pass(cond);
          return;
        }
        it.items = true;
        const valid = gen.name("valid");
        if (max === void 0 && min === 1) {
          validateItems(valid, () => gen.if(valid, () => gen.break()));
        } else if (min === 0) {
          gen.let(valid, true);
          if (max !== void 0)
            gen.if((0, codegen_1._)`${data}.length > 0`, validateItemsWithCount);
        } else {
          gen.let(valid, false);
          validateItemsWithCount();
        }
        cxt.result(valid, () => cxt.reset());
        function validateItemsWithCount() {
          const schValid = gen.name("_valid");
          const count = gen.let("count", 0);
          validateItems(schValid, () => gen.if(schValid, () => checkLimits(count)));
        }
        function validateItems(_valid, block) {
          gen.forRange("i", 0, len, (i) => {
            cxt.subschema({
              keyword: "contains",
              dataProp: i,
              dataPropType: util_1.Type.Num,
              compositeRule: true
            }, _valid);
            block();
          });
        }
        function checkLimits(count) {
          gen.code((0, codegen_1._)`${count}++`);
          if (max === void 0) {
            gen.if((0, codegen_1._)`${count} >= ${min}`, () => gen.assign(valid, true).break());
          } else {
            gen.if((0, codegen_1._)`${count} > ${max}`, () => gen.assign(valid, false).break());
            if (min === 1)
              gen.assign(valid, true);
            else
              gen.if((0, codegen_1._)`${count} >= ${min}`, () => gen.assign(valid, true));
          }
        }
      }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/applicator/dependencies.js
var require_dependencies = __commonJS({
  "node_modules/ajv/dist/vocabularies/applicator/dependencies.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.validateSchemaDeps = exports.validatePropertyDeps = exports.error = void 0;
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var code_1 = require_code2();
    exports.error = {
      message: ({ params: { property, depsCount, deps } }) => {
        const property_ies = depsCount === 1 ? "property" : "properties";
        return (0, codegen_1.str)`must have ${property_ies} ${deps} when property ${property} is present`;
      },
      params: ({ params: { property, depsCount, deps, missingProperty } }) => (0, codegen_1._)`{property: ${property},
    missingProperty: ${missingProperty},
    depsCount: ${depsCount},
    deps: ${deps}}`
      // TODO change to reference
    };
    var def = {
      keyword: "dependencies",
      type: "object",
      schemaType: "object",
      error: exports.error,
      code(cxt) {
        const [propDeps, schDeps] = splitDependencies(cxt);
        validatePropertyDeps(cxt, propDeps);
        validateSchemaDeps(cxt, schDeps);
      }
    };
    function splitDependencies({ schema }) {
      const propertyDeps = {};
      const schemaDeps = {};
      for (const key3 in schema) {
        if (key3 === "__proto__")
          continue;
        const deps = Array.isArray(schema[key3]) ? propertyDeps : schemaDeps;
        deps[key3] = schema[key3];
      }
      return [propertyDeps, schemaDeps];
    }
    function validatePropertyDeps(cxt, propertyDeps = cxt.schema) {
      const { gen, data, it } = cxt;
      if (Object.keys(propertyDeps).length === 0)
        return;
      const missing = gen.let("missing");
      for (const prop in propertyDeps) {
        const deps = propertyDeps[prop];
        if (deps.length === 0)
          continue;
        const hasProperty = (0, code_1.propertyInData)(gen, data, prop, it.opts.ownProperties);
        cxt.setParams({
          property: prop,
          depsCount: deps.length,
          deps: deps.join(", ")
        });
        if (it.allErrors) {
          gen.if(hasProperty, () => {
            for (const depProp of deps) {
              (0, code_1.checkReportMissingProp)(cxt, depProp);
            }
          });
        } else {
          gen.if((0, codegen_1._)`${hasProperty} && (${(0, code_1.checkMissingProp)(cxt, deps, missing)})`);
          (0, code_1.reportMissingProp)(cxt, missing);
          gen.else();
        }
      }
    }
    exports.validatePropertyDeps = validatePropertyDeps;
    function validateSchemaDeps(cxt, schemaDeps = cxt.schema) {
      const { gen, data, keyword, it } = cxt;
      const valid = gen.name("valid");
      for (const prop in schemaDeps) {
        if ((0, util_1.alwaysValidSchema)(it, schemaDeps[prop]))
          continue;
        gen.if(
          (0, code_1.propertyInData)(gen, data, prop, it.opts.ownProperties),
          () => {
            const schCxt = cxt.subschema({ keyword, schemaProp: prop }, valid);
            cxt.mergeValidEvaluated(schCxt, valid);
          },
          () => gen.var(valid, true)
          // TODO var
        );
        cxt.ok(valid);
      }
    }
    exports.validateSchemaDeps = validateSchemaDeps;
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/applicator/propertyNames.js
var require_propertyNames = __commonJS({
  "node_modules/ajv/dist/vocabularies/applicator/propertyNames.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var error2 = {
      message: "property name must be valid",
      params: ({ params }) => (0, codegen_1._)`{propertyName: ${params.propertyName}}`
    };
    var def = {
      keyword: "propertyNames",
      type: "object",
      schemaType: ["object", "boolean"],
      error: error2,
      code(cxt) {
        const { gen, schema, data, it } = cxt;
        if ((0, util_1.alwaysValidSchema)(it, schema))
          return;
        const valid = gen.name("valid");
        gen.forIn("key", data, (key3) => {
          cxt.setParams({ propertyName: key3 });
          cxt.subschema({
            keyword: "propertyNames",
            data: key3,
            dataTypes: ["string"],
            propertyName: key3,
            compositeRule: true
          }, valid);
          gen.if((0, codegen_1.not)(valid), () => {
            cxt.error(true);
            if (!it.allErrors)
              gen.break();
          });
        });
        cxt.ok(valid);
      }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/applicator/additionalProperties.js
var require_additionalProperties = __commonJS({
  "node_modules/ajv/dist/vocabularies/applicator/additionalProperties.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var code_1 = require_code2();
    var codegen_1 = require_codegen();
    var names_1 = require_names();
    var util_1 = require_util();
    var error2 = {
      message: "must NOT have additional properties",
      params: ({ params }) => (0, codegen_1._)`{additionalProperty: ${params.additionalProperty}}`
    };
    var def = {
      keyword: "additionalProperties",
      type: ["object"],
      schemaType: ["boolean", "object"],
      allowUndefined: true,
      trackErrors: true,
      error: error2,
      code(cxt) {
        const { gen, schema, parentSchema, data, errsCount, it } = cxt;
        if (!errsCount)
          throw new Error("ajv implementation error");
        const { allErrors, opts } = it;
        it.props = true;
        if (opts.removeAdditional !== "all" && (0, util_1.alwaysValidSchema)(it, schema))
          return;
        const props = (0, code_1.allSchemaProperties)(parentSchema.properties);
        const patProps = (0, code_1.allSchemaProperties)(parentSchema.patternProperties);
        checkAdditionalProperties();
        cxt.ok((0, codegen_1._)`${errsCount} === ${names_1.default.errors}`);
        function checkAdditionalProperties() {
          gen.forIn("key", data, (key3) => {
            if (!props.length && !patProps.length)
              additionalPropertyCode(key3);
            else
              gen.if(isAdditional(key3), () => additionalPropertyCode(key3));
          });
        }
        function isAdditional(key3) {
          let definedProp;
          if (props.length > 8) {
            const propsSchema = (0, util_1.schemaRefOrVal)(it, parentSchema.properties, "properties");
            definedProp = (0, code_1.isOwnProperty)(gen, propsSchema, key3);
          } else if (props.length) {
            definedProp = (0, codegen_1.or)(...props.map((p) => (0, codegen_1._)`${key3} === ${p}`));
          } else {
            definedProp = codegen_1.nil;
          }
          if (patProps.length) {
            definedProp = (0, codegen_1.or)(definedProp, ...patProps.map((p) => (0, codegen_1._)`${(0, code_1.usePattern)(cxt, p)}.test(${key3})`));
          }
          return (0, codegen_1.not)(definedProp);
        }
        function deleteAdditional(key3) {
          gen.code((0, codegen_1._)`delete ${data}[${key3}]`);
        }
        function additionalPropertyCode(key3) {
          if (opts.removeAdditional === "all" || opts.removeAdditional && schema === false) {
            deleteAdditional(key3);
            return;
          }
          if (schema === false) {
            cxt.setParams({ additionalProperty: key3 });
            cxt.error();
            if (!allErrors)
              gen.break();
            return;
          }
          if (typeof schema == "object" && !(0, util_1.alwaysValidSchema)(it, schema)) {
            const valid = gen.name("valid");
            if (opts.removeAdditional === "failing") {
              applyAdditionalSchema(key3, valid, false);
              gen.if((0, codegen_1.not)(valid), () => {
                cxt.reset();
                deleteAdditional(key3);
              });
            } else {
              applyAdditionalSchema(key3, valid);
              if (!allErrors)
                gen.if((0, codegen_1.not)(valid), () => gen.break());
            }
          }
        }
        function applyAdditionalSchema(key3, valid, errors) {
          const subschema = {
            keyword: "additionalProperties",
            dataProp: key3,
            dataPropType: util_1.Type.Str
          };
          if (errors === false) {
            Object.assign(subschema, {
              compositeRule: true,
              createErrors: false,
              allErrors: false
            });
          }
          cxt.subschema(subschema, valid);
        }
      }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/applicator/properties.js
var require_properties = __commonJS({
  "node_modules/ajv/dist/vocabularies/applicator/properties.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var validate_1 = require_validate();
    var code_1 = require_code2();
    var util_1 = require_util();
    var additionalProperties_1 = require_additionalProperties();
    var def = {
      keyword: "properties",
      type: "object",
      schemaType: "object",
      code(cxt) {
        const { gen, schema, parentSchema, data, it } = cxt;
        if (it.opts.removeAdditional === "all" && parentSchema.additionalProperties === void 0) {
          additionalProperties_1.default.code(new validate_1.KeywordCxt(it, additionalProperties_1.default, "additionalProperties"));
        }
        const allProps = (0, code_1.allSchemaProperties)(schema);
        for (const prop of allProps) {
          it.definedProperties.add(prop);
        }
        if (it.opts.unevaluated && allProps.length && it.props !== true) {
          it.props = util_1.mergeEvaluated.props(gen, (0, util_1.toHash)(allProps), it.props);
        }
        const properties = allProps.filter((p) => !(0, util_1.alwaysValidSchema)(it, schema[p]));
        if (properties.length === 0)
          return;
        const valid = gen.name("valid");
        for (const prop of properties) {
          if (hasDefault(prop)) {
            applyPropertySchema(prop);
          } else {
            gen.if((0, code_1.propertyInData)(gen, data, prop, it.opts.ownProperties));
            applyPropertySchema(prop);
            if (!it.allErrors)
              gen.else().var(valid, true);
            gen.endIf();
          }
          cxt.it.definedProperties.add(prop);
          cxt.ok(valid);
        }
        function hasDefault(prop) {
          return it.opts.useDefaults && !it.compositeRule && schema[prop].default !== void 0;
        }
        function applyPropertySchema(prop) {
          cxt.subschema({
            keyword: "properties",
            schemaProp: prop,
            dataProp: prop
          }, valid);
        }
      }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/applicator/patternProperties.js
var require_patternProperties = __commonJS({
  "node_modules/ajv/dist/vocabularies/applicator/patternProperties.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var code_1 = require_code2();
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var util_2 = require_util();
    var def = {
      keyword: "patternProperties",
      type: "object",
      schemaType: "object",
      code(cxt) {
        const { gen, schema, data, parentSchema, it } = cxt;
        const { opts } = it;
        const patterns = (0, code_1.allSchemaProperties)(schema);
        const alwaysValidPatterns = patterns.filter((p) => (0, util_1.alwaysValidSchema)(it, schema[p]));
        if (patterns.length === 0 || alwaysValidPatterns.length === patterns.length && (!it.opts.unevaluated || it.props === true)) {
          return;
        }
        const checkProperties = opts.strictSchema && !opts.allowMatchingProperties && parentSchema.properties;
        const valid = gen.name("valid");
        if (it.props !== true && !(it.props instanceof codegen_1.Name)) {
          it.props = (0, util_2.evaluatedPropsToName)(gen, it.props);
        }
        const { props } = it;
        validatePatternProperties();
        function validatePatternProperties() {
          for (const pat of patterns) {
            if (checkProperties)
              checkMatchingProperties(pat);
            if (it.allErrors) {
              validateProperties(pat);
            } else {
              gen.var(valid, true);
              validateProperties(pat);
              gen.if(valid);
            }
          }
        }
        function checkMatchingProperties(pat) {
          for (const prop in checkProperties) {
            if (new RegExp(pat).test(prop)) {
              (0, util_1.checkStrictMode)(it, `property ${prop} matches pattern ${pat} (use allowMatchingProperties)`);
            }
          }
        }
        function validateProperties(pat) {
          gen.forIn("key", data, (key3) => {
            gen.if((0, codegen_1._)`${(0, code_1.usePattern)(cxt, pat)}.test(${key3})`, () => {
              const alwaysValid = alwaysValidPatterns.includes(pat);
              if (!alwaysValid) {
                cxt.subschema({
                  keyword: "patternProperties",
                  schemaProp: pat,
                  dataProp: key3,
                  dataPropType: util_2.Type.Str
                }, valid);
              }
              if (it.opts.unevaluated && props !== true) {
                gen.assign((0, codegen_1._)`${props}[${key3}]`, true);
              } else if (!alwaysValid && !it.allErrors) {
                gen.if((0, codegen_1.not)(valid), () => gen.break());
              }
            });
          });
        }
      }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/applicator/not.js
var require_not = __commonJS({
  "node_modules/ajv/dist/vocabularies/applicator/not.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var util_1 = require_util();
    var def = {
      keyword: "not",
      schemaType: ["object", "boolean"],
      trackErrors: true,
      code(cxt) {
        const { gen, schema, it } = cxt;
        if ((0, util_1.alwaysValidSchema)(it, schema)) {
          cxt.fail();
          return;
        }
        const valid = gen.name("valid");
        cxt.subschema({
          keyword: "not",
          compositeRule: true,
          createErrors: false,
          allErrors: false
        }, valid);
        cxt.failResult(valid, () => cxt.reset(), () => cxt.error());
      },
      error: { message: "must NOT be valid" }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/applicator/anyOf.js
var require_anyOf = __commonJS({
  "node_modules/ajv/dist/vocabularies/applicator/anyOf.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var code_1 = require_code2();
    var def = {
      keyword: "anyOf",
      schemaType: "array",
      trackErrors: true,
      code: code_1.validateUnion,
      error: { message: "must match a schema in anyOf" }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/applicator/oneOf.js
var require_oneOf = __commonJS({
  "node_modules/ajv/dist/vocabularies/applicator/oneOf.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var error2 = {
      message: "must match exactly one schema in oneOf",
      params: ({ params }) => (0, codegen_1._)`{passingSchemas: ${params.passing}}`
    };
    var def = {
      keyword: "oneOf",
      schemaType: "array",
      trackErrors: true,
      error: error2,
      code(cxt) {
        const { gen, schema, parentSchema, it } = cxt;
        if (!Array.isArray(schema))
          throw new Error("ajv implementation error");
        if (it.opts.discriminator && parentSchema.discriminator)
          return;
        const schArr = schema;
        const valid = gen.let("valid", false);
        const passing = gen.let("passing", null);
        const schValid = gen.name("_valid");
        cxt.setParams({ passing });
        gen.block(validateOneOf);
        cxt.result(valid, () => cxt.reset(), () => cxt.error(true));
        function validateOneOf() {
          schArr.forEach((sch, i) => {
            let schCxt;
            if ((0, util_1.alwaysValidSchema)(it, sch)) {
              gen.var(schValid, true);
            } else {
              schCxt = cxt.subschema({
                keyword: "oneOf",
                schemaProp: i,
                compositeRule: true
              }, schValid);
            }
            if (i > 0) {
              gen.if((0, codegen_1._)`${schValid} && ${valid}`).assign(valid, false).assign(passing, (0, codegen_1._)`[${passing}, ${i}]`).else();
            }
            gen.if(schValid, () => {
              gen.assign(valid, true);
              gen.assign(passing, i);
              if (schCxt)
                cxt.mergeEvaluated(schCxt, codegen_1.Name);
            });
          });
        }
      }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/applicator/allOf.js
var require_allOf = __commonJS({
  "node_modules/ajv/dist/vocabularies/applicator/allOf.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var util_1 = require_util();
    var def = {
      keyword: "allOf",
      schemaType: "array",
      code(cxt) {
        const { gen, schema, it } = cxt;
        if (!Array.isArray(schema))
          throw new Error("ajv implementation error");
        const valid = gen.name("valid");
        schema.forEach((sch, i) => {
          if ((0, util_1.alwaysValidSchema)(it, sch))
            return;
          const schCxt = cxt.subschema({ keyword: "allOf", schemaProp: i }, valid);
          cxt.ok(valid);
          cxt.mergeEvaluated(schCxt);
        });
      }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/applicator/if.js
var require_if = __commonJS({
  "node_modules/ajv/dist/vocabularies/applicator/if.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var error2 = {
      message: ({ params }) => (0, codegen_1.str)`must match "${params.ifClause}" schema`,
      params: ({ params }) => (0, codegen_1._)`{failingKeyword: ${params.ifClause}}`
    };
    var def = {
      keyword: "if",
      schemaType: ["object", "boolean"],
      trackErrors: true,
      error: error2,
      code(cxt) {
        const { gen, parentSchema, it } = cxt;
        if (parentSchema.then === void 0 && parentSchema.else === void 0) {
          (0, util_1.checkStrictMode)(it, '"if" without "then" and "else" is ignored');
        }
        const hasThen = hasSchema(it, "then");
        const hasElse = hasSchema(it, "else");
        if (!hasThen && !hasElse)
          return;
        const valid = gen.let("valid", true);
        const schValid = gen.name("_valid");
        validateIf();
        cxt.reset();
        if (hasThen && hasElse) {
          const ifClause = gen.let("ifClause");
          cxt.setParams({ ifClause });
          gen.if(schValid, validateClause("then", ifClause), validateClause("else", ifClause));
        } else if (hasThen) {
          gen.if(schValid, validateClause("then"));
        } else {
          gen.if((0, codegen_1.not)(schValid), validateClause("else"));
        }
        cxt.pass(valid, () => cxt.error(true));
        function validateIf() {
          const schCxt = cxt.subschema({
            keyword: "if",
            compositeRule: true,
            createErrors: false,
            allErrors: false
          }, schValid);
          cxt.mergeEvaluated(schCxt);
        }
        function validateClause(keyword, ifClause) {
          return () => {
            const schCxt = cxt.subschema({ keyword }, schValid);
            gen.assign(valid, schValid);
            cxt.mergeValidEvaluated(schCxt, valid);
            if (ifClause)
              gen.assign(ifClause, (0, codegen_1._)`${keyword}`);
            else
              cxt.setParams({ ifClause: keyword });
          };
        }
      }
    };
    function hasSchema(it, keyword) {
      const schema = it.schema[keyword];
      return schema !== void 0 && !(0, util_1.alwaysValidSchema)(it, schema);
    }
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/applicator/thenElse.js
var require_thenElse = __commonJS({
  "node_modules/ajv/dist/vocabularies/applicator/thenElse.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var util_1 = require_util();
    var def = {
      keyword: ["then", "else"],
      schemaType: ["object", "boolean"],
      code({ keyword, parentSchema, it }) {
        if (parentSchema.if === void 0)
          (0, util_1.checkStrictMode)(it, `"${keyword}" without "if" is ignored`);
      }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/applicator/index.js
var require_applicator = __commonJS({
  "node_modules/ajv/dist/vocabularies/applicator/index.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var additionalItems_1 = require_additionalItems();
    var prefixItems_1 = require_prefixItems();
    var items_1 = require_items();
    var items2020_1 = require_items2020();
    var contains_1 = require_contains();
    var dependencies_1 = require_dependencies();
    var propertyNames_1 = require_propertyNames();
    var additionalProperties_1 = require_additionalProperties();
    var properties_1 = require_properties();
    var patternProperties_1 = require_patternProperties();
    var not_1 = require_not();
    var anyOf_1 = require_anyOf();
    var oneOf_1 = require_oneOf();
    var allOf_1 = require_allOf();
    var if_1 = require_if();
    var thenElse_1 = require_thenElse();
    function getApplicator(draft2020 = false) {
      const applicator = [
        // any
        not_1.default,
        anyOf_1.default,
        oneOf_1.default,
        allOf_1.default,
        if_1.default,
        thenElse_1.default,
        // object
        propertyNames_1.default,
        additionalProperties_1.default,
        dependencies_1.default,
        properties_1.default,
        patternProperties_1.default
      ];
      if (draft2020)
        applicator.push(prefixItems_1.default, items2020_1.default);
      else
        applicator.push(additionalItems_1.default, items_1.default);
      applicator.push(contains_1.default);
      return applicator;
    }
    exports.default = getApplicator;
  }
});

// node_modules/ajv/dist/vocabularies/format/format.js
var require_format = __commonJS({
  "node_modules/ajv/dist/vocabularies/format/format.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var error2 = {
      message: ({ schemaCode }) => (0, codegen_1.str)`must match format "${schemaCode}"`,
      params: ({ schemaCode }) => (0, codegen_1._)`{format: ${schemaCode}}`
    };
    var def = {
      keyword: "format",
      type: ["number", "string"],
      schemaType: "string",
      $data: true,
      error: error2,
      code(cxt, ruleType) {
        const { gen, data, $data, schema, schemaCode, it } = cxt;
        const { opts, errSchemaPath, schemaEnv, self } = it;
        if (!opts.validateFormats)
          return;
        if ($data)
          validate$DataFormat();
        else
          validateFormat();
        function validate$DataFormat() {
          const fmts = gen.scopeValue("formats", {
            ref: self.formats,
            code: opts.code.formats
          });
          const fDef = gen.const("fDef", (0, codegen_1._)`${fmts}[${schemaCode}]`);
          const fType = gen.let("fType");
          const format = gen.let("format");
          gen.if((0, codegen_1._)`typeof ${fDef} == "object" && !(${fDef} instanceof RegExp)`, () => gen.assign(fType, (0, codegen_1._)`${fDef}.type || "string"`).assign(format, (0, codegen_1._)`${fDef}.validate`), () => gen.assign(fType, (0, codegen_1._)`"string"`).assign(format, fDef));
          cxt.fail$data((0, codegen_1.or)(unknownFmt(), invalidFmt()));
          function unknownFmt() {
            if (opts.strictSchema === false)
              return codegen_1.nil;
            return (0, codegen_1._)`${schemaCode} && !${format}`;
          }
          function invalidFmt() {
            const callFormat = schemaEnv.$async ? (0, codegen_1._)`(${fDef}.async ? await ${format}(${data}) : ${format}(${data}))` : (0, codegen_1._)`${format}(${data})`;
            const validData = (0, codegen_1._)`(typeof ${format} == "function" ? ${callFormat} : ${format}.test(${data}))`;
            return (0, codegen_1._)`${format} && ${format} !== true && ${fType} === ${ruleType} && !${validData}`;
          }
        }
        function validateFormat() {
          const formatDef = self.formats[schema];
          if (!formatDef) {
            unknownFormat();
            return;
          }
          if (formatDef === true)
            return;
          const [fmtType, format, fmtRef] = getFormat(formatDef);
          if (fmtType === ruleType)
            cxt.pass(validCondition());
          function unknownFormat() {
            if (opts.strictSchema === false) {
              self.logger.warn(unknownMsg());
              return;
            }
            throw new Error(unknownMsg());
            function unknownMsg() {
              return `unknown format "${schema}" ignored in schema at path "${errSchemaPath}"`;
            }
          }
          function getFormat(fmtDef) {
            const code = fmtDef instanceof RegExp ? (0, codegen_1.regexpCode)(fmtDef) : opts.code.formats ? (0, codegen_1._)`${opts.code.formats}${(0, codegen_1.getProperty)(schema)}` : void 0;
            const fmt = gen.scopeValue("formats", { key: schema, ref: fmtDef, code });
            if (typeof fmtDef == "object" && !(fmtDef instanceof RegExp)) {
              return [fmtDef.type || "string", fmtDef.validate, (0, codegen_1._)`${fmt}.validate`];
            }
            return ["string", fmtDef, fmt];
          }
          function validCondition() {
            if (typeof formatDef == "object" && !(formatDef instanceof RegExp) && formatDef.async) {
              if (!schemaEnv.$async)
                throw new Error("async format in sync schema");
              return (0, codegen_1._)`await ${fmtRef}(${data})`;
            }
            return typeof format == "function" ? (0, codegen_1._)`${fmtRef}(${data})` : (0, codegen_1._)`${fmtRef}.test(${data})`;
          }
        }
      }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/vocabularies/format/index.js
var require_format2 = __commonJS({
  "node_modules/ajv/dist/vocabularies/format/index.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var format_1 = require_format();
    var format = [format_1.default];
    exports.default = format;
  }
});

// node_modules/ajv/dist/vocabularies/metadata.js
var require_metadata = __commonJS({
  "node_modules/ajv/dist/vocabularies/metadata.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.contentVocabulary = exports.metadataVocabulary = void 0;
    exports.metadataVocabulary = [
      "title",
      "description",
      "default",
      "deprecated",
      "readOnly",
      "writeOnly",
      "examples"
    ];
    exports.contentVocabulary = [
      "contentMediaType",
      "contentEncoding",
      "contentSchema"
    ];
  }
});

// node_modules/ajv/dist/vocabularies/draft7.js
var require_draft7 = __commonJS({
  "node_modules/ajv/dist/vocabularies/draft7.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var core_1 = require_core2();
    var validation_1 = require_validation();
    var applicator_1 = require_applicator();
    var format_1 = require_format2();
    var metadata_1 = require_metadata();
    var draft7Vocabularies = [
      core_1.default,
      validation_1.default,
      (0, applicator_1.default)(),
      format_1.default,
      metadata_1.metadataVocabulary,
      metadata_1.contentVocabulary
    ];
    exports.default = draft7Vocabularies;
  }
});

// node_modules/ajv/dist/vocabularies/discriminator/types.js
var require_types = __commonJS({
  "node_modules/ajv/dist/vocabularies/discriminator/types.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.DiscrError = void 0;
    var DiscrError;
    (function(DiscrError2) {
      DiscrError2["Tag"] = "tag";
      DiscrError2["Mapping"] = "mapping";
    })(DiscrError || (exports.DiscrError = DiscrError = {}));
  }
});

// node_modules/ajv/dist/vocabularies/discriminator/index.js
var require_discriminator = __commonJS({
  "node_modules/ajv/dist/vocabularies/discriminator/index.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var types_1 = require_types();
    var compile_1 = require_compile();
    var ref_error_1 = require_ref_error();
    var util_1 = require_util();
    var error2 = {
      message: ({ params: { discrError, tagName } }) => discrError === types_1.DiscrError.Tag ? `tag "${tagName}" must be string` : `value of tag "${tagName}" must be in oneOf`,
      params: ({ params: { discrError, tag, tagName } }) => (0, codegen_1._)`{error: ${discrError}, tag: ${tagName}, tagValue: ${tag}}`
    };
    var def = {
      keyword: "discriminator",
      type: "object",
      schemaType: "object",
      error: error2,
      code(cxt) {
        const { gen, data, schema, parentSchema, it } = cxt;
        const { oneOf } = parentSchema;
        if (!it.opts.discriminator) {
          throw new Error("discriminator: requires discriminator option");
        }
        const tagName = schema.propertyName;
        if (typeof tagName != "string")
          throw new Error("discriminator: requires propertyName");
        if (schema.mapping)
          throw new Error("discriminator: mapping is not supported");
        if (!oneOf)
          throw new Error("discriminator: requires oneOf keyword");
        const valid = gen.let("valid", false);
        const tag = gen.const("tag", (0, codegen_1._)`${data}${(0, codegen_1.getProperty)(tagName)}`);
        gen.if((0, codegen_1._)`typeof ${tag} == "string"`, () => validateMapping(), () => cxt.error(false, { discrError: types_1.DiscrError.Tag, tag, tagName }));
        cxt.ok(valid);
        function validateMapping() {
          const mapping = getMapping();
          gen.if(false);
          for (const tagValue in mapping) {
            gen.elseIf((0, codegen_1._)`${tag} === ${tagValue}`);
            gen.assign(valid, applyTagSchema(mapping[tagValue]));
          }
          gen.else();
          cxt.error(false, { discrError: types_1.DiscrError.Mapping, tag, tagName });
          gen.endIf();
        }
        function applyTagSchema(schemaProp) {
          const _valid = gen.name("valid");
          const schCxt = cxt.subschema({ keyword: "oneOf", schemaProp }, _valid);
          cxt.mergeEvaluated(schCxt, codegen_1.Name);
          return _valid;
        }
        function getMapping() {
          var _a;
          const oneOfMapping = {};
          const topRequired = hasRequired(parentSchema);
          let tagRequired = true;
          for (let i = 0; i < oneOf.length; i++) {
            let sch = oneOf[i];
            if ((sch === null || sch === void 0 ? void 0 : sch.$ref) && !(0, util_1.schemaHasRulesButRef)(sch, it.self.RULES)) {
              const ref = sch.$ref;
              sch = compile_1.resolveRef.call(it.self, it.schemaEnv.root, it.baseId, ref);
              if (sch instanceof compile_1.SchemaEnv)
                sch = sch.schema;
              if (sch === void 0)
                throw new ref_error_1.default(it.opts.uriResolver, it.baseId, ref);
            }
            const propSch = (_a = sch === null || sch === void 0 ? void 0 : sch.properties) === null || _a === void 0 ? void 0 : _a[tagName];
            if (typeof propSch != "object") {
              throw new Error(`discriminator: oneOf subschemas (or referenced schemas) must have "properties/${tagName}"`);
            }
            tagRequired = tagRequired && (topRequired || hasRequired(sch));
            addMappings(propSch, i);
          }
          if (!tagRequired)
            throw new Error(`discriminator: "${tagName}" must be required`);
          return oneOfMapping;
          function hasRequired({ required }) {
            return Array.isArray(required) && required.includes(tagName);
          }
          function addMappings(sch, i) {
            if (sch.const) {
              addMapping(sch.const, i);
            } else if (sch.enum) {
              for (const tagValue of sch.enum) {
                addMapping(tagValue, i);
              }
            } else {
              throw new Error(`discriminator: "properties/${tagName}" must have "const" or "enum"`);
            }
          }
          function addMapping(tagValue, i) {
            if (typeof tagValue != "string" || tagValue in oneOfMapping) {
              throw new Error(`discriminator: "${tagName}" values must be unique strings`);
            }
            oneOfMapping[tagValue] = i;
          }
        }
      }
    };
    exports.default = def;
  }
});

// node_modules/ajv/dist/refs/json-schema-draft-07.json
var require_json_schema_draft_07 = __commonJS({
  "node_modules/ajv/dist/refs/json-schema-draft-07.json"(exports, module) {
    module.exports = {
      $schema: "http://json-schema.org/draft-07/schema#",
      $id: "http://json-schema.org/draft-07/schema#",
      title: "Core schema meta-schema",
      definitions: {
        schemaArray: {
          type: "array",
          minItems: 1,
          items: { $ref: "#" }
        },
        nonNegativeInteger: {
          type: "integer",
          minimum: 0
        },
        nonNegativeIntegerDefault0: {
          allOf: [{ $ref: "#/definitions/nonNegativeInteger" }, { default: 0 }]
        },
        simpleTypes: {
          enum: ["array", "boolean", "integer", "null", "number", "object", "string"]
        },
        stringArray: {
          type: "array",
          items: { type: "string" },
          uniqueItems: true,
          default: []
        }
      },
      type: ["object", "boolean"],
      properties: {
        $id: {
          type: "string",
          format: "uri-reference"
        },
        $schema: {
          type: "string",
          format: "uri"
        },
        $ref: {
          type: "string",
          format: "uri-reference"
        },
        $comment: {
          type: "string"
        },
        title: {
          type: "string"
        },
        description: {
          type: "string"
        },
        default: true,
        readOnly: {
          type: "boolean",
          default: false
        },
        examples: {
          type: "array",
          items: true
        },
        multipleOf: {
          type: "number",
          exclusiveMinimum: 0
        },
        maximum: {
          type: "number"
        },
        exclusiveMaximum: {
          type: "number"
        },
        minimum: {
          type: "number"
        },
        exclusiveMinimum: {
          type: "number"
        },
        maxLength: { $ref: "#/definitions/nonNegativeInteger" },
        minLength: { $ref: "#/definitions/nonNegativeIntegerDefault0" },
        pattern: {
          type: "string",
          format: "regex"
        },
        additionalItems: { $ref: "#" },
        items: {
          anyOf: [{ $ref: "#" }, { $ref: "#/definitions/schemaArray" }],
          default: true
        },
        maxItems: { $ref: "#/definitions/nonNegativeInteger" },
        minItems: { $ref: "#/definitions/nonNegativeIntegerDefault0" },
        uniqueItems: {
          type: "boolean",
          default: false
        },
        contains: { $ref: "#" },
        maxProperties: { $ref: "#/definitions/nonNegativeInteger" },
        minProperties: { $ref: "#/definitions/nonNegativeIntegerDefault0" },
        required: { $ref: "#/definitions/stringArray" },
        additionalProperties: { $ref: "#" },
        definitions: {
          type: "object",
          additionalProperties: { $ref: "#" },
          default: {}
        },
        properties: {
          type: "object",
          additionalProperties: { $ref: "#" },
          default: {}
        },
        patternProperties: {
          type: "object",
          additionalProperties: { $ref: "#" },
          propertyNames: { format: "regex" },
          default: {}
        },
        dependencies: {
          type: "object",
          additionalProperties: {
            anyOf: [{ $ref: "#" }, { $ref: "#/definitions/stringArray" }]
          }
        },
        propertyNames: { $ref: "#" },
        const: true,
        enum: {
          type: "array",
          items: true,
          minItems: 1,
          uniqueItems: true
        },
        type: {
          anyOf: [
            { $ref: "#/definitions/simpleTypes" },
            {
              type: "array",
              items: { $ref: "#/definitions/simpleTypes" },
              minItems: 1,
              uniqueItems: true
            }
          ]
        },
        format: { type: "string" },
        contentMediaType: { type: "string" },
        contentEncoding: { type: "string" },
        if: { $ref: "#" },
        then: { $ref: "#" },
        else: { $ref: "#" },
        allOf: { $ref: "#/definitions/schemaArray" },
        anyOf: { $ref: "#/definitions/schemaArray" },
        oneOf: { $ref: "#/definitions/schemaArray" },
        not: { $ref: "#" }
      },
      default: true
    };
  }
});

// node_modules/ajv/dist/ajv.js
var require_ajv = __commonJS({
  "node_modules/ajv/dist/ajv.js"(exports, module) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.MissingRefError = exports.ValidationError = exports.CodeGen = exports.Name = exports.nil = exports.stringify = exports.str = exports._ = exports.KeywordCxt = exports.Ajv = void 0;
    var core_1 = require_core();
    var draft7_1 = require_draft7();
    var discriminator_1 = require_discriminator();
    var draft7MetaSchema = require_json_schema_draft_07();
    var META_SUPPORT_DATA = ["/properties"];
    var META_SCHEMA_ID = "http://json-schema.org/draft-07/schema";
    var Ajv2 = class extends core_1.default {
      _addVocabularies() {
        super._addVocabularies();
        draft7_1.default.forEach((v) => this.addVocabulary(v));
        if (this.opts.discriminator)
          this.addKeyword(discriminator_1.default);
      }
      _addDefaultMetaSchema() {
        super._addDefaultMetaSchema();
        if (!this.opts.meta)
          return;
        const metaSchema = this.opts.$data ? this.$dataMetaSchema(draft7MetaSchema, META_SUPPORT_DATA) : draft7MetaSchema;
        this.addMetaSchema(metaSchema, META_SCHEMA_ID, false);
        this.refs["http://json-schema.org/schema"] = META_SCHEMA_ID;
      }
      defaultMeta() {
        return this.opts.defaultMeta = super.defaultMeta() || (this.getSchema(META_SCHEMA_ID) ? META_SCHEMA_ID : void 0);
      }
    };
    exports.Ajv = Ajv2;
    module.exports = exports = Ajv2;
    module.exports.Ajv = Ajv2;
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.default = Ajv2;
    var validate_1 = require_validate();
    Object.defineProperty(exports, "KeywordCxt", { enumerable: true, get: function() {
      return validate_1.KeywordCxt;
    } });
    var codegen_1 = require_codegen();
    Object.defineProperty(exports, "_", { enumerable: true, get: function() {
      return codegen_1._;
    } });
    Object.defineProperty(exports, "str", { enumerable: true, get: function() {
      return codegen_1.str;
    } });
    Object.defineProperty(exports, "stringify", { enumerable: true, get: function() {
      return codegen_1.stringify;
    } });
    Object.defineProperty(exports, "nil", { enumerable: true, get: function() {
      return codegen_1.nil;
    } });
    Object.defineProperty(exports, "Name", { enumerable: true, get: function() {
      return codegen_1.Name;
    } });
    Object.defineProperty(exports, "CodeGen", { enumerable: true, get: function() {
      return codegen_1.CodeGen;
    } });
    var validation_error_1 = require_validation_error();
    Object.defineProperty(exports, "ValidationError", { enumerable: true, get: function() {
      return validation_error_1.default;
    } });
    var ref_error_1 = require_ref_error();
    Object.defineProperty(exports, "MissingRefError", { enumerable: true, get: function() {
      return ref_error_1.default;
    } });
  }
});

// contracts/author.ts
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

// contracts/validate.ts
var import_ajv = __toESM(require_ajv(), 1);

// contracts/Level.schema.json
var Level_schema_default = {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: "https://workshop.invalid/v1/Level.schema.json",
  title: "Level",
  type: "object",
  additionalProperties: false,
  required: ["schemaVersion", "id", "revision", "seed", "scene", "objects", "zones", "winCondition", "onWin"],
  properties: {
    schemaVersion: { const: 1, default: 1 },
    id: { $ref: "Solution.schema.json#/definitions/id" },
    revision: { $ref: "Solution.schema.json#/properties/revision" },
    seed: { $ref: "Solution.schema.json#/properties/seed" },
    scene: {
      type: "object",
      additionalProperties: false,
      required: ["template", "gravity"],
      properties: {
        art: { const: "art@1" },
        template: { enum: ["studio@1", "railway@1"] },
        gravity: { $ref: "#/definitions/vector" },
        title: { $ref: "#/definitions/short" },
        task: { $ref: "#/definitions/short" },
        camera: { enum: ["perspective", "orthographic"] },
        orbit: {
          type: "object",
          additionalProperties: false,
          properties: {
            center: { $ref: "#/definitions/playArea" },
            minPitch: { type: "number", minimum: 5, maximum: 89, default: 25 },
            maxPitch: { type: "number", minimum: 5, maximum: 89, default: 85 },
            minZoom: { type: "number", minimum: 0.1, maximum: 5, default: 0.75 },
            maxZoom: { type: "number", minimum: 0.1, maximum: 5, default: 1.8 },
            yawLimit: { type: "number", minimum: 0, maximum: 180, default: 180 }
          }
        }
      }
    },
    objects: {
      type: "array",
      minItems: 1,
      maxItems: 512,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "prefab", "position", "physics"],
        if: { properties: { physics: { type: "object", properties: { type: { enum: ["dynamic", "kinematic"] } } } } },
        then: { properties: { position: { $ref: "#/definitions/playArea" } } },
        properties: {
          id: { $ref: "Solution.schema.json#/definitions/id" },
          prefab: { enum: ["ball@1", "box@1", "rock@1", "book@1"] },
          tags: { type: "array", uniqueItems: true, default: [], items: { $ref: "Solution.schema.json#/definitions/id" } },
          position: { $ref: "#/definitions/vector" },
          size: { $ref: "#/definitions/size" },
          color: { type: "string", pattern: "^#[0-9a-fA-F]{6}$", default: "#ff784e" },
          physics: {
            type: "object",
            additionalProperties: false,
            required: ["type"],
            if: { required: ["collider"] },
            then: { properties: { parts: false } },
            properties: {
              type: { enum: ["dynamic", "fixed", "kinematic"] },
              pushable: { type: "boolean", default: false },
              stackSurface: { type: "boolean", default: false },
              material: { enum: ["wood", "paper", "ceramic", "metal", "plastic", "stone", "rubber"] },
              mass: { type: "number", minimum: 1e-4, maximum: 1e6, default: 1 },
              friction: { type: "number", minimum: 0, maximum: 100, default: 0.6 },
              restitution: { type: "number", minimum: 0, maximum: 1, default: 0.2 },
              damping: { type: "number", minimum: 0, maximum: 1e3, default: 1 },
              angularDamping: { type: "number", minimum: 0, maximum: 1e3 },
              lockRotation: { type: "boolean", description: "Defaults to false for pushLift and true for legacy controls." },
              translations: { $ref: "#/definitions/axes" },
              rotations: { $ref: "#/definitions/axes" },
              collider: {
                type: "object",
                additionalProperties: false,
                required: ["shape", "size"],
                properties: { shape: { enum: ["box", "ball", "cylinder"] }, size: { $ref: "#/definitions/size" } }
              },
              parts: {
                type: "array",
                minItems: 1,
                maxItems: 16,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["shape", "size", "offset"],
                  properties: {
                    shape: { enum: ["box", "ball", "cylinder"] },
                    size: { $ref: "#/definitions/size" },
                    offset: { $ref: "#/definitions/vector" }
                  }
                }
              }
            }
          },
          behaviors: { type: "array", minItems: 0, maxItems: 4, items: { $ref: "#/definitions/behavior" }, default: [] },
          rotation: { $ref: "#/definitions/vector" }
        }
      }
    },
    zones: {
      type: "array",
      minItems: 0,
      maxItems: 256,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "shape", "center", "size"],
        properties: {
          id: { $ref: "Solution.schema.json#/definitions/id" },
          shape: { const: "box" },
          center: { $ref: "#/definitions/vector" },
          size: { $ref: "#/definitions/size" }
        }
      }
    },
    winCondition: { $ref: "#/definitions/condition" },
    onWin: {
      type: "array",
      minItems: 1,
      maxItems: 1,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["type"],
        properties: {
          type: { const: "showSuccess" },
          version: { $ref: "#/definitions/v" },
          message: { $ref: "#/definitions/short" },
          motion: {
            type: "object",
            additionalProperties: false,
            required: ["target", "to", "seconds"],
            properties: {
              target: { $ref: "#/definitions/id" },
              to: { $ref: "#/definitions/vector" },
              finish: {
                type: "object",
                additionalProperties: false,
                required: ["axis", "direction", "line"],
                properties: {
                  axis: { enum: ["x", "y", "z"] },
                  direction: { enum: [-1, 1] },
                  line: { type: "number", minimum: -100, maximum: 100 }
                }
              },
              seconds: { type: "number", minimum: 1e-3, maximum: 5 }
            }
          }
        }
      }
    }
  },
  definitions: {
    v: { const: 1, default: 1 },
    vector: { type: "array", minItems: 3, maxItems: 3, items: { type: "number", minimum: -1e4, maximum: 1e4 } },
    size: { type: "array", minItems: 3, maxItems: 3, items: { type: "number", minimum: 1e-3, maximum: 1e4 } },
    playArea: {
      type: "array",
      minItems: 3,
      maxItems: 3,
      additionalItems: false,
      items: [
        { type: "number", minimum: -4, maximum: 4 },
        { type: "number", minimum: -3, maximum: 10 },
        { type: "number", minimum: -3.5, maximum: 3.5 }
      ]
    },
    id: { $ref: "Solution.schema.json#/definitions/id" },
    short: { type: "string", minLength: 1, maxLength: 80, pattern: "^[^<>\\u0000-\\u001F]+$" },
    axes: { type: "array", minItems: 3, maxItems: 3, items: { type: "boolean" } },
    behavior: {
      type: "object",
      required: ["type"],
      properties: { type: { enum: ["drag", "snap", "click", "wander"] } },
      allOf: [
        {
          if: { properties: { type: { const: "drag" } } },
          then: {
            type: "object",
            additionalProperties: false,
            required: ["type", "plane"],
            properties: {
              type: {},
              version: { $ref: "#/definitions/v" },
              plane: { const: "XZ" },
              rail: {
                type: "array",
                minItems: 3,
                maxItems: 3,
                additionalItems: false,
                items: [{ type: "number", minimum: -4, maximum: 4 }, { type: "number", minimum: -4, maximum: 4 }, { type: "number", minimum: 0.05, maximum: 8 }]
              },
              gesture: { const: "pushLift" },
              carryHeight: { type: "number", minimum: 0.05, maximum: 6 },
              releaseSpeed: { type: "number", minimum: 0, maximum: 5, default: 0 },
              canPush: { type: "boolean", default: false },
              maxPushForce: { type: "number", exclusiveMinimum: 0, maximum: 500, default: 15 },
              liftMode: { enum: ["fixed", "adaptive", "vertical"], default: "fixed" },
              lift: { type: "number", minimum: 0, maximum: 1e4 }
            }
          }
        },
        {
          if: { properties: { type: { const: "snap" } } },
          then: {
            type: "object",
            additionalProperties: false,
            required: ["type", "position", "radius"],
            properties: {
              type: {},
              version: { $ref: "#/definitions/v" },
              position: { $ref: "#/definitions/playArea" },
              radius: { type: "number", minimum: 1e-3, maximum: 1e4 },
              heightTolerance: { type: "number", minimum: 0, maximum: 13 },
              aimHeight: { type: "number", minimum: -3, maximum: 10 },
              viaTop: { type: "boolean" },
              rotation: { $ref: "#/definitions/vector" },
              lock: { type: "boolean" }
            }
          }
        },
        {
          if: { properties: { type: { const: "click" } } },
          then: {
            type: "object",
            additionalProperties: false,
            required: ["type", "action"],
            properties: { type: {}, version: { $ref: "#/definitions/v" }, action: { enum: ["toggle", "eliminate"] }, initial: { type: "boolean" } }
          }
        },
        {
          if: { properties: { type: { const: "wander" } } },
          then: {
            type: "object",
            additionalProperties: false,
            required: ["type", "min", "max", "speed"],
            properties: {
              type: {},
              version: { $ref: "#/definitions/v" },
              min: { $ref: "#/definitions/playArea" },
              max: { $ref: "#/definitions/playArea" },
              speed: { type: "number", minimum: 1e-3, maximum: 100 },
              lastSpeed: { type: "number", minimum: 1e-3, maximum: 100 }
            }
          }
        }
      ]
    },
    comparison: {
      type: "object",
      required: ["op", "value"],
      properties: { op: { enum: ["==", "!=", "<", "<=", ">", ">=", "between", "approx"] } },
      allOf: [
        {
          if: { properties: { op: { const: "between" } } },
          then: { properties: { value: { type: "array", minItems: 2, maxItems: 2, items: { type: "number" } } } },
          else: { properties: { value: { type: "number" } } }
        },
        { if: { properties: { op: { const: "approx" } } }, then: { required: ["tolerance"] }, else: { properties: { tolerance: false } } }
      ]
    },
    condition: {
      type: "object",
      required: ["type"],
      properties: {
        type: { enum: ["all", "any", "not", "hold", "targetsValid", "allReleased", "still", "stack", "row", "at", "angle", "compare", "eliminated", "countInZone", "predicate"] }
      },
      allOf: [
        {
          if: { properties: { type: { const: "predicate" } } },
          then: {
            type: "object",
            additionalProperties: false,
            required: ["id", "version", "target", "params"],
            properties: {
              type: {},
              id: { $ref: "#/definitions/id" },
              target: { $ref: "#/definitions/id" },
              version: { type: "integer", minimum: 1, maximum: 2147483647 },
              params: {
                type: "object",
                propertyNames: { $ref: "#/definitions/id" },
                additionalProperties: { anyOf: [{ type: "number" }, { type: "boolean" }] }
              }
            }
          }
        },
        {
          if: { properties: { type: { const: "all" } } },
          then: {
            type: "object",
            additionalProperties: false,
            required: ["type", "children"],
            properties: {
              type: {},
              version: { $ref: "#/definitions/v" },
              children: { type: "array", minItems: 1, maxItems: 256, items: { $ref: "#/definitions/condition" } }
            }
          }
        },
        {
          if: { properties: { type: { const: "any" } } },
          then: {
            type: "object",
            additionalProperties: false,
            required: ["type", "children"],
            properties: {
              type: {},
              version: { $ref: "#/definitions/v" },
              children: { type: "array", minItems: 1, maxItems: 256, items: { $ref: "#/definitions/condition" } }
            }
          }
        },
        {
          if: { properties: { type: { const: "not" } } },
          then: {
            type: "object",
            additionalProperties: false,
            required: ["type", "child"],
            properties: { type: {}, version: { $ref: "#/definitions/v" }, child: { $ref: "#/definitions/condition" } }
          }
        },
        {
          if: { properties: { type: { const: "hold" } } },
          then: {
            type: "object",
            additionalProperties: false,
            required: ["type", "seconds", "child"],
            properties: {
              type: {},
              version: { $ref: "#/definitions/v" },
              seconds: { type: "number", minimum: 1e-3, maximum: 3600 },
              child: { $ref: "#/definitions/condition" }
            }
          }
        },
        {
          if: { properties: { type: { const: "targetsValid" } } },
          then: {
            type: "object",
            additionalProperties: false,
            required: ["type", "tag", "requirePresent"],
            properties: { type: {}, version: { $ref: "#/definitions/v" }, tag: { $ref: "#/definitions/id" }, requirePresent: { const: true } }
          }
        },
        {
          if: { properties: { type: { const: "allReleased" } } },
          then: {
            type: "object",
            additionalProperties: false,
            required: ["type", "tag"],
            properties: { type: {}, version: { $ref: "#/definitions/v" }, tag: { $ref: "#/definitions/id" } }
          }
        },
        {
          if: { properties: { type: { const: "row" } } },
          then: {
            additionalProperties: false,
            required: ["type", "tag", "centerY", "tolerance", "angle", "maxGap"],
            properties: {
              type: {},
              version: { $ref: "#/definitions/v" },
              tag: { $ref: "Solution.schema.json#/definitions/id" },
              centerY: { type: "number", minimum: -3, maximum: 10 },
              tolerance: { type: "number", minimum: 0, maximum: 1 },
              angle: { type: "number", minimum: 0, maximum: 45 },
              maxGap: { type: "number", minimum: 0, maximum: 8 },
              assist: { type: "number", minimum: 0, maximum: 1 }
            }
          }
        },
        {
          if: { properties: { type: { const: "stack" } } },
          then: {
            type: "object",
            additionalProperties: false,
            required: ["type", "tag", "floor"],
            properties: { type: {}, version: { $ref: "#/definitions/v" }, tag: { $ref: "#/definitions/id" }, floor: { $ref: "#/definitions/id" } }
          }
        },
        {
          if: { properties: { type: { const: "still" } } },
          then: {
            type: "object",
            additionalProperties: false,
            required: ["type", "tag"],
            properties: {
              type: {},
              version: { $ref: "#/definitions/v" },
              tag: { $ref: "#/definitions/id" },
              linear: { type: "number", minimum: 0, maximum: 1e4, default: 0.05 },
              angular: { type: "number", minimum: 0, maximum: 1e4, default: 0.1 }
            }
          }
        },
        {
          if: { properties: { type: { const: "at" } } },
          then: {
            type: "object",
            additionalProperties: false,
            required: ["type", "target", "position", "tolerance"],
            properties: {
              type: {},
              version: { $ref: "#/definitions/v" },
              target: { $ref: "#/definitions/id" },
              position: { $ref: "#/definitions/vector" },
              tolerance: { type: "number", minimum: 0, maximum: 1e4 }
            }
          }
        },
        {
          if: { properties: { type: { const: "angle" } } },
          then: {
            type: "object",
            additionalProperties: false,
            required: ["type", "target", "axis", "value", "tolerance"],
            properties: {
              type: {},
              version: { $ref: "#/definitions/v" },
              target: { $ref: "#/definitions/id" },
              axis: { enum: ["x", "y", "z", "up"] },
              value: { type: "number", minimum: -1e4, maximum: 1e4 },
              tolerance: { type: "number", minimum: 0, maximum: 180 }
            }
          }
        },
        {
          if: { properties: { type: { const: "compare" } } },
          then: {
            type: "object",
            additionalProperties: false,
            required: ["type", "target", "property", "op", "value"],
            properties: {
              type: {},
              version: { $ref: "#/definitions/v" },
              target: { $ref: "#/definitions/id" },
              property: { enum: ["x", "y", "z", "speed", "angularSpeed", "on", "alive", "locked", "dragging"] },
              op: {},
              value: {},
              tolerance: { type: "number", minimum: 0, maximum: 1e4 }
            },
            allOf: [
              {
                if: { properties: { property: { enum: ["x", "y", "z", "speed", "angularSpeed"] } } },
                then: { $ref: "#/definitions/comparison" }
              },
              {
                if: { properties: { property: { enum: ["x", "y", "z"] } } },
                then: { properties: { op: { enum: ["<", "<=", ">", ">=", "between", "approx"] } } }
              },
              {
                if: { properties: { property: { enum: ["on", "alive", "locked", "dragging"] } } },
                then: { properties: { op: { enum: ["==", "!="] }, value: { type: "boolean" }, tolerance: false } }
              }
            ]
          }
        },
        {
          if: { properties: { type: { const: "eliminated" } } },
          then: {
            type: "object",
            additionalProperties: false,
            required: ["type", "tag", "op", "value"],
            properties: {
              type: {},
              version: { $ref: "#/definitions/v" },
              tag: { $ref: "#/definitions/id" },
              op: {},
              value: {},
              tolerance: { type: "number", minimum: 0, maximum: 1e4 }
            },
            allOf: [{ $ref: "#/definitions/comparison" }]
          }
        },
        {
          if: { properties: { type: { const: "countInZone" } } },
          then: {
            type: "object",
            additionalProperties: false,
            required: ["type", "tag", "zone", "op", "value"],
            properties: {
              type: {},
              version: { $ref: "#/definitions/v" },
              tag: { $ref: "#/definitions/id" },
              zone: { $ref: "#/definitions/id" },
              op: {},
              value: {},
              tolerance: { type: "number", minimum: 0, maximum: 1e4 }
            },
            allOf: [{ $ref: "#/definitions/comparison" }]
          }
        }
      ]
    }
  }
};

// contracts/Capability.schema.json
var Capability_schema_default = {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: "https://workshop.invalid/v1/Capability.schema.json",
  title: "Capability",
  type: "object",
  additionalProperties: false,
  required: ["schemaVersion", "id", "version", "category", "description", "requires", "conflicts", "parameters", "states", "events", "source", "license"],
  properties: {
    schemaVersion: { const: 1, default: 1 },
    id: { $ref: "Solution.schema.json#/definitions/id" },
    version: { type: "integer", minimum: 1, maximum: 2147483647, default: 1 },
    category: { enum: ["scene", "object", "material", "behavior", "interaction", "rule", "feedback"] },
    description: { $ref: "#/definitions/text" },
    requires: { $ref: "#/definitions/refs" },
    conflicts: { $ref: "#/definitions/refs" },
    parameters: { type: "object", propertyNames: { $ref: "Solution.schema.json#/definitions/id" }, additionalProperties: {
      type: "object",
      additionalProperties: false,
      required: ["type", "unit", "default", "range"],
      properties: {
        type: { enum: ["number", "boolean", "string", "vec3", "id", "tag", "condition", "conditions", "axes", "collider", "colliders", "motion", "comparisonValue", "orbit"] },
        unit: { type: "string" },
        default: {},
        range: { $ref: "#/definitions/text" }
      }
    } },
    states: { $ref: "#/definitions/names" },
    events: { $ref: "#/definitions/names" },
    source: { $ref: "#/definitions/text" },
    license: { $ref: "#/definitions/text" },
    geometry: {
      type: "object",
      additionalProperties: false,
      required: ["size", "origin", "collider"],
      properties: { size: { $ref: "Level.schema.json#/definitions/size" }, origin: { const: "center" }, collider: { enum: ["ball", "box"] } }
    }
  },
  if: { properties: { category: { const: "object" } } },
  then: { required: ["geometry"] },
  definitions: {
    text: { type: "string", pattern: "\\S" },
    refs: { type: "array", uniqueItems: true, items: { type: "string", pattern: "^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}@[1-9][0-9]*$" } },
    names: { type: "array", uniqueItems: true, items: { $ref: "Solution.schema.json#/definitions/id" } }
  }
};

// contracts/Solution.schema.json
var Solution_schema_default = {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: "https://workshop.invalid/v1/Solution.schema.json",
  title: "Solution",
  type: "object",
  additionalProperties: false,
  required: ["schemaVersion", "levelId", "revision", "seed", "timeoutMs", "steps"],
  properties: {
    schemaVersion: { const: 1, default: 1 },
    levelId: { $ref: "#/definitions/id" },
    revision: { type: "integer", minimum: 1, maximum: 2147483647 },
    seed: { type: "integer", minimum: 0, maximum: 4294967295 },
    timeoutMs: { $ref: "#/definitions/timeout" },
    steps: { type: "array", minItems: 1, maxItems: 4096, items: { $ref: "#/definitions/step" } }
  },
  definitions: {
    id: { type: "string", pattern: "^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$" },
    timeout: { type: "integer", minimum: 1, maximum: 36e5 },
    step: {
      type: "object",
      additionalProperties: false,
      required: ["type", "durationMs", "timeoutMs"],
      properties: {
        type: { enum: ["click", "down", "move", "up", "wait"] },
        target: { $ref: "#/definitions/id" },
        world: { type: "array", minItems: 3, maxItems: 3, items: { type: "number", minimum: -30, maximum: 30 } },
        repeat: { const: true },
        x: { type: "number", minimum: 0, maximum: 65535 },
        y: { type: "number", minimum: 0, maximum: 65535 },
        durationMs: { type: "integer", minimum: 0, maximum: 36e5, default: 0 },
        timeoutMs: { $ref: "#/definitions/timeout" }
      },
      if: { properties: { type: { const: "wait" } } },
      then: { maxProperties: 3 },
      else: { oneOf: [
        { required: ["world"], maxProperties: 4 },
        { required: ["repeat"], maxProperties: 4, properties: { type: { const: "click" } } },
        { required: ["target"], maxProperties: 4 },
        { required: ["x", "y"], maxProperties: 5 }
      ] }
    }
  }
};

// contracts/Acceptance.schema.json
var Acceptance_schema_default = {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: "https://workshop.invalid/v1/Acceptance.schema.json",
  title: "Acceptance",
  type: "object",
  additionalProperties: false,
  required: ["schemaVersion", "levelId", "revision", "seed", "cases"],
  properties: {
    schemaVersion: { const: 1, default: 1 },
    levelId: { $ref: "Solution.schema.json#/definitions/id" },
    revision: { $ref: "Solution.schema.json#/properties/revision" },
    seed: { $ref: "Solution.schema.json#/properties/seed" },
    cases: { type: "array", minItems: 1, maxItems: 4096, items: {
      type: "object",
      additionalProperties: false,
      required: ["id", "source", "initial", "steps", "observeMs", "expected"],
      properties: {
        id: { $ref: "Solution.schema.json#/definitions/id" },
        source: { enum: ["author", "independent"] },
        initial: { const: "reset", default: "reset" },
        steps: { type: "array", maxItems: 4096, items: { $ref: "Solution.schema.json#/definitions/step" } },
        observeMs: { $ref: "Solution.schema.json#/definitions/timeout" },
        expected: {
          type: "object",
          additionalProperties: false,
          required: ["raw", "tolerance", "settlements"],
          properties: {
            raw: { type: "object", minProperties: 1, propertyNames: { minLength: 1 }, additionalProperties: { anyOf: [{ type: "number" }, { type: "boolean" }] } },
            tolerance: { type: "number", minimum: 0, default: 0 },
            settlements: { type: "integer", minimum: 0, maximum: 1 }
          }
        }
      }
    } }
  }
};

// contracts/Report.schema.json
var Report_schema_default = {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: "https://workshop.invalid/v1/Report.schema.json",
  title: "Report",
  type: "object",
  additionalProperties: false,
  required: ["schemaVersion", "levelId", "revision", "seed", "runtimeVersion", "commit", "buildHash", "device", "caseId", "input", "expected", "actual", "result", "errorCode", "evidence", "elapsedMs", "manual", "failures"],
  properties: {
    schemaVersion: { const: 1, default: 1 },
    levelId: { $ref: "Solution.schema.json#/definitions/id" },
    revision: { $ref: "Solution.schema.json#/properties/revision" },
    seed: { $ref: "Solution.schema.json#/properties/seed" },
    runtimeVersion: { $ref: "#/definitions/text" },
    commit: { $ref: "#/definitions/text" },
    buildHash: { type: "string", pattern: "^[0-9a-fA-F]{64}$" },
    device: { $ref: "#/definitions/text" },
    caseId: { $ref: "Solution.schema.json#/definitions/id" },
    input: { type: "array", items: { $ref: "#/definitions/record" } },
    expected: { $ref: "#/definitions/record" },
    actual: { $ref: "#/definitions/record" },
    result: { enum: ["\u901A\u8FC7", "\u5931\u8D25", "\u672A\u6D4B", "\u963B\u585E"] },
    errorCode: { anyOf: [{ type: "null" }, { $ref: "#/definitions/text" }] },
    evidence: { type: "array", items: { $ref: "#/definitions/text" }, uniqueItems: true },
    elapsedMs: { type: "number", minimum: 0 },
    manual: { type: "array", items: { $ref: "#/definitions/text" }, default: [] },
    failures: { type: "array", items: { $ref: "#/definitions/text" }, default: [] }
  },
  if: { properties: { result: { const: "\u901A\u8FC7" } } },
  then: { properties: { errorCode: { type: "null" }, evidence: { type: "array", minItems: 1 } } },
  else: { properties: { errorCode: { $ref: "#/definitions/text" } } },
  definitions: {
    text: { type: "string", pattern: "\\S" },
    record: { type: "object", minProperties: 1 }
  }
};

// contracts/registry.json
var registry_default = [
  {
    schemaVersion: 1,
    id: "studio",
    version: 1,
    category: "scene",
    description: "Y \u5411\u4E0A\uFF0C\u684C\u9762 XZ\uFF0C\u9ED8\u8BA4\u56FA\u5B9A\u955C\u5934\uFF0C\u53EF\u9009\u73AF\u7ED5",
    requires: [],
    conflicts: [],
    parameters: {
      gravity: {
        type: "vec3",
        unit: "m/s^2",
        default: null,
        range: "required, components [-10000,10000]"
      },
      title: {
        type: "string",
        unit: "",
        default: null,
        range: "\u53EF\u9009\uFF0C1\u201380 \u5B57\u7B26"
      },
      task: {
        type: "string",
        unit: "",
        default: null,
        range: "\u53EF\u9009\uFF0C1\u201380 \u5B57\u7B26"
      },
      camera: {
        type: "string",
        unit: "",
        default: "orthographic",
        range: "orthographic|perspective"
      },
      art: {
        type: "string",
        unit: "",
        default: null,
        range: "\u53EF\u9009 art@1"
      },
      orbit: {
        type: "orbit",
        unit: "",
        default: null,
        range: "\u53EF\u9009 orbit@1\uFF0C\u7701\u7565\u4FDD\u7559\u56FA\u5B9A\u955C\u5934"
      }
    },
    states: [
      "gravity"
    ],
    events: [],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "railway",
    version: 1,
    category: "scene",
    description: "\u517C\u5BB9\u573A\u666F\uFF0C\u4F7F\u7528 studio \u955C\u5934",
    requires: [
      "studio@1"
    ],
    conflicts: [],
    parameters: {
      gravity: {
        type: "vec3",
        unit: "m/s^2",
        default: null,
        range: "required, components [-10000,10000]"
      },
      title: {
        type: "string",
        unit: "",
        default: null,
        range: "\u53EF\u9009\uFF0C1\u201380 \u5B57\u7B26"
      },
      task: {
        type: "string",
        unit: "",
        default: null,
        range: "\u53EF\u9009\uFF0C1\u201380 \u5B57\u7B26"
      },
      camera: {
        type: "string",
        unit: "",
        default: "orthographic",
        range: "orthographic|perspective"
      },
      art: {
        type: "string",
        unit: "",
        default: null,
        range: "\u53EF\u9009 art@1"
      },
      orbit: {
        type: "orbit",
        unit: "",
        default: null,
        range: "\u53EF\u9009 orbit@1\uFF0C\u7701\u7565\u4FDD\u7559\u56FA\u5B9A\u955C\u5934"
      }
    },
    states: [
      "gravity"
    ],
    events: [],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "solid",
    version: 1,
    category: "material",
    description: "\u7A0B\u5E8F\u5316\u7269\u4F53\u989C\u8272",
    requires: [],
    conflicts: [],
    parameters: {
      color: {
        type: "string",
        unit: "",
        default: "#ff784e",
        range: "#rrggbb"
      }
    },
    states: [],
    events: [],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "ball",
    version: 1,
    category: "object",
    description: "\u7403\u4F53",
    requires: [
      "solid@1"
    ],
    conflicts: [],
    parameters: {
      size: {
        type: "vec3",
        unit: "m",
        default: [
          1,
          1,
          1
        ],
        range: "[0.001,10000] full extents; ball requires equal axes"
      },
      position: {
        type: "vec3",
        unit: "m",
        default: null,
        range: "\u56FA\u5B9A\u7269\u4F53\u5206\u91CF [-10000,10000]\uFF0C\u5176\u4F59 X \xB14\u3001Y [-3,10]\u3001Z \xB13.5"
      },
      mass: {
        type: "number",
        unit: "kg",
        default: 1,
        range: "[0.0001,1000000]"
      },
      friction: {
        type: "number",
        unit: "",
        default: 0.6,
        range: "[0,100]"
      },
      restitution: {
        type: "number",
        unit: "",
        default: 0.2,
        range: "[0,1]"
      },
      damping: {
        type: "number",
        unit: "1/s",
        default: 1,
        range: "[0,1000]"
      },
      lockRotation: {
        type: "boolean",
        unit: "",
        default: null,
        range: "true|false\uFF0CpushLift \u9ED8\u8BA4 false\uFF0C\u65E7\u7248\u9ED8\u8BA4 true"
      },
      rotation: {
        type: "vec3",
        unit: "deg",
        default: [
          0,
          0,
          0
        ],
        range: "XYZ [-10000,10000]"
      },
      translations: {
        type: "axes",
        unit: "",
        default: [
          true,
          true,
          true
        ],
        range: "XYZ \u5404\u8F74\u662F\u5426\u5141\u8BB8\u5E73\u79FB"
      },
      rotations: {
        type: "axes",
        unit: "",
        default: null,
        range: "XYZ \u5404\u8F74\u662F\u5426\u5141\u8BB8\u65CB\u8F6C\uFF0C\u672A\u7ED9\u51FA\u65F6\u4F7F\u7528 lockRotation"
      },
      collider: {
        type: "collider",
        unit: "m",
        default: null,
        range: "\u53EF\u9009\u72EC\u7ACB\u78B0\u649E\u4F53\uFF0Cshape \u4E3A ball\u3001box \u6216 cylinder\uFF08\u672C\u5730 Y \u8F74\uFF0CX \u548C Z \u4E3A\u76F8\u7B49\u76F4\u5F84\uFF09\uFF0Csize \u4E3A\u5168\u5C3A\u5BF8"
      },
      parts: {
        type: "colliders",
        unit: "m",
        default: null,
        range: "1\u201316 \u4E2A\u5C40\u90E8\u78B0\u649E\u4F53\uFF0Cshape \u4E3A ball\u3001box \u6216 cylinder\uFF08\u672C\u5730 Y \u8F74\uFF0CX \u548C Z \u4E3A\u76F8\u7B49\u76F4\u5F84\uFF09\uFF0Csize \u4E3A\u5168\u5C3A\u5BF8\uFF0Coffset \u4E3A\u5C40\u90E8\u504F\u79FB\u3002\u4E0E collider \u4E92\u65A5"
      },
      material: {
        type: "string",
        unit: "",
        default: null,
        range: "wood|paper|ceramic|metal|plastic|stone|rubber"
      },
      pushable: {
        type: "boolean",
        unit: "",
        default: false,
        range: "\u4EC5\u52A8\u6001\u521A\u4F53\u5141\u8BB8\u63A5\u6536\u63A8\u529B"
      },
      stackSurface: {
        type: "boolean",
        unit: "",
        default: false,
        range: "\u53EF\u4F5C\u4E3A\u81EA\u9002\u5E94\u63D0\u8D77\u7684\u652F\u6491\u9762"
      },
      angularDamping: {
        type: "number",
        unit: "1/s",
        default: null,
        range: "[0,1000]\uFF0C\u7F3A\u7701\u6CBF\u7528 damping"
      }
    },
    states: [
      "position",
      "rotation",
      "velocity",
      "angularVelocity",
      "dragging",
      "locked",
      "alive",
      "on",
      "enabled",
      "resetting"
    ],
    events: [
      "reset"
    ],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal",
    geometry: {
      size: [
        1,
        1,
        1
      ],
      origin: "center",
      collider: "ball"
    }
  },
  {
    schemaVersion: 1,
    id: "box",
    version: 1,
    category: "object",
    description: "\u957F\u65B9\u4F53",
    requires: [
      "solid@1"
    ],
    conflicts: [],
    parameters: {
      size: {
        type: "vec3",
        unit: "m",
        default: [
          1,
          1,
          1
        ],
        range: "[0.001,10000] full extents; ball requires equal axes"
      },
      position: {
        type: "vec3",
        unit: "m",
        default: null,
        range: "\u56FA\u5B9A\u7269\u4F53\u5206\u91CF [-10000,10000]\uFF0C\u5176\u4F59 X \xB14\u3001Y [-3,10]\u3001Z \xB13.5"
      },
      mass: {
        type: "number",
        unit: "kg",
        default: 1,
        range: "[0.0001,1000000]"
      },
      friction: {
        type: "number",
        unit: "",
        default: 0.6,
        range: "[0,100]"
      },
      restitution: {
        type: "number",
        unit: "",
        default: 0.2,
        range: "[0,1]"
      },
      damping: {
        type: "number",
        unit: "1/s",
        default: 1,
        range: "[0,1000]"
      },
      lockRotation: {
        type: "boolean",
        unit: "",
        default: null,
        range: "true|false\uFF0CpushLift \u9ED8\u8BA4 false\uFF0C\u65E7\u7248\u9ED8\u8BA4 true"
      },
      rotation: {
        type: "vec3",
        unit: "deg",
        default: [
          0,
          0,
          0
        ],
        range: "XYZ [-10000,10000]"
      },
      translations: {
        type: "axes",
        unit: "",
        default: [
          true,
          true,
          true
        ],
        range: "XYZ \u5404\u8F74\u662F\u5426\u5141\u8BB8\u5E73\u79FB"
      },
      rotations: {
        type: "axes",
        unit: "",
        default: null,
        range: "XYZ \u5404\u8F74\u662F\u5426\u5141\u8BB8\u65CB\u8F6C\uFF0C\u672A\u7ED9\u51FA\u65F6\u4F7F\u7528 lockRotation"
      },
      collider: {
        type: "collider",
        unit: "m",
        default: null,
        range: "\u53EF\u9009\u72EC\u7ACB\u78B0\u649E\u4F53\uFF0Cshape \u4E3A ball\u3001box \u6216 cylinder\uFF08\u672C\u5730 Y \u8F74\uFF0CX \u548C Z \u4E3A\u76F8\u7B49\u76F4\u5F84\uFF09\uFF0Csize \u4E3A\u5168\u5C3A\u5BF8"
      },
      parts: {
        type: "colliders",
        unit: "m",
        default: null,
        range: "1\u201316 \u4E2A\u5C40\u90E8\u78B0\u649E\u4F53\uFF0Cshape \u4E3A ball\u3001box \u6216 cylinder\uFF08\u672C\u5730 Y \u8F74\uFF0CX \u548C Z \u4E3A\u76F8\u7B49\u76F4\u5F84\uFF09\uFF0Csize \u4E3A\u5168\u5C3A\u5BF8\uFF0Coffset \u4E3A\u5C40\u90E8\u504F\u79FB\u3002\u4E0E collider \u4E92\u65A5"
      },
      material: {
        type: "string",
        unit: "",
        default: null,
        range: "wood|paper|ceramic|metal|plastic|stone|rubber"
      },
      pushable: {
        type: "boolean",
        unit: "",
        default: false,
        range: "\u4EC5\u52A8\u6001\u521A\u4F53\u5141\u8BB8\u63A5\u6536\u63A8\u529B"
      },
      stackSurface: {
        type: "boolean",
        unit: "",
        default: false,
        range: "\u53EF\u4F5C\u4E3A\u81EA\u9002\u5E94\u63D0\u8D77\u7684\u652F\u6491\u9762"
      },
      angularDamping: {
        type: "number",
        unit: "1/s",
        default: null,
        range: "[0,1000]\uFF0C\u7F3A\u7701\u6CBF\u7528 damping"
      }
    },
    states: [
      "position",
      "rotation",
      "velocity",
      "angularVelocity",
      "dragging",
      "locked",
      "alive",
      "on",
      "enabled",
      "resetting"
    ],
    events: [
      "reset"
    ],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal",
    geometry: {
      size: [
        1,
        1,
        1
      ],
      origin: "center",
      collider: "box"
    }
  },
  {
    schemaVersion: 1,
    id: "rock",
    version: 1,
    category: "object",
    description: "\u517C\u5BB9\u7403\u4F53\u522B\u540D",
    requires: [
      "ball@1"
    ],
    conflicts: [],
    parameters: {
      size: {
        type: "vec3",
        unit: "m",
        default: [
          1,
          1,
          1
        ],
        range: "[0.001,10000] full extents; ball requires equal axes"
      },
      position: {
        type: "vec3",
        unit: "m",
        default: null,
        range: "\u56FA\u5B9A\u7269\u4F53\u5206\u91CF [-10000,10000]\uFF0C\u5176\u4F59 X \xB14\u3001Y [-3,10]\u3001Z \xB13.5"
      },
      mass: {
        type: "number",
        unit: "kg",
        default: 1,
        range: "[0.0001,1000000]"
      },
      friction: {
        type: "number",
        unit: "",
        default: 0.6,
        range: "[0,100]"
      },
      restitution: {
        type: "number",
        unit: "",
        default: 0.2,
        range: "[0,1]"
      },
      damping: {
        type: "number",
        unit: "1/s",
        default: 1,
        range: "[0,1000]"
      },
      lockRotation: {
        type: "boolean",
        unit: "",
        default: null,
        range: "true|false\uFF0CpushLift \u9ED8\u8BA4 false\uFF0C\u65E7\u7248\u9ED8\u8BA4 true"
      },
      rotation: {
        type: "vec3",
        unit: "deg",
        default: [
          0,
          0,
          0
        ],
        range: "XYZ [-10000,10000]"
      },
      translations: {
        type: "axes",
        unit: "",
        default: [
          true,
          true,
          true
        ],
        range: "XYZ \u5404\u8F74\u662F\u5426\u5141\u8BB8\u5E73\u79FB"
      },
      rotations: {
        type: "axes",
        unit: "",
        default: null,
        range: "XYZ \u5404\u8F74\u662F\u5426\u5141\u8BB8\u65CB\u8F6C\uFF0C\u672A\u7ED9\u51FA\u65F6\u4F7F\u7528 lockRotation"
      },
      collider: {
        type: "collider",
        unit: "m",
        default: null,
        range: "\u53EF\u9009\u72EC\u7ACB\u78B0\u649E\u4F53\uFF0Cshape \u4E3A ball\u3001box \u6216 cylinder\uFF08\u672C\u5730 Y \u8F74\uFF0CX \u548C Z \u4E3A\u76F8\u7B49\u76F4\u5F84\uFF09\uFF0Csize \u4E3A\u5168\u5C3A\u5BF8"
      },
      parts: {
        type: "colliders",
        unit: "m",
        default: null,
        range: "1\u201316 \u4E2A\u5C40\u90E8\u78B0\u649E\u4F53\uFF0Cshape \u4E3A ball\u3001box \u6216 cylinder\uFF08\u672C\u5730 Y \u8F74\uFF0CX \u548C Z \u4E3A\u76F8\u7B49\u76F4\u5F84\uFF09\uFF0Csize \u4E3A\u5168\u5C3A\u5BF8\uFF0Coffset \u4E3A\u5C40\u90E8\u504F\u79FB\u3002\u4E0E collider \u4E92\u65A5"
      },
      material: {
        type: "string",
        unit: "",
        default: null,
        range: "wood|paper|ceramic|metal|plastic|stone|rubber"
      },
      pushable: {
        type: "boolean",
        unit: "",
        default: false,
        range: "\u4EC5\u52A8\u6001\u521A\u4F53\u5141\u8BB8\u63A5\u6536\u63A8\u529B"
      },
      stackSurface: {
        type: "boolean",
        unit: "",
        default: false,
        range: "\u53EF\u4F5C\u4E3A\u81EA\u9002\u5E94\u63D0\u8D77\u7684\u652F\u6491\u9762"
      },
      angularDamping: {
        type: "number",
        unit: "1/s",
        default: null,
        range: "[0,1000]\uFF0C\u7F3A\u7701\u6CBF\u7528 damping"
      }
    },
    states: [
      "position",
      "rotation",
      "velocity",
      "angularVelocity",
      "dragging",
      "locked",
      "alive",
      "on",
      "enabled",
      "resetting"
    ],
    events: [
      "reset"
    ],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal",
    geometry: {
      size: [
        1,
        1,
        1
      ],
      origin: "center",
      collider: "ball"
    }
  },
  {
    schemaVersion: 1,
    id: "pointer",
    version: 1,
    category: "interaction",
    description: "\u5355\u6307\u6216\u9F20\u6807\u4E3B\u6307\u9488",
    requires: [],
    conflicts: [],
    parameters: {},
    states: [
      "pressed"
    ],
    events: [
      "down",
      "move",
      "up",
      "cancel"
    ],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "drag",
    version: 1,
    category: "behavior",
    description: "\u9ED8\u8BA4\u6309\u4F4F\u62D6\u62FD\uFF0C\u53EF\u9009\u79FB\u52A8\u63A8\u52A8\u3001\u957F\u6309 500 ms \u62FF\u8D77\uFF0C\u677E\u624B\u6062\u590D\u7269\u7406",
    requires: [
      "pointer@1"
    ],
    conflicts: [
      "click@1",
      "wander@1"
    ],
    parameters: {
      plane: {
        type: "string",
        unit: "",
        default: null,
        range: "required XZ"
      },
      lift: {
        type: "number",
        unit: "m",
        default: 0,
        range: "[0,10000]"
      },
      rail: {
        type: "vec3",
        unit: "m",
        default: null,
        range: "\u5355\u6C34\u5E73\u8F74\u8FD0\u52A8\u5B66\u6ED1\u8F66\uFF0C\u4F9D\u6B21\u4E3A\u6700\u5C0F\u4E2D\u5FC3\u5750\u6807\u3001\u6700\u5927\u4E2D\u5FC3\u5750\u6807\u548C\u505C\u9760\u95F4\u8DDD\u3002\u7981\u6B62\u8D8A\u8F66\u6216\u63D0\u8D77"
      },
      liftMode: {
        type: "string",
        unit: "",
        default: "fixed",
        range: "fixed|adaptive|vertical\uFF0Cvertical \u4EC5\u7528\u4E8E pushLift\uFF0C\u6CBF\u4E16\u754C Y \u63D0\u8D77"
      },
      canPush: {
        type: "boolean",
        unit: "",
        default: false,
        range: "\u662F\u5426\u4E3B\u52A8\u63A8\u52A8"
      },
      maxPushForce: {
        type: "number",
        unit: "N",
        default: 15,
        range: "canPush \u5F00\u542F\u65F6 (0,500]"
      },
      gesture: {
        type: "string",
        unit: "",
        default: null,
        range: "pushLift\uFF0C\u8981\u6C42\u52A8\u6001\u3001\u5F00\u653E\u65CB\u8F6C\u548C\u7AD6\u5411\u5E73\u79FB\u3001canPush \u4E3A true\uFF0C\u7981\u7528 adaptive"
      },
      carryHeight: {
        type: "number",
        unit: "m",
        default: null,
        range: "[0.05,6]\uFF0C\u4EC5 pushLift \u5FC5\u586B\uFF0C\u62FF\u8D77\u540E\u521A\u4F53\u4E2D\u5FC3\u4E16\u754C Y"
      },
      releaseSpeed: {
        type: "number",
        unit: "m/s",
        default: 0,
        range: "[0,5]\uFF0C\u4EC5 pushLift \u53EF\u7528\uFF0C\u91CA\u653E\u901F\u5EA6\u4E0A\u9650"
      }
    },
    states: [
      "dragging"
    ],
    events: [
      "push",
      "grab",
      "release",
      "cancel"
    ],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "hold",
    version: 1,
    category: "rule",
    description: "\u8FDE\u7EED\u6EE1\u8DB3\u7ED9\u5B9A\u79D2\u6570\uFF0C\u4E2D\u65AD\u6E05\u96F6",
    requires: [],
    conflicts: [],
    parameters: {
      seconds: {
        type: "number",
        unit: "s",
        default: null,
        range: "required [0.001,3600]"
      },
      child: {
        type: "condition",
        unit: "",
        default: null,
        range: "\u4E00\u4E2A\u5B50\u6761\u4EF6"
      }
    },
    states: [
      "elapsed"
    ],
    events: [],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "all",
    version: 1,
    category: "rule",
    description: "\u6240\u6709\u5B50\u6761\u4EF6\u6210\u7ACB",
    requires: [],
    conflicts: [],
    parameters: {
      children: {
        type: "conditions",
        unit: "",
        default: null,
        range: "1\u2013256 \u4E2A\u5B50\u6761\u4EF6"
      }
    },
    states: [],
    events: [],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "targetsValid",
    version: 1,
    category: "rule",
    description: "\u76EE\u6807\u975E\u7A7A\uFF0C\u5B58\u5728\u4E14\u7269\u7406\u6709\u6548\uFF0C\u672A\u8D8A\u754C\u6216\u590D\u4F4D",
    requires: [],
    conflicts: [],
    parameters: {
      tag: {
        type: "tag",
        unit: "",
        default: null,
        range: "required, existing object tag"
      },
      requirePresent: {
        type: "boolean",
        unit: "",
        default: null,
        range: "required true"
      }
    },
    states: [],
    events: [],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "allReleased",
    version: 1,
    category: "rule",
    description: "\u76EE\u6807\u5747\u5DF2\u677E\u624B",
    requires: [],
    conflicts: [],
    parameters: {
      tag: {
        type: "tag",
        unit: "",
        default: null,
        range: "required, existing object tag"
      }
    },
    states: [],
    events: [],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "countInZone",
    version: 1,
    category: "rule",
    description: "\u68C0\u6D4B\u533A\u5185\u6309\u5BF9\u8C61 ID \u53BB\u91CD\u8BA1\u6570",
    requires: [],
    conflicts: [],
    parameters: {
      tag: {
        type: "tag",
        unit: "",
        default: null,
        range: "required, existing object tag"
      },
      zone: {
        type: "id",
        unit: "",
        default: null,
        range: "required zone ID"
      },
      op: {
        type: "string",
        unit: "",
        default: null,
        range: "==|!=|<|<=|>|>=|between|approx"
      },
      value: {
        type: "comparisonValue",
        unit: "objects",
        default: null,
        range: "\u975E\u8D1F\u6574\u6570\u6216 between \u95ED\u533A\u95F4"
      },
      tolerance: {
        type: "number",
        unit: "",
        default: null,
        range: "\u4EC5 approx \u5FC5\u586B [0,10000]"
      }
    },
    states: [
      "count"
    ],
    events: [],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "showSuccess",
    version: 1,
    category: "feedback",
    description: "\u7ED3\u7B97\u53CD\u9988\u7ED3\u675F\u540E\u5C55\u793A\u6210\u529F\u9875",
    requires: [],
    conflicts: [],
    parameters: {
      message: {
        type: "string",
        unit: "",
        default: null,
        range: "\u53EF\u9009\uFF0C1\u201380 \u5B57\u7B26"
      },
      motion: {
        type: "motion",
        unit: "m,s",
        default: null,
        range: "\u53EF\u9009\uFF0C\u76EE\u6807 ID\u3001\u4E16\u754C\u7EC8\u70B9 to\u3001\u6301\u7EED seconds [0.001,5]\u3002\u53EF\u58F0\u660E finish \u8F74 x/y/z\u3001\u65B9\u5411 \xB11\u3001\u7EC8\u70B9\u7EBF [-100,100]\uFF0C\u6309\u6E32\u67D3\u6A21\u578B\u5C3E\u7AEF\u8D8A\u7EBF"
      }
    },
    states: [],
    events: [
      "success"
    ],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "book",
    version: 1,
    category: "object",
    description: "\u4E66\u672C\uFF0C\u957F\u65B9\u4F53\u5916\u5F62",
    requires: [
      "solid@1"
    ],
    conflicts: [],
    parameters: {
      size: {
        type: "vec3",
        unit: "m",
        default: [
          1,
          0.2,
          1.4
        ],
        range: "[0.001,10000] full extents; ball requires equal axes"
      },
      position: {
        type: "vec3",
        unit: "m",
        default: null,
        range: "\u56FA\u5B9A\u7269\u4F53\u5206\u91CF [-10000,10000]\uFF0C\u5176\u4F59 X \xB14\u3001Y [-3,10]\u3001Z \xB13.5"
      },
      mass: {
        type: "number",
        unit: "kg",
        default: 1,
        range: "[0.0001,1000000]"
      },
      friction: {
        type: "number",
        unit: "",
        default: 0.6,
        range: "[0,100]"
      },
      restitution: {
        type: "number",
        unit: "",
        default: 0.2,
        range: "[0,1]"
      },
      damping: {
        type: "number",
        unit: "1/s",
        default: 1,
        range: "[0,1000]"
      },
      lockRotation: {
        type: "boolean",
        unit: "",
        default: null,
        range: "true|false\uFF0CpushLift \u9ED8\u8BA4 false\uFF0C\u65E7\u7248\u9ED8\u8BA4 true"
      },
      rotation: {
        type: "vec3",
        unit: "deg",
        default: [
          0,
          0,
          0
        ],
        range: "XYZ [-10000,10000]"
      },
      translations: {
        type: "axes",
        unit: "",
        default: [
          true,
          true,
          true
        ],
        range: "XYZ \u5404\u8F74\u662F\u5426\u5141\u8BB8\u5E73\u79FB"
      },
      rotations: {
        type: "axes",
        unit: "",
        default: null,
        range: "XYZ \u5404\u8F74\u662F\u5426\u5141\u8BB8\u65CB\u8F6C\uFF0C\u672A\u7ED9\u51FA\u65F6\u4F7F\u7528 lockRotation"
      },
      collider: {
        type: "collider",
        unit: "m",
        default: null,
        range: "\u53EF\u9009\u72EC\u7ACB\u78B0\u649E\u4F53\uFF0Cshape \u4E3A ball\u3001box \u6216 cylinder\uFF08\u672C\u5730 Y \u8F74\uFF0CX \u548C Z \u4E3A\u76F8\u7B49\u76F4\u5F84\uFF09\uFF0Csize \u4E3A\u5168\u5C3A\u5BF8"
      },
      parts: {
        type: "colliders",
        unit: "m",
        default: null,
        range: "1\u201316 \u4E2A\u5C40\u90E8\u78B0\u649E\u4F53\uFF0Cshape \u4E3A ball\u3001box \u6216 cylinder\uFF08\u672C\u5730 Y \u8F74\uFF0CX \u548C Z \u4E3A\u76F8\u7B49\u76F4\u5F84\uFF09\uFF0Csize \u4E3A\u5168\u5C3A\u5BF8\uFF0Coffset \u4E3A\u5C40\u90E8\u504F\u79FB\u3002\u4E0E collider \u4E92\u65A5"
      },
      material: {
        type: "string",
        unit: "",
        default: null,
        range: "wood|paper|ceramic|metal|plastic|stone|rubber"
      },
      pushable: {
        type: "boolean",
        unit: "",
        default: false,
        range: "\u4EC5\u52A8\u6001\u521A\u4F53\u5141\u8BB8\u63A5\u6536\u63A8\u529B"
      },
      stackSurface: {
        type: "boolean",
        unit: "",
        default: false,
        range: "\u53EF\u4F5C\u4E3A\u81EA\u9002\u5E94\u63D0\u8D77\u7684\u652F\u6491\u9762"
      },
      angularDamping: {
        type: "number",
        unit: "1/s",
        default: null,
        range: "[0,1000]\uFF0C\u7F3A\u7701\u6CBF\u7528 damping"
      }
    },
    states: [
      "position",
      "rotation",
      "velocity",
      "angularVelocity",
      "dragging",
      "locked",
      "alive",
      "on",
      "enabled",
      "resetting"
    ],
    events: [
      "reset"
    ],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal",
    geometry: {
      size: [
        1,
        0.2,
        1.4
      ],
      origin: "center",
      collider: "box"
    }
  },
  {
    schemaVersion: 1,
    id: "snap",
    version: 1,
    category: "behavior",
    description: "\u5728\u534A\u5F84\u5185\u677E\u624B\uFF0C\u5F52\u4F4D\u5E76\u53EF\u9501\u5B9A",
    requires: [
      "drag@1"
    ],
    conflicts: [],
    parameters: {
      position: {
        type: "vec3",
        unit: "m",
        default: null,
        range: "X \xB14\u3001Y [-3,10]\u3001Z \xB13.5"
      },
      radius: {
        type: "number",
        unit: "m",
        default: null,
        range: "[0.001,10000]\uFF0C\u6307\u5B9A heightTolerance \u65F6\u4E3A XZ \u534A\u5F84\uFF0C\u5426\u5219\u4E3A\u4E09\u7EF4\u534A\u5F84"
      },
      viaTop: {
        type: "boolean",
        unit: "",
        default: false,
        range: "\u5148\u5728\u6293\u53D6\u9AD8\u5EA6\u5E73\u79FB\u81F3\u5165\u53E3\u6B63\u4E0A\u65B9\uFF0C\u518D\u6CBF Y \u8F74\u4E0B\u843D\uFF0C\u4E24\u6BB5\u5747\u68C0\u67E5\u78B0\u649E"
      },
      aimHeight: {
        type: "number",
        unit: "m",
        default: null,
        range: "[-3,10]\uFF0Cvertical \u53EF\u9009\uFF0C\u663E\u793A\u5165\u53E3\u7684\u4E16\u754C Y\uFF0C\u4EC5\u8F85\u52A9\u6C34\u5E73\u7784\u51C6"
      },
      heightTolerance: {
        type: "number",
        unit: "m",
        default: null,
        range: "[0,13]\uFF0C\u53EF\u9009\uFF0C\u5355\u72EC\u68C0\u9A8C\u5438\u9644\u7684\u5782\u76F4\u8DDD\u79BB"
      },
      rotation: {
        type: "vec3",
        unit: "deg",
        default: null,
        range: "\u53EF\u9009 XYZ [-10000,10000]\uFF0C\u7701\u7565\u65F6\u4FDD\u7559\u539F\u671D\u5411"
      },
      lock: {
        type: "boolean",
        unit: "",
        default: false,
        range: "true|false"
      }
    },
    states: [
      "locked"
    ],
    events: [
      "snap"
    ],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "click",
    version: 1,
    category: "behavior",
    description: "\u70B9\u51FB\u5207\u6362\u72B6\u6001\u6216\u6D88\u706D\u76EE\u6807",
    requires: [
      "pointer@1"
    ],
    conflicts: [
      "drag@1"
    ],
    parameters: {
      action: {
        type: "string",
        unit: "",
        default: null,
        range: "toggle|eliminate"
      },
      initial: {
        type: "boolean",
        unit: "",
        default: false,
        range: "\u4EC5 toggle"
      }
    },
    states: [
      "on",
      "alive"
    ],
    events: [
      "eliminate",
      "toggle"
    ],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "wander",
    version: 1,
    category: "behavior",
    description: "\u79CD\u5B50\u63A7\u5236\u7684\u8FD0\u52A8\u5B66\u968F\u673A\u79FB\u52A8",
    requires: [],
    conflicts: [
      "drag@1"
    ],
    parameters: {
      min: {
        type: "vec3",
        unit: "m",
        default: null,
        range: "X \xB14\u3001Y [-3,10]\u3001Z \xB13.5"
      },
      max: {
        type: "vec3",
        unit: "m",
        default: null,
        range: "X \xB14\u3001Y [-3,10]\u3001Z \xB13.5"
      },
      speed: {
        type: "number",
        unit: "m/s",
        default: null,
        range: "[0.001,100]"
      },
      lastSpeed: {
        type: "number",
        unit: "m/s",
        default: null,
        range: "[0.001,100]\uFF0C\u4ECE\u591A\u4E2A\u53EF\u6D88\u706D\u76EE\u6807\u51CF\u5230\u6700\u540E\u4E00\u4E2A\u65F6\u4F7F\u7528"
      }
    },
    states: [
      "position"
    ],
    events: [],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "any",
    version: 1,
    category: "rule",
    description: "\u4EFB\u4E00\u5B50\u6761\u4EF6\u6210\u7ACB",
    requires: [],
    conflicts: [],
    parameters: {
      children: {
        type: "conditions",
        unit: "",
        default: null,
        range: "1\u2013256 \u4E2A\u5B50\u6761\u4EF6"
      }
    },
    states: [],
    events: [],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "not",
    version: 1,
    category: "rule",
    description: "\u5B50\u6761\u4EF6\u53D6\u53CD",
    requires: [],
    conflicts: [],
    parameters: {
      child: {
        type: "condition",
        unit: "",
        default: null,
        range: "\u4E00\u4E2A\u5B50\u6761\u4EF6"
      }
    },
    states: [],
    events: [],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "still",
    version: 1,
    category: "rule",
    description: "\u5168\u90E8\u76EE\u6807\u7EBF\u901F\u5EA6\u548C\u89D2\u901F\u5EA6\u4E0D\u8D85\u9608\u503C",
    requires: [],
    conflicts: [],
    parameters: {
      tag: {
        type: "tag",
        unit: "",
        default: null,
        range: "required, existing object tag"
      },
      linear: {
        type: "number",
        unit: "m/s",
        default: 0.05,
        range: "[0,10000]"
      },
      angular: {
        type: "number",
        unit: "rad/s",
        default: 0.1,
        range: "[0,10000]"
      }
    },
    states: [],
    events: [],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "at",
    version: 1,
    category: "rule",
    description: "\u4E16\u754C\u4F4D\u7F6E\u4E0E\u76EE\u6807\u70B9\u8DDD\u79BB\u4E0D\u8D85\u8FC7\u5BB9\u5DEE",
    requires: [],
    conflicts: [],
    parameters: {
      target: {
        type: "id",
        unit: "",
        default: null,
        range: "\u5B58\u5728\u7684\u7269\u4F53 ID"
      },
      position: {
        type: "vec3",
        unit: "m",
        default: null,
        range: "required, [-10000,10000]"
      },
      tolerance: {
        type: "number",
        unit: "m",
        default: null,
        range: "[0,10000]"
      }
    },
    states: [],
    events: [],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "angle",
    version: 1,
    category: "rule",
    description: "\u6307\u5B9A\u8F74\u6700\u77ED\u89D2\u5DEE\uFF0C\u6216\u7269\u4F53\u5C40\u90E8\u5411\u4E0A\u65B9\u5411\u4E0E\u4E16\u754C\u7AD6\u76F4\u65B9\u5411\u7684\u5939\u89D2\u504F\u5DEE",
    requires: [],
    conflicts: [],
    parameters: {
      target: {
        type: "id",
        unit: "",
        default: null,
        range: "\u5B58\u5728\u7684\u7269\u4F53 ID"
      },
      axis: {
        type: "string",
        unit: "",
        default: null,
        range: "x|y|z|up"
      },
      value: {
        type: "number",
        unit: "deg",
        default: null,
        range: "up \u4E3A [0,180]\uFF0C\u5176\u4F59\u8F74\u4E3A [-10000,10000]"
      },
      tolerance: {
        type: "number",
        unit: "deg",
        default: null,
        range: "[0,180]"
      }
    },
    states: [],
    events: [],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "compare",
    version: 1,
    category: "rule",
    description: "\u6BD4\u8F83\u767D\u540D\u5355\u5C5E\u6027\uFF0C\u5E03\u5C14\u4EC5\u76F8\u7B49/\u4E0D\u7B49\uFF0C\u4F4D\u7F6E\u987B\u7528\u8303\u56F4\u3001\u5927\u5C0F\u6216\u8FD1\u4F3C",
    requires: [],
    conflicts: [],
    parameters: {
      target: {
        type: "id",
        unit: "",
        default: null,
        range: "\u73B0\u6709\u5BF9\u8C61 ID\uFF1B\u6BD4\u8F83 on \u5C5E\u6027\u65F6\u9700\u8981 click.toggle"
      },
      property: {
        type: "string",
        unit: "",
        default: null,
        range: "x|y|z|speed|angularSpeed|on|alive|locked|dragging"
      },
      op: {
        type: "string",
        unit: "",
        default: null,
        range: "==|!=|<|<=|>|>=|between|approx"
      },
      value: {
        type: "comparisonValue",
        unit: "",
        default: null,
        range: "\u6570\u503C\uFF0Cbetween \u4E3A\u95ED\u533A\u95F4 [min,max]\uFF0C\u5C5E\u6027\u6BD4\u8F83\u53EF\u7528\u5E03\u5C14\u503C"
      },
      tolerance: {
        type: "number",
        unit: "",
        default: null,
        range: "\u4EC5 approx \u5FC5\u586B [0,10000]"
      }
    },
    states: [],
    events: [],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "eliminated",
    version: 1,
    category: "rule",
    description: "\u6309 ID \u53BB\u91CD\u7684\u5DF2\u6D88\u706D\u76EE\u6807\u6570",
    requires: [
      "click@1"
    ],
    conflicts: [],
    parameters: {
      tag: {
        type: "tag",
        unit: "",
        default: null,
        range: "\u81F3\u5C11\u6709\u4E00\u4E2A click.eliminate \u76EE\u6807\u7684\u6807\u7B7E"
      },
      op: {
        type: "string",
        unit: "",
        default: null,
        range: "==|!=|<|<=|>|>=|between|approx"
      },
      value: {
        type: "comparisonValue",
        unit: "objects",
        default: null,
        range: "\u975E\u8D1F\u6574\u6570\u6216 between \u95ED\u533A\u95F4"
      },
      tolerance: {
        type: "number",
        unit: "",
        default: null,
        range: "\u4EC5 approx \u5FC5\u586B [0,10000]"
      }
    },
    states: [
      "count"
    ],
    events: [],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "orbit",
    version: 1,
    category: "interaction",
    description: "\u7A7A\u767D\u62D6\u52A8\u73AF\u7ED5\u4E0E\u4FEF\u4EF0\uFF0C\u6EDA\u8F6E\u6216\u53CC\u6307\u7F29\u653E\uFF0C\u72EC\u7ACB\u590D\u4F4D",
    requires: [
      "pointer@1"
    ],
    conflicts: [],
    parameters: {
      center: {
        type: "vec3",
        unit: "m",
        default: null,
        range: "\u9ED8\u8BA4\u573A\u666F\u4E2D\u5FC3\uFF0C\u53EF\u9009\u4E16\u754C\u5185\u5750\u6807"
      },
      minPitch: {
        type: "number",
        unit: "deg",
        default: 25,
        range: "[5,89]"
      },
      maxPitch: {
        type: "number",
        unit: "deg",
        default: 85,
        range: "[5,89]"
      },
      minZoom: {
        type: "number",
        unit: "",
        default: 0.75,
        range: "[0.1,5]"
      },
      maxZoom: {
        type: "number",
        unit: "",
        default: 1.8,
        range: "[0.1,5]"
      },
      yawLimit: {
        type: "number",
        unit: "deg",
        default: 180,
        range: "[0,180]\uFF0C180 \u53EF\u8FDE\u7EED\u8F6C\u52A8"
      }
    },
    states: [
      "yaw",
      "pitch",
      "zoom"
    ],
    events: [],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "impact",
    version: 1,
    category: "feedback",
    description: "\u6309\u6750\u8D28\u3001\u6CD5\u5411\u901F\u5EA6\u64AD\u653E\u78B0\u649E\u97F3\uFF0C\u6301\u7EED\u63A5\u89E6\u53BB\u91CD",
    requires: [],
    conflicts: [],
    parameters: {
      material: {
        type: "string",
        unit: "",
        default: null,
        range: "wood|paper|ceramic|metal|plastic|stone|rubber"
      }
    },
    states: [],
    events: [
      "sweep",
      "contact"
    ],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "stack",
    version: 1,
    category: "rule",
    description: "\u5B9E\u4F53\u652F\u6491\u94FE\u4E0E\u5806\u9876\u68C0\u6D4B\uFF0C\u4F7F\u7528 pushLift \u65F6\u9010\u5C42\u6838\u5BF9\u4E0A\u65B9\u7EC4\u5408\u91CD\u5FC3",
    requires: [
      "targetsValid@1",
      "allReleased@1",
      "still@1",
      "hold@1",
      "all@1"
    ],
    conflicts: [],
    parameters: {
      floor: {
        type: "id",
        unit: "",
        default: null,
        range: "\u6C34\u5E73\u56FA\u5B9A\u5355\u7BB1\u4F53"
      },
      tag: {
        type: "tag",
        unit: "",
        default: null,
        range: "\u81F3\u5C11\u4E24\u4E2A\u7B49\u5927\u5C0F\u52A8\u6001\u65B9\u5757"
      }
    },
    states: [
      "links",
      "heightRatio"
    ],
    events: [],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  },
  {
    schemaVersion: 1,
    id: "row",
    version: 1,
    category: "rule",
    description: "\u6309\u5B9E\u9645 X \u5750\u6807\u6392\u5E8F\uFF0C\u68C0\u67E5\u540C\u4E00\u884C\u7684\u6DF1\u5EA6\u5DEE\u3001\u76F8\u90BB\u51C0\u8DDD\u3001\u59FF\u6001\u4E0E\u6240\u5728\u9AD8\u5EA6\uFF0C\u4E0D\u8981\u6C42\u6307\u5B9A\u987A\u5E8F\u548C\u7EDD\u5BF9\u4F4D\u7F6E",
    requires: [],
    conflicts: [],
    parameters: {
      tag: { type: "tag", unit: "", default: null, range: "\u81F3\u5C11\u4E24\u4E2A\u6709\u5C3A\u5BF8\u3001\u65E0\u56FA\u5B9A\u951A\u70B9\u7684\u52A8\u6001\u7269\u4F53" },
      centerY: { type: "number", unit: "m", default: null, range: "[-3,10]\uFF0C\u4E2D\u5FC3\u9AD8\u5EA6\u5141\u8BB8\u8BEF\u5DEE 0.04 m" },
      tolerance: { type: "number", unit: "m", default: null, range: "[0,1]\uFF0C\u6574\u884C\u6700\u5927 Z \u5DEE" },
      angle: { type: "number", unit: "deg", default: null, range: "[0,45]\uFF0C\u5404\u8F74\u6700\u5927\u89D2\u5DEE" },
      maxGap: { type: "number", unit: "m", default: null, range: "[0,8]\uFF0C\u76F8\u90BB\u7269\u4F53\u6700\u5927\u51C0\u8DDD" },
      assist: { type: "number", unit: "m", default: 0, range: "[0,1]\uFF0C\u62FF\u8D77\u540E\u677E\u624B\u7684\u90BB\u884C\u8F85\u52A9\u8DDD\u79BB" }
    },
    states: ["aligned"],
    events: [],
    source: "workshop:procedural",
    license: "LicenseRef-Workshop-Internal"
  }
];

// contracts/assembly.ts
var trustedPredicates = [];

// contracts/errors.ts
var ContractError = class extends Error {
  constructor(protocol, path, code, detail) {
    super(`${protocol} ${path || "/"} ${code}: ${detail}`);
    this.protocol = protocol;
    this.path = path;
    this.code = code;
  }
  protocol;
  path;
  code;
};

// contracts/predicates.ts
var fields = ["position", "rotation", "velocity", "angularVelocity", "alive", "dragging", "locked"];
function checkValue(protocol, path, p, value) {
  if (typeof value !== p.type || p.type === "number" && !Number.isFinite(value))
    throw new ContractError(protocol, path, "E_TYPE", `expected ${p.type}, got ${value}`);
  if (p.type === "number" && typeof value === "number" && (value < p.min || value > p.max))
    throw new ContractError(protocol, path, "E_RANGE", `${value} outside [${p.min},${p.max}]`);
}
function descriptor(pkg, index) {
  const path = "/predicates/" + index;
  if (typeof pkg.evaluate !== "function") throw new ContractError("Capability", path, "E_REQUIRED", "missing evaluate");
  if (!pkg.states.length || pkg.states.some((field) => !fields.includes(field)))
    throw new ContractError("Capability", path + "/states", "E_STATE", "expected observable target fields");
  const parameters = Object.fromEntries(Object.entries(pkg.parameters).map(([name, p]) => {
    const at = path + "/parameters/" + name;
    if (p.type === "number") {
      if (!Number.isFinite(p.min) || !Number.isFinite(p.max) || p.min > p.max)
        throw new ContractError("Capability", at, "E_RANGE", "expected finite ordered bounds");
    } else if (p.type !== "boolean") throw new ContractError("Capability", at, "E_TYPE", "expected number or boolean");
    if (p.default !== void 0) checkValue("Capability", at + "/default", p, p.default);
    const range = (p.default === void 0 ? "required " : "optional ") + (p.type === "number" ? `[${p.min},${p.max}]` : "true|false");
    return [name, { type: p.type, unit: p.type === "number" ? p.unit : "", default: p.default ?? null, range }];
  }));
  const { id, version, description, source, license, requires, conflicts, states } = pkg;
  return {
    schemaVersion: 1,
    id,
    version,
    category: "rule",
    description,
    source,
    license,
    parameters,
    requires: [...requires],
    conflicts: [...conflicts],
    states: [...states],
    events: []
  };
}
function bindPredicate(pkg, node, path) {
  const ref = pkg.id + "@" + pkg.version;
  const base = path + "/params/";
  for (const name of Object.keys(node.params)) {
    if (!Object.hasOwn(pkg.parameters, name)) throw new ContractError("Level", base + name, "E_ADDITIONALPROPERTIES", ref);
  }
  const params = Object.freeze(Object.fromEntries(Object.entries(pkg.parameters).map(([name, p]) => {
    const value = Object.hasOwn(node.params, name) ? node.params[name] : p.default;
    if (value === void 0) throw new ContractError("Level", base + name, "E_REQUIRED", ref);
    checkValue("Level", base + name, p, value);
    return [name, value];
  })));
  const { evaluate, states } = pkg;
  return (o) => {
    const actual = Object.freeze(Object.fromEntries(states.map((name) => {
      const value = o[name];
      if (Array.isArray(value)) return [name, Object.freeze([...value])];
      if (typeof value !== "boolean") throw new Error(ref + " missing state " + name);
      return [name, value];
    })));
    const ok = evaluate(actual, params);
    if (typeof ok !== "boolean") throw new Error(ref + " must return a boolean");
    return { ok, actual, expected: { ref, params } };
  };
}

// contracts/validate.ts
var ajv = new import_ajv.default({ schemas: [Solution_schema_default, Level_schema_default, Capability_schema_default, Acceptance_schema_default, Report_schema_default], ownProperties: true });
var checkers = new Map([Solution_schema_default, Level_schema_default, Capability_schema_default, Acceptance_schema_default, Report_schema_default].map((s) => [s.title, ajv.getSchema(s.$id)]));
function fail(name, path, code, detail) {
  throw new ContractError(name, path, code, detail);
}
function shape(name, data, prefix = "") {
  const check = checkers.get(name);
  if (!check) fail(name, "/", "E_PROTOCOL", "unknown protocol");
  if (data?.schemaVersion !== void 0 && data.schemaVersion !== 1) {
    fail(name, prefix + "/schemaVersion", "E_VERSION", "\u672A\u77E5\u4E3B\u7248\u672C\uFF1B\u8BF7\u5148\u8FC1\u79FB\u81F3 schemaVersion 1\uFF0C\u518D\u6821\u9A8C");
  }
  if (!check(data)) {
    const err = check.errors[0];
    const field = err.params.missingProperty ?? err.params.additionalProperty;
    const tail = field == null ? "" : "/" + String(field).replace(/~/g, "~0").replace(/\//g, "~1");
    if (name === "Level" && err.keyword === "false schema" && err.instancePath.endsWith("/physics/parts")) {
      fail(name, err.instancePath, "E_CONFLICT", "choose either parts or collider");
    }
    const code = name === "Level" && /\/behaviors\/\d+\/type$/.test(err.instancePath) && err.keyword === "enum" ? "E_CONST" : "E_" + err.keyword.toUpperCase().replace(/ /g, "_");
    fail(name, prefix + err.instancePath + tail, code, err.message ?? "invalid");
  }
}
var key = (c) => `${c.id}@${c.version}`;
var reserved = /* @__PURE__ */ new Set(["predicate", ...registry_default.map((c) => c.id)]);
var installed = trustedPredicates.map(({ evaluate, ...metadata }) => ({ ...structuredClone(metadata), evaluate }));
var extensions = installed.map((pkg, i) => {
  if (reserved.has(pkg.id)) fail("Capability", "/predicates/" + i + "/id", "E_DUPLICATE", pkg.id);
  reserved.add(pkg.id);
  return descriptor(pkg, i);
});
var assembled = [...registry_default, ...extensions];
var entries = new Map(assembled.map((c) => [key(c), c]));
var prefabs = new Map(registry_default.filter((c) => c.geometry).map((c) => [key(c), c.geometry]));
var predicates = new Map(installed.map((pkg) => [key(pkg), pkg]));
function resolvePredicate(node, path) {
  const pkg = predicates.get(key(node));
  if (!pkg || pkg.version !== node.version || pkg.id !== node.id) fail("Level", path + "/id", "E_CAPABILITY", key(node));
  return bindPredicate(pkg, node, path);
}
function capabilities() {
  return structuredClone(assembled);
}
function catalog(rows, single = false) {
  if (!rows.length) fail("Capability", "/", "E_EMPTY", "empty registry");
  const entries2 = new Map(single ? assembled.map((c) => [key(c), c]) : []);
  const seen = /* @__PURE__ */ new Set();
  const path = (i) => single ? "" : "/" + i;
  rows.forEach((c, i) => {
    shape("Capability", c, path(i));
    if (seen.has(c.id)) fail("Capability", path(i) + "/id", "E_DUPLICATE", key(c));
    seen.add(c.id);
    entries2.set(key(c), c);
  });
  rows.forEach((c, i) => {
    for (const rel of ["requires", "conflicts"]) {
      c[rel].forEach((ref, j) => {
        const at = path(i) + "/" + rel + "/" + j;
        if (!entries2.has(ref)) fail("Capability", at, "E_REF", ref);
        if (ref === key(c) || rel === "requires" && c.conflicts.includes(ref)) fail("Capability", at, "E_CONFLICT", ref);
      });
    }
    const closure = /* @__PURE__ */ new Set();
    const stack = /* @__PURE__ */ new Set();
    function visit(ref) {
      if (stack.has(ref)) fail("Capability", path(i) + "/requires", "E_CYCLE", ref);
      if (closure.has(ref)) return;
      stack.add(ref);
      entries2.get(ref)?.requires.forEach(visit);
      stack.delete(ref);
      closure.add(ref);
    }
    visit(key(c));
    for (const ref of closure) {
      if (entries2.get(ref)?.conflicts.some((x) => closure.has(x))) fail("Capability", path(i) + "/requires", "E_CONFLICT", ref);
    }
  });
}
catalog(assembled);
function checkTreeSize(root) {
  let nodes = 0;
  function walk(node, path, depth) {
    if (++nodes > 1024 || depth > 32) fail("Level", path, "E_LIMIT", "condition tree exceeds 32 levels or 1024 nodes");
    if (node?.child) walk(node.child, path + "/child", depth + 1);
    if (Array.isArray(node?.children)) node.children.forEach((c, i) => walk(c, path + "/children/" + i, depth + 1));
  }
  walk(root, "/winCondition", 1);
}
function acceptsEmpty(rule) {
  const n = rule.value;
  switch (rule.op) {
    case "between":
      return Array.isArray(rule.value) && rule.value[0] === 0;
    case "approx":
      return n <= rule.tolerance;
    case "==":
      return n === 0;
    case "!=":
      return n !== 0;
    case "<":
      return 0 < n;
    case "<=":
      return 0 <= n;
    case ">":
      return 0 > n;
    case ">=":
      return 0 >= n;
  }
}
function capabilityReferences(data) {
  checkTreeSize(data?.winCondition);
  shape("Level", data);
  const references = /* @__PURE__ */ new Map();
  levelRefs(data, references);
  return [...references.values()];
}
function levelRefs(data, references) {
  const used = /* @__PURE__ */ new Set();
  const active = /* @__PURE__ */ new Set();
  function use(ref, category, path, scope = used) {
    const entry = entries.get(ref);
    if (!entry || entry.category !== category) fail("Level", path, "E_CAPABILITY", ref);
    if (references) {
      const row = references.get(ref) ?? { ref, category, paths: [] };
      if (row.paths.at(-1) !== path) row.paths.push(path);
      references.set(ref, row);
    }
    if (scope.has(ref) && !references) return;
    for (const prev of scope) {
      if (entry.conflicts.includes(prev) || entries.get(prev).conflicts.includes(ref)) fail("Level", path, "E_CONFLICT", ref);
    }
    scope.add(ref);
    active.add(ref);
    for (const dep of entry.requires) use(dep, entries.get(dep).category, path, scope);
  }
  function component(c, category, path, scope = used) {
    use(`${c.type}@${c.version ?? 1}`, category, path + "/type", scope);
  }
  use(data.scene.template, "scene", "/scene/template");
  const orbit = data.scene.orbit;
  if (orbit) {
    use("orbit@1", "interaction", "/scene/orbit");
    if ((orbit.minPitch ?? 25) > (orbit.maxPitch ?? 85))
      fail("Level", "/scene/orbit/minPitch", "E_RANGE", "minPitch must not exceed maxPitch");
    if ((orbit.minZoom ?? 0.75) > (orbit.maxZoom ?? 1.8))
      fail("Level", "/scene/orbit/minZoom", "E_RANGE", "minZoom must not exceed maxZoom");
  }
  const ids = /* @__PURE__ */ new Set();
  const toggleIds = /* @__PURE__ */ new Set();
  const eliminableTags = /* @__PURE__ */ new Set();
  function register(id, path) {
    if (ids.has(id)) fail("Level", path + "/id", "E_DUPLICATE", id);
    ids.add(id);
  }
  data.objects.forEach((o, i) => {
    const path = "/objects/" + i;
    register(o.id, path);
    use(o.prefab, "object", path + "/prefab");
    function dimensions(shape2, size, at) {
      if (shape2 === "ball" && size?.some((v) => v !== size[0])) fail("Level", at + "/size", "E_SPHERE", "equal diameters required");
      if (shape2 === "cylinder" && size && size[0] !== size[2]) fail("Level", at + "/size", "E_RANGE", "cylinder needs matching X and Z diameters");
    }
    dimensions(prefabs.get(o.prefab)?.collider, o.size, path);
    const { collider, parts } = o.physics;
    if (o.physics.material) use("impact@1", "feedback", path + "/physics/material");
    if (o.physics.pushable && o.physics.type !== "dynamic")
      fail("Level", path + "/physics/pushable", "E_DEPENDENCY", "pushable requires dynamic");
    if (collider) dimensions(collider.shape, collider.size, path + "/physics/collider");
    parts?.forEach((part, k) => dimensions(part.shape, part.size, path + "/physics/parts/" + k));
    const seen = /* @__PURE__ */ new Set();
    const behaviors = /* @__PURE__ */ new Set();
    const drag = o.behaviors?.some((b) => b.type === "drag");
    o.behaviors?.forEach((b, j) => {
      const at = path + "/behaviors/" + j;
      component(b, "behavior", at, behaviors);
      if (seen.has(b.type)) fail("Level", at + "/type", "E_DUPLICATE", b.type);
      seen.add(b.type);
      if (b.type === "drag" && o.physics.type === "fixed") fail("Level", path + "/physics/type", "E_DEPENDENCY", "fixed body cannot drag");
      if (b.type === "drag") {
        if (b.rail) {
          const axes = o.physics.translations;
          if (o.physics.type !== "kinematic" || !axes || axes[1] || axes[0] === axes[2] || b.gesture || b.lift || b.canPush || b.liftMode && b.liftMode !== "fixed" || o.behaviors?.length !== 1)
            fail("Level", at + "/rail", "E_CONFLICT", "rail requires kinematic drag on one horizontal axis only");
          const axis = axes[0] ? 0 : 2;
          const [lo, hi, step] = b.rail;
          const limit = axis === 0 ? 4 : 3.5;
          const station = (v) => Math.abs((v - lo) / step - Math.round((v - lo) / step)) < 1e-6;
          if (Math.round((hi - lo) / step) < 1 || lo < -limit || hi > limit || o.position[axis] < lo || o.position[axis] > hi || !station(hi) || !station(o.position[axis]))
            fail("Level", at + "/rail", "E_RANGE", "rail endpoints and start must be valid stations");
        }
        if (b.liftMode === "vertical") {
          if (b.gesture !== "pushLift") fail("Level", at + "/liftMode", "E_DEPENDENCY", "vertical needs pushLift");
          if (b.lift !== void 0) fail("Level", at + "/lift", "E_CONFLICT", "vertical uses carryHeight");
        }
        if (b.gesture === "pushLift") {
          if (o.physics.type !== "dynamic") fail("Level", path + "/physics/type", "E_DEPENDENCY", "pushLift needs a dynamic body");
          if (o.physics.lockRotation) fail("Level", path + "/physics/lockRotation", "E_CONFLICT", "pushLift requires free rotation");
          if (o.physics.rotations?.includes(false)) fail("Level", path + "/physics/rotations", "E_CONFLICT", "pushLift requires free rotation");
          if (o.physics.translations?.[1] === false) fail("Level", path + "/physics/translations", "E_CONFLICT", "pushLift requires vertical motion");
          if (b.liftMode === "adaptive") fail("Level", at + "/liftMode", "E_CONFLICT", "pushLift cannot auto-lift");
          if (!b.canPush) fail("Level", at + "/canPush", "E_DEPENDENCY", "pushLift needs canPush");
          if (b.carryHeight === void 0) fail("Level", at + "/carryHeight", "E_REQUIRED", "pushLift needs carryHeight");
        } else {
          if (b.carryHeight !== void 0) fail("Level", at + "/carryHeight", "E_DEPENDENCY", "carryHeight requires pushLift");
          if (b.releaseSpeed !== void 0) fail("Level", at + "/releaseSpeed", "E_DEPENDENCY", "releaseSpeed requires pushLift");
        }
      }
      if (b.type === "drag" && b.maxPushForce !== void 0 && !b.canPush)
        fail("Level", at + "/maxPushForce", "E_DEPENDENCY", "maxPushForce requires canPush");
      if (b.type === "drag" && b.liftMode === "adaptive" && o.physics.translations?.[1] === false)
        fail("Level", at + "/liftMode", "E_CONFLICT", "adaptive lift requires vertical motion");
      if (b.type === "snap" && !drag) fail("Level", at + "/type", "E_DEPENDENCY", "snap requires drag");
      if (b.type === "snap" && b.viaTop && b.aimHeight === void 0)
        fail("Level", at + "/viaTop", "E_DEPENDENCY", "viaTop requires an opening height");
      if (b.type === "snap" && b.aimHeight !== void 0 && !o.behaviors?.some((d) => d.type === "drag" && d.liftMode === "vertical"))
        fail("Level", at + "/aimHeight", "E_DEPENDENCY", "aimHeight requires vertical drag");
      if (b.type === "click" && b.action !== "toggle" && b.initial !== void 0) fail("Level", at + "/initial", "E_DEPENDENCY", "initial requires toggle");
      if (b.type === "click" && b.action === "toggle") toggleIds.add(o.id);
      if (b.type === "click" && b.action === "eliminate") o.tags?.forEach((tag) => eliminableTags.add(tag));
      if (b.type === "wander") {
        if (b.lastSpeed !== void 0 && !o.behaviors?.some((d) => d.type === "click" && d.action === "eliminate"))
          fail("Level", at + "/lastSpeed", "E_DEPENDENCY", "lastSpeed requires click.eliminate");
        if (o.physics.type !== "kinematic") fail("Level", path + "/physics/type", "E_DEPENDENCY", "wander requires kinematic");
        if (b.min.some((v, k) => v > b.max[k])) fail("Level", at + "/min", "E_RANGE", "min must not exceed max");
      }
    });
  });
  data.zones.forEach((z, i) => register(z.id, "/zones/" + i));
  const objects = new Map(data.objects.map((o) => [o.id, o]));
  const tags = new Set(data.objects.flatMap((o) => o.tags ?? []));
  const zones = new Set(data.zones.map((z) => z.id));
  const assisted = /* @__PURE__ */ new Set();
  function rule(c, path, negated = false, parent, grandparent) {
    if (c.type === "predicate") {
      resolvePredicate(c, path);
      use(key(c), "rule", path + "/id");
    } else component(c, "rule", path);
    if ("child" in c) rule(c.child, path + "/child", c.type === "not" ? !negated : negated, c, parent);
    if ("children" in c) c.children.forEach((child, i) => rule(child, path + "/children/" + i, negated, c, parent));
    if ("target" in c && !objects.has(c.target)) fail("Level", path + "/target", "E_REF", c.target);
    if (c.type === "angle" && c.axis === "up" && (c.value < 0 || c.value > 180))
      fail("Level", path + "/value", "E_RANGE", "up requires a tilt from 0 to 180 degrees");
    if ("tag" in c && !tags.has(c.tag)) fail("Level", path + "/tag", "E_TARGET", c.tag);
    if (c.type === "row") {
      const members = data.objects.filter((o) => o.tags?.includes(c.tag));
      if (members.length < 2) fail("Level", path + "/tag", "E_TARGET", "row needs at least two members");
      if (members.some((o) => !o.size || o.physics.type !== "dynamic" || o.behaviors?.some((b) => b.type === "snap")))
        fail("Level", path + "/tag", "E_CONFLICT", "row requires sized dynamic members without anchors");
      if (c.assist && (negated || parent?.type !== "all" || grandparent !== data.winCondition || grandparent.type !== "hold"))
        fail("Level", path + "/assist", "E_DEPENDENCY", "alignment assist requires hold(all(...))");
      if (c.assist) for (const o of members) {
        if (!o.behaviors?.some((b) => b.type === "drag" && b.liftMode === "vertical"))
          fail("Level", path + "/assist", "E_DEPENDENCY", "alignment assist requires vertical drag");
        if (assisted.has(o.id)) fail("Level", path + "/tag", "E_CONFLICT", "multiple alignment assists for " + o.id);
        assisted.add(o.id);
      }
    }
    if (c.type === "stack") {
      const floor = objects.get(c.floor);
      if (!floor) fail("Level", path + "/floor", "E_REF", c.floor);
      const blocks = data.objects.filter((o) => o.tags?.includes(c.tag));
      if (blocks.length < 2) fail("Level", path + "/tag", "E_TARGET", "stack needs at least two members");
      if (data.scene.gravity[1] >= 0) fail("Level", "/scene/gravity/1", "E_DEPENDENCY", "stack requires downward gravity");
      if (floor.physics.type !== "fixed") fail("Level", path + "/floor", "E_DEPENDENCY", "stack requires a fixed floor");
      const freeBlocks = new Set(blocks.filter((o) => o.behaviors?.some((b) => b.type === "drag" && b.gesture === "pushLift")));
      let dimensions;
      for (const o of [floor, ...blocks]) {
        const at = "/objects/" + data.objects.indexOf(o);
        const { parts, collider, type, translations } = o.physics;
        const geom = prefabs.get(o.prefab);
        const shape2 = parts?.[0] ?? collider ?? { shape: geom.collider, size: o.size ?? geom.size };
        if (parts && parts.length !== 1 || shape2.shape !== "box")
          fail("Level", at + "/physics", "E_DEPENDENCY", "stack requires a single box collider");
        if (o.rotation && (o.rotation[0] % 360 || o.rotation[2] % 360))
          fail("Level", at + "/rotation", "E_RANGE", "stack requires upright boxes");
        if (o === floor && !o.tags?.includes(c.tag)) continue;
        if (freeBlocks.size && !freeBlocks.has(o) && !(o.physics.rotations?.every(Boolean) ?? o.physics.lockRotation === false))
          fail("Level", at + "/physics", "E_CONFLICT", "free stack requires every block to rotate");
        if (type !== "dynamic" || translations?.[1] === false || o.behaviors?.some((b) => b.type === "snap" && b.lock))
          fail("Level", at + "/physics", "E_CONFLICT", "stack requires dynamic blocks with free vertical motion and no locking");
        if (dimensions && shape2.size.some((v, i) => v !== dimensions[i]))
          fail("Level", at + "/physics", "E_CONFLICT", "stack blocks must have equal collider dimensions");
        dimensions = shape2.size;
      }
      if (negated || parent?.type !== "all" || grandparent?.type !== "hold")
        fail("Level", path, "E_DEPENDENCY", "stack requires hold(all(...))");
      for (const kind of ["targetsValid", "allReleased", "still"]) {
        if (!parent.children.some((s) => s.type === kind && "tag" in s && s.tag === c.tag))
          fail("Level", path, "E_DEPENDENCY", "missing " + kind + " for " + c.tag);
      }
    }
    if ("op" in c) {
      if (Array.isArray(c.value) && c.value[0] > c.value[1]) fail("Level", path + "/value", "E_RANGE", "min must not exceed max");
      if (c.type !== "compare" && [c.value].flat().some((n) => typeof n !== "number" || !Number.isSafeInteger(n) || n < 0))
        fail("Level", path + "/value", "E_RANGE", "count requires nonnegative integers");
    }
    if (c.type === "compare" && c.property === "on" && !toggleIds.has(c.target)) {
      fail("Level", path + "/target", "E_DEPENDENCY", "on requires click.toggle on " + c.target);
    }
    if (c.type === "eliminated" && !eliminableTags.has(c.tag)) {
      fail("Level", path + "/tag", "E_DEPENDENCY", "eliminated requires click.eliminate on a member of " + c.tag);
    }
    if (c.type === "countInZone") {
      if (!zones.has(c.zone)) fail("Level", path + "/zone", "E_REF", c.zone);
      if (acceptsEmpty(c) !== negated) {
        if (negated || parent?.type !== "all" || grandparent?.type !== "hold") fail("Level", path, "E_DEPENDENCY", "clearance requires hold(all(...))");
        const siblings = parent.children;
        const list = path.slice(0, path.lastIndexOf("/"));
        if (siblings.length < 3) fail("Level", list, "E_MINITEMS", "clearance needs three guards");
        for (const kind of ["targetsValid", "allReleased", "countInZone"]) {
          if (!siblings.some((s) => s.type === kind && "tag" in s && s.tag === c.tag && (s.type !== "countInZone" || s.zone === c.zone && s.op === "==" && s.value === 0)))
            fail("Level", list, "E_DEPENDENCY", "missing " + kind + " for " + c.tag + " at " + c.zone);
        }
      }
    }
  }
  rule(data.winCondition, "/winCondition");
  component(data.onWin[0], "feedback", "/onWin/0");
  for (const pkg of extensions) {
    if (!active.has(key(pkg))) continue;
    for (const ref of pkg.conflicts) {
      if (active.has(ref)) fail("Level", "/winCondition", "E_CONFLICT", key(pkg) + " conflicts with " + ref);
    }
  }
  const motion = data.onWin[0].motion;
  if (motion && !objects.has(motion.target)) fail("Level", "/onWin/0/motion/target", "E_REF", motion.target);
  if (motion?.finish) {
    const { axis, direction, line } = motion.finish;
    if (direction * (motion.to["xyz".indexOf(axis)] - line) <= 0)
      fail("Level", "/onWin/0/motion/finish/line", "E_RANGE", "destination must be beyond the finish plane");
  }
}
function validate(name, data, level) {
  if (name === "Capability") return Array.isArray(data) ? catalog(data) : catalog([data], true);
  if (name === "Level") checkTreeSize(data?.winCondition);
  shape(name, data);
  if (name === "Level") return levelRefs(data);
  if (!level) fail(name, "/levelId", "E_CONTEXT", "provide the Level document");
  validate("Level", level);
  for (const field of ["levelId", "revision", "seed"]) {
    if (data[field] !== level[field === "levelId" ? "id" : field]) fail(name, "/" + field, "E_REF", "Level mismatch");
  }
  const objects = new Set(level.objects.map((o) => o.id));
  function steps(items, base) {
    let pressed = false;
    let previousPoint = false;
    items.forEach((step, i) => {
      const path = `${base}/${i}`;
      if (step.target != null && !objects.has(step.target)) fail(name, path + "/target", "E_REF", step.target);
      if (step.type === "wait") return;
      if (step.repeat && !previousPoint) fail(name, path + "/repeat", "E_SEQUENCE", "missing earlier press");
      if (step.type === "click" || step.type === "down") previousPoint = true;
      if (pressed !== ["move", "up"].includes(step.type)) fail(name, path + "/type", "E_SEQUENCE", step.type);
      pressed = step.type === "down" || step.type === "move";
    });
    if (pressed && name === "Solution") fail(name, base, "E_SEQUENCE", "missing up");
  }
  if (name === "Solution") steps(data.steps, "/steps");
  if (name === "Acceptance") {
    const seen = /* @__PURE__ */ new Set();
    data.cases.forEach((c, i) => {
      if (seen.has(c.id)) fail(name, `/cases/${i}/id`, "E_DUPLICATE", c.id);
      if (c.source !== data.cases[0].source) fail(name, `/cases/${i}/source`, "E_SOURCE", "separate independent and author cases");
      seen.add(c.id);
      steps(c.steps, `/cases/${i}/steps`);
    });
  }
  if (name === "Report") {
    data.input.forEach((step, i) => {
      for (const field of ["target", "hitId"]) {
        if (step[field] != null && !objects.has(step[field])) fail(name, `/input/${i}/${field}`, "E_REF", String(step[field]));
      }
    });
  }
}

// contracts/author-guide.ts
var guide = {};
function explain(ref, terms, note) {
  guide[ref] = { terms: terms.split(" "), note };
}
explain("drag@1", "\u642C\u8FD0 \u642C\u52A8 \u62FF\u8D77 \u62D6\u52A8 \u63A8\u63D0 \u63A8\u52A8 \u957F\u6309", "gesture=pushLift \u9700\u8981\u52A8\u6001\u521A\u4F53\u3001\u5F00\u653E\u65CB\u8F6C\u4E0E\u7AD6\u5411\u5E73\u79FB\u3001canPush \u548C carryHeight\u3002\u6838\u5BF9\u77ED\u79FB\u63A8\u52A8\u548C\u957F\u6309\u63D0\u8D77\u3002");
explain("box@1", "\u79EF\u6728 \u65B9\u5757 \u76D2\u5B50", "\u5916\u5F62\u4E0E\u78B0\u649E\u4F53\u5206\u522B\u58F0\u660E\u3002\u627F\u91CD\u9700\u53E6\u6838\u5BF9 stack@1 \u7684\u5355\u76D2\u3001\u7B49\u5C3A\u5BF8\u3001\u91CD\u529B\u53CA\u81EA\u7531\u8FD0\u52A8\u7EA6\u675F\u3002");
explain("stack@1", "\u5806\u53E0 \u53E0\u653E \u627F\u91CD \u642D\u5EFA", "\u52A8\u6001\u7B49\u5C3A\u5BF8\u5355\u76D2\u3001\u4E0B\u5411\u91CD\u529B\u3001\u56FA\u5B9A\u5730\u9762\u3001\u5F00\u653E\u7AD6\u5411\u5E73\u79FB\u3002\u9700\u5904\u4E8E hold(all(...))\uFF0C\u540C\u6807\u7B7E\u540C\u65F6\u68C0\u67E5\u6709\u6548\u3001\u91CA\u653E\u4E0E\u9759\u6B62\u3002\u6838\u5BF9\u5B9E\u9645\u63A5\u89E6\u4E0E\u652F\u6491\u94FE\u3002");
explain("row@1", "\u5BF9\u9F50 \u6392\u9F50 \u6210\u6392 \u6A2A\u6392", "\u6CBF\u4E16\u754C X \u6392\u5217\uFF0C\u9650\u5236 Z \u5DEE\u4E0E\u51C0\u8DDD\u3002\u81F3\u5C11\u4E24\u4E2A\u6709\u5C3A\u5BF8\u7684\u52A8\u6001\u5BF9\u8C61\uFF0C\u4E0D\u5141\u8BB8 snap\u3002\u8F85\u52A9\u5438\u9644\u53E6\u9700\u7AD6\u76F4\u62D6\u52A8\u53CA\u9876\u5C42\u4FDD\u6301\u6761\u4EF6\u3002");
explain("click@1", "\u5F00\u5173 \u5173\u706F \u5F00\u706F \u5207\u6362 \u8F7B\u70B9", "action=toggle \u53EF\u8BFB on\uFF0Cinitial \u4EC5\u7528\u4E8E toggle\u3002\u9700\u53E6\u6838\u5BF9 compare@1 \u7684\u72B6\u6001\u68C0\u67E5\u3001\u91CD\u7F6E\u548C\u5B9E\u9645\u753B\u9762\u540C\u6B65\u3002");
explain("compare@1", "\u72B6\u6001\u68C0\u67E5 \u5C5E\u6027\u6BD4\u8F83", "property=on \u8981\u6C42\u540C\u76EE\u6807 click@1 \u7684 action=toggle\u3002\u5E03\u5C14\u503C\u53EA\u5141\u8BB8\u76F8\u7B49\u6216\u4E0D\u7B49\u3002");
explain("wander@1", "\u6E38\u8D70 \u5DE1\u6E38 \u968F\u673A\u79FB\u52A8 \u672B\u901F", "\u8981\u6C42\u8FD0\u52A8\u5B66\u521A\u4F53\u3002lastSpeed \u9700\u8981\u540C\u5BF9\u8C61 click@1 \u7684 action=eliminate\uFF0C\u4ECE\u591A\u4E2A\u53EF\u6D88\u706D\u76EE\u6807\u51CF\u81F3\u6700\u540E\u4E00\u4E2A\u624D\u751F\u6548\u3002");
explain("countInZone@1", "\u533A\u57DF \u68C0\u6D4B\u533A \u6807\u7B7E\u8BA1\u6570 \u5165\u533A", "\u533A\u57DF\u76F8\u4EA4\u6309\u6807\u7B7E\u53CA\u5BF9\u8C61 ID \u53BB\u91CD\u3002\u987B\u9A8C\u8BC1\u90E8\u5206\u76F8\u4EA4\u3001\u9519\u533A\u3001\u91CD\u53E0\u591A\u533A\u3001\u79FB\u51FA\u56DE\u9000\u548C\u4E1A\u52A1\u5F52\u5C5E\uFF0C\u4E0D\u80FD\u7531\u76F8\u4EA4\u76F4\u63A5\u8BA4\u5B9A\u6B63\u786E\u6295\u653E\u3002");
explain("allReleased@1", "\u91CA\u653E \u653E\u624B \u677E\u5F00", "\u53EA\u68C0\u67E5\u6807\u7B7E\u6210\u5458\u662F\u5426\u5DF2\u677E\u624B\u3002\u53E6\u9A8C\u76EE\u6807\u6709\u6548\u6027\u3001\u4F4D\u7F6E\u53CA\u7A33\u5B9A\u6027\u3002");
explain("targetsValid@1", "\u6709\u6548\u76EE\u6807 \u8D8A\u754C\u68C0\u6D4B", "\u6838\u5B9E\u540C\u4E00\u7EC4\u521D\u59CB\u76EE\u6807\u6301\u7EED\u6709\u6548\u3002");
explain("still@1", "\u9759\u6B62 \u7A33\u5B9A", "\u68C0\u67E5\u7EBF\u901F\u5EA6\u4E0E\u89D2\u901F\u5EA6\u3002\u6301\u7EED\u6027\u9700\u53E6\u7528 hold@1\u3002");
explain("hold@1", "\u4FDD\u6301 \u6301\u7EED \u8BA1\u65F6", "\u6838\u5BF9\u4E2D\u65AD\u6E05\u96F6\u53CA\u5B9E\u9645\u8FDE\u7EED\u65F6\u95F4\u3002");
explain("orbit@1", "\u65CB\u8F6C\u89C6\u89D2 \u65CB\u8F6C\u573A\u666F \u7F29\u653E", "\u68C0\u67E5\u7A7A\u767D\u5904\u8D77\u624B\u3001\u73AF\u7ED5\u540E\u70B9\u9009\u548C\u590D\u4F4D\u3002");
explain("impact@1", "\u97F3\u6548 \u649E\u51FB \u78B0\u649E\u58F0", "\u6309\u6750\u8D28\u548C\u6CD5\u5411\u901F\u5EA6\u9A8C\u8BC1\uFF0C\u53E6\u67E5\u6301\u7EED\u63A5\u89E6\u53BB\u91CD\u3002");
explain("snap@1", "\u5438\u9644 \u5F52\u4F4D", "\u9700\u8981\u540C\u5BF9\u8C61\u7684 drag@1\u3002\u6838\u5BF9\u534A\u5F84\u3001\u5782\u76F4\u5BB9\u5DEE\u548C\u78B0\u649E\u3002");
var groups = [
  { words: ["\u5206\u7C7B", "\u5206\u62E3", "\u5F52\u7C7B", "\u6295\u653E"], refs: ["countInZone@1", "targetsValid@1", "allReleased@1"] },
  { words: ["\u5806\u53E0", "\u79EF\u6728", "\u627F\u91CD", "\u53E0\u653E"], refs: ["box@1", "stack@1"] },
  { words: ["\u5F00\u5173", "\u5173\u706F", "\u5F00\u706F", "\u5207\u6362"], refs: ["click@1", "compare@1"] }
];
var key2 = (c) => c.id + "@" + c.version;
var hint = (c) => guide[key2(c)];
function match(c, word) {
  if (!word) return ["category"];
  if (word.includes("@")) return key2(c) === word ? ["id@version"] : [];
  const text = word.toLowerCase();
  const hits = [];
  function test(field, value) {
    if (value.toLowerCase().includes(text)) hits.push(field);
  }
  test("id", c.id);
  test("description", c.description);
  for (const alias of hint(c)?.terms ?? []) test("alias." + alias, alias);
  for (const name of c.states) test("states." + name, name);
  for (const name of c.events) test("events." + name, name);
  for (const [name, p] of Object.entries(c.parameters)) {
    test("parameters." + name, name);
    test("parameters." + name + ".range", p.range);
  }
  for (const { words, refs } of groups) if (refs.includes(key2(c))) {
    const concept = words.find((w) => word.endsWith(w));
    if (concept) hits.push("combination." + concept);
  }
  return hits;
}
function lookup(category, term) {
  const rows = capabilities();
  const word = term.trim();
  const found = rows.filter((c) => category === "*" || c.category === category).map((entry) => ({ entry, via: match(entry, word) })).filter((row) => row.via.length);
  if (!found.length && word.includes("@")) {
    const available = rows.filter((c) => c.id === word.split("@")[0]).map((c) => c.category + " " + key2(c));
    throw new ContractError(
      "Capability",
      "/id",
      "E_CAPABILITY",
      category + " " + word + " \u672A\u88C5\u914D\u6216\u7C7B\u522B\u4E0D\u5339\u914D\u3002\u53EF\u67E5\u7248\u672C " + (available.join("\u3001") || "\u65E0") + "\u3002\u8BF7\u6309\u7C7B\u522B\u67E5\u8BE2\u5F53\u524D\u53EF\u7528 ID \u548C\u4E3B\u7248\u672C"
    );
  }
  return found;
}
function findCapabilities(category = "*", term = "") {
  return lookup(category, term).map((row) => row.entry);
}
function searchCapabilities(category = "*", term = "") {
  const found = lookup(category, term);
  const results = found.map(({ entry, via }) => ({
    ...entry,
    ref: key2(entry),
    via,
    installation: "\u5DF2\u88C5\u914D",
    status: "\u9700\u9A8C\u8BC1",
    constraints: hint(entry)?.note ?? "\u5148\u6838\u5BF9\u53C2\u6570\u3001\u4F9D\u8D56\u4E0E\u540C\u5BF9\u8C61\u51B2\u7A81\uFF0C\u518D\u9A8C\u8BC1\u76EE\u6807\u5B9E\u6D4B\u72B6\u6001\u3002",
    inspect: "author inspect " + key2(entry)
  }));
  const categories = [...new Set(capabilities().map((c) => c.category))];
  return {
    category,
    term,
    results,
    categories,
    check: "author refs \u68C0\u67E5\u5B8C\u6574 Level\uFF0C\u518D\u6267\u884C\u53CC\u8F93\u5165\u81EA\u68C0\u3002\u7EC4\u5408\u5019\u9009\u9700\u8981\u6838\u5BF9\u5B9E\u9645\u72B6\u6001\u548C\u53CD\u9988\u3002",
    ...!results.length && { status: "\u7F3A\u5931", next: "\u5148\u6309\u7C7B\u522B author list \u5217\u4E3E\uFF0C\u4E5F\u53EF\u67E5\u76F8\u90BB\u8BCD\uFF08\u62D6\u52A8\u3001\u533A\u57DF\u3001\u72B6\u6001\u68C0\u67E5\u3001\u4FDD\u6301\uFF09\u3002\u4ECD\u7F3A\u5931\u65F6\u8BB0\u5F55\u539F\u9700\u6C42\u3001\u5DF2\u8BD5\u5173\u952E\u8BCD\u4E0E\u53EF\u884C\u66FF\u4EE3\u65B9\u6848\uFF0C\u5411\u7EF4\u62A4\u8005\u53CD\u9988\u3002" }
  };
}
function inspectCombination(refs, declarations = []) {
  const entries2 = new Map(capabilities().map((c) => [key2(c), c]));
  const selected = /* @__PURE__ */ new Set(), issues = /* @__PURE__ */ new Set();
  function visit(ref) {
    if (selected.has(ref)) return;
    const entry = entries2.get(ref);
    if (!entry) {
      const alternatives = [...entries2.keys()].filter((k) => k.split("@")[0] === ref.split("@")[0]);
      issues.add("E_CAPABILITY " + (declarations.includes(ref) ? "\u4EC5\u767B\u8BB0" : "\u7F3A\u5931") + " " + ref + "\u3002\u53EF\u67E5\u7248\u672C " + (alternatives.join("\u3001") || "\u65E0"));
      return;
    }
    selected.add(ref);
    if (!entry.license || !entry.source) issues.add("E_LICENSE \u7F3A\u6388\u6743\u4FE1\u606F " + ref);
    for (const dep of entry.requires) visit(dep);
  }
  if (!refs.length) issues.add("E_REQUIRED \u9700\u7ED9\u51FA ID@\u4E3B\u7248\u672C");
  for (const ref of refs) visit(ref);
  for (const ref of selected) {
    const entry = entries2.get(ref);
    for (const conflict of entry.conflicts) if (selected.has(conflict))
      issues.add("E_CONFLICT " + [ref, conflict].sort().join(" \u4E0E "));
  }
  return {
    refs,
    closure: [...selected],
    issues: [...issues],
    status: issues.size ? "\u53D7\u9650" : "\u9700\u9A8C\u8BC1",
    constraints: [...selected].flatMap((ref) => guide[ref] ? [guide[ref].note] : []),
    next: "\u4F9D\u8D56\u6E05\u5355\u4E0D\u81EA\u52A8\u8865\u5168\u914D\u7F6E\u3002\u8BF7\u7528 author refs \u68C0\u9A8C\u5B9E\u9645\u5F15\u7528\u4E0E\u8DE8\u5B57\u6BB5\u524D\u63D0\u3002"
  };
}
function assessDesign(value) {
  const text = (v) => typeof v === "string" && v.trim().length > 0;
  function fields2(o, keys, at) {
    if (!o || typeof o !== "object" || Array.isArray(o))
      throw new ContractError("Capability", at, "E_DESIGN", "\u9700\u8981\u8BBE\u8BA1\u8BB0\u5F55");
    for (const k of keys) if (!text(o[k]))
      throw new ContractError("Capability", at + "/" + k, "E_DESIGN", "\u9700\u8981\u975E\u7A7A\u8BF4\u660E");
  }
  function strings(v, at) {
    if (!Array.isArray(v) || !v.every(text)) throw new ContractError("Capability", at, "E_DESIGN", "\u9700\u8981\u8BF4\u660E\u5217\u8868");
  }
  fields2(value, ["task", "key", "catalog", "challenge", "controls", "recovery", "observation"], "");
  strings(value.questions, "/questions");
  if (!Array.isArray(value.goals) || !value.goals.length)
    throw new ContractError("Capability", "/goals", "E_DESIGN", "\u81F3\u5C11\u4E00\u9879\u76EE\u6807");
  const issues = [...value.questions];
  if (value.budget !== "within") issues.push("\u9884\u7B97\u9700\u6838\u5B9A");
  if (value.permission !== "verified") issues.push("\u6743\u9650\u9700\u6838\u5B9A");
  const seen = /* @__PURE__ */ new Set();
  let category = "A";
  const goals = value.goals.map((goal, i) => {
    const at = "/goals/" + i;
    fields2(goal, ["id", "requirement", "scope", "basis", "positive", "negative", "measure", "feedback"], at);
    const { id, scope, refs } = goal;
    if (!text(id) || seen.has(id)) throw new ContractError("Capability", at + "/id", "E_DESIGN", "\u7F16\u53F7\u91CD\u590D");
    seen.add(id);
    strings(refs, at + "/refs");
    if (scope === "core") category = "C";
    else if (scope === "extension") {
      if (category !== "C") category = "B";
    } else if (scope !== "data") throw new ContractError("Capability", at + "/scope", "E_DESIGN", "data | extension | core");
    if (!refs.length && scope === "data") issues.push(id + " \u7F3A\u80FD\u529B\u4F9D\u636E");
    for (const ref of refs) for (const issue of inspectCombination([ref]).issues) issues.push(id + " " + issue);
    return { id, scope, refs };
  });
  const advice = category === "C" ? "\u505C\u6B62\u5E76\u62A5\u544A\u6838\u5FC3\u53D8\u66F4" : category === "B" ? "\u8BB0\u5F55\u80FD\u529B\u7F3A\u53E3\uFF0C\u5411\u7EF4\u62A4\u8005\u53CD\u9988" : issues.length ? "\u5148\u6F84\u6E05\u6216\u8865\u8BC1" : "\u53EF\u5F00\u59CB\u6570\u636E\u5236\u5173\uFF0C\u4EA4\u4ED8\u524D\u5B8C\u6210\u753B\u9762\u68C0\u67E5\u548C\u53CC\u7AEF\u81EA\u6D4B";
  return {
    task: value.task,
    key: value.key,
    catalog: value.catalog,
    goals,
    proposal: category === "A" && issues.length ? "\u5F85\u6838\u5B9A" : category,
    issues,
    advice
  };
}
function searchAssets(rows, term) {
  const text = term.trim().toLowerCase();
  const matches = rows.filter((a) => text && [a.id, ...a.tags, ...a.roles].some((v) => v.toLowerCase().includes(text)));
  const authorized = matches.filter((a) => a.license === "CC0-1.0" && a.source && a.proof);
  return {
    term,
    matched: matches.length,
    restricted: matches.length - authorized.length,
    status: authorized.length ? "\u9700\u9A8C\u8BC1" : matches.length ? "\u53D7\u9650" : "\u7F3A\u5931",
    axes: "glTF\uFF0CY \u5411\u4E0A\u3002size \u548C center \u6309\u672C\u5730 XYZ\uFF0Ccenter \u76F8\u5BF9\u539F\u70B9\u3002\u5E94\u7528\u7F29\u653E\u548C\u67A2\u8F74\u540E\u590D\u6D4B\u78B0\u649E\u3002",
    results: authorized.slice(0, 12).map(({ id, source, license, bytes, size, center, units, suggestedCollider, sha256 }) => ({ id, source, license, bytes, size, center, units, suggestedCollider, sha256 })),
    next: "\u4EC5\u5217\u524D 12 \u4EF6\u3002\u6309\u6807\u7B7E\u7EC6\u67E5\uFF0C\u518D\u7528 choose \u6838\u5B9E\u9884\u7B97\u4E0E\u6A21\u578B\u6458\u8981\u3002\u7D20\u6750\u4E0D\u63D0\u4F9B\u884C\u4E3A\u3002"
  };
}

// contracts/author.ts
function error(path, message) {
  throw new ContractError("Level", path, "E_EDIT", message);
}
var record = (v) => !!v && typeof v === "object" && !Array.isArray(v);
function editObjects(source, edits) {
  validate("Level", source);
  if (!Array.isArray(edits) || !edits.length) error("/edits", "expected a non-empty list");
  const next = structuredClone(source);
  next.revision++;
  edits.forEach((e, i) => {
    const path = "/edits/" + i;
    if (!record(e)) error(path, "expected an object");
    const allowed = {
      add: ["op", "object"],
      clone: ["op", "id", "newId", "fields"],
      update: ["op", "id", "fields"],
      remove: ["op", "id"]
    };
    if (typeof e.op !== "string" || !Object.hasOwn(allowed, e.op)) error(path + "/op", "unknown operation");
    for (const field of Object.keys(e)) {
      if (!allowed[e.op].includes(field)) error(path + "/" + field, "unknown edit field");
    }
    if (e.op === "add") {
      if (!record(e.object)) error(path + "/object", "expected a complete object");
      next.objects.push(structuredClone(e.object));
      return;
    }
    const index = next.objects.findIndex((o) => o.id === e.id);
    if (index < 0) error(path + "/id", "unknown object " + e.id);
    if (e.op === "remove") {
      next.objects.splice(index, 1);
      return;
    }
    const fields2 = e.op === "clone" && e.fields === void 0 ? {} : e.fields;
    if (!record(fields2) || Object.hasOwn(fields2, "id") || "physics" in fields2 && !record(fields2.physics)) error(path + "/fields", "expected overrides without ID");
    const old = next.objects[index];
    const object = structuredClone({ ...old, ...fields2, physics: { ...old.physics, ...fields2.physics } });
    if (fields2.physics?.parts && !fields2.physics.collider) delete object.physics.collider;
    if (fields2.physics?.collider && !fields2.physics.parts) delete object.physics.parts;
    if (e.op === "clone") next.objects.push({ ...object, id: e.newId });
    else next.objects[index] = object;
  });
  validate("Level", next);
  return next;
}
if (/\/author\.(ts|mjs|js)$/.test(import.meta.url) && process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const [op, a, b, out] = process.argv.slice(2);
    const json = (file) => JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    if (op === "list") console.log(JSON.stringify(findCapabilities(a, b), null, 2));
    else if (op === "search" && !out) console.log(JSON.stringify(searchCapabilities(a, b), null, 2));
    else if (op === "inspect") {
      const file = new URL("registry.json", import.meta.url);
      const declared = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")).map((c) => c.id + "@" + c.version) : [];
      const report = inspectCombination(process.argv.slice(3), declared);
      console.log(JSON.stringify(report, null, 2));
      if (report.issues.length) process.exitCode = 1;
    } else if (op === "assets" && a && !b) {
      const catalog2 = resolve(process.env.CATALOG ?? "catalog", "assets.json");
      console.log(JSON.stringify(searchAssets(json(catalog2).assets, a), null, 2));
    } else if (op === "assess" && a && !b) {
      const report = assessDesign(json(a));
      console.log(JSON.stringify(report, null, 2));
      if (report.proposal !== "A") process.exitCode = 1;
    } else if (op === "refs" && a) console.log(JSON.stringify(capabilityReferences(json(a)), null, 2));
    else if (op === "edit" && a && b && out) {
      const result = editObjects(json(a), json(b));
      writeFileSync(out, JSON.stringify(result, null, 2) + "\n", { flag: "wx" });
      console.log(JSON.stringify({ id: result.id, revision: result.revision, out }));
    } else error("/", "author list|search [category] [term] | inspect ID@major ... | assets keyword | assess design.json | refs level.json | edit level.json edits.json new-level.json");
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  }
}
export {
  capabilityReferences,
  editObjects,
  findCapabilities,
  inspectCombination,
  searchAssets,
  searchCapabilities
};
