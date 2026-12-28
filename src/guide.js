'use strict';
(function (root) {
  const Lx = (k, v) => window.AppI18n.t(k, v);
  Lx.map = (o) => window.AppI18n.lazy(o);
  const AISTUDIO = 'https://aistudio.google.com/apikey';

  const K = (k) => '@@vz.guide.' + k;
  const list = (name, from, to) => Array.from({ length: to - from + 1 }, (_, i) => K(`${name}_${from + i}`));
  const steps = (name, n) => Array.from({ length: n }, (_, i) => ({ t: K(`${name}_${i + 1}`), d: K(`${name}_${i + 1}d`) }));

  const SECTIONS = Lx.map([
    { id: 'start', ic: '🚀', c: '#9d2449', t: K('start'), s: K('start_s'), blocks: [{ steps: steps('start', 4) }, { acts: [['@@vz.home.t_lessons', 'webapp:/webapp/leccion']] }] },
    { id: 'lesson', ic: '📖', c: '#2563eb', t: K('lesson'), s: K('lesson_s'), blocks: [{ list: list('lesson', 1, 4) }] },
    { id: 'path', f: 'course', ic: '🧭', c: '#1d4ed8', t: '@@vz.m.title', s: '@@vz.m.sub', blocks: [{ list: list('path', 1, 4) }, { acts: [['@@vz.m.title', 'webapp:/webapp/camino']] }] },
    { id: 'ai', f: 'ai_lessons', ic: '✨', c: '#be185d', t: K('ai'), s: K('ai_s'), blocks: [{ list: list('ai', 1, 3) }, { acts: [['@@vz.c.title', 'webapp:/webapp/crear']] }] },
    { id: 'words', f: 'vocab', ic: '🧠', c: '#0369a1', t: K('words'), s: K('words_s'), blocks: [{ list: list('words', 1, 3) }, { acts: [['@@vz.w.title', 'webapp:/webapp/palabras']] }] },
    { id: 'skills', f: 'practice', ic: '🎧', c: '#0f766e', t: K('skills'), s: K('skills_s'), blocks: [{ list: list('skills', 1, 3) }, { acts: [['@@vz.s.title', 'webapp:/webapp/sonidos']] }] },
    { id: 'teacher', f: 'teacher', ic: '📞', c: '#c2410c', t: K('teacher'), s: K('teacher_s'), blocks: [{ list: list('teacher', 1, 4) }, { acts: [['@@app.html.tutor.gap_giao_vien', 'webapp:/webapp/profesor']] }] },
    { id: 'interp', f: 'interpreter', ic: '🌐', c: '#1d4ed8', t: K('interp'), s: K('interp_s'), blocks: [{ list: list('interp', 1, 3) }, { acts: [['@@vz.ip.title', 'webapp:/webapp/interprete']] }] },
    { id: 'grammar', f: 'grammar', ic: '🧩', c: '#7c3aed', t: K('grammar'), s: K('grammar_s'), blocks: [{ list: list('grammar', 1, 2) }, { acts: [['@@vz.home.t_grammar', 'webapp:/webapp/grammar'], ['@@vz.home.t_verbs', 'webapp:/webapp/grammar#/verbs']] }] },
    { id: 'review', f: 'practice', ic: '🔁', c: '#b45309', t: K('review'), s: K('review_s'), blocks: [{ list: list('review', 1, 3) }, { acts: [['@@vz.home.review_title', 'webapp:/webapp/practica?mode=review']] }] },
    { id: 'work', f: 'career', ic: '💼', c: '#4d7c0f', t: K('work'), s: K('work_s'), blocks: [{ list: list('work', 1, 3) }, { acts: [['@@pro.title_career', 'webapp:/webapp/trabajo']] }] },
    { id: 'lang', ic: '🌎', c: '#0e7490', t: K('lang'), s: K('lang_s'), blocks: [{ list: list('lang', 1, 3) }] },
    { id: 'backup', ic: '💾', c: '#475569', t: K('backup'), s: K('backup_s'), blocks: [{ steps: steps('backup', 2) }, { note: K('backup_note') }] },
    { id: 'key', ic: '🔑', c: '#d97706', t: K('key'), s: K('key_s'), blocks: [{ dyn: 'keystatus' }, { p: K('key_is') }, { p: K('key_p') }, { acts: [[K('key_open'), 'getkey'], [K('key_copy'), 'copy:' + AISTUDIO]] }, { steps: steps('key', 5).map((st, i) => (i === 2 ? { ...st, mock: true } : st)) }, { acts: [['@@app.key_sheet.get', 'getkey']] }, { tip: '@@app.key_sheet.goi_y_nhieu_key' }, { warn: K('key_warn') }, { note: K('key_note') }, { qa: [[K('key_1q'), K('key_1a')], [K('key_2q'), K('key_2a')]] }] },
    { id: 'faq', ic: '🛠️', c: '#b91c1c', t: K('faq'), s: K('faq_s'), blocks: [{ qa: [1, 2, 3, 4].map((n) => [K(`faq_${n}q`), K(`faq_${n}a`)]) }] },
  ]);

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const inline = (s) => esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\[\[(.+?)\]\]/g, '<span class="ui">$1</span>')
    .replace(/`(.+?)`/g, '<code>$1</code>');

  const mock = () => `<div class="gmock" aria-hidden="true"><div class="gm-bar" dir="ltr"><span>☰</span><b>API Keys</b><span class="gm-btn">Create API key</span></div>
      <div class="gm-row" dir="ltr"><div><b>Gemini API Key</b><small>Default Gemini Project</small></div><code>AQ.Ab8R••••••3xQ</code><span class="gm-copy">⧉</span></div>
      <div class="gm-cap">${Lx('guide.mocks.minh_hoa_don_gian_giao_dien')}</div></div>`;

  function block(b, ctx) {
    if (b.p) return `<p class="gp">${inline(b.p)}</p>`;
    if (b.h) return `<h4 class="gh">${inline(b.h)}</h4>`;
    if (b.tip) return `<div class="gbox tip"><span>💡</span><div>${inline(b.tip)}</div></div>`;
    if (b.warn) return `<div class="gbox warn"><span>⚠️</span><div>${inline(b.warn)}</div></div>`;
    if (b.note) return `<div class="gbox note"><span>ℹ️</span><div>${inline(b.note)}</div></div>`;
    if (b.list) return `<ul class="glist">${b.list.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>`;
    if (b.steps) return `<ol class="gsteps">${b.steps.map((st, i) => `<li><span class="gn">${i + 1}</span><div><b>${inline(st.t)}</b><p>${inline(st.d)}</p>${st.mock ? mock() : ''}</div></li>`).join('')}</ol>`;
    if (b.qa) return `<div class="gqa">${b.qa.map(([q, a]) => `<details><summary>${inline(q)}</summary><p>${inline(a)}</p></details>`).join('')}</div>`;
    if (b.dyn === 'keystatus') {
      const n = ctx.keyCount ? ctx.keyCount() : 0;
      return n ? `<div class="gstat ok">${Lx('guide.block.ban_dang_co_key_tren_may', { n })}</div>` : Lx('guide.block.ban_chua_nhap_key_nao_lam');
    }
    if (b.acts) return `<div class="gacts">${b.acts.map(([l, a], i) => `<button class="gbtn${i === 0 ? ' pri' : ''}" data-act="${esc(a)}">${esc(l)}</button>`).join('')}</div>`;
    return '';
  }

  const shown = () => { const on = (root.AppProduct || {}).features || {}; return SECTIONS.filter((s) => !s.f || on[s.f] === true); };

  function render(el, ctx = {}) {
    const open = ctx.open || null, rows = shown();
    el.innerHTML = `<div class="ghero"><div class="ghi">📘</div><div><h2>${Lx('vz.guide.hero')}</h2><p>${Lx('vz.guide.hero_s')}</p></div></div>
      <div class="gchips">${rows.map((s) => `<button data-go="${s.id}">${s.ic} ${esc(s.t.split(' (')[0])}</button>`).join('')}</div>
      ${rows.map((s) => `<details class="gsec" id="g-${s.id}" style="--gc:${s.c}"${s.id === open ? ' open' : ''}>
        <summary><span class="gi">${s.ic}</span><span class="gt"><b>${esc(s.t)}</b><small>${esc(s.s)}</small></span><span class="gx">⌄</span></summary>
        <div class="gbody">${s.blocks.map((b) => block(b, ctx)).join('')}</div></details>`).join('')}
      <p class="gfoot">${Lx('guide.render.can_ho_tro_them_chup_man')}</p>`;
    el.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => go(el, b.dataset.go); });
    el.querySelectorAll('[data-act]').forEach((b) => { b.onclick = () => ctx.act && ctx.act(b.dataset.act, b); });
    if (open && ctx.scroll !== false) setTimeout(() => go(el, open), 60);
  }

  function go(el, id) {
    const d = el.querySelector('#g-' + id); if (!d) return;
    d.open = true;
    const sc = el.closest('.view') || el.parentElement;
    sc.scrollTo({ top: Math.max(0, d.offsetTop - 8), behavior: 'smooth' });
  }

  const Guide = { SECTIONS, render };
  if (typeof module !== 'undefined' && module.exports) module.exports = Guide;
  else root.Guide = Guide;
})(typeof window !== 'undefined' ? window : globalThis);
