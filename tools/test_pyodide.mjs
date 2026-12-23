#!/usr/bin/env node
import { boot } from './node_harness.mjs';

let passed = 0, failed = 0;
function check(ok, msg, extra) { if (ok) passed++; else failed++; console.log((ok ? '  ✓ ' : '  ✗ ') + msg + (!ok && extra ? '  → ' + String(extra).slice(0, 400) : '')); }
const quiet = () => {};
const origLog = console.log;
function PYJ(py, code) { return JSON.parse(py.runPython(code)); }
async function bootQuiet(opts) { console.log = quiet; try { return await boot({ allFeatures: true, ...opts }); } finally { console.log = origLog; } }

{
  const { py, rt, info } = await bootQuiet({ bootMeta: { build: '20261205.0000-test' } });
  check(info.ok && info.routes > 10, `app_runtime.boot() chạy được với CSDL tạm (${info.routes} route)`);
  check(String(info.version).includes('20261205.0000-test'), `APP_VERSION lấy mã build từ boot → ${info.version}`);
  const d = JSON.parse(rt.dashboard());
  check(d.level && d.v6 && !d.error, 'dashboard() đọc CSDL mới tạo');
  const tables = py.runPython("from system import learner\nc=learner.db()\nr=[x[0] for x in c.execute(\"SELECT name FROM sqlite_master WHERE type='table'\")]\nc.close()\n','.join(r)").split(',');
  check(['students', 'app_messages', 'vocab'].every((t) => tables.includes(t)), `bảng cốt lõi có mặt (${tables.length} bảng)`);
  const snap = JSON.parse(rt.models_snapshot());
  check(snap.categories && snap.categories.text.newest[0] && snap.source === 'seed', `models_snapshot(): bộ chọn model sẵn sàng lúc boot (nguồn ${snap.source}, text=${snap.categories.text.newest[0]})`);
  check(JSON.parse(rt.models_report(JSON.stringify({ model: snap.categories.text.newest[0], ok: false, status: 404, category: 'text' }))).ok
    && JSON.parse(rt.models_snapshot()).categories.text.newest[0] !== snap.categories.text.newest[0], 'models_report(404) → model bị bỏ, model kế lên đầu');
  const exported = rt.export_db();
  const bytes = exported.toJs ? exported.toJs() : exported;
  check(bytes && bytes.length > 1000 && String.fromCharCode(...bytes.slice(0, 15)) === 'SQLite format 3', `export_db() trả file SQLite (${bytes.length} byte)`);
  py.runPython("from system import config\n(config.VIP_LESSON_DIR / 'job_x').mkdir(parents=True, exist_ok=True)\n(config.VIP_LESSON_DIR / 'job_x' / 'a.bin').write_bytes(b'x' * 12345)");
  const si = JSON.parse(rt.storage_info('{}'));
  check(si.db > 1000 && si.vip_lessons >= 12345 && si.total >= si.db + si.vip_lessons && si.other >= 0 && typeof si.backups === 'number' && typeof si.backup_files === 'number',
    `storage_info(): CSDL ${si.db} B, vip_lessons ${si.vip_lessons} B, backups ${si.backups} B (${si.backup_files} tệp), tổng ${si.total} B`);
  const ps0 = JSON.parse(rt.profile_settings('{}'));
  check(ps0.ok && ps0.profile && ps0.settings && typeof ps0.settings.daily_goal === 'number', 'profile_settings() đọc hồ sơ + cài đặt học');
  const ps1 = JSON.parse(rt.set_profile(JSON.stringify({ level: 'B2', target_level: 'C1', goal: 'travel', teacher: 'partner', correction: 'strict', support: 'immersion', daily_goal: 3, notifications: false, show_translation: true })));
  check(ps1.ok && ps1.profile.level === 'B2' && ps1.profile.target_level === 'C1' && ps1.profile.goal === 'Du lịch' && ps1.profile.teacher_style === 'Conversation Partner'
    && ps1.profile.correction_mode === 'Sửa kỹ' && ps1.keys && ps1.keys.goal === 'travel' && ps1.keys.correction === 'strict' && ps1.profile.language_support === 'immersion' && ps1.profile.explanation_language
    && ps1.settings.daily_goal === 3 && ps1.settings.notifications_enabled === 0 && ps1.settings.show_translation === 1, 'set_profile() lưu đủ 9 mục, giá trị giống callback setlevel/setgoal/setteacher…');
  const ps2 = JSON.parse(rt.set_profile(JSON.stringify({ level: 'Z9', goal: 'hack', daily_goal: 99, notifications: 'yes' })));
  check(ps2.ok && ps2.changed.length === 0 && ps2.profile.level === 'B2' && ps2.settings.daily_goal === 3, 'set_profile() bỏ qua giá trị lạ, không ghi gì');
  const ps3 = JSON.parse(rt.set_profile(JSON.stringify({ level: 'C1' })));
  check(ps3.profile.level === 'C1' && ps3.profile.target_level === 'C2' && ps3.changed.includes('target_level'), 'trình độ mới ≥ mục tiêu → mục tiêu tự nâng một bậc (C1 → C2)');
  const ps4 = JSON.parse(rt.set_profile(JSON.stringify({ level: 'A1', target_level: 'C2' })));
  check(ps4.profile.level === 'A1' && ps4.profile.target_level === 'C2', 'A1 chọn mục tiêu C2 được');
  JSON.parse(rt.set_profile(JSON.stringify({ level: 'B2' })));
  const ins = JSON.parse(rt.insights());
  check(ins.profile.level === 'B2' && ins.profile.target_level === 'C2' && ins.profile.goal === 'Du lịch', 'insights() đọc lại hồ sơ vừa đổi');
  const np = JSON.parse(rt.notification_plan());
  check(np.review === null, 'tắt nhắc ôn tập → notification_plan không còn lịch nhắc ôn');
}

