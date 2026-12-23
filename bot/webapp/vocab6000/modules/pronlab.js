import { Vocab } from './vocabulary.js';
import { L10n } from './l10n.js';
import { Store } from './storage.js';
import { Pron } from './pronunciation.js';
import { h, clear, sample, toast, Lx, errText } from './util.js';
import { WavRecorder, playBlob, blobToBase64, recognize, matchRatio, recordingSupported } from './audio.js';

const TABS = Lx.map([['ipa', 'IPA'], ['pairs', 'Minimal pairs'], ['stress', '@@v6.pronlab.trong_am_tu'], ['sentence', '@@v6.pronlab.trong_am_cau'], ['connected', '@@v6.pronlab.connected_speech'], ['linking', '@@v6.pronlab.noi_am'],
  ['weak', '@@v6.pronlab.weak_forms'], ['intonation', '@@v6.pronlab.ngu_dieu'], ['ukus', '@@v6.pronlab.anh_my'], ['shadow', '@@v6.plisten.shadowing'], ['say', '@@v6.pronlab.ghi_am_danh_gia']]);
const FUNCTION = new Set('a an the and but or so to of for from at in on by with as than that this these those is am are was were be been being have has had do does did can could will would shall should may might must i you he she it we they me him her us them my your his its our their not no if then there here what who'.split(' '));
const VOWEL_START = /^[aeiouɪʊəɒɔɑɜæʌɚɝ]/;
const NOTE = () => Lx('v6.pronlab.am_thanh_mau_dung_giong_doc');

const ipaOf = (word, accent) => { const w = Vocab.index.find((x) => x.word.toLowerCase() === word.toLowerCase()); return w ? (w.ipa || '') : ''; };
const strip = (s) => String(s || '').replace(/[\/ˈˌ]/g, '');

export function linkingMarks(sentence) {
  const toks = sentence.split(/\s+/).filter(Boolean);
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    const a = toks[i].replace(/[^A-Za-z']/g, ''), b = (toks[i + 1] || '').replace(/[^A-Za-z']/g, '');
    let kind = null;
    if (b && !/[,.!?;:]$/.test(toks[i])) {
      const ia = strip(ipaOf(a)), ib = strip(ipaOf(b));
      if (ia && ib) {
        const endV = /[aeiouɪʊəɒɔɑɜæʌɚɝːi]$/.test(ia), startV = VOWEL_START.test(ib);
        if (!endV && startV) kind = 'cv';
        else if (endV && startV) kind = /(iː|ɪ|eɪ|aɪ|ɔɪ|i)$/.test(ia) ? 'vj' : (/(uː|ʊ|əʊ|oʊ|aʊ)$/.test(ia) ? 'vw' : (/r(e)?$/i.test(a) ? 'r' : null));
        else if (!endV && !startV && ia.slice(-1) === ib[0]) kind = 'cc';
      }
    }
    out.push({ token: toks[i], link: kind });
  }
  return out;
}

