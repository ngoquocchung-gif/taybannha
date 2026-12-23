import { Vocab } from './vocabulary.js';
import { L10n } from './l10n.js';
import { Store } from './storage.js';
import { Pron } from './pronunciation.js';
import { h, clear, toast, norm, askConfirm, askText, Lx, errText } from './util.js';
import { modeTabs } from './reverse.js';
import { feedback } from './recall.js';

const TEMPLATES = Lx.map({
  home: { name: '@@v6.palace.ngoi_nha_cua_toi', rooms: [['@@v6.palace.cua_chinh', ['@@v6.palace.tay_nam_cua', '@@v6.palace.tham_chui_chan', '@@v6.palace.chuong_cua']], ['@@v6.palace.phong_khach', ['@@v6.palace.ghe_sofa', 'tivi', '@@v6.palace.ban_tra', '@@v6.palace.cua_so']],
    ['@@v6.palace.nha_bep', ['@@v6.palace.tu_lanh', '@@v6.palace.bep_ga', '@@v6.palace.bon_rua', '@@v6.palace.lo_vi_song']], ['@@v6.palace.phong_ngu', ['@@v6.palace.giuong', '@@v6.palace.tu_quan_ao', '@@v6.palace.den_ngu']], ['@@v6.palace.phong_tam', ['@@v6.palace.guong', '@@v6.palace.voi_sen', '@@v6.palace.ban_chai']]] },
  school: { name: '@@v6.palace.truong_hoc', rooms: [['@@v6.palace.cong_truong', ['@@v6.palace.bang_ten', '@@v6.palace.bao_ve']], ['@@v6.palace.lop_hoc', ['@@v6.palace.bang_den', '@@v6.palace.ban_giao_vien', '@@v6.palace.cua_so']], ['@@v6.palace.thu_vien', ['@@v6.palace.ke_sach', '@@v6.palace.may_tinh']], ['@@v6.palace.san_truong', ['@@v6.palace.cot_co', '@@v6.palace.ghe_da']]] },
  street: { name: '@@v6.palace.con_duong_di_lam', rooms: [['@@v6.palace.dau_ngo', ['@@v6.palace.quan_ca_phe', '@@v6.palace.cot_dien']], ['@@v6.palace.nga_tu', ['@@v6.palace.den_giao_thong', '@@v6.palace.vach_ke_duong']], ['@@v6.palace.cong_vien', ['@@v6.palace.dai_phun_nuoc', '@@v6.palace.ghe_da']], ['@@v6.palace.cong_ty', ['@@v6.palace.thang_may', '@@v6.palace.ban_lam_viec']]] },
});
const ACTIONS = Lx.map(['@@v6.palace.dang_phat_sang_ruc_ro', '@@v6.palace.dot_nhien_biet_noi', '@@v6.palace.to_gap_muoi_lan_binh_thuong', '@@v6.palace.dang_nhay_mua', '@@v6.palace.phu_day_bang_tuyet', '@@v6.palace.dang_hat_that_to', '@@v6.palace.bien_thanh_mau_tim', '@@v6.palace.dang_roi_xuong_cham_rai']);
const uid = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function fromTemplate(key) {
  const t = TEMPLATES[key];
  return { id: uid(), name: t.name, rooms: t.rooms.map(([name, objs]) => ({ name, loci: objs.map((o) => ({ object: o, action: '', word_id: null })) })) };
}

export async function renderPalace(view, params = {}, go) {
  const palaces = Store.state.palaces;
  const cur = palaces.find((p) => p.id === params.p);
  if (cur && params.walk) return walk(view, cur, go);
  if (cur) return edit(view, JSON.parse(JSON.stringify(cur)), go);
  clear(view).append(modeTabs('palace'),
    h('div', { class: 'card' }, h('h2', {}, Lx('v6.palace.memory_palace_cung_dien_tri_nho')),
      h('p', { class: 'small muted' }, Lx('v6.palace.gan_moi_tu_vao_mot_do')),
      h('div', { class: 'row' }, ...Object.entries(TEMPLATES).map(([k, t]) => h('button', { class: 'btn', onclick: async () => {
        try { const p = await Store.savePalace(fromTemplate(k)); go(`#/palace?p=${p.id}`); } catch (e) { toast(errText(e)); }
      } }, `➕ ${t.name}`)), h('button', { class: 'btn', onclick: async () => {
        const name = await askText(Lx('v6.palace.ten_khong_gian'), Lx('v6.palace.vi_du_que_noi'), Lx('v6.palace.tao')); if (!name) return;
        try { const p = await Store.savePalace({ id: uid(), name: name.slice(0, 60), rooms: [{ name: Lx('v6.palace.phong_1'), loci: [] }] }); go(`#/palace?p=${p.id}`); } catch (e) { toast(errText(e)); }
      } }, Lx('v6.palace.tu_tao')))),
    h('div', { class: 'grid g2', style: { marginTop: '12px' } }, ...(palaces.length ? palaces.map((p) => {
      const n = p.rooms.reduce((a, r) => a + r.loci.filter((l) => l.word_id).length, 0);
      return h('div', { class: 'card' }, h('h3', {}, `🏛️ ${p.name}`), h('p', { class: 'small muted' }, Lx('v6.palace.phong_tu_da_gan', { rooms: p.rooms.length, num: n })),
        h('div', { class: 'row' }, h('a', { class: 'btn', href: `#/palace?p=${p.id}` }, Lx('v6.palace.sap_xep')), n ? h('a', { class: 'btn pri', href: `#/palace?p=${p.id}&walk=1` }, Lx('v6.palace.di_hanh_trinh_nho_lai')) : null,
          h('button', { class: 'btn sm', onclick: async () => { if (await askConfirm(Lx('v6.palace.xoa', { name: p.name }))) { await Store.deletePalace(p.id); go('#/palace'); } } }, '🗑')));
    }) : [h('div', { class: 'card muted' }, Lx('v6.palace.chua_co_cung_dien_nao_chon'))])));
}