{
  const { py, rt } = await bootQuiet({});
  const PY = (code) => py.runPython(code);
  PY(`from system import learner
c=learner.db()
c.execute("INSERT OR REPLACE INTO vocab(chat_id,word,meaning,created_at,updated_at) VALUES(1,'marker','dấu',0,0)")
c.commit(); c.close()`);
  const count = (t) => Number(PY(`from system import learner\nc=learner.db()\nn=c.execute("SELECT COUNT(*) FROM ${t}").fetchone()[0]\nc.close()\nn`));
  const hasMarker = () => count("vocab WHERE word='marker'") === 1;
  const backups = () => Number(PY(`from system import backup\nlen([p for p in backup.list_backups() if 'preimport' in p.name])`));
  const tryImport = (bytes) => { try { rt.import_db(bytes); return 'ok'; } catch (e) { return String(e.message || e); } };
  const good = (() => { const x = rt.export_db(); return x.toJs ? x.toJs() : x; })();

  const bad = new Uint8Array(good); for (let i = 4096; i < Math.min(bad.length, 4096 * 6); i++) bad[i] = (i * 31) & 255;
  const r1 = tryImport(bad);
  check(r1 !== 'ok' && /hỏng|không đọc|Không mở/i.test(r1), `import file hỏng bị từ chối với lỗi tiếng Việt → "${r1.slice(0, 80)}"`);
  check(hasMarker() && backups() === 0, 'sau khi từ chối file hỏng: dữ liệu cũ còn nguyên, chưa ghi đè gì');

  const foreign = PY(`import sqlite3, os
p='/tmp/foreign.db'
os.path.exists(p) and os.remove(p)
c=sqlite3.connect(p); c.execute('CREATE TABLE x(a)'); c.commit(); c.close()
open(p,'rb').read()`);
  const r2 = tryImport(foreign.toJs ? foreign.toJs() : foreign);
  check(r2 !== 'ok' && /không phải dữ liệu/.test(r2) && hasMarker(), `import CSDL lạ (không có students/vocab) bị từ chối → "${r2.slice(0, 70)}"`);

  const old = PY(`import sqlite3, os
p='/tmp/old.db'
os.path.exists(p) and os.remove(p)
c=sqlite3.connect(p)
# Lược đồ kiểu bản cũ: students chưa có correction_mode/teacher_style/daily_minutes…, vocab chưa có pronunciation/topic/audio_token…
c.execute('CREATE TABLE students(chat_id INTEGER PRIMARY KEY, level TEXT, target_level TEXT, goal TEXT, streak INTEGER DEFAULT 0, sessions INTEGER DEFAULT 0, speaking REAL DEFAULT 0, grammar REAL DEFAULT 0, vocabulary REAL DEFAULT 0, listening REAL DEFAULT 0, writing REAL DEFAULT 0, created_at REAL, updated_at REAL)')
c.execute('CREATE TABLE vocab(chat_id INTEGER, word TEXT, meaning TEXT, status TEXT DEFAULT "learning", correct INTEGER DEFAULT 0, wrong INTEGER DEFAULT 0, next_review REAL, PRIMARY KEY(chat_id,word))')
c.execute("INSERT INTO students(chat_id,level) VALUES(1000001,'B1')")
c.execute('CREATE TABLE app_kv(key TEXT PRIMARY KEY, value TEXT)')
for kv in (('product_id','vozneli'),('target','es'),('schema_version','1')): c.execute('INSERT INTO app_kv VALUES(?,?)', kv)
for i in range(7): c.execute("INSERT INTO vocab(chat_id,word,meaning) VALUES(1000001,?,?)", ('w%d'%i, 'nghĩa %d'%i))
c.commit(); c.close()
open(p,'rb').read()`);
  const r3 = tryImport(old.toJs ? old.toJs() : old);
  check(r3 === 'ok', `import file cũ (thiếu cột/bảng mới) thành công → ${r3.slice(0, 80)}`);
  check(count('vocab') === 7 && !hasMarker() && count('students') === 1, `số dòng khớp file nhập (vocab=${count('vocab')}, students=${count('students')})`);
  const cols = PY(`from system import learner\nc=learner.db()\nr=[x[1] for x in c.execute('PRAGMA table_info(vocab)')]\nc.close()\n','.join(r)`).split(',');
  const tbls = PY(`from system import learner\nc=learner.db()\nr=[x[0] for x in c.execute("SELECT name FROM sqlite_master WHERE type='table'")]\nc.close()\n','.join(r)`).split(',');
  check(cols.includes('topic') && cols.includes('audio_token') && PY(`from system import learner\nc=learner.db()\nr=[x[1] for x in c.execute('PRAGMA table_info(students)')]\nc.close()\n'daily_minutes' in r`) && tbls.includes('app_messages') && tbls.includes('vip_plans'), `migration chạy lại sau import: vocab có cột mới (${cols.length} cột), có app_messages/vip_plans (${tbls.length} bảng)`);
  check(backups() === 1, 'có đúng 1 bản sao lưu "preimport" trước khi ghi đè');
  const d = JSON.parse(rt.dashboard());
  check(d && !d.error && d.level === 'B1' && d.vocab_count === 7, 'dashboard() vẫn chạy trên dữ liệu vừa nhập' + (d && d.error ? ' → ' + d.error : ''));

  PY(`from system import learner
c=learner.db(); c.execute("INSERT OR REPLACE INTO vocab(chat_id,word,meaning,created_at,updated_at) VALUES(1,'marker','dấu',0,0)"); c.commit(); c.close()
import app_runtime
app_runtime._orig_init = app_runtime._run_schema_init
_n = {'v': 0}
def _boom():
    _n['v'] += 1
    if _n['v'] == 1:
        raise RuntimeError('migration giả lập lỗi')
    app_runtime._orig_init()
app_runtime._run_schema_init = _boom`);
  const r4 = tryImport(good);
  PY('import app_runtime\napp_runtime._run_schema_init = app_runtime._orig_init');
  check(r4 !== 'ok' && /giữ nguyên dữ liệu cũ/.test(r4) && hasMarker() && count('vocab') === 8, `lỗi giữa chừng → khôi phục bản trước (vocab=${count('vocab')}, còn "marker") → "${r4.slice(0, 60)}"`);
}

