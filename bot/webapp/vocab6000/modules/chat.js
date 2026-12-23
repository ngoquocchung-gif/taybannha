import { Vocab } from './vocabulary.js';
import { L10n } from './l10n.js';
import { Store } from './storage.js';
import { Pron } from './pronunciation.js';
import { h, clear, toast, Lx, errText } from './util.js';
import { recognize } from './audio.js';

export const MODES = Lx.map([['beginner', '@@v6.chat.beginner'], ['daily', '@@v6.chat.daily'], ['travel', '@@v6.chat.travel'], ['restaurant', '@@v6.chat.restaurant'], ['shopping', '@@v6.chat.shopping'],
  ['workplace', '@@v6.chat.workplace'], ['business', '@@v6.chat.business'], ['free', '@@v6.chat.free'], ['interview', '@@v6.chat.interview'], ['roleplay', '@@v6.chat.role_play']]);

function reportView(r) {
  const chips = (arr, fn) => h('div', { class: 'row' }, ...arr.map(fn));
  return h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', {}, Lx('v6.chat.bao_cao_hoi_thoai')),
    h('p', {}, Lx('v6.chat.so_luot_noi_cua_ban', { turns: r.turns })),
    h('h4', {}, Lx('v6.chat.tu_vung_da_dung', { vocab_used: r.vocab_used.length })), r.vocab_used.length ? chips(r.vocab_used, (w) => h('span', { class: 'chip', style: { background: 'var(--ok)', color: '#fff' } }, w.word)) : h('p', { class: 'muted small' }, Lx('v6.chat.chua_dung_tu_muc_tieu_nao')),
    h('h4', {}, Lx('v6.chat.tu_nen_dung_them')), chips(r.vocab_to_use, (w) => h('a', { class: 'chip', href: `#/examples?w=${w.word_id}` }, `${w.word} · `, L10n.gloss(Vocab.byId.get(w.word_id)))),
    r.novel_words.length ? h('p', { class: 'small' }, Lx('v6.chat.ban_tu_dung_dung_tu_khac', { novel_words: r.novel_words.length })) : null,
    h('h4', {}, Lx('v6.chat.loi_ngu_phap_cau_truc', { grammar_errors: r.grammar_errors.length })), r.grammar_errors.length ? h('ul', { class: 'small' }, ...r.grammar_errors.map((e) => h('li', {}, h('s', {}, e.wrong), ' → ', h('b', {}, e.right), e.explain_vi ? ` — ${e.explain_vi}` : ''))) : h('p', { class: 'muted small' }, Lx('v6.chat.khong_co')),
    h('h4', {}, Lx('v6.chat.loi_dung_tu', { word_errors: r.word_errors.length })), r.word_errors.length ? h('ul', { class: 'small' }, ...r.word_errors.map((e) => h('li', {}, h('s', {}, e.wrong), ' → ', h('b', {}, e.right), e.explain_vi ? ` — ${e.explain_vi}` : ''))) : h('p', { class: 'muted small' }, Lx('v6.chat.khong_co')),
    r.rating ? h('div', {}, h('h4', {}, Lx('v6.chat.danh_gia_ai')), h('p', {}, Lx('v6.chat.do_tu_nhien_kha_nang_truyen', { v: '★'.repeat(r.rating.naturalness), v2: '☆'.repeat(5 - r.rating.naturalness), v3: '★'.repeat(r.rating.communication), v4: '☆'.repeat(5 - r.rating.communication) })),
      h('p', { class: 'small' }, r.rating.summary_vi), r.rating.tips_vi.length ? h('ul', { class: 'small' }, ...r.rating.tips_vi.map((t) => h('li', {}, t))) : null,
      r.rating.better_phrases.length ? h('div', { class: 'small' }, Lx('v6.chat.mau_cau_nen_dung'), ...r.rating.better_phrases.map((p) => h('span', { class: 'chip' }, p, ' ', h('button', { class: 'btn sm', onclick: () => Pron.speak(p) }, '🔊')))) : null)
      : h('p', { class: 'tiny muted' }, r.rating_note_vi),
    h('h4', {}, Lx('v6.chat.bai_luyen_tiep_theo')), h('div', { class: 'row' }, ...r.next_practice.map((x) => x.type === 'errors' ? h('a', { class: 'btn sm', href: '#/errors' }, Lx('v6.chat.sua_loi_vua_mac')) : h('a', { class: 'btn sm', href: `#/examples?w=${x.word_id}` }, Lx('v6.chat.dat_cau_voi', { word: Vocab.byId.get(x.word_id)?.word })))));
}

