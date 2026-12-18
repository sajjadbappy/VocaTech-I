/* Minimal ES5 + JSON polyfills for running core.js under Windows Script Host (cscript/JScript). */
if (typeof Number.isSafeInteger !== 'function') {
  Number.isSafeInteger = function (n) {
    return typeof n === 'number' && isFinite(n) && Math.floor(n) === n && Math.abs(n) <= 9007199254740991;
  };
}
if (typeof Array.prototype.forEach !== 'function') {
  Array.prototype.forEach = function (fn, thisArg) {
    var i;
    for (i = 0; i < this.length; i++) { fn.call(thisArg, this[i], i, this); }
  };
}
if (typeof Array.prototype.map !== 'function') {
  Array.prototype.map = function (fn, thisArg) {
    var out = [], i;
    for (i = 0; i < this.length; i++) { out.push(fn.call(thisArg, this[i], i, this)); }
    return out;
  };
}
if (typeof Array.prototype.filter !== 'function') {
  Array.prototype.filter = function (fn, thisArg) {
    var out = [], i;
    for (i = 0; i < this.length; i++) { if (fn.call(thisArg, this[i], i, this)) { out.push(this[i]); } }
    return out;
  };
}
if (typeof Array.prototype.indexOf !== 'function') {
  Array.prototype.indexOf = function (item) {
    var i;
    for (i = 0; i < this.length; i++) { if (this[i] === item) { return i; } }
    return -1;
  };
}
if (typeof Object.keys !== 'function') {
  Object.keys = function (obj) {
    var out = [], k;
    for (k in obj) { if (Object.prototype.hasOwnProperty.call(obj, k)) { out.push(k); } }
    return out;
  };
}
if (typeof String.prototype.trim !== 'function') {
  String.prototype.trim = function () { return this.replace(/^\s+|\s+$/g, ''); };
}
if (typeof JSON === 'undefined') {
  var JSON = (function () {
    function quote(s) {
      s = String(s);
      var out = '"', i, c, ch;
      for (i = 0; i < s.length; i++) {
        ch = s.charAt(i);
        c = s.charCodeAt(i);
        if (ch === '"') { out += '\\"'; }
        else if (ch === '\\') { out += '\\\\'; }
        else if (ch === '\b') { out += '\\b'; }
        else if (ch === '\f') { out += '\\f'; }
        else if (ch === '\n') { out += '\\n'; }
        else if (ch === '\r') { out += '\\r'; }
        else if (ch === '\t') { out += '\\t'; }
        else if (c < 32) {
          var hex = c.toString(16);
          out += '\\u' + ('0000' + hex).slice(-4);
        }
        else { out += ch; }
      }
      return out + '"';
    }
    function serialize(value) {
      var t = typeof value;
      if (value === null) { return 'null'; }
      if (t === 'undefined' || t === 'function') { return undefined; }
      if (t === 'number') { return isFinite(value) ? String(value) : 'null'; }
      if (t === 'boolean') { return value ? 'true' : 'false'; }
      if (t === 'string') { return quote(value); }
      var parts = [], i, k;
      if (Object.prototype.toString.call(value) === '[object Array]') {
        for (i = 0; i < value.length; i++) {
          var sv = serialize(value[i]);
          parts.push(sv === undefined ? 'null' : sv);
        }
        return '[' + parts.join(',') + ']';
      }
      for (k in value) {
        if (Object.prototype.hasOwnProperty.call(value, k)) {
          var ov = serialize(value[k]);
          if (ov !== undefined) { parts.push(quote(k) + ':' + ov); }
        }
      }
      return '{' + parts.join(',') + '}';
    }
    return {
      stringify: function (value) {
        var out = serialize(value);
        return out === undefined ? undefined : out;
      },
      parse: function (text) {
        return eval('(' + String(text) + ')');
      }
    };
  }());
}
