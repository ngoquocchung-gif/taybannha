import { Vocab } from './vocabulary.js';
import { Store } from './storage.js';
import { statusOf, masteryLevel, STATUS_LABEL } from './spaced-repetition.js';
import { byTopic, byBranch } from './statistics.js';
import { Pron, Clips } from './pronunciation.js';
import { mountSearch } from './search.js';
import { createMindmap } from './mindmap.js';
import { renderFlashcards, renderDailyReview } from './flashcards.js';
import { renderQuiz } from './quiz.js';
import { renderListening } from './listening.js';
import { renderSpeaking } from './speaking.js';
import { renderCommunication } from './conversation.js';
import { renderAnalytics, renderFavorites } from './dashboard.js';
import { getExtra } from './enrich.js';
import { renderRecall } from './recall.js';
import { renderReverse, modeTabs } from './reverse.js';
import { renderSemantic } from './semantic.js';
import { renderPalace } from './palace.js';
import { renderKnowledge } from './knowledge.js';
import { renderContrast } from './contrast.js';
import { renderErrors } from './errors.js';
import { renderExamples } from './examples.js';
import { renderPronLab } from './pronlab.js';
import { renderProgressive } from './plisten.js';
import { renderChat } from './chat.js';
import { renderPlacement } from './placement.js';
import { renderSession, renderWeekly } from './session.js';
import { renderInsights, renderChallenge } from './smartdash.js';
import { smartWordCard } from './wordsmart.js';
import { renderHome, wordRow } from './home.js';
import { L10n } from './l10n.js';
import { renderLearn, leaveLearn } from './learn.js';
import { h, clear, toast, modal, cefrChip, bar, pct, fmtWhen, askConfirm, askChoice, Lx, errText } from './util.js';

