(function () {
  'use strict';
  const DB = 'vozneli_lesson_files', STORE = 'lessons';
  function open() {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'lessonId' });
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.onblocked = () => reject(new Error('blocked'));
    });
  }
  async function run(mode, work) {
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode), out = { value: null };
        work(tx.objectStore(STORE), out);
        tx.oncomplete = () => resolve(out.value);
        tx.onerror = tx.onabort = () => reject(tx.error || new Error('aborted'));
      });
    } finally { db.close(); }
  }
  const update = (id, change) => run('readwrite', (s, out) => { const q = s.get(id); q.onsuccess = () => { out.value = change(q.result || null); if (out.value) s.put(out.value); }; });

  const text = (v) => typeof v === 'string' && v.length > 0;
  const words = (v) => !!v && typeof v === 'object' && Object.values(v).some(text);
  function valid(x) {
    if (!x || x.schemaVersion !== 1 || x.target !== 'es' || !text(x.lessonId) || !words(x.title) || !words(x.goal)) return false;
    if (![x.characters, x.scenes, x.segments, x.glossary, x.activities, x.topics].every(Array.isArray) || !x.roleplay || !x.roleplay.nodes || !x.roleplay.nodes[x.roleplay.start]) return false;
    const people = new Set(x.characters.map((c) => c.characterId)), segments = new Map(x.segments.map((s) => [s.id, s]));
    const items = x.items || window.ES_CONTENT.bank.items, nodes = x.roleplay.nodes;
    return people.size === x.characters.length && segments.size === x.segments.length && x.segments.every((s) => people.has(s.characterId))
      && x.scenes.length > 0 && x.scenes.every((s) => s.segmentIds.every((id) => segments.has(id))) && x.activities.every((a) => items[a.item])
      && Object.values(nodes).every((n) => people.has(n.character) && (n.end || (items[n.item] && (n.next ? nodes[n.next] : Object.values(n.branches || {}).every((b) => nodes[b])))));
  }

  window.LessonFiles = {
    valid,
    get: (id) => run('readonly', (s, out) => { const q = s.get(id); q.onsuccess = () => { out.value = q.result || null; }; }).catch(() => null),
    all: () => run('readonly', (s, out) => { const q = s.getAll(); q.onsuccess = () => { out.value = q.result; }; }).catch(() => []).then((list) => (list || []).filter(valid).sort((a, b) => b.createdAt - a.createdAt)),
    save(lesson, jobId) {
      if (!valid(lesson)) return Promise.reject(new Error('invalid'));
      return update(lesson.lessonId, (old) => Object.assign({}, lesson, { jobId: jobId || (old && old.jobId) || '', createdAt: (old && old.createdAt) || Date.now(), imageBlob: (old && old.imageBlob) || null }));
    },
    saveImage: (id, blob) => update(id, (old) => (old ? Object.assign(old, { imageBlob: blob }) : null)),
    remove: (id) => run('readwrite', (s) => { s.delete(id); }),
  };
})();
