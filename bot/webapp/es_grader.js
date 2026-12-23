(function (root) {
  'use strict';
  const PRONOUNS = ['yo', 'tú', 'él', 'ella', 'usted', 'nosotros', 'nosotras', 'vosotros', 'vosotras', 'ellos', 'ellas', 'ustedes'];
  const nfc = (s) => String(s == null ? '' : s).normalize('NFC');
  const normalize = (s) => nfc(s).toLowerCase().replace(/[¿?¡!.,;:"“”«»()…'‘’\-–—/]/g, ' ').replace(/\s+/g, ' ').trim();
  const foldAcute = (s) => nfc(s).normalize('NFD').replace(/[\u0301\u0308]/g, '').normalize('NFC');
  const foldAll = (s) => nfc(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC');
  const quote = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function compiler(slots) {
    const cache = new Map();
    function parse(src, fold) {
      const words = new Set();
      let i = 0;
      const put = (phrase) => phrase.split(' ').map((w) => { words.add(w); return ' ' + quote(fold ? foldAll(w) : w); }).join('');
      function alts(end) {
        const out = [''];
        while (i < src.length && src[i] !== end) {
          const c = src[i];
          if (c === ' ') i++;
          else if (c === '|') { i++; out.push(''); }
          else if (c === '[') { i++; const x = alts(']'); i++; out[out.length - 1] += `(?:${x})?`; }
          else if (c === '(') { i++; const x = alts(')'); i++; out[out.length - 1] += `(?:${x})`; }
          else if (c === '{') { const j = src.indexOf('}', i), name = src.slice(i + 1, j); i = j + 1; out[out.length - 1] += `(?:${slots[name].map(put).join('|')})`; }
          else { let j = i; while (j < src.length && !' |[](){}'.includes(src[j])) j++; const w = src.slice(i, j); i = j; out[out.length - 1] += w === '_' ? ' [^ ]+' : put(w); }
        }
        return out.join('|');
      }
      const body = alts('');
      return { rx: new RegExp(`^(?:${body})$`), words };
    }
    return (src, fold) => {
      const k = (fold ? '~' : '=') + src;
      if (!cache.has(k)) cache.set(k, parse(src, fold));
      return cache.get(k);
    };
  }

  function create(content) {
    const D = content.grading, V = content.verbs.verbs, ITEMS = content.bank.items;
    const compile = compiler(D.slots);
    const nounOf = (w) => D.nouns[w] || null;
    const nounFold = {};
    Object.keys(D.nouns).forEach((w) => { nounFold[foldAll(w)] = D.nouns[w]; });
    const formIndex = new Map();
    Object.entries(V).forEach(([verb, tenses]) => Object.entries(tenses).forEach(([tense, forms]) => {
      if (Array.isArray(forms)) forms.forEach((form, person) => { if (!formIndex.has(form)) formIndex.set(form, []); formIndex.get(form).push({ verb, tense, person }); });
    }));

    function accepts(item, text) {
      const hit = (item.accept || []).find((a) => compile(a.p, false).rx.test(' ' + text));
      if (hit) return { tag: hit.tag || '', p: hit.p, fold: false };
      const soft = (item.accept || []).find((a) => compile(a.p, true).rx.test(' ' + foldAll(text)));
      return soft ? { tag: soft.tag || '', p: soft.p, fold: true } : null;
    }
    function ruleFor(item, text) {
      return (item.errors || []).find((e) => compile(e.p, true).rx.test(' ' + foldAll(text))) || null;
    }
    function markCode(found, fix) {
      if (foldAcute(found) !== foldAcute(fix)) return 'enye';
      return fix.includes('ü') && !found.includes('ü') ? 'diaeresis' : 'accent_mark';
    }
    function accentFixes(p, text) {
      const words = compile(p, false).words, map = {};
      [...words].sort().forEach((w) => { if (foldAll(w) !== w) map[foldAll(w)] = w; });
      const out = [];
      const fixed = text.split(' ').map((t) => {
        const w = map[foldAll(t)];
        if (w && w !== t && !words.has(t)) { out.push({ code: markCode(t, w), found: t, fix: w }); return w; }
        return t;
      });
      if (compile(p, false).rx.test(' ' + fixed.join(' '))) return out;
      out.length = 0;
      text.split(' ').forEach((t) => { const w = map[foldAll(t)]; if (w && w !== t) out.push({ code: markCode(t, w), found: t, fix: w }); });
      return out;
    }

    function agreement(text) {
      const t = text.split(' '), errs = [];
      const articleFor = (art, g, n) => {
        const definite = ['el', 'la', 'los', 'las'].includes(art);
        return Object.keys(D.articles).find((a) => ['el', 'la', 'los', 'las'].includes(a) === definite && D.articles[a][0] === g && D.articles[a][1] === n);
      };
      let last = null, at = -9;
      for (let i = 0; i < t.length; i++) {
        const noun = nounFold[foldAll(t[i])];
        if (noun) {
          last = noun; at = i;
          const art = i ? D.articles[t[i - 1]] : null;
          if (art) {
            const word = art[1] !== noun.n && noun.o ? noun.o : t[i];
            const g = D.stressedA.includes(word) ? 'm' : noun.g;
            const want = articleFor(t[i - 1], g, art[1]);
            if (want && (want !== t[i - 1] || word !== t[i])) { errs.push({ code: word !== t[i] ? 'agreement_number' : 'agreement_gender', found: `${t[i - 1]} ${t[i]}`, fix: `${want} ${word}` }); t[i - 1] = want; t[i] = word; }
            if (art[1] !== noun.n) last = D.nouns[word] || noun;
          }
          continue;
        }
        const row = D.adjectives.find((r) => r.some((f) => foldAll(f) === foldAll(t[i])));
        if (row && last && i - at <= 4) {
          const want = row[(last.n === 'p' ? 2 : 0) + (last.g === 'f' ? 1 : 0)];
          if (foldAll(want) !== foldAll(t[i])) { errs.push({ code: 'agreement_gender', found: t[i], fix: want }); t[i] = want; }
        }
      }
      for (let i = 0; i < t.length; i++) {
        const m = /^(gusta|encanta)(n?)$/.exec(t[i]);
        if (!m) continue;
        const rest = t.slice(i + 1), cut = rest.findIndex((w) => D.articles[w]), next = rest[cut];
        if (cut < 0 || rest.slice(0, cut).some((w) => /[aei]r(se)?$/.test(w))) continue;
        const want = m[1] + (D.articles[next][1] === 'p' ? 'n' : '');
        if (want !== t[i]) { errs.push({ code: 'gustar_number', found: t[i], fix: want }); t[i] = want; }
      }
      return { text: t.join(' '), errs };
    }
    function verbRepair(item, text) {
      const t = text.split(' ');
      for (const same of [true, false]) {
        for (let i = 0; i < t.length; i++) {
          const uses = formIndex.get(t[i]) || [];
          for (const u of uses) {
            for (const [tense, forms] of Object.entries(V[u.verb])) {
              if (!Array.isArray(forms) || (tense === u.tense) !== same) continue;
              for (const form of forms) {
                if (form === t[i]) continue;
                const hit = accepts(item, t.map((w, k) => (k === i ? form : w)).join(' '));
                if (hit) return { hit, err: { code: same ? 'verb_person' : 'verb_tense', found: t[i], fix: form } };
              }
            }
          }
        }
      }
      return null;
    }

    function regionNote(text, locale) {
      const t = text.split(' ');
      for (const r of D.region) {
        if (!r[locale]) continue;
        for (const [loc, words] of Object.entries(r)) {
          if (loc === 'concept' || loc === locale || !Array.isArray(words)) continue;
          const found = words.find((w) => t.includes(w) && !r[locale].includes(w));
          if (found) return { concept: r.concept, found, suggest: r[locale][Math.min(words.indexOf(found), r[locale].length - 1)] };
        }
      }
      return null;
    }

    function result(verdict, extra) {
      const good = verdict === 'accept' || verdict === 'accept_with_region_note';
      const base = { verdict, intent: good ? 'done' : 'unknown', form: good ? 'ok' : 'unknown', tag: '', errors: [], region: null, retry: !good, record: false };
      return Object.assign(base, extra || {});
    }
    function withErrors(errors, intent, extra) {
      return result(D.errors[errors[0].code].verdict, Object.assign({ intent, form: 'issue', errors, retry: true, record: true }, extra || {}));
    }

    function gradeSpelling(item, raw) {
      const text = item.caseSensitive ? nfc(raw).trim() : normalize(raw);
      const answers = item.answers.map((a) => (item.caseSensitive ? nfc(a) : normalize(a)));
      if (answers.includes(text)) return result('accept');
      const near = answers.find((a) => foldAll(a) === foldAll(text));
      if (near) return withErrors([{ code: markCode(text, near), found: text, fix: near }], 'missed');
      return withErrors([{ code: 'spelling_other', found: text, fix: answers[0] }], 'missed');
    }
    function gradeConjugation(item, raw) {
      const words = normalize(raw).split(' ');
      const text = (words.length > 1 && PRONOUNS.some((p) => foldAll(p) === foldAll(words[0])) ? words.slice(1) : words).join(' ');
      const target = V[item.verb][item.tense][item.person];
      if (text === target) return result('accept');
      const uses = (formIndex.get(text) || []).filter((u) => u.verb === item.verb);
      const err = (code) => withErrors([{ code, found: text, fix: target }], 'missed');
      if (uses.some((u) => u.tense === item.tense)) return err('verb_person');
      if (uses.length) return err('verb_tense');
      if (foldAll(text) === foldAll(target)) return err(markCode(text, target));
      return err('verb_unknown');
    }
    const swaps = (words) => words.map((w) => w + ' → ' + D.tuteo[w]).join(', ');
    function gradeOpen(item, raw, opts) {
      const text = normalize(raw), speech = opts.channel === 'speech';
      const finish = (hit, body, errors) => {
        const accents = hit.fold && !speech ? accentFixes(hit.p, body) : [];
        const region = regionNote(text, opts.locale), all = errors.concat(accents);
        if (all.length) return withErrors(all, 'done', { tag: hit.tag, region });
        return result(region ? 'accept_with_region_note' : 'accept', { tag: hit.tag, region });
      };
      const direct = accepts(item, text), rule = ruleFor(item, text);
      if (direct && !(item.errorsFirst && rule)) return finish(direct, text, []);
      if (rule) return withErrors([{ code: rule.code, found: text, fix: rule.fix }], rule.intent || 'done', { region: regionNote(text, opts.locale) });
      if (item.register === 'usted') {
        const words = text.split(' '), formal = words.map((w) => D.tuteo[w] || w), found = words.filter((w) => D.tuteo[w]);
        if (found.length) {
          const hit = accepts(item, formal.join(' '));
          return withErrors([{ code: 'formality', found: found.join(', '), fix: hit ? swaps(found) : item.model }], hit ? 'done' : 'missed');
        }
      }
      const fixed = agreement(text);
      if (fixed.errs.length) {
        const hit = accepts(item, fixed.text);
        if (hit) return finish(hit, fixed.text, fixed.errs);
      }
      for (const [body, errs] of [[text, []], [fixed.text, fixed.errs]]) {
        const v = verbRepair(item, body);
        if (v) return finish(v.hit, body, errs.concat([v.err]));
      }
      return result('unsure');
    }
    const SORRY = ['lo siento', 'siento mucho', 'disculp', 'perdon', 'lament'], FORMAL = ['usted', 'ustedes', 'su', 'sus', 'le', 'les', 'puede', 'pueden', 'quiere', 'quieren', 'prefiere', 'prefieren', 'desea', 'desean', 'tiene', 'tienen', 'disculpe', 'disculpen', 'perdone', 'perdonen', 'senor', 'senora'];
    function gradeReply(item, raw) {
      const words = normalize(raw).split(' ').filter(Boolean), text = ' ' + foldAll(words.join(' ')) + ' ', has = (list) => list.some((x) => text.includes(' ' + foldAll(x)));
      const familiar = words.filter((w) => D.tuteo[w]);
      const marks = { sorry: has(SORRY), address: !familiar.length && words.some((w) => FORMAL.includes(foldAll(w))), confirm: has(item.need.confirm), offer: has(item.need.offer) };
      if (familiar.length) return withErrors([{ code: 'formality', found: familiar.join(', '), fix: swaps(familiar) }], 'missed', { marks });
      return result(words.length >= 8 && Object.values(marks).every(Boolean) ? 'accept' : 'unsure', { marks });
    }

    function gradeKeys(item, raw) {
      const body = normalize(raw), words = body.split(' ').filter(Boolean), text = ' ' + foldAll(words.join(' ')) + ' ';
      const has = (k) => text.includes(k[0] === '~' ? foldAll(k.slice(1)) : ' ' + foldAll(k)), missing = item.keys.filter((g) => !g.some(has)).length, short = words.length < item.min;
      if (missing || short) return result('unsure', { need: { short, n: item.min } });
      const errs = agreement(body).errs.filter((e) => e.found.includes(' ') || e.code === 'gustar_number');
      return errs.length ? withErrors(errs, 'done') : result('accept');
    }

    function grade(itemOrId, answer, opts) {
      const item = typeof itemOrId === 'string' ? ITEMS[itemOrId] : itemOrId;
      opts = Object.assign({ locale: 'es-MX', channel: 'text', confidence: null }, opts || {});
      if (item.mode === 'choice') {
        const ok = Number(answer) === item.correct;
        return ok ? result('accept') : withErrors([{ code: 'wrong_choice', found: item.choices[Number(answer)] || '', fix: item.choices[item.correct] }], 'missed');
      }
      if (item.mode === 'phoneme') return result('insufficient_audio');
      if (!normalize(answer)) return result('empty');
      if (opts.channel === 'speech' && opts.confidence != null && opts.confidence < D.minConfidence) return result('low_confidence');
      if (item.mode === 'reply') return gradeReply(item, answer);
      if (item.mode === 'keys') return gradeKeys(item, answer);
      if (item.mode === 'sense') return item.senses.some((s) => foldAll(s) === foldAll(normalize(answer))) ? result('need_context') : result('unsure');
      if (item.mode === 'spelling') return gradeSpelling(item, answer);
      if (item.mode === 'conjugation') return gradeConjugation(item, answer);
      return gradeOpen(item, answer, opts);
    }

    const say = (o, lang) => (o && (o[lang] || o.en || o.vi)) || '';
    const fill = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (v[k] != null ? v[k] : m));
    function feedback(res, lang, regionName) {
      const T = D.texts, out = [];
      if (res.errors.length) {
        const e = res.errors[0], def = D.errors[e.code];
        if (res.intent === 'done') out.push(say(T.accept_intent, lang));
        out.push(say(def.message, lang));
        out.push(fill(say(def.skill === 'spelling' ? T.write_as : T.fix, lang), e));
      } else out.push(say(T[res.verdict] || T.accept, lang));
      if (res.region) out.push(fill(say(T.region, lang), { found: res.region.found, suggest: res.region.suggest, region: regionName || '' }));
      return out;
    }
    const search = (query, list, pick) => { const q = foldAll(normalize(query)); return q ? list.filter((x) => foldAll(normalize(pick ? pick(x) : x)).includes(q)) : list.slice(); };
    const lookup = (form) => {
      const exact = formIndex.get(normalize(form));
      if (exact) return { exact: true, uses: exact };
      const f = foldAll(normalize(form)), near = [];
      formIndex.forEach((uses, w) => { if (f && foldAll(w) === f) uses.forEach((u) => near.push(Object.assign({ form: w }, u))); });
      return { exact: false, uses: near };
    };
    return { grade, feedback, search, lookup, items: ITEMS, goals: content.bank.goals, noun: nounOf };
  }

  const api = { create, normalize, foldAcute, foldAll };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EsGrader = api;
})(typeof window !== 'undefined' ? window : globalThis);