const ICON = {
  back: '<path d="M15 18l-6-6 6-6"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/>',
  theme: '<path d="M20.5 13.2A8.5 8.5 0 1 1 10.8 3.5a6.6 6.6 0 0 0 9.7 9.7z"/>',
  home: '<path d="M4 10.4 12 4l8 6.4V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z"/>',
  book: '<path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H19v14H7.5A2.5 2.5 0 0 0 5 19.5z"/><path d="M5 19.5A2.5 2.5 0 0 0 7.5 22H19v-5"/>',
  map: '<circle cx="12" cy="12" r="2.6"/><circle cx="5" cy="5.5" r="2"/><circle cx="19" cy="5.5" r="2"/><circle cx="5" cy="18.5" r="2"/><circle cx="19" cy="18.5" r="2"/><path d="M6.6 7l3.4 3.2M17.4 7 14 10.2M6.6 17l3.4-3.2M17.4 17 14 13.8"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8"/>',
  chart: '<path d="M4 20h16"/><path d="M7 16v-5M12 16V6M17 16v-8"/>',
};
const ico = (name) => h('span', { class: 'ico', 'aria-hidden': 'true', html: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICON[name]}</svg>` });

const TABS = Lx.map([['dashboard', 'home', '@@v6.app.hom_nay'], ['topics', 'book', '@@v6.app.chu_de'], ['mindmap', 'map', 'Mindmap'], ['more', 'grid', '@@v6.app.luyen_tap'], ['analytics', 'chart', '@@v6.app.tien_do']]);
const TAB_OF = { dashboard: 'dashboard', learn: 'dashboard', session: 'dashboard', review: 'dashboard', topics: 'topics', topic: 'topics', word: 'topics',
  mindmap: 'mindmap', reverse: 'mindmap', semantic: 'mindmap', palace: 'mindmap', mymap: 'mindmap', analytics: 'analytics', weekly: 'analytics', insights: 'analytics', favorites: 'analytics' };
const ROOTS = new Set(TABS.map(([k]) => k));
const SEARCH_ON = new Set(['dashboard', 'topics', 'more']);
const TOPIC_ACC = { A: 'var(--k-vocab)', B: 'var(--k-speak)', C: 'var(--k-listen)', D: 'var(--k-grammar)', E: 'var(--k-quiz)' };
const TITLES = Lx.map({
  dashboard: '@@v6.app.hoc_6000_tu', learn: '@@v6.app.hoc_tu', topics: '@@v6.app.30_chu_de', topic: '@@v6.app.chu_de', word: '@@v6.app.chi_tiet_tu', mindmap: 'Mindmap', more: '@@v6.app.luyen_tap', analytics: '@@v6.app.tien_do',
  session: '@@v6.app.lo_trinh_hom_nay', review: '@@v6.app.tu_cua_hom_nay', flashcards: '@@v6.app.the_tu', quiz: '@@v6.app.kiem_tra', listening: '@@v6.app.luyen_nghe', speaking: '@@v6.app.luyen_noi', communication: '@@v6.app.giao_tiep',
  recall: '@@v6.app.tu_nho_lai', reverse: '@@v6.app.tai_tao_mindmap', semantic: '@@v6.app.mang_tu_lien_quan', palace: '@@v6.app.cung_dien_tri_nho', mymap: '@@v6.app.ban_do_kien_thuc', contrast: '@@v6.app.phan_biet_tu_de_nham',
  examples: '@@v6.app.tu_dat_cau', pronlab: '@@v6.app.phong_phat_am', plisten: '@@v6.app.nghe_5_cap_do', chat: '@@v6.app.hoi_thoai_voi_ai', errors: '@@v6.app.sua_loi_hay_sai', weekly: '@@v6.app.bao_cao_tuan',
  insights: '@@v6.app.chi_so_hoc_tap', placement: '@@v6.app.kiem_tra_dau_vao', challenge: '@@v6.app.thu_thach_60_giay', favorites: '@@v6.app.tu_yeu_thich', settings: '@@v6.app.cai_dat',
});
const MORE = Lx.map([
  ['@@v6.app.luyen_hang_ngay', '@@v6.app.10_15_phut_moi_ngay', 'var(--k-ai)', [
    ['🃏', '@@v6.app.the_tu', '@@v6.app.lat_the_tu_cham_nho_quen', '#/flashcards'],
    ['📅', '@@v6.app.on_tu_hom_nay', '@@v6.app.tu_moi_va_tu_den_han', '#/review'],
    ['📆', '@@v6.app.buoi_hoc_tron_goi', '@@v6.app.hoc_on_nghe_noi_45_60', '#/session'],
    ['💬', '@@v6.app.giao_tiep', '@@v6.app.mau_cau_hoi_thoai_theo_chu', '#/communication']]],
  ['@@v6.app.ghi_nho', '@@v6.app.nho_lau_nho_chac', 'var(--k-vocab)', [
    ['🧠', '@@v6.app.tu_nho_lai', '@@v6.app.nhin_nghia_go_lai_tu', '#/recall?src=mixed'],
    ['🏛️', '@@v6.app.cung_dien_tri_nho', '@@v6.app.gan_tu_voi_hinh_anh_vi', '#/palace'],
    ['🧩', '@@v6.app.tai_tao_mindmap', '@@v6.app.xep_tu_vao_dung_nhanh', '#/reverse'],
    ['⚖️', '@@v6.app.tu_de_nham', '@@v6.app.so_sanh_tung_cap_tu', '#/contrast']]],
  ['@@v6.app.nghe_phat_am', '@@v6.app.nghe_ro_noi_dung', 'var(--k-listen)', [
    ['🎧', '@@v6.app.phong_nghe', '@@v6.app.nghe_tu_cau_va_chon_dap', '#/listening'],
    ['🎚️', '@@v6.app.nghe_5_cap_do', '@@v6.app.tu_cham_den_toc_do_that', '#/plisten'],
    ['🔬', '@@v6.app.phong_phat_am', '@@v6.app.am_ipa_cap_am_nhai_theo', '#/pronlab'],
    ['🗣️', '@@v6.app.luyen_noi', '@@v6.app.nghe_mau_thu_am_so_sanh', '#/speaking']]],
  ['@@v6.app.van_dung', '@@v6.app.dung_tu_trong_ngu_canh', 'var(--k-grammar)', [
    ['🕸️', '@@v6.app.mang_tu', '@@v6.app.dong_nghia_trai_nghia_cum_tu', '#/semantic'],
    ['🧭', '@@v6.app.ban_do_kien_thuc', '@@v6.app.chu_de_nao_da_vung', '#/mymap'],
    ['✍️', '@@v6.app.tu_dat_cau', '@@v6.app.viet_cau_cua_rieng_ban', '#/examples'],
    ['🤖', '@@v6.app.hoi_thoai_ai', '@@v6.app.tro_chuyen_dung_tu_vua_hoc', '#/chat']]],
  ['@@v6.app.kiem_tra_danh_gia', '@@v6.app.biet_minh_dang_o_dau', 'var(--k-quiz)', [
    ['📝', '@@v6.app.kiem_tra', '@@v6.app.trac_nghiem_dien_tu_nghe', '#/quiz'],
    ['⚡', '@@v6.app.thu_thach_60s', '@@v6.app.tra_loi_nhanh_nhat_co_the', '#/challenge'],
    ['🧪', '@@v6.app.kiem_tra_dau_vao', '@@v6.app.hoc_dung_trinh_do', '#/placement'],
    ['🧯', '@@v6.app.sua_loi_hay_sai', '@@v6.app.on_dung_tu_hay_nham', '#/errors'],
    ['🗓️', '@@v6.app.bao_cao_tuan', '@@v6.app.tong_ket_7_ngay', '#/weekly'],
    ['📐', '@@v6.app.chi_so_hoc_tap', '@@v6.app.do_nho_toc_do_du_bao', '#/insights']]],
  ['@@v6.app.ca_nhan', '', 'var(--k-speak)', [
    ['⭐', '@@v6.app.tu_yeu_thich', '@@v6.app.cac_tu_da_danh_dau', '#/favorites'],
    ['⚙️', '@@v6.app.cai_dat', '@@v6.app.muc_tieu_giong_doc_sao_luu', '#/settings']]],
]);

const wv = window.AppWebView;
const embedded = !!(wv && wv.inApp);
let view, titleEl, backBtn, searchInput, searchResults;

function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }
go.back = goBack;
go.replace = (hash) => { if (location.hash === hash) { route(); return; } navReplace = true; location.replace(absHash(hash)); };

const navStack = []; let navBack = false, navReplace = false;
const absHash = (hash) => location.href.split('#')[0] + hash;
function trackNav() {
  const cur = location.hash || '#/dashboard';
  if (navBack) { navBack = false; return; }
  const top = navStack[navStack.length - 1];
  const sameScreen = top && top.split('?')[0] === cur.split('?')[0];
  if (navReplace || sameScreen) { navReplace = false; if (navStack.length) navStack[navStack.length - 1] = cur; else navStack.push(cur); return; }
  if (navStack.length >= 2 && navStack[navStack.length - 2] === cur) navStack.pop();
  else { navStack.push(cur); if (navStack.length > 40) navStack.shift(); }
}
function navBackStep() {
  if (navStack.length < 2) return false;
  navStack.pop(); navBack = true;
  location.replace(absHash(navStack[navStack.length - 1]));
  return true;
}
function goBack() {
  document.body.classList.remove('learning');
  if (navBackStep()) return;
  if (embedded && wv.back && wv.back()) return;
  go('#/dashboard');
}
function setTitle(t) {
  titleEl.textContent = t;
  if (embedded && wv.setTitle) wv.setTitle(t);
}
function toggleSearch(on) {
  const now = document.body.classList.toggle('searching', on);
  if (now) setTimeout(() => searchInput.focus(), 30);
  else { searchInput.value = ''; searchResults.hidden = true; searchInput.blur(); }
  return now;
}

const appTheme = () => (wv && wv.theme && typeof wv.theme.resolved === 'function' ? wv.theme : null);
function themeMode() { const T = appTheme(); return T ? T.mode() : (Store.prefs.theme || 'auto'); }
function setThemeMode(v) { const T = appTheme(); if (T) T.set(v); else Store.setPref('theme', v); applyTheme(); }
function applyTheme() {
  const T = appTheme();
  let theme;
  if (T) theme = T.resolved();
  else { const pref = Store.prefs.theme || 'auto'; theme = pref === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : pref; }
  if (document.documentElement.dataset.theme !== theme) document.documentElement.dataset.theme = theme;
}

function shell() {
  const input = searchInput = h('input', { type: 'search', placeholder: Lx('v6.app.tim_tu_tieng_anh_hoac_nghia'), 'aria-label': Lx('v6.app.tim_kiem'), enterkeyhint: 'search' });
  const results = searchResults = h('div', { class: 'results', hidden: true });
  titleEl = h('h1', {}, '');
  backBtn = h('button', { class: 'icon-btn', 'aria-label': Lx('v6.app.quay_lai'), hidden: true, onclick: goBack }, ico('back'));
  const searchBtn = h('button', { class: 'icon-btn', 'data-search': '', 'aria-label': Lx('v6.app.tim_tu'), onclick: () => toggleSearch() }, ico('search'));
  const themeBtn = h('button', { class: 'icon-btn', 'aria-label': Lx('v6.app.doi_sang_toi'), onclick: () => { const cur = document.documentElement.dataset.theme; setThemeMode(cur === 'dark' ? 'light' : 'dark'); } }, ico('theme'));
  const top = embedded
    ? h('header', { class: 'top top-app' }, h('button', { type: 'button', class: 'top-search', 'data-search': '', 'aria-label': Lx('v6.app.tim_tu'), onclick: () => toggleSearch(true) }, ico('search'), h('span', { class: 'ts-t' }, Lx('v6.app.tim_tu_tieng_anh_hoac_nghia'))))
    : h('header', { class: 'top' }, backBtn, titleEl, searchBtn, themeBtn);
  const sbar = h('div', { class: 'searchbar' }, h('div', { class: 'search' }, input, results), embedded ? h('button', { type: 'button', class: 'search-x', onclick: () => toggleSearch(false) }, Lx('app.common.huy')) : null);
  view = h('main', { class: 'view', id: 'view' });
  const bottom = h('nav', { class: 'bottom', 'aria-label': Lx('v6.app.dieu_huong') }, ...TABS.map(([k, ic, t]) => h('a', { href: `#/${k}`, 'data-k': k }, h('b', {}, ico(ic)), t)));
  document.body.replaceChildren(h('div', { class: 'app' }, h('div', { class: 'main' }, top, sbar, view)), bottom);
  document.documentElement.classList.toggle('in-app', embedded);
  mountSearch(input, results, (href) => { toggleSearch(false); go(href); });
}

