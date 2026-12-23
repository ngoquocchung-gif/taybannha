import fs from 'node:fs';
import vm from 'node:vm';
const ROOT = new URL('..', import.meta.url).pathname, read = (f) => fs.readFileSync(ROOT + f, 'utf8');
const reg = JSON.parse(read('bot/i18n/registry.json')), CAFE = JSON.parse(read('bot/content/es/lessons/es-a1-cafe-001.json'));
const box = vm.createContext({ TextEncoder, crypto: globalThis.crypto, console, setTimeout, clearTimeout, AbortController, Blob, atob, btoa, URL, Uint8Array, Int16Array });
box.window = box; box.AppI18n = { info: (c) => reg.locales.find((l) => l.code === c) || null, targetLocales: () => Object.entries(reg.targetLocales).map(([code, l]) => ({ code, ...l })), t: (k) => k };
vm.runInContext(read('bot/webapp/vip_lesson_core.js'), box); vm.runInContext(read('bot/webapp/lesson_voice.js'), box);
const V = box.LessonVoice, Core = box.VipLessonCore;
let passed = 0, failed = 0;
const check = (ok, msg, detail) => { if (ok) passed++; else failed++; console.log((ok ? '  ✓ ' : '  ✗ ') + msg + (ok || detail === undefined ? '' : '  → ' + JSON.stringify(detail))); };
const script = await V.buildScript(CAFE, 'vi', 'es-MX');
function rng(seed) { let x = seed >>> 0; return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296); }

function talk(s, o = {}) {
  const R = rng(o.seed || 7), words = [], truth = {}; let t = 250;
  s.segments.forEach((seg) => {
    const ws = seg.text.split(' '), from = t;
    ws.forEach((w, i) => {
      const len = Math.round((110 + w.length * 45) * (0.85 + R() * 0.3));
      words.push({ word: w, start_ms: t + Math.round((R() - 0.5) * (o.jitter || 0)), end_ms: t + len + Math.round((R() - 0.5) * (o.jitter || 0)), speaker: o.speakers ? seg.channel : '', seg: seg.id });
      t += len + (i < ws.length - 1 ? 25 + Math.round(R() * 30) : 0);
    });
    truth[seg.id] = [from, t]; t += o.gap === undefined ? 350 + Math.round(R() * 400) : o.gap;
  });
  return { words, truth, duration: t + 200 };
}
const ordered = (t) => { let last = 0; return t.segments.filter((s) => s.verified).every((s) => { const ok = s.startMs >= last && s.endMs > s.startMs && s.endMs <= t.durationMs; last = s.endMs; return ok; }); };
const names = (t) => t.segments.filter((s) => !s.verified).map((s) => s.id + ':' + s.why);
const crossed = (t, truth) => t.segments.filter((s) => s.verified && Object.entries(truth).some(([id, [a, b]]) => id !== s.id && Math.min(b, s.endMs) - Math.max(a, s.startMs) > 40)).map((s) => s.id);

let d = talk(script), t = V.align(script, d.words, d.duration);
check(t.state === 'ok' && t.segments.length === 12 && ordered(t) && !crossed(t, d.truth).length, 'nhận đủ: 12 đoạn có mốc, đúng thứ tự, không đè nhau', names(t));
check(t.segments.every((s) => s.startMs <= d.truth[s.id][0] && s.endMs >= d.truth[s.id][1]), 'không cắt mất đầu hay cuối câu');
const errors = [];
for (let seed = 1; seed <= 60; seed++) { const x = talk(script, { seed, jitter: 80 }), a = V.align(script, x.words, x.duration); a.segments.forEach((s) => { if (s.verified) errors.push(Math.abs(s.startMs - x.truth[s.id][0]), Math.abs(s.endMs - x.truth[s.id][1])); }); if (crossed(a, x.truth).length) errors.push(9999); }
errors.sort((a, b) => a - b);
const p95 = errors[Math.floor(errors.length * 0.95)];
check(p95 <= 200 && errors.at(-1) < 9999, `lời nói mô phỏng, mốc nhận dạng lệch ±40 ms: p95 = ${p95} ms, không câu nào lấn sang câu khác (chưa phải số đo trên giọng thật)`, [p95, errors.at(-1)]);

