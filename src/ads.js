'use strict';
(function () {
  const Lx = (k, v) => window.AppI18n.t(k, v);
  Lx.map = (o) => window.AppI18n.lazy(o);
  const TEST_IDS = {
    banner: 'ca-app-pub-3940256099942544/9214589741',
    interstitial: 'ca-app-pub-3940256099942544/1033173712',
    rewarded: 'ca-app-pub-3940256099942544/5224354917',
    appOpen: 'ca-app-pub-3940256099942544/9257395921',
    native: 'ca-app-pub-3940256099942544/2247696110',
  };
  const DEFAULTS = Lx.map({
    enabled: true, testing: false, banner: '', interstitial: '', rewarded: '', appOpen: '', native: '',
    interstitialMinGapSec: 480, firstInterstitialAfterSec: 300, maxInterstitialsPerDay: 10,
    quizEvery: 15, webappMinSec: 180, bannerDelaySec: 20, rewardLoadWaitSec: 15, rewardMaxShowSec: 600,
    appOpenAwaySec: 600, appOpenMaxPerDay: 1, appOpenMinGapSec: 600, appOpenMinSessions: 2, externalGraceSec: 900,
    paywallQuietSec: 120,
    nativeHome: true,
    maxAdContentRating: 'ParentalGuidance', childDirected: false, underAgeOfConsent: false,
    breakMarkers: [
      ['listening', '@@ads.defaults.hoan_thanh_bai_nghe'], ['writing', '@@ads.defaults.ket_qua_bai_viet'], ['speaking', '@@ads.defaults.phan_hoi_noi'],
      ['review', '@@ads.defaults.xong_phien_on_tap'], ['v6_goal', '@@ads.defaults.hoan_thanh_muc_tieu_hom_nay'], ['v6_done', '@@ads.defaults.ban_da_hoc_du_tu_moi'],
      ['weekly', '@@ads.defaults.bao_cao_tuan'], ['quiz', '@@ads.defaults.diem_hien_tai'],
    ],
  });
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
  };
  const now = () => Date.now();
  const today = () => new Date().toISOString().slice(0, 10);

  function mockPlugin() {
    const L = {}; const emit = (n, d) => (L[n] || []).forEach((f) => f(d));
    const box = (t, full) => { const d = document.createElement('div'); d.className = 'mock-ad' + (full ? ' full' : ''); d.dataset.kind = t; d.textContent = Lx('ads.mock_plugin.quang_cao_thu_nghiem', { t: t, cham_de_dong: full ? ' ' + Lx('ads.mock_plugin.cham_de_dong') : '' }); document.body.appendChild(d); return d; };
    let banner = null;
    window.__adsLog = [];
    const log = (x) => window.__adsLog.push(x);
    return {
      addListener: (n, f) => { (L[n] = L[n] || []).push(f); return { remove() {} }; },
      requestConsentInfo: async () => ({ status: 'NOT_REQUIRED', isConsentFormAvailable: false, canRequestAds: true, privacyOptionsRequirementStatus: 'NOT_REQUIRED' }),
      showConsentForm: async () => ({ status: 'OBTAINED', canRequestAds: true }),
      showPrivacyOptionsForm: async () => {},
      initialize: async (o) => { log('init:' + JSON.stringify(o)); },
      showBanner: async () => { log('banner:show'); banner = banner || box('banner'); banner.hidden = false; emit('bannerAdSizeChanged', { width: 360, height: 56 }); },
      hideBanner: async () => { log('banner:hide'); if (banner) banner.hidden = true; emit('bannerAdSizeChanged', { width: 0, height: 0 }); },
      resumeBanner: async () => { log('banner:resume'); if (banner) banner.hidden = false; emit('bannerAdSizeChanged', { width: 360, height: 56 }); },
      removeBanner: async () => { if (banner) banner.remove(); banner = null; },
      prepareInterstitial: async () => { log('interstitial:prepare'); setTimeout(() => emit('interstitialAdLoaded', {}), 50); return {}; },
      showInterstitial: async () => { log('interstitial:show'); const b = box('interstitial', true); emit('interstitialAdShowed', {}); b.onclick = () => { b.remove(); emit('interstitialAdDismissed', {}); }; },
      loadAppOpen: async () => { log('appopen:load'); setTimeout(() => emit('appOpenAdLoaded', {}), 30); return { adUnitId: 'mock' }; },
      isAppOpenLoaded: async () => ({ value: true }),
      showAppOpen: async () => { log('appopen:show'); const b = box('appopen', true); emit('appOpenAdOpened', {}); b.onclick = () => { b.remove(); emit('appOpenAdClosed', {}); }; },
      prepareRewardVideoAd: async () => {
        log('reward:prepare');
        if (window.__ADS_MOCK_REWARD__ === 'nofill') { setTimeout(() => emit('onRewardedVideoAdFailedToLoad', { code: 3 }), 30); throw new Error('No fill'); }
        setTimeout(() => emit('onRewardedVideoAdLoaded', {}), 50); return {};
      },
      showRewardVideoAd: async () => {
        log('reward:show');
        if (window.__ADS_MOCK_REWARD__ === 'showfail') { emit('onRewardedVideoAdFailedToShow', { code: 0 }); throw new Error('Failed to show'); }
        const b = box('rewarded', true); emit('onRewardedVideoAdShowed', {});
        const skip = document.createElement('button'); skip.type = 'button'; skip.className = 'mock-skip'; skip.textContent = '✕'; b.appendChild(skip);
        return new Promise((res) => {
          skip.onclick = (e) => { e.stopPropagation(); b.remove(); emit('onRewardedVideoAdDismissed', {}); };
          b.onclick = () => { b.remove(); const r = { type: 'session', amount: 1 }; emit('onRewardedVideoAdReward', r); res(r); emit('onRewardedVideoAdDismissed', {}); };
        });
      },
    };
  }

  const Ads = {
    cfg: { ...DEFAULTS }, remote: false, P: null, ready: false, canRequest: false, premium: false, started: false, native: false,
    privacyRequired: false, bannerOn: false, bannerShown: false, bannerBlock: new Set(), bannerQ: Promise.resolve(),
    interReady: false, interShowing: false, rewardReady: false, rewardLoading: null, rewardBusy: false, rewardFailedAt: 0, rewardTokens: new Set(), sessionStart: now(), quietUntil: 0,
    pendingBreak: null, quizSeen: 0, webappOpenedAt: 0, nativeFilled: false, nativeFailed: false,

    async start(host) {
      if (this.started) return;
      this.started = true;
      this.host = host;
      try {
        const r = await fetch('ads.config.json', { cache: 'no-cache' });
        if (r.ok) { const c = await r.json(); this.cfg = { ...DEFAULTS, ...(c.testing ? TEST_IDS : {}), ...c }; }
      } catch (_) {}
      if (window.__ADS_CFG__) this.cfg = { ...this.cfg, ...window.__ADS_CFG__ };
      if (!this.cfg.testing) {
        for (const k of ['banner', 'interstitial', 'rewarded', 'appOpen', 'native']) if (!this.cfg[k]) this.cfg[k] = '';
      }
      const Cap = window.Capacitor;
      this.native = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
      try { localStorage.removeItem('vz_ads_free_until'); } catch (_) {}
      await this.readSwitch(Cap);
      const Pro = window.AppPro;
      this.premium = Pro && Pro.ready ? !!Pro.isPro() : !!LS.get('vz_ads_premium', false);
      LS.set('vz_ads_premium', this.premium);
      if (this.adFree()) return;
      await this.boot();
    },

    switchedOn() { return !!this.cfg.enabled && this.remote; },
    async readSwitch(Cap) {
      let st = null;
      if (window.__ADS_MOCK__) st = { enabled: window.__ADS_REMOTE__ !== false, debug: !!window.__ADS_DEBUG__ };
      else if (this.native) {
        try {
          const S = (Cap.Plugins && Cap.Plugins.AdsSwitch) || Cap.registerPlugin('AdsSwitch');
          S.addListener('change', (s) => this.setRemote(!!(s && s.enabled === true)));
          st = await S.getState();
        } catch (e) { console.warn('[ads] switch', e); }
      }
      if (!st) return;
      if (st.debug) {
        this.cfg.testing = true;
        for (const k of Object.keys(TEST_IDS)) if (this.cfg[k]) this.cfg[k] = TEST_IDS[k];
      }
      this.switchRead = true;
      this.remote = st.enabled === true;
    },
    setRemote(on) {
      if (!this.switchRead || on === this.remote) return;
      this.remote = on;
      if (!on) { this.teardown(); return; }
      if (this.adFree()) return;
      if (this.ready) this.activate(); else this.boot();
    },

    boot() {
      if (!this.switchedOn()) return Promise.resolve(false);
      if (this.ready) return Promise.resolve(true);
      if (!this.booting) this.booting = this.bootOnce().finally(() => { this.booting = null; });
      return this.booting;
    },

    async bootOnce() {
      const Cap = window.Capacitor;
      if (!this.P) {
        if (window.__ADS_MOCK__) this.P = mockPlugin();
        else if (this.native) this.P = (Cap.Plugins && Cap.Plugins.AdMob) || (Cap.registerPlugin ? Cap.registerPlugin('AdMob') : null);
      }
      if (!this.P) return false;
      if (!this.listening) { this.listen(); this.listening = true; }
      try {
        let info = await this.P.requestConsentInfo({});
        if (info.isConsentFormAvailable && info.status === 'REQUIRED') info = await this.P.showConsentForm();
        this.privacyRequired = info.privacyOptionsRequirementStatus === 'REQUIRED';
        this.canRequest = !!info.canRequestAds;
      } catch (e) { console.warn('[ads] consent', e); this.canRequest = await this.consentAfterError(e); }
      if (!this.canRequest || !this.switchedOn()) return false;
      try {
        await this.P.initialize({
          initializeForTesting: !!this.cfg.testing || !!(this.cfg.testDevices || []).length, testingDevices: this.cfg.testDevices || [],
          tagForChildDirectedTreatment: !!this.cfg.childDirected, tagForUnderAgeOfConsent: !!this.cfg.underAgeOfConsent,
          maxAdContentRating: this.cfg.maxAdContentRating,
        });
      } catch (e) { console.warn('[ads] init', e); return false; }
      this.ready = true;
      LS.set('vz_ads_sessions', LS.get('vz_ads_sessions', 0) + 1);
      this.watchAppState(this.native);
      this.activate();
      return true;
    },

    async consentAfterError(err) {
      if (/no form\(s\) configured/i.test(String((err && err.message) || err))) return true;
      try {
        const info = await this.P.showConsentForm();
        this.privacyRequired = info.privacyOptionsRequirementStatus === 'REQUIRED';
        return !!info.canRequestAds;
      } catch (_) { return false; }
    },

    activate() {
      if (!this.ready || this.adFree()) return;
      this.prepareInterstitial();
      this.prepareReward();
      clearTimeout(this.appOpenTimer);
      this.appOpenTimer = setTimeout(() => this.prepareAppOpen(), 15000);
      this.startNative(this.native);
      clearTimeout(this.bannerTimer);
      this.bannerTimer = setTimeout(() => this.syncBanner(), Math.max(0, Number(this.cfg.bannerDelaySec) || 0) * 1000);
    },

    teardown() {
      clearTimeout(this.bannerTimer); clearTimeout(this.appOpenTimer);
      this.pendingBreak = null;
      const feed = this.nativeFeed;
      this.nativeFeed = null; this.nativeOn = false; this.nativeFilled = false; this.nativeFailed = false;
      if (feed) Promise.resolve().then(() => feed.destroy()).catch(() => {});
      const sl = document.getElementById('nativeSlot'); if (sl) { sl.hidden = true; sl.classList.remove('filled'); }
      if (this.P) {
        this.bannerOp(async () => {
          if (this.bannerShown || this.bannerOn) { try { await this.P.removeBanner(); } catch (_) {} }
          this.bannerOn = false; this.bannerShown = false;
          document.documentElement.style.setProperty('--ad-bottom', '0px');
        });
      } else { this.bannerOn = false; this.bannerShown = false; }
    },

    listen() {
      const P = this.P;
      P.addListener('bannerAdSizeChanged', (s) => { document.documentElement.style.setProperty('--ad-bottom', ((s && s.height) || 0) + 'px'); });
      P.addListener('bannerAdFailedToLoad', () => { document.documentElement.style.setProperty('--ad-bottom', '0px'); this.bannerOn = false; setTimeout(() => this.syncBanner(), 60000); });
      P.addListener('interstitialAdLoaded', () => { this.interReady = true; });
      P.addListener('interstitialAdFailedToLoad', () => { this.interReady = false; setTimeout(() => this.prepareInterstitial(), 90000); });
      P.addListener('interstitialAdDismissed', () => { this.interShowing = false; this.noteFsEnd(); this.afterFullscreen(); this.prepareInterstitial(); });
      P.addListener('interstitialAdFailedToShow', () => { this.interShowing = false; this.afterFullscreen(); this.prepareInterstitial(); });
      P.addListener('onRewardedVideoAdLoaded', () => { this.rewardReady = true; });
      P.addListener('onRewardedVideoAdFailedToLoad', () => { this.rewardReady = false; this.rewardFailedAt = now(); clearTimeout(this.rewardRetry); this.rewardRetry = setTimeout(() => this.prepareReward(), 120000); });
      P.addListener('appOpenAdLoaded', () => { this.appOpenReady = true; this.appOpenLoadedAt = now(); });
      P.addListener('appOpenAdFailedToLoad', () => { this.appOpenReady = false; this.appOpenLoading = false; });
    },

    adFree() { return this.premium || !this.switchedOn(); },
    setPremium(on) {
      on = !!on;
      const was = this.premium;
      this.premium = on; LS.set('vz_ads_premium', on);
      if (on) { this.teardown(); return; }
      if (!was || !this.started || !this.switchedOn()) return;
      if (this.ready) this.activate(); else this.boot();
    },
    fsBusy() { return !!(this.interShowing || this.fullscreen); },
    noteFsEnd() { this.lastFullscreenEnd = now(); LS.set('vz_ads_last_fs_end', this.lastFullscreenEnd); },
    lastFsAt() { return Math.max(LS.get('vz_ads_last_inter', 0), LS.get('vz_ads_last_appopen', 0), LS.get('vz_ads_last_fs_end', 0), this.lastFullscreenEnd || 0); },
    quiet() { return this.bannerBlock.has('paywall') || now() < this.quietUntil; },
    block(reason, on) {
      if (on) this.bannerBlock.add(reason); else this.bannerBlock.delete(reason);
      if (reason === 'paywall' && !on) this.quietUntil = now() + Math.max(0, Number(this.cfg.paywallQuietSec) || 0) * 1000;
      this.syncBanner(); this.syncNative();
    },
    nativeOwnsHome() { return this.view === 'home' && !!this.nativeFeed && this.nativeFilled && !this.nativeFailed; },
    bannerOp(fn) {
      const run = this.bannerQ.then(fn).catch((e) => console.warn('[ads] banner', e));
      this.bannerQ = run;
      return run;
    },
    syncBanner() { return this.bannerOp(() => this.applyBanner()); },
    async applyBanner() {
      if (!this.ready || !this.cfg.banner || !this.P) return;
      const want = !this.adFree() && this.bannerBlock.size === 0 && !this.fsBusy() && !this.nativeOwnsHome();
      if (want && !this.bannerOn) {
        if (this.bannerShown) { try { await this.P.resumeBanner(); } catch (_) { this.bannerShown = false; } }
        if (!this.bannerShown) {
          await this.P.showBanner({ adId: this.cfg.banner, adSize: 'ADAPTIVE_BANNER', position: 'BOTTOM_CENTER', margin: 0, isTesting: !!this.cfg.testing, npa: !!this.cfg.npa });
          this.bannerShown = true;
        }
        this.bannerOn = true;
        if (this.adFree() || this.fsBusy()) { await this.P.hideBanner(); this.bannerOn = false; document.documentElement.style.setProperty('--ad-bottom', '0px'); }
      } else if (!want && this.bannerOn) {
        await this.P.hideBanner(); this.bannerOn = false;
        document.documentElement.style.setProperty('--ad-bottom', '0px');
      }
    },
    async hideBannerNow() { await this.bannerOp(async () => { if (this.bannerOn) { try { await this.P.hideBanner(); } catch (_) {} this.bannerOn = false; document.documentElement.style.setProperty('--ad-bottom', '0px'); } }); },
    prepareInterstitial() {
      if (!this.ready || !this.cfg.interstitial || this.interReady || this.adFree()) return;
      this.P.prepareInterstitial({ adId: this.cfg.interstitial, isTesting: !!this.cfg.testing, npa: !!this.cfg.npa }).then(() => { this.interReady = true; }).catch(() => {});
    },
    prepareReward() {
      if (!this.ready || !this.cfg.rewarded || this.adFree() || !this.P) return Promise.resolve(false);
      if (this.rewardReady) return Promise.resolve(true);
      if (!this.rewardLoading) {
        this.rewardLoading = Promise.resolve()
          .then(() => this.P.prepareRewardVideoAd({ adId: this.cfg.rewarded, isTesting: !!this.cfg.testing, npa: !!this.cfg.npa }))
          .then(() => { this.rewardReady = true; return true; }, () => { this.rewardReady = false; this.rewardFailedAt = now(); return false; })
          .finally(() => { this.rewardLoading = null; });
      }
      return this.rewardLoading;
    },
    afterFullscreen() { this.syncBanner(); this.syncNative(); },

    prepareAppOpen() {
      if (!this.ready || !this.cfg.appOpen || this.adFree() || this.appOpenLoading || (this.appOpenReady && now() - this.appOpenLoadedAt < 3.5 * 3600 * 1000)) return;
      this.appOpenLoading = true; this.appOpenReady = false;
      this.P.loadAppOpen({ adId: this.cfg.appOpen }).then(() => { this.appOpenReady = true; this.appOpenLoadedAt = now(); })
        .catch(() => { this.appOpenReady = false; }).finally(() => { this.appOpenLoading = false; });
    },
    noteExternal() { this.externalAt = now(); },
    watchAppState(native) {
      if (this.watching) return;
      this.watching = true;
      const Cap = window.Capacitor; const App = native && Cap && Cap.Plugins && Cap.Plugins.App;
      const onState = (active) => {
        if (!active) { this.awayAt = now(); this.pauseNative(); return; }
        const away = this.awayAt ? now() - this.awayAt : 0; this.awayAt = 0;
        try { if (window.AppPro && window.AppPro.recheck) window.AppPro.recheck(); } catch (_) {}
        this.syncNative();
        this.maybeAppOpen(away).catch(() => {});
      };
      this._onAppState = onState;
      if (App && App.addListener) App.addListener('appStateChange', (s) => onState(!!(s && s.isActive)));
      else document.addEventListener('visibilitychange', () => onState(document.visibilityState === 'visible'));
    },
    appOpenOk(awayMs) {
      if (!this.ready || !this.cfg.appOpen || !this.appOpenReady || this.adFree() || this.fsBusy() || this.quiet()) return false;
      if (awayMs < this.cfg.appOpenAwaySec * 1000) return false;
      if (LS.get('vz_ads_sessions', 0) < this.cfg.appOpenMinSessions) return false;
      if (this.externalAt && now() - this.externalAt < this.cfg.externalGraceSec * 1000) return false;
      if (now() - this.lastFsAt() < this.cfg.appOpenMinGapSec * 1000) return false;
      const d = LS.get('vz_ads_appopen_day', { day: '', n: 0 });
      if (d.day === today() && d.n >= this.cfg.appOpenMaxPerDay) return false;
      if (this.view === 'lesson' || this.bannerBlock.has('webapp') || this.bannerBlock.has('recording') || document.querySelector('.mic.rec')) return false;
      return !Array.from(document.querySelectorAll('audio')).some((a) => !a.paused);
    },
    async maybeAppOpen(awayMs) {
      if (!this.appOpenOk(awayMs)) { if (awayMs > 0) this.prepareAppOpen(); return false; }
      try { const r = await this.P.isAppOpenLoaded({ adId: this.cfg.appOpen }); if (!r || !r.value) { this.appOpenReady = false; this.prepareAppOpen(); return false; } } catch (_) {}
      if (this.fsBusy() || this.adFree()) return false;
      this.fullscreen = true; this.appOpenReady = false;
      const d = LS.get('vz_ads_appopen_day', { day: '', n: 0 });
      LS.set('vz_ads_appopen_day', { day: today(), n: (d.day === today() ? d.n : 0) + 1 });
      LS.set('vz_ads_last_appopen', now());
      await this.hideBannerNow();
      await this.pauseNative();
      try {
        let finish; const done = new Promise((r) => { finish = r; });
        const h1 = this.P.addListener('appOpenAdClosed', () => finish());
        const h2 = this.P.addListener('appOpenAdFailedToShow', () => finish());
        await this.P.showAppOpen({ adId: this.cfg.appOpen });
        await Promise.race([done, new Promise((r) => setTimeout(r, 90000))]);
        try { (await h1).remove(); (await h2).remove(); } catch (_) {}
      } catch (e) { console.warn('[ads] app open', e); }
      this.fullscreen = false; this.noteFsEnd();
      this.afterFullscreen(); this.prepareAppOpen();
      return true;
    },

    view: 'home',
    onView(view) { this.view = view; this.syncNative(); this.syncBanner(); },
    async loadNativeLib() {
      if (window.capacitorStripe && window.capacitorStripe.NativeAdFeed) return window.capacitorStripe.NativeAdFeed;
      const Cap = window.Capacitor;
      if (!window.capacitorExports) window.capacitorExports = { Capacitor: Cap, registerPlugin: (n, i) => Cap.registerPlugin(n, i), WebPlugin: class {} };
      await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'vendor/admob-plugin.js'; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); });
      return window.capacitorStripe && window.capacitorStripe.NativeAdFeed;
    },
    async startNative(native) {
      const slot = document.getElementById('nativeSlot');
      if (!slot || !native || !this.cfg.nativeHome || !this.cfg.native || this.adFree() || this.nativeFeed || this.nativeStarting) return;
      this.nativeStarting = true;
      try {
        const NAF = await this.loadNativeLib(); if (!NAF) return;
        const dark = window.AppTheme ? window.AppTheme.resolved() === 'dark' : (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
        const testing = !!this.cfg.testing;
        const feed = await NAF.create({
          feedId: 'home', template: 'small', npa: !!this.cfg.npa, androidScrollSnapshot: true,
          ...(testing ? { isTesting: true } : { adId: this.cfg.native }),
          style: dark ? { backgroundColor: '#171B2E', borderColor: '#2B3150', borderWidth: 1, cornerRadius: 18, headlineColor: '#ECEEFA', bodyColor: '#A6ADC6', callToActionBackgroundColor: '#6366F1', callToActionTextColor: '#FFFFFF' }
            : { backgroundColor: '#FFFFFF', borderColor: '#E3E6F0', borderWidth: 1, cornerRadius: 18, headlineColor: '#161A2B', bodyColor: '#5B6378', callToActionBackgroundColor: '#4F46E5', callToActionTextColor: '#FFFFFF' },
        });
        if (this.adFree() || this.nativeFeed) { try { await feed.destroy(); } catch (_) {} return; }
        this.nativeFeed = feed; this.nativeFilled = false; this.nativeFailed = false;
        feed.addListener('nativeAdLoaded', () => { if (this.nativeFeed !== feed) return; this.nativeFilled = true; this.nativeFailed = false; slot.classList.add('filled'); this.syncBanner(); });
        feed.addListener('nativeAdFailedToLoad', () => {
          if (this.nativeFeed !== feed) return;
          this.nativeFilled = false; this.nativeFailed = true; slot.hidden = true; slot.classList.remove('filled');
          try { feed.detach(slot.querySelector('.native-box')); } catch (_) {}
          this.syncBanner();
        });
        slot.hidden = false;
        feed.attach('home-main', slot.querySelector('.native-box'));
        this.nativeOn = true;
        this.syncNative();
      } catch (e) { console.warn('[ads] native', e); slot.hidden = true; this.nativeFeed = null; }
      finally { this.nativeStarting = false; }
    },
    async pauseNative() { if (this.nativeFeed && this.nativeOn) { this.nativeOn = false; try { await this.nativeFeed.pause(); } catch (_) {} } },
    syncNative() {
      const slot = document.getElementById('nativeSlot');
      if (!this.nativeFeed || !slot) return;
      if (this.adFree()) { slot.hidden = true; this.pauseNative(); return; }
      if (!this.nativeFailed) slot.hidden = false;
      const want = this.view === 'home' && this.bannerBlock.size === 0 && !this.fsBusy() && !this.awayAt;
      if (want && !this.nativeOn) { this.nativeOn = true; try { this.nativeFeed.resume(); } catch (_) {} }
      else if (!want) this.pauseNative();
    },

    observe(msg) {
      if (!msg || msg.from === 'me') return;
      const text = String((msg.kind === 'text' ? msg.text : msg.caption) || '');
      for (const [reason, marker] of this.cfg.breakMarkers) {
        const at = text.indexOf(marker);
        if (at < 0) continue;
        if (reason !== 'quiz') { this.markBreak(reason); return; }
        const q = /^\D{0,16}(\d+)\s*\/\s*(\d+)/.exec(text.slice(at + marker.length));
        if (!q) return;
        const answered = Number(q[2]);
        if (answered > this.quizSeen && answered > 0 && answered % this.cfg.quizEvery === 0) this.markBreak('quiz');
        this.quizSeen = answered;
        return;
      }
    },
    markBreak(reason) { this.pendingBreak = { reason, at: now() }; },
    onWebApp(open) {
      this.block('webapp', open);
      if (open) this.webappOpenedAt = now();
      else if (this.webappOpenedAt && now() - this.webappOpenedAt >= this.cfg.webappMinSec * 1000) this.markBreak('webapp');
    },
    capsOk(inWebApp) {
      if (!this.ready || !this.interReady || this.fsBusy() || this.adFree() || this.quiet()) return false;
      if (now() - this.sessionStart < this.cfg.firstInterstitialAfterSec * 1000) return false;
      if (now() - this.lastFsAt() < this.cfg.interstitialMinGapSec * 1000) return false;
      const d = LS.get('vz_ads_day', { day: '', n: 0 });
      if (d.day === today() && d.n >= this.cfg.maxInterstitialsPerDay) return false;
      if ((!inWebApp && this.bannerBlock.has('webapp')) || this.bannerBlock.has('recording') || document.querySelector('.mic.rec')) return false;
      const audio = Array.from(document.querySelectorAll('audio')).some((a) => !a.paused);
      return !audio;
    },
    async beforeAction(kind) {
      const br = this.pendingBreak;
      if (!br || kind === 'answer') return false;
      if (now() - br.at > 30 * 60 * 1000) { this.pendingBreak = null; return false; }
      if (!this.capsOk()) return false;
      return this.playInterstitial();
    },
    async lessonBreak(studiedMs) {
      if (!(studiedMs >= this.cfg.webappMinSec * 1000) || !this.capsOk(true)) return false;
      this.webappOpenedAt = now();
      return this.playInterstitial();
    },
    async playInterstitial() {
      this.pendingBreak = null;
      this.interShowing = true; this.interReady = false;
      await this.pauseNative();
      await this.hideBannerNow();
      const d = LS.get('vz_ads_day', { day: '', n: 0 });
      LS.set('vz_ads_day', { day: today(), n: (d.day === today() ? d.n : 0) + 1 });
      LS.set('vz_ads_last_inter', now());
      try {
        if (this.host && this.host.toast) this.host.toast(Lx('ads.ads.quang_cao_ngan_cam_on_ban'), 1400);
        await new Promise((r) => setTimeout(r, 700));
        let finish; const done = new Promise((r) => { finish = r; });
        const h1 = this.P.addListener('interstitialAdDismissed', () => finish());
        const h2 = this.P.addListener('interstitialAdFailedToShow', () => finish());
        await this.P.showInterstitial();
        await Promise.race([done, new Promise((r) => setTimeout(r, 120000))]);
        try { (await h1).remove(); (await h2).remove(); } catch (_) {}
      } catch (e) { console.warn('[ads] interstitial', e); this.interShowing = false; this.prepareInterstitial(); }
      this.interShowing = false; this.noteFsEnd();
      this.afterFullscreen();
      return true;
    },

    rewardSupported() { const Cap = window.Capacitor; return !!(this.switchedOn() && this.cfg.rewarded && (window.__ADS_MOCK__ || (Cap && Cap.isNativePlatform && Cap.isNativePlatform()))); },
    async waitRewardLoaded() {
      if (this.rewardReady) return true;
      const ms = Math.max(3, Number(this.cfg.rewardLoadWaitSec) || 15) * 1000;
      return Promise.race([this.prepareReward(), new Promise((r) => setTimeout(() => r(this.rewardReady), ms))]);
    },
    async showRewarded(purpose) {
      if (this.premium) return { status: 'premium' };
      if (this.rewardBusy || this.fsBusy()) return { status: 'busy' };
      this.rewardBusy = true;
      try {
        if (!this.ready) { try { await this.boot(); } catch (_) {} }
        if (!this.ready || !this.P || !this.cfg.rewarded || !this.canRequest || !this.switchedOn()) return this.noVideo('unavailable', purpose);
        if (!(await this.waitRewardLoaded())) return this.noVideo(this.rewardFailedAt && now() - this.rewardFailedAt < 60000 ? 'nofill' : 'timeout', purpose);
        if (this.fsBusy()) return { status: 'busy' };
        return await this.playRewarded(purpose);
      } finally { this.rewardBusy = false; }
    },
    async playRewarded(purpose) {
      const P = this.P;
      let earned = false, ended = '', settle;
      const finished = new Promise((r) => { settle = r; });
      const end = (why) => { if (!ended) { ended = why; settle(why); } };
      const handles = [
        P.addListener('onRewardedVideoAdReward', () => { earned = true; }),
        P.addListener('onRewardedVideoAdDismissed', () => end('dismissed')),
        P.addListener('onRewardedVideoAdFailedToShow', () => end('failed')),
      ];
      let removed = false;
      const cleanup = async () => { if (removed) return; removed = true; for (const h of handles) { try { (await h).remove(); } catch (_) {} } };
      this.fullscreen = true; this.rewardReady = false; this.pendingBreak = null;
      await this.hideBannerNow();
      await this.pauseNative();
      try {
        Promise.resolve(P.showRewardVideoAd()).then((r) => { if (r && Number(r.amount) > 0) earned = true; }, () => end('failed'));
        const cap = Math.max(60, Number(this.cfg.rewardMaxShowSec) || 600) * 1000;
        await Promise.race([finished, new Promise((r) => setTimeout(() => r(end('timeout')), cap))]);
        if (ended === 'dismissed' && !earned) await new Promise((r) => setTimeout(r, 400));
      } catch (e) { console.warn('[ads] reward', e); end('failed'); }
      await cleanup();
      this.fullscreen = false; this.noteFsEnd();
      this.afterFullscreen(); this.prepareReward();
      if (!earned) return { status: ended === 'failed' ? 'failed' : 'dismissed', purpose };
      return { status: 'rewarded', token: this.issueToken('rw_'), purpose };
    },
    issueToken(prefix) {
      const token = prefix + now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
      this.rewardTokens.add(token);
      return token;
    },
    noVideo(status, purpose) { return { status, token: this.issueToken('nv_'), purpose }; },
    redeem(token) { if (!token || !this.rewardTokens.has(token)) return false; this.rewardTokens.delete(token); return true; },
    async privacyOptions() { try { await this.P.showPrivacyOptionsForm(); } catch (e) { this.host && this.host.toast(Lx('ads.ads.khong_mo_duoc_tuy_chon_quyen')); } },
  };
  window.Ads = Ads;
})();
