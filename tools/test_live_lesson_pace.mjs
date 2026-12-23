import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'bot/webapp/live_teacher.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
let now = 1e12;
const FakeDate = { now: () => now };
const store = {};
const w = {
  console, setTimeout, clearTimeout, Promise, JSON, Math, Date: FakeDate, Set, Map, Object, Array, AbortController,
  addEventListener() {}, document: { addEventListener() {} }, navigator: {},
  localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
  AppI18n: { t: (k) => k },
};
w.window = w; vm.createContext(w); vm.runInContext(src, w);
const LT = w.LiveTeacherClient;
const secs = [100, 200, 180, 220, 160, 110, 70];
const makePlan = (start = 0) => ({ kind: 'talk', min_sec: 900, max_sec: 1200, extra_sec: 120, start,
  steps: secs.map((s, i) => ({ id: 's' + i, title: 'T' + (i + 1), min_sec: s, answers: 3, instruction: 'I' + (i + 1), material: 'M' + (i + 1) })),
  extras: [{ title: 'E1', instruction: 'x1' }, { title: 'E2', instruction: 'x2' }] });
const wait = (s) => { now += s * 1000; };
const live = (plan) => { const p = new LT.LessonPacer(plan); p.run(true); return p; };

console.log('=== test_live_lesson_pace');
{
  const p = live(makePlan());
  wait(180);
  const r = p.refuseFinish({});
  ok(r && r.saved === false && r.status === 'lesson_not_finished', 'giáo viên đòi kết thúc ở phút thứ 3 → bị từ chối, phải dạy tiếp');
  ok(p.refuseFinish({ learner_asked_to_stop: true }) === null, 'người học muốn dừng → cho kết thúc ngay');
}
{
  const p = live(makePlan());
  wait(20);
  const a = p.next({});
  ok(a.status === 'stay' && a.step === 1, 'xong phần 1 quá sớm → ở lại luyện thêm ví dụ');
  wait(90);
  const b = p.next({});
  ok(b.status === 'next_step' && b.step === 2 && b.materials === 'M2' && b.instruction === 'I2', 'đủ thời gian → sang phần 2 kèm nội dung');
  ok(p.next({ learner_asked_to_skip: true }).step === 3, 'người học xin bỏ qua → sang phần 3');
}
for (const pace of [15, 40, 70]) {
  const p = live(makePlan());
  let r, calls = 0;
  do { wait(pace); r = p.next({}); calls++; } while (r.status !== 'wrap_up' && calls < 500);
  const min = p.elapsed() / 60;
  ok(min >= 15 && min <= 21.2, `AI gọi bước mới mỗi ${pace} giây → buổi học kéo dài ${min.toFixed(1)} phút`);
}
{
  const p = live(makePlan());
  wait(1250);
  ok(p.next({}).status === 'wrap_up' && p.refuseFinish({}) === null, 'quá 20 phút → tổng kết, cho lưu kết quả');
  ok(p.resumeStep() === 2, 'hết giờ mà chưa học hết → nhớ phần học tiếp');
}
{
  const p = live(makePlan());
  wait(60); p.run(false); wait(600); p.run(true); wait(30);
  ok(Math.round(p.elapsed()) === 90, 'tắt mic hoặc mất kết nối không tính vào thời lượng');
}
{
  const c = new LT({ lessonId: () => 'food' });
  c.pacer = new LT.LessonPacer(makePlan()); c.lessonId = 'food'; c.toolPolicy = {}; c.toolAliases = {}; c.cancelled = new Set(); c.toolsInFlight = 0;
  c.saved = { ok: 0, failed: 0 }; c.everLive = true; c.reportEnd = () => {}; c.schedulingField = 'response';
  const sent = [], api = [];
  c.ws = { readyState: 1, send: (x) => sent.push(JSON.parse(x)), close() {} };
  c.api = async (u, b) => { api.push(b.name); return { result: { saved: true, summary: {} } }; };
  c.setState('live', '');
  wait(120);
  await c.handleToolCall({ functionCalls: [{ id: '1', name: 'complete_learning_session', args: {} }] });
  ok(!api.length && !c.summarySaved && c.saved.failed === 0 && sent[0].toolResponse.functionResponses[0].response.status === 'lesson_not_finished',
    'kết thúc sớm: không gửi máy chủ, không báo lỗi lưu, trả lời AI là dạy tiếp');
  await c.handleToolCall({ functionCalls: [{ id: '2', name: 'next_lesson_step', args: {} }] });
  ok(!api.length && c.pacer.index === 1, 'next_lesson_step xử lý ngay trên máy');
  await c.handleToolCall({ functionCalls: [{ id: '3', name: 'get_due_reviews', args: {} }] });
  ok(api.length === 1, 'công cụ khác vẫn gửi máy chủ');
  wait(130);
  c.ending = true;
  await c.handleToolCall({ functionCalls: [{ id: '4', name: 'complete_learning_session', args: {} }] });
  ok(api.length === 2 && c.summarySaved, 'bấm Kết thúc hoặc hết giờ cuộc gọi → lưu tổng kết bình thường');
  c.stop('user');
  const r = LT.lessonResume('food');
  ok(r && r.step === 3 && r.total === 7, 'cuộc gọi 4 phút: lần sau học tiếp từ phần 3/7');
  now += 15 * 86400000;
  ok(LT.lessonResume('food') === null && LT.lessonResume('khac') === null, 'quá 14 ngày → học lại từ đầu');
}
{
  const c = new LT({}); const sent = [];
  c.pacer = new LT.LessonPacer(makePlan()); c.ws = { readyState: 1, send: (x) => sent.push(JSON.parse(x)) };
  c.setState('live', ''); c.transcript = []; c.transcriptChars = 0;
  const say = (user, teacher) => { sent.length = 0; c.userText = user; c.teacherText = teacher; c.finishTurn(); return sent.length; };
  wait(180);
  ok(say('I like it', "Great job! That's all for today. See you next time!") === 1, 'giáo viên tự chào kết thúc ở phút thứ 3 → app nhắc dạy tiếp');
  ok(say('Dạ em hiểu rồi', 'Tốt lắm, hẹn gặp lại em nhé!') === 1, 'lời chào tiếng Việt cũng được nhận ra');
  ok(say('My name is Nam', 'Nice to meet you, Nam. Where are you from?') === 0 && say('Bye', 'Say "goodbye" slowly: good-bye.') === 0, 'câu dạy bình thường không bị nhắc');
  ok(say('Em phải nghỉ rồi, tạm biệt cô', 'Hẹn gặp lại em nhé!') === 0, 'người học chào trước → không giữ lại');
  wait(800);
  ok(say('yes', "That's all for today!") === 0, 'đủ 15 phút → cho kết thúc');
}
{
  const c = new LT({}); c.toolPolicy = {};
  ok(c.lessonTool('complete_learning_session', {}) === null && c.lessonProgress() === null, 'Hội thoại Live (không có giáo án) giữ nguyên');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
