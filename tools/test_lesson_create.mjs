import fs from 'node:fs';
import vm from 'node:vm';
const ROOT = new URL('..', import.meta.url).pathname;
const VI = JSON.parse(fs.readFileSync(ROOT + 'bot/i18n/vi/app.json', 'utf8')), FIX = JSON.parse(fs.readFileSync(ROOT + 'tools/fixtures/ai_lesson.json', 'utf8'));
const box = vm.createContext({ setTimeout, clearTimeout, setInterval, clearInterval, AbortController, Blob, console, URL, TextEncoder });
box.AppI18n = { t: (k, v) => String(VI[k] || k).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)) };
vm.runInContext(fs.readFileSync(ROOT + 'bot/webapp/vip_lesson_core.js', 'utf8'), box);
const Core = box.VipLessonCore;
let passed = 0, failed = 0;
const check = (ok, msg, detail) => { if (ok) passed++; else failed++; console.log((ok ? '  ✓ ' : '  ✗ ') + msg + (ok || detail === undefined ? '' : '  → ' + JSON.stringify(detail))); };

const KEY = 'AIzaKEY_ONE_00000000000', MODELS = ['gemini-4-hydrogen', 'gemini-3.8-flash'];
const LESSON = { lessonId: 'ai-1', title: { vi: 'Bài' } };
const reply = (text, finish) => ({ ok: true, status: 200, json: async () => ({ candidates: [{ finishReason: finish || 'STOP', content: { parts: [{ text }] } }] }) });
const error = (status, message) => ({ ok: false, status, headers: { get: () => null }, json: async () => ({ error: { message } }) });
const GOOD = JSON.stringify(FIX.draft);

function world(o = {}) {
  const w = { google: [], posts: [], steps: [], saved: [], images: [], drafts: o.drafts || {}, control: new AbortController() };
  const api = {
    async post(path, body) {
      w.posts.push([path, body]);
      if (path.endsWith('/context')) { if (o.context) return o.context(body); return { job_id: 'j1', prompt: 'P', models: o.models || MODELS, limits: { text_timeout_ms: o.timeout || 5000 } }; }
      if (path.endsWith('/submit')) { if (o.submit) return o.submit(body, w); return { lesson: LESSON }; }
      if (path.endsWith('/image')) { if (o.image) return o.image(); return { image_url: '/img' }; }
      if (path.endsWith('/localize')) return body.data ? (o.localized || (() => ({ lesson: { ...LESSON, supports: ['vi', 'en'] } })))(body) : { prompt: 'L', models: MODELS, limits: {} };
      return {};
    },
    blob: async () => new Blob([new Uint8Array(3000)], { type: 'image/png' }),
  };
  const fetchFn = async (url, init) => {
    const model = decodeURIComponent(/models\/([^:]+):/.exec(url)[1]);
    w.google.push({ url, model, body: JSON.parse(init.body) });
    return (o.google || (() => reply(GOOD)))(w.google.length, model, init);
  };
  w.deps = {
    api, ui: { step: (id, st, text) => w.steps.push([id, st, text]) }, wantImage: () => !!o.wantImage,
    drafts: { get: async (id) => w.drafts[id] || null, set: async (id, v) => { w.drafts[id] = v; }, del: async (id) => { delete w.drafts[id]; } },
    store: { save: async (l, job) => { if (o.full) throw new Error('quota'); w.saved.push([l, job]); }, saveImage: async (id, b) => { w.images.push([id, b.size]); } },
    makeGemini: (ctx) => Core.createGemini({ fetch: fetchFn, getKeys: () => o.keys || [KEY], models: ctx.models, limits: ctx.limits, signal: w.control.signal, sleep: async () => {}, reportModel() {}, reportNoFree() {}, reportBusy() {} }),
  };
  w.run = (req) => Core.createLesson(w.deps, { topic: 'chợ', level: 'A1', ...req });
  w.calls = (end) => w.posts.filter((p) => p[0].endsWith(end));
  return w;
}
const audioCalls = (w) => w.google.filter((g) => /tts/i.test(g.model) || (g.body.generationConfig || {}).responseModalities);

let w = world(), r = await w.run();
check(r.ok && w.saved.length === 1 && w.google.length === 1 && w.saved[0][1] === 'j1', 'tạo bài: một lượt AI, một lần lưu');
check(w.steps.filter((s) => s[1] === 'ok').map((s) => s[0]).join() === 'prepare,generate,validate,save' && w.steps.some((s) => s[0] === 'image' && s[1] === 'skip'), 'các bước theo đúng thứ tự, không cài vẽ hình thì bỏ qua');
check(!Object.keys(w.drafts).length && audioCalls(w).length === 0, 'xong thì xóa nháp, không gọi tạo giọng');

const refuse = (code, status = 422) => () => { throw { httpStatus: status, data: { error_code: code, message: 'Chưa đạt.' } }; };
w = world({ submit: refuse('validation_failed'), wantImage: true }); r = await w.run();
check(!r.ok && r.failedStep === 'validate' && r.retry === 'new' && r.error === 'Chưa đạt.', 'bài không đạt: báo lý do, chờ người học quyết định');
check(w.google.length === 1 && w.calls('/submit').length === 1, 'bài không đạt: không tự gọi AI viết lại');
check(!w.saved.length && audioCalls(w).length === 0 && !w.calls('/image').length && !Object.keys(w.drafts).length, 'bài không đạt: không lưu, không tạo giọng, không vẽ hình');

