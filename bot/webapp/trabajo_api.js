(function () {
  'use strict';
  const PREFIX = 'work-';
  let serial = 0;
  async function call(path, body) {
    const r = await fetch('/api/career/' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    const j = await r.json().catch(() => ({}));
    if (r.status === 200 && j.ok) return j;
    throw Object.assign(new Error(j.message || String(r.status)), { locked: r.status === 402 });
  }
  window.WorkApi = {
    owns: (id) => String(id || '').startsWith(PREFIX),
    state: () => call('state'),
    lesson: (id) => call('lesson?id=' + encodeURIComponent(id)).then((j) => j.lesson),
    review: () => call('review').then((j) => j.items),
    history: () => call('history'),
    complete: (id) => call('complete', { lesson_id: id }),
    attempt: (lessonId, source) => (a) => call('attempt', { attempt_id: [lessonId, window.EsUI.sid, ++serial].join(':'), lesson_id: lessonId, item_id: a.item.id, source, answer: String(a.value).slice(0, 600), ok: a.ok, code: a.code, fix: a.fix, marks: a.marks }).catch((e) => { if (!e.locked) window.EsUI.toast(window.EsUI.t('k.not_saved')); }),
  };
})();
