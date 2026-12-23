import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = fileURLToPath(new URL('..', import.meta.url));
const registry = JSON.parse(readFileSync(root + 'bot/i18n/registry.json', 'utf8'));
const info = (code) => registry.locales.find((l) => l.code === code) || null;
let support = 'ja';
let ok = 0, bad = 0;
const check = (cond, msg) => { cond ? ok++ : bad++; console.log((cond ? '  ✓ ' : '  ✗ ') + msg); };

const sandbox = { console, AppI18n: { info, support: () => support, t: (k) => k }, setTimeout, clearTimeout, TextEncoder, TextDecoder };
sandbox.window = sandbox.globalThis = sandbox.self = sandbox;
vm.createContext(sandbox);
for (const f of ['vip_lesson_core.js', 'live_translator.js']) vm.runInContext(readFileSync(root + 'bot/webapp/' + f, 'utf8'), sandbox);
const Core = sandbox.VipLessonCore, X = sandbox.LiveTranscriber._internals;

const full = registry.locales.filter((l) => l.status === 'full');
check(full.length === 17 && full.every((l) => l.voice && l.spoken && l.spoken.step.includes('{n}') && l.spoken.challenge), '17 ngôn ngữ đầy đủ có voice + lời dẫn đọc');

const lesson = (code) => ({ support_lang: code, introduction_vi: 'こんにちは。', study_guide_vi: { hook: 'Hook', steps: [{ title: 'A', action: 'B' }], speaking_coach: 'C', challenge: 'D' },
  situations: [{ context_vi: 'X', dialogue: [{ speaker: 'A', text: 'Hello there.' }] }] });
const pick = (segs) => segs.map(({ id, type, language, text, sequence }) => ({ id, type, language, text, sequence }));
const py = (code) => JSON.parse(spawnSync('python3', ['-c', 'import json,sys\nsys.path.insert(0,"bot")\nfrom system import lesson_audio\nprint(json.dumps(lesson_audio.build_main_script(json.load(sys.stdin))["segments"]))'], { cwd: root, input: JSON.stringify(lesson(code)), encoding: 'utf8' }).stdout);
for (const code of ['vi', 'en', 'es', 'ja', 'zh-Hans', 'th', 'ar', 'hi']) {
  const js = Core.buildLessonAudioScript(lesson(code)).segments, voice = info(code).voice;
  const native = js.filter((s) => s.type !== 'dialogue_line');
  check(native.every((s) => s.language === voice) && js.at(-1).language === 'en-US' && JSON.stringify(pick(js)) === JSON.stringify(pick(py(code))), `${code}: lời giải thích đọc ${voice}, hội thoại en-US, Python = JS`);
}
const ja = Object.assign(lesson('ja'), { situations: [{ context_vi: 'ここは駅です。', dialogue: [{ speaker: 'A', text: 'Hello there.' }] }] });
check(!Core.buildLessonAudioScript(ja).ttsText.includes('。.') && Core.buildLessonAudioScript(ja).ttsText.includes('ここは駅です。') && !Core.buildLessonAudioScript(ja).ttsText.includes('ステップ1'), 'không thêm dấu chấm sau 。, không còn đọc Lộ trình ("ステップ1")');
check(Core.alignTokens('こんにちは world').length === 6 && Core.alignTokens('Xin chào bạn').join('|') === 'xin|chào|bạn', 'tách token CJK theo ký tự, tiếng Việt giữ nguyên');

check(X.supportCode() === 'ja' && X.looksSupport('これは本です', 'ja') && !X.looksSupport('This is a book', 'ja'), 'phiên dịch chữ: nhận tiếng Nhật / tiếng Anh');
check(X.looksSupport('¿Dónde está la estación?', 'es') && !X.looksSupport('Where is the station?', 'es'), 'phiên dịch chữ: nhận tiếng Tây Ban Nha / tiếng Anh');
support = 'en';
check(X.supportCode() === 'vi', 'ngôn ngữ giải thích English → giữ cặp Anh ⇄ Việt');

const pair = spawnSync('python3', ['-c', 'import sys,types\nsys.modules["dotenv"]=types.SimpleNamespace(load_dotenv=lambda *a,**k:None)\nsys.path.insert(0,"bot")\nfrom system import config\nprint([config.live_interpreter_pair(c) for c in ("vi","ja","pt-BR","zh-Hant","en")])'], { cwd: root, encoding: 'utf8', env: { ...process.env, LIVE_INTERPRETER_LANG_A: '', LIVE_INTERPRETER_LANG_B: '' } }).stdout.trim();
check(pair === "[('vi', 'en'), ('ja', 'en'), ('pt-BR', 'en'), ('zh-Hant', 'en'), ('vi', 'en')]", 'cặp Phiên dịch Live mặc định theo ngôn ngữ giải thích');

console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