function parse() {
  const raw = location.hash.replace(/^#\/?/, '') || 'dashboard';
  const [path, qs] = raw.split('?');
  const parts = path.split('/');
  return { name: parts[0] || 'dashboard', arg: parts[1], params: Object.fromEntries(new URLSearchParams(qs || '')) };
}

let swipeDir = 0;
function setupSwipe() {
  const EDGE = 20, SLOP = 10, MIN_DX = 64, FLICK_DX = 36, FLICK_V = 0.5, PULL = 0.35, PULL_MAX = 90;
  const keys = TABS.map(([k]) => k);
  let g = null;
  const sign = () => (getComputedStyle(document.documentElement).direction === 'rtl' ? -1 : 1);
  const cls = document.body.classList;
  const blocked = () => !ROOTS.has(parse().name) || ['searching', 'kb', 'learning', 'focus'].some((c) => cls.contains(c)) || !!document.querySelector('.modal-bg, .gradebar');
  const scrollers = (el) => {
    const out = [];
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      if (n.scrollWidth - n.clientWidth > 1) {
        const ox = getComputedStyle(n).overflowX;
        if (ox === 'auto' || ox === 'scroll') out.push({ x: Math.abs(n.scrollLeft), max: n.scrollWidth - n.clientWidth });
      }
    }
    return out;
  };
  const aim = (st, dx) => {
    const fwd = dx * sign() < 0;
    if (st.sc.some((q) => (fwd ? q.x < q.max - 2 : q.x > 2))) return null;
    const to = keys[keys.indexOf(parse().name) + (fwd ? 1 : -1)];
    return to ? { key: to, dir: fwd ? 1 : -1 } : null;
  };
  const pull = (st, dx) => {
    const px = Math.max(-PULL_MAX, Math.min(PULL_MAX, dx * PULL));
    st.el.style.transition = ''; st.el.style.transform = px ? `translateX(${px}px)` : ''; st.el.style.opacity = px ? String(1 - Math.abs(px) / 400) : '';
  };
  const release = (st, back) => {
    const el = st.el;
    if (back && (el.style.transform || el.style.opacity)) { el.style.transition = 'transform .18s var(--ease), opacity .18s var(--ease)'; setTimeout(() => { el.style.transition = ''; }, 220); } else el.style.transition = '';
    el.style.transform = ''; el.style.opacity = '';
  };
  document.addEventListener('touchstart', (e) => {
    g = null;
    if (e.touches.length !== 1 || !view || blocked()) return;
    const t = e.touches[0];
    if (!view.contains(e.target) || t.clientX < EDGE || t.clientX > window.innerWidth - EDGE) return;
    if (e.target.closest('input,textarea,select,[contenteditable],.mm-wrap,[data-noswipe]')) return;
    g = { x: t.clientX, y: t.clientY, t: Date.now(), sc: scrollers(e.target), mode: 0, el: view };
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!g) return;
    if (e.touches.length !== 1) { release(g, true); g = null; return; }
    const t = e.touches[0], dx = t.clientX - g.x, dy = t.clientY - g.y;
    if (!g.mode) {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
      g.mode = Math.abs(dx) > Math.abs(dy) * 1.5 ? 1 : -1;
    }
    if (g.mode === 1) pull(g, aim(g, dx) ? dx : 0);
  }, { passive: true });
  const end = (e) => {
    const st = g; g = null;
    if (!st) return;
    const t = e.changedTouches[0], dx = t.clientX - st.x, dy = t.clientY - st.y, ax = Math.abs(dx), dt = Math.max(1, Date.now() - st.t);
    const to = e.type === 'touchend' && st.mode === 1 && ax > Math.abs(dy) * 1.5 && (ax >= MIN_DX || (ax >= FLICK_DX && ax / dt >= FLICK_V)) ? aim(st, dx) : null;
    release(st, !to);
    if (to) { swipeDir = to.dir; go(`#/${to.key}`); }
  };
  document.addEventListener('touchend', end, { passive: true });
  document.addEventListener('touchcancel', end, { passive: true });
}

function swipeIn() {
  const dir = swipeDir; swipeDir = 0;
  if (!dir || !view) return;
  view.classList.remove('sw-fwd', 'sw-back');
  void view.offsetWidth;
  view.classList.add(dir > 0 ? 'sw-fwd' : 'sw-back');
  view.addEventListener('animationend', () => view.classList.remove('sw-fwd', 'sw-back'), { once: true });
}

async function route() {
  trackNav();
  const { name, arg, params } = parse();
  Pron.stop();
  leaveLearn();
  document.body.classList.remove('searching');
  const tab = TAB_OF[name] || 'more';
  document.querySelectorAll('.bottom [data-k]').forEach((a) => a.classList.toggle('on', a.dataset.k === tab));
  setTitle(TITLES[name] || Lx('v6.app.6000_tu'));
  backBtn.hidden = ROOTS.has(name);
  document.body.classList.toggle('sub', !ROOTS.has(name));
  document.body.classList.toggle('with-search', SEARCH_ON.has(name));
  clear(view).append(h('p', { class: 'muted' }, Lx('v6.app.dang_tai')));
  window.scrollTo(0, 0);
  try {
    document.body.classList.toggle('focus', params.focus === '1');
    if (params.focus === '1') document.body.append(h('button', { type: 'button', class: 'btn focus-exit', onclick: () => { document.querySelectorAll('.focus-exit').forEach((x) => x.remove()); goBack(); } }, Lx('v6.app.thoat')));
    else document.querySelectorAll('.focus-exit').forEach((x) => x.remove());
    if (name === 'dashboard') await renderHome(view);
    else if (name === 'learn') await renderLearn(view, params, go);
    else if (name === 'mindmap') renderMindmap(params);
    else if (name === 'session') await renderSession(view, params, go);
    else if (name === 'recall') await renderRecall(view, params, go);
    else if (name === 'reverse') await renderReverse(view, params, go);
    else if (name === 'semantic') await renderSemantic(view, params, go);
    else if (name === 'palace') await renderPalace(view, params, go);
    else if (name === 'mymap') await renderKnowledge(view, params, go);
    else if (name === 'contrast') await renderContrast(view, params, go);
    else if (name === 'examples') await renderExamples(view, params, go);
    else if (name === 'pronlab') await renderPronLab(view, params, go);
    else if (name === 'plisten') await renderProgressive(view, params, go);
    else if (name === 'chat') await renderChat(view, params, go);
    else if (name === 'errors') await renderErrors(view, params, go);
    else if (name === 'weekly') await renderWeekly(view, params, go);
    else if (name === 'insights') await renderInsights(view, params, go);
    else if (name === 'placement') await renderPlacement(view, params, go);
    else if (name === 'challenge') await renderChallenge(view, params, go);
    else if (name === 'topics') renderTopics();
    else if (name === 'topic') await renderTopic(arg, params);
    else if (name === 'word') await renderWord(arg);
    else if (name === 'communication') await renderCommunication(view, params, go);
    else if (name === 'listening') await renderListening(view, params, go);
    else if (name === 'speaking') await renderSpeaking(view, params, go);
    else if (name === 'flashcards') await renderFlashcards(view, params, go);
    else if (name === 'review') await renderDailyReview(view);
    else if (name === 'quiz') await renderQuiz(view, params, go);
    else if (name === 'analytics') { await renderAnalytics(view, params, go); view.prepend(h('div', { class: 'tiles three', style: { marginBottom: '14px' } }, ...[['🗓️', Lx('v6.app.bao_cao_tuan'), Lx('v6.app.7_ngay_qua'), '#/weekly'], ['🧭', Lx('v6.app.ban_do'), Lx('v6.app.chu_de_da_vung'), '#/mymap'], ['📐', Lx('v6.app.chi_so'), Lx('v6.app.do_nho_toc_do'), '#/insights']].map(([ic, t, d, href]) => h('a', { class: 'tile', href }, h('div', { class: 'ti' }, ic), h('b', {}, t), h('span', {}, d))))); }
    else if (name === 'favorites') await renderFavorites(view);
    else if (name === 'settings') await renderSettings();
    else if (name === 'more') renderMore();
    else go('#/dashboard');
    if (TITLES[name] === undefined && view.querySelector('h2')) setTitle(view.querySelector('h2').textContent);
    tidyIntro();
    swipeIn();
  } catch (e) {
    console.error(e);
    clear(view).append(h('div', { class: 'card' }, h('h3', {}, Lx('v6.app.co_loi_khi_tai_man_hinh')), h('p', { class: 'small muted' }, errText(e)), h('a', { class: 'btn', href: '#/dashboard' }, Lx('v6.app.ve_trang_hom_nay'))));
  }
}

