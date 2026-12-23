import fs from 'node:fs';

const ROOT = new URL('..', import.meta.url).pathname;

function readCatalog(code, ns) {
  try { return JSON.parse(fs.readFileSync(`${ROOT}bot/i18n/${code}/${ns}.json`, 'utf8')); } catch (_) { return {}; }
}

function langName(code, inCode) {
  try { const n = new Intl.DisplayNames([inCode], { type: 'language' }).of(code); return n.charAt(0).toLocaleUpperCase(inCode) + n.slice(1); } catch (_) { return code; }
}

export function makeI18n(code = 'vi', support = code) {
  const cat = Object.assign({}, readCatalog('en', 'app'), readCatalog(code, 'app'));
  const fill = (s, vars) => String(s).replace(/\{(\w+)\}/g, (m, k) => {
    if (vars && Object.prototype.hasOwnProperty.call(vars, k) && vars[k] != null) return String(vars[k]);
    if (k === 'support_lang') return langName(support, code);
    if (k === 'ui_lang') return langName(code, code);
    return m;
  });
  const t = (key, vars) => {
    const k = String(key).split(':').pop();
    let v = Object.prototype.hasOwnProperty.call(cat, k) ? cat[k] : k;
    if (v && typeof v === 'object') v = v.other || Object.values(v)[0] || '';
    return fill(v, vars);
  };
  const MARK = /^(\s*)@@([\w.\-]+)(\{[\s\S]*\})?(\s*)$/;
  const unmark = (v) => {
    const m = typeof v === 'string' ? MARK.exec(v) : null;
    return m ? m[1] + t(m[2], m[3] ? JSON.parse(m[3]) : null) + m[4] : v;
  };
  const lazy = (o) => {
    if (Array.isArray(o)) return o.map((x) => (x && typeof x === 'object' ? lazy(x) : unmark(x)));
    if (o && typeof o === 'object') return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, x && typeof x === 'object' ? lazy(x) : unmark(x)]));
    return unmark(o);
  };
  const Lx = (k, v) => t(k, v);
  Lx.map = lazy;
  const AppI18n = { t, lazy, ui: () => code, support: () => support, dir: () => (['ar', 'he', 'fa', 'ur'].includes(code) ? 'rtl' : 'ltr'), onChange: () => () => {} };
  const Lang = { state: () => ({ ui: code, support }) };
  return { Lx, AppI18n, Lang };
}
