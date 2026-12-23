(function () {
  'use strict';
  var G = window.ES_CONTENT && window.ES_CONTENT.grammar;
  if (!G) { window.TEACHER_GRAMMAR = { levels: [], topics: [] }; return; }
  var I = window.AppI18n;
  function pick(o) { return (o && (o[I.support()] || o.en)) || ''; }
  function regional(v) { return typeof v === 'string' ? v : v[I.targetLocale()] || v['es-ES']; }
  function getter(o, k, fn) { Object.defineProperty(o, k, { enumerable: true, get: fn }); }

  window.TEACHER_GRAMMAR = {
    levels: G.levels.map(function (l) { var o = { code: l.code, color: l.color }; getter(o, 'vi', function () { return pick(l.title); }); return o; }),
    topics: G.topics.map(function (t) {
      var o = { id: t.id, lv: t.level, i: t.icon, en: t.title.en, f: t.pattern.join('\n') };
      getter(o, 'vi', function () { return pick(t.title); });
      getter(o, 'd', function () { return pick(t.goal); });
      getter(o, 'g', function () { return t.explain.map(pick); });
      getter(o, 'p', function () { return t.examples.map(function (x) { return [regional(x.es), x.gloss[I.support()] || (I.support() === 'es' ? '' : x.gloss.en)]; }); });
      getter(o, 'm', function () { return t.mistakes.map(function (x) { return [x.wrong, x.right]; }); });
      return o;
    }),
  };
})();