w = world({ google: () => reply(GOOD.slice(0, 900)) }); r = await w.run();
check(!r.ok && r.code === 'bad_json' && w.google.length === 1 && !w.saved.length && !w.calls('/submit').length, 'JSON dở: dừng sau một lượt, không gửi đi kiểm tra', [r.code, w.google.length]);
w = world({ google: () => reply(GOOD.slice(0, 900), 'MAX_TOKENS') }); r = await w.run();
check(!r.ok && r.code === 'max_tokens' && w.google.length === 1, 'bài bị cắt ngang: dừng sau một lượt');
w = world({ timeout: 40, google: (n, m, init) => new Promise((_, bad) => init.signal.addEventListener('abort', () => bad(Object.assign(new Error('aborted'), { name: 'AbortError' })))) }); r = await w.run();
check(!r.ok && r.code === 'timeout' && w.google.length === 1 && r.retry === 'resume', 'quá giờ: không gửi lại lần hai');
w = world({ google: (n, m) => (m === MODELS[0] ? error(404, 'model not found') : reply(GOOD)) }); r = await w.run();
check(r.ok && w.google.map((g) => g.model).join() === MODELS.join(), 'model biến mất: chuyển sang model kế tiếp');
w = world({ google: () => error(429, 'Quota exceeded, limit: 20') }); r = await w.run();
check(!r.ok && r.code === 'quota' && r.error === VI['vc.kind.quota'] && w.google.length === 2, 'hết lượt: báo rõ, có thể thử lại sau', [r.code, w.google.length]);
w = world({ google: () => error(400, 'API key not valid') }); r = await w.run();
check(!r.ok && r.code === 'all_keys_invalid' && !JSON.stringify([w.steps, w.posts]).includes(KEY), 'key hỏng: báo lỗi, không lộ key trong thông báo hay nhật ký');
w = world({ keys: [] }); r = await w.run();
check(!r.ok && r.code === 'no_key' && w.google.length === 0, 'chưa có key: không gọi AI');
w = world({ models: [] }); r = await w.run();
check(!r.ok && r.code === 'no_model' && w.google.length === 0, 'registry không có model dùng được: dừng sớm');

w = world({ google: (n, m, init) => new Promise((_, bad) => { init.signal.addEventListener('abort', () => bad(Object.assign(new Error('aborted'), { name: 'AbortError' }))); setTimeout(() => w.control.abort(), 20); }) }); r = await w.run();
check(!r.ok && r.code === 'cancelled' && r.error === VI['vz.c.cancelled'] && w.google.length === 1 && !w.saved.length, 'hủy: dừng ngay, không thử model khác, không lưu', [r.code, w.google.length]);

const kept = {};
w = world({ drafts: kept, submit: () => { throw { kind: 'network' }; } }); r = await w.run();
check(!r.ok && r.retry === 'resume' && kept.j1, 'mất kết nối khi lưu: giữ nội dung AI đã viết');
w = world({ drafts: kept }); r = await w.run({ resumeJobId: 'j1' });
check(r.ok && w.google.length === 0 && w.saved.length === 1 && !kept.j1 && w.calls('/context')[0][1].resume_job_id === 'j1', 'mở lại: dùng nội dung đã có, không tốn lượt AI');
w = world({ full: true }); r = await w.run();
check(!r.ok && r.failedStep === 'save' && r.code === 'storage' && r.retry === 'resume', 'máy đầy: báo chưa lưu được, không nói là đã xong');
w = world({ context: () => ({ job_id: 'j1', already_done: true, lesson: LESSON }) }); r = await w.run();
check(r.ok && w.google.length === 0 && w.saved.length === 1, 'yêu cầu trùng đã xong: lấy lại bài cũ, không tạo bài thứ hai');

w = world({ wantImage: true }); r = await w.run();
check(r.ok && r.image === 'ok' && w.images[0][0] === 'ai-1' && w.google.length === 1, 'có cài vẽ hình: thêm hình sau khi bài đã lưu, không tốn thêm lượt AI viết');
w = world({ wantImage: true, image: refuse('image_failed', 502) }); r = await w.run();
check(r.ok && r.image === 'fail' && w.saved.length === 1, 'vẽ hình lỗi: bài chữ vẫn được giữ');

w = world({ google: () => reply(JSON.stringify({ texts: {} })) });
let out = await Core.localizeLesson(w.deps, LESSON, 'en');
check(out.supports.join() === 'vi,en' && w.saved.length === 1 && w.google.length === 1, 'viết lại lời giải thích: một lượt AI rồi lưu');
w = world({ localized: refuse('validation_failed') });
let bad = null; try { await Core.localizeLesson(w.deps, LESSON, 'en'); } catch (e) { bad = e; }
check(bad && bad.httpStatus === 422 && !w.saved.length && w.google.length === 1, 'lời giải thích mới không đạt: bài đang có giữ nguyên');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
