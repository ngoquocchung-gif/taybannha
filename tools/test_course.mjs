import fs from 'node:fs';
import { createRequire } from 'node:module';
import { execFileSync, spawnSync } from 'node:child_process';
const ROOT = new URL('..', import.meta.url).pathname, load = (n) => JSON.parse(fs.readFileSync(`${ROOT}bot/content/es/${n}.json`, 'utf8'));
const G = createRequire(import.meta.url)('../bot/webapp/es_grader.js').create({ grading: load('grading'), verbs: load('verbs'), bank: load('bank') });
const C = load('course'), LANGS = ['vi', 'en', 'fr', 'pt-BR', 'es'];
let passed = 0, failed = 0;
const check = (ok, name, extra) => { ok ? passed++ : failed++; console.log(`  ${ok ? '✓' : '✗'} ${name}${ok ? '' : '  → ' + JSON.stringify(extra)}`); };
const full = (o) => LANGS.every((l) => o && o[l] && o[l].trim());

console.log('Nội dung từng cấp');
check(spawnSync('python3', [ROOT + 'tools/gen_course.py', '--check']).status === 0, 'course.json khớp bản nguồn');
check(C.levels.map((x) => x.level).join() === 'A1,A2,B1,B2,C1,C2', 'đủ sáu cấp');
for (const L of C.levels) {
  const tasks = L.goals.flatMap((g) => g.tasks), items = [...L.goals.map((g) => g.pick), ...tasks, L.question, L.final];
  check(L.goals.length >= 6 && L.goals.every((g) => g.tasks.length === 2 && g.pick) && L.text.length >= 4 && L.final, `${L.level}: ${L.goals.length} mục tiêu, ${tasks.length} tình huống, một bài đọc, một nhiệm vụ mới`);
  check(items.every((x) => full(x.prompt)) && L.goals.every((g) => full(g.title)) && full(L.final.why), `${L.level}: đề và giải thích đủ năm ngôn ngữ`);
  const bad = [];
  for (const locale of ['es-MX', 'es-ES']) for (const x of [...tasks, L.final]) for (const k of ['model', 'alt']) { const r = G.grade(x, x[k], { locale }); if (r.verdict !== 'accept') bad.push([x.id, k, r.need || r.errors]); }
  check(!bad.length, `${L.level}: câu mẫu và cách nói khác đều đạt`, bad);
  const f = G.grade(L.final, L.final.fail);
  check(f.verdict === 'unsure', `${L.level}: ví dụ chưa đạt không được nhận`, f);
  const cross = tasks.filter((x) => tasks.some((y) => y.id.split(':')[0] !== x.id.split(':')[0] && G.grade(x, y.model).verdict === 'accept')).map((x) => x.id);
  check(!cross.length, `${L.level}: câu của mục tiêu khác không được nhận nhầm`, cross);
}
const flat = JSON.stringify(C);
check(!/DELE|SIELE|IELTS/.test(flat), 'không gắn kỳ thi hay chứng chỉ');
check(new Set(C.levels.flatMap((L) => [L.question.id, L.final.id, ...L.goals.flatMap((g) => [g.pick.id, ...g.tasks.map((x) => x.id)])])).size === 120, 'mã mục không trùng');

const gate = JSON.parse(execFileSync('python3', ['-c', "import sys, json; sys.path.insert(0, sys.argv[1] + 'tools'); import build; L = json.load(open(sys.argv[1] + 'bot/content/es/course.json', encoding='utf-8'))['levels']; print(json.dumps([len(build.ready_levels(L, *a)) for a in (('internal',), ('public',), ('public', build.PRODUCT['showUnreviewedCourse']))]))", ROOT], { encoding: 'utf8' }));
console.log('Chấm theo bằng chứng');
const item = C.levels[0].goals[1].tasks[0];
check(G.grade(item, 'Quiero una café, por favor').errors[0].code === 'agreement_gender', 'đủ ý nhưng sai giống: ghi nhận ý và chỉ đúng lỗi');
check(G.grade(item, 'té').need.short === true, 'câu quá ngắn: nhắc viết thêm, không tính là lỗi');
check(G.grade(item, 'Buenos días, señora Marta').record === false, 'thiếu ý: gợi ý, không ghi vào danh sách lỗi');
check(C.levels.every((L) => L.reviewed === false) && JSON.stringify(gate) === '[6,0,6]', 'cấp chưa duyệt chỉ vào bản công khai khi showUnreviewedCourse bật');
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
