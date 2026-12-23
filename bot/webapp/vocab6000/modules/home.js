import { Vocab } from './vocabulary.js';
import { Store } from './storage.js';
import { counts, byTopic, streak, todaySession } from './statistics.js';
import { Pron } from './pronunciation.js';
import { h, clear, pct, bar, Lx } from './util.js';
import { L10n } from './l10n.js';

function ring(done, total) {
  const r = 36, c = 2 * Math.PI * r, p = total ? Math.min(1, done / total) : 1;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 84 84');
  svg.innerHTML = `<circle cx="42" cy="42" r="${r}" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="8"/>`
    + `<circle cx="42" cy="42" r="${r}" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}"/>`;
  return h('div', { class: 'ring' }, svg, h('div', { class: 'rv' }, h('div', {}, `${done}/${total}`, h('small', {}, Lx('v6.home.tu_moi')))));
}

export function wordRow(w, tag) {
  return h('a', { class: 'wordrow', href: `#/word/${w.id}` },
    h('div', { class: 'grow' }, h('div', { class: 'en' }, w.word), h('div', { class: 'vi' }, L10n.gloss(w))),
    tag || null,
    h('button', { class: 'say', 'aria-label': Lx('v6.home.nghe_tu', { word: w.word }), onclick: (e) => { e.preventDefault(); e.stopPropagation(); Pron.speak(w.word); } }, '🔊'));
}

export function topicRow(t, tp) {
  const p = tp ? tp[t.id] : { learned: 0 };
  return h('a', { class: 'topicrow', href: `#/topic/${t.id}` }, h('div', { class: 'ic' }, t.icon),
    h('div', { class: 'grow' }, h('div', { class: 'nm' }, `${t.num}. `, L10n.nameNode(t.name_vi, t.name_en)), h('div', { class: 'sub' }, Lx('v6.home.tu', { name_en: t.name_en, learned: p.learned, count_v: t.count || 200 })), bar(p.learned, t.count || 200)),
    h('div', { class: 'pc' }, `${pct(p.learned, t.count || 200)}%`));
}

const PRACTICE = Lx.map([
  ['🎧', '@@v6.app.nghe', '@@v6.home.nghe_tu_cau', '#/plisten'], ['🗣️', '@@v6.engine.noi', '@@v6.home.phat_am_noi_cau', '#/speaking'], ['📝', '@@v6.app.kiem_tra', '@@v6.home.trac_nghiem_nhanh', '#/quiz'],
  ['💬', '@@v6.app.giao_tiep', '@@v6.home.mau_cau_hoi_thoai', '#/communication'], ['🧠', '@@v6.app.tu_nho_lai', '@@v6.home.go_tu_da_hoc', '#/recall?src=mixed'], ['⚡', '@@v6.home.thu_thach', '@@v6.home.60_giay', '#/challenge'],
]);
export function practiceTiles(list = PRACTICE) {
  return h('div', { class: 'tiles' }, ...list.map(([ic, t, d, href]) => h('a', { class: 'tile', href }, h('div', { class: 'ti' }, ic), h('b', {}, t), d ? h('span', {}, d) : null)));
}

