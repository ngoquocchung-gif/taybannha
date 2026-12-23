(function (root) {
  'use strict';
  const Lx = (k, v) => root.AppI18n.t(k, v);
  Lx.map = (o) => root.AppI18n.lazy(o);
  const FORMAT = 'vozbackup';
  const FORMAT_VERSION = 1;
  const PRODUCT_ID = 'vozneli';
  const TARGET = 'es';
  const SCHEMA_VERSION = 1;
  const LS_PREFIX = 'vz_';
  const DB_FILE = 'vozneli.db';
  const MAX_FILE = 512 * 1048576;
  const uiError = (text) => Object.assign(new Error(text), { ui: true });
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  const SECRET_KEYS = new Set(['vz_gemini_key', 'vz_gemini_keys', 'vz_groq_keys', 'vz_cloudflare']);
  const SECRET_RE = /key|token|secret|password|passwd|credential/i;
  function isSecretKey(k) { return SECRET_KEYS.has(String(k)) || SECRET_RE.test(String(k)) || /^vz_(pro|cl)_/.test(String(k)); }
  function filterLocalStorage(storage) {
    const out = {};
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k == null || !String(k).startsWith(LS_PREFIX) || isSecretKey(k)) continue;
      out[k] = storage.getItem(k);
    }
    return out;
  }

  const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

  async function streamBytes(u8, stream) {
    const out = new Blob([u8]).stream().pipeThrough(stream);
    return new Uint8Array(await new Response(out).arrayBuffer());
  }
  function canDeflate() { try { return typeof CompressionStream === 'function' && !!new CompressionStream('deflate-raw'); } catch (e) { return false; } }
  function canInflate() { try { return typeof DecompressionStream === 'function' && !!new DecompressionStream('deflate-raw'); } catch (e) { return false; } }

  function toU8(x) {
    if (x instanceof Uint8Array) return x;
    if (typeof x === 'string') return enc.encode(x);
    if (x instanceof ArrayBuffer) return new Uint8Array(x);
    if (ArrayBuffer.isView(x)) return new Uint8Array(x.buffer, x.byteOffset, x.byteLength);
    throw new Error(Lx('backup_pack.to_u8.du_lieu_khong_hop_le_cho'));
  }
  function dosTime(d) {
    return {
      time: ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() / 2) & 31),
      date: (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31),
    };
  }

  async function zip(entries, opts = {}) {
    const useDeflate = opts.compress !== false && canDeflate();
    const now = dosTime(opts.date || new Date());
    const parts = []; const central = []; let offset = 0;
    for (const e of entries) {
      const name = enc.encode(String(e.name));
      const raw = toU8(e.data);
      const crc = crc32(raw);
      let method = 0; let body = raw;
      if (useDeflate && raw.length > 64) {
        const z = await streamBytes(raw, new CompressionStream('deflate-raw'));
        if (z.length < raw.length) { method = 8; body = z; }
      }
      if (offset + body.length > 0xFFFFFFF0) throw uiError(Lx('backup_pack.zip.ban_sao_luu_qua_lon_4'));
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, method, true);
      lh.setUint16(10, now.time, true); lh.setUint16(12, now.date, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, body.length, true); lh.setUint32(22, raw.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, body);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, method, true);
      ch.setUint16(12, now.time, true); ch.setUint16(14, now.date, true); ch.setUint32(16, crc, true);
      ch.setUint32(20, body.length, true); ch.setUint32(24, raw.length, true); ch.setUint16(28, name.length, true);
      ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + body.length;
    }
    const cdSize = central.reduce((n, p) => n + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    const all = parts.concat(central, [new Uint8Array(end.buffer)]);
    const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
    let pos = 0; for (const p of all) { out.set(p, pos); pos += p.length; }
    return out;
  }

  async function unzip(u8) {
    u8 = toU8(u8);
    if (u8.length > MAX_FILE) throw uiError(Lx('backup_pack.zip.ban_sao_luu_qua_lon_4'));
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 22 - 65535); i--) { if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; } }
    if (eocd < 0) throw uiError(Lx('backup_pack.unzip.file_sao_luu_hong_hoac_khong'));
    const count = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
    const files = new Map();
    for (let i = 0; i < count; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error(Lx('backup_pack.unzip.muc_luc_zip_hong'));
      const method = dv.getUint16(p + 10, true); const crc = dv.getUint32(p + 16, true);
      const csize = dv.getUint32(p + 20, true); const usize = dv.getUint32(p + 24, true);
      const nlen = dv.getUint16(p + 28, true); const xlen = dv.getUint16(p + 30, true); const clen = dv.getUint16(p + 32, true);
      const lho = dv.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
      p += 46 + nlen + xlen + clen;
      if (dv.getUint32(lho, true) !== 0x04034b50) throw new Error(Lx('backup_pack.unzip.muc_zip_hong', { name: name }));
      const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
      const body = u8.subarray(start, start + csize);
      let raw;
      if (method === 0) raw = body.slice();
      else if (method === 8) { if (!canInflate()) throw new Error(Lx('backup_pack.unzip.may_nay_khong_giai_nen_duoc')); raw = await streamBytes(body, new DecompressionStream('deflate-raw')); }
      else throw new Error(Lx('backup_pack.unzip.kieu_nen_zip_khong_ho_tro', { method: method }));
      if (raw.length !== usize || crc32(raw) !== crc) throw new Error(Lx('backup_pack.unzip.du_lieu_hong_sai_crc', { name: name }));
      files.set(name, raw);
    }
    return files;
  }
  function isZip(u8) { return u8 && u8.length > 4 && u8[0] === 0x50 && u8[1] === 0x4b && u8[2] === 0x03 && u8[3] === 0x04; }
  function isSqlite(u8) { return u8 && u8.length >= 100 && dec.decode(u8.subarray(0, 15)) === 'SQLite format 3'; }

  function isBlob(v) { return typeof Blob !== 'undefined' && v instanceof Blob; }
  async function encodeValue(v, addBin) {
    if (v === null || typeof v !== 'object') return v;
    if (isBlob(v)) return { __eat: 'blob', p: addBin(new Uint8Array(await v.arrayBuffer())), t: v.type || '' };
    if (v instanceof ArrayBuffer) return { __eat: 'ab', p: addBin(new Uint8Array(v.slice(0))) };
    if (ArrayBuffer.isView(v)) return { __eat: 'view', p: addBin(new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength))), k: v.constructor.name };
    if (v instanceof Date) return { __eat: 'date', v: v.toISOString() };
    if (Array.isArray(v)) { const a = []; for (const x of v) a.push(await encodeValue(x, addBin)); return a; }
    const o = {};
    for (const k of Object.keys(v)) o[k] = await encodeValue(v[k], addBin);
    return Object.prototype.hasOwnProperty.call(v, '__eat') ? { __eat: 'obj', v: o } : o;
  }
  const VIEWS = { Uint8Array, Int8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array };
  function decodeValue(v, getBin) {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map((x) => decodeValue(x, getBin));
    switch (v.__eat) {
      case 'blob': return new Blob([getBin(v.p)], { type: v.t || '' });
      case 'ab': return getBin(v.p).slice().buffer;
      case 'view': { const b = getBin(v.p).slice().buffer; const C = VIEWS[v.k] || Uint8Array; return new C(b); }
      case 'date': return new Date(v.v);
      case 'obj': { const o = {}; for (const k of Object.keys(v.v)) o[k] = decodeValue(v.v[k], getBin); return o; }
      default: { const o = {}; for (const k of Object.keys(v)) o[k] = decodeValue(v[k], getBin); return o; }
    }
  }

  function req2p(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
  async function deleteDb(name) {
    await new Promise((resolve, reject) => { const r = indexedDB.deleteDatabase(name); r.onsuccess = resolve; r.onblocked = resolve; r.onerror = () => reject(r.error); });
  }
  function replaceLocalStorage(storage, data) {
    const drop = [];
    for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k != null && String(k).startsWith(LS_PREFIX) && !isSecretKey(k)) drop.push(k); }
    drop.forEach((k) => storage.removeItem(k));
    for (const [k, v] of Object.entries(data || {})) storage.setItem(k, v);
  }
  function openExisting(name) {
    return new Promise((resolve, reject) => {
      let created = false;
      const r = indexedDB.open(name);
      r.onupgradeneeded = (e) => { if (e.oldVersion === 0) { created = true; r.transaction.abort(); } };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => { if (created) resolve(null); else reject(r.error); };
      r.onblocked = () => reject(new Error(Lx('backup_pack.open_existing.indexeddb_dang_bi_khoa', { name: name })));
    });
  }
  async function dumpDb(name, opts = {}) {
    const db = await openExisting(name);
    const bins = []; const skip = new Set(opts.skipStores || []);
    const out = { name, version: db ? db.version : 0, stores: {} }; let count = 0;
    if (!db) return { json: out, bins, count };
    try {
      for (const sn of Array.from(db.objectStoreNames)) {
        const tx = db.transaction(sn, 'readonly'); const st = tx.objectStore(sn);
        const meta = { keyPath: st.keyPath, autoIncrement: st.autoIncrement, indexes: [], records: [], skipped: skip.has(sn) };
        for (const ix of Array.from(st.indexNames)) { const i = st.index(ix); meta.indexes.push({ name: i.name, keyPath: i.keyPath, unique: i.unique, multiEntry: i.multiEntry }); }
        if (!skip.has(sn)) {
          const [keys, vals] = await Promise.all([req2p(st.getAllKeys()), req2p(st.getAll())]);
          for (let i = 0; i < vals.length; i++) {
            const addBin = (u8) => { const p = `blobs/${name}/${sn}/${bins.length}.bin`; bins.push({ name: p, data: u8 }); return p; };
            const rec = { v: await encodeValue(vals[i], addBin) };
            if (st.keyPath == null) rec.k = await encodeValue(keys[i], addBin);
            meta.records.push(rec);
          }
          count += vals.length;
        }
        out.stores[sn] = meta;
      }
    } finally { db.close(); }
    return { json: out, bins, count };
  }
  async function restoreDb(dump, getBin) {
    const stores = Object.entries(dump.stores || {}).filter(([, m]) => !m.skipped);
    if (!stores.length) return { name: dump.name, count: 0 };
    const db = await new Promise((resolve, reject) => {
      let refused = '';
      const r = indexedDB.open(dump.name, Math.max(1, dump.version || 1));
      r.onupgradeneeded = (e) => {
        if (e.oldVersion > 0) { refused = Lx('backup_pack.restore_db.db_tren_may_la_ban_cu', { name: dump.name, old_version: e.oldVersion, version: dump.version }); r.transaction.abort(); return; }
        for (const [sn, m] of Object.entries(dump.stores)) {
          if (r.result.objectStoreNames.contains(sn)) continue;
          const o = {}; if (m.keyPath != null) o.keyPath = m.keyPath; if (m.autoIncrement) o.autoIncrement = true;
          const st = r.result.createObjectStore(sn, o);
          for (const ix of m.indexes || []) st.createIndex(ix.name, ix.keyPath, { unique: !!ix.unique, multiEntry: !!ix.multiEntry });
        }
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = (ev) => {
        const err = r.error;
        if (!refused && err && err.name === 'VersionError') {
          if (ev && ev.preventDefault) ev.preventDefault();
          const r2 = indexedDB.open(dump.name); r2.onsuccess = () => resolve(r2.result); r2.onerror = () => reject(r2.error);
          return;
        }
        reject(new Error(refused || String(err)));
      };
      r.onblocked = () => reject(new Error(Lx('backup_pack.restore_db.indexeddb_dang_bi_khoa_dong_cac', { name: dump.name })));
    });
    let count = 0;
    try {
      const names = stores.map(([sn]) => sn).filter((sn) => db.objectStoreNames.contains(sn));
      if (names.length) await new Promise((resolve, reject) => {
        const tx = db.transaction(names, 'readwrite');
        tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error('abort'));
        try {
          for (const [sn, m] of stores) {
            if (!names.includes(sn)) continue;
            const st = tx.objectStore(sn);
            st.clear();
            for (const rec of m.records || []) {
              const v = decodeValue(rec.v, getBin);
              if (st.keyPath == null) st.put(v, decodeValue(rec.k, getBin)); else st.put(v);
              count++;
            }
          }
        } catch (e) { try { tx.abort(); } catch (_) {} reject(e); }
      });
    } finally { db.close(); }
    return { name: dump.name, count };
  }

  async function pack(parts, opts = {}) {
    const entries = []; const counts = {};
    if (parts.db) { entries.push({ name: DB_FILE, data: parts.db }); counts[DB_FILE] = parts.db.length; }
    for (const d of parts.idb || []) {
      entries.push({ name: `idb/${d.json.name}.json`, data: JSON.stringify(d.json) });
      for (const b of d.bins) entries.push(b);
      counts['idb/' + d.json.name] = d.count;
    }
    if (parts.localStorage) { entries.push({ name: 'localStorage.json', data: JSON.stringify(parts.localStorage) }); counts.localStorage = Object.keys(parts.localStorage).length; }
    const manifest = { format: FORMAT, format_version: FORMAT_VERSION, productId: PRODUCT_ID, target: TARGET, schemaVersion: SCHEMA_VERSION, app: '__APP_NAME__', build: parts.build || '', created_at: new Date().toISOString(), include_audio: !!parts.includeAudio, counts };
    entries.unshift({ name: 'manifest.json', data: JSON.stringify(manifest, null, 1) });
    return zip(entries, opts);
  }
  async function unpack(u8) {
    const files = await unzip(u8);
    const mf = files.get('manifest.json');
    if (!mf) throw uiError(Lx('backup_pack.unpack.thieu_manifest_json_khong_phai_ban'));
    let manifest = null;
    try { manifest = JSON.parse(dec.decode(mf)); } catch (_) {}
    if (!manifest || manifest.format !== FORMAT || manifest.productId !== PRODUCT_ID || manifest.target !== TARGET) throw uiError(Lx('backup_pack.unpack.khong_phai_ban_sao_luu_english'));
    if (!Number.isInteger(manifest.format_version) || !Number.isInteger(manifest.schemaVersion) || manifest.format_version < 1 || manifest.schemaVersion < 1) throw uiError(Lx('backup_pack.unpack.khong_phai_ban_sao_luu_english'));
    if (manifest.format_version > FORMAT_VERSION || manifest.schemaVersion > SCHEMA_VERSION) throw uiError(Lx('backup_pack.unpack.ban_sao_luu_tao_tu_phien'));
    const idb = [];
    for (const [name, data] of files) if (/^idb\/[^/]+\.json$/.test(name)) idb.push(JSON.parse(dec.decode(data)));
    let ls = null;
    if (files.has('localStorage.json')) { ls = JSON.parse(dec.decode(files.get('localStorage.json'))); for (const k of Object.keys(ls)) if (!k.startsWith(LS_PREFIX) || isSecretKey(k) || typeof ls[k] !== 'string') delete ls[k]; }
    const getBin = (p) => { const b = files.get(p); if (!b) throw new Error(Lx('backup_pack.unpack.thieu_du_lieu', { p: p })); return b; };
    const db = files.get(DB_FILE) || null;
    if (db && !isSqlite(db)) throw uiError(Lx('backup_pack.unzip.file_sao_luu_hong_hoac_khong'));
    for (const d of idb) for (const m of Object.values(d.stores || {})) for (const rec of m.records || []) { decodeValue(rec.v, getBin); if (m.keyPath == null) decodeValue(rec.k, getBin); }
    return { manifest, db, idb, localStorage: ls, getBin, files };
  }

  function valueBytes(v, depth = 0) {
    if (v == null || depth > 6) return 0;
    if (typeof Blob !== 'undefined' && v instanceof Blob) return v.size;
    if (v instanceof ArrayBuffer) return v.byteLength;
    if (ArrayBuffer.isView(v)) return v.byteLength;
    if (typeof v === 'string') return v.length * 2;
    if (typeof v !== 'object') return 8;
    let n = 0;
    for (const k of Object.keys(v)) n += k.length * 2 + valueBytes(v[k], depth + 1);
    return n;
  }
  async function idbUsage(name) {
    const db = await openExisting(name);
    const out = { name, exists: !!db, stores: {}, bytes: 0 };
    if (!db) return out;
    try {
      for (const sn of Array.from(db.objectStoreNames)) {
        const vals = await req2p(db.transaction(sn, 'readonly').objectStore(sn).getAll());
        const bytes = vals.reduce((n, v) => n + valueBytes(v), 0);
        out.stores[sn] = { count: vals.length, bytes }; out.bytes += bytes;
      }
    } finally { db.close(); }
    return out;
  }
  const AUDIO_FIELDS = ['audioBlob', 'viBlob', 'enBlob'];
  const hasAudio = (r) => !!r && AUDIO_FIELDS.some((f) => r[f] && (r[f].size || r[f].byteLength));
  async function oldAudio(name, days, now = Date.now()) {
    const db = await openExisting(name);
    if (!db) return { db: null, items: [] };
    if (!db.objectStoreNames.contains('audio')) { db.close(); return { db: null, items: [] }; }
    const cut = now - Math.max(1, Number(days) || 0) * 86400000;
    const audio = await req2p(db.transaction('audio', 'readonly').objectStore('audio').getAll());
    const lessons = db.objectStoreNames.contains('lessons') ? await req2p(db.transaction('lessons', 'readonly').objectStore('lessons').getAll()) : [];
    const born = new Map(lessons.map((l) => [l.jobId, l.createdAt]));
    const items = audio.filter(hasAudio).map((r) => ({ jobId: r.jobId, at: r.createdAt || born.get(r.jobId) || 0, bytes: valueBytes(r) }))
      .filter((x) => x.at && x.at < cut);
    return { db, items };
  }
  async function previewPruneAudio(name, days, now) {
    const { db, items } = await oldAudio(name, days, now);
    if (db) db.close();
    return { count: items.length, bytes: items.reduce((n, x) => n + x.bytes, 0) };
  }
  async function pruneAudio(name, days, now) {
    const { db, items } = await oldAudio(name, days, now);
    if (!db) return { deleted: 0, bytes: 0 };
    try {
      if (items.length) await new Promise((resolve, reject) => {
        const tx = db.transaction('audio', 'readwrite'); const st = tx.objectStore('audio');
        for (const it of items) st.delete(it.jobId);
        tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error('IndexedDB aborted'));
      });
    } finally { db.close(); }
    return { deleted: items.length, bytes: items.reduce((n, x) => n + x.bytes, 0), jobIds: items.map((x) => x.jobId) };
  }

  const api = { FORMAT, FORMAT_VERSION, PRODUCT_ID, TARGET, SCHEMA_VERSION, deleteDb, replaceLocalStorage, zip, unzip, isZip, isSqlite, crc32, encodeValue, decodeValue, isSecretKey, filterLocalStorage, dumpDb, restoreDb, pack, unpack,
    valueBytes, idbUsage, previewPruneAudio, pruneAudio };
  root.EatBackup = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
