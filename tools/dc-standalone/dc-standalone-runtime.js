/*
 * dc-standalone-runtime.js
 * Minimal runtime that renders a Claude Design ".dc.html" artboard outside the canvas.
 * Supports: {{ path }} holes, <sc-if value>, <sc-for list as>, camelCase event attrs,
 * <helmet> head content, and `class Component extends DCLogic` (React class component).
 */
(function () {
  'use strict';
  var R = window.React;

  // ---------- 1. Tiny tolerant HTML parser (keeps attribute/tag case) ----------
  var VOID = { area: 1, base: 1, br: 1, col: 1, embed: 1, hr: 1, img: 1, input: 1, link: 1, meta: 1, source: 1, track: 1, wbr: 1 };
  var RAW = { style: 1, script: 1 };
  var decoder = document.createElement('textarea');
  function decode(s) {
    if (s.indexOf('&') < 0) return s;
    decoder.innerHTML = s;
    return decoder.value;
  }

  function parse(src) {
    var root = { tag: '#root', attrs: [], children: [] };
    var stack = [root];
    var i = 0, n = src.length;
    function top() { return stack[stack.length - 1]; }
    while (i < n) {
      var lt = src.indexOf('<', i);
      if (lt < 0) lt = n;
      if (lt > i) top().children.push({ text: decode(src.slice(i, lt)) });
      if (lt >= n) break;
      i = lt;
      if (src.startsWith('<!--', i)) { var ce = src.indexOf('-->', i + 4); i = ce < 0 ? n : ce + 3; continue; }
      if (src[i + 1] === '!' || src[i + 1] === '?') { var de = src.indexOf('>', i); i = de < 0 ? n : de + 1; continue; }
      if (src[i + 1] === '/') {
        var end = src.indexOf('>', i);
        var name = src.slice(i + 2, end).trim();
        for (var k = stack.length - 1; k > 0; k--) {
          if (stack[k].tag === name) { stack.length = k; break; }
        }
        i = end + 1;
        continue;
      }
      // open tag
      var m = /^<([A-Za-z][A-Za-z0-9:-]*)/.exec(src.slice(i, i + 64));
      if (!m) { top().children.push({ text: '<' }); i++; continue; }
      var tag = m[1];
      i += m[0].length;
      var attrs = [], selfClose = false;
      for (;;) {
        while (i < n && /\s/.test(src[i])) i++;
        if (src[i] === '>') { i++; break; }
        if (src[i] === '/' && src[i + 1] === '>') { selfClose = true; i += 2; break; }
        var am = /^[^\s=>\/]+/.exec(src.slice(i, i + 256));
        if (!am) { i++; continue; }
        var an = am[0]; i += an.length;
        while (i < n && /\s/.test(src[i])) i++;
        var av = null;
        if (src[i] === '=') {
          i++;
          while (i < n && /\s/.test(src[i])) i++;
          var q = src[i];
          if (q === '"' || q === "'") { var qe = src.indexOf(q, i + 1); av = src.slice(i + 1, qe); i = qe + 1; }
          else { var um = /^[^\s>]+/.exec(src.slice(i)); av = um ? um[0] : ''; i += av.length; }
          av = decode(av);
        }
        attrs.push([an, av]);
      }
      var node = { tag: tag, attrs: attrs, children: [] };
      top().children.push(node);
      var lower = tag.toLowerCase();
      if (RAW[lower]) {
        var close = src.indexOf('</' + tag, i);
        if (close < 0) close = n;
        node.raw = src.slice(i, close);
        var ge = src.indexOf('>', close);
        i = ge < 0 ? n : ge + 1;
        continue;
      }
      if (!selfClose && !VOID[lower]) stack.push(node);
    }
    return root;
  }

  // ---------- 2. Hole evaluation ----------
  var HOLE = /\{\{\s*([^}]*?)\s*\}\}/g;
  var WHOLE = /^\{\{\s*([^}]*?)\s*\}\}$/;
  function literal(expr) {
    if (expr === 'true') return { v: true };
    if (expr === 'false') return { v: false };
    if (expr === 'null') return { v: null };
    if (expr === 'undefined') return { v: undefined };
    if (/^-?\d+(\.\d+)?$/.test(expr)) return { v: Number(expr) };
    if (/^'.*'$|^".*"$/.test(expr)) return { v: expr.slice(1, -1) };
    return null;
  }
  function lookup(expr, scope) {
    var lit = literal(expr);
    if (lit) return lit.v;
    var parts = expr.split('.');
    var cur = scope;
    for (var i = 0; i < parts.length; i++) {
      if (cur == null) return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }
  function interp(str, scope) {
    return str.replace(HOLE, function (_, e) { var v = lookup(e, scope); return v == null || v === false ? '' : String(v); });
  }
  function attrValue(raw, scope) {
    if (raw == null) return raw;
    var w = WHOLE.exec(raw);
    if (w) return lookup(w[1], scope);
    if (raw.indexOf('{{') >= 0) return interp(raw, scope);
    return raw;
  }

  // ---------- 3. Attribute → React prop mapping ----------
  var NAME_MAP = {
    'class': 'className', 'for': 'htmlFor', tabindex: 'tabIndex', autofocus: 'autoFocus', inputmode: 'inputMode',
    spellcheck: 'spellCheck', readonly: 'readOnly', autocomplete: 'autoComplete', maxlength: 'maxLength',
    minlength: 'minLength', charset: 'charSet', colspan: 'colSpan', rowspan: 'rowSpan', contenteditable: 'contentEditable',
    crossorigin: 'crossOrigin', enctype: 'encType', 'accept-charset': 'acceptCharset', 'http-equiv': 'httpEquiv',
    'xlink:href': 'xlinkHref', 'xml:space': 'xmlSpace'
  };
  var BOOL = { disabled: 1, checked: 1, hidden: 1, multiple: 1, readOnly: 1, autoFocus: 1, selected: 1, required: 1, open: 1, noValidate: 1 };
  function propName(an) {
    if (NAME_MAP[an]) return NAME_MAP[an];
    if (/^(aria|data)-/.test(an)) return an;
    if (an.indexOf('-') > 0) return an.replace(/-([a-z])/g, function (_, c) { return c.toUpperCase(); });
    return an;
  }
  var styleCache = new Map();
  function parseStyle(css) {
    if (styleCache.has(css)) return styleCache.get(css);
    var out = {};
    // split on ';' not inside parentheses or quotes
    var buf = '', depth = 0, q = null, decls = [];
    for (var i = 0; i < css.length; i++) {
      var c = css[i];
      if (q) { if (c === q) q = null; buf += c; continue; }
      if (c === '"' || c === "'") { q = c; buf += c; continue; }
      if (c === '(') depth++;
      if (c === ')') depth--;
      if (c === ';' && depth === 0) { decls.push(buf); buf = ''; continue; }
      buf += c;
    }
    decls.push(buf);
    decls.forEach(function (d) {
      var ix = d.indexOf(':');
      if (ix < 0) return;
      var k = d.slice(0, ix).trim(), v = d.slice(ix + 1).trim();
      if (!k || v === '') return;
      var important = /!important\s*$/.test(v);
      if (important) v = v.replace(/\s*!important\s*$/, '');
      if (k.indexOf('--') === 0) { out[k] = v; return; }
      var key = k.toLowerCase().replace(/^-ms-/, 'ms-').replace(/-([a-z])/g, function (_, ch) { return ch.toUpperCase(); });
      out[key] = v;
    });
    if (styleCache.size > 20000) styleCache.clear();
    styleCache.set(css, out);
    return out;
  }

  // ---------- 4. Compiler: node tree → render function ----------
  function isBlankWithNewline(t) { return /^\s*$/.test(t) && /\n/.test(t); }

  function compileChildren(children) {
    var fns = [];
    children.forEach(function (c) {
      var f = compileNode(c);
      if (f) fns.push(f);
    });
    return function (scope) {
      var out = [];
      for (var i = 0; i < fns.length; i++) {
        var r = fns[i](scope);
        if (r == null || r === false || r === '') continue;
        if (Array.isArray(r)) { for (var j = 0; j < r.length; j++) out.push(r[j]); }
        else out.push(r);
      }
      return out;
    };
  }

  function textValue(v) {
    if (v == null || v === false || v === true) return null;
    if (R.isValidElement(v)) return v;
    if (Array.isArray(v)) return v.join('');
    return String(v);
  }

  var keySeq = 0;
  function compileNode(node) {
    if ('text' in node) {
      var t = node.text;
      if (isBlankWithNewline(t)) return null;
      if (t.indexOf('{{') < 0) return function () { return t; };
      var pieces = [], last = 0, m;
      HOLE.lastIndex = 0;
      while ((m = HOLE.exec(t))) {
        if (m.index > last) pieces.push({ s: t.slice(last, m.index) });
        pieces.push({ e: m[1] });
        last = HOLE.lastIndex;
      }
      if (last < t.length) pieces.push({ s: t.slice(last) });
      return function (scope) {
        var parts = [];
        for (var i = 0; i < pieces.length; i++) {
          var p = pieces[i];
          if (p.s != null) parts.push(p.s);
          else { var v = textValue(lookup(p.e, scope)); if (v != null) parts.push(v); }
        }
        if (parts.every(function (x) { return typeof x === 'string'; })) return parts.join('');
        return parts;
      };
    }
    var tag = node.tag;
    var attrMap = {};
    node.attrs.forEach(function (a) { attrMap[a[0]] = a[1]; });

    if (tag === 'helmet') return null; // handled separately
    if (tag === 'sc-if') {
      var cond = attrMap.value, body = compileChildren(node.children), ifId = ++keySeq;
      return function (scope) {
        if (!attrValue(cond, scope)) return null;
        var kids = body(scope);
        return kids.length ? R.createElement(R.Fragment, { key: 'i' + ifId }, keyedArr(kids)) : null;
      };
    }
    if (tag === 'sc-for') {
      var listExpr = attrMap.list, asName = attrMap.as || 'item', inner = compileChildren(node.children), forId = ++keySeq;
      return function (scope) {
        var list = attrValue(listExpr, scope);
        if (!list || !list.length) return null;
        var out = [];
        for (var i = 0; i < list.length; i++) {
          var s = Object.create(scope);
          s[asName] = list[i];
          s.$index = i;
          out.push(R.createElement(R.Fragment, { key: 'f' + forId + '_' + i }, keyedArr(inner(s))));
        }
        return out;
      };
    }
    if (tag === 'dc-import') {
      return function () { return null; };
    }

    var staticProps = {}, dynamic = [];
    node.attrs.forEach(function (a) {
      var an = a[0], av = a[1];
      if (/^hint-/.test(an)) return;
      var pn = propName(an);
      if (av == null) { staticProps[pn] = BOOL[pn] ? true : ''; return; }
      if (av.indexOf('{{') >= 0) { dynamic.push([pn, av]); return; }
      if (pn === 'style') { staticProps.style = parseStyle(av); return; }
      if (BOOL[pn] && (av === '' || av.toLowerCase() === an.toLowerCase())) { staticProps[pn] = true; return; }
      staticProps[pn] = av;
    });
    var raw = node.raw;
    var kids = raw != null ? null : compileChildren(node.children);
    var isSelect = tag === 'select', isTextarea = tag === 'textarea';
    var nodeId = ++keySeq;

    return function (scope) {
      var props = {};
      for (var k in staticProps) props[k] = staticProps[k];
      for (var d = 0; d < dynamic.length; d++) {
        var pn = dynamic[d][0], v = attrValue(dynamic[d][1], scope);
        if (pn === 'style') { v = typeof v === 'string' ? parseStyle(v) : v; }
        if (pn === 'className' && v != null && typeof v !== 'string') v = String(v);
        if (v === undefined) continue;
        props[pn] = v;
      }
      var children;
      if (raw != null) {
        if (tag === 'style') props.dangerouslySetInnerHTML = { __html: raw };
        children = [];
      } else {
        children = kids(scope);
      }
      if (isTextarea) {
        if (!('value' in props) && children.length) props.defaultValue = children.join('');
        children = [];
      }
      if ('value' in props && props.value == null && (tag === 'input' || isTextarea || isSelect)) props.value = '';
      if ('checked' in props && tag === 'input') props.checked = !!props.checked;
      if (isSelect && !('value' in props) && !('defaultValue' in props)) {
        var sel = findSelected(children, props.multiple);
        if (sel !== undefined) {
          if (props.onChange) props.value = sel; else props.defaultValue = sel;
        }
      }
      if (tag === 'option' && 'selected' in props) delete props.selected;
      props.key = props.key != null ? props.key : 'n' + nodeId;
      return R.createElement.apply(null, [tag, props].concat(keyedArr(children)));
    };
  }

  function findSelected(children, multiple) {
    var found = multiple ? [] : undefined;
    (function walk(list) {
      list.forEach(function (c) {
        if (!c || typeof c !== 'object') return;
        if (Array.isArray(c)) return walk(c);
        if (c.type === 'option') {
          var p = c.props;
          if (p.selected) {
            var val = p.value != null ? p.value : [].concat(p.children || []).join('');
            if (multiple) found.push(val); else if (found === undefined) found = val;
          }
        } else if (c.props && c.props.children) walk([].concat(c.props.children));
      });
    })(children);
    return found;
  }

  function keyedArr(arr) {
    if (!Array.isArray(arr)) return arr;
    return arr.map(function (c, i) {
      if (R.isValidElement(c) && c.key == null) return R.cloneElement(c, { key: 'k' + i });
      return c;
    });
  }
  function keyed(arr) {
    if (!arr || !arr.length) return null;
    return R.createElement(R.Fragment, null, keyedArr(arr));
  }

  // ---------- 5. Public API ----------
  var templateFn = null;

  window.DCLogic = class DCLogic extends R.Component {
    constructor(props) {
      super(props);
      if (!this.state) this.state = {};
    }
    renderVals() { return {}; }
    render() {
      var vals = this.renderVals() || {};
      var out = templateFn(vals);
      return R.createElement(R.Fragment, null, keyedArr(out));
    }
  };

  window.DCStandalone = {
    mount: function (opts) {
      var tree = parse(opts.template);
      // pull <helmet> content into <head>
      (function hoist(n) {
        n.children.forEach(function (c) {
          if (c.tag === 'helmet') {
            c.children.forEach(function (h) {
              if (h.tag === 'style') {
                var st = document.createElement('style'); st.textContent = h.raw || ''; document.head.appendChild(st);
              } else if (h.tag === 'link') {
                var ln = document.createElement('link');
                h.attrs.forEach(function (a) { ln.setAttribute(a[0], a[1] == null ? '' : a[1]); });
                document.head.appendChild(ln);
              } else if (h.tag === 'meta') {
                var me = document.createElement('meta');
                h.attrs.forEach(function (a) { me.setAttribute(a[0], a[1] == null ? '' : a[1]); });
                document.head.appendChild(me);
              }
            });
          } else if (c.children) hoist(c);
        });
      })(tree);
      templateFn = compileChildren(tree.children);
      var Comp = opts.component();
      var root = window.ReactDOM.createRoot(opts.container);
      root.render(R.createElement(Comp, opts.props || {}));
    }
  };
})();
