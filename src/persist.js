(function (root) {
  'use strict';
  const DIR = 'vozneli_persist';
  const NAME = { keys: 'keys.json', quota: 'quota.json', content: 'content.vozbackup' };
  const QUOTA_LS = 'vz_pro_quota_v1';
  const LAST_LS = 'vz_persist_at_v1';
  const MAX_PACK = 18 * 1048576;
  const MIN_GAP = 20 * 60000;
  const CHUNK = 3 * 1048576;
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  let armed = false;
  let lastKeys = '';
  let bsRetry = 0;
  const BS_MAX = 4096;
  const BS_RETRY = 5;
  let queue = Promise.resolve();

  function plugin() {
    const C = root.Capacitor;
    try {
      if (!(C && C.isNativePlatform && C.isNativePlatform())) return null;
      return (C.Plugins && C.Plugins.Filesystem) || (C.registerPlugin ? C.registerPlugin('Filesystem') : null);
    } catch (_) { return null; }
  }
  const available = () => !!plugin();
  function blockstore() {
    const C = root.Capacitor;
    try {
      if (!(C && C.isNativePlatform && C.isNativePlatform())) return null;
      if (C.isPluginAvailable && !C.isPluginAvailable('PersistStore')) return null;
      return (C.Plugins && C.Plugins.PersistStore) || (C.registerPlugin ? C.registerPlugin('PersistStore') : null);
    } catch (_) { return null; }
  }
  async function bsSave(key, text) {
    const B = blockstore();
    if (!B) return false;
    try { await B.save({ key, data: text }); return true; } catch (_) { return false; }
  }
  async function bsLoad(key) {
    const B = blockstore();
    if (!B) return null;
    try {
      const r = await B.load({ key });
      const o = r && r.data ? JSON.parse(r.data) : null;
      return o && typeof o === 'object' ? o : null;
    } catch (_) { return null; }
  }
  const ready = () => armed && available();

  function u8ToB64(u8) {
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function b64ToU8(b64) {
    const bin = atob(b64);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  function mark(v) {
    const s = typeof v === 'string' ? v : JSON.stringify(v);
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(36);
  }
  function overflowText(at, body) {
    const out = { v: 1, at, overflow: true, gemini: body.gemini.map(mark), groq: body.groq.map(mark), cloudflare: body.cloudflare.map(mark) };
    const text = JSON.stringify(out);
    return enc.encode(text).length <= BS_MAX ? text : JSON.stringify({ v: 1, at, overflow: true });
  }
  function filterByMarks(file, m) {
    const keep = (name) => {
      const list = Array.isArray(file[name]) ? file[name] : [];
      return Array.isArray(m[name]) ? list.filter((x) => m[name].includes(mark(x))) : list;
    };
    return Object.assign({}, file, { gemini: keep('gemini'), groq: keep('groq'), cloudflare: keep('cloudflare') });
  }
  const serial = (fn) => { const run = queue.then(fn, fn); queue = run.catch(() => {}); return run; };

  async function writeBytes(name, u8) {
    const FS = plugin();
    if (!FS) return false;
    const tmp = `${DIR}/${name}.tmp`;
    const dst = `${DIR}/${name}`;
    for (let i = 0; i === 0 || i < u8.length; i += CHUNK) {
      const data = u8ToB64(u8.subarray(i, i + CHUNK));
      if (i === 0) await FS.writeFile({ path: tmp, data, directory: 'DATA', recursive: true });
      else await FS.appendFile({ path: tmp, data, directory: 'DATA' });
    }
    try { await FS.deleteFile({ path: dst, directory: 'DATA' }); } catch (_) {}
    await FS.rename({ from: tmp, to: dst, directory: 'DATA', toDirectory: 'DATA' });
    return true;
  }
  async function readBytes(name) {
    const FS = plugin();
    if (!FS) return null;
    try {
      const r = await FS.readFile({ path: `${DIR}/${name}`, directory: 'DATA' });
      const d = r && r.data;
      if (typeof d !== 'string' || !d) return null;
      return b64ToU8(d);
    } catch (_) { return null; }
  }
  async function readJson(name) {
    const u8 = await readBytes(name);
    if (!u8) return null;
    try { const o = JSON.parse(dec.decode(u8)); return o && typeof o === 'object' ? o : null; } catch (_) { return null; }
  }

  function arm() { armed = true; }

  function saveKeys(k) {
    if (!ready()) return Promise.resolve(false);
    const list = (v) => (Array.isArray(v) ? v : []);
    const body = { v: 1, gemini: list(k && k.gemini), groq: list(k && k.groq), cloudflare: list(k && k.cloudflare) };
    const sig = JSON.stringify(body);
    if (sig === lastKeys) return Promise.resolve(false);
    lastKeys = sig;
    const at = Date.now();
    const text = JSON.stringify(Object.assign({ at }, body));
    const small = enc.encode(text).length <= BS_MAX;
    return serial(async () => {
      const inBs = await bsSave('keys', small ? text : overflowText(at, body));
      const inFile = await writeBytes(NAME.keys, enc.encode(text));
      if (inBs) bsRetry = 0;
      else if (blockstore() && bsRetry < BS_RETRY) { bsRetry++; if (lastKeys === sig) lastKeys = ''; }
      return inFile || inBs;
    }).catch(() => { lastKeys = ''; return false; });
  }
  async function loadKeys() {
    const [f, b] = await Promise.all([readJson(NAME.keys), bsLoad('keys')]);
    const newer = f && b && (Number(b.at) || 0) > (Number(f.at) || 0);
    if (b && b.overflow) return f ? (newer ? filterByMarks(f, b) : f) : null;
    return f && b ? (newer ? b : f) : (f || b);
  }

  function saveQuota() {
    if (!ready()) return Promise.resolve(false);
    let raw = '';
    try { raw = localStorage.getItem(QUOTA_LS) || ''; } catch (_) {}
    if (!raw) return Promise.resolve(false);
    return serial(async () => { const inBs = await bsSave('quota', raw); return (await writeBytes(NAME.quota, enc.encode(raw))) || inBs; }).catch(() => false);
  }
  async function loadQuota() {
    const [f, b] = await Promise.all([readJson(NAME.quota), bsLoad('quota')]);
    return f && b ? ((Number(b.lastSeen) || 0) > (Number(f.lastSeen) || 0) ? b : f) : (f || b);
  }

  function due() {
    let at = 0;
    try { at = Number(localStorage.getItem(LAST_LS)) || 0; } catch (_) {}
    return Math.abs(Date.now() - at) >= MIN_GAP;
  }
  async function saveContent(bytes) {
    if (!ready()) return { ok: false, reason: 'unavailable' };
    if (!bytes || !bytes.length) return { ok: false, reason: 'empty' };
    if (bytes.length > MAX_PACK) return { ok: false, reason: 'too_big', size: bytes.length };
    try {
      await serial(() => writeBytes(NAME.content, bytes));
      try { localStorage.setItem(LAST_LS, String(Date.now())); } catch (_) {}
      return { ok: true, size: bytes.length };
    } catch (e) { return { ok: false, reason: 'write_failed' }; }
  }
  function loadContent() { return readBytes(NAME.content); }

  root.AppPersist = { DIR, NAME, MAX_PACK, MIN_GAP, available, ready, arm, saveKeys, loadKeys, saveQuota, loadQuota, due, saveContent, loadContent };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.AppPersist;
})(typeof self !== 'undefined' ? self : globalThis);