export function intonationType(s) {
  const t = s.trim();
  if (/,\s*(isn't|aren't|don't|doesn't|didn't|won't|can't|haven't|hasn't|wasn't|weren't|is|are|do|does)\s+\w+\?$/i.test(t)) return 'tag';
  if (/\?$/.test(t)) return /^(what|where|when|why|how|who|which|whose)\b/i.test(t) ? 'wh' : 'yesno';
  if ((t.match(/,/g) || []).length >= 1 && /\band\b|\bor\b/i.test(t)) return 'list';
  return 'statement';
}

export function stressedWords(sentence) {
  return sentence.split(/\s+/).filter(Boolean).map((tok) => { const w = tok.replace(/[^A-Za-z']/g, '').toLowerCase(); return { token: tok, stressed: !!w && !FUNCTION.has(w) && !/n't$/.test(w) ? true : /n't$/.test(w) }; });
}

async function sentences(n = 40) {
  const ids = Object.values(Store.state.progress).filter((r) => r.reviews).map((r) => r.word_id);
  const pool = ids.length >= 10 ? ids : Vocab.index.slice(0, 300).map((w) => w.id);
  const words = await Vocab.words(sample(pool, Math.min(80, pool.length)));
  return words.filter((w) => w.example_en && w.example_en.split(' ').length >= 4).slice(0, n).map((w) => ({ en: w.example_en, word: w, word_id: w.id }));
}

export async function renderPronLab(view, params = {}, go) {
  const tab = params.tab || 'ipa';
  const pron = await Vocab.smart('pron');
  const L = pron.lessons;
  const accent = Store.state.settings.accent || 'us';
  const body = h('div', { class: 'card', style: { marginTop: '12px' } });
  clear(view).append(h('div', { class: 'card' }, h('h2', {}, Lx('v6.pronlab.pronunciation_lab')), h('p', { class: 'tiny muted' }, NOTE()),
    h('div', { class: 'tabs' }, ...TABS.map(([k, l]) => h('button', { class: tab === k ? 'on' : '', onclick: () => go(`#/pronlab?tab=${k}`) }, l)))), body);
  const speakBtn = (text, opts = {}) => h('button', { class: 'btn sm', onclick: () => Pron.speak(text, opts) }, opts.label || '🔊');

  if (tab === 'ipa') {
    const detail = h('div', { class: 'small', style: { marginTop: '10px' } }, Lx('v6.pronlab.chon_mot_am_de_xem_cach'));
    const hard = (p) => (L10n.isSource ? p.hard_for_vi : L10n.sounds.has(p.symbol));
    const grid = (type) => h('div', { class: 'row' }, ...pron.inventory.filter((p) => p.type === type).map((p) => h('button', { class: `btn sm ${hard(p) ? 'warn' : ''}`, title: L10n.note(p.hint_vi), onclick: async () => {
      const ids = (accent === 'uk' ? p.uk : p.us).length ? (accent === 'uk' ? p.uk : p.us) : (p.uk.length ? p.uk : p.us);
      const ws = ids.map((id) => Vocab.byId.get(id));
      clear(detail).append(h('h3', {}, `/${p.symbol}/`), h('p', {}, L10n.noteNode(p.hint_vi)), h('div', { class: 'list' }, ...ws.map((w) => h('div', { class: 'item' }, h('b', {}, w.word), h('span', { class: 'muted grow' }, w.ipa), speakBtn(w.word), speakBtn(w.word, { rate: 0.7, label: '🐢' })))),
        h('p', { class: 'tiny muted' }, Lx('v6.pronlab.trinh_duyet_khong_doc_rieng_le')));
    } }, `/${p.symbol}/`)));
    body.append(h('h3', {}, Lx('v6.pronlab.nguyen_am')), grid('vowel'), h('h3', { style: { marginTop: '10px' } }, Lx('v6.pronlab.phu_am')), grid('consonant'), pron.inventory.some(hard) ? h('p', { class: 'tiny muted' }, Lx('v6.pronlab.o_mau_cam_am_ma_nguoi')) : null, detail);
  } else if (tab === 'pairs') {
    const sets = pron.minimal_pairs.filter((m) => m.accent === accent);
    const pick = Number(params.i || 0);
    const set = sets[pick] || sets[0];
    const area = h('div');
    body.append(h('p', { class: 'small muted' }, Lx('v6.pronlab.cap_toi_thieu_hai_tu_chi')),
      h('div', { class: 'row' }, ...sets.slice(0, 30).map((m, i) => h('button', { class: `btn sm ${i === pick ? 'pri' : ''}`, onclick: () => go(`#/pronlab?tab=pairs&i=${i}`) }, `/${m.a}/–/${m.b}/`))), area);
    const pairs = set.pairs.map(([a, b]) => [Vocab.byId.get(a), Vocab.byId.get(b)]);
    area.append(h('h3', { style: { marginTop: '10px' } }, Lx('v6.pronlab.va', { a: set.a, b: set.b })), h('div', { class: 'list' }, ...pairs.map(([a, b]) => h('div', { class: 'item' }, h('b', {}, a.word), h('span', { class: 'muted' }, a.ipa), speakBtn(a.word), h('span', {}, '↔'), h('b', {}, b.word), h('span', { class: 'muted' }, b.ipa), speakBtn(b.word)))));
    const quiz = h('div', { class: 'card', style: { marginTop: '10px' } });
    area.append(quiz);
    let n = 0, ok = 0;
    const q = () => {
      if (n >= 8) { clear(quiz).append(h('b', {}, Lx('v6.pronlab.ket_qua_nghe_phan_biet_8', { ok })), ' ', h('button', { class: 'btn sm', onclick: () => { n = 0; ok = 0; q(); } }, Lx('v6.app.lam_lai'))); return; }
      const [a, b] = pairs[Math.floor(Math.random() * pairs.length)];
      const target = Math.random() < 0.5 ? a : b;
      const t0 = performance.now();
      clear(quiz).append(h('div', { class: 'tiny muted' }, Lx('v6.pronlab.cau_8_nghe_va_chon_tu', { num: n + 1 })), h('div', { class: 'row' }, speakBtn(target.word, { label: Lx('v6.listening.nghe') }), speakBtn(target.word, { rate: 0.7, label: '🐢' })),
        h('div', { class: 'row', style: { marginTop: '6px' } }, ...[a, b].map((o) => h('button', { class: 'btn', onclick: async (e) => {
          const good = o.id === target.id; if (good) ok++;
          e.currentTarget.classList.add(good ? 'ok' : 'bad');
          await Store.attempt([{ word_id: target.id, activity: 'minimal_pair', correct: good, rt_ms: performance.now() - t0, answer: o.word, expected: target.word }]);
          n++; setTimeout(q, 700);
        } }, o.word))));
      setTimeout(() => Pron.speak(target.word), 150);
    };
    q();
  } else if (tab === 'stress') {
    const ids = Object.keys(pron.stress).filter((id) => pron.stress[id][accent] || pron.stress[id].uk);
    const learned = ids.filter((id) => Store.rec(id)?.reviews);
    const pool = sample(learned.length >= 10 ? learned : ids.filter((id) => ['A1', 'A2', 'B1'].includes(Vocab.byId.get(id).cefr)), 10);
    let i = 0, ok = 0;
    const show = () => {
      if (i >= pool.length) { clear(body).append(h('h3', {}, Lx('v6.pronlab.ket_qua', { ok, pool: pool.length })), h('button', { class: 'btn', onclick: () => go(`#/pronlab?tab=stress&r=${Date.now()}`) }, Lx('v6.pronlab.lam_luot_moi'))); return; }
      const id = pool[i], w = Vocab.byId.get(id);
      const [syl, prim] = pron.stress[id][accent] || pron.stress[id].uk;
      const t0 = performance.now();
      clear(body).append(h('p', { class: 'small muted' }, Lx('v6.pronlab.trong_am_chinh_roi_vao_am')), h('div', { class: 'fc', style: { minHeight: '120px' } }, h('div', { class: 'big' }, w.word), speakBtn(w.word, { accent, label: Lx('v6.listening.nghe') })),
        h('div', { class: 'row' }, ...Array.from({ length: syl }, (_, k) => h('button', { class: 'btn', onclick: async (e) => {
          const good = k === prim; if (good) ok++;
          e.currentTarget.classList.add(good ? 'ok' : 'bad');
          await Store.attempt([{ word_id: id, activity: 'stress_pick', correct: good, rt_ms: performance.now() - t0, answer: String(k + 1), expected: String(prim + 1) }]);
          body.append(h('p', {}, Lx('v6.pronlab.am_tiet', { x: good ? '✅' : '❌', prim: prim + 1, syl, ipa: w.ipa })), h('button', { class: 'btn pri', onclick: () => { i++; show(); } }, Lx('v6.contrast.tiep')));
        } }, Lx('v6.pronlab.am_tiet_2', { k: k + 1 })))));
    };
    show();
  } else if (tab === 'sentence') {
    const ss = await sentences(12);
    await L10n.ensure({ words: ss.slice(0, 6).map((s) => s.word) });
    body.append(h('p', {}, L10n.noteNode(L.sentence_stress.intro_vi)), h('ul', { class: 'small' }, ...L.sentence_stress.rules_vi.map((r) => h('li', {}, L10n.noteNode(r)))));
    for (const s of ss.slice(0, 6)) {
      const marks = stressedWords(s.en);
      const line = h('p', { style: { fontSize: '17px' } }, ...marks.map((m) => [m.stressed ? h('b', { style: { color: 'var(--brand)', textTransform: 'uppercase' } }, m.token) : h('span', { class: 'muted' }, m.token), ' ']));
      body.append(h('div', { class: 'item', style: { display: 'block' } }, line, h('div', { class: 'row' }, speakBtn(s.en), speakBtn(s.en, { rate: 0.75, label: '🐢' }), h('span', { class: 'tiny muted' }, L10n.exampleTr(s.word)))));
    }
    body.append(h('p', { class: 'tiny muted' }, Lx('v6.pronlab.chu_in_hoa_la_tu_noi')));
  } else if (tab === 'weak') {
    const W = L.weak_forms;
    body.append(h('h3', {}, L10n.noteNode(W.title)), h('p', {}, L10n.noteNode(W.intro_vi)), h('p', { class: 'small' }, L10n.noteNode(W.rule_vi)),
      h('div', { class: 'list' }, ...W.items.map(([w, strong, weak, ex]) => h('div', { class: 'item' }, h('b', { style: { width: '60px' } }, w), h('span', {}, Lx('v6.pronlab.manh', { strong })), h('span', {}, Lx('v6.pronlab.nhe', { weak })), h('span', { class: 'grow small' }, ex), speakBtn(ex), speakBtn(ex, { rate: 0.75, label: '🐢' })))));
  } else if (tab === 'linking') {
    const ss = await sentences(20);
    const legend = Object.fromEntries(L.linking.rules.map((r) => [r.auto, r]));
    body.append(h('h3', {}, L10n.noteNode(L.linking.title)), h('p', {}, L10n.noteNode(L.linking.intro_vi)), h('div', { class: 'list' }, ...L.linking.rules.map((r) => h('div', { class: 'item' }, h('b', {}, L10n.noteNode(r.name)), h('span', { class: 'grow small' }, L10n.noteNode(r.vi)), h('code', {}, r.example)))),
      h('h3', { style: { marginTop: '10px' } }, Lx('v6.pronlab.cau_co_danh_dau_noi_am')));
    for (const s of ss.filter((x) => linkingMarks(x.en).some((m) => m.link)).slice(0, 8)) {
      const marks = linkingMarks(s.en);
      body.append(h('div', { class: 'item', style: { display: 'block' } }, h('p', { style: { fontSize: '17px' } }, ...marks.map((m) => [m.token, m.link ? h('span', { title: L10n.note(legend[m.link]?.name), style: { color: 'var(--brand)', fontWeight: 800 } }, ' ‿ ') : ' '])), h('div', { class: 'row' }, speakBtn(s.en), speakBtn(s.en, { rate: 0.75, label: '🐢' }))));
    }
    body.append(h('p', { class: 'tiny muted' }, Lx('v6.pronlab.dau_duoc_tinh_tu_phien_am')));
  } else if (tab === 'connected') {
    body.append(h('h3', {}, L10n.noteNode(L.connected_speech.title)), ...L.connected_speech.items.map((it) => h('div', { class: 'item', style: { display: 'block' } }, h('b', {}, L10n.noteNode(it.name)), h('p', { class: 'small' }, L10n.noteNode(it.vi)),
      h('div', { class: 'row' }, ...it.examples.map((ex) => h('span', { class: 'chip' }, ex, ' ', speakBtn(ex.split('→')[0].trim())))))));
  } else if (tab === 'intonation') {
    const dl = (await Vocab.dialogues(Vocab.topics.topics[Math.floor(Math.random() * 30)].id)).flatMap((d) => d.lines.map((l) => l.en)).slice(0, 30);
    const ARROW = { statement: '↘', wh: '↘', yesno: '↗', list: '↗ … ↘', tag: '↘ / ↗' };
    body.append(h('h3', {}, L10n.noteNode(L.intonation.title)), ...L.intonation.patterns.map((p) => h('div', { class: 'item', style: { display: 'block' } }, h('b', {}, L10n.noteNode(p.name)), h('p', { class: 'small' }, L10n.noteNode(p.vi)), h('div', { class: 'row' }, ...p.examples.map((ex) => h('span', { class: 'chip' }, ex, ' ', speakBtn(ex.replace(/[↘↗]/g, ''))))))),
      h('h3', { style: { marginTop: '10px' } }, Lx('v6.pronlab.luyen_voi_cau_trong_hoi_thoai')),
      ...dl.slice(0, 10).map((s) => h('div', { class: 'item' }, h('span', { class: 'chip' }, ARROW[intonationType(s)]), h('span', { class: 'grow' }, s), speakBtn(s))));
  } else if (tab === 'ukus') {
    const cats = L.ukus.categories;
    const byCat = {};
    for (const [id, cs] of Object.entries(pron.ukus)) for (const c of cs) (byCat[c] = byCat[c] || []).push(id);
    await L10n.ensure({ notes: Object.values(cats).map((c) => c.name) });
    body.append(h('h3', {}, L10n.noteNode(L.ukus.title)));
    for (const [k, c] of Object.entries(cats)) {
      const ids = (byCat[k] || []).filter((id) => ['A1', 'A2', 'B1'].includes(Vocab.byId.get(id).cefr)).slice(0, 6);
      const ws = await Vocab.words(ids);
      body.append(h('div', { class: 'item', style: { display: 'block' } }, h('b', {}, Lx('v6.pronlab.tu', { name: L10n.note(c.name), byCat: (byCat[k] || []).length })), h('p', { class: 'small' }, L10n.noteNode(c.vi)),
        h('div', { class: 'list' }, ...ws.map((w) => h('div', { class: 'item' }, h('b', { style: { minWidth: '90px' } }, w.word), h('span', {}, `🇬🇧 ${w.ipa_uk}`), speakBtn(w.word, { accent: 'uk' }), h('span', {}, `🇺🇸 ${w.ipa_us}`), speakBtn(w.word, { accent: 'us' }))))));
    }
    body.append(h('p', { class: 'tiny muted' }, `${Pron.label('uk')} · ${Pron.label('us')}`));
  } else if (tab === 'shadow' || tab === 'say') {
    await recordingTab(body, tab, params, pron, L);
  }
}

async function recordingTab(body, tab, params, pron, L) {
  const accent = Store.state.settings.accent || 'us';
  let target, wordId = null;
  if (tab === 'say') {
    const w = params.w && Vocab.byId.has(params.w) ? await Vocab.word(params.w) : (await Vocab.words(sample(Object.values(Store.state.progress).filter((r) => r.reviews).map((r) => r.word_id).concat(Vocab.index.slice(0, 50).map((x) => x.id)), 1)))[0];
    target = w.word; wordId = w.id;
    body.append(h('h3', {}, Lx('v6.pronlab.ghi_am_tu_va_danh_gia')), h('div', { class: 'row' }, h('b', { style: { fontSize: '26px' } }, w.word), h('span', { class: 'muted' }, accent === 'uk' ? w.ipa_uk : w.ipa_us)));
  } else {
    const ss = await sentences(10);
    const s = ss[Number(params.i || 0) % Math.max(1, ss.length)] || { en: 'Nice to meet you.', vi: Lx('v6.pronlab.rat_vui_duoc_gap_ban') };
    target = s.en; wordId = s.word_id || null;
    if (s.word) await L10n.ensure({ words: [s.word] });
    body.append(h('h3', {}, L10n.noteNode(L.shadowing.title)), h('ol', { class: 'small' }, ...L.shadowing.steps_vi.map((x) => h('li', {}, L10n.noteNode(x)))), h('p', { style: { fontSize: '18px' } }, s.en), h('p', { class: 'small muted' }, s.word ? L10n.exampleTr(s.word) : s.vi),
      h('a', { class: 'btn sm', href: `#/pronlab?tab=shadow&i=${Number(params.i || 0) + 1}` }, Lx('v6.pronlab.cau_khac')));
  }
  const status = h('div', { class: 'small' });
  const result = h('div');
  const rec = new WavRecorder();
  let blob = null;
  const recBtn = h('button', { class: 'btn pri', onclick: async () => {
    if (rec.ctx) { blob = await rec.stop(); recBtn.textContent = Lx('v6.pronlab.ghi_am_lai'); status.textContent = Lx('v6.pronlab.da_ghi_giay', { seconds: rec.seconds.toFixed(1) }); tools.hidden = false; return; }
    try { await rec.start((b) => { blob = b; recBtn.textContent = Lx('v6.pronlab.ghi_am_lai'); status.textContent = Lx('v6.pronlab.da_dung_tu_dong_sau_15'); tools.hidden = false; }); recBtn.textContent = Lx('v6.listening.dung'); status.replaceChildren(h('span', { class: 'rec' }), Lx('v6.pronlab.dang_ghi_toi_da_15_giay')); }
    catch (e) { toast(Lx('v6.pronlab.khong_ghi_am_duoc', { message: errText(e) })); }
  } }, Lx('v6.pronlab.ghi_am'));
  const aiBtn = h('button', { class: 'btn', onclick: async () => {
    if (!blob) return;
    aiBtn.disabled = true; aiBtn.textContent = Lx('v6.pronlab.ai_dang_nghe');
    try {
      const d = await Store.api('/api/v6/s/pron', { method: 'POST', body: JSON.stringify({ target, audio: await blobToBase64(blob), accent, word_id: wordId }) });
      const r = d.result;
      if (wordId) Store.state.events.push({ ts: Date.now() / 1000, word_id: wordId, activity: 'pron_say', correct: r.ok ? 1 : 0, rt_ms: null, confidence: null, hint: 0, self: 0, interval_before: Store.rec(wordId)?.interval_days ?? null });
      Store.refreshErrors();
      clear(result).append(h('div', { class: 'card', style: { marginTop: '8px' } }, h('b', {}, Lx('v6.pronlab.ai_nghe_duoc', { heard: r.heard || Lx('v6.pronlab.khong_ro') })), h('div', {}, Lx('v6.pronlab.ty_le_khop_noi_dung', { num: Math.round(r.match_ratio * 100) })),
        h('p', {}, ...r.words.map((x) => [h('span', { style: { color: x.heard ? 'var(--ok)' : 'var(--bad)', fontWeight: 700 } }, x.word), ' '])),
        r.issues.length ? h('ul', { class: 'small' }, ...r.issues.map((x) => h('li', {}, h('b', {}, x.target), `: ${x.issue_vi}`, x.tip_vi ? ` — ${x.tip_vi}` : ''))) : h('p', { class: 'small' }, Lx('v6.pronlab.ai_khong_phat_hien_loi_ro')),
        r.overall_vi ? h('p', { class: 'small' }, r.overall_vi) : null, h('p', { class: 'tiny muted' }, r.disclaimer_vi)));
    } catch (e) { clear(result).append(h('p', { class: 'small', style: { color: 'var(--bad)' } }, errText(e))); }
    aiBtn.disabled = false; aiBtn.textContent = Lx('v6.pronlab.ai_danh_gia_phat_am');
  } }, Lx('v6.pronlab.ai_danh_gia_phat_am'));
  const srBtn = h('button', { class: 'btn', onclick: async () => {
    srBtn.disabled = true; srBtn.textContent = Lx('v6.pronlab.hay_noi_ngay');
    try {
      const alts = await recognize(accent === 'uk' ? 'en-GB' : 'en-US');
      const best = alts.map((a) => ({ a, ...matchRatio(target, a) })).sort((x, y) => y.ratio - x.ratio)[0] || { a: '', ratio: 0, words: [] };
      const ok = best.ratio >= 0.9;
      if (wordId) await Store.attempt([{ word_id: wordId, activity: 'pron_say', correct: ok, answer: best.a, expected: target }]);
      clear(result).append(h('div', { class: 'card', style: { marginTop: '8px' } }, h('b', {}, Lx('v6.pronlab.trinh_duyet_nhan_ra', { a: best.a || Lx('v6.pronlab.khong_ro') })), h('div', {}, Lx('v6.pronlab.muc_khop_noi_dung', { num: Math.round(best.ratio * 100) })),
        h('p', {}, ...best.words.map((x) => [h('span', { style: { color: x.heard ? 'var(--ok)' : 'var(--bad)', fontWeight: 700 } }, x.word), ' '])),
        h('p', { class: 'tiny muted' }, Lx('v6.pronlab.day_la_nhan_dang_noi_dung'))));
    } catch (e) { toast(errText(e)); }
    srBtn.disabled = false; srBtn.textContent = Lx('v6.pronlab.nhan_dang_noi_dung_trinh_duyet');
  } }, Lx('v6.pronlab.nhan_dang_noi_dung_trinh_duyet'));
  const tools = h('div', { class: 'row', hidden: true }, h('button', { class: 'btn', onclick: () => blob && playBlob(blob) }, Lx('v6.pronlab.nghe_ban_ghi_cua_toi')), h('button', { class: 'btn', onclick: () => Pron.speak(target, { accent }) }, Lx('v6.pronlab.nghe_mau')),
    h('button', { class: 'btn', onclick: async () => { await Pron.speakAsync(target, { accent }); if (blob) playBlob(blob); } }, Lx('v6.pronlab.mau_roi_toi_toi')), Store.mode === 'server' && Store.ai ? aiBtn : null);
  body.append(h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => Pron.speak(target, { accent }) }, Lx('v6.pronlab.mau')), h('button', { class: 'btn', onclick: () => Pron.speak(target, { accent, rate: 0.75 }) }, '🐢 0.75x')),
    recordingSupported() ? h('div', { class: 'row', style: { marginTop: '8px' } }, recBtn, srBtn) : h('p', { class: 'small', style: { color: 'var(--bad)' } }, Lx('v6.pronlab.thiet_bi_trinh_duyet_khong_cho')), status, tools, result,
    Store.mode === 'server' && Store.ai ? null : h('p', { class: 'tiny muted' }, Lx('v6.pronlab.danh_gia_phat_am_bang_ai')));
}
