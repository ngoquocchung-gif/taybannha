import { Vocab } from './vocabulary.js';
import { L10n } from './l10n.js';
import { Store } from './storage.js';
import { masteryFrom, STATES, STATE_VI, STATE_COLOR } from './engine.js';
import { REL_COLOR } from './semantic.js';
import { h, pct, Lx } from './util.js';

export async function smartWordCard(w) {
  const [vis, rel, contrast, pron] = await Promise.all([Vocab.visual(w.id), Vocab.relations(w.id), Vocab.contrastFor(w.id), Vocab.smart('pron')]);
  await L10n.ensure({ notes: [vis?.gesture_vi] });
  const m = masteryFrom(Store.state.events.filter((e) => e.word_id === w.id), Object.values(Store.state.progress).filter((p) => p.word_id === w.id))[w.id];
  const st = m ? m.state : 'NEW';
  const lvl = STATES.indexOf(st);
  const dim = (label, ok, n, extra) => h('div', { class: 'item' }, h('span', { class: 'grow' }, label), h('span', { class: 'small' }, n ? Lx('v6.wordsmart.dung', { ok, num: n, ok2: pct(ok, n) }) : Lx('v6.wordsmart.chua_co')), extra || null);
  const stress = pron.stress[w.id];
  const ukus = pron.ukus[w.id] || [];
  const UKUS_VI = { rhotic: Lx('v6.wordsmart.am_r_sau_nguyen_am'), lot: Lx('v6.wordsmart.nguyen_am'), goat: '/əʊ/ ↔ /oʊ/', bath: '/ɑː/ ↔ /æ/', stress: Lx('v6.wordsmart.vi_tri_trong_am') };
  const groups = {};
  for (const r of rel) (groups[r.type] = groups[r.type] || []).push(r);
  return h('div', { class: 'card' }, h('h3', {}, Lx('v6.wordsmart.f_hoc_thong_minh')),
    h('div', { class: 'grid g2' },
      h('div', {},
        h('div', { class: 'small muted' }, Lx('v6.wordsmart.muc_thanh_thao_5_trang_thai')),
        h('div', { class: 'row', style: { gap: '4px', margin: '4px 0' } }, ...STATES.slice(1).map((s, i) => h('span', { class: 'chip', style: i + 1 <= lvl ? { background: STATE_COLOR[s], color: '#fff', borderColor: STATE_COLOR[s] } : {} }, STATE_VI[s]))),
        h('div', { class: 'list' }, dim(Lx('v6.wordsmart.nhan_biet_chon_nghia_nghe_doi'), m?.recog_ok || 0, m?.recog_n || 0), dim(Lx('v6.wordsmart.tu_nho_lai_ngay_khac_nhau', { recall_days: m?.recall_days || 0 }), m?.recall_ok || 0, m?.recall_n || 0),
          dim(Lx('v6.engine.dung_trong_cau'), m?.prod_ok || 0, m?.prod_n || 0, h('a', { class: 'btn sm', href: `#/examples?w=${w.id}` }, '✍️')), dim(Lx('v6.engine.dung_khi_giao_tiep'), m?.comm_ok || 0, m?.comm_n || 0, h('a', { class: 'btn sm', href: '#/chat' }, '🤖')),
          dim(Lx('v6.app.nghe'), m?.listen_ok || 0, m?.listen_n || 0), dim(Lx('v6.engine.phat_am'), m?.pron_ok || 0, m?.pron_n || 0, h('a', { class: 'btn sm', href: `#/pronlab?tab=say&w=${w.id}` }, '🎙️'))),
        h('div', { class: 'row', style: { marginTop: '8px' } }, h('a', { class: 'btn sm pri', href: `#/recall?src=ids:${w.id}&n=5` }, Lx('v6.wordsmart.tu_nho_lai')), h('a', { class: 'btn sm', href: `#/semantic?w=${w.id}` }, Lx('v6.knowledge.mang_ngu_nghia')))),
      h('div', {},
        vis ? h('div', { class: 'row' }, h('span', { style: { fontSize: '44px' } }, vis.emoji), h('div', { class: 'small' }, L10n.note(vis.gesture_vi) ? Lx('v6.wordsmart.cu_chi_goi_nho', { gesture_vi: L10n.note(vis.gesture_vi) }) : Lx('v6.wordsmart.hinh_minh_hoa_truc_tiep_cho'), h('div', { class: 'tiny muted' }, vis.basis === 'editorial' ? Lx('v6.wordsmart.bien_soan') : Lx('v6.wordsmart.theo_ten_chuan_unicode_cua_emoji'))))
          : h('div', { class: 'tiny muted' }, Lx('v6.wordsmart.tu_nay_khong_co_hinh_minh')),
        stress ? h('div', { class: 'small', style: { marginTop: '6px' } }, Lx('v6.wordsmart.trong_am_am_tiet', { uk: (stress.uk || stress.us)[1] + 1, uk2: (stress.uk || stress.us)[0], x: stress.uk && stress.us && stress.uk[1] !== stress.us[1] ? Lx('v6.wordsmart.my_am_tiet', { us: stress.us[1] + 1 }) : '' })) : null,
        ukus.length ? h('div', { class: 'small' }, Lx('v6.wordsmart.khac_biet_anh_my', { ukus: ukus.map((c) => UKUS_VI[c]).join(', ') })) : null,
        contrast.length ? h('div', { class: 'small', style: { marginTop: '6px' } }, Lx('v6.wordsmart.de_nham'), ...contrast.map((l) => h('a', { class: 'chip', href: `#/contrast?l=${l.id}` }, L10n.lessonTitle(l)))) : null,
        Object.keys(groups).length ? h('div', { style: { marginTop: '6px' } }, ...Object.entries(groups).map(([k, arr]) => h('div', { class: 'small', style: { margin: '3px 0' } }, h('b', { style: { color: REL_COLOR[k] } }, `${arr[0].label}: `),
          ...arr.slice(0, 8).map((r) => h('a', { class: 'chip', href: `#/word/${r.target}`, title: r.evidence && !r.evidence.startsWith('lesson:') ? r.evidence : '' }, Vocab.byId.get(r.target).word))))) : h('div', { class: 'tiny muted' }, Lx('v6.wordsmart.chua_co_lien_ket_ngu_nghia')))));
}
