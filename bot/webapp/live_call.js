(function (root) {
  'use strict';
  const KEEP_MS = 10 * 60000, MIN_LEFT_MS = 15000, open = new Map();
  let serial = 0;

  function product() { try { return root.parent.AppProduct || root.AppProduct || {}; } catch (_) { return {}; } }
  const FREE_KEY = { teacher: 'freeTeacherMin', voice: 'freeSessionMin', interp: 'freeInterpMin' };
  function unlimited() { try { return !!(root.parent.AppPro && root.parent.AppPro.isPro()); } catch (_) { return false; } }
  const minutes = (kind) => (unlimited() ? 0 : Number((product().free || {})[FREE_KEY[kind]]) || 4);
  const session = () => root.AppWebView.session;

  class LiveCall {
    constructor(kind) {
      Object.assign(this, { id: ++serial, kind, minutes: minutes(kind), usedMs: 0, since: 0, admitted: false, ticket: '', closed: false, touched: Date.now(), timer: 0, onTick: null, onUp: null });
      this.limitMs = this.minutes * 60000;
    }
    async admit() {
      if (!this.admitted) { const pass = await session().admit(this.kind); if (pass) { this.admitted = true; this.ticket = pass.ticket; } }
      if (!this.admitted) this.close();
      return this.admitted;
    }
    used() { return this.usedMs + (this.since ? Date.now() - this.since : 0); }
    left() { return this.limitMs ? Math.max(0, this.limitMs - this.used()) : Infinity; }
    run(on) {
      if (this.closed || on === !!this.since) return;
      if (!on) this.usedMs = this.used();
      if (on && this.ticket) { session().commit(this.ticket); this.ticket = ''; }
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
    close() { this.run(false); this.closed = true; if (this.ticket) { session().release(this.ticket); this.ticket = ''; } if (open.get(this.kind) === this) open.delete(this.kind); }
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
