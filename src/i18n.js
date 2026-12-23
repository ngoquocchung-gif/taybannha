'use strict';
(function () {
  const KEY = 'vz_lang';
  const here = (document.currentScript && document.currentScript.src) || location.href;
  const BASE = new URL('i18n/', here).href;
  const TARGET = 'es';
  let REG = {
    default: 'en', target: TARGET, defaultTargetLocale: 'es-MX',
    targetLocales: { 'es-MX': { native: 'Español (México)', english: 'Spanish (Mexico)', voices: ['es-MX', 'es-US', 'es-419'], pluralYou: 'ustedes', accent: 'Mexican Spanish accent' }, 'es-ES': { native: 'Español (España)', english: 'Spanish (Spain)', voices: ['es-ES'], pluralYou: 'vosotros', accent: 'Castilian Spanish accent from Spain' } },
    modes: ['support', 'balanced', 'immersion'], levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], uiReleased: ['en'], supportReleased: ['en', 'es'],
    locales: [{ code: 'en', native: 'English', english: 'English', dir: 'ltr', status: 'full', fallback: [], voice: 'en-US' }, { code: 'es', native: 'Español', english: 'Spanish', dir: 'ltr', status: 'full', fallback: ['en'], voice: 'es-MX' }],
  };
  const BY = new Map();
  const CAT = new Map();
  const NS = new Set(['app']);
  const subs = new Set();
  let cur = 'en';
  let ctx = null;

  const FIELDS = ['ui', 'support', 'native', 'targetLocale'];
  const upgrade = (v) => {
    if (v.v === 3) return v;
    const ui = typeof v.lang === 'string' && v.lang ? v.lang : mergeOld(v);
    return { ui, seen: v.seen };
  };
  const readPref = () => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (v && typeof v === 'object') {
        const u = upgrade(v);
        return Object.assign({ v: 3, seen: u.seen || 0 }, Object.fromEntries(FIELDS.map((k) => [k, typeof u[k] === 'string' ? u[k] : ''])));
      }
    } catch (_) {}
    return null;
  };
  const writePref = (p) => {
    try { localStorage.setItem(KEY, JSON.stringify(Object.assign({ v: 3, seen: p.seen || 0 }, Object.fromEntries(FIELDS.map((k) => [k, p[k] || '']))))); } catch (_) {}
  };
  const info = (code) => BY.get(code) || null;
  const norm = (tag) => String(tag || '').replace(/_/g, '-').trim();

  function match(tag) {
    tag = norm(tag); if (!tag) return null;
    if (BY.has(tag)) return tag;
    const low = tag.toLowerCase();
    for (const l of REG.locales) {
      if (l.code.toLowerCase() === low) return l.code;
      if ((l.aliases || []).some((a) => a.toLowerCase() === low)) return l.code;
    }
    const parts = tag.split('-');
    if (parts[0].toLowerCase() === 'zh') {
      const rest = parts.slice(1).map((x) => x.toLowerCase());
      if (rest.includes('hant') || rest.some((x) => ['tw', 'hk', 'mo'].includes(x))) return BY.has('zh-Hant') ? 'zh-Hant' : null;
      return BY.has('zh-Hans') ? 'zh-Hans' : null;
    }
    for (let n = parts.length - 1; n >= 1; n--) {
      const sub = parts.slice(0, n).join('-').toLowerCase();
      for (const l of REG.locales) {
        if (l.code.toLowerCase() === sub) return l.code;
        if ((l.aliases || []).some((a) => a.toLowerCase() === sub)) return l.code;
      }
    }
    return null;
  }

  function deviceTags() {
    const list = [];
    try { if (Array.isArray(navigator.languages)) list.push(...navigator.languages); } catch (_) {}
    try { if (navigator.language) list.push(navigator.language); } catch (_) {}
    return list;
  }
  function targetLocale(tag) {
    const low = norm(tag).toLowerCase(), table = REG.targetLocales || {};
    return Object.keys(table).find((c) => c.toLowerCase() === low) || REG.defaultTargetLocale || 'es-MX';
  }
  const auto = (v) => ['', 'auto'].includes(String(v == null ? '' : v).trim().toLowerCase());
  function resolveContext(spec, released) {
    spec = spec || {};
    released = released || { ui: REG.uiReleased || [], support: REG.supportReleased || [] };
    const def = REG.default || 'en', target = REG.target || TARGET;
    const wantedUi = auto(spec.ui) ? null : match(spec.ui);
    let ui = def;
    if (wantedUi) ui = released.ui.includes(wantedUi) ? wantedUi : def;
    else ui = (spec.device || []).map(match).find((c) => c && released.ui.includes(c)) || def;
    const wantedSupport = auto(spec.support) ? null : match(spec.support);
    const support = wantedSupport && released.support.includes(wantedSupport) ? wantedSupport : released.support.includes(ui) ? ui : def;
    let level = String(spec.level || '').trim().toUpperCase();
    if (!REG.levels.includes(level)) level = 'A1';
    let mode = String(spec.mode || '').trim().toLowerCase();
    if (!REG.modes.includes(mode)) mode = ['A1', 'A2'].includes(level) ? 'support' : ['B1', 'B2'].includes(level) ? 'balanced' : 'immersion';
    return { ui, support, native: auto(spec.native) ? null : match(spec.native), target, targetLocale: targetLocale(spec.targetLocale), mode, level,
      supportIsTarget: support === target, dir: (info(ui) || {}).dir || 'ltr', requestedUi: wantedUi, requestedSupport: wantedSupport };
  }
  const device = () => resolveContext({ device: deviceTags() }).ui;

  function normLang(v) {
    const s = norm(v); if (!s) return null;
    const m = match(s); if (m) return m;
    const low = s.toLowerCase();
    for (const l of REG.locales) if ([l.english, l.native].some((x) => String(x || '').toLowerCase() === low)) return l.code;
    return null;
  }
  function mergeOld(v) {
    for (const old of [v.ui, v.native, v.support]) {
      const code = old && old !== 'auto' ? normLang(old) : null;
      if (code) return code;
    }
    return 'auto';
  }

  const contextOf = (p) => resolveContext(Object.assign({}, p || readPref() || {}, { device: deviceTags() }));

  function chain(code) {
    const out = [];
    const add = (c) => { if (c && BY.has(c) && !out.includes(c)) out.push(c); };
    add(code);
    const l = info(code);
    (l && l.fallback || []).forEach(add);
    add(REG.default || 'en');
    return out;
  }

  async function fetchJson(url) {
    try { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) return null; return await r.json(); } catch (_) { return null; }
  }
  async function loadOne(code, ns) {
    const k = code + '/' + ns;
    if (CAT.has(k)) return CAT.get(k);
    const p = fetchJson(BASE + code + '/' + ns + '.json').then((d) => (d && typeof d === 'object' ? d : {}));
    CAT.set(k, p);
    const d = await p; CAT.set(k, d); return d;
  }
  async function load(ns) {
    NS.add(ns);
    await Promise.all(chain(cur).map((c) => loadOne(c, ns)));
  }
  const loadAll = () => Promise.all([...NS].map((ns) => load(ns)));

  function lookup(key) {
    const ns = key.indexOf(':') > 0 ? key.slice(0, key.indexOf(':')) : null;
    const k = ns ? key.slice(ns.length + 1) : key;
    for (const c of chain(cur)) {
      const spaces = ns ? [ns] : [...NS];
      for (const s of spaces) {
        const d = CAT.get(c + '/' + s);
        if (d && typeof d === 'object' && !(d instanceof Promise) && Object.prototype.hasOwnProperty.call(d, k)) return { v: d[k], c };
      }
    }
    return null;
  }
  const prCache = new Map();
  function pluralCat(n, code) {
    const loc = intl(code);
    try { if (!prCache.has(loc)) prCache.set(loc, new Intl.PluralRules(loc)); return prCache.get(loc).select(Number(n) || 0); } catch (_) { return Number(n) === 1 ? 'one' : 'other'; }
  }
  function fill(s, vars) {
    return String(s).replace(/\{(\w+)\}/g, (m, k) => {
      if (vars && Object.prototype.hasOwnProperty.call(vars, k) && vars[k] != null) return String(vars[k]);
      if (k === 'support_lang') return nameOf(ctx ? ctx.support : cur);
      if (k === 'ui_lang') return nameOf(cur);
      if (k === 'target_locale') return targetName();
      if (k === 'app') return '__APP_NAME__';
      return m;
    });
  }
  function t(key, vars) {
    const hit = lookup(String(key));
    if (!hit) { if (window.console) console.warn('[i18n] missing', key); return String(key).split(':').pop(); }
    let v = hit.v;
    if (v && typeof v === 'object') {
      const n = vars && (vars.n != null ? vars.n : vars.count);
      v = v[pluralCat(n, hit.c)] || v.other || Object.values(v)[0] || '';
    }
    return fill(v, vars);
  }
  const has = (key) => !!lookup(String(key));

  function intl(code) {
    code = code || cur;
    const map = { 'zh-Hans': 'zh-Hans-CN', 'zh-Hant': 'zh-Hant-TW', no: 'nb-NO', fil: 'fil-PH' };
    return map[code] || code;
  }
  const dfCache = new Map();
  const nfCache = new Map();
  function df(o) { const k = cur + JSON.stringify(o || {}); if (!dfCache.has(k)) { try { dfCache.set(k, new Intl.DateTimeFormat(intl(), o)); } catch (_) { dfCache.set(k, new Intl.DateTimeFormat('en', o)); } } return dfCache.get(k); }
  function nf(o) { const k = cur + JSON.stringify(o || {}); if (!nfCache.has(k)) { try { nfCache.set(k, new Intl.NumberFormat(intl(), o)); } catch (_) { nfCache.set(k, new Intl.NumberFormat('en', o)); } } return nfCache.get(k); }
  const toDate = (d) => (d instanceof Date ? d : new Date(typeof d === 'number' && d < 1e11 ? d * 1000 : d == null ? Date.now() : d));
  const fmt = {
    date: (d, o) => df(o || { day: 'numeric', month: 'numeric', year: 'numeric' }).format(toDate(d)),
    time: (d, o) => df(o || { hour: '2-digit', minute: '2-digit' }).format(toDate(d)),
    number: (n, o) => nf(o).format(Number(n) || 0),
    percent: (n, o) => nf(Object.assign({ style: 'percent', maximumFractionDigits: 0 }, o || {})).format(Number(n) || 0),
    list: (arr, o) => { try { return new Intl.ListFormat(intl(), Object.assign({ style: 'long', type: 'conjunction' }, o || {})).format(arr.map(String)); } catch (_) { return arr.join(', '); } },
    relative: (v, unit, o) => { try { return new Intl.RelativeTimeFormat(intl(), Object.assign({ numeric: 'auto' }, o || {})).format(v, unit); } catch (_) { return String(v) + ' ' + unit; } },
  };

  const MARK = /^(\s*)@@([\w.\-]+)(\{[\s\S]*\})?(\s*)$/;
  let live = false;
  function unmark(v) {
    if (!live || typeof v !== 'string' || v.indexOf('@@') < 0) return v;
    const m = MARK.exec(v); if (!m) return v;
    let vars = null; if (m[3]) { try { vars = JSON.parse(m[3]); } catch (_) {} }
    return m[1] + t(m[2], vars) + m[4];
  }
  const PX = new WeakMap();
  function lazy(o) {
    if (!o || typeof o !== 'object') return o;
    const proto = Object.getPrototypeOf(o);
    if (!(Array.isArray(o) || proto === null || Object.getPrototypeOf(proto) === null)) return o;
    if (PX.has(o)) return PX.get(o);
    const p = new Proxy(o, {
      get(target, k, r) {
        const v = Reflect.get(target, k, r);
        if (typeof v === 'string') return unmark(v);
        if (v && typeof v === 'object') return lazy(v);
        return v;
      },
    });
    PX.set(o, p);
    return p;
  }

  function apply(root) {
    root = root || document;
    if (root === document) {
      const l = info(cur);
      document.documentElement.lang = cur;
      document.documentElement.dir = (l && l.dir) || 'ltr';
    }
    root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    root.querySelectorAll('[data-i18n-html]').forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
    root.querySelectorAll('[data-i18n-attr]').forEach((el) => {
      el.dataset.i18nAttr.split(';').forEach((pair) => {
        const i = pair.indexOf(':'); if (i < 1) return;
        el.setAttribute(pair.slice(0, i).trim(), t(pair.slice(i + 1).trim()));
      });
    });
  }

  function emit(changed) {
    const detail = { lang: ctx.ui, ui: ctx.ui, support: ctx.support, native: ctx.native, targetLocale: ctx.targetLocale, dir: ctx.dir, changed };
    subs.forEach((f) => { try { f(detail); } catch (e) { console.warn('[i18n]', e); } });
    try { window.dispatchEvent(new CustomEvent('app-lang', { detail })); } catch (_) {}
  }
  async function refresh(p) {
    const next = contextOf(p), prev = ctx || {};
    const changed = FIELDS.filter((k) => prev[k] !== next[k]);
    ctx = next; cur = next.ui;
    if (changed.includes('ui')) { await loadAll(); apply(document); }
    if (changed.length) emit(changed);
    return cur;
  }
  function save(patch) {
    const p = Object.assign(readPref() || {}, patch);
    writePref(p);
    return refresh(p);
  }
  async function setLang(code, opts) {
    const lang = normLang(code);
    const support = opts && opts.follow ? '' : (readPref() || {}).support || (ctx && ctx.support) || '';
    return lang && (REG.uiReleased || []).includes(lang) ? save({ ui: lang, support }) : cur;
  }
  async function setSupport(code) {
    const lang = normLang(code);
    return lang && (REG.supportReleased || []).includes(lang) ? save({ support: lang }) : cur;
  }
  const setNative = (code) => save({ native: normLang(code) || '' });
  const setTargetLocale = (code) => ((REG.targetLocales || {})[code] ? save({ targetLocale: code }) : Promise.resolve(cur));
  function targetName(code) { const l = (REG.targetLocales || {})[code || (ctx && ctx.targetLocale)]; return l ? l.native : ''; }
  function migrate() {
    const p = BY.size ? readPref() : null;
    if (p) writePref(p);
  }
  const dir = (code) => { const l = info(code || cur); return (l && l.dir) || 'ltr'; };
  function nameOf(code, inCode) {
    const l = info(code);
    try { const n = new Intl.DisplayNames([intl(inCode || cur)], { type: 'language' }).of(code); if (n && n !== code) return n.charAt(0).toLocaleUpperCase(intl(inCode || cur)) + n.slice(1); } catch (_) {}
    return l ? l.english : code;
  }

  const ready = (async () => {
    const r = await fetchJson(BASE + 'registry.json');
    if (r && Array.isArray(r.locales) && r.target === TARGET) REG = r;
    BY.clear(); REG.locales.forEach((l) => BY.set(l.code, l));
    if (r) migrate();
    ctx = contextOf(); cur = ctx.ui;
    await loadAll();
    live = true;
    apply(document);
    return cur;
  })();

  window.addEventListener('storage', (e) => { if (e.key === KEY) refresh(); });

  window.AppI18n = {
    ready, t, has, fmt, apply, load, match, chain, info, dir, intl, lazy, unmark, nameOf,
    locales: () => (REG.uiReleased || []).map((c) => BY.get(c)).filter(Boolean),
    supportLocales: () => (REG.supportReleased || []).map((c) => BY.get(c)).filter(Boolean),
    allLocales: () => REG.locales.slice(),
    otherVoice(used) {
      const l = (REG.targetLocales || {})[ctx && ctx.targetLocale], tag = String(used || '').replace('_', '-');
      if (!l || !tag || l.voices.includes(tag) || !/^es-/i.test(tag)) return '';
      return t('vz.p.other_voice', { wanted: t('vz.region.' + ctx.targetLocale), used: t('vz.region.' + (tag === 'es-ES' ? tag : tag === 'es-MX' ? tag : 'latam')) });
    },
    targetLocales: () => Object.entries(REG.targetLocales || {}).map(([code, l]) => Object.assign({ code }, l)),
    lang: () => cur,
    ui: () => cur,
    support: () => (ctx ? ctx.support : cur),
    native: () => (ctx ? ctx.native : null),
    target: () => TARGET,
    targetLocale: () => (ctx ? ctx.targetLocale : 'es-MX'),
    targetName,
    context: () => Object.assign({}, ctx),
    snapshot: () => ({ ui: ctx.ui, support: ctx.support, native: ctx.native || '', targetLocale: ctx.targetLocale }),
    resolveContext,
    device,
    pref: () => Object.assign({ ui: 'auto', support: '', native: '', targetLocale: '', v: 3, seen: 0 }, readPref() || {}),
    isFresh: () => readPref() === null,
    markSeen: () => { const p = readPref() || {}; p.seen = 1; writePref(p); },
    setLang, setSupport, setNative, setTargetLocale,
    onChange: (fn) => { subs.add(fn); return () => subs.delete(fn); },
    plural: pluralCat,
  };
})();
