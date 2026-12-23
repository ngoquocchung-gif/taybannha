import { loadPyodide } from '../vendor/pyodide/pyodide.mjs';
import fs from 'fs'; import path from 'path';
export const BOT_SRC = process.env.BOT_SRC || new URL('../bot', import.meta.url).pathname;
const SKIP = new Set(['__pycache__', 'tests', 'data', 'vozneli_data', 'tools', 'logs', 'temp', 'webapp', '.git']);
export async function boot({ onPost = () => {}, onRequest = async () => ({ json: '{}', bytes: null }), bootMeta = null, copyVocabData = true, beforeBoot = null, allFeatures = false } = {}) {
  const py = await loadPyodide({ indexURL: new URL('../vendor/pyodide/', import.meta.url).pathname });
  await py.loadPackage(['sqlite3', 'requests'], { messageCallback: () => {} });
  const copy = (src, dst) => { py.FS.mkdirTree(dst); for (const e of fs.readdirSync(src, { withFileTypes: true })) { if (SKIP.has(e.name)) continue; const s = path.join(src, e.name), d = dst + '/' + e.name; e.isDirectory() ? copy(s, d) : py.FS.writeFile(d, fs.readFileSync(s)); } };
  copy(BOT_SRC, '/app/bot');
  const v6 = path.join(BOT_SRC, 'webapp/vocab6000/data');
  const copyAll = (src, dst) => { py.FS.mkdirTree(dst); for (const e of fs.readdirSync(src, { withFileTypes: true })) { const s = path.join(src, e.name), d = dst + '/' + e.name; e.isDirectory() ? copyAll(s, d) : py.FS.writeFile(d, fs.readFileSync(s)); } };
  if (copyVocabData) copyAll(v6, '/app/bot/webapp/vocab6000/data');
  if (allFeatures) { const p = JSON.parse(py.FS.readFile('/app/bot/product.json', { encoding: 'utf8' })); Object.keys(p.features).forEach((k) => { p.features[k] = true; }); py.FS.writeFile('/app/bot/product.json', JSON.stringify(p)); }
  py.FS.mkdirTree('/app/bot/vozneli_data');
  copy(new URL('../pyshims', import.meta.url).pathname, '/app/shims');
  py.FS.writeFile('/app/bot/.env', fs.readFileSync(['.env.example', 'env.example'].map((n) => path.join(BOT_SRC, n)).find((p) => fs.existsSync(p))));
  py.registerJsModule('appbridge', {
    post: (kind, json, bytes) => onPost(kind, JSON.parse(json), bytes ? bytes.toJs() : null),
    request: (op, json, bytes) => onRequest(op, JSON.parse(json), bytes ? bytes.toJs() : null),
  });
  py.runPython("import sys; sys.path[:0]=['/app/shims','/app/bot']");
  const rt = py.pyimport('app_runtime');
  if (beforeBoot) await beforeBoot(py, rt);
  const info = rt.boot(JSON.stringify({ tz_offset: 7, lang: { ui: 'vi', support: 'vi', native: 'vi', targetLocale: 'es-MX' }, ...(bootMeta || {}) }));
  console.log('boot:', info);
  return { py, rt, info: JSON.parse(info) };
}