const without = (id) => { const x = talk(script); return [x, V.align(script, x.words.filter((w) => w.seg !== id), x.duration)]; };
[d, t] = without('s2-l3');
check(names(t).join() === 's2-l3:missing' && t.state === 'partial' && !crossed(t, d.truth).length, 'mất một đoạn: chỉ đoạn đó không có mốc, đoạn khác giữ đúng', names(t));
const twin = JSON.parse(JSON.stringify(CAFE)); ['s1-l2', 's2-l2', 's3-l2'].forEach((id) => { twin.segments.find((s) => s.id === id).text = '¿Algo más?'; });
const twinScript = await V.buildScript(twin, 'vi', 'es-MX'); d = talk(twinScript); t = V.align(twinScript, d.words, d.duration);
check(t.state === 'ok' && !crossed(t, d.truth).length, 'ba câu giống hệt nhau vẫn về đúng chỗ', names(t));
t = V.align(twinScript, d.words.filter((w) => w.seg !== 's2-l2'), d.duration);
check(!t.segments.find((s) => s.id === 's2-l2').verified && !crossed(t, d.truth).length, 'thiếu câu lặp ở giữa: không mượn mốc của câu giống nó', names(t));
d = talk(script);
const swap = d.words.slice(); const ix = (id) => swap.map((w, i) => (w.seg === id ? i : -1)).filter((i) => i >= 0);
const A = ix('s1-l2'), B = ix('s1-l3'), textA = A.map((i) => swap[i].word), textB = B.map((i) => swap[i].word);
const jumbled = swap.map((w) => ({ ...w })); [...A, ...B].forEach((i, k) => { jumbled[i].word = [...textB, ...textA][k] || '…'; });
t = V.align(script, jumbled, d.duration);
check(names(t).length >= 1 && ordered(t), 'người đọc đảo câu: câu bị đảo không được xác nhận', names(t));
t = V.align(script, d.words, d.duration * 0.6);
check(ordered(t) && t.segments.every((s) => !s.verified || s.endMs <= d.duration * 0.6) && t.state === 'partial', 'mốc vượt thời lượng tệp bị loại', names(t));
d = talk(script, { speakers: true });
t = V.align(script, d.words, d.duration);
const mixed = V.align(script, d.words.map((w) => (w.seg === 's1-l3' ? { ...w, speaker: 'F' } : w)), d.duration);
check(t.state === 'ok' && names(mixed).join() === 's1-l3:voice', 'sai giọng ở một câu: chặn riêng câu đó', names(mixed));
t = V.align(script, [], 5000);
check(t.state === 'failed' && t.segments.every((s) => s.startMs === null), 'không nhận được gì: không tự chia đều thời gian');
d = talk(script, { gap: 0 }); t = V.align(script, d.words, d.duration);
check(ordered(t) && !crossed(t, d.truth).length, 'không có khoảng lặng: vẫn không đè câu', names(t));
const digits = JSON.parse(JSON.stringify(CAFE)); d = talk(script); t = V.align(script, d.words.map((w) => (/ochenta/.test(w.word) ? { ...w, word: '80' } : w)), d.duration);
check(t.state === 'ok', 'số nhận dạng thành chữ số vẫn khớp', names(t));
check(V.validTimeline(t, script, d.duration) && !V.validTimeline(t, twinScript, d.duration) && !V.validTimeline({ ...t, version: 0 }, script, d.duration) && !V.validTimeline(t, script, 1000), 'mốc cũ hoặc của bài khác không được dùng');

