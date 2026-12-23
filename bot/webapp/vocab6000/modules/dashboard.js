import { Vocab } from './vocabulary.js';
import { L10n } from './l10n.js';
import { Store } from './storage.js';
import { counts, byTopic, skillScores, series, aggregate } from './statistics.js';
import { statusOf, STATUS_LABEL } from './spaced-repetition.js';
import { h, clear, pct, bar, cefrChip, fmtWhen, Lx } from './util.js';

const stat = (v, label, href) => h(href ? 'a' : 'div', { class: 'card stat', href, style: { textDecoration: 'none', color: 'inherit' } }, h('b', {}, v), h('span', {}, label));

function lineChart(points, keys, colors) {
  const W = 600, H = 200, P = 26;
  const max = Math.max(1, ...points.flatMap((p) => keys.map((k) => p[k])));
  const x = (i) => P + (i * (W - 2 * P)) / Math.max(1, points.length - 1);
  const y = (v) => H - P - (v * (H - 2 * P)) / max;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('class', 'chart'); svg.setAttribute('role', 'img');
  const mk = (tag, a) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };
  svg.append(mk('line', { x1: P, y1: H - P, x2: W - P, y2: H - P, stroke: 'var(--line)' }));
  [0, 0.5, 1].forEach((f) => { const t = mk('text', { x: 2, y: y(max * f) + 3 }); t.textContent = Math.round(max * f); svg.append(t); });
  keys.forEach((k, ki) => {
    svg.append(mk('polyline', { points: points.map((p, i) => `${x(i)},${y(p[k])}`).join(' '), fill: 'none', stroke: colors[ki], 'stroke-width': 2 }));
    points.forEach((p, i) => { if (p[k]) svg.append(mk('circle', { cx: x(i), cy: y(p[k]), r: 2.5, fill: colors[ki] })); });
  });
  const step = Math.ceil(points.length / 6);
  points.forEach((p, i) => { if (i % step === 0) { const t = mk('text', { x: x(i) - 12, y: H - 8 }); t.textContent = p.day.slice(5); svg.append(t); } });
  return svg;
}

export async function renderAnalytics(view, params, go) {
  const range = params.range || 'day';
  const days = series(range === 'month' ? 360 : range === 'week' ? 84 : 30);
  const pts = range === 'day' ? days : aggregate(days, range === 'week' ? 7 : 30);
  const c = counts(), tp = byTopic();
  const sk = skillScores();
  clear(view).append(
    h('div', { class: 'card' }, h('h2', {}, Lx('v6.dashboard.progress_analytics')),
      h('div', { class: 'tabs' }, ...[['day', Lx('v6.dashboard.theo_ngay')], ['week', Lx('v6.dashboard.theo_tuan')], ['month', Lx('v6.dashboard.theo_thang')]].map(([k, v]) => h('button', { class: k === range ? 'on' : '', onclick: () => go(`#/analytics?range=${k}`) }, v))),
      h('div', { class: 'row small' }, h('span', { class: 'chip', style: { color: '#4f46e5' } }, Lx('v6.dashboard.tu_moi')), h('span', { class: 'chip', style: { color: '#16a34a' } }, Lx('v6.dashboard.luot_on'))),
      lineChart(pts, ['new', 'review'], ['#4f46e5', '#16a34a']),
      h('h3', {}, Lx('v6.dashboard.thoi_gian_hoc_phut')), lineChart(pts.map((p) => ({ ...p, minutes: Math.round(p.seconds / 60) })), ['minutes'], ['#f97316'])),
    h('div', { class: 'grid g3', style: { marginTop: '12px' } },
      ...['new', 'learning', 'review', 'mastered'].map((k) => stat(k === 'new' ? c.not_started : c[k], STATUS_LABEL[k])), stat(c.due, Lx('v6.dashboard.den_han_on')), stat(c.favorites, Lx('v6.dashboard.yeu_thich'), '#/favorites')),
    h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', {}, Lx('v6.dashboard.nang_luc_listening_speaking_vocabulary')),
      h('div', { class: 'grid g3' }, ...[['vocabulary', Lx('v6.dashboard.vocabulary')], ['listening', Lx('v6.dashboard.listening')], ['speaking', Lx('v6.dashboard.speaking')]].map(([k, n]) => h('div', { class: 'card stat' }, h('b', {}, sk[k].score === null ? '—' : `${sk[k].score}%`), h('span', {}, Lx('v6.dashboard.luot', { num: n, attempts: sk[k].attempts })))))),
    h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', {}, Lx('v6.dashboard.chu_de_da_hoc_nho_tot')),
      h('div', { class: 'list' }, ...Vocab.topics.topics.map((t) => h('div', { class: 'item small' }, h('span', { style: { width: '220px' } }, `${t.icon} ${t.num}. `, L10n.nameNode(t.name_vi, t.name_en)), h('div', { class: 'grow' }, bar(tp[t.id].learned, 200)), h('span', {}, `${tp[t.id].learned} / ${tp[t.id].mastered}`))))),
    h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', {}, Lx('v6.dashboard.diem_kiem_tra_gan_day')),
      Store.state.quizzes.length ? lineChart(Store.state.quizzes.slice(0, 30).reverse().map((q) => ({ day: new Date(q.created_at * 1000).toISOString().slice(0, 10), score: pct(q.correct, q.total) })), ['score'], ['#a855f7']) : h('p', { class: 'muted small' }, Lx('v6.dashboard.chua_co_bai_kiem_tra'))));
}

export async function renderFavorites(view) {
  const ids = Object.values(Store.state.progress).filter((r) => r.favorite).map((r) => r.word_id).filter((id) => Vocab.byId.has(id));
  const words = await Vocab.words(ids);
  clear(view).append(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h2', { style: { margin: 0 } }, Lx('v6.dashboard.tu_yeu_thich', { words: words.length })),
    words.length ? h('div', { class: 'row' }, h('a', { class: 'btn pri', href: '#/flashcards?set=favorites' }, Lx('v6.dashboard.hoc_bang_flashcard')), h('a', { class: 'btn', href: `#/quiz?ids=${ids.join(',')}&n=${Math.min(20, ids.length)}` }, Lx('v6.app.kiem_tra'))) : null),
    words.length ? h('div', { class: 'list', style: { marginTop: '10px' } }, ...words.map((w) => {
      const r = Store.rec(w.id);
      return h('div', { class: 'item' }, cefrChip(w.cefr), h('a', { class: 'grow', href: `#/word/${w.id}`, style: { textDecoration: 'none', color: 'inherit' } }, h('span', { class: 'w' }, w.word), ' ', h('span', { class: 'muted small' }, L10n.gloss(w))),
        h('span', { class: 'small muted' }, `${STATUS_LABEL[statusOf(r)]}${r.reviews ? ' · ' + fmtWhen(r.next_review) : ''}`),
        h('button', { class: 'btn sm', onclick: async () => { await Store.toggleFavorite(w.id); renderFavorites(view); } }, Lx('v6.dashboard.bo')));
    })) : h('p', { class: 'muted' }, Lx('v6.dashboard.chua_co_tu_yeu_thich_bam'))));
}