export async function renderHome(view) {
  const s = await todaySession();
  const c = counts(), tp = byTopic(), st = streak();
  const dueN = s.due.length, newN = s.fresh.length;
  const quota = Math.max(s.quota, s.learnedToday);
  const allDone = !dueN && !newN;
  const title = allDone ? Lx('v6.home.xong_bai_hom_nay') : (s.learnedToday ? Lx('v6.home.hoc_tiep_nao') : Lx('v6.home.san_sang_hoc_hom_nay'));
  const sub = allDone ? Lx('v6.home.luyen_them_de_nho_lau_hon') : [newN ? Lx('v6.home.tu_moi_2', { newN }) : null, dueN ? Lx('v6.home.tu_can_on', { dueN }) : null].filter(Boolean).join(' · ');
  const subBtn = (href, label, n) => h('a', { class: 'btn', href, 'aria-disabled': n ? null : 'true' }, label);

  const hero = h('section', { class: 'hero' },
    h('div', { class: 'hero-top' }, ring(s.learnedToday, quota),
      h('div', {}, h('div', { class: 'eyebrow' }, Lx('v6.home.ngay_300_muc_tieu_tu_ngay', { planDay: s.planDay, goal: s.goal })), h('h2', {}, title), h('p', {}, sub))),
    h('a', { class: 'btn go', href: allDone ? '#/recall?src=mixed' : '#/learn' }, allDone ? Lx('v6.home.luyen_them') : (s.learnedToday || dueN ? Lx('v6.home.tiep_tuc_hoc') : Lx('v6.home.bat_dau_hoc'))),
    h('div', { class: 'hero-sub' }, subBtn('#/learn?set=due', Lx('v6.home.on_tap', { dueN }), dueN), subBtn('#/learn?set=new', Lx('v6.home.tu_moi_3', { newN }), newN)),
    s.reason ? h('div', { class: 'warnline' }, 'ℹ️ ', s.reason) : null);

  const minis = h('div', { class: 'minis' },
    h('a', { class: 'mini', href: '#/analytics' }, h('b', {}, `${st}🔥`), h('span', {}, Lx('v6.home.ngay_lien_tiep'))),
    h('a', { class: 'mini', href: '#/analytics' }, h('b', {}, window.AppI18n.fmt.number(c.learned)), h('span', {}, Lx('v6.home.tu_da_hoc'))),
    h('a', { class: 'mini', href: '#/mymap' }, h('b', {}, window.AppI18n.fmt.number(c.mastered)), h('span', {}, Lx('v6.home.tu_nho_chac'))));

  const todayIds = [...s.fresh, ...s.due];
  const todayWords = await Vocab.words(todayIds.slice(0, 6));
  const dueSet = new Set(s.due);
  const words = todayWords.length ? h('div', { class: 'list' }, ...todayWords.map((w) => wordRow(w, h('span', { class: `tag ${dueSet.has(w.id) ? 'due' : 'new'}` }, dueSet.has(w.id) ? Lx('v6.home.on') : Lx('v6.errors.moi')))))
    : h('div', { class: 'card small muted' }, Lx('v6.home.khong_con_tu_nao_trong_danh'));

  const nextTopic = s.fresh[0] ? Vocab.byId.get(s.fresh[0]).topic_id : null;
  let topics = Vocab.topics.topics.filter((t) => tp[t.id].learned > 0).sort((a, b) => (b.id === nextTopic) - (a.id === nextTopic) || tp[b.id].learned - tp[a.id].learned).slice(0, 3);
  if (!topics.length) topics = Vocab.topics.topics.filter((t) => !nextTopic || t.id === nextTopic).slice(0, 3);

  clear(view).append(hero, minis,
    h('div', { class: 'sec' }, h('h3', {}, Lx('v6.app.tu_cua_hom_nay')), todayIds.length > 6 ? h('a', { href: '#/review' }, Lx('v6.home.tat_ca', { todayIds: todayIds.length })) : h('a', { href: '#/session' }, Lx('v6.home.lo_trinh'))),
    words,
    h('div', { class: 'sec' }, h('h3', {}, Lx('v6.home.chu_de_dang_hoc')), h('a', { href: '#/topics' }, Lx('v6.home.30_chu_de'))),
    h('div', { class: 'list' }, ...topics.map((t) => topicRow(t, tp))),
    h('div', { class: 'sec' }, h('h3', {}, Lx('v6.home.luyen_them_2')), h('a', { href: '#/more' }, Lx('v6.home.tat_ca_2'))),
    practiceTiles(),
    h('p', { class: 'tiny muted', style: { textAlign: 'center', marginTop: '18px' } }, Store.mode === 'server' ? Lx('v6.home.tien_do_luu_tren_may_va') : Lx('v6.home.tien_do_luu_tren_thiet_bi')));
}