{
  const fsN = await import('node:fs'); const pathN = await import('node:path');
  const V6 = pathN.join(new URL('../bot/webapp/vocab6000/data', import.meta.url).pathname);
  const urls = [];
  const { py, rt, info } = await bootQuiet({
    copyVocabData: false,
    bootMeta: { www: 'https://localhost/' },
    beforeBoot: async (pyo) => {
      pyo.registerJsModule('nodefs', { read: (rel) => { urls.push(rel); return fsN.readFileSync(pathN.join(V6, rel), 'utf8'); } });
      pyo.runPython(`import io, pyodide.http, nodefs
def _fake_open_url(url):
    assert url.startswith('https://localhost/webapp/vocab6000/data/'), url
    return io.StringIO(nodefs.read(url.split('/webapp/vocab6000/data/', 1)[1]))
pyodide.http.open_url = _fake_open_url`);
    },
  });
  check(info.ok, 'boot được khi bot.zip không còn dữ liệu 6000 từ');
  const noPil = py.runPython("import sys\n'PIL' not in sys.modules");
  let pilImportable = true; try { py.runPython('import PIL'); } catch (e) { pilImportable = false; }
  check(noPil && !pilImportable, 'Pillow KHÔNG nạp lúc boot (worker chỉ nạp sqlite3/ssl/requests)');
  const n = Number(py.runPython("from system import vocab6000 as v\nlen(v.index())"));
  check(n >= 5000 && urls.includes('index.json'), `vocab6000.index() đọc lười qua HTTP từ www (${n} từ; URL đã đọc: ${urls.slice(0, 3).join(', ')})`);
  const before = urls.length;
  py.runPython("from system import vocab6000 as v\nv.index.cache_clear()\nv.index()");
  check(urls.length === before, 'đọc lại cùng file → dùng cache trong bộ nhớ, không tải lại');
  const tw = Number(py.runPython("from system import vocab6000 as v\nlen(v.topic_words(1))"));
  check(tw > 0 && urls.some((u) => u.startsWith('vocabulary/topic-01')), `topic_words(1) đọc vocabulary/topic-01.json qua HTTP (${tw} từ)`);
  py.runPython("from system import vocab6000_smart as s\ntry:\n    s._smart('relations.json')\nexcept Exception:\n    pass");
  check(urls.some((u) => u.startsWith('smart/')), 'vocab6000_smart đọc dữ liệu smart/ qua cùng hàm _json');
  const d = JSON.parse(rt.dashboard());
  check(d.v6 && !d.v6.error, 'dashboard() (phần 6000 từ) chạy khi dữ liệu đọc qua HTTP');
  const okPil = await rt.ensure_pillow();
  let pilNow = true; try { py.runPython('from PIL import Image'); } catch (e) { pilNow = false; }
  check(okPil === true && pilNow, 'ensure_pillow() nạp Pillow khi cần, sau đó import PIL được');
}

