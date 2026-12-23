(function (root) {
  'use strict';
  const KEEP_MS = 10 * 60000, MIN_LEFT_MS = 15000, open = new Map();
  let serial = 0;

  function product() { try { return root.parent.AppProduct || root.AppProduct || {}; } catch (_) { return {}; } }
  function unlimited() { try { return !!(root.parent.AppPro && root.parent.AppPro.isPro()); } catch (_) { return false; } }
  const minutes = () => (unlimited() ? 0 : Number((product().live || {}).freeMinutes) || 4);
  const gate = (kind) => { const S = root.AppWebView && root.AppWebView.session; return S && S.ensure ? S.ensure(kind) : Promise.resolve(true); };

  class LiveCall {
    constructor(kind) {
      Object.assign(this, { id: ++serial, kind, minutes: minutes(), usedMs: 0, since: 0, admitted: false, closed: false, touched: Date.now(), timer: 0, onTick: null, onUp: null });
      this.limitMs = this.minutes * 60000;
    }
    async admit() {
      if (!this.admitted) this.admitted = !!(await gate(this.kind));
      if (!this.admitted) this.close();
      return this.admitted;
    }
    used() { return this.usedMs + (this.since ? Date.now() - this.since : 0); }
    left() { return this.limitMs ? Math.max(0, this.limitMs - this.used()) : Infinity; }
    run(on) {
      if (this.closed || on === !!this.since) return;
      if (!on) this.usedMs = this.used();
      this.since = on ? Date.now() : 0; this.touched = Date.now();
      clearInterval(this.timer);
      if (on) this.timer = setInterval(() => this.tick(), 250);
    }
    tick() {
      const left = this.left();
      if (this.onTick) this.onTick(this.used(), left);
      if (this.onUp && this.limitMs) this.onUp(left);
    }
    canResume() { return !this.closed && this.admitted && this.left() > MIN_LEFT_MS && Date.now() - this.touched < KEEP_MS; }
    close() { this.run(false); this.closed = true; if (open.get(this.kind) === this) open.delete(this.kind); }
  }

  root.LiveCall = {
    minutes,
    begin(kind) {
      const old = open.get(kind);
      if (old && old.canResume()) return old;
      if (old) old.close();
      const call = new LiveCall(kind); open.set(kind, call); return call;
    },
    format(ms) { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); },
  };
})(window);
