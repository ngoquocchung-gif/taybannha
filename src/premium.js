'use strict';
(function () {
  const Lx = (k, v) => window.AppI18n.t(k, v);
  Lx.map = (o) => window.AppI18n.lazy(o);
  const Cap = window.Capacitor;
  const isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  const APP_ID = '__APP_ID__';
  const DAY = 86400000, TRUST_DAYS = 3;
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
  };
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const vnd = (n) => Lx('premium.vnd.d', { vn: window.AppI18n.fmt.number(Math.round(Number(n) || 0)) });
  const ic = (id, cls) => `<svg class="ic${cls ? ' ' + cls : ''}"><use href="#${id}"/></svg>`;
  const toast = (t, ms) => { try { window.AppHost && window.AppHost.toast ? window.AppHost.toast(t, ms) : null; } catch (_) {} };

  const CFG = { entitlement: 'pro', rcKey: '' }, PRODUCT = window.AppProduct || {}, FREE = PRODUCT.free || {}, INTERNAL = PRODUCT.stage === 'internal';
  const MINUTES = { teacher: 'freeTeacherMin', voice: 'freeSessionMin', interp: 'freeInterpMin' }, CAREER = 'career';
  const BENEFITS = [['i-shield', 'ads'], ['i-mic', 'calls'], ['i-people', 'career']];
  const PLANS = Lx.map([
    { id: 'm12', months: 12, name: '@@premium.plans.12_thang', tag: '@@premium.plans.thanh_thao', price: 599000, rcPackage: '$rc_annual', badge: '@@premium.plans.tiet_kiem_nhat',
      goal: '@@premium.plans.ca_nam_luyen_noi_deu_dan' },
    { id: 'm3', months: 3, name: '@@premium.plans.3_thang', tag: '@@premium.plans.tang_toc', price: 199000, rcPackage: '$rc_three_month',
      goal: '@@premium.plans.mot_khoa_ngan_de_tu_tin' },
  ]);
  const PRODUCT_NAMES = Lx.map({ monthly: '@@premium.product_names.1_thang', three_month: '@@premium.product_names.3_thang', six_month: '@@premium.product_names.6_thang', yearly: '@@premium.product_names.12_thang', annual: '@@premium.product_names.12_thang', dev: '@@premium.product_names.thu_nghiem' });
  function planLabel(id) {
    const k = String(id || '').split(':')[0].toLowerCase();
    if (PRODUCT_NAMES[k]) return 'PRO ' + PRODUCT_NAMES[k];
    return k ? 'PRO' : '';
  }
  function fmtWhen(ms) {
    const d = new Date(ms);
    const date = window.AppI18n.fmt.date(d);
    return ms - Date.now() < 2 * 86400000 ? window.AppI18n.fmt.time(d) + ' ' + date : date;
  }
  function statusLine(st) {
    if (!st.expires) return Lx('premium.status_line.khong_gioi_han_thoi_gian');
    const w = fmtWhen(st.expires);
    if (st.trial) return (st.willRenew ? Lx('premium.status_line.dung_thu_mien_phi_den_sau', { w: w }) : Lx('premium.status_line.dung_thu_mien_phi_den_da', { w: w }));
    return (st.willRenew ? Lx('premium.status_line.tu_gia_han_luc') + ' ' : Lx('premium.status_line.het_han_luc') + ' ') + w;
  }

  const TRUSTED_SRC = ['refresh', 'purchase', 'restore', 'listener'];
  let state = Object.assign({ active: false, plan: '', expires: 0, willRenew: false, trial: false, manageUrl: '', source: '', checkedAt: 0 }, LS.get('vz_pro_state_v1', {}));
  let ready = false, expiryTimer = 0, lastRecheck = 0;
  const listeners = new Set();
  const saveState = () => LS.set('vz_pro_state_v1', state);
  function isPro() {
    if (!state.active || (state.expires && state.expires <= Date.now())) return false;
    if (state.source === 'dev') return INTERNAL;
    return !isNative || (!!CFG.rcKey && TRUSTED_SRC.includes(state.source) && Math.abs(Date.now() - (state.checkedAt || 0)) <= TRUST_DAYS * DAY);
  }
  const isLocked = (feature) => feature === CAREER && !isPro();
  function emit() {
    try { if (window.Ads && window.Ads.setPremium && window.Ads.premium !== isPro()) window.Ads.setPremium(isPro()); } catch (_) {}
    scheduleExpiry();
    listeners.forEach((f) => { try { f(api.status()); } catch (_) {} });
  }
  function scheduleExpiry() {
    clearTimeout(expiryTimer); expiryTimer = 0;
    if (!state.active || !state.expires) return;
    const left = state.expires - Date.now();
    if (left <= 0) return;
    expiryTimer = setTimeout(onExpiry, Math.min(2147483000, left + 1500));
  }
  async function onExpiry() {
    expiryTimer = 0;
    if (state.active && state.expires && state.expires > Date.now()) { scheduleExpiry(); return; }
    try { if (Billing.ready) await Billing.refresh(); } catch (_) {}
    emit();
  }
  function recheck() {
    emit();
    if (Date.now() - lastRecheck < 5000) return;
    lastRecheck = Date.now();
    if (Billing.ready) Billing.refresh(); else Billing.init().catch(() => {});
  }

  const TICKET_KEY = 'vz_pro_tickets_v1';
  const Tickets = {
    list: [],
    load() {
      const old = Date.now() - 14 * DAY, raw = LS.get(TICKET_KEY, []);
      this.list = (Array.isArray(raw) ? raw : []).filter((x) => x && x.id && MINUTES[x.f] && (x.state !== 'used' || x.usedAt > old));
      this.list.forEach((x) => { if (x.state !== 'used') x.state = 'ready'; });
      this.save();
    },
    save() { LS.set(TICKET_KEY, this.list.slice(-40)); },
    pick(feature, state) { return this.list.find((x) => x.f === feature && x.state === state) || null; },
    required: (feature) => !!MINUTES[feature] && !isPro() && !!(window.Ads && window.Ads.rewardSupported()),
    grant(feature, token) {
      if (!MINUTES[feature] || !window.Ads || !window.Ads.redeem(token)) return false;
      if (!this.pick(feature, 'ready')) { this.list.push({ id: 'tk_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), f: feature, at: Date.now(), state: 'ready' }); this.save(); }
      return true;
    },
    reserve(feature) {
      const x = this.pick(feature, 'reserved') || this.pick(feature, 'ready');
      if (!x) return '';
      x.state = 'reserved'; this.save();
      return x.id;
    },
    commit(id) { const x = this.list.find((y) => y.id === id && y.state === 'reserved'); if (x) { x.state = 'used'; x.usedAt = Date.now(); this.save(); } },
    release(id) { const x = this.list.find((y) => y.id === id && y.state === 'reserved'); if (x) { x.state = 'ready'; this.save(); } },
  };
  Tickets.load();

  const Billing = {
    P: null, ready: false, loading: false, error: '', offeringsLoaded: false,
    available() { try { return !!(isNative && Cap.isPluginAvailable && Cap.isPluginAvailable('Purchases')); } catch (_) { return false; } },
    async init() {
      if (this.ready || this.loading || !CFG.rcKey || !this.available()) return this.ready;
      this.loading = true;
      try {
        this.P = (Cap.Plugins && Cap.Plugins.Purchases) || Cap.registerPlugin('Purchases');
        await this.P.configure({ apiKey: CFG.rcKey });
        this.ready = true;
        try { await this.P.addCustomerInfoUpdateListener((ci) => applyCustomerInfo(ci && (ci.customerInfo || ci), 'listener')); } catch (_) {}
        await this.refresh();
        this.loadOfferings();
      } catch (e) { this.error = String((e && e.message) || e); }
      this.loading = false;
      return this.ready;
    },
    async refresh() {
      if (!this.ready) return;
      try { const r = await this.P.getCustomerInfo(); applyCustomerInfo(r && (r.customerInfo || r), 'refresh'); } catch (e) { this.error = String((e && e.message) || e); }
    },
    async loadOfferings() {
      if (!this.ready) return;
      try {
        const o = await this.P.getOfferings();
        const cur = (o && (o.current || (o.all && Object.values(o.all)[0]))) || null;
        const pk = (cur && cur.availablePackages) || [];
        for (const p of PLANS) p.store = pk.find((x) => x && x.identifier === p.rcPackage) || null;
        this.offeringsLoaded = true;
        if (Wall.open) Wall.render();
      } catch (e) { this.error = String((e && e.message) || e); }
    },
    async buy(plan) {
      if (!this.ready) throw new Error('not-ready');
      if (!plan.store) { await this.loadOfferings(); if (!plan.store) throw Object.assign(new Error(Lx('premium.billing.goi_nay_chua_duoc_mo_tren')), { ui: true }); }
      const r = await this.P.purchasePackage({ aPackage: plan.store });
      applyCustomerInfo(r && (r.customerInfo || r), 'purchase');
    },
    async restore() {
      if (!this.ready) throw new Error('not-ready');
      const r = await this.P.restorePurchases();
      applyCustomerInfo(r && (r.customerInfo || r), 'restore');
    },
  };
  function applyCustomerInfo(ci, source) {
    if (!ci) return;
    const act = (ci.entitlements && ci.entitlements.active) || {};
    const e = act[CFG.entitlement] || null;
    const was = isPro();
    const active = !!(e && e.isActive !== false);
    state = {
      active, plan: (e && e.productIdentifier) || '',
      expires: e && e.expirationDate ? (Date.parse(e.expirationDate) || 0) : 0, willRenew: !!(e && e.willRenew),
      trial: /trial/i.test(String((e && e.periodType) || '')),
      manageUrl: ci.managementURL || '', source: source || 'play', checkedAt: Date.now(),
    };
    saveState();
    if (!was && isPro()) toast(Lx('pro.welcome'), 4600);
    emit();
  }
  const buyError = (e) => { if (e && e.ui) return e.message; console.warn('[billing]', e); return Lx('app.learn_hub.loi'); };
  const isCancel = (e) => !!(e && (e.userCancelled || String(e.code) === '1' || /cancel/i.test(String(e.message || e))));

  const SETUP = /^\/api\/vip\/teacher\/live\/setup\/?(\?|$)/, INTERP = /^\/api\/vip\/translator\/start\/?(\?|$)/;
  const reply = (status, body) => ({ status, headers: { 'content-type': 'application/json; charset=utf-8' }, body: new TextEncoder().encode(JSON.stringify(Object.assign({ ok: false }, body))) });
  function pathOf(url) {
    let p = String(url || '').split('#')[0].split('?')[0];
    for (let i = 0; i < 3; i++) { try { const d = decodeURIComponent(p); if (d === p) break; p = d; } catch (_) { break; } }
    return p.replace(/\\/g, '/').replace(/\/{2,}/g, '/').toLowerCase();
  }
  function beforeApi(req) {
    const url = String(req.url || ''), path = pathOf(url), method = String(req.method || 'GET').toUpperCase();
    if (/\/api\/(vip\/)?career(\/|$)/.test(path) && !/\/career\/history\/?$/.test(path) && !isPro()) return reply(402, { pro_required: true, feature: CAREER, message: Lx('pro.locked') });
    if (method !== 'POST') return null;
    let feature = INTERP.test(path) ? 'interp' : '';
    if (SETUP.test(path)) { let b = {}; try { b = JSON.parse(req.bodyText || '{}') || {}; } catch (_) { b = {}; } feature = b.channel === 'voice_live' ? 'voice' : 'teacher'; }
    return feature && Tickets.required(feature) && !Tickets.pick(feature, 'reserved') ? reply(403, { reward_required: true, feature, message: Lx('rw.body_' + feature) }) : null;
  }

  const Wall = {
    open: false, el: null, sel: 'm12', ctx: {}, busy: false,
    priceOf(p) {
      const prod = p.store && p.store.product;
      if (prod && Number(prod.price) > 0) return { total: Number(prod.price), text: prod.priceString || vnd(prod.price), currency: prod.currencyCode || 'VND', store: true };
      return { total: p.price, text: vnd(p.price), currency: 'VND', store: false };
    },
    trialOf(p) {
      const prod = p.store && p.store.product;
      if (!prod) return 0;
      const days = (unit, n) => { n = Number(n) || 0; unit = String(unit || '').toUpperCase(); return unit.startsWith('DAY') ? n : unit.startsWith('WEEK') ? n * 7 : unit.startsWith('MONTH') ? n * 30 : unit.startsWith('YEAR') ? n * 365 : 0; };
      const fp = prod.defaultOption && prod.defaultOption.freePhase;
      if (fp && fp.billingPeriod) return days(fp.billingPeriod.unit, fp.billingPeriod.value);
      const ip = prod.introPrice;
      if (ip && Number(ip.price) === 0) return days(ip.periodUnit, ip.periodNumberOfUnits);
      return 0;
    },
    perMonth(p) {
      const pr = this.priceOf(p); const per = pr.total / p.months;
      if (pr.currency !== 'VND') return Lx('premium.wall.thang', { vn: window.AppI18n.fmt.number(Math.round(per * 100) / 100, { maximumFractionDigits: 2 }), currency: pr.currency });
      return Lx('premium.wall.thang_2', { per: vnd(Math.round(per / 100) * 100) });
    },
    saving(p) {
      const base = PLANS.find((x) => x.months === 3); if (!base || p.months <= base.months) return 0;
      const b = this.priceOf(base).total, t = this.priceOf(p).total; if (!b || !t) return 0;
      return Math.round((1 - t / (b * p.months / base.months)) * 100);
    },
    ensure() {
      if (this.el) return this.el;
      const el = document.createElement('div'); el.id = 'proWall'; el.className = 'pw'; el.hidden = true;
      el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'pwTitle');
      document.body.appendChild(el); this.el = el;
      el.addEventListener('click', (e) => this.onClick(e));
      return el;
    },
    show(ctx) {
      this.ctx = ctx || {}; this.ensure(); this.open = true; this.el.hidden = false;
      this.sel = 'm12';
      try { if (window.Ads) window.Ads.block('paywall', true); } catch (_) {}
      this.render(); this.el.querySelector('.pw-scroll').scrollTop = 0;
      Billing.init().then(() => { if (Billing.ready && !Billing.offeringsLoaded) Billing.loadOfferings(); });
    },
    close() {
      if (!this.el) return; this.open = false; this.el.hidden = true; this.el.innerHTML = '';
      try { if (window.Ads) window.Ads.block('paywall', false); } catch (_) {}
    },
    render() {
      if (!this.el) return;
      const sc = this.el.querySelector('.pw-scroll'); const keepTop = sc ? sc.scrollTop : 0;
      this.paint();
      const sc2 = this.el.querySelector('.pw-scroll'); if (sc2) sc2.scrollTop = keepTop;
    },
    paint() {
      const pro = isPro(), career = this.ctx.feature === CAREER;
      const top = `<button class="pw-x" type="button" data-pw="close" aria-label="${Lx('premium.wall.dong')}">${ic('i-close')}</button>
        <section class="pw-hero">
          <span class="pw-kicker">${ic('i-crown', 'sm')}__APP_NAME__ PRO</span>
          <h1 id="pwTitle">${pro ? Lx('premium.wall.ban_dang_dung_pro') : esc(Lx(career ? 'pro.title_career' : 'pro.title'))}</h1>
          <p>${pro ? Lx('premium.wall.cam_on_ban_da_dong_hanh') : esc(Lx(career ? 'pro.sub_career' : 'pro.sub'))}</p>
        </section>
        <ul class="pw-benefits">${BENEFITS.map(([icon, key]) => `<li><span class="pb-ico">${ic(icon)}</span><span><b>${esc(Lx('pro.b_' + key))}</b><small>${esc(Lx('pro.b_' + key + '_sub'))}</small></span></li>`).join('')}</ul>`;
      if (pro) {
        this.el.innerHTML = `<div class="pw-scroll">${top}
          <section class="pw-card pw-status">${Lx('premium.wall.pro_dang_hoat_dong', { sm: ic('i-check', 'sm') })}
            <small>${state.plan ? Lx('premium.wall.goi', { plan: esc(planLabel(state.plan)) }) : ''}${esc(statusLine(state))}</small></section>
          <div class="pw-links"><button type="button" data-pw="manage">${Lx('premium.wall.quan_ly_goi_tren_google_play')}</button><button type="button" data-pw="restore">${Lx('premium.wall.khoi_phuc_giao_dich')}</button></div>
          </div><footer class="pw-foot"><button class="pw-cta" type="button" data-pw="close">${Lx('premium.wall.tiep_tuc_hoc')}</button></footer>`;
        return;
      }
      const plans = PLANS.map((p) => {
        const pr = this.priceOf(p), sv = this.saving(p), tr = this.trialOf(p), on = p.id === this.sel;
        const notes = p.months === 12 && sv ? `<small>${esc(Lx('premium.wall.tiet_kiem_so_voi_3_thang', { n: sv }))}</small>` : `<small>${esc(Lx('premium.wall.tu_gia_han_huy_google_play'))}</small>`;
        return `<button type="button" class="pw-plan${on ? ' on' : ''}" role="radio" aria-checked="${on}" data-plan="${p.id}">
          ${p.badge ? `<span class="pp-badge">${esc(p.badge)}${sv ? ' · −' + sv + '%' : ''}</span>` : ''}
          <span class="pp-radio" aria-hidden="true"></span>
          <span class="pp-main"><b>${esc(p.name)} <em>· ${esc(p.tag)}</em></b><small>${esc(p.goal)}</small>${notes}${tr ? `<small class="pp-trial">${Lx('premium.wall.ngay_dung_thu_mien_phi', { tr: tr })}</small>` : ''}</span>
          <span class="pp-price"><b>${esc(pr.text)}</b><small>${esc(this.perMonth(p))}</small></span></button>`;
      }).join('');
      const cur = PLANS.find((p) => p.id === this.sel) || PLANS[0];
      const cpr = this.priceOf(cur), ctr = this.trialOf(cur);
      const every = cur.months === 12 ? Lx('premium.wall.moi_nam') : Lx('premium.wall.moi_thang_2', { months: cur.months });
      const cta = ctr ? Lx('premium.wall.dung_thu_ngay_mien_phi', { ctr: ctr }) : Lx('premium.wall.dang_ky', { name: cur.name, text: cpr.text });
      const legal = ctr ? Lx('premium.wall.mien_phi_ngay_sau_do_tu', { ctr: ctr, text: cpr.text, every: every })
        : Lx('premium.wall.tu_dong_gia_han_cho_toi', { text: cpr.text, every: every });
      const unl = Lx('pro.unlimited'), free = (kind) => `${unl}<small>${esc(Lx('pro.max_min', { n: FREE[MINUTES[kind]] }))}</small>`, yes = '✓';
      const rows = [['pro.r_learn', yes, yes], ['pro.r_teacher', free('teacher'), unl], ['pro.r_voice', free('voice'), unl], ['pro.r_interp', free('interp'), unl], ['pro.r_career', '–', yes], ['pro.r_ads', esc(Lx('pro.yes')), esc(Lx('pro.no'))]];
      this.el.innerHTML = `<div class="pw-scroll">${top}
        <h2 class="pw-h">${Lx('premium.wall.chon_lo_trinh_cua_ban')}</h2>
        <div class="pw-plans" role="radiogroup" aria-label="${Lx('premium.wall.chon_goi_pro')}">${plans}</div>
        <table class="pw-table"><thead><tr><th></th><th>${Lx('premium.wall.mien_phi')}</th><th>PRO</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(Lx(r[0]))}</td><td>${r[1]}</td><td><b>${r[2]}</b></td></tr>`).join('')}</tbody></table>
        <p class="pw-note">${esc(Lx('premium.wall.can_api_key_rieng'))}</p>
        <details class="pw-faq"><summary>${Lx('premium.wall.pro_co_thay_cho_api_key')}</summary><p>${Lx('premium.wall.khong_tri_tue_nhan_tao_van')}</p></details>
        <details class="pw-faq"><summary>${Lx('premium.wall.huy_goi_the_nao')}</summary><p>${Lx('premium.wall.mo_google_play_anh_dai_dien')}</p></details>
        <details class="pw-faq"><summary>${Lx('premium.wall.doi_dien_thoai_co_mat_pro')}</summary><p>${Lx('premium.wall.khong_dang_nhap_cung_tai_khoan')}</p></details>
        <div class="pw-links"><button type="button" data-pw="restore">${Lx('premium.wall.khoi_phuc_giao_dich')}</button><button type="button" data-pw="privacy">${Lx('premium.wall.quyen_rieng_tu')}</button><button type="button" data-pw="terms">${Lx('terms.title')}</button></div>
        </div>
        <footer class="pw-foot">
          <button class="pw-cta" type="button" data-pw="buy"${this.busy ? ' disabled' : ''}>${this.busy ? Lx('premium.wall.dang_mo_google_play') : esc(cta)}</button>
          <small class="pw-legal">${esc(legal)}</small>
          <small class="pw-trust">${Lx('premium.wall.thanh_toan_an_toan_qua_google', { xs: ic('i-lock', 'xs') })}</small>
        </footer>`;
    },
    async onClick(e) {
      const plan = e.target.closest('[data-plan]');
      if (plan) { this.sel = plan.dataset.plan; this.render(); return; }
      const b = e.target.closest('[data-pw]'); if (!b) return;
      const a = b.dataset.pw, ctx = this.ctx;
      if (a === 'close') this.close();
      else if (a === 'privacy') { this.close(); try { window.AppHost.openWebApp('privacy.html', Lx('premium.wall.chinh_sach_quyen_rieng_tu'), { onExit: () => this.show(ctx) }); } catch (_) {} }
      else if (a === 'terms') { this.close(); try { window.AppHost.openWebApp('terms.html', Lx('terms.title'), { onExit: () => this.show(ctx) }); } catch (_) {} }
      else if (a === 'manage') api.manage();
      else if (a === 'restore') {
        await Billing.init();
        if (!Billing.ready) { notReady(); return; }
        try { await Billing.restore(); toast(isPro() ? Lx('premium.wall.da_khoi_phuc_pro') : Lx('premium.wall.khong_tim_thay_goi_pro_nao'), 3200); this.render(); }
        catch (err) { toast(Lx('premium.wall.chua_khoi_phuc_duoc', { err: buyError(err) }), 3600); }
      } else if (a === 'buy') {
        if (this.busy) return;
        const p = PLANS.find((x) => x.id === this.sel); if (!p) return;
        await Billing.init();
        if (!Billing.ready) { notReady(); return; }
        this.busy = true; this.render();
        try { await Billing.buy(p); if (isPro()) { this.busy = false; this.render(); return; } }
        catch (err) { if (!isCancel(err)) toast(Lx('premium.wall.chua_hoan_tat_thanh_toan', { err: buyError(err) }), 4200); }
        this.busy = false; this.render();
      }
    },
  };
  function notReady() { toast(Lx(isNative ? 'premium.not_ready.thanh_toan_qua_google_play_se' : 'premium.not_ready.thanh_toan_chi_co_trong_app'), 4200); }

  const api = {
    PLANS, isPro, isLocked, beforeApi, recheck,
    tickets: {
      required: (f) => Tickets.required(f), available: (f) => !!(Tickets.pick(f, 'ready') || Tickets.pick(f, 'reserved')), grant: (f, token) => Tickets.grant(f, token),
      reserve: (f) => Tickets.reserve(f), commit: (id) => Tickets.commit(id), release: (id) => Tickets.release(id),
    },
    get ready() { return ready; },
    requirePro(feature, ctx) { if (!isLocked(feature)) return true; api.openPaywall(Object.assign({ feature }, ctx || {})); return false; },
    status() { return { pro: isPro(), planName: planLabel(state.plan), trial: !!state.trial, statusText: isPro() ? statusLine(state) : '', expires: state.expires, willRenew: state.willRenew }; },
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },
    openPaywall(ctx) { Wall.show(ctx || {}); },
    closePaywall() { Wall.close(); },
    get paywallOpen() { return Wall.open; },
    manage() { window.AppHost.openExternal(state.manageUrl || `https://play.google.com/store/account/subscriptions?package=${APP_ID}`); },
    canTry: () => INTERNAL && !CFG.rcKey,
    tryPro(on) {
      if (!api.canTry()) return;
      state = { active: !!on, plan: 'dev', expires: 0, willRenew: false, trial: false, manageUrl: '', source: 'dev', checkedAt: Date.now() };
      saveState(); emit();
    },
  };
  window.AppPro = api;

  async function init() {
    try {
      const r = await fetch('app.config.json?v=__BUILD__'), p = (r.ok ? await r.json() : {}).pro || {};
      if (p.rcKey) CFG.rcKey = String(p.rcKey);
      if (p.entitlement) CFG.entitlement = String(p.entitlement);
    } catch (e) { console.warn('[pro] config', e); }
    if (state.active && ((state.expires && state.expires < Date.now()) || (state.source === 'dev' && !INTERNAL))) { state.active = false; saveState(); }
    ready = true;
    emit();
    Billing.init().catch((e) => console.warn('[billing]', e));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) recheck(); });
})();
