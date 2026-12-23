import { Vocab } from './vocabulary.js';
import { L10n } from './l10n.js';
import { Store } from './storage.js';
import { analyticsFrom, badgesFrom, weekStart, weeklyFrom, skillOf } from './engine.js';
import { interleave } from './recall.js';
import { h, clear, shuffle, sample, dayKey, pct, Lx } from './util.js';

function analytics() {
  const c = Store.state.chats || {};
  return analyticsFrom(Store.state.events, Object.values(Store.state.progress), Date.now() / 1000, [c.started || 0, c.done || 0], c.novel_words || 0);
}

function pb() { try { return JSON.parse(localStorage.getItem('vz_v6_personal_best') || '{}'); } catch { return {}; } }
function setPb(k, v) { const p = pb(); if (!(k in p) || v > p[k]) { p[k] = v; try { localStorage.setItem('vz_v6_personal_best', JSON.stringify(p)); } catch {} return true; } return false; }

export async function renderInsights(view) {
  const an = analytics();
  const badges = badgesFrom(an, (Store.state.chats || {}).done || 0);
  const fmt = (k, m) => m.value === null ? '—' : (['productive_vocabulary', 'novel_use'].includes(k) ? m.value : k === 'pronunciation_progress' ? Lx('v6.smartdash.diem', { x: m.value > 0 ? '+' : '', value: m.value }) : `${Math.round(m.value * 100)}%`);
  const metrics = Object.entries(an).filter(([k]) => k !== 'states');
  const p = pb();
  const week = weekStart(dayKey());
  const wk = weeklyFrom(Store.state.events, Object.values(Store.state.progress), week, Date.now() / 1000, Object.fromEntries(Vocab.index.map((w) => [w.id, w])));
  const recallWeek = wk.skills.recall.ok + wk.skills.production.ok;
  const challengeGoal = 30;
  clear(view).append(h('div', { class: 'card' }, h('h2', {}, Lx('v6.smartdash.learning_analytics')), h('p', { class: 'small muted' }, Lx('v6.smartdash.moi_chi_so_co_cong_thuc')),
    h('div', { class: 'row tiny' }, h('span', { class: 'chip' }, Lx('v6.smartdash.hoc_xong_da_gap_nhan_biet')), h('span', { class: 'chip' }, Lx('v6.smartdash.nho_lai_duoc_muc_tu_nho')), h('span', { class: 'chip' }, Lx('v6.smartdash.su_dung_duoc_dung_trong_cau')), h('span', { class: 'chip' }, Lx('v6.smartdash.su_dung_tu_nhien_dung_khi')))),
    h('div', { class: 'grid g3', style: { marginTop: '12px' } }, ...metrics.map(([k, m]) => h('div', { class: 'card stat' }, h('b', {}, fmt(k, m)), h('span', {}, m.label_vi),
      h('div', { class: 'tiny muted' }, m.formula_vi), h('div', { class: 'tiny' }, m.note_vi || (m.n !== null ? Lx('v6.smartdash.dua_tren_luot', { num: m.n }) : ''))))),
    h('div', { class: 'grid g2', style: { marginTop: '12px' } },
      h('div', { class: 'card' }, h('h3', {}, Lx('v6.smartdash.huy_hieu_theo_ket_qua_that')), h('div', { class: 'list' }, ...badges.map((b) => h('div', { class: 'item' }, h('span', {}, b.earned ? '🏅' : '⬜'), h('span', { class: 'grow' }, b.label_vi, h('div', { class: 'bar' }, h('i', { style: { width: `${b.progress * 100}%` } }))))))),
      h('div', { class: 'card' }, h('h3', {}, Lx('v6.smartdash.thu_thach_tuan')), h('p', {}, Lx('v6.smartdash.tu_nho_lai_dung_dung_luot', { challengeGoal, recallWeek })), h('div', { class: 'bar' }, h('i', { style: { width: `${Math.min(100, pct(recallWeek, challengeGoal))}%` } })),
        h('h3', { style: { marginTop: '10px' } }, Lx('v6.smartdash.ky_luc_ca_nhan')), h('div', { class: 'kv' }, h('dt', {}, 'Challenge 60s'), h('dd', {}, p.challenge ? Lx('v6.smartdash.cau_dung', { challenge: p.challenge }) : '—'),
          h('dt', {}, Lx('v6.smartdash.nho_lai_nhieu_nhat_ngay')), h('dd', {}, String(bestDay())), h('dt', {}, Lx('v6.smartdash.chuoi_ngay')), h('dd', {}, String(longestStreak()))), h('a', { class: 'btn pri', href: '#/challenge', style: { marginTop: '8px' } }, Lx('v6.smartdash.choi_challenge')),
        h('p', { class: 'tiny muted' }, Lx('v6.smartdash.diem_thuong_va_chuoi_ngay_chi')))));
}