function renderMindmap(params) {
  const holder = h('div');
  clear(view).append(modeTabs('mindmap'), holder);
  createMindmap(holder, { go, focus: params.focus === '1' ? undefined : params.focus });
  const bars = holder.querySelectorAll('.mm-tools');
  if (bars[1]) { const d = h('details', { class: 'mm-filters' }, h('summary', {}, Lx('v6.app.bo_loc_cap_do_trang_thai'))); bars[1].before(d); d.append(bars[1]); }
}

function tidyIntro() {
  const first = [...view.children].slice(0, 2).find((el) => el.classList.contains('card'));
  if (!first) return;
  const h2 = first.querySelector(':scope > h2, :scope > .row > h2');
  if (!h2 || h2.children.length) return;
  first.classList.add('intro');
  h2.classList.add('eyebrow');
  h2.textContent = h2.textContent.replace(/^[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}️‍\s]+/u, '');
}

function renderMore() {
  clear(view).append(h('p', { class: 'page-lead' }, Lx('v6.app.chon_mot_o_de_bat_dau')));
  for (const [title, note, acc, items] of MORE) {
    view.append(h('section', { class: 'pgroup', style: `--acc:${acc}` },
      h('div', { class: 'pgroup-head' }, h('h3', {}, title), note ? h('span', {}, note) : null),
      h('div', { class: 'pgrid' }, ...items.map(([ic, vi, desc, href]) => h('a', { class: 'ptile', href },
        h('span', { class: 'pt-ic', 'aria-hidden': 'true' }, ic),
        h('b', {}, vi),
        h('span', { class: 'pt-d' }, desc))))));
  }
}

function topicTile(t, tp) {
  const p = (tp && tp[t.id]) || { learned: 0 };
  const total = t.count || 200;
  const pc = pct(p.learned, total);
  return h('a', { class: `ttile${p.learned ? ' started' : ''}`, href: `#/topic/${t.id}`, style: `--acc:${TOPIC_ACC[t.group] || 'var(--c-primary)'}` },
    h('div', { class: 'tt-top' }, h('span', { class: 'tt-ic', 'aria-hidden': 'true' }, t.icon), h('span', { class: 'tt-no' }, String(t.num))),
    h('b', { class: 'tt-nm' }, L10n.nameNode(t.name_vi, t.name_en)),
    h('span', { class: 'tt-en', lang: 'en' }, t.name_en),
    h('div', { class: 'tt-foot' }, bar(p.learned, total), h('span', { class: 'tt-pc' }, `${p.learned}/${total} · ${pc}%`)));
}

function renderTopics() {
  const tp = byTopic();
  clear(view).append(h('p', { class: 'page-lead' }, Lx('v6.app.chon_mot_chu_de_de_hoc')));
  for (const [g, name] of Object.entries(Vocab.topics.groups)) {
    view.append(h('section', { class: 'tgroup', style: `--acc:${TOPIC_ACC[g] || 'var(--c-primary)'}` },
      h('div', { class: 'pgroup-head' }, h('h3', {}, name)),
      h('div', { class: 'tgrid' }, ...Vocab.topics.topics.filter((t) => t.group === g).map((t) => topicTile(t, tp)))));
  }
}