export async function renderChat(view, params = {}, go) {
  if (!(Store.mode === 'server' && Store.ai)) {
    clear(view).append(h('div', { class: 'card' }, h('h2', {}, Lx('v6.chat.ai_conversation_partner')),
      h('p', {}, Store.mode === 'server' ? Lx('v6.chat.may_chu_chua_bat_ai_hoi') : Lx('v6.chat.hoi_thoai_ai_can_bat_dong')),
      h('p', { class: 'small muted' }, Lx('v6.chat.trong_luc_cho_ban_co_the')),
      h('a', { class: 'btn pri', href: '#/communication' }, Lx('v6.chat.hoi_thoai_theo_kich_ban'))));
    return;
  }
  const mode = params.mode || 'daily';
  const guided = params.guided !== '0';
  let sess = null, busy = false;
  const log = h('div', { class: 'dlg chat-log' });
  const ta = h('textarea', { rows: 2, style: { width: '100%' }, placeholder: Lx('v6.chat.tra_loi_bang_tieng_anh_go') });
  const targets = h('div', { class: 'row' });
  const sug = h('div', { class: 'row' });
  const levelChip = h('span', { class: 'chip' }, '');
  const add = (role, text, extra = {}) => {
    const line = h('div', { class: `line ${role === 'user' ? 'me' : ''}` }, h('b', {}, role === 'user' ? Lx('v6.chat.ban') : Lx('v6.chat.partner')), text,
      role === 'ai' ? h('button', { class: 'btn sm', style: { marginLeft: '6px' }, onclick: () => Pron.speak(text) }, '🔊') : null);
    log.append(line);
    if (extra.corrections && extra.corrections.length) log.append(h('div', { class: 'card fbk bad small' }, h('b', {}, Lx('v6.chat.sua_loi')), ...extra.corrections.map((c) => h('div', {}, h('s', {}, c.wrong), ' → ', h('b', {}, c.right), c.explain_vi ? ` (${c.explain_vi})` : '')), extra.retry ? h('div', {}, Lx('v6.chat.hay_thu_noi_lai_cau_cua')) : null));
    if (extra.hint_vi) log.append(h('div', { class: 'card small' }, `💡 ${extra.hint_vi}`));
    if (extra.used && extra.used.length) log.append(h('div', { class: 'tiny', style: { color: 'var(--ok)' } }, Lx('v6.chat.dung_dung_tu_muc_tieu', { used: extra.used.map((u) => u.word).join(', ') })));
    log.scrollTop = log.scrollHeight;
    if (role === 'ai') Pron.speak(text);
  };
  const start = async () => {
    try {
      const d = await Store.api('/api/v6/s/chat/start', { method: 'POST', body: JSON.stringify({ mode, guided }) });
      sess = d.session;
      await L10n.ensure({ words: sess.targets.map((t) => t.word_id) });
      clear(targets).append(h('span', { class: 'tiny muted' }, Lx('v6.chat.tu_nen_dung')), ...sess.targets.map((t) => h('span', { class: 'chip', title: L10n.meaning(Vocab.byId.get(t.word_id)) }, t.word)));
      levelChip.textContent = Lx('v6.chat.trinh_do', { level: sess.level });
      add('ai', sess.reply);
    } catch (e) { toast(errText(e)); }
  };
  const send = async (text) => {
    text = (text || ta.value).trim();
    if (!text || busy || !sess) return;
    busy = true; ta.value = ''; add('user', text);
    const wait = h('div', { class: 'tiny muted' }, Lx('v6.chat.partner_dang_tra_loi')); log.append(wait);
    try {
      const d = await Store.api('/api/v6/s/chat/turn', { method: 'POST', body: JSON.stringify({ id: sess.id, text }) });
      wait.remove();
      const t = d.turn;
      add('ai', t.reply, t);
      levelChip.textContent = Lx('v6.chat.trinh_do', { level: t.level });
      clear(sug).append(...(t.suggestions || []).map((s) => h('button', { class: 'chip', onclick: () => { ta.value = s; ta.focus(); } }, s)));
      for (const u of t.used || []) Store.state.events.push({ ts: Date.now() / 1000, word_id: u.word_id, activity: 'chat_use', correct: 1, rt_ms: null, confidence: null, hint: 0, self: 0, interval_before: Store.rec(u.word_id)?.interval_days ?? null });
      if ((t.corrections || []).length) Store.refreshErrors();
    } catch (e) { wait.remove(); toast(errText(e)); }
    busy = false;
  };
  const end = async () => {
    if (!sess) return;
    try {
      const d = await Store.api('/api/v6/s/chat/end', { method: 'POST', body: JSON.stringify({ id: sess.id }) });
      Store.state.chats.done = (Store.state.chats.done || 0) + 1;
      view.append(reportView(d.report));
      endBtn.disabled = true; ta.disabled = true;
    } catch (e) { toast(errText(e)); }
  };
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
  const mic = h('button', { class: 'btn', onclick: async () => { try { const a = await recognize(Store.state.settings.accent === 'uk' ? 'en-GB' : 'en-US'); if (a[0]) send(a[0]); } catch (e) { toast(Lx('v6.chat.hay_go_cau', { message: errText(e) })); } } }, '🎙️');
  const endBtn = h('button', { class: 'btn', onclick: end }, Lx('v6.chat.ket_thuc_xem_bao_cao'));
  Store.state.chats.started = (Store.state.chats.started || 0) + 1;
  clear(view).append(h('div', { class: 'card' }, h('h2', {}, Lx('v6.chat.ai_conversation_partner')),
    h('div', { class: 'tabs' }, ...MODES.map(([k, l]) => h('button', { class: k === mode ? 'on' : '', onclick: () => go(`#/chat?mode=${k}&guided=${guided ? 1 : 0}`) }, l))),
    h('div', { class: 'row' }, h('button', { class: `btn sm ${guided ? 'pri' : ''}`, onclick: () => go(`#/chat?mode=${mode}&guided=1`) }, Lx('v6.chat.guided_co_goi_y')), h('button', { class: `btn sm ${!guided ? 'pri' : ''}`, onclick: () => go(`#/chat?mode=${mode}&guided=0`) }, Lx('v6.chat.free_speaking')), levelChip),
    h('p', { class: 'tiny muted' }, Lx('v6.chat.ai_dong_vai_nguoi_doi_thoai')), targets),
    h('div', { class: 'card', style: { marginTop: '10px' } }, log, sug, h('div', { class: 'row', style: { marginTop: '8px' } }, ta), h('div', { class: 'row' }, h('button', { class: 'btn pri', onclick: () => send() }, Lx('v6.chat.gui')), mic, h('button', { class: 'btn', onclick: () => send('?') }, Lx('v6.chat.goi_y')), endBtn)));
  start();
}
