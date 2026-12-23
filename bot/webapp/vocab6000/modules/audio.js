import { Lx } from './util.js';
export const MAX_SECONDS = 15;
const TARGET_RATE = 16000;

export function encodeWav(samples, rate) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) { const s = Math.max(-1, Math.min(1, samples[i])); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  return new Blob([buf], { type: 'audio/wav' });
}

export function downsample(input, from, to) {
  if (to >= from) return input;
  const ratio = from / to, out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const a = Math.floor(i * ratio), b = Math.min(input.length, Math.floor((i + 1) * ratio));
    let s = 0; for (let j = a; j < b; j++) s += input[j];
    out[i] = s / Math.max(1, b - a);
  }
  return out;
}

export function blobToBase64(blob) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
}

export function recordingSupported() {
  return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && (window.AudioContext || window.webkitAudioContext));
}

export class WavRecorder {
  constructor() { this.chunks = []; this.ctx = null; this.stream = null; this.node = null; this.timer = null; this.rate = 0; }
  async start(onAutoStop) {
    if (!recordingSupported()) throw new Error(Lx('v6.audio.trinh_duyet_khong_ho_tro_ghi'));
    if (this.ctx || this.opening) return;
    this.opening = true;
    try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } finally { this.opening = false; }
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.rate = this.ctx.sampleRate;
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.node = this.ctx.createScriptProcessor(4096, 1, 1);
    this.chunks = [];
    this.node.onaudioprocess = (e) => this.chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    src.connect(this.node); this.node.connect(this.ctx.destination);
    this.started = performance.now();
    this.timer = setTimeout(() => { this.stop().then((b) => onAutoStop && onAutoStop(b)); }, MAX_SECONDS * 1000);
  }
  async stop() {
    clearTimeout(this.timer);
    if (!this.ctx) return null;
    try { this.node.disconnect(); } catch {}
    this.stream.getTracks().forEach((t) => t.stop());
    await this.ctx.close().catch(() => {});
    this.ctx = null;
    const len = this.chunks.reduce((a, c) => a + c.length, 0);
    const all = new Float32Array(len);
    let o = 0; for (const c of this.chunks) { all.set(c, o); o += c.length; }
    this.seconds = len / this.rate;
    this.blob = encodeWav(downsample(all, this.rate, TARGET_RATE), Math.min(this.rate, TARGET_RATE));
    return this.blob;
  }
}

export function playBlob(blob) {
  const url = URL.createObjectURL(blob);
  const a = new Audio(url);
  a.onended = () => URL.revokeObjectURL(url);
  a.play().catch(() => {});
  return a;
}

export function recognize(lang = 'en-US') {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return Promise.reject(new Error(Lx('v6.audio.trinh_duyet_khong_ho_tro_nhan')));
  return new Promise((res, rej) => {
    const r = new SR(); r.lang = lang; r.interimResults = false; r.maxAlternatives = 3;
    r.onresult = (e) => res([...e.results[0]].map((x) => x.transcript));
    r.onerror = (e) => rej(new Error(e.error || 'recognition error'));
    r.onnomatch = () => res([]);
    r.onend = () => res([]);
    r.start();
  });
}

export function matchRatio(target, heard) {
  const tok = (s) => String(s || '').toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g) || [];
  const a = tok(target), b = tok(heard);
  if (!a.length) return { ratio: 0, words: [] };
  const m = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) m[i][j] = a[i] === b[j] ? m[i + 1][j + 1] + 1 : Math.max(m[i + 1][j], m[i][j + 1]);
  const hit = new Set();
  let i = 0, j = 0;
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { hit.add(i); i++; j++; } else if (m[i + 1][j] >= m[i][j + 1]) i++; else j++; }
  return { ratio: Math.floor((hit.size / a.length) * 1000 + 0.5) / 1000, words: a.map((w, k) => ({ word: w, heard: hit.has(k) })) };
}
