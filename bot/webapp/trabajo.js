(function () {
  'use strict';
  const I = window.AppI18n, U = window.EsUI, { t, esc, say } = U, Api = window.WorkApi, app = window.AppWebView, view = document.getElementById('view');
  const ui = (o) => say(o, I.ui()), date = (s) => new Date(s * 1000).toLocaleDateString(I.ui(), { day: 'numeric', month: 'numeric', year: 'numeric' });
  let screen = 'home', card = null, mine = 0, shut = app.pro.locked('career');

  const fail = (e) => { view.innerHTML = `<div class="vz-end"><h1>${esc(t('k.failed'))}</h1><p class="vz-muted">${esc(e.message)}</p><div class="vz-acts"><button type="button" class="vz-btn pri" data-go="home">${esc(t('k.retry'))}</button></div></div>`; };
  async function show(next) {
    const at = ++mine; screen = next;
    if (card) { card.stop(); card = null; }
    app.setTitle(I.t('pro.title_career')); window.scrollTo(0, 0);
    try { await { home, review, history }[next](() => at === mine); } catch (e) { if (at !== mine) return; if (e.locked) await locked(() => at === mine); else fail(e); }
  }

  function lessonRow(x) {
    const mark = x.done ? `<span class="vz-tag">✓ ${esc(t('l.done_mark'))}</span>` : '', bad = x.errors ? `<span class="vz-tag due">${esc(t('k.errors', { n: x.errors }))}</span>` : '';
    return `<li><button type="button" class="vz-row" data-lesson="${esc(x.lessonId)}"><span class="ic" aria-hidden="true">${esc(x.icon)}</span><span class="tx"><b>${esc(ui(x.title))}</b><small>${esc(x.level)} · ${esc(ui(x.goal))}</small>${[mark, bad].filter(Boolean).join(' ')}</span></button></li>`;
  }
  async function home(live) {
    const s = await Api.state(); if (!live()) return;
    view.innerHTML = `<p class="vz-muted">${esc(t('k.progress', { done: s.done, total: s.total }))}</p>
      <div class="vz-acts" style="margin:0 0 6px">${s.review ? `<button type="button" class="vz-btn pri" data-go="review">${esc(t('k.review', { n: s.review }))}</button>` : ''}<button type="button" class="vz-btn" data-go="history">${esc(t('k.history'))}</button></div>
      ${s.fields.map((f) => `<h2><span aria-hidden="true">${esc(f.icon)}</span> ${esc(ui(f.name))}</h2><ul class="vz-rows">${f.lessons.map(lessonRow).join('')}</ul>`).join('')}`;
  }

  async function locked(live) {
    const h = await Api.history(); if (!live()) return;
    view.innerHTML = `<h1>${esc(I.t('pro.title_career'))}</h1><p>${esc(I.t('pro.sub_career'))}</p><div class="vz-acts"><button type="button" class="vz-btn pri" data-pro>${esc(t('k.see_pro'))}</button></div>${h.items.length || h.done.length ? `<h2>${esc(t('k.history'))}</h2><p class="vz-muted">${esc(t('k.history_kept'))}</p>${historyHtml(h)}` : ''}`;
  }

  function marksHtml(m) { return m ? `<small>${['sorry', 'address', 'confirm', 'offer'].map((k) => `${m[k] ? '✓' : '○'} ${esc(t('k.m_' + k))}`).join(' · ')}</small>` : ''; }
  function historyHtml(h) {
    const errors = window.ES_CONTENT.grading.errors;
    return `${h.done.length ? `<p>${h.done.map((x) => `<span class="vz-tag">✓ ${esc(ui(x.title))}</span> <small class="vz-muted">${esc(date(x.at))}</small>`).join('<br>')}</p>` : ''}
      ${h.items.map((x) => `<div class="vz-ex"><small>${esc(ui(x.title))} · ${esc(date(x.at))}</small><p lang="${esc(U.support())}">${esc(say(x.prompt))}</p><p class="es" lang="es"><span class="${x.ok ? 'vz-right' : ''}">${esc(x.answer)}</span></p>${x.code && errors[x.code] ? `<small lang="${esc(U.support())}">${esc(say(errors[x.code].message))}</small>` : ''}${!x.ok && x.fix ? `<p class="es vz-right" lang="es">${esc(x.fix)}</p>` : ''}${marksHtml(x.marks)}</div>`).join('')}`;
  }
  async function history(live) {
    const h = await Api.history(); if (!live()) return;
    view.innerHTML = `<h1>${esc(t('k.history'))}</h1>${h.items.length || h.done.length ? historyHtml(h) : `<p class="vz-muted">${esc(t('k.history_empty'))}</p>`}<div class="vz-acts"><button type="button" class="vz-btn" data-go="home">${esc(t('k.back'))}</button></div>`;
  }

  async function review(live) {
    const items = await Api.review(); if (!live()) return;
    let i = 0;
    const next = () => {
      if (i >= items.length) { view.innerHTML = `<div class="vz-end"><div class="ico" aria-hidden="true">✅</div><h1>${esc(t('k.review_done'))}</h1><div class="vz-acts"><button type="button" class="vz-btn pri" data-go="home">${esc(t('k.back'))}</button></div></div>`; return; }
      const x = items[i++];
      view.innerHTML = `<div class="vz-bar"><span>${i}/${items.length}</span><i><b style="width:${Math.round((i - 1) * 100 / items.length)}%"></b></i></div><div id="slot"></div>`;
      card = U.card(view.querySelector('#slot'), x.item, { module: 'career', mic: true, why: ui(x.title), onAttempt: Api.attempt(x.lesson_id, 'review'), onNext: next });
    };
    next();
  }

  view.addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]'), row = e.target.closest('[data-lesson]');
    if (go) show(go.dataset.go);
    else if (row) location.href = 'leccion.html?id=' + encodeURIComponent(row.dataset.lesson);
    else if (e.target.closest('[data-pro]')) app.pro.openPaywall({ feature: 'career' });
  });
  app.pro.onChange(() => { const now = app.pro.locked('career'); if (now === shut) return; shut = now; show(now ? 'home' : screen); });
  U.back(() => { if (screen === 'home') return false; show('home'); return true; });
  show(new URLSearchParams(location.search).get('mode') === 'review' ? 'review' : 'home');
})();