function wav(ms) { const n = Math.round(24 * ms), b = new Uint8Array(44 + n * 2), v = new DataView(b.buffer); const w = (o, s) => [...s].forEach((c, i) => { b[o + i] = c.charCodeAt(0); }); w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 24000, true); v.setUint32(28, 48000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true); for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.sin(i / 9) * 8000), true); return b; }
function bench(o = {}) {
  const recs = {}, calls = { tts: [], listen: 0 }, said = talk(script);
  const json = (status, body, headers) => ({ ok: status < 300, status, headers: { get: (k) => (headers || {})[k.toLowerCase()] || null }, json: async () => body });
  const fetchFn = async (url, init) => {
    if (/:generateContent$/.test(url)) { calls.tts.push(JSON.parse(init.body)); if (o.tts) return o.tts(calls.tts.length, init); return json(200, { candidates: [{ finishReason: 'STOP', content: { parts: [{ inlineData: { mimeType: 'audio/wav', data: Buffer.from(wav(said.duration)).toString('base64') } }] } }] }); }
    if (/upload\/v1beta\/files$/.test(url)) return json(200, {}, { 'x-goog-upload-url': 'https://upload.test/u' });
    if (url === 'https://upload.test/u') return json(200, { file: { name: 'files/a', uri: 'https://x/files/a', state: 'ACTIVE' } });
    if (/interactions$/.test(url)) { calls.listen++; calls.codes = JSON.parse(init.body).generation_config.transcription_config.language_codes; if (o.listen) return o.listen(calls.listen); return json(200, { id: 'i', status: 'completed', steps: [{ content: [{ type: 'text', text: '', annotations: said.words.map((w) => ({ type: 'word_info', text: w.word, start_offset: w.start_ms / 1000 + 's', end_offset: w.end_ms / 1000 + 's' })) }] }] }); }
    return json(200, {});
  };
  const gemini = Core.createGemini({ fetch: fetchFn, getKeys: () => ['AIzaKEY_ONE_00000000000'], ttsModels: ['gemini-3.8-flash-tts'], sleep: async () => {}, reportModel() {}, reportNoFree() {} });
  return { recs, calls, tools: { gemini, sleep: async () => {}, store: { get: async (id) => recs[id] || null, patch: async (id, c) => (recs[id] = Object.assign(recs[id] || { jobId: id }, c)) } } };
}
const failJson = (status, message) => ({ ok: false, status, headers: { get: () => null }, json: async () => ({ error: { message } }) });
const ID = V.recordId(CAFE, script);
let b = bench(); await V.speak(b.tools, CAFE, script); const first = b.recs[ID]; const line = await V.time(b.tools, CAFE, script);
check(b.calls.tts.length === 1 && Object.keys(b.recs).length === 1 && first.audioBlob.size > 1000 && line.state === 'ok', 'cả bài: đúng 1 yêu cầu tạo giọng, 1 tệp, mốc đầy đủ', [b.calls.tts.length, line.state]);
const body = b.calls.tts[0], cfg = body.generationConfig.speechConfig.multiSpeakerVoiceConfig.speakerVoiceConfigs;
check(body.contents[0].parts.length === 12 && cfg.length === 2 && new Set(cfg.map((x) => x.voiceConfig.prebuiltVoiceConfig.voiceName)).size === 2 && body.contents[0].parts.every((p, i) => p.text === script.segments[i].text), 'yêu cầu có đủ 12 đoạn đúng thứ tự và đúng 2 giọng');
check(Object.keys(first.voiceOf).length === 7 && new Set(Object.values(first.voiceOf)).size === 2 && first.voiceOf.b !== first.voiceOf.a && first.voiceOf.a === first.voiceOf.guide, 'bảng nhân vật → giọng cố định, người dẫn dùng chung kênh', first.voiceOf);
check(b.calls.codes.join() === 'vi-VN,es-MX', 'nhận giọng theo đúng hai ngôn ngữ của bài', b.calls.codes);
await V.time(b.tools, CAFE, script);
check(b.calls.tts.length === 1 && b.calls.listen === 2, 'tìm lại mốc: dùng tệp đã có, không tạo giọng lần nữa');
const pair = { ...first.voices }; first.scriptHash = 'old'; await V.speak(b.tools, CAFE, script);
check(JSON.stringify(b.recs[ID].voices) === JSON.stringify(pair), 'tạo lại vẫn giữ cặp giọng đã chọn');
b = bench({ listen: () => failJson(500, 'x') }); await V.speak(b.tools, CAFE, script); let e = null; try { await V.time(b.tools, CAFE, script); } catch (x) { e = x; }
check(e && b.recs[ID].audioBlob && b.recs[ID].timeline === null && b.calls.tts.length === 1, 'nhận giọng lỗi: tệp vẫn được giữ');
b = bench({ tts: (n, init) => new Promise((_, bad) => bad(new Error('socket'))) }); e = null; try { await V.speak(b.tools, CAFE, script); } catch (x) { e = x; }
check(e && b.calls.tts.length === 1 && b.recs[ID].sentAt > 0 && !b.recs[ID].audioBlob, 'mất mạng lúc tạo giọng: không tự gửi lại, nhớ là chưa rõ kết quả');
b = bench({ tts: () => failJson(500, 'boom') }); e = null; try { await V.speak(b.tools, CAFE, script); } catch (x) { e = x; }
check(e && b.calls.tts.length === 1 && b.recs[ID].sentAt === 0, 'máy chủ từ chối: đúng 1 yêu cầu');
const broken = JSON.parse(JSON.stringify(CAFE)); broken.segments[2].characterId = 'zz'; b = bench(); e = null;
try { await V.speak(b.tools, broken, await V.buildScript(broken, 'vi', 'es-MX')); } catch (x) { e = x; }
check(e && e.kind === 'bad_script' && b.calls.tts.length === 0, 'thiếu người nói: chặn trước khi tốn lượt');
const picks = new Set(); for (let i = 0; i < 40; i++) { const p = Core.selectVoicePair({ male: ['Puck', 'Lạ'], female: ['Kore', 'Leda'] }); picks.add(p.male + p.female); }
check([...picks].sort().join() === 'PuckKore,PuckLeda', 'chỉ chọn giọng có trong danh mục đã xác minh, một nam một nữ', [...picks]);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
