import { Vocab } from './vocabulary.js';
import { L10n } from './l10n.js';
import { Store } from './storage.js';
import { sessionPlan, weekStart, weeklyFrom, nextWeekGoal, ERROR_CATEGORIES, levelFor } from './engine.js';
import { todaySession } from './statistics.js';
import { h, clear, dayKey, pct, Lx } from './util.js';

const KEY = 'v6_session_done';
function doneMap() { try { const d = JSON.parse(localStorage.getItem(KEY) || '{}'); return d.day === dayKey() ? d : { day: dayKey(), blocks: {} }; } catch { return { day: dayKey(), blocks: {} }; } }
function markDone(key) { const d = doneMap(); d.blocks[key] = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(d)); } catch {} }

export async function renderSession(view, params = {}, go) {
  const s = await todaySession();
  const minutes = Number(Store.state.smart.session_minutes || 50) >= 55 ? 60 : Number(Store.state.smart.session_minutes || 50) <= 35 ? 30 : 45;
  const plan = sessionPlan(Number(params.min || minutes), s.due.length, s.fresh.length + s.check.length, s.retention);
  const done = doneMap().blocks;
  const topic = s.fresh[0] ? Vocab.byId.get(s.fresh[0]).topic_id : (s.due[0] ? Vocab.byId.get(s.due[0]).topic_id : 'T01');
  const level = levelFor(Store.state.events, Date.now() / 1000, Store.state.smart.difficulty);
  const LINKS = {
    recall: [`#/recall?src=due&n=${Math.min(30, Math.max(8, s.due.length))}`, Lx('v6.session.tu_den_han_tu_nho_lai', { due: s.due.length })],
    new: ['#/review', Lx('v6.session.tu_moi', { fresh: s.fresh.length, x: s.check.length ? Lx('v6.session.cau_kiem_tra_nhanh', { check: s.check.length }) : '' })],
    mindmap: [`#/reverse?t=${topic}`, Lx('v6.session.tai_tao_mindmap_chu_de', { name_vi: L10n.name(Vocab.topic(topic)?.name_vi, Vocab.topic(topic)?.name_en) })],
    listen: [`#/plisten?level=${Math.min(5, level + 1)}&t=${topic}`, Lx('v6.session.nghe_cap_phat_am', { num: Math.min(5, level + 1) })],
    speak: [Store.mode === 'server' && Store.ai ? '#/chat?mode=daily' : '#/examples', Store.mode === 'server' && Store.ai ? Lx('v6.app.hoi_thoai_voi_ai') : Lx('v6.session.tu_dat_cau_voi_tu_da')],
    quiz: [`#/recall?src=today&n=10&types=mc_meaning,type_word,cloze_type,listen_pick`, Lx('v6.session.quiz_tong_ket_hom_nay')],
  };
  const total = plan.blocks.reduce((a, b) => a + b.minutes, 0);
  const doneMin = plan.blocks.filter((b) => done[b.key]).reduce((a, b) => a + b.minutes, 0);
  clear(view).append(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, Lx('v6.session.buoi_hoc_hom_nay')),
    h('div', { class: 'row' }, ...[30, 45, 60].map((m) => h('button', { class: `btn sm ${plan.minutes === m || Number(params.min) === m ? 'pri' : ''}`, onclick: async () => { await Store.setSmart({ session_minutes: m }); go(`#/session?min=${m}`); } }, `${m}′`)))),
    h('p', { class: 'small muted' }, Lx('v6.session.lich_mac_dinh_45_60_phut')),
    s.reason ? h('p', { class: 'small', style: { color: 'var(--warn)' } }, `⚠️ ${s.reason}`) : null, ...plan.notes.map((n) => h('p', { class: 'small', style: { color: 'var(--warn)' } }, `ℹ️ ${n}`)),
    h('div', { class: 'row' }, h('span', { class: 'small' }, Lx('v6.session.da_xong_phut', { doneMin, total })), h('div', { class: 'bar', style: { flex: 1 } }, h('i', { style: { width: `${pct(doneMin, total)}%` } })))),
    h('div', { class: 'list', style: { marginTop: '12px' } }, ...plan.blocks.map((b, i) => h('div', { class: 'item' }, h('b', { style: { width: '24px' } }, done[b.key] ? '✅' : `${i + 1}`),
      h('span', { class: 'grow' }, h('b', {}, b.title_vi), h('div', { class: 'tiny muted' }, Lx('v6.session.phut', { minutes: b.minutes, label: LINKS[b.key][1] }))),
      h('a', { class: 'btn sm pri', href: LINKS[b.key][0], onclick: () => markDone(b.key) }, done[b.key] ? Lx('v6.app.lam_lai') : Lx('v6.app.bat_dau')), h('button', { class: 'btn sm', onclick: () => { markDone(b.key); go(`#/session?min=${plan.minutes}`); } }, '✓')))),
    h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', {}, Lx('v6.session.che_do_hoc')), h('div', { class: 'row' }, ...MODES.map(([k, l, href, desc]) => h('a', { class: 'btn', href, title: desc }, l)))));
}