function edit(view, p, go) {
  const learned = Object.values(Store.state.progress).filter((r) => r.reviews).map((r) => Vocab.byId.get(r.word_id)).filter(Boolean);
  const used = new Set(p.rooms.flatMap((r) => r.loci.map((l) => l.word_id)).filter(Boolean));
  const save = async (msg = Lx('v6.app.da_luu_2')) => { try { const s = await Store.savePalace(p); Object.assign(p, s); toast(msg); } catch (e) { toast(errText(e)); } };
  const wordPicker = (locus, onPick) => {
    const inp = h('input', { type: 'search', placeholder: Lx('v6.palace.go_tu_tieng_anh'), list: 'pl-words', style: { width: '150px' } });
    inp.addEventListener('change', () => { const hit = Vocab.index.find((w) => w.word.toLowerCase() === inp.value.trim().toLowerCase()); if (hit) onPick(hit.id); else toast(Lx('v6.palace.khong_co_tu_nay_trong_bo')); });
    return inp;
  };
  const data = h('datalist', { id: 'pl-words' }, ...(learned.length ? learned : Vocab.index.slice(0, 400)).map((w) => h('option', { value: w.word })));
  const rooms = h('div', { class: 'col' });
  const draw = () => {
    clear(rooms);
    p.rooms.forEach((room, ri) => {
      const box = h('div', { class: 'card' }, h('div', { class: 'row between' }, h('input', { type: 'text', value: room.name, onchange: (e) => { room.name = e.target.value.slice(0, 40); } }),
        h('div', { class: 'row' }, ri > 0 ? h('button', { class: 'btn sm', title: Lx('v6.palace.len'), onclick: () => { [p.rooms[ri - 1], p.rooms[ri]] = [p.rooms[ri], p.rooms[ri - 1]]; draw(); } }, '↑') : null,
          h('button', { class: 'btn sm', onclick: () => { if (room.loci.length >= 20) return toast(Lx('v6.palace.toi_da_20_vi_tri_moi')); room.loci.push({ object: Lx('v6.palace.do_vat_moi'), action: '', word_id: null }); draw(); } }, Lx('v6.palace.vi_tri')),
          p.rooms.length > 1 ? h('button', { class: 'btn sm', onclick: () => { p.rooms.splice(ri, 1); draw(); } }, '🗑') : null)));
      room.loci.forEach((l, li) => {
        const w = l.word_id ? Vocab.byId.get(l.word_id) : null;
        box.append(h('div', { class: 'item' }, h('span', { class: 'tiny muted' }, `${li + 1}.`),
          h('input', { type: 'text', value: l.object, style: { width: '130px' }, onchange: (e) => { l.object = e.target.value.slice(0, 60); } }),
          w ? h('span', { class: 'chip', style: { background: 'var(--brand)', color: '#fff' } }, `${w.word} · `, L10n.gloss(w), h('button', { class: 'btn sm', onclick: () => { l.word_id = null; draw(); } }, '×'))
            : wordPicker(l, (id) => { l.word_id = id; if (!l.action) l.action = `${l.object} ${ACTIONS[Math.floor(Math.random() * ACTIONS.length)]}`; draw(); }),
          h('input', { type: 'text', value: l.action, placeholder: Lx('v6.palace.hinh_anh_tuong_tuong'), style: { flex: 1, minWidth: '140px' }, onchange: (e) => { l.action = e.target.value.slice(0, 120); } })));
      });
      rooms.append(box);
    });
  };
  draw();
  const auto = h('button', { class: 'btn', onclick: () => {
    const pool = learned.filter((w) => !used.has(w.id));
    let k = 0;
    for (const r of p.rooms) for (const l of r.loci) if (!l.word_id && pool[k]) { l.word_id = pool[k++].id; l.action = `${l.object} ${ACTIONS[k % ACTIONS.length]}`; }
    draw(); toast(k ? Lx('v6.palace.da_gan_tu_da_hoc_vao', { k }) : Lx('v6.palace.khong_con_tu_da_hoc_de'));
  } }, Lx('v6.palace.gan_tu_dong_cac_tu_da'));
  clear(view).append(modeTabs('palace'), data,
    h('div', { class: 'card' }, h('div', { class: 'row between' }, h('input', { type: 'text', value: p.name, style: { fontSize: '18px', fontWeight: 700 }, onchange: (e) => { p.name = e.target.value.slice(0, 60); } }),
      h('div', { class: 'row' }, auto, h('button', { class: 'btn', onclick: () => { if (p.rooms.length >= 12) return toast(Lx('v6.palace.toi_da_12_phong')); p.rooms.push({ name: Lx('v6.palace.phong', { rooms: p.rooms.length + 1 }), loci: [] }); draw(); } }, Lx('v6.palace.phong_2')),
        h('button', { class: 'btn pri', onclick: () => save() }, Lx('v6.palace.luu')), h('button', { class: 'btn', onclick: async () => { await save(); go(`#/palace?p=${p.id}&walk=1`); } }, Lx('v6.palace.di_hanh_trinh')), h('a', { class: 'btn', href: '#/palace' }, '←'))),
      h('p', { class: 'small muted' }, Lx('v6.palace.meo_hinh_anh_cang_la_cang'))), rooms);
}

