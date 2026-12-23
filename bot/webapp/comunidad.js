(function () {
  'use strict';
  const U = window.EsUI, I = window.AppI18n, app = window.AppWebView, C = window.CommunityLib, Files = window.LessonFiles, { esc } = U;
  const t = (k, v) => I.t('cl.' + k, v), view = document.getElementById('view'), LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], HIDDEN = 'vz_cl_hidden';
  const f = { q: '', cefr: '', has_audio: false, has_image: false }, covers = new Map();
  let rows = [], cursor = '', mine = new Set(), turn = 0, open = null;

  const title = (x) => x.local_title || x.title;
  async function local() { mine = new Set((await Files.all()).map((x) => x.lessonId)); }

  function list() {
    open = null; app.setTitle(t('title'));
    const s = C.state();
    view.innerHTML = `<h1 tabindex="-1">${esc(t('title'))}</h1><p class="vz-muted">${esc(t('sub'))}</p>
      ${s.enabled ? `<label class="vz-check"><input type="checkbox" id="share"${s.consent ? ' checked' : ''}><span><b>${esc(t('auto'))}</b><small>${esc(t('auto_sub'))}</small></span></label>
      <div class="vz-find"><input type="search" id="q" value="${esc(f.q)}" placeholder="${esc(t('find'))}" aria-label="${esc(t('find'))}" autocomplete="off"></div>
      <div class="vz-pick" role="group" aria-label="${esc(t('level'))}">${LEVELS.map((l) => `<button type="button" data-level="${l}" aria-pressed="${f.cefr === l}">${l}</button>`).join('')}</div>
      <div class="vz-pick" role="group">${['has_audio', 'has_image'].map((k) => `<button type="button" data-flag="${k}" aria-pressed="${f[k]}">${esc(t(k))}</button>`).join('')}</div><div id="rows" aria-live="polite"></div>` : `<p class="vz-note">${esc(t('off'))}</p>`}`;
    if (!s.enabled) return;
    const q = view.querySelector('#q'); let wait = 0;
    q.oninput = () => { clearTimeout(wait); wait = setTimeout(() => { f.q = q.value.trim(); load(true); }, 400); };
    view.querySelector('#share').onchange = (e) => { app.community.setConsent(e.target.checked); U.toast(t(e.target.checked ? 'on' : 'off_done')); if (e.target.checked) C.shareAll().catch((x) => console.warn('[community]', x)); };
    view.querySelectorAll('[data-level]').forEach((b) => { b.onclick = () => { f.cefr = f.cefr === b.dataset.level ? '' : b.dataset.level; view.querySelectorAll('[data-level]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.level === f.cefr))); load(true); }; });
    view.querySelectorAll('[data-flag]').forEach((b) => { b.onclick = () => { f[b.dataset.flag] = !f[b.dataset.flag]; b.setAttribute('aria-pressed', String(f[b.dataset.flag])); load(true); }; });
    if (rows.length) draw(); else load(true);
  }
  async function load(reset) {
    const n = ++turn; if (reset) { rows = []; cursor = ''; }
    const box = view.querySelector('#rows'); if (box && !rows.length) box.innerHTML = `<p class="vz-muted">${esc(t('loading'))}</p>`;
    const r = await C.call('search', Object.assign({ support: U.support(), region: U.locale(), cursor }, f)); await local();
    if (n !== turn || open) return;
    if (!r.ok) { view.querySelector('#rows').innerHTML = `<p class="vz-note" role="alert">${esc(C.message(r))}</p><div class="vz-acts"><button type="button" class="vz-btn" id="retry">${esc(t('retry'))}</button></div>`; view.querySelector('#retry').onclick = () => load(true); return; }
    const hidden = U.store.get(HIDDEN, []);
    rows = rows.concat(r.items.filter((x) => !hidden.includes(x.id))); cursor = r.next_cursor || ''; draw();
  }
  function draw() {
    const box = view.querySelector('#rows');
    box.innerHTML = rows.length ? `<ul class="vz-rows">${rows.map((x) => `<li><button type="button" class="vz-row" data-id="${esc(x.id)}"><span class="ic" aria-hidden="true">🌍</span><span class="tx"><b>${esc(title(x))}</b><small>${esc(x.cefr)}${x.local_goal ? ' · ' + esc(x.local_goal) : ''}</small>${x.has_audio ? `<span class="vz-tag">🔊 ${esc(t('has_audio'))}</span>` : ''}</span>${mine.has('com-' + x.id) ? `<span class="vz-tag">✓ ${esc(t('saved'))}</span>` : ''}</button></li>`).join('')}</ul>${cursor ? `<div class="vz-acts"><button type="button" class="vz-btn" id="more">${esc(t('more'))}</button></div>` : ''}` : `<p class="vz-muted">${esc(t('empty'))}</p>`;
    box.querySelectorAll('[data-id]').forEach((b) => { b.onclick = () => detail(rows.find((x) => x.id === b.dataset.id)); });
    const more = box.querySelector('#more'); if (more) more.onclick = () => load(false);
  }
  async function cover(x) {
    if (!x.cover_url) return;
    if (!covers.has(x.cover_url)) { const b = await C.call('blob', x.cover_url); if (!b || !(b.size > 0)) return; covers.set(x.cover_url, URL.createObjectURL(b)); }
    const box = view.querySelector('#cover'); if (open === x && box) box.innerHTML = `<img class="vz-hero" src="${covers.get(x.cover_url)}" alt="">`;
  }
  function detail(x) {
    open = x; const id = 'com-' + x.id, have = mine.has(id);
    app.setTitle(t('title'));
    view.innerHTML = `<div id="cover"></div><h1 tabindex="-1">${esc(title(x))}</h1>${x.local_title ? `<p class="vz-muted" lang="es">${esc(x.title)}</p>` : ''}<p>${esc(x.cefr)}${x.local_goal ? ' · ' + esc(x.local_goal) : ''}</p>${x.has_texts ? '' : `<p class="vz-note">${esc(t('other', { support: I.nameOf(U.support()) }))}</p>`}
      <div class="vz-acts"><button type="button" class="vz-btn pri" id="get">${esc(t(have ? 'learn' : 'get'))}</button><button type="button" class="vz-btn" id="report">${esc(t('report'))}</button></div><p class="vz-muted" id="msg" role="status"></p><div id="why"></div>`;
    window.scrollTo(0, 0); cover(x);
    const msg = (text) => { const el = view.querySelector('#msg'); if (el) el.textContent = text; }, go = () => { location.href = 'leccion.html?id=' + encodeURIComponent(id); };
    view.querySelector('#get').onclick = async (e) => {
      if (mine.has(id)) { go(); return; }
      e.target.disabled = true; msg(t('getting'));
      const r = await C.download(x.id).catch(() => ({ ok: false }));
      if (open !== x) return;
      if (r.ok) go(); else { e.target.disabled = false; msg(C.message(r)); }
    };
    view.querySelector('#report').onclick = () => {
      const box = view.querySelector('#why');
      box.innerHTML = `<h2>${esc(t('report_q'))}</h2><div class="vz-pick">${['wrong', 'inappropriate', 'private', 'copyright'].map((k) => `<button type="button" data-why="${k}">${esc(t('r_' + k))}</button>`).join('')}</div>`;
      box.scrollIntoView({ block: 'nearest' });
      box.querySelectorAll('button').forEach((b) => { b.onclick = async () => {
        box.querySelectorAll('button').forEach((y) => { y.disabled = true; });
        const r = await C.call('report', { target_type: 'master', target_id: x.id, reason: b.dataset.why, support_lang: U.support() });
        if (!r.ok) { box.innerHTML = ''; msg(C.message(r)); return; }
        U.store.set(HIDDEN, U.store.get(HIDDEN, []).concat(x.id).slice(-500)); rows = rows.filter((y) => y !== x); list(); U.toast(t('reported'));
      }; });
    };
  }
  U.back(() => { if (!open) return false; list(); return true; });
  window.addEventListener('app-lang', () => { rows = []; list(); });
  list();
})();