export const MODES = Lx.map([
  ['learning', '@@v6.session.learning', '#/session', '@@v6.session.buoi_hoc_day_du_theo_lich'], ['focus', '@@v6.mindmap.focus', '#/recall?src=due&focus=1', '@@v6.session.toan_man_hinh_mot_hoat_dong'],
  ['practice', '@@v6.session.practice', '#/recall?src=mixed', '@@v6.session.tu_nho_lai_xen_ke_nhieu'], ['listening', '@@v6.dashboard.listening', '#/plisten', '@@v6.session.nghe_5_cap'],
  ['speaking', '@@v6.session.speaking', '#/pronlab?tab=shadow', '@@v6.session.phat_am_shadowing_hoi_thoai'], ['review', '@@v6.session.review', '#/review', '@@v6.session.on_tu_den_han'],
  ['challenge', '@@v6.session.challenge', '#/challenge', '@@v6.session.thu_thach_60_giay_xen_ke'],
]);

export async function renderWeekly(view, params = {}, go) {
  const idx = Object.fromEntries(Vocab.index.map((w) => [w.id, w]));
  const now = Date.now() / 1000;
  const progress = Object.values(Store.state.progress);
  const thisWeek = weekStart(dayKey());
  const weeks = Array.from({ length: 6 }, (_, i) => new Date(Date.parse(thisWeek + 'T00:00:00Z') - i * 7 * 86400000).toISOString().slice(0, 10));
  const sel = params.week && weeks.includes(params.week) ? params.week : thisWeek;
  const reps = Object.fromEntries(weeks.map((w) => [w, weeklyFrom(Store.state.events, progress, w, now, idx)]));
  const r = reps[sel];
  const prev = reps[weeks[weeks.indexOf(sel) + 1]] || null;
  const goal = nextWeekGoal(r, Number(Store.state.settings.daily_goal || 20));
  const delta = (a, b) => (b === null || b === undefined ? '' : a > b ? ` (▲${a - b})` : a < b ? ` (▼${b - a})` : ' (=)');
  const rate = (x) => (x.n ? `${pct(x.ok, x.n)}% (${x.ok}/${x.n})` : Lx('v6.session.chua_co_du_lieu'));
  const errs = Object.values(Store.state.errors).filter((e) => e.status !== 'resolved').sort((a, b) => b.count - a.count).slice(0, 3);
  const maxNew = Math.max(1, ...weeks.map((w) => reps[w].new_words));
  clear(view).append(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, Lx('v6.session.weekly_learning_review')), h('select', { onchange: (e) => go(`#/weekly?week=${e.target.value}`) }, ...weeks.map((w) => h('option', { value: w, selected: w === sel }, Lx('v6.session.tuan_tu', { w }))))),
    h('p', { class: 'small muted' }, Lx('v6.session.so_lieu_tinh_tu_ket_qua'))),
    h('div', { class: 'grid g4', style: { marginTop: '12px' } },
      ...[[Lx('v6.session.tong_tu_da_hoc'), r.total_learned, prev?.total_learned], [Lx('v6.session.tu_moi_trong_tuan'), r.new_words, prev?.new_words], [Lx('v6.session.tu_nho_tot_tu_nho_lai'), r.strong, prev?.strong], [Lx('v6.session.tu_dang_yeu'), r.weak, prev?.weak],
        [Lx('v6.session.tu_can_on_hien_tai'), r.due, null], [Lx('v6.session.so_ngay_hoc'), r.active_days, prev?.active_days], [Lx('v6.session.luot_lam_bai'), r.attempts, prev?.attempts], [Lx('v6.session.ty_le_nho_khi_on'), r.retention === null ? '—' : `${Math.round(r.retention * 100)}%`, null]]
        .map(([l, v, p]) => h('div', { class: 'card stat' }, h('b', {}, v), h('span', {}, l + (typeof v === 'number' ? delta(v, p) : ''))))),
    h('div', { class: 'grid g2', style: { marginTop: '12px' } },
      h('div', { class: 'card' }, h('h3', {}, Lx('v6.session.ky_nang')), h('div', { class: 'kv' }, h('dt', {}, Lx('v6.session.listening')), h('dd', {}, rate(r.skills.listening)), h('dt', {}, Lx('v6.session.speaking_cau_noi')), h('dd', {}, rate(r.skills.production)),
        h('dt', {}, Lx('v6.engine.phat_am')), h('dd', {}, rate(r.skills.pronunciation)), h('dt', {}, Lx('v6.app.tu_nho_lai')), h('dd', {}, rate(r.skills.recall)), h('dt', {}, Lx('v6.engine.nhan_biet')), h('dd', {}, rate(r.skills.recognition)), h('dt', {}, Lx('v6.app.giao_tiep')), h('dd', {}, rate(r.skills.communication)))),
      h('div', { class: 'card' }, h('h3', {}, Lx('v6.session.loi_pho_bien')), errs.length ? h('ul', { class: 'small' }, ...errs.map((e) => h('li', {}, `${ERROR_CATEGORIES[e.category]}: `, h('s', {}, e.wrong || '…'), ' → ', h('b', {}, e.correct), Lx('v6.session.lan', { count_v: e.count })))) : h('p', { class: 'muted small' }, Lx('v6.session.khong_co_loi_ton_dong')),
        h('h3', {}, Lx('v6.session.chu_de_tien_bo')), Object.keys(r.topics).length ? h('div', { class: 'row' }, ...Object.entries(r.topics).map(([t, n]) => h('span', { class: 'chip' }, `${Vocab.topic(t)?.icon} `, L10n.nameNode(Vocab.topic(t)?.name_vi, Vocab.topic(t)?.name_en), `: +${n}`))) : h('p', { class: 'muted small' }, '—'))),
    h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', {}, Lx('v6.session.muc_tieu_tuan_toi')), h('p', {}, Lx('v6.session.tu_moi_ngay', { new_per_day: goal.new_per_day, focus_vi: goal.focus_vi }))),
    h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', {}, Lx('v6.session.so_sanh_6_tuan_gan_nhat')),
      h('div', { class: 'list' }, ...weeks.slice().reverse().map((w) => h('div', { class: 'item' }, h('span', { class: 'tiny', style: { width: '90px' } }, w), h('div', { class: 'grow' }, h('div', { class: 'bar' }, h('i', { style: { width: `${(100 * reps[w].new_words) / maxNew}%` } }))), h('span', { class: 'tiny' }, Lx('v6.session.moi_tot', { new_words: reps[w].new_words, strong: reps[w].strong })))))));
}