async function renderTopic(tid, params) {
  const t = Vocab.topic(tid);
  if (!t) { go('#/topics'); return; }
  setTitle(`${t.icon} ${L10n.name(t.name_vi, t.name_en)}`);
  const words = await Vocab.topicWords(tid);
  const branch = params.branch || '';
  const list = h('div', { class: 'list' });
  const filter = { q: '', cefr: '', status: '' };
  const now = Date.now() / 1000;
  const dueN = words.filter((w) => { const r = Store.rec(w.id); return r && r.reviews && r.next_review <= now; }).length;
  const draw = () => {
    clear(list);
    const ws = words.filter((w) => (!branch || w.branch_id === branch) && (!filter.cefr || w.cefr === filter.cefr) && (!filter.status || statusOf(Store.rec(w.id)) === filter.status) && (!filter.q || w.word.toLowerCase().includes(filter.q) || L10n.meaning(w).toLowerCase().includes(filter.q)));
    list.append(...ws.slice(0, 300).map((w) => { const st = statusOf(Store.rec(w.id)); return wordRow(w, st === 'new' ? cefrChip(w.cefr) : h('span', { class: 'tag' }, STATUS_LABEL[st])); }));
    if (!ws.length) list.append(h('p', { class: 'muted' }, Lx('v6.app.khong_co_tu_phu_hop_bo')));
  };
  const tp = byTopic()[tid];
  const filters = h('details', { class: 'more' }, h('summary', {}, Lx('v6.app.loc_danh_sach_tu')),
    h('div', { class: 'col' },
      h('input', { type: 'search', placeholder: Lx('v6.app.tim_trong_chu_de'), oninput: (e) => { filter.q = e.target.value.toLowerCase(); draw(); } }),
      h('div', { class: 'row' },
        h('select', { onchange: (e) => { filter.cefr = e.target.value; draw(); } }, h('option', { value: '' }, Lx('v6.app.moi_cap_do')), ...['A1', 'A2', 'B1', 'B2', 'C1'].map((l) => h('option', { value: l }, l))),
        h('select', { onchange: (e) => { filter.status = e.target.value; draw(); } }, h('option', { value: '' }, Lx('v6.app.moi_trang_thai')), ...Object.entries(STATUS_LABEL).map(([k, v]) => h('option', { value: k }, v))))));
  clear(view).append(
    h('div', { class: 'card' },
      h('div', { class: 'row', style: { gap: '14px', flexWrap: 'nowrap' } }, h('div', { style: { fontSize: '44px' } }, t.icon), h('div', {}, h('h2', { style: { margin: 0 } }, `${t.num}. `, L10n.nameNode(t.name_vi, t.name_en)), h('div', { class: 'muted small' }, Lx('v6.app.tu', { name_en: t.name_en, count_v: t.count })))),
      h('div', { class: 'row between small', style: { marginTop: '12px' } }, h('span', {}, Lx('v6.app.da_hoc_nho_chac', { learned: tp.learned, mastered: tp.mastered })), h('b', {}, `${pct(tp.learned, t.count)}%`)), bar(tp.learned, t.count),
      h('div', { class: 'col', style: { marginTop: '14px' } },
        h('a', { class: 'btn pri big', href: `#/learn?set=new&topic=${tid}` }, Lx('v6.app.hoc_tu_moi_chu_de_nay')), Clips.status(tid),
        dueN ? h('a', { class: 'btn block', href: `#/learn?set=due&topic=${tid}` }, Lx('v6.app.on_tu_den_han', { dueN })) : null),
      h('div', { class: 'tiles', style: { marginTop: '12px' } }, ...[['💬', Lx('v6.app.giao_tiep'), `#/communication?topic=${tid}`], ['🎧', Lx('v6.app.nghe'), `#/listening?topic=${tid}`], ['📝', Lx('v6.app.kiem_tra'), `#/quiz?topic=${tid}&start=1`],
        ['🗺️', 'Mindmap', `#/mindmap?focus=${tid}`], ['🧩', Lx('v6.app.tai_tao'), `#/reverse?t=${tid}`], ['🃏', Lx('v6.app.the_tu'), `#/flashcards?topic=${tid}`]].map(([ic, l, href]) => h('a', { class: 'tile', href, style: { minHeight: '70px', alignItems: 'center', textAlign: 'center' } }, h('div', { class: 'ti' }, ic), h('b', {}, l))))),
    h('div', { class: 'tabs', style: { marginTop: '16px' } }, h('button', { class: branch ? '' : 'on', onclick: () => go(`#/topic/${tid}`) }, Lx('v6.app.tat_ca', { count_v: t.count })),
      ...t.branches.map((b) => { const bs = byBranch(b.id); return h('button', { class: branch === b.id ? 'on' : '', onclick: () => go(`#/topic/${tid}?branch=${b.id}`) }, L10n.nameNode(b.name_vi, b.name_en), ` ${bs.learned}/${b.count}`); })),
    filters, h('div', { style: { height: '10px' } }), list);
  draw();
}

