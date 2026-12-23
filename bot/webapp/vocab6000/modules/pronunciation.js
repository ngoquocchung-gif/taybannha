import { Store } from './storage.js';
import { Vocab } from './vocabulary.js';
import { h, Lx } from './util.js';

const LOAD_LIMIT_MS = 4000;
const START_LIMIT_MS = 2500;
const WA = (window.AppWebView && window.AppWebView.wordAudio) || null;

export const accentNow = () => ((Store.state && Store.state.settings && Store.state.settings.accent) === 'uk' ? 'uk' : 'us');

export const Clips = {
  ids: new Map(), audio: null, timer: 0, cur: null,
  find(text, accent) {
    if (!WA) return '';
    if (!this.ids.size) Vocab.byId.forEach((w, id) => this.ids.set(String(w.word || '').trim().toLowerCase(), id));
    const id = this.ids.get(String(text || '').trim().toLowerCase());
    return id && WA.has(id, accent) ? id : '';
  },
  stop() {
    clearTimeout(this.timer); this.timer = 0;
    if (this.audio) { try { this.audio.pause(); } catch {} }
    const f = this.cur; this.cur = null;
    if (f) f(false, false);
  },
  play(id, accent, rate, onend) {
    this.stop();
    let done = false;
    const finish = (ok, retry = true) => { if (done) return; done = true; if (this.cur === finish) this.cur = null; clearTimeout(this.timer); onend && onend(ok, retry); };
    this.cur = finish;
    const giveUp = (ms) => { clearTimeout(this.timer); this.timer = setTimeout(() => { try { if (this.audio) this.audio.pause(); } catch {} finish(false); }, ms); };
    giveUp(LOAD_LIMIT_MS);
    WA.clip(id, accent).then((url) => {
      if (done) return;
      if (!url || Pron.stopped) { finish(false); return; }
      giveUp(START_LIMIT_MS);
      const a = this.audio || (this.audio = new Audio());
      a.onended = () => finish(true);
      a.onerror = () => finish(false);
      a.onplaying = () => giveUp((Number.isFinite(a.duration) ? a.duration * 1000 : LOAD_LIMIT_MS) / a.playbackRate + START_LIMIT_MS);
      a.src = url;
      a.playbackRate = Number(rate) || 1;
      a.play().catch(() => finish(false));
    }, () => finish(false));
    return true;
  },
  warm(ids) { if (WA) WA.warm(ids, accentNow()); },
  learn(topic, ids) { if (WA) WA.learn(topic, accentNow(), ids); },
  status(topic) {
    if (!WA) return null;
    const el = h('p', { class: 'small muted', 'data-word-audio': topic, hidden: true, 'aria-live': 'polite' });
    const off = WA.onChange(() => { if (el.isConnected) draw(); else off(); });
    const draw = () => {
      const s = WA.topicState(topic, accentNow());
      const key = { checking: 'v6.audio.creating', creating: 'v6.audio.creating', waiting: 'v6.audio.waiting', ready: 'v6.audio.ready' }[s.state];
      el.hidden = !key || (s.state === 'waiting' && !s.done);
      el.textContent = key ? Lx(key, { done: s.done, total: s.total }) : '';
    };
    draw();
    return el;
  },
};

let voices = [];
function loadVoices() { try { voices = window.speechSynthesis ? speechSynthesis.getVoices() : []; } catch { voices = []; } return voices; }
if (window.speechSynthesis) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }

export const Pron = {
  supported() { return 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window; },
  voices(accent) {
    const lang = accent === 'uk' ? 'en-GB' : 'en-US';
    const all = loadVoices();
    const exact = all.filter((v) => v.lang && v.lang.replace('_', '-').toLowerCase() === lang.toLowerCase());
    return exact.length ? exact : all.filter((v) => /^en/i.test(v.lang || ''));
  },
  pick(accent) {
    const list = this.voices(accent);
    const want = Store.prefs[accent === 'uk' ? 'voice_uk' : 'voice_us'];
    return list.find((v) => v.name === want) || list[0] || null;
  },
  label(accent) {
    if (!this.supported()) return Lx('v6.pronunciation.trinh_duyet_khong_ho_tro_doc');
    const v = this.pick(accent);
    return v ? Lx('v6.pronunciation.giong_trinh_duyet', { name: v.name, lang: v.lang }) : Lx('v6.pronunciation.khong_tim_thay_giong_tren_thiet', { x: accent === 'uk' ? 'en-GB' : 'en-US' });
  },
  speak(text, { accent, rate, onend, onboundary } = {}) {
    const voice = accent || accentNow();
    const id = text && !onboundary ? Clips.find(text, voice) : '';
    if (id) {
      this.stopped = false;
      try { speechSynthesis.cancel(); } catch {}
      return Clips.play(id, voice, rate || Store.prefs.rate || 1, (ok, retry) => { if (ok || !retry || this.stopped) { onend && onend(ok); return; } this.ttsSpeak(text, { accent, rate, onend }); });
    }
    Clips.stop();
    return this.ttsSpeak(text, { accent, rate, onend, onboundary });
  },
  ttsSpeak(text, { accent, rate, onend, onboundary } = {}) {
    if (!this.supported() || !text) { onend && onend(false); return false; }
    accent = accent || Store.state.settings.accent || 'us';
    this.stopped = false;
    try { speechSynthesis.cancel(); } catch {}
    const u = new SpeechSynthesisUtterance(text);
    const v = this.pick(accent);
    if (v) u.voice = v;
    u.lang = v ? v.lang : (accent === 'uk' ? 'en-GB' : 'en-US');
    u.rate = Number(rate || Store.prefs.rate || 1);
    if (onboundary) u.onboundary = (e) => { if (e.name === undefined || e.name === 'word') onboundary(e.charIndex, e.charLength); };
    u.onend = () => onend && onend(true);
    u.onerror = () => onend && onend(false);
    speechSynthesis.speak(u);
    return true;
  },
  speakAsync(text, opts = {}) { return new Promise((res) => { if (!this.speak(text, { ...opts, onend: res })) res(false); }); },
  stop() { this.stopped = true; Clips.stop(); try { speechSynthesis.cancel(); } catch {} },
};
