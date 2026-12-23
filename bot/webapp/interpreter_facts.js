(function (root) {
  'use strict';
  const WORDS = {
    es: { cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciséis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19,
      veinte: 20, veintiún: 21, veintiuno: 21, veintiuna: 21, veintidós: 22, veintitrés: 23, veinticuatro: 24, veinticinco: 25, veintiséis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
      cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300, cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600, seiscientas: 600, setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900, mil: 'k', millón: 'm', millones: 'm' },
    pt: { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, três: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19,
      vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400, quinhentos: 500, quinhentas: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900, mil: 'k', milhão: 'm', milhões: 'm' },
    en: { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 'h', thousand: 'k', million: 'm' },
    vi: { không: 0, một: 1, mốt: 1, hai: 2, ba: 3, bốn: 4, tư: 4, năm: 5, lăm: 5, sáu: 6, bảy: 7, bẩy: 7, tám: 8, chín: 9, mười: 10, mươi: 't', trăm: 'h', nghìn: 'k', ngàn: 'k', triệu: 'm' },
  };
  const JOIN = { es: ['y'], pt: ['e'], en: ['and'], vi: ['linh', 'lẻ'] };

  const YEAR_AFTER = /((?:một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười|mươi|trăm|nghìn|\d|mỗi|trong|cả|hằng|hàng|nhiều|vài|mấy)\s+)năm(?!\s+(?:mươi|trăm|nghìn|ngàn|triệu|giờ|phút))(?!\p{L})/gu;
  const YEAR_BEFORE = /(?<!\p{L})năm(?=\s+(?:nay|ngoái|sau|trước|học|mới|\d{4}))/gu;

  function digits(text, lang) {
    const map = WORDS[lang];
    let t = ' ' + String(text || '').toLowerCase().normalize('NFC').replace(/(\d)[.,](?=\d{3}(?!\d))/g, '$1') + ' ';
    if (!map) return t;
    if (lang === 'vi') t = t.replace(YEAR_AFTER, '$1nămm').replace(YEAR_BEFORE, 'nămm');
    if (lang === 'en') t = t.replace(/([a-z])-(?=[a-z])/g, '$1 ');
    const parts = t.split(/([^\p{L}\p{N}]+)/u), out = [];
    let total = 0, cur = null, last = 0;
    const flush = () => { if (cur !== null || total) out.push(String(total + (cur || 0))); total = 0; cur = null; last = 0; };
    for (let i = 0; i < parts.length; i++) {
      const w = parts[i], sep = i % 2 === 1;
      if (sep) { if (cur === null && !total) out.push(w); else if (/[^\s]/.test(w)) { flush(); out.push(w); } else parts.gap = w; continue; }
      const v = Object.prototype.hasOwnProperty.call(map, w) ? map[w] : undefined;
      const open = cur !== null || total;
      if (v === undefined) {
        const next = map[parts[i + 2]], ready = open && JOIN[lang].includes(w) && (typeof next === 'number' || next === 'k') && /^\s+$/.test(parts[i + 1] || '');
        const tens = lang === 'es' ? (cur || 0) % 100 >= 30 && cur % 10 === 0 && next < 10 : lang === 'pt' ? (cur || 0) >= 20 && cur % 10 === 0 && next < cur : (cur || 0) >= 100 || total;
        if (ready && tens) continue;
        if (open) { flush(); out.push(parts.gap || ' '); }
        out.push(w); continue;
      }
      if (typeof v === 'number') {
        const fits = cur === null || (last >= 100 && v < 100) || (last >= 20 && last < 100 && last % 10 === 0 && v < 10) || (lang === 'vi' && last === 10 && v < 10);
        if (!fits) { flush(); out.push(' '); }
        cur = (cur || 0) + v; last = v || 10;
      } else if (v === 't') { cur = (cur || 0) - (last < 10 ? last : 0) + (last < 10 ? last * 10 : 0); last = 20; }
      else if (v === 'h') { const u = (cur || 1) % 100; cur = (cur || 1) - u + u * 100; last = 100; }
      else { total += (cur === null ? 1 : cur) * (v === 'k' ? 1000 : 1000000); cur = null; last = 100; }
    }
    flush();
    return out.join('');
  }

  const PART = { mañana: 'am', madrugada: 'am', tarde: 'pm', noche: 'pm', manhã: 'am', noite: 'pm', a: 'am', p: 'pm', morning: 'am', afternoon: 'pm', evening: 'pm', night: 'pm', sáng: 'am', chiều: 'pm', tối: 'pm', trưa: 'noon', đêm: 'late', khuya: 'late' };
  function clock(h, m, part) {
    h = Number(h); m = Number(m || 0);
    if (h > 24 || m > 59) return null;
    let p = PART[part];
    if (p === 'noon') p = h >= 1 && h <= 3 ? 'pm' : h === 11 ? 'am' : 'pm';
    if (p === 'late') p = h >= 6 && h < 12 ? 'pm' : 'am';
    const known = !!p || h > 12 || h === 0;
    if (p === 'pm' && h < 12) h += 12; else if (p === 'am' && h === 12) h = 0; else if (p === 'pm' && h === 12 && /noche|noite|night/.test(part)) h = 0;
    return { at: ((h * 60 + m) % 1440 + 1440) % 1440, known };
  }
  const shift = (h, less, part) => { const c = clock(h, 0, part); return c && { at: (c.at - less + 1440) % 1440, known: c.known }; };
  const span = (x) => ({ cuarto: 15, media: 30, meia: 30, quarter: 15, half: 30, rưỡi: 30 }[x] || Number(x) || 0);
  const TIMES = {
    es: [[/(cuarto|\d{1,2})\s+para\s+las?\s+(\d{1,2})(?:\s+de la (mañana|tarde|noche|madrugada))?/g, (m) => shift(m[2], span(m[1]), m[3])],
      [/(?<!\p{L})(?:las|la(?=\s+1(?!\d)))\s+(\d{1,2})(?::(\d{2}))?(?!\d)(?:\s+(y|menos|con)\s+(cuarto|media|\d{1,2}))?(?:\s+(?:de|por|en) la (mañana|tarde|noche|madrugada)|\s*([ap])\.?\s?m\b\.?)?/gu, (m) => (m[3] === 'menos' ? shift(m[1], span(m[4]), m[5] || m[6]) : clock(m[1], m[2] || span(m[4]), m[5] || m[6]))]],
    pt: [[/(\d{1,2})\s+para\s+as?\s+(\d{1,2})(?:\s+da (manhã|tarde|noite|madrugada))?/g, (m) => shift(m[2], span(m[1]), m[3])],
      [/(?<!\p{L})(?:às|as|à|são|é|das|a)\s+(\d{1,2})(?:(?::|h)(\d{2})?)?(?!\d)(?:\s+horas?)?(?:\s+e\s+(meia|\d{1,2}))?(?:\s+da (manhã|tarde|noite|madrugada))?/gu, (m) => clock(m[1], m[2] || span(m[3]), m[4])]],
    en: [[/(quarter|half|\d{1,2})\s+(past|to)\s+(\d{1,2})(?:\s+(?:in the|at)\s+(morning|afternoon|evening|night)|\s*([ap])\.?m\b\.?)?/g, (m) => (m[2] === 'to' ? shift(m[3], span(m[1]), m[4] || m[5]) : clock(m[3], span(m[1]), m[4] || m[5]))],
      [/(\d{1,2})(?:[: ](\d{2}))?(?!\d)(?:\s+o'?clock)?\s*(?:(?:in the|at)\s+(morning|afternoon|evening|night)|([ap])\.?\s?m\b\.?)/g, (m) => clock(m[1], m[2], m[3] || m[4])],
      [/(\d{1,2}):(\d{2})/g, (m) => clock(m[1], m[2])], [/(\d{1,2})\s+o'?clock/g, (m) => clock(m[1], 0)]],
    vi: [[/(\d{1,2})\s*(?:giờ|h|:)\s*(?:(kém)\s*)?(rưỡi|\d{1,2})?(?!\d)(?:\s*phút)?(?:\s*(sáng|trưa|chiều|tối|đêm|khuya))?/g, (m) => (m[2] ? shift(m[1], span(m[3]), m[4]) : clock(m[1], span(m[3]), m[4]))]],
  };

  function parse(text, code) {
    const lang = String(code || '').slice(0, 2).toLowerCase(), times = [];
    let t = digits(text, lang).replace(/\s+/g, ' ');
    for (const [rx, make] of TIMES[lang] || []) t = t.replace(rx, (...m) => { const c = make(m); if (!c) return m[0]; times.push(c); return ' '; });
    return { known: !!WORDS[lang], times, numbers: (t.match(/\d+(?:[.,]\d+)?/g) || []).map((x) => Number(x.replace(',', '.'))).filter((x) => x !== 1).sort((a, b) => a - b) };
  }
  const sameTime = (a, b) => (a.known && b.known ? a.at === b.at : a.at % 720 === b.at % 720);

  function compare(source, from, translation, to) {
    const a = parse(source, from), b = parse(translation, to);
    if (!a.known || !b.known) return '';
    const left = b.times.slice();
    const lost = a.times.some((x) => { const i = left.findIndex((y) => sameTime(x, y)); if (i < 0) return true; left.splice(i, 1); return false; });
    if (lost || left.length) return 'time';
    return a.numbers.join() === b.numbers.join() ? '' : 'number';
  }
  root.InterpreterFacts = { digits, parse, compare };
})(typeof window === 'undefined' ? globalThis : window);