async function renderWord(id) {
  const w = await Vocab.word(id);
  if (!w) { clear(view).append(h('p', {}, Lx('v6.app.khong_tim_thay_tu'))); return; }
  const t = Vocab.topic(w.topic_id), b = Vocab.branch(w.branch_id);
  const r = Store.rec(id);
  await L10n.ensure({ words: [w], names: [[t.name_vi, t.name_en], [b.name_vi, b.name_en]], notes: [w.example_context] });
  let extra = await getExtra(w);
  const extraBox = h('div', {});
  const favBtn = h('button', { class: 'btn', onclick: async () => { const f = await Store.toggleFavorite(id); favBtn.textContent = f ? Lx('v6.app.da_luu') : Lx('v6.app.yeu_thich'); } }, r && r.favorite ? Lx('v6.app.da_luu') : Lx('v6.app.yeu_thich'));
  const chips = (arr, linkify) => arr && arr.length ? h('div', { class: 'row' }, ...arr.map((x) => { const m = linkify && Vocab.index.find((y) => y.word.toLowerCase() === String(x).toLowerCase()); return m ? h('a', { class: 'chip', href: `#/word/${m.id}` }, x) : h('span', { class: 'chip' }, x); })) : h('span', { class: 'muted small' }, '—');
  const pairs = (own, ai) => (own.length ? own : ai)?.length ? h('div', { class: 'list' }, ...(own.length ? own : ai).map((p) => h('div', { class: 'item' }, h('div', { class: 'grow' }, p.en, h('div', { class: 'muted small' }, own.length ? L10n.lineNode(p.vi, p.en) : p.vi)), h('button', { class: 'btn sm', onclick: () => Pron.speak(p.en) }, '🔊')))) : h('span', { class: 'muted small' }, '—');
  const drawExtra = () => {
    clear(extraBox);
    const ex = { example_en: w.example_en || extra?.example_en, example_vi: w.example_en ? L10n.exampleTr(w) : extra?.example_vi, example_context: w.example_context ? L10n.note(w.example_context) : extra?.example_context };
    const aiTag = !w.example_en && extra ? h('span', { class: 'chip tiny', title: Lx('v6.app.noi_dung_do_ai_tao_da') }, 'AI') : null;
    extraBox.append(
      h('div', { class: 'card' }, h('h3', {}, Lx('v6.app.vi_du_cach_dung'), aiTag),
        ex.example_en ? h('div', {}, h('div', { style: { fontSize: '17px' } }, '💬 ', ex.example_en, ' ', h('button', { class: 'btn sm', onclick: () => Pron.speak(ex.example_en) }, '🔊')), h('div', { class: 'muted' }, ex.example_vi), h('div', { class: 'tiny muted' }, ex.example_context ? Lx('v6.app.tinh_huong', { example_context: ex.example_context }) : ''))
          : h('div', { class: 'small muted' }, Lx('v6.app.tu_nay_chua_co_cau_vi')),
        !extra ? (Store.mode === 'server'
          ? h('button', { class: 'btn sm pri', style: { marginTop: '8px' }, onclick: async (e) => { e.target.disabled = true; e.target.textContent = Lx('v6.app.dang_tao'); try { extra = await getExtra(w, { generate: true }); drawExtra(); } catch (err) { toast(err.message); e.target.disabled = false; e.target.textContent = Lx('v6.app.bo_sung_vi_du_collocations_bang'); } } }, Lx('v6.app.bo_sung_vi_du_collocations_bang'))
          : h('div', { class: 'tiny muted' }, Lx('v6.app.bat_dong_bo_voi_du_lieu'))) : null,
        extra && w.example_en && extra.example_en ? h('div', { class: 'small', style: { marginTop: '8px' } }, '💬 ', extra.example_en, ' ', h('span', { class: 'chip tiny' }, 'AI'), h('div', { class: 'muted' }, extra.example_vi)) : null,
        h('dl', { class: 'kv', style: { marginTop: '10px' } },
          h('dt', {}, Lx('v6.app.collocations')), h('dd', {}, chips(extra?.collocations)),
          h('dt', {}, Lx('v6.app.dong_nghia')), h('dd', {}, chips(extra?.synonyms, true)), h('dt', {}, Lx('v6.app.trai_nghia')), h('dd', {}, chips(extra?.antonyms, true)),
          h('dt', {}, Lx('v6.app.ho_tu')), h('dd', {}, chips(w.word_family, true)), h('dt', {}, Lx('v6.app.cum_lien_quan')), h('dd', {}, chips(w.related_phrases, true)))),
      h('div', { class: 'card' }, h('h3', {}, Lx('v6.app.mau_cau_giao_tiep')),
        h('div', { class: 'small muted' }, Lx('v6.app.mau_cau_noi')), pairs(w.speaking_examples, extra?.speaking_examples),
        h('div', { class: 'small muted', style: { marginTop: '8px' } }, Lx('v6.app.cau_hoi')), pairs(w.question_examples, extra?.question_examples),
        h('div', { class: 'small muted', style: { marginTop: '8px' } }, Lx('v6.app.cau_tra_loi')), pairs(w.answer_examples, extra?.answer_examples),
        w.dialogue_reference.length ? h('div', { class: 'row', style: { marginTop: '8px' } }, h('span', { class: 'small muted' }, Lx('v6.app.hoi_thoai')), ...w.dialogue_reference.map((d) => h('a', { class: 'chip', href: `#/communication?topic=${d.split('-')[0]}&tab=dialogues` }, d))) : null),
      (L10n.usageNote(w) || extra?.usage_note || extra?.common_mistakes?.length) ? h('div', { class: 'card' }, h('h3', {}, Lx('v6.app.ghi_chu_loi_thuong_gap')),
        L10n.usageNote(w) ? h('p', { class: 'small' }, L10n.usageNote(w)) : null, extra?.usage_note ? h('p', { class: 'small' }, extra.usage_note) : null,
        extra?.common_mistakes?.length ? h('ul', { class: 'small' }, ...extra.common_mistakes.map((m) => h('li', {}, m))) : null) : null);
  };
  const ipa = (flag, val, acc) => h('div', { class: 'row', style: { justifyContent: 'center' } }, h('span', { class: 'muted' }, flag), h('span', { style: { fontSize: '18px' } }, val || '—'), h('button', { class: 'btn sm', onclick: () => Pron.speak(w.word, { accent: acc }) }, '🔊'));
  clear(view).append(
    h('div', { class: 'card whero' },
      h('div', { class: 'word' }, w.word),
      h('div', { class: 'col', style: { gap: '4px', marginTop: '8px' } }, ipa('🇬🇧', w.ipa_uk, 'uk'), ipa('🇺🇸', w.ipa_us, 'us')),
      h('div', { class: 'row', style: { justifyContent: 'center', marginTop: '8px' } }, cefrChip(w.cefr), h('span', { class: 'chip' }, (w.part_of_speech || []).join(', ') || '—'), w.register !== 'neutral' ? h('span', { class: 'chip' }, w.register) : null),
      h('div', { class: 'mean' }, L10n.label(w)),
      L10n.others(w).length ? h('div', { class: 'muted' }, Lx('v6.app.nghia_khac'), L10n.others(w).join('; ')) : null,
      h('div', { class: 'small muted', style: { marginTop: '8px' } }, h('a', { href: `#/topic/${t.id}` }, `${t.icon} ${L10n.name(t.name_vi, t.name_en)}`), ' › ', h('a', { href: `#/topic/${t.id}?branch=${b.id}` }, L10n.name(b.name_vi, b.name_en))),
      h('div', { class: 'row', style: { justifyContent: 'center', marginTop: '14px' } }, favBtn, h('a', { class: 'btn pri', href: `#/learn?ids=${w.id}` }, Lx('v6.app.on_tu_nay')), h('a', { class: 'btn', href: `#/mindmap?focus=${w.id}` }, Lx('v6.app.mindmap')))),
    extraBox,
    h('details', { class: 'more' }, h('summary', {}, Lx('v6.app.tien_do_thong_tin_them')),
      h('div', {}, h('dl', { class: 'kv' }, h('dt', {}, Lx('v6.app.trang_thai')), h('dd', {}, STATUS_LABEL[statusOf(r)]), h('dt', {}, Lx('v6.app.muc_nho')), h('dd', {}, `${masteryLevel(r)}/5`),
        h('dt', {}, Lx('v6.app.on_tiep')), h('dd', {}, r && r.reviews ? fmtWhen(r.next_review) : '—'), h('dt', {}, Lx('v6.app.dung_sai')), h('dd', {}, r ? `${r.correct || 0} / ${r.wrong || 0}` : '0 / 0'),
        h('dt', {}, Lx('v6.app.tu_goc')), h('dd', {}, w.lemma), w.spelling_variants.length ? [h('dt', {}, Lx('v6.app.bien_the')), h('dd', {}, w.spelling_variants.join(', '))] : null,
        h('dt', {}, Lx('v6.app.tan_suat')), h('dd', {}, w.frequency_rank ? `#${w.frequency_rank}` : `Zipf ${w.zipf}`), h('dt', {}, Lx('v6.app.ma')), h('dd', {}, w.id)))));
  drawExtra();
  try { view.append(await smartWordCard(w)); } catch (e) { console.warn('smart card', e); }
}

function seg(options, current, onPick, label) {
  const box = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label });
  for (const [v, l] of options) {
    const on = String(v) === String(current);
    const b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(on), class: on ? 'on' : '', onclick: async () => {
      box.querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
      try { await onPick(v); } catch (err) { toast(err.message || String(err)); }
    } }, l);
    box.append(b);
  }
  return box;
}

function setRow(icon, title, hint, control, { stack = false, danger = false } = {}) {
  return h('div', { class: `set-row${stack ? ' stacked' : ''}${danger ? ' danger' : ''}` },
    h('div', { class: 'set-main' },
      h('span', { class: 'set-ic', 'aria-hidden': 'true' }, icon),
      h('div', { class: 'set-tx' }, h('b', {}, title), hint ? h('span', {}, hint) : null),
      stack ? null : control),
    stack && control ? h('div', { class: 'set-ctl' }, control) : null);
}
const setGroup = (title, acc, ...rows) => h('section', { class: 'set-group', style: `--acc:${acc}` }, h('h3', {}, title), h('div', { class: 'set-list' }, ...rows));