{
  const http = await import('node:http');
  const hits = [];
  const pcm = Buffer.alloc(4800, 1).toString('base64');
  const server = http.createServer((req, res) => {
    let body = ''; req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const m = req.url.match(/models\/([^:]+):generateContent/); const model = m ? m[1] : (req.url.includes('interactions') ? 'interactions' : '?');
      const payload = body ? JSON.parse(body) : {};
      const text = JSON.stringify(payload).slice(0, 4000);
      hits.push({ model, key: req.headers['x-goog-api-key'], url: req.url });
      const delay = text.includes('SLOW5') ? 5000 : text.includes('SLOW3') ? 3000 : 30;
      setTimeout(() => {
        res.setHeader('Content-Type', 'application/json');
        if (text.includes('ALL500')) { res.statusCode = 500; res.end(JSON.stringify({ error: { code: 500, message: 'Internal error giả lập' } })); return; }
        if (model === 'gemini-4-hydrogen' && text.includes('NEED404')) { res.statusCode = 404; res.end(JSON.stringify({ error: { code: 404, message: `models/${model} is not found` } })); return; }
        if (payload.generationConfig && payload.generationConfig.responseModalities) {
          res.end(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;rate=24000', data: pcm } }] } }] })); return;
        }
        res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"ok": true, "model": "' + model + '"}' }] }, finishReason: 'STOP' }] }));
      }, delay);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/v1beta`;
  const { py, rt } = await bootQuiet({});
  rt.set_keys(JSON.stringify({ gemini: ['AIzaFAKE_ASYNC_KEY_0123456789'] }));
  py.runPython(`from system import ai, tts
ai.GEMINI_URL = '${base}/models/{model}:generateContent'
tts.API_BASE = '${base}'`);
  const names = py.runPython("import app_runtime\n','.join(app_runtime.STATE.get('async_ai') or [])");
  check(/generate_json/.test(names) && /synthesize_fast/.test(names) && /transcribe_and_feedback/.test(names), `bản async đã đăng ký cho to_thread: ${names}`);

  const t0 = Date.now();
  const slow = py.runPythonAsync("import asyncio\nfrom system import ai\nawait asyncio.to_thread(ai.generate_json, 'SLOW5 hãy trả JSON', 30)");
  await new Promise((r) => setTimeout(r, 300));
  const t1 = Date.now();
  const out = await rt.handle_http(JSON.stringify({ method: 'GET', url: '/api/v6/state', headers: {} }), null);
  const apiMs = Date.now() - t1;
  const meta = JSON.parse((out.toJs ? out.toJs() : out)[0]);
  check(meta.status === 200 && apiMs < 1000, `trong lúc Gemini chậm 5 s, GET /api/v6/state trả ${meta.status} sau ${apiMs} ms (< 1 s)`);
  const res = (await slow).toJs({ dict_converter: Object.fromEntries });
  const total = Date.now() - t0;
  check(res.ok === true && total >= 4900 && hits.some((h) => h.key === 'AIzaFAKE_ASYNC_KEY_0123456789'), `generate_json (async) trả kết quả đúng sau ${total} ms, gửi key qua header x-goog-api-key`);

  hits.length = 0;
  const r404 = (await py.runPythonAsync("import asyncio\nfrom system import ai\nawait asyncio.to_thread(ai.generate_json, 'NEED404', 30, 'newest')")).toJs({ dict_converter: Object.fromEntries });
  check(hits[0].model === 'gemini-4-hydrogen' && r404.model !== 'gemini-4-hydrogen' && py.runPython("from system import ai\nai._is_model_unavailable('gemini-4-hydrogen')"),
    `404 → model kế (${hits.map((h) => h.model).join(' → ')}), model 404 bị đánh dấu không dùng được`);

  const asyncErr = await py.runPythonAsync("import asyncio\nfrom system import ai\ntry:\n    await asyncio.to_thread(ai.generate, 'ALL500', 30)\n    r = 'no error'\nexcept Exception as e:\n    r = str(e)\nr");
  const syncErr = py.runPython(`from system import ai
import json as _j
class _R:
    status_code = 500
    text = _j.dumps({'error': {'code': 500, 'message': 'Internal error giả lập'}}, separators=(',', ':'), ensure_ascii=False)
    def json(self): return _j.loads(self.text)
_orig = ai.requests.post
ai.requests.post = lambda *a, **k: _R()
try:
    ai.generate('ALL500')
    r = 'no error'
except Exception as e:
    r = str(e)
ai.requests.post = _orig
r`);
  check(asyncErr === syncErr && asyncErr.startsWith('Gemini HTTP 500'), `lỗi HTTP giống bản đồng bộ: "${asyncErr.slice(0, 60)}"`);

  const tErr = await py.runPythonAsync("from system import ai\nimport app_runtime\ntry:\n    await app_runtime.STATE['ai_async']['call']('SLOW3', 'gemini-3.1-flash-lite', 'AIzaFAKE_ASYNC_KEY_0123456789', timeout=1)\n    r = 'no error'\nexcept Exception as e:\n    r = str(e)\nr");
  check(/timed out after 1s/.test(tErr), `hết giờ → "${tErr}"`);

  const tt = await py.runPythonAsync("import asyncio\nfrom system import tts\nwav, voice = await asyncio.to_thread(tts.synthesize_fast, 'hello', 'en-US')\n[len(wav), wav[:4] == b'RIFF', voice]");
  const [n, riff, voice] = tt.toJs();
  check(n > 44 && riff && voice, `tts.synthesize_fast (async) → WAV ${n} byte, giọng ${voice}`);
  server.close();
}

{
  const { py, rt } = await bootQuiet({});
  const req = async (method, url, body) => {
    const out = await rt.handle_http(JSON.stringify({ method, url, headers: { 'Content-Type': 'application/json' } }), body ? new TextEncoder().encode(JSON.stringify(body)) : null);
    const [meta, data] = out.toJs ? out.toJs() : out;
    const m = JSON.parse(meta);
    return { status: m.status, ctype: (m.headers || {})['Content-Type'] || '', body: data, json: () => JSON.parse(new TextDecoder().decode(data)) };
  };
  const cols = PYJ(py, "from system import learner\nc=learner.db()\nr=[x[1] for x in c.execute('PRAGMA table_info(shared_lessons)')]\nc.close()\nimport json\njson.dumps(r)");
  check(['audio_main_path', 'audio_timeline_json', 'audio_format', 'audio_en_path', 'audio_vi_path'].every((c) => cols.includes(c)), 'CSDL của app có 3 cột mới của shared_lessons (giữ cột cũ)');
  const id = py.runPython(`
import json, wave, io
from pathlib import Path
from system import learner, lesson_audio, config
d = Path(config.DATA_DIR) / 'lesson_assets' / '77'; d.mkdir(parents=True, exist_ok=True)
buf = io.BytesIO(); w = wave.open(buf, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000); w.writeframes(b'\\x00\\x01' * 48000); w.close()
(d / 'lesson_main.wav').write_bytes(buf.getvalue()); (d / 'lesson.jpg').write_bytes(b'\\xff\\xd8' + b'J' * 3000)
content = {'title': 'Kho GĐ7', 'introduction_vi': 'Xin chào.', 'dialogue': [{'speaker': 'A', 'text': 'Hello there.'}, {'speaker': 'B', 'text': 'Hi, nice to meet you.'}, {'speaker': 'A', 'text': 'Nice to meet you too.'}]}
sc = lesson_audio.prepare_main_script(content, {'level': 'A2'})
c = learner.db()
c.execute("INSERT INTO shared_lessons(id,level,title,content_json,content_hash,status,created_at,published_at,image_path,audio_main_path,audio_format,audio_timeline_json) VALUES(77,'A2','Kho GĐ7',?,'h77','published',1,1,?,?,'wav',?)",
          (json.dumps(content, ensure_ascii=False), str(d / 'lesson.jpg'), str(d / 'lesson_main.wav'), json.dumps(lesson_audio.pending_timeline(sc, 2000))))
c.commit(); c.close()
77`);
  const det = await req('GET', '/api/vip/lesson/library/' + id);
  const dj = det.status === 200 ? det.json() : {};
  check(det.status === 200 && dj.audio_main_url && dj.audio_timeline && dj.audio_timeline.transcribe_status === 'pending' && dj.audio_timeline.script_segments.length === 3 && !dj.audio_timeline.script_segments.some((x) => /^guide/.test(x.id || '')) && !dj.audio_en_url,
    `GET chi tiết bài kho một file → ${det.status}, có audio_main_url + timeline "pending" (${dj.audio_timeline ? dj.audio_timeline.script_segments.length : 0} đoạn script)`);
  const au = await req('GET', dj.audio_main_url || '/x');
  check(au.status === 200 && au.ctype === 'audio/wav' && au.body.length > 90000, `tải audio_main → ${au.status} ${au.ctype} ${au.body.length} byte`);
  const tl = { audio_timeline_version: 2, transcribe_status: 'completed', alignment_status: 'ok', segments: dj.audio_timeline.script_segments.map((s, i) => ({ id: s.id, start_ms: i * 500, end_ms: i * 500 + 400, timing_status: 'matched' })) };
  const sv = await req('POST', '/api/lesson/' + id + '/timeline', { timeline: tl });
  check(sv.status === 200 && sv.json().ok === true, `POST /api/lesson/${id}/timeline → ${sv.status}`);
  const det2 = (await req('GET', '/api/vip/lesson/library/' + id)).json();
  check(det2.audio_timeline && det2.audio_timeline.alignment_status === 'ok' && det2.audio_timeline.segments.length === tl.segments.length, 'mở lại bài: timeline đã lưu được trả về (không cần căn lại)');
  const bad = await req('POST', '/api/lesson/' + id + '/timeline', { timeline: { segments: 'x' } });
  check(bad.status === 400, `timeline sai định dạng → ${bad.status}`);
}

{
  const { py } = await bootQuiet({});
  const build = (cc, channel = 'teacher_live') => py.runPython(`
import json
from system import live_teacher as lt
lt.build_system_instruction(1, ${JSON.stringify(channel)}, first_name='Chung', client_context=json.loads(${JSON.stringify(JSON.stringify(cc))}))`);
  const g = { id: 'g-c2-literary-inversion', title: 'Literary inversion', title_vi: 'Đảo ngữ văn chương', kind: 'grammar',
    structure: 'Little did + S + know… | So + adj + aux + S + that…', goals: ['Kể chuyện có kịch tính'], phrases: ['Little did she know.'],
    mistakes: ['Little she knew. → Little did she know.'], level: 'C2', category: 'Grammar', custom: false };
  const plain = build({});
  check(plain.length > 1000 && !plain.includes('LEVEL AND LANGUAGE - chosen') && !plain.includes('GRAMMAR LESSON'), 'runtime thật: không chọn trình độ, không chủ điểm → không có khối LEVEL / GRAMMAR');
  const gi = build({ conversation_topic: g });
  check(gi.includes('GRAMMAR LESSON') && gi.includes('7. Wrap-up') && gi.includes('grammar point C2') && gi.includes('"Literary inversion"'),
    'runtime thật: build_system_instruction(teacher_live) có khối GRAMMAR LESSON cho chủ điểm C2');
  const ga1 = build({ conversation_topic: g, live_level: 'A1' });
  check(ga1.includes('LEVEL AND LANGUAGE') && ga1.includes('GRAMMAR LESSON') && ga1.includes('if a LEVEL AND LANGUAGE block is present, follow it'),
    'runtime thật: chọn A1 + chủ điểm ngữ pháp → có cả khối LEVEL AND LANGUAGE và GRAMMAR LESSON');
  check(ga1.trimEnd().endsWith(py.runPython('from system import live_teacher as lt; lt.level_rule("A1")').trimEnd()),
    'runtime thật: khối LEVEL AND LANGUAGE nằm cuối chỉ dẫn (giáo viên nhớ tỉ lệ tiếng Việt lâu hơn)');
  const c2 = build({ live_level: 'C2' }, 'voice_live');
  check(c2.includes('C2 - proficient. English only') && c2.includes('about 0%'), 'runtime thật: Hội thoại Live nhận trình độ C2 (chỉ tiếng Anh)');
  const tk = build({ conversation_topic: { id: 'x', title: 'Travel', title_vi: 'Du lịch', kind: 'talk', goals: [], phrases: [], level: 'A2' } });
  check(tk.includes('TOPIC CONVERSATION') && !tk.includes('GRAMMAR LESSON'), 'runtime thật: chủ đề trò chuyện vẫn dùng khối TOPIC CONVERSATION');
}

{
  const { py, rt } = await bootQuiet({});
  const req = async (method, url, body) => {
    const out = await rt.handle_http(JSON.stringify({ method, url, headers: { 'Content-Type': 'application/json' } }), body ? new TextEncoder().encode(JSON.stringify(body)) : null);
    const [meta, data] = out.toJs ? out.toJs() : out;
    const m = JSON.parse(meta);
    let j = null; try { j = JSON.parse(new TextDecoder().decode(data)); } catch (_) {}
    return { status: m.status, json: j };
  };
  const tables = py.runPython("from system import learner\nc=learner.db()\nr=[x[0] for x in c.execute(\"SELECT name FROM sqlite_master WHERE type='table'\")]\nc.close()\n','.join(r)").split(',');
  check(['learning_activity_events', 'learning_plans', 'learning_plan_tasks', 'learning_module_state', 'learning_plan_settings'].every((t) => tables.includes(t)),
    'boot(): learner.init_db() tạo 5 bảng Learning Hub (migration chỉ thêm)');
  py.runPython('from system import billing\nbilling.is_vip = lambda uid: False');
  const vip = await req('POST', '/api/vip/teacher/progress', { skill: 'grammar', score: 80 });
  const ev = { event_id: 'grammar:g-a1-be:1796600000', source_module: 'grammar', source_ref: 'g-a1-be:1796600000', activity_type: 'topic_practice_complete', skill: 'grammar',
    target_type: 'grammar_topic', target_key: 'g-a1-be', score: 80, max_score: 100, occurred_at: Math.floor(Date.now() / 1000), chat_id: 42 };
  const a1 = await req('POST', '/api/learning/activity', ev);
  const a2 = await req('POST', '/api/learning/activity', ev);
  check(vip.status === 403 && a1.status === 200 && a1.json.saved && a1.json.ignored_fields.includes('chat_id'),
    'không VIP: /api/vip/teacher/progress 403 nhưng POST /api/learning/activity 200 (chat_id client gửi bị bỏ qua)');
  check(a2.status === 200 && a2.json.duplicate && !a2.json.saved, 'gửi lại cùng event_id → 200 duplicate, không ghi thêm');
  const bad = await req('POST', '/api/learning/activity', Object.assign({}, ev, { event_id: 'grammar:bad-1', source_ref: '', skill: 'cooking' }));
  check(bad.status === 400 && bad.json.ok === false && bad.json.error === 'invalid_skill' && bad.json.field === 'skill', 'payload sai → 400 có cấu trúc {error, message, field}');
  const st = await req('POST', '/api/learning/state', { module: 'grammar', items: [{ id: 'g-a1-be', title: 'To be', level: 'A1', m: 60, next: Math.floor(Date.now() / 1000) - 3600, last: Math.floor(Date.now() / 1000) - 86400, n: 2 }], total: 64 });
  const rv = await req('GET', '/api/learning/review');
  check(st.status === 200 && rv.status === 200 && rv.json.items.some((i) => i.item_id === 'grammar:g-a1-be' && i.reason === 'due'), 'ảnh chụp Ngữ pháp → Ôn tập tổng hợp có chủ điểm đến hạn');
  const p1 = await req('POST', '/api/learning/plan', { action: 'ensure' });
  const p2 = await req('POST', '/api/learning/plan', { action: 'ensure' });
  check(p1.status === 200 && p1.json.plan && p2.json.plan.id === p1.json.plan.id && p2.json.tasks.length === p1.json.tasks.length && p1.json.tasks.length >= 1,
    `kế hoạch hôm nay lập trong runtime thật, gọi lại không trùng (${p1.json.tasks.map((t) => t.task_key).join(', ')})`);
  check(p1.json.tasks[0].task_key === 'review:grammar', 'chủ điểm đến hạn được xếp đầu kế hoạch');
  const t0 = p1.json.tasks[0];
  const ts = await req('POST', '/api/learning/plan/task', { task_id: t0.id, status: 'in_progress' });
  const g1 = await req('GET', '/api/learning/plan');
  check(ts.status === 200 && g1.json.tasks.find((t) => t.id === t0.id).status === 'in_progress', 'mở hoạt động → chỉ "đang học", chưa hoàn thành');
  const done = await req('POST', '/api/learning/activity', { event_id: 'grammar:g-a1-be:review-77', source_module: 'grammar', activity_type: 'grammar_review_complete', skill: 'grammar', target_key: 'g-a1-be', score: 100, max_score: 100 });
  const g2 = await req('GET', '/api/learning/plan');
  check(done.json.linked_task_id === t0.id && g2.json.tasks.find((t) => t.id === t0.id).status === 'completed', 'module gửi event hoàn thành → task completed');
  const ex = await req('POST', '/api/learning/plan/explain', {});
  check(ex.status === 200 && ex.json.source === 'template' && ex.json.text.length > 10, 'không có API key: "Vì sao kế hoạch này?" trả lời bằng câu xác định (không lỗi)');
  const ov = await req('GET', '/api/learning/overview');
  const rp = await req('GET', '/api/learning/report?days=30');
  check(ov.status === 200 && ov.json.activity.by_module.grammar >= 2 && rp.status === 200 && rp.json.days === 30, 'overview + báo cáo 30 ngày trả về số liệu thật');
  const d = JSON.parse(rt.dashboard());
  const ins = JSON.parse(rt.insights());
  check(['name', 'level', 'target_level', 'streak', 'due', 'v6'].every((k) => k in d) && typeof d.due.total === 'number',
    'dashboard(): giữ nguyên các field cũ');
  check(['profile', 'week', 'weak', 'today_lesson'].every((k) => k in ins) && ins.learning && typeof ins.learning.review_due === 'number',
    'insights(): field cũ giữ nguyên + field mới "learning"');
  const bytes = rt.export_db(); const u8 = bytes.toJs ? bytes.toJs() : bytes;
  py.runPython("from system import learner\nc=learner.db()\nc.execute('DELETE FROM learning_activity_events')\nc.commit()\nc.close()");
  rt.import_db(u8);
  const n = Number(py.runPython("from system import learner\nc=learner.db()\nn=c.execute('SELECT COUNT(*) FROM learning_activity_events').fetchone()[0]\nc.close()\nstr(n)"));
  const np = Number(py.runPython("from system import learner\nc=learner.db()\nn=c.execute('SELECT COUNT(*) FROM learning_plan_tasks').fetchone()[0]\nc.close()\nstr(n)"));
  check(n === 2 && np >= 1, `export_db → import_db: khôi phục ${n} event + ${np} task của kế hoạch`);
}

{
  const { py, rt, info } = await bootQuiet({ allFeatures: false, copyVocabData: false });
  check(info.ok, 'bản nội bộ khởi động được khi không có kho từ cũ');
  const http = async (method, url, body) => { const r = await rt.handle_http(JSON.stringify({ method, url, headers: { 'content-type': 'application/json', 'x-vz-lang': '{"ui":"en","support":"en","native":"","targetLocale":"es-ES"}', 'x-vz-tz': '420' } }), body ? new TextEncoder().encode(JSON.stringify(body)) : null); return { status: JSON.parse(r[0]).status, json: () => JSON.parse(new TextDecoder().decode(r[1])) }; };
  const hidden = ['/api/v6/state', '/api/vip/teacher/context', '/api/career/profile', '/api/community/state', '/api/practice/speaking/home', '/webapp/exam', '/webapp/exam?exam=thpt'];
  const codes = [];
  for (const u of hidden) codes.push((await http('GET', u)).status);
  check(codes.every((x) => x === 404), 'đường dẫn của phần đang ẩn và đề thi cũ trả 404', codes.join());
  const send = (id) => http('POST', '/api/learning/activity', { event_id: id, source_module: 'practice', activity_type: 'item_answer', skill: 'speaking', outcome: 'incorrect', metadata: { goal: 'age', error_code: 'ser_tener_age', context: 'age_self', mode: 'text' } });
  const a = (await send('practice:py:1')).json(), b = (await send('practice:py:1')).json(), q = (await http('GET', '/api/learning/review?limit=20')).json();
  check(a.saved && b.duplicate && q.items.length === 1 && q.items[0].item_id === 'error:age:ser_tener_age', 'lỗi vào lịch ôn, gửi lại không nhân đôi', JSON.stringify(q.items));
  check(!/[ạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữự]/.test(q.items[0].title + q.items[0].subtitle), 'chữ theo ngôn ngữ của yêu cầu', q.items[0].subtitle);
  const d = JSON.parse(rt.dashboard());
  check(d.streak === 1 && !d.v6 && d.due.total === 1, 'trang chủ đếm ngày học và mục ôn từ dữ liệu mới', JSON.stringify([d.streak, d.v6, d.due]));
  const make = (kv) => { const x = py.runPython(`import sqlite3, os
p='/tmp/other.db'
os.path.exists(p) and os.remove(p)
c=sqlite3.connect(p)
c.execute('CREATE TABLE students(chat_id INTEGER PRIMARY KEY, level TEXT)'); c.execute('CREATE TABLE vocab(chat_id INTEGER, word TEXT)'); c.execute('CREATE TABLE app_kv(key TEXT PRIMARY KEY, value TEXT)')
for kv in ${JSON.stringify(kv)}: c.execute('INSERT INTO app_kv VALUES(?,?)', kv)
c.commit(); c.close()
open(p,'rb').read()`); return x.toJs(); };
  const attempt = (bytes) => { try { rt.import_db(bytes); return ''; } catch (e) { return String(e.message || e); } };
  check(attempt(make([])) && attempt(make([['product_id', 'khac'], ['target', 'en'], ['schema_version', '1']])) && attempt(make([['product_id', 'vozneli'], ['target', 'es'], ['schema_version', '99']])) && JSON.parse(rt.dashboard()).due.total === 1, 'tệp của app khác, môn khác hoặc bản mới hơn bị từ chối, dữ liệu hiện tại giữ nguyên');
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
