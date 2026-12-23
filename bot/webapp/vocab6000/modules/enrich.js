import { Store } from './storage.js';
import { L10n } from './l10n.js';

const mem = new Map();

export async function getExtra(w, { generate = false } = {}) {
  const key = `${L10n.lang}:${w.id}`;
  if (mem.has(key)) return mem.get(key);
  if (Store.mode !== 'server') return null;
  try {
    const path = generate ? `/api/v6/word/${w.id}/enrich` : `/api/v6/word/${w.id}/cached`;
    const d = await Store.api(path);
    if (d.data) mem.set(key, d.data);
    return d.data || null;
  } catch (e) {
    if (generate) throw e;
    return null;
  }
}
