'use strict';
(function () {
  const Lx = (k, v) => window.AppI18n.t(k, v);
  Lx.map = (o) => window.AppI18n.lazy(o);
  const LEAD = /^(?:(?:\p{Regional_Indicator}{2}|\p{Extended_Pictographic}️?(?:‍\p{Extended_Pictographic}️?)*|[#*0-9]️?⃣)\s*)+/u;
  const KEEP = new Set(['VIP', 'AI', 'IELTS', 'SAT', 'CEFR', 'UK', 'US', 'TTS', 'API', 'SM-2', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'OK', 'TOEIC', 'Q&A']);
  const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const tmp = document.createElement('div');
  const text = (html) => { tmp.innerHTML = html; return (tmp.textContent || '').replace(/ /g, ' '); };
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

  function sentence(s) {
    s = String(s || '').trim();
    const letters = s.replace(/[^\p{L}]/gu, '');
    if (letters.length < 3 || letters !== letters.toLocaleUpperCase('vi')) return s;
    const out = s.split(/(\s+)/).map((w) => (KEEP.has(w.replace(/[^\p{L}\p{N}&-]/gu, '')) ? w : w.toLocaleLowerCase('vi'))).join('');
    return out.replace(/^(\P{L}*)(\p{L})/u, (m, a, b) => a + b.toLocaleUpperCase('vi'));
  }
  function lead(html) {
    const plain = text(html).trim();
    const m = plain.match(LEAD);
    if (!m) return { emo: '', html: html.trim(), plain };
    const emo = m[0].trim();
    let rest = html;
    for (const ch of emo.split(/\s+/)) rest = rest.replace(ch, '');
    rest = rest.replace(/<(b|i|u|strong|em)>\s*<\/\1>/g, '').trim();
    return { emo: emo.split(/\s+/)[0], emos: emo, html: rest, plain: plain.slice(m[0].length).trim() };
  }
  function titleLike(line) {
    const L = lead(line); const letters = L.plain.replace(/[^\p{L}]/gu, '');
    return !!L.emo && /<b>/.test(L.html) && letters.length >= 4 && letters === letters.toLocaleUpperCase('vi');
  }
  const boldOnly = (html) => /^<b>[^]*<\/b>[:：]?$/.test(html.trim()) && !/<\/b>[^]*<b>/.test(html.trim());

  const THEMES = [
    ['violet', /tu vung|tu moi|6000|vocab|mindmap|flashcard|the tu/], ['blue', /ngu phap|grammar|chu diem|cau truc/],
    ['teal', /listening|luyen nghe|bai nghe|\bnghe\b/], ['pink', /luyen noi|speaking|phat am|hoi thoai|noi /],
    ['orange', /luyen viet|writing|bai viet|email|doan van/], ['amber', /quiz|kiem tra|cau hoi/],
    ['green', /tien do|bao cao|thong ke|streak|ket qua/], ['slate', /cai dat|ho so|lich|gio gui|api key|huong dan/],
  ];
  function themeOf(s) { const f = fold(s); for (const [t, rx] of THEMES) if (rx.test(f)) return t; return 'indigo'; }

  function parseTitle(line) {
    const L = lead(line);
    let t = L.plain.replace(/\*\*/g, '');
    let sub = '', prog = null;
    const parts = t.split(/\s+[·—–|]\s+|\s+-\s+/);
    if (parts.length > 1) { t = parts[0]; sub = parts.slice(1).join(' · '); }
    const pm = (sub || t).match(/(câu|question|từ|bài|phần|lượt|thẻ)\s*(\d+)\s*\/\s*(\d+)/i);
    if (pm) { prog = { cur: +pm[2], total: +pm[3], label: sentence(pm[1]) + ` ${pm[2]}/${pm[3]}` }; if (sub && sub === pm[0]) sub = ''; }
    return { emo: L.emo || '', title: sentence(t), sub: sentence(sub), prog };
  }

  function kv(html, plain) {
    const m = plain.match(/^([^:]{1,32}):\s+(\S.*)$/);
    if (!m || /^https?$/i.test(m[1].trim()) || /[.!?]$/.test(m[1])) return null;
    let at = -1; let depth = 0;
    for (let k = 0; k < html.length; k++) { const c = html[k]; if (c === '<') depth++; else if (c === '>') depth--; else if (c === ':' && depth === 0) { at = k; break; } }
    if (at < 0) return null;
    const value = html.slice(at + 1).trim().replace(/^<\/b>\s*/, '');
    const label = text(html.slice(0, at)).replace(/\*/g, '').trim();
    const sm = m[2].trim().match(/^(\d+(?:[.,]\d+)?)\s*\/\s*(10|100|5)\b/);
    return { label, value, score: sm ? Math.max(0, Math.min(1, parseFloat(sm[1].replace(',', '.')) / +sm[2])) : null };
  }

  function parseBody(lines) {
    const blocks = []; const options = [];
    let last = null; let first = true;
    for (const raw of lines) {
      const plain = text(raw).trim();
      if (!plain) { blocks.push({ t: 'br' }); last = null; continue; }
      if (/^[━─═—_=\-·.]{4,}$/.test(plain)) continue;
      if (/^(#[\p{L}\p{N}_]+\s*)+$/u.test(plain)) continue;
      const om = plain.match(/^([A-F])[.)]\s+(.+)$/);
      if (om) { options.push({ k: om[1], html: raw.replace(/^\s*(<b>)?\s*[A-F][.)]\s*(<\/b>)?\s*/, '') }); continue; }
      const indented = /^(\s{2,}|\t)/.test(raw) || /^[→↳⤷»]/.test(plain);
      if (indented && last && (last.t === 'num' || last.t === 'row')) { (last.sub = last.sub || []).push(raw.trim().replace(/^[→↳⤷»]\s*/, '')); continue; }
      const L = lead(raw);
      if (first && L.emo === '📌' && L.plain.length <= 40) { first = false; blocks.push(last = { t: 'row', emo: L.emo, emos: L.emos, html: L.html, plain: L.plain }); continue; }
      first = false;
      if (/^(✅|❌|❗|🎉|🏆|⭐|🌟)$/.test(L.emo) && L.plain.length <= 70 && !/:\s*(<\/b>)?$/.test(L.html) && (boldOnly(L.html) || /chính xác|đúng|sai|chưa|correct|wrong|xuất sắc|hoàn thành/i.test(L.plain))) {
        blocks.push(last = { t: 'verdict', ok: !/❌|❗/.test(L.emo) && !/chưa đúng|sai rồi|wrong/i.test(L.plain), emo: L.emo, html: L.html }); continue;
      }
      if (/^(question|câu hỏi|câu)\s*\d+\s*[:.]/i.test(L.plain) || (!L.emo && boldOnly(L.html) && /\?\s*(<\/b>)?$/.test(L.html))) { blocks.push(last = { t: 'q', html: L.html.replace(/^(<b>)?\s*(question|câu hỏi|câu)\s*\d+\s*[:.]\s*/i, '$1') }); continue; }
      if (boldOnly(L.html) && L.plain.length <= 64 && !/:\s*\S/.test(L.plain)) { blocks.push(last = { t: 'head', emo: L.emo, html: L.html.replace(/:(<\/b>)?$/, '$1') }); continue; }
      const parts = L.html.split(/\s+·\s+/);
      if (parts.length >= 2) {
        const items = parts.map((p) => { const P = lead(p); const k = kv(P.html, P.plain); return k ? { emo: P.emo, ...k } : null; });
        if (items.every(Boolean)) { blocks.push(last = { t: 'stats', items }); continue; }
      }
      const k = kv(L.html, L.plain);
      if (k && !/^\d+\./.test(L.plain)) {
        const vp = text(k.value).trim();
        if (vp.length > 34 || /\?\s*$/.test(vp) || /_{3,}/.test(vp)) {
          blocks.push({ t: 'head', emo: L.emo, html: esc(k.label) }); blocks.push(last = { t: /\?\s*$|_{3,}/.test(vp) ? 'q' : 'p', html: k.value });
        } else blocks.push(last = { t: 'kv', emo: L.emo, ...k });
        continue;
      }
      if (/^\d+[.)]\s/.test(L.plain) && /^<b>/.test(L.html)) { blocks.push(last = { t: 'num', emo: L.emo, html: L.html }); continue; }
      if (L.emo) { blocks.push(last = { t: 'row', emo: L.emo, emos: L.emos, html: L.html, plain: L.plain }); continue; }
      blocks.push(last = { t: 'p', html: raw.trim() });
    }
    const groups = []; let g = [];
    for (const b of blocks) { if (b.t === 'br') { if (g.length) groups.push(g); g = []; } else if (b.t === 'head' && g.length && g[0].t !== 'head') { groups.push(g); g = [b]; } else g.push(b); }
    if (g.length) groups.push(g);
    return { groups, options };
  }

  function rowClass(b, i) {
    if (b.emo === '📌' && b.plain && b.plain.length <= 40 && i === 0) return 'r-word';
    if (b.emo === '🇻🇳') return 'r-mean';
    if (/^\/[^/]+\/$/.test(b.plain || '')) return 'r-ipa';
    if (b.emo === '💬' || b.emo === '🗨️') return 'r-ex';
    if (b.emo === '💡') return 'r-tip';
    if (b.emo === '⚠️') return 'r-warn';
    return '';
  }

  function renderBlock(b, i) {
    if (b.t === 'p') return el('p', 'p', b.html);
    if (b.t === 'q') return el('div', 'pq', b.html);
    if (b.t === 'head') return el('div', 'shead', `${b.emo ? `<span class="se">${b.emo}</span>` : ''}<span>${b.html}</span>`);
    if (b.t === 'verdict') { const t = text(b.html).trim(); const h = sentence(t) !== t ? esc(sentence(t)) : b.html; return el('div', 'verdict ' + (b.ok ? 'ok' : 'no'), `<span class="ve">${b.ok ? '✓' : '✕'}</span><span>${h}</span>`); }
    if (b.t === 'kv') {
      const d = el('div', 'kv', `${b.emo ? `<span class="ke">${b.emo}</span>` : ''}<span class="kl">${esc(b.label)}</span><span class="kvv">${b.value}</span>`);
      if (b.score != null) d.appendChild(el('i', 'kbar', `<b style="width:${Math.round(b.score * 100)}%"></b>`));
      return d;
    }
    if (b.t === 'stats') {
      const d = el('div', 'statgrid');
      for (const it of b.items) d.appendChild(el('div', 'st', `<b>${it.value}</b><span>${it.emo ? it.emo + ' ' : ''}${esc(it.label)}</span>`));
      return d;
    }
    if (b.t === 'num') {
      const d = el('div', 'num');
      d.appendChild(el('div', 'nh', b.html));
      for (const s of b.sub || []) { const S = lead(s); d.appendChild(el('div', 'ns' + (S.emo === '💬' ? ' ex' : ''), S.html || s)); }
      return d;
    }
    if (b.t === 'row') {
      const d = el('div', 'row ' + rowClass(b, i), `<span class="re">${b.emo}</span><span class="rt">${b.emos && b.emos !== b.emo ? b.emos.slice(b.emo.length).trim() + ' ' : ''}${b.html}</span>`);
      for (const s of b.sub || []) d.appendChild(el('div', 'ns', s));
      return d;
    }
    return el('div', '', '');
  }

  function renderGroups(groups, into) {
    groups.forEach((g, gi) => {
      const head = g[0].t === 'head';
      const onlyP = g.every((b) => b.t === 'p');
      if (onlyP) { const box = el('div', gi === 0 ? 'lead' : 'prose'); g.forEach((b) => box.appendChild(renderBlock(b, 0))); into.appendChild(box); return; }
      if (g.every((b) => b.t === 'q' || b.t === 'p') && g[0].t === 'q') { g.forEach((b) => into.appendChild(renderBlock(b, 0))); return; }
      if (g.length === 1 && g[0].t === 'verdict') { into.appendChild(renderBlock(g[0], 0)); return; }
      if (g.length === 1 && g[0].t === 'stats') { into.appendChild(renderBlock(g[0], 0)); return; }
      const word = g[0].t === 'row' && rowClass(g[0], 0) === 'r-word';
      const card = el('section', 'scard' + (head ? ' has-head' : '') + (word ? ' wordcard' : '') + (g.every((b) => b.t === 'kv') ? ' kvcard' : '') + (g.every((b) => b.t === 'num') ? ' numcard' : ''));
      let ri = 0;
      g.forEach((b) => { card.appendChild(renderBlock(b, b.t === 'row' ? ri++ : -1)); });
      into.appendChild(card);
    });
  }

  const isBack = (b) => /^(◀️|◀|⬅️|🔙|↩️)/u.test(b.text);
  const isNav = (b) => b.callback_data === 'menu:home' || isBack(b) || /quay lại|menu chính|thoát bài|trở về/i.test(b.text)
    || (/^(🏠|❌)/u.test(b.text) && /^menu:/.test(b.callback_data || ''));
  const isChoice = (b) => /^[A-F]$/.test(b.text.trim()) || /^[A-F][.)]\s+\S/.test(b.text.trim());
  function splitBtn(t) { const m = String(t).match(LEAD); return m ? { ic: m[0].trim(), label: t.slice(m[0].length).trim() || t } : { ic: '', label: t.trim() }; }

  function wordList(words, pl, voice, accent) {
    const box = el('div', 'v6words');
    const timed = !!(pl && pl.playRange) && words.every((w) => Number.isFinite(w.s) && Number.isFinite(w.e) && w.e > w.s);
    const live = !pl && !!voice && words.every((w) => w.id);
    const tap = timed || live;
    if (tap) box.appendChild(el('div', 'v6tip', esc(Lx('pretty.full.bam_tu_de_nghe'))));
    const grid = el('div', 'v6grid');
    const chips = words.map((w, i) => {
      const c = el(tap ? 'button' : 'span', 'v6w', `<i>${i + 1}</i>${esc(w.w)}`);
      if (tap) c.type = 'button';
      if (timed) c.onclick = () => pl.playRange(w.s, w.e);
      if (live) c.onclick = () => voice.play([w], accent, (k) => c.classList.toggle('on', k === 0));
      grid.appendChild(c);
      return c;
    });
    box.appendChild(grid);
    if (timed) {
      let on = -1;
      const mark = () => {
        const t = pl.audio.currentTime * 1000;
        const k = pl.audio.paused ? -1 : words.findIndex((w) => t >= w.s - 40 && t <= w.e + 80);
        if (k === on) return;
        if (on >= 0) chips[on].classList.remove('on');
        if (k >= 0) chips[k].classList.add('on');
        on = k;
      };
      pl.audio.addEventListener('timeupdate', mark);
      pl.audio.addEventListener('pause', mark);
    }
    if (live) {
      const all = el('button', 'pbtn primary v6play', `<span class="bi">▶</span><span>${esc(Lx('pretty.full.nghe_bai'))}</span>`);
      all.type = 'button';
      let on = false;
      all.onclick = () => {
        if (on) { voice.stop(); return; }
        on = true;
        voice.play(words, accent, (k) => {
          chips.forEach((c, i) => c.classList.toggle('on', i === k));
          if (k < 0) on = false;
          all.querySelector('.bi').textContent = on ? '❚❚' : '▶';
          return all.isConnected && all.offsetParent !== null;
        });
      };
      box.insertBefore(all, box.firstChild);
    }
    return box;
  }

  function full(m, ctx) {
    const raw = m.kind === 'text' ? m.text : m.caption;
    const html = raw ? ctx.format(raw, m.parse_mode) : '';
    const wrap = el('div', 'pscreen');
    let lines = html.split('\n');
    while (lines.length && !text(lines[0]).trim()) lines.shift();
    const hasPre = /<pre/.test(html);
    let T = { emo: '', title: '', sub: '', prog: null };
    if (lines.length && !hasPre) {
      const L0 = lead(lines[0]);
      if (/^(✅|❌|❗|🎉)$/.test(L0.emo) && L0.plain.length <= 48) {
        const idx = lines.findIndex((x, i) => i > 0 && titleLike(x));
        if (idx > 0) { T = parseTitle(lines[idx]); lines = lines.slice(0, idx).concat(lines.slice(idx + 1)); }
      } else if (/^[^:]{1,32}:\s+\S/.test(L0.plain) && !titleLike(lines[0])) {
      } else { T = parseTitle(lines[0]); lines = lines.slice(1); }
    }
    const theme = themeOf((T.title || '') + ' ' + ((m.reply_markup && m.reply_markup.inline_keyboard) || []).flat().map((b) => b.callback_data || '').join(' '));
    wrap.dataset.theme = theme;

    const kbAll = ((m.reply_markup && m.reply_markup.inline_keyboard) || []).map((r) => r.filter((b) => b && b.text));
    const flat = kbAll.flat();
    const navs = flat.filter(isNav);
    const choiceBtns = flat.filter((b) => !isNav(b) && isChoice(b));
    const chipRows = kbAll.filter((r) => r.length >= 3 && r.every((b) => !isNav(b) && !isChoice(b) && text(b.text).replace(LEAD, '').length <= 8));
    const inChips = new Set(chipRows.flat());
    const acts = flat.filter((b) => !isNav(b) && !isChoice(b) && !inChips.has(b));

    const P = hasPre ? { groups: [], options: [] } : parseBody(lines);
    const bodyLen = P.groups.reduce((n, g) => n + g.length, 0);
    const menuMode = acts.length >= 4 && bodyLen <= 3 && !choiceBtns.length;

    if (T.title || T.emo) {
      const hero = el('header', 'phero' + (menuMode ? ' big' : ''));
      hero.innerHTML = `<div class="hico">${T.emo || '📘'}</div><div class="htx"><h2>${esc(T.title || '')}</h2>${T.sub ? `<div class="hsub">${esc(T.sub)}</div>` : ''}</div>`;
      if (T.prog) hero.appendChild(el('div', 'hprog', `<span>${esc(T.prog.label)}</span><i><b style="width:${Math.round(T.prog.cur / Math.max(1, T.prog.total) * 100)}%"></b></i>`));
      wrap.appendChild(hero);
    }
    if (m.blob && m.kind === 'photo') { const img = el('img', 'pphoto'); img.src = URL.createObjectURL(m.blob); img.onclick = () => ctx.zoom(img.src); wrap.appendChild(img); }
    let pl = null;
    if (m.blob && (m.kind === 'audio' || m.kind === 'voice')) { pl = ctx.player(m.blob, audioTitle(m) || Lx('pretty.full.nghe_bai')); wrap.appendChild(pl); }
    if (m.blob && m.kind === 'document') { const a = el('a', 'pdoc', `📎 ${esc(m.filename || Lx('pretty.full.tep_dinh_kem'))}`); a.href = URL.createObjectURL(m.blob); a.download = m.filename || 'file'; wrap.appendChild(a); }

    const body = el('div', 'pbody');
    const list = m.meta && m.meta.v6list;
    if (list && Array.isArray(list.words) && list.words.length) body.appendChild(wordList(list.words, pl, ctx.words, list.accent));
    else if (hasPre) body.appendChild(el('div', 'prose pre', html));
    else renderGroups(P.groups, body);
    body.querySelectorAll('.spoiler').forEach((s) => { s.onclick = () => s.classList.toggle('open'); });
    wrap.appendChild(body);

    if (choiceBtns.length) {
      const box = el('div', 'choices');
      for (const b of choiceBtns) {
        const k = b.text.trim().charAt(0);
        const o = P.options.find((x) => x.k === k);
        const label = o ? o.html : esc(b.text.trim().replace(/^[A-F][.)]\s*/, ''));
        const c = el('button', 'choice', `<span class="ck">${esc(k)}</span><span class="cl">${label || esc(b.text)}</span>`);
        c.onclick = () => ctx.press(m, b, c);
        box.appendChild(c);
      }
      wrap.appendChild(box);
    } else if (P.options.length) {
      const box = el('div', 'choices static');
      for (const o of P.options) box.appendChild(el('div', 'choice', `<span class="ck">${esc(o.k)}</span><span class="cl">${o.html}</span>`));
      body.appendChild(box);
    }
    for (const r of chipRows) {
      const box = el('div', 'segs');
      for (const b of r) { const on = /^✅/.test(b.text); const c = el('button', 'seg' + (on ? ' on' : ''), esc(b.text.replace(/^✅\s*/, ''))); c.onclick = () => ctx.press(m, b, c); box.appendChild(c); }
      wrap.appendChild(box);
    }
    if (acts.length) {
      const box = el('div', menuMode ? 'pgrid' : 'pacts');
      acts.forEach((b, i) => {
        const S = splitBtn(b.text);
        let c;
        if (menuMode) c = el('button', 'ptile' + (b.web_app ? ' wa' : ''), `<span class="ti">${S.ic || '•'}</span><span class="tl">${esc(S.label)}</span>${b.web_app ? '<span class="ext">↗</span>' : ''}`);
        else if (i === 0 && !b.web_app) c = el('button', 'pbtn primary', `${S.ic ? `<span class="bi">${S.ic}</span>` : ''}<span>${esc(S.label)}</span>`);
        else c = el('button', 'pbtn' + (b.web_app ? ' wa' : '') + (S.label.length > 20 ? ' wide' : ''), `${S.ic ? `<span class="bi">${S.ic}</span>` : ''}<span class="bl">${esc(S.label)}</span>${b.web_app ? '<span class="ext">↗</span>' : ''}`);
        c.onclick = () => ctx.press(m, b, c);
        box.appendChild(c);
      });
      wrap.appendChild(box);
    }
    if (navs.length) {
      const box = el('div', 'pnav');
      for (const b of navs) {
        const S = splitBtn(b.text);
        const home = !isBack(b) && b.callback_data === 'menu:home';
        const c = el('button', 'navb', `<span>${home ? '⌂' : '‹'}</span> ${esc(S.label)}`);
        c.onclick = () => ctx.press(m, b, c);
        box.appendChild(c);
      }
      wrap.appendChild(box);
    }
    return { el: wrap, title: T.title, emo: T.emo, prog: T.prog, theme, menu: menuMode, choices: choiceBtns.length, wantsInput: wantsInput(text(html), choiceBtns.length, acts.length, T.title) };
  }

  function wantsInput(plain, nChoices, nActs, title) {
    if (nChoices) return false;
    if (/(ket qua|result|feedback|nhan xet|thong ke|tien do|bao cao|huong dan|cai dat)/.test(fold(title))) return false;
    if (/tu kiem tra|tu nho|tu tra loi trong dau/.test(fold(plain))) return false;
    const f = fold(plain);
    return /(hay (tra loi|viet|noi|go|nhap|dat (mot )?cau)|tra loi bang|gui (cau|bai|doan|tin|voice|giong|ban ghi)|go (cau|tu|dap an)|viet (bang|mot|hai|lai|bai|doan|cau)|ghi am|bam (nut )?🎙|giu (nut )?mic|writing task|your turn|reply in english|tell me about|send me)/.test(f)
      || (nActs === 0 && /\?\s*$/.test(plain.trim()));
  }

  function audioTitle(m) {
    const cap = text(m.caption ? m.caption.replace(/\*\*/g, '') : '').split('\n').find((x) => x.trim()) || m.title || '';
    const parts = cap.replace(LEAD, '').split(/\s+·\s+/).map((s) => s.trim()).filter((s) => s && !/\b(voice|tts|gemini|edge|groq|neural)\b/i.test(s) && !/^[A-Z][a-z]+$/.test(s));
    return sentence(parts.join(' · ').slice(0, 80));
  }
  const isCaptionOnly = (m) => (m.kind === 'audio' || m.kind === 'voice') && !(m.reply_markup && m.reply_markup.inline_keyboard && m.reply_markup.inline_keyboard.length) && text(m.caption || '').trim().split('\n').filter((x) => x.trim()).length <= 1;

  function summary(m, ctx) {
    const raw = m.kind === 'text' ? m.text : m.caption;
    const html = raw ? ctx.format(raw, m.parse_mode) : '';
    const first = html.split('\n').find((x) => text(x).trim()) || '';
    const T = parseTitle(first);
    const d = el('button', 'psum', `<span class="se">${T.emo || '📄'}</span><span class="st">${esc(T.title || Lx('pretty.summary.phan_truoc'))}${T.sub ? ` · ${esc(T.sub)}` : ''}</span><span class="sx">${Lx('pretty.summary.xem_lai')}</span>`);
    return d;
  }

  window.Pretty = { full, summary, audioTitle, isCaptionOnly, isBack, parseTitle, sentence, themeOf, lead, text };
})();
