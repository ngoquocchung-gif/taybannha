(function () {
  'use strict';
  const U = window.EsUI, { t, esc } = U, G = U.grader, app = window.AppWebView;
  const Q = new URLSearchParams(location.search), view = document.getElementById('view');
  const MODE = ['review', 'speak', 'quick'].includes(Q.get('mode')) ? Q.get('mode') : 'quick';
  const run = { list: [], at: 0, ok: 0, answered: 0, extra: new Set(), card: null, mode: MODE };
  const goalIds = (test) => Object.values(G.goals).filter(test).flatMap((g) => g.items);
  const isOpen = (id) => ['open', 'conjugation', 'spelling'].includes(G.items[id].mode);

  function message(icon, title, sub, acts) {
    view.innerHTML = `<div class="vz-end" role="status"><div class="ico" aria-hidden="true">${icon}</div><h1 tabindex="-1">${esc(title)}</h1>${sub ? `<p class="vz-muted">${esc(sub)}</p>` : ''}<div class="vz-acts">${acts.map(([label, , pri], i) => `<button type="button" class="vz-btn${pri ? ' pri' : ''}" data-act="${i}">${esc(label)}</button>`).join('')}</div></div>`;
    view.querySelectorAll('[data-act]').forEach((b) => { b.onclick = acts[Number(b.dataset.act)][1]; });
    view.querySelector('h1').focus({ preventScroll: true });
  }
  const close = () => app.close();

  async function reviewList() {
    const r = await fetch('/api/learning/review?limit=60', { headers: { Accept: 'application/json' } });
    const j = await r.json();
    if (!r.ok || !j.ok) throw new Error('review');
    const only = Q.get('goal');
    const due = j.items.filter((x) => x.item_id.startsWith('error:') && (!only || x.target.goal === only));
    const used = new Set();
    return due.map((x) => {
      const goal = G.goals[x.target.goal]; if (!goal) return null;
      const all = goal.items.filter((id) => U.usable(id) && !used.has(id));
      const others = all.filter((id) => id !== x.target.context), open = others.filter(isOpen);
      const id = U.pick(open.length ? open : others.length ? others : all, 1)[0];
      if (!id) return null;
      used.add(id);
      return { id, why: x.subtitle };
    }).filter(Boolean).slice(0, 8);
  }
  function speakList() {
    const seen = new Set();
    return U.pick(goalIds((g) => g.skill === 'speaking'), 99).filter((id) => {
      const x = G.items[id];
      if (x.mode !== 'open' || seen.has(x.goal)) return false;
      seen.add(x.goal); return true;
    }).slice(0, 5).map((id) => ({ id }));
  }
  function quickList() {
    const skill = Q.get('skill');
    if (skill) return U.pick(goalIds((g) => g.skill === skill), 6).map((id) => ({ id }));
    const by = (mode, n) => U.pick(Object.keys(G.items).filter((id) => G.items[id].mode === mode), n);
    const parts = [by('choice', 2), by('conjugation', 2), by('open', 1), by('spelling', 1)], out = [];
    for (let i = 0; i < 2; i++) parts.forEach((p) => { if (p[i]) out.push({ id: p[i] }); });
    return out;
  }

  function sibling(id) {
    const x = G.items[id], taken = new Set(run.list.map((q) => q.id));
    return U.pick(G.goals[x.goal].items.filter((k) => !taken.has(k) && (x.mode === 'choice' || isOpen(k))), 1)[0];
  }
  function step() {
    const q = run.list[run.at];
    if (!q) return end();
    const n = run.list.length;
    view.innerHTML = `<div class="vz-bar"><span>${esc(t('p.progress', { n: run.at + 1, total: n }))}</span><i aria-hidden="true"><b style="width:${Math.round(run.at * 100 / n)}%"></b></i></div><div id="slot"></div><div class="vz-acts" id="more"><button type="button" class="vz-btn ghost" id="skip">${esc(t('p.skip'))}</button></div>`;
    window.scrollTo(0, 0);
    const next = () => { run.at++; step(); };
    run.card = U.card(view.querySelector('#slot'), q.id, {
      module: 'practice', mic: run.mode === 'speak', why: q.why || '', onNext: next,
      onError: ({ item }) => {
        if (run.extra.has(item.goal)) return;
        const id = sibling(item.id); if (!id) return;
        run.extra.add(item.goal); run.list.splice(run.at + 1, 0, { id, why: t('p.new_context') });
      },
      onDone: ({ independent }) => { run.answered++; if (independent) run.ok++; view.querySelector('#more').hidden = true; },
    });
    view.querySelector('#skip').onclick = () => { if (run.card) run.card.stop(); next(); };
  }
  function end() {
    if (run.answered) {
      const type = { review: 'review_session_complete', speak: 'speaking_session_complete', quick: 'drill_complete' }[run.mode];
      window.LearningEvents.record({ event_id: `practice:${U.sid}:${run.mode}:${run.round}`, source_module: 'practice', activity_type: type, skill: run.mode === 'speak' ? 'speaking' : Q.get('skill') || 'general',
        outcome: 'completed', score: run.ok, max_score: run.answered, occurred_at: Date.now(), metadata: { mode: run.mode, correct_count: run.ok, question_count: run.answered } });
    }
    message(run.answered ? '🎉' : '👋', t('p.done_title'), run.answered ? t('p.done_score', { ok: run.ok, n: run.answered }) : '', [[t('p.close'), close, true], [t('p.again'), () => begin(run.mode === 'review' ? 'quick' : run.mode)]]);
  }
  async function begin(mode) {
    run.mode = mode; run.at = run.ok = run.answered = 0; run.extra.clear(); run.round = (run.round || 0) + 1;
    app.setTitle(t('p.' + mode));
    if (mode === 'review') {
      view.innerHTML = `<div class="vz-end" role="status"><p class="vz-muted">${esc(t('p.loading'))}</p></div>`;
      try { await window.LearningEvents.flush(); run.list = await reviewList(); } catch (e) {
        console.warn('[review]', e);
        message('⚠️', t('p.load_failed'), '', [[t('p.retry'), () => begin('review'), true], [t('p.to_quick'), () => begin('quick')]]); return;
      }
      if (!run.list.length) { message('✅', t('p.empty_title'), t('p.empty_sub'), [[t('p.to_quick'), () => begin('quick'), true], [t('p.close'), close]]); return; }
    } else run.list = mode === 'speak' ? speakList() : quickList();
    step();
  }
  U.back(() => { if (run.card) run.card.stop(); U.voice.stop(); return false; });
  begin(MODE);
})();