async function renderSettings() {
  const s = Store.state.settings;
  const smart = Store.state.smart;
  const saved = (msg = Lx('v6.app.da_luu_2')) => toast(msg);
  const voiceSel = (acc) => {
    const key = acc === 'uk' ? 'voice_uk' : 'voice_us';
    return h('select', { 'aria-label': Lx('v6.app.giong', { acc: acc.toUpperCase() }), onchange: (e) => { Store.setPref(key, e.target.value); saved(); } }, h('option', { value: '' }, Lx('v6.app.tu_chon_giong_phu_hop')),
      ...Pron.voices(acc).map((v) => h('option', { value: v.name, selected: Store.prefs[key] === v.name }, `${v.name} (${v.lang})`)));
  };
  const voiceCtl = (acc) => h('div', { class: 'set-inline' }, voiceSel(acc), h('button', { class: 'btn sm', type: 'button', onclick: () => Pron.speak('Hello, nice to meet you.', { accent: acc }) }, Lx('v6.app.nghe_thu')));
  const fileIn = h('input', { type: 'file', accept: 'application/json', hidden: true, onchange: async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { const data = JSON.parse(await f.text()); const mode = await askChoice({ title: Lx('v6.app.khoi_phuc_tien_do_6000_tu'), message: Lx('v6.app.gop_file_nay_voi_tien_do'), buttons: [{ id: 'merge', text: Lx('v6.app.gop_voi_tien_do_hien_tai') }, { id: 'replace', type: 'destructive', text: Lx('v6.app.thay_the_toan_bo') }, { id: 'cancel', type: 'cancel' }] }); if (mode !== 'merge' && mode !== 'replace') { e.target.value = ''; return; } const r = await Store.importBackup(data, mode); toast(Lx('v6.app.da_khoi_phuc_muc_tu', { imported: r.imported })); route(); } catch (err) { toast(Lx('v6.app.loi') + err.message); }
    e.target.value = '';
  } });
  const exportBackup = async () => {
    const data = await Store.exportBackup();
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `vocab6000-backup-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a); a.click(); a.remove(); toast(Lx('v6.app.da_xuat_file_sao_luu'));
  };
  const sessMin = Number(smart.session_minutes) === 50 ? 45 : Number(smart.session_minutes || 45);
  const pl = smart.placement;
  const report = await Vocab.report().catch(() => null);

  clear(view).append(
    h('p', { class: 'page-lead' }, Lx('v6.app.moi_thay_doi_duoc_luu_ngay')),
    setGroup(Lx('v6.app.hien_thi_giong_doc'), 'var(--k-ai)',
      setRow('🎨', Lx('v6.app.che_do_mau'), appTheme() ? Lx('v6.app.ap_dung_cho_toan_bo_app') : null, seg([['auto', Lx('v6.app.tu_dong')], ['light', Lx('v6.app.sang')], ['dark', Lx('v6.app.toi')]], themeMode(), (v) => { setThemeMode(v); }, Lx('v6.app.che_do_mau')), { stack: true }),
      setRow('🗣️', Lx('v6.app.giong_doc_mac_dinh'), null, seg([['us', Lx('v6.app.anh_my_us')], ['uk', Lx('v6.app.anh_anh_uk')]], s.accent === 'uk' ? 'uk' : 'us', async (v) => { await Store.setSettings({ accent: v }); saved(); }, Lx('v6.app.giong_doc_mac_dinh')), { stack: true }),
      setRow('⏩', Lx('v6.app.toc_do_doc'), null, seg([0.75, 1, 1.25, 1.5].map((r) => [r, `${r}×`]), Number(Store.prefs.rate || 1), (v) => Store.setPref('rate', Number(v)), Lx('v6.app.toc_do_doc')), { stack: true }),
      setRow('🎙️', Lx('v6.app.giong_anh_anh_uk'), Lx('v6.app.chon_giong_co_san_tren_may'), voiceCtl('uk'), { stack: true }),
      setRow('🎧', Lx('v6.app.giong_anh_my_us'), Lx('v6.app.chon_giong_co_san_tren_may'), voiceCtl('us'), { stack: true })),
    setGroup(Lx('v6.app.muc_tieu_hoc'), 'var(--k-vocab)',
      setRow('🎯', Lx('v6.app.tu_moi_moi_ngay'), Lx('v6.app.he_thong_tu_giam_khi_ban'), seg([10, 15, 20, 25, 30].map((g) => [g, String(g)]), Number(s.daily_goal), async (v) => { await Store.setSettings({ daily_goal: Number(v) }); saved(Lx('v6.app.da_luu_muc_tieu')); }, Lx('v6.app.tu_moi_moi_ngay')), { stack: true }),
      setRow('⏱️', Lx('v6.app.thoi_luong_buoi_hoc'), Lx('v6.app.dung_cho_buoi_hoc_tron_goi'), seg([30, 45, 60].map((m) => [m, Lx('v6.app.phut', { m })]), sessMin, async (v) => { await Store.setSmart({ session_minutes: Number(v) }); saved(); }, Lx('v6.app.thoi_luong_buoi_hoc')), { stack: true }),
      pushRow(s)),
    setGroup(Lx('v6.app.on_tap_thong_minh'), 'var(--k-listen)',
      setRow('🧠', Lx('v6.app.thuat_toan_on'), Lx('v6.app.sm_2_co_dien_fsrs_thich'), seg([['sm2', 'SM-2'], ['fsrs', 'FSRS-4.5']], smart.algorithm === 'fsrs' ? 'fsrs' : 'sm2', async (v) => { await Store.setSmart({ algorithm: v }); toast(v === 'fsrs' ? Lx('v6.app.da_chuyen_sang_fsrs_lich_on') : Lx('v6.app.da_chuyen_sang_sm_2')); }, Lx('v6.app.thuat_toan_on')), { stack: true }),
      setRow('📶', Lx('v6.app.do_kho_bai_tap'), null, h('select', { 'aria-label': Lx('v6.app.do_kho_bai_tap'), onchange: async (e) => { await Store.setSmart({ difficulty: e.target.value }); saved(); } },
        ...[['auto', Lx('v6.app.tu_dong_theo_ket_qua_cua')], ['1', Lx('v6.app.muc_1_nhan_biet_trac_nghiem')], ['2', Lx('v6.app.muc_2_tu_nho_go_tu')], ['3', Lx('v6.app.muc_3_van_dung_dat_cau')]].map(([v, l]) => h('option', { value: v, selected: String(smart.difficulty || 'auto') === v }, l))), { stack: true }),
      setRow('🧪', Lx('v6.app.kiem_tra_dau_vao'), pl ? Lx('v6.app.bo_qua_tu_da_biet', { skip_levels: (pl.skip_levels || []).join(', ') || Lx('v6.app.khong'), estimated_known: pl.estimated_known }) : Lx('v6.app.bo_qua_phan_da_biet_hoc'),
        h('a', { class: 'btn sm', href: '#/placement' }, pl ? Lx('v6.app.lam_lai') : Lx('v6.app.bat_dau')))),
    setGroup(Lx('v6.app.du_lieu_sao_luu'), 'var(--k-quiz)',
      setRow('💾', Lx('v6.app.noi_luu_tien_do'), Store.mode === 'server' ? Lx('v6.app.dong_bo_voi_du_lieu_hoc') : Lx('v6.app.chi_luu_tren_thiet_bi_nay'),
        wv && wv.initData ? h('button', { class: 'btn sm', type: 'button', onclick: () => { Store.setConsent(Store.mode !== 'server'); location.reload(); } }, Store.mode === 'server' ? Lx('v6.app.chi_luu_may') : Lx('v6.app.bat_dong_bo')) : null),
      !L10n.isSource && Store.initData ? setRow('🌐', Lx('v6.l10n.row_title'), Lx('v6.l10n.row_hint', { num: L10n.size() }),
        h('button', { class: 'btn sm', type: 'button', onclick: async () => { try { await L10n.clear(); toast(Lx('v6.l10n.cleared')); route(); } catch (e) { toast(errText(e)); } } }, Lx('v6.l10n.clear'))) : null,
      Store.serverError ? h('div', { class: 'set-note bad' }, Lx('v6.app.khong_ket_noi_duoc_du_lieu', { serverError: Store.serverError })) : null,
      setRow('🗂️', Lx('v6.app.sao_luu_khoi_phuc'), Lx('v6.app.file_json_chua_toan_bo_tien'),
        h('div', { class: 'set-btns' }, h('button', { class: 'btn pri', type: 'button', onclick: exportBackup }, Lx('v6.app.xuat_file')), h('button', { class: 'btn', type: 'button', onclick: () => fileIn.click() }, Lx('v6.app.nhap_file')), fileIn), { stack: true }),
      Store.mode === 'local' ? setRow('🗑️', Lx('v6.app.xoa_du_lieu_tren_thiet_bi'), Lx('v6.app.khong_the_hoan_tac'),
        h('button', { class: 'btn sm bad', type: 'button', onclick: async () => { if (await askConfirm(Lx('v6.app.xoa_toan_bo_tien_do_luu'))) { await Store.resetLocal(); toast(Lx('v6.app.da_xoa')); route(); } } }, Lx('v6.app.xoa')), { danger: true }) : null),
    h('details', { class: 'more set-about' }, h('summary', {}, Lx('v6.app.nguon_du_lieu_giay_phep')),
      h('div', {},
        h('ul', { class: 'small' },
          h('li', {}, Lx('v6.app.cefr_cefr_j_wordlist_1_5')),
          h('li', {}, Lx('v6.app.ipa_anh_anh_britfone_3_0')),
          h('li', {}, Lx('v6.app.tan_suat_wordfreq_cc_by_sa')),
          h('li', {}, Lx('v6.app.am_thanh_giong_doc_cua_trinh'))),
        report ? h('p', { class: 'tiny muted' }, Lx('v6.app.du_lieu_muc_tu_a1_a2', { total: report.total, A1: report.cefr.A1, A2: report.cefr.A2, B1: report.cefr.B1, B2: report.cefr.B2, C1: report.cefr.C1, generated: report.generated })) : null)));
}

function pushRow(s) {
  if (Store.mode !== 'server') return setRow('🔔', Lx('v6.app.gui_tu_moi_ngay'), Lx('v6.app.bat_dong_bo_du_lieu_de'), null);
  const p = s.push || { enabled: false, time: '20:00' };
  const save = async (patch) => {
    try { await Store.setSettings(patch); const np = Store.state.settings.push || {}; toast(np.enabled ? Lx('v6.app.gia_su_se_gui_luc_lan', { time: np.time, x: np.first_send === 'today' ? Lx('v6.app.hom_nay_2') : Lx('v6.app.ngay_mai') }) : Lx('v6.app.da_tat_lich_gui')); }
    catch (e) { toast(Lx('v6.app.khong_luu_duoc', { message: errText(e) })); }
  };
  const at = h('input', { type: 'time', value: p.time || '20:00', step: 60, 'aria-label': Lx('v6.app.gio_gui'), disabled: !p.enabled, onchange: (e) => { if (on.checked) save({ push_enabled: true, push_time: e.target.value }); } });
  const on = h('input', { type: 'checkbox', role: 'switch', checked: !!p.enabled, 'aria-label': Lx('v6.app.tu_gui_tu_moi_ngay'), onchange: (e) => { at.disabled = !e.target.checked; save({ push_enabled: e.target.checked, push_time: at.value }); } });
  return setRow('🔔', Lx('v6.app.gui_tu_moi_ngay'), Lx('v6.app.tu_moi_lan_theo_muc_tieu', { daily_goal: s.daily_goal }),
    h('div', { class: 'set-inline end' }, at, h('label', { class: 'switch' }, on, h('span', { 'aria-hidden': 'true' }))));
}

function askConsent() {
  return new Promise((resolve) => {
    const m = modal(h('div', {}, h('h3', {}, Lx('v6.app.luu_tien_do_hoc_o_dau')),
      h('p', { class: 'small' }, Lx('v6.app.ban_co_muon_luu_tien_do')),
      h('p', { class: 'tiny muted' }, Lx('v6.app.du_lieu_chi_luu_tren_dien')),
      h('div', { class: 'row' }, h('button', { class: 'btn pri', onclick: () => { Store.setConsent(true); m.close(); resolve(true); } }, Lx('v6.app.dong_y_dong_bo')), h('button', { class: 'btn', onclick: () => { Store.setConsent(false); m.close(); resolve(false); } }, Lx('v6.app.chi_luu_tren_thiet_bi')))), { closable: false });
  });
}

function keyboardHelper() {
  const isField = (el) => el && el.matches && el.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]),textarea,[contenteditable=true]');
  const bring = () => { const el = document.activeElement; if (isField(el)) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  document.addEventListener('focusin', (e) => { if (!isField(e.target)) return; document.body.classList.add('kb'); setTimeout(bring, 300); setTimeout(bring, 700); });
  document.addEventListener('focusout', () => setTimeout(() => { if (!isField(document.activeElement)) document.body.classList.remove('kb'); }, 120));
  if (window.visualViewport) visualViewport.addEventListener('resize', () => setTimeout(bring, 60));
  window.addEventListener('resize', () => setTimeout(bring, 60));
}

async function boot() {
  if (wv) { try { wv.ready(); wv.expand(); } catch {} }
  applyTheme();
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
  window.addEventListener('app-theme', applyTheme);
  keyboardHelper();
  document.title = Lx('v6.index.title');
  document.body.replaceChildren(h('div', { class: 'view' }, h('p', { class: 'muted' }, Lx('v6.app.dang_tai_6000_tu'))));
  await Vocab.init();
  const initData = wv && wv.initData ? wv.initData : '';
  if (initData && Store.consent() === null) await askConsent();
  await Store.init({ initData });
  await L10n.init(Store);
  shell();
  window.addEventListener('app-lang', async () => { await L10n.init(Store); document.title = Lx('v6.index.title'); shell(); await route(); });
  window.addEventListener('hashchange', route);
  setupSwipe();
  if (wv && wv.onBack) wv.onBack(() => {
    const bgs = document.querySelectorAll('.modal-bg');
    if (bgs.length) { const bg = bgs[bgs.length - 1]; if (bg.dataset.closable !== '0') bg.remove(); return true; }
    if (document.body.classList.contains('searching')) { toggleSearch(false); return true; }
    const fx = document.querySelector('.focus-exit'); if (fx) { fx.click(); return true; }
    return navBackStep();
  });
  setInterval(() => { if (document.visibilityState === 'visible') Store.addSeconds(30); }, 30000);
  await route();
  if (Store.serverError) toast(Lx('v6.app.khong_ket_noi_duoc_du_lieu_2'));
  window.__v6 = { Vocab, Store, go };
}

boot().catch((e) => { console.error(e); document.body.replaceChildren(h('div', { class: 'view' }, h('h3', {}, Lx('v6.app.khong_tai_duoc_ung_dung')), h('p', {}, errText(e)))); });