function walk(view, p, go) {
  const stops = p.rooms.flatMap((r) => r.loci.filter((l) => l.word_id).map((l) => ({ room: r.name, ...l })));
  let i = 0, ok = 0;
  const box = h('div', { class: 'card' });
  clear(view).append(modeTabs('palace'), h('div', { class: 'card' }, h('h2', {}, Lx('v6.palace.hanh_trinh', { name: p.name })), h('p', { class: 'small muted' }, Lx('v6.palace.nham_mat_hinh_dung_ban_dang'))), box);
  const show = async () => {
    if (i >= stops.length) { clear(box).append(h('h3', {}, Lx('v6.palace.hoan_thanh', { ok, stops: stops.length })), h('div', { class: 'row' }, h('a', { class: 'btn pri', href: `#/palace?p=${p.id}&walk=1&r=${Date.now()}` }, Lx('v6.palace.di_lai')), h('a', { class: 'btn', href: `#/palace?p=${p.id}` }, Lx('v6.palace.sua_cung_dien')))); return; }
    const s = stops[i];
    const w = await Vocab.word(s.word_id);
    await L10n.ensure({ words: [w] });
    const t0 = performance.now();
    const inp = h('input', { type: 'text', placeholder: Lx('v6.palace.tu_tieng_anh_o_vi_tri'), autocomplete: 'off', autocapitalize: 'off', style: { fontSize: '18px', width: '100%' } });
    const out = h('div');
    let done = false, hints = 0;
    const submit = async () => {
      if (done || !inp.value.trim()) return; done = true;
      const good = norm(inp.value).trim() === norm(w.word);
      if (good) ok++;
      await Store.attempt([{ word_id: w.id, activity: 'palace_recall', correct: good, rt_ms: performance.now() - t0, hint: hints, answer: inp.value.trim(), expected: w.word }]);
      out.append(feedback(w, good, { answer: inp.value.trim(), hintsUsed: hints }), h('button', { class: 'btn pri', style: { marginTop: '8px' }, onclick: () => { i++; show(); } }, Lx('v6.palace.di_tiep')));
    };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    clear(box).append(h('div', { class: 'muted small' }, Lx('v6.palace.vi_tri_2', { i: i + 1, stops: stops.length })), h('h3', {}, `🚪 ${s.room} › ${s.object}`), h('p', { style: { fontSize: '18px' } }, `🎬 ${s.action || Lx('v6.palace.hay_hinh_dung_do_vat_nay')}`),
      h('div', { class: 'row' }, inp, h('button', { class: 'btn pri', onclick: submit }, Lx('v6.app.kiem_tra'))),
      h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: (e) => { hints++; e.currentTarget.textContent = hints === 1 ? Lx('v6.palace.nghia', { meaning_vi: L10n.label(w) }) : Lx('v6.palace.chu_dau', { word: w.word[0] }); if (hints >= 2) e.currentTarget.disabled = true; } }, Lx('v6.chat.goi_y')), h('button', { class: 'btn sm', onclick: () => { hints = 3; Pron.speak(w.word); } }, Lx('v6.listening.nghe'))), out);
    inp.focus();
  };
  show();
}
