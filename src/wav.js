'use strict';
(function (root) {
  function readWav(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const tag = (o) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
    if (bytes.length < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;
    let off = 12, fmt = null, data = null;
    while (off + 8 <= bytes.length) {
      const id = tag(off), size = dv.getUint32(off + 4, true);
      if (id === 'fmt ') fmt = { format: dv.getUint16(off + 8, true), channels: dv.getUint16(off + 10, true), rate: dv.getUint32(off + 12, true), bits: dv.getUint16(off + 22, true) };
      if (id === 'data') { data = { off: off + 8, size: Math.min(size, bytes.length - off - 8) }; break; }
      off += 8 + size + (size & 1);
    }
    if (!fmt || !data || fmt.format !== 1 || fmt.bits !== 16) return null;
    return { fmt, pcm: new Int16Array(bytes.buffer.slice(bytes.byteOffset + data.off, bytes.byteOffset + data.off + data.size - (data.size % 2))) };
  }

  function writeWav(pcm, rate) {
    const out = new Uint8Array(44 + pcm.length * 2);
    const dv = new DataView(out.buffer);
    const put = (o, s) => { for (let i = 0; i < 4; i++) out[o + i] = s.charCodeAt(i); };
    put(0, 'RIFF'); dv.setUint32(4, 36 + pcm.length * 2, true); put(8, 'WAVE'); put(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, rate, true);
    dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); put(36, 'data'); dv.setUint32(40, pcm.length * 2, true);
    new Int16Array(out.buffer, 44, pcm.length).set(pcm);
    return out;
  }

  function compactWav(bytes, target = 16000) {
    const w = readWav(bytes);
    if (!w || (w.fmt.rate <= target && w.fmt.channels === 1)) return { bytes, rate: w ? w.fmt.rate : 0, changed: false };
    const ch = w.fmt.channels, frames = Math.floor(w.pcm.length / ch);
    const mono = new Float32Array(frames);
    for (let i = 0; i < frames; i++) { let s = 0; for (let c = 0; c < ch; c++) s += w.pcm[i * ch + c]; mono[i] = s / ch; }
    const ratio = w.fmt.rate / target;
    const n = w.fmt.rate > target ? Math.floor(frames / ratio) : frames;
    const out = new Int16Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * ratio), b = Math.min(frames, Math.max(a + 1, Math.floor((i + 1) * ratio)));
      let s = 0; for (let j = a; j < b; j++) s += mono[j];
      out[i] = Math.max(-32768, Math.min(32767, Math.round(s / (b - a))));
    }
    return { bytes: writeWav(out, w.fmt.rate > target ? target : w.fmt.rate), rate: target, changed: true };
  }

  root.AppWav = { readWav, writeWav, compactWav };
})(typeof window === 'undefined' ? globalThis : window);
