const keep = (n) => n !== null && n !== undefined && n !== false;
if (typeof Element !== 'undefined' && !Element.prototype.__v6Patched) {
  const _append = Element.prototype.append;
  const _replace = Element.prototype.replaceChildren;
  Element.prototype.append = function append(...nodes) { return _append.apply(this, nodes.flat(Infinity).filter(keep)); };
  Element.prototype.replaceChildren = function replaceChildren(...nodes) { return _replace.apply(this, nodes.flat(Infinity).filter(keep)); };
  Element.prototype.__v6Patched = true;
}

export const Lx = (k, v) => window.AppI18n.t(k, v);
Lx.map = (o) => window.AppI18n.lazy(o);
export const errText = (e) => (window.AppWebView && window.AppWebView.errorText ? window.AppWebView.errorText(e) : Lx('wp.error'));

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

export function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();
}

export function shuffle(arr, rnd = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function sample(arr, n, rnd = Math.random) { return shuffle(arr, rnd).slice(0, n); }

export function pct(a, b) { return b ? Math.round((100 * a) / b) : 0; }

export function dayKey(ts = Date.now() / 1000, tzHours = 7) {
  const d = new Date((ts + tzHours * 3600) * 1000);
  return d.toISOString().slice(0, 10);
}

export function fmtWhen(ts) {
  if (!ts) return '—';
  const diff = ts - Date.now() / 1000;
  if (diff <= 0) return Lx('v6.util.den_han');
  if (diff < 3600) return Lx('v6.util.phut_nua', { num: Math.ceil(diff / 60) });
  if (diff < 86400) return Lx('v6.util.gio_nua', { num: Math.round(diff / 3600) });
  return Lx('v6.util.ngay_nua', { num: Math.round(diff / 86400) });
}

let toastTimer = null;
export function toast(msg, ms = 2400) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const t = h('div', { class: 'toast', role: 'status' }, msg);
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), ms);
}

export function modal(content, { closable = true } = {}) {
  const bg = h('div', { class: 'modal-bg' });
  bg.dataset.closable = closable ? '1' : '0';
  const box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' }, content);
  bg.append(box);
  const close = () => bg.remove();
  if (closable) bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
  document.body.append(bg);
  return { close, box };
}

export function askConfirm(message) {
  const W = window.AppWebView;
  return new Promise((res) => { if (W && W.showConfirm) W.showConfirm(message, (ok) => res(!!ok)); else res(window.confirm(message)); });
}
export function askChoice(p) {
  const W = window.AppWebView;
  return new Promise((res) => {
    if (W && W.showPopup) W.showPopup(p, (id) => res(id || 'cancel'));
    else res(window.confirm((p.title ? p.title + '\n\n' : '') + (p.message || '')) ? p.buttons[0].id : 'cancel');
  });
}
export function askText(title, placeholder = '', okText = Lx('v6.util.luu')) {
  return new Promise((res) => {
    let done = false;
    const input = h('input', { type: 'text', placeholder, maxlength: 60, 'aria-label': title, style: { width: '100%' } });
    const finish = (v) => { if (done) return; done = true; m.close(); res(v); };
    const form = h('form', { onsubmit: (e) => { e.preventDefault(); finish(input.value.trim()); } },
      h('h3', {}, title), input,
      h('div', { class: 'row', style: { marginTop: '14px' } },
        h('button', { class: 'btn', type: 'button', onclick: () => finish('') }, Lx('v6.util.huy')),
        h('button', { class: 'btn pri', type: 'submit' }, okText)));
    const m = modal(form);
    m.box.parentElement.addEventListener('click', (e) => { if (e.target === m.box.parentElement) finish(''); });
    setTimeout(() => input.focus(), 60);
  });
}

export function cefrChip(level) { return h('span', { class: `chip cefr ${level}` }, level); }

export function bar(value, total, color) {
  const p = total ? Math.min(100, (100 * value) / total) : 0;
  return h('div', { class: 'bar', title: `${value}/${total}` }, h('i', { style: { width: `${p}%`, background: color || '' } }));
}

export function escapeRegExp(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

export function wordForms(w) {
  w = w.toLowerCase();
  const f = [w, w + 's', w + 'es', w + 'ed', w + 'd', w + 'ing', w + 'er', w + 'est', w + 'ly'];
  if (w.endsWith('e')) f.push(w.slice(0, -1) + 'ing', w.slice(0, -1) + 'ed');
  if (w.endsWith('y')) f.push(w.slice(0, -1) + 'ies', w.slice(0, -1) + 'ied', w.slice(0, -1) + 'ily');
  if (/[^aeiou][aeiou][^aeiouwxy]$/.test(w)) f.push(w + w.slice(-1) + 'ing', w + w.slice(-1) + 'ed');
  return f;
}

export function blankWord(sentence, word) {
  if (!sentence) return null;
  if (word.includes(' ')) {
    const re = new RegExp(escapeRegExp(word).replace(/\\? /g, '\\s+'), 'i');
    return re.test(sentence) ? sentence.replace(re, '_____') : null;
  }
  const forms = wordForms(word).sort((a, b) => b.length - a.length).map(escapeRegExp).join('|');
  const re = new RegExp(`(^|[^A-Za-z'])(${forms})(?![A-Za-z])`, 'i');
  if (!re.test(sentence)) return null;
  return sentence.replace(re, (m, p1) => `${p1}_____`);
}
