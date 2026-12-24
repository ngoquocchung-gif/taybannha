(function (root) {
  'use strict';
  const plain = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/n\u0303/g, 'ñ').replace(/[\u0300-\u036f]/g, '').normalize('NFC');
  const loose = (s) => plain(s).replace(/ñ/g, 'n');
  const tidy = (s) => String(s || '').toLowerCase().normalize('NFC').replace(/[¿?¡!.,;:"“”«»]/g, ' ').replace(/\s+/g, ' ').trim();
  const side = (v, locale) => (v && v[locale] ? v[locale] : v);
  const text = (item, locale) => side(item.es, locale);
  const both = (item) => (typeof item.es === 'string' ? [item.es] : Object.values(item.es));
  const bare = (s) => s.replace(/^(el|la|los|las) /, '');

  function shuffle(list, rnd) {
    const a = list.slice(), r = rnd || Math.random;
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  function search(items, query, lang) {
    const q = loose(tidy(query)); if (!q) return [];
    const rank = (x) => {
      const es = both(x).concat(x.fem ? both(x.fem) : []).flatMap((s) => [loose(tidy(s)), loose(tidy(bare(s)))]);
      const forms = [].concat(x.noun ? (x.noun.pl ? [x.noun] : Object.values(x.noun)).map((n) => n.pl) : [], (x.verb && x.verb.present) || [], x.adj ? [x.adj.pl, x.adj.f] : []).filter(Boolean).map((s) => loose(tidy(s)));
      const mean = loose(tidy(x.gloss[lang] || x.gloss.en));
      if (es.includes(q)) return 0;
      if (forms.includes(q)) return 1;
      if (es.some((s) => s.startsWith(q))) return 2;
      if (mean.split(/[ ,;()]+/).includes(q) || mean === q) return 3;
      if (es.some((s) => s.includes(q)) || mean.includes(q)) return 4;
      return 9;
    };
    return items.map((x, i) => ({ x, i, r: rank(x) })).filter((y) => y.r < 9).sort((a, b) => a.r - b.r || a.i - b.i).map((y) => y.x);
  }

  function options(items, item, value, rnd) {
    const right = value(item), out = [], kin = (x) => x.branch === item.branch, alike = (x) => x.pos === item.pos;
    for (const fits of [(x) => kin(x) && alike(x), (x) => kin(x) || alike(x), () => true]) {
      if (out.length === 3) break;
      for (const x of shuffle(items.filter(fits), rnd)) {
        const v = value(x);
        if (x.id !== item.id && v !== right && !out.includes(v)) out.push(v);
        if (out.length === 3) break;
      }
    }
    return shuffle([right].concat(out), rnd);
  }

  function question(items, item, n, env) {
    const kinds = ['mean', 'gap', 'form'].concat(env.sound ? ['hear'] : [], item.noun && !(side(item.noun, env.locale).g === 'f' && side(item.noun, env.locale).art === 'el') ? ['art'] : []);
    const kind = kinds[n % kinds.length], t = text(item, env.locale), gloss = (x) => x.gloss[env.lang] || x.gloss.en, noun = item.noun && side(item.noun, env.locale);
    if (kind === 'mean') return { kind, item, show: t, options: options(items, item, gloss, env.rnd), right: gloss(item) };
    if (kind === 'art') return { kind, item, show: noun.w, options: ['el', 'la'], right: noun.art };
    if (kind === 'gap') { const e = side(item.ex.t, env.locale); return { kind, item, before: e.es.slice(0, e.at[0]), after: e.es.slice(e.at[1]), right: e.es.slice(e.at[0], e.at[1]) }; }
    return { kind, item, show: kind === 'form' ? gloss(item) : '', options: options(items, item, (x) => text(x, env.locale), env.rnd), right: t };
  }

  function typed(q, answer) {
    const got = tidy(answer), want = tidy(q.right);
    if (!got) return 'empty';
    if (got === want) return 'ok';
    if (loose(got) === loose(want)) return 'accent';
    return typeof q.item.es !== 'string' && both(q.item).some((s) => loose(tidy(bare(s))) === loose(bare(got))) ? 'region' : 'wrong';
  }

  function explain(item, lang, told) {
    if (!told) return item;
    item.gloss[lang] = told.g; item.ex[lang] = told.e;
    if (item.note && told.n) item.note[lang] = told.n;
    return item;
  }

  root.WordCore = { explain, plain, loose, tidy, side, text, both, bare, shuffle, search, options, question, typed };
})(typeof window === 'undefined' ? globalThis : window);