function bestDay() {
  const by = {};
  for (const e of Store.state.events) {
    if (!e.correct || e.self || !['recall', 'production', 'communication'].includes(skillOf(e.activity))) continue;
    const d = dayKey(e.ts); by[d] = (by[d] || 0) + 1;
  }
  return Math.max(0, ...Object.values(by));
}
function longestStreak() {
  const days = [...new Set(Object.keys(Store.state.daily).filter((d) => { const x = Store.state.daily[d]; return (x.new_count || 0) + (x.review_count || 0) > 0; }))].sort();
  let best = 0, cur = 0, prev = null;
  for (const d of days) { cur = prev && Date.parse(d) - Date.parse(prev) === 86400000 ? cur + 1 : 1; best = Math.max(best, cur); prev = d; }
  return best;
}

export async function renderChallenge(view) {
  const learned = Object.values(Store.state.progress).filter((r) => r.reviews).map((r) => r.word_id);
  const order = interleave(shuffle(learned.length >= 12 ? learned : Vocab.index.filter((w) => ['A1', 'A2'].includes(w.cefr)).map((w) => w.id))).slice(0, 60);
  let score = 0, n = 0, left = 60, timer = null, i = 0, ids = order, pool = Vocab.index;
  const clock = h('b', {}, '60s');
  const box = h('div', { class: 'card', style: { marginTop: '10px' } });
  clear(view).append(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, Lx('v6.smartdash.challenge_60_giay')), clock), h('p', { class: 'small muted' }, Lx('v6.smartdash.chon_nghia_dung_nhanh_nhat_co'))), box,
    h('button', { class: 'btn pri', id: 'ch-start', onclick: async () => {
      document.getElementById('ch-start').remove();
      if (!L10n.isSource) {
        await L10n.ensure({ words: order.slice(0, 40) });
        pool = order.map((id) => Vocab.byId.get(id)).filter((w) => L10n.meaning(w));
        ids = pool.map((w) => w.id);
        if (pool.length < 4) { clear(box).append(h('p', { class: 'muted' }, Lx('v6.l10n.no_meaning'))); return; }
      }
      timer = setInterval(() => { left--; clock.textContent = `${left}s`; if (left <= 0) end(); }, 1000); q();
    } }, Lx('v6.placement.bat_dau')));
  const q = () => {
    if (left <= 0 || i >= ids.length) return end();
    const w = Vocab.byId.get(ids[i++]);
    const opts = shuffle([w, ...sample(pool.filter((x) => x.id !== w.id && L10n.meaning(x) !== L10n.meaning(w)), 3)]);
    const t0 = performance.now();
    clear(box).append(h('div', { class: 'big', style: { textAlign: 'center', fontSize: '28px', fontWeight: 800 } }, w.word), ...opts.map((o) => h('button', { class: 'opt', onclick: () => {
      const ok = o.id === w.id; n++; if (ok) score++;
      Store.attempt([{ word_id: w.id, activity: 'mc_meaning', correct: ok, rt_ms: performance.now() - t0, answer: o.word, expected: w.word }]);
      q();
    } }, L10n.meaning(o))));
  };
  const end = () => {
    clearInterval(timer); left = 0;
    const best = setPb('challenge', score);
    clear(box).append(h('h3', {}, Lx('v6.smartdash.ket_qua_dung', { score, num: n })), best ? h('p', {}, Lx('v6.smartdash.ky_luc_ca_nhan_moi')) : h('p', { class: 'muted' }, Lx('v6.smartdash.ky_luc', { challenge: pb().challenge || score })), h('a', { class: 'btn pri', href: `#/challenge?r=${Date.now()}` }, Lx('v6.smartdash.choi_lai')));
  };
}
