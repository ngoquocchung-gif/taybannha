(function (root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg', GAP = 8, MIN = 0.35, MAX = 2.5;
  function el(tag, attrs, text) {
    const e = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
    if (text != null) e.textContent = text;
    return e;
  }
  const cut = (s, n) => { const a = Array.from(new Intl.Segmenter().segment(s), (x) => x.segment); return a.length > n ? a.slice(0, n - 1).join('') + '…' : s; };

  root.WordMap = function (host, tree, hooks) {
    const st = { open: hooks.open || '', k: 1, tx: 12, ty: 0 }, svg = el('svg', { class: 'pw-svg', role: 'group', 'aria-label': tree.label }), layer = el('g', {}), nodes = new Map();
    svg.append(layer); host.replaceChildren(svg);
    const probe = el('text', {}); layer.append(probe);
    const f = Math.max(1, (parseFloat(getComputedStyle(probe).fontSize) || 15) / 15), H = 44 * f, X = [0, 200 * f, 420 * f], W = [170 * f, 190 * f, 200 * f];

    function rows() {
      let y = 0; const list = [];
      for (const b of tree.children) {
        const kids = b.id === st.open ? b.children : [], top = y;
        kids.forEach((w) => { list.push({ n: w, level: 2, y: y + H / 2, from: b.id }); y += H + GAP; });
        if (!kids.length) y += H + GAP;
        list.push({ n: b, level: 1, y: kids.length ? (top + y - GAP) / 2 : top + H / 2, from: tree.id });
      }
      list.push({ n: tree, level: 0, y: (y - GAP) / 2 });
      return list;
    }
    function draw(focus) {
      const list = rows(), at = new Map(list.map((r) => [r.n.id, r]));
      layer.replaceChildren(); nodes.clear();
      list.forEach((r) => {
        if (!r.from) return;
        const p = at.get(r.from), x1 = X[p.level] + W[p.level], x2 = X[r.level], m = (x1 + x2) / 2;
        layer.append(el('path', { class: 'pw-link', d: `M${x1},${p.y} C${m},${p.y} ${m},${r.y} ${x2},${r.y}` }));
      });
      list.sort((a, b) => a.level - b.level || a.y - b.y).forEach((r) => {
        const g = el('g', { class: `pw-node l${r.level} ${r.n.state || ''}`, transform: `translate(${X[r.level]},${r.y - H / 2})`, tabindex: '0', role: 'button', 'data-node': r.n.id, 'aria-label': r.n.label + (r.n.sub ? ', ' + r.n.sub : '') });
        if (r.level === 1) g.setAttribute('aria-expanded', String(r.n.id === st.open));
        g.append(el('rect', { width: W[r.level], height: H, rx: 10 }), el('text', { x: 12 * f, y: (r.n.sub ? 19 : 28) * f }, cut(r.n.label, 21)));
        if (r.n.sub) g.append(el('text', { class: 'sub', x: 12 * f, y: 35 * f }, cut(r.n.sub, 28)));
        layer.append(g); nodes.set(r.n.id, { g, r });
      });
      if (focus) center(focus); else place();
    }
    function place() { layer.setAttribute('transform', `translate(${st.tx},${st.ty}) scale(${st.k})`); }
    function zoom(by, cx, cy) {
      const box = svg.getBoundingClientRect(), k = Math.min(MAX, Math.max(MIN, st.k * by)), x = cx == null ? box.width / 2 : cx, y = cy == null ? box.height / 2 : cy;
      st.tx = x - (x - st.tx) * k / st.k; st.ty = y - (y - st.ty) * k / st.k; st.k = k; place();
    }
    function center(id) {
      const hit = nodes.get(id), box = svg.getBoundingClientRect(); if (!hit) return;
      const level = hit.r.level, fit = (box.width - 24) / (X[1] + W[1]);
      st.k = level === 0 ? Math.max(0.6, Math.min(1, fit)) : Math.max(0.8, Math.min(1, st.k));
      st.tx = level === 0 ? 12 : 16 - X[level] * st.k + (level === 2 ? box.width * 0.2 : 0); st.ty = box.height / 2 - hit.r.y * st.k; place();
    }
    function press(id) {
      if (id === tree.id) { st.open = ''; draw(tree.id); return; }
      const branch = tree.children.find((b) => b.id === id);
      if (branch) { st.open = st.open === id ? '' : id; draw(id); hooks.branch(st.open); } else hooks.word(id);
    }
    const touches = new Map(); let moved = false, pinch = 0;
    svg.addEventListener('pointerdown', (e) => { touches.set(e.pointerId, [e.clientX, e.clientY]); moved = false; if (touches.size === 2) { const [a, b] = [...touches.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
    svg.addEventListener('pointermove', (e) => {
      const old = touches.get(e.pointerId); if (!old) return;
      if (!moved && Math.hypot(e.clientX - old[0], e.clientY - old[1]) < 6) return;
      if (!moved) { moved = true; try { svg.setPointerCapture(e.pointerId); } catch (_) { return; } }
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (touches.size === 2) {
        const [a, b] = [...touches.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), box = svg.getBoundingClientRect();
        if (pinch) zoom(d / pinch, (a[0] + b[0]) / 2 - box.left, (a[1] + b[1]) / 2 - box.top); pinch = d; return;
      }
      st.tx += e.clientX - old[0]; st.ty += e.clientY - old[1]; place();
    });
    const up = (e) => { touches.delete(e.pointerId); pinch = 0; };
    svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up); svg.addEventListener('pointerleave', up);
    svg.addEventListener('click', (e) => { const g = e.target.closest('[data-node]'); if (g && !moved) press(g.dataset.node); });
    svg.addEventListener('keydown', (e) => { const g = e.target.closest('[data-node]'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); const id = g.dataset.node; press(id); if (nodes.get(id)) nodes.get(id).g.focus(); } });
    svg.addEventListener('wheel', (e) => { e.preventDefault(); const b = svg.getBoundingClientRect(); zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - b.left, e.clientY - b.top); }, { passive: false });
    draw(st.open || tree.id);
    return { zoom };
  };
})(window);
