(function (global) {
  'use strict';
  var WS_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
  var DEFAULT_MODELS = ['gemini-4-live-translate', 'gemini-3.5-live-translate-preview'];
  var MODEL = (function () { try { var m = global.AppWebView && global.AppWebView.models; return (m && m.first('live_translate', 'newest')) || DEFAULT_MODELS[0]; } catch (e) { return DEFAULT_MODELS[0]; } })();
  function appModelList() {
    try { var m = global.AppWebView && global.AppWebView.models; var l = m && m.pick && m.pick('live_translate', 'newest'); return Array.isArray(l) ? l : []; } catch (e) { return []; }
  }
  function modelCandidates(first, extra) {
    var out = [];
    [first].concat(Array.isArray(extra) ? extra : [], appModelList(), [MODEL], DEFAULT_MODELS).forEach(function (m) {
      var s = String(m || '').trim().replace(/^models\//, '');
      if (s && /live-translate/i.test(s) && out.indexOf(s) < 0) out.push(s);
    });
    return out;
  }
  var IN_RATE = 16000;
  var OUT_RATE = 24000;
  var IN_BYTES_PER_MS = IN_RATE * 2 / 1000;

  var LANGUAGES = [
    ['af', 'Afrikaans', 'Afrikaans', 'Tiếng Afrikaans', '🇿🇦'],
    ['ak', 'Akan', 'Akan', 'Tiếng Akan', '🇬🇭'],
    ['sq', 'Albanian', 'Shqip', 'Tiếng Albania', '🇦🇱'],
    ['am', 'Amharic', 'አማርኛ', 'Tiếng Amharic', '🇪🇹'],
    ['ar', 'Arabic', 'العربية', 'Tiếng Ả Rập', '🇸🇦'],
    ['hy', 'Armenian', 'Հայերեն', 'Tiếng Armenia', '🇦🇲'],
    ['az', 'Azerbaijani', 'Azərbaycan dili', 'Tiếng Azerbaijan', '🇦🇿'],
    ['eu', 'Basque', 'Euskara', 'Tiếng Basque', '🇪🇸'],
    ['be', 'Belarusian', 'Беларуская', 'Tiếng Belarus', '🇧🇾'],
    ['bn', 'Bengali', 'বাংলা', 'Tiếng Bengal', '🇧🇩'],
    ['bg', 'Bulgarian', 'Български', 'Tiếng Bulgaria', '🇧🇬'],
    ['my', 'Burmese', 'မြန်မာ', 'Tiếng Myanmar', '🇲🇲'],
    ['ca', 'Catalan', 'Català', 'Tiếng Catalan', '🇦🇩'],
    ['zh-Hans', 'Chinese (Simplified)', '简体中文', 'Tiếng Trung (Giản thể)', '🇨🇳'],
    ['zh-Hant', 'Chinese (Traditional)', '繁體中文', 'Tiếng Trung (Phồn thể)', '🇹🇼'],
    ['hr', 'Croatian', 'Hrvatski', 'Tiếng Croatia', '🇭🇷'],
    ['cs', 'Czech', 'Čeština', 'Tiếng Séc', '🇨🇿'],
    ['da', 'Danish', 'Dansk', 'Tiếng Đan Mạch', '🇩🇰'],
    ['nl', 'Dutch', 'Nederlands', 'Tiếng Hà Lan', '🇳🇱'],
    ['en', 'English', 'English', 'Tiếng Anh', '🇺🇸'],
    ['et', 'Estonian', 'Eesti', 'Tiếng Estonia', '🇪🇪'],
    ['fil', 'Filipino', 'Filipino', 'Tiếng Philippines', '🇵🇭'],
    ['fi', 'Finnish', 'Suomi', 'Tiếng Phần Lan', '🇫🇮'],
    ['fr', 'French', 'Français', 'Tiếng Pháp', '🇫🇷'],
    ['gl', 'Galician', 'Galego', 'Tiếng Galicia', '🇪🇸'],
    ['ka', 'Georgian', 'ქართული', 'Tiếng Gruzia', '🇬🇪'],
    ['de', 'German', 'Deutsch', 'Tiếng Đức', '🇩🇪'],
    ['el', 'Greek', 'Ελληνικά', 'Tiếng Hy Lạp', '🇬🇷'],
    ['gu', 'Gujarati', 'ગુજરાતી', 'Tiếng Gujarat', '🇮🇳'],
    ['ha', 'Hausa', 'Hausa', 'Tiếng Hausa', '🇳🇬'],
    ['he', 'Hebrew', 'עברית', 'Tiếng Do Thái', '🇮🇱'],
    ['hi', 'Hindi', 'हिन्दी', 'Tiếng Hindi', '🇮🇳'],
    ['hu', 'Hungarian', 'Magyar', 'Tiếng Hungary', '🇭🇺'],
    ['is', 'Icelandic', 'Íslenska', 'Tiếng Iceland', '🇮🇸'],
    ['id', 'Indonesian', 'Bahasa Indonesia', 'Tiếng Indonesia', '🇮🇩'],
    ['it', 'Italian', 'Italiano', 'Tiếng Ý', '🇮🇹'],
    ['ja', 'Japanese', '日本語', 'Tiếng Nhật', '🇯🇵'],
    ['jv', 'Javanese', 'Basa Jawa', 'Tiếng Java', '🇮🇩'],
    ['kn', 'Kannada', 'ಕನ್ನಡ', 'Tiếng Kannada', '🇮🇳'],
    ['kk', 'Kazakh', 'Қазақ тілі', 'Tiếng Kazakhstan', '🇰🇿'],
    ['km', 'Khmer', 'ខ្មែរ', 'Tiếng Khmer', '🇰🇭'],
    ['rw', 'Kinyarwanda', 'Ikinyarwanda', 'Tiếng Kinyarwanda', '🇷🇼'],
    ['ko', 'Korean', '한국어', 'Tiếng Hàn', '🇰🇷'],
    ['lo', 'Lao', 'ລາວ', 'Tiếng Lào', '🇱🇦'],
    ['lv', 'Latvian', 'Latviešu', 'Tiếng Latvia', '🇱🇻'],
    ['lt', 'Lithuanian', 'Lietuvių', 'Tiếng Litva', '🇱🇹'],
    ['mk', 'Macedonian', 'Македонски', 'Tiếng Macedonia', '🇲🇰'],
    ['ms', 'Malay', 'Bahasa Melayu', 'Tiếng Mã Lai', '🇲🇾'],
    ['ml', 'Malayalam', 'മലയാളം', 'Tiếng Malayalam', '🇮🇳'],
    ['mr', 'Marathi', 'मराठी', 'Tiếng Marathi', '🇮🇳'],
    ['mn', 'Mongolian', 'Монгол', 'Tiếng Mông Cổ', '🇲🇳'],
    ['ne', 'Nepali', 'नेपाली', 'Tiếng Nepal', '🇳🇵'],
    ['no', 'Norwegian', 'Norsk', 'Tiếng Na Uy', '🇳🇴'],
    ['fa', 'Persian', 'فارسی', 'Tiếng Ba Tư', '🇮🇷'],
    ['pl', 'Polish', 'Polski', 'Tiếng Ba Lan', '🇵🇱'],
    ['pt-BR', 'Portuguese (Brazil)', 'Português (Brasil)', 'Tiếng Bồ Đào Nha (Brazil)', '🇧🇷'],
    ['pt-PT', 'Portuguese (Portugal)', 'Português (Portugal)', 'Tiếng Bồ Đào Nha (Bồ Đào Nha)', '🇵🇹'],
    ['pa', 'Punjabi', 'ਪੰਜਾਬੀ', 'Tiếng Punjab', '🇮🇳'],
    ['ro', 'Romanian', 'Română', 'Tiếng Romania', '🇷🇴'],
    ['ru', 'Russian', 'Русский', 'Tiếng Nga', '🇷🇺'],
    ['sr', 'Serbian', 'Српски', 'Tiếng Serbia', '🇷🇸'],
    ['sd', 'Sindhi', 'سنڌي', 'Tiếng Sindh', '🇵🇰'],
    ['si', 'Sinhala', 'සිංහල', 'Tiếng Sinhala', '🇱🇰'],
    ['sk', 'Slovak', 'Slovenčina', 'Tiếng Slovakia', '🇸🇰'],
    ['sl', 'Slovenian', 'Slovenščina', 'Tiếng Slovenia', '🇸🇮'],
    ['es', 'Spanish', 'Español', 'Tiếng Tây Ban Nha', '🇪🇸'],
    ['su', 'Sundanese', 'Basa Sunda', 'Tiếng Sunda', '🇮🇩'],
    ['sw', 'Swahili', 'Kiswahili', 'Tiếng Swahili', '🇰🇪'],
    ['sv', 'Swedish', 'Svenska', 'Tiếng Thụy Điển', '🇸🇪'],
    ['ta', 'Tamil', 'தமிழ்', 'Tiếng Tamil', '🇮🇳'],
    ['te', 'Telugu', 'తెలుగు', 'Tiếng Telugu', '🇮🇳'],
    ['th', 'Thai', 'ไทย', 'Tiếng Thái', '🇹🇭'],
    ['tr', 'Turkish', 'Türkçe', 'Tiếng Thổ Nhĩ Kỳ', '🇹🇷'],
    ['uk', 'Ukrainian', 'Українська', 'Tiếng Ukraina', '🇺🇦'],
    ['ur', 'Urdu', 'اردو', 'Tiếng Urdu', '🇵🇰'],
    ['uz', 'Uzbek', 'Oʻzbekcha', 'Tiếng Uzbek', '🇺🇿'],
    ['vi', 'Vietnamese', 'Tiếng Việt', 'Tiếng Việt', '🇻🇳'],
    ['zu', 'Zulu', 'isiZulu', 'Tiếng Zulu', '🇿🇦']
  ].map(function (r) { return { code: r[0], english: r[1], native: r[2], vietnamese: r[3], flag: r[4] }; });
  var LANG_BY_CODE = {};
  LANGUAGES.forEach(function (l) { LANG_BY_CODE[l.code.toLowerCase()] = l; });
  var LANG_ALIASES = { nb: 'no', 'zh': 'zh-Hans', 'zh-cn': 'zh-Hans', 'zh-sg': 'zh-Hans', 'zh-tw': 'zh-Hant', 'zh-hk': 'zh-Hant', pt: 'pt-BR', iw: 'he', tl: 'fil', 'in': 'id' };

  function normLang(code) {
    var c = String(code == null ? '' : code).trim().replace(/_/g, '-');
    if (!c) return '';
    var low = c.toLowerCase();
    if (LANG_BY_CODE[low]) return LANG_BY_CODE[low].code;
    if (LANG_ALIASES[low]) return LANG_ALIASES[low];
    var primary = low.split('-')[0];
    if (LANG_ALIASES[primary]) return LANG_ALIASES[primary];
    if (LANG_BY_CODE[primary]) return LANG_BY_CODE[primary].code;
    return '';
  }
  function langInfo(code) {
    var n = normLang(code);
    return n ? LANG_BY_CODE[n.toLowerCase()] : null;
  }
  function langLabel(code) { var l = langInfo(code); return l ? l.vietnamese : String(code || '?'); }
  function langTag(code) {
    var n = normLang(code) || String(code || '?');
    return n.split('-')[0].toUpperCase();
  }
  function samePrimary(a, b) {
    var x = normLang(a), y = normLang(b);
    if (!x || !y) return false;
    return x.split('-')[0].toLowerCase() === y.split('-')[0].toLowerCase();
  }

  var DEFAULT_TUNING = {
    sendChunkMs: 100,
    backlogMs: 8000,
    backlogMaxAgeMs: 12000,
    clientVad: true,
    vadMinRms: 0.0035,
    vadNoiseRatio: 2.2,
    vadOnsetMs: 60,
    vadHangMs: 300,
    silenceGate: false,
    tailMs: 1200,
    prerollMs: 500,
    keepaliveMs: 8000,
    streamEnd: false,
    setupTimeoutMs: 20000,
    segmentIdleMs: 1600,
    inputGapMs: 2000,
    maxHoldMs: 8000,
    maxHoldAgeMs: 9000,
    maxAheadMs: 15000,
    maxReconnects: 6,
    reconnectBaseMs: 1000,
    retireGraceMs: 2500,
    rotateMs: 0,
    pauseDisconnectMs: 45000,
    standbyAfterMs: 20000,
    idleSleepMs: 300000,
    finalGraceMs: 2500,
    outVoiceRms: 0.006,
    langEchoMs: 8000,
    langEchoGraceMs: 700,
    overlapNoticeMs: 6000,
    diagEntries: 400,
    echoGuard: true,
    echoTailMs: 300,
    echoPassMaxMs: 10000,
    echoReleaseRatio: 2.5,
    bargeInMs: 150,
    floorIdleMs: 450,
    playLeadMs: 200,
    playLeadMaxMs: 700,
    autosaveEvery: 8,
    autosaveMs: 45000
  };
  var TUNING_LIMITS = {
    sendChunkMs: [40, 200], backlogMs: [0, 20000], backlogMaxAgeMs: [1000, 30000], tailMs: [300, 4000], prerollMs: [0, 1500],
    keepaliveMs: [0, 30000], vadHangMs: [100, 1500], vadOnsetMs: [20, 400], setupTimeoutMs: [5000, 60000], segmentIdleMs: [500, 6000], inputGapMs: [500, 8000],
    maxHoldMs: [0, 20000], maxHoldAgeMs: [1000, 30000], maxAheadMs: [3000, 60000], maxReconnects: [0, 12],
    reconnectBaseMs: [200, 10000], retireGraceMs: [0, 10000], rotateMs: [0, 3600000], pauseDisconnectMs: [5000, 600000],
    standbyAfterMs: [5000, 600000], echoTailMs: [0, 3000], echoPassMaxMs: [0, 30000], echoReleaseRatio: [1.2, 8], bargeInMs: [60, 1000], floorIdleMs: [100, 4000], playLeadMs: [40, 1000], playLeadMaxMs: [40, 2000], outVoiceRms: [0, 0.1], langEchoMs: [0, 60000], langEchoGraceMs: [0, 5000], overlapNoticeMs: [0, 60000], diagEntries: [0, 3000], idleSleepMs: [0, 3600000], finalGraceMs: [0, 10000], autosaveEvery: [1, 100], autosaveMs: [5000, 600000]
  };
  function clampTuning(t) {
    var out = Object.assign({}, DEFAULT_TUNING);
    Object.keys(t || {}).forEach(function (k) {
      if (!(k in DEFAULT_TUNING)) return;
      var v = t[k], d = DEFAULT_TUNING[k];
      if (typeof d === 'boolean') { out[k] = v === true || v === 'true' || v === 1; return; }
      var n = Number(v);
      if (!isFinite(n)) return;
      var lim = TUNING_LIMITS[k];
      if (lim) n = Math.max(lim[0], Math.min(lim[1], n));
      out[k] = n;
    });
    return out;
  }

  var REALCLOCK = {
    now: function () { return Date.now(); },
    setTimeout: function (fn, ms) { return setTimeout(fn, ms); },
    clearTimeout: function (id) { clearTimeout(id); }
  };

  function collapse(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function mergeText(cur, chunk) {
    if (chunk == null) return cur || '';
    var t = String(chunk);
    if (!cur) return t;
    if (!t) return cur;
    var a = collapse(cur), b = collapse(t);
    if (!b) return cur;
    if (b.length >= a.length && b.indexOf(a) === 0) return t;
    if (a === b) return cur;
    if (b.length >= 12 && a.length >= b.length && a.slice(a.length - b.length) === b) return cur;
    return cur + t;
  }
  function modelName(m) {
    var s = String(m || '').trim().replace(/^models\//, '');
    if (!s || !/live-translate/i.test(s)) return MODEL;
    return s;
  }
  function normMode(m) {
    m = String(m || '').toLowerCase().replace(/\s+/g, '');
    if (m === 'a2b' || m === 'a-b' || m === 'ab') return 'a2b';
    if (m === 'b2a' || m === 'b-a' || m === 'ba') return 'b2a';
    return 'auto';
  }
  var ROOT_FIELDS_DEFAULT = ['inputAudioTranscription', 'outputAudioTranscription'];
  var MOVABLE_FIELDS = { inputAudioTranscription: 1, outputAudioTranscription: 1, translationConfig: 1 };
  var LAYOUT_STORE = 'v13_live_translate_setup_layout';
  function cleanRootFields(list) {
    if (!Array.isArray(list)) return null;
    var out = [];
    list.forEach(function (k) { k = String(k); if (MOVABLE_FIELDS[k] && out.indexOf(k) < 0) out.push(k); });
    return out;
  }
  function buildSetup(model, target, rootFields) {
    var root = cleanRootFields(rootFields) || ROOT_FIELDS_DEFAULT;
    var fields = {
      responseModalities: ['AUDIO'],
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      translationConfig: { targetLanguageCode: target, echoTargetLanguage: false }
    };
    var setup = { model: 'models/' + modelName(model), generationConfig: {} };
    Object.keys(fields).forEach(function (k) {
      if (root.indexOf(k) >= 0) setup[k] = fields[k]; else setup.generationConfig[k] = fields[k];
    });
    return { setup: setup };
  }
  function camel(name) { return String(name).replace(/_([a-z])/g, function (_, c) { return c.toUpperCase(); }); }
  function unknownFields(raw) {
    var re = /Unknown name\s+\\?["']?([A-Za-z_]+)\\?["']?\s+at\s+'([A-Za-z_.]+)'/g, m, out = [];
    var text = String(raw || '');
    while ((m = re.exec(text))) out.push({ field: camel(m[1]), at: m[2] });
    return out;
  }
  function adjustLayout(root, raw) {
    var next = (cleanRootFields(root) || ROOT_FIELDS_DEFAULT).slice(), changed = false;
    unknownFields(raw).forEach(function (u) {
      if (!MOVABLE_FIELDS[u.field]) return;
      var i = next.indexOf(u.field);
      if (/generation_?config$/i.test(u.at)) { if (i < 0) { next.push(u.field); changed = true; } }
      else if (/^setup$/i.test(u.at)) { if (i >= 0) { next.splice(i, 1); changed = true; } }
    });
    return changed ? next : null;
  }

  function b64encode(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function b64decode(str) {
    var bin = atob(String(str || ''));
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function toBytes(pcm) {
    if (!pcm) return null;
    if (pcm instanceof Uint8Array) return pcm;
    if (pcm instanceof ArrayBuffer) return new Uint8Array(pcm);
    if (ArrayBuffer.isView && ArrayBuffer.isView(pcm)) return new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
    return null;
  }
  function pcmRms(bytes) {
    var n = bytes.length >> 1;
    if (!n) return 0;
    var view = new DataView(bytes.buffer, bytes.byteOffset, n * 2), sum = 0, step = n > 512 ? 2 : 1, count = 0;
    for (var i = 0; i < n; i += step) { var v = view.getInt16(i * 2, true) / 32768; sum += v * v; count++; }
    return Math.sqrt(sum / Math.max(1, count));
  }
  function concatBytes(list, total) {
    var out = new Uint8Array(total), o = 0;
    for (var i = 0; i < list.length; i++) { out.set(list[i], o); o += list[i].length; }
    return out;
  }
  function parseMime(mime) {
    var m = String(mime || '').toLowerCase();
    var rate = OUT_RATE, r = m.match(/rate\s*=\s*(\d+)/);
    if (r) rate = Math.max(8000, Math.min(96000, parseInt(r[1], 10)));
    var pcm = !m || /audio\/(pcm|l16|raw)|codec=pcm/.test(m);
    return { pcm: pcm, rate: rate };
  }
  function floatRms(f) {
    var n = f.length, sum = 0, step = n > 2048 ? 2 : 1, c = 0;
    for (var i = 0; i < n; i += step) { sum += f[i] * f[i]; c++; }
    return c ? Math.sqrt(sum / c) : 0;
  }
  var HEADSET_ANDROID_RE = /(wired headset|bluetooth headset|usb audio|airpods?|\bbuds\b|earbuds?)/i;
  var HEADSET_GENERIC_RE = /(headset|headphone|earphone|earbud|airpods?|\bbuds\b|hands-?free|bluetooth|tai nghe)/i;
  var NOT_HEADSET_RE = /(earpiece|speakerphone)/i;
  function detectHeadset(devices) {
    var list = Array.isArray(devices) ? devices : [], hit = '';
    for (var i = 0; i < list.length && !hit; i++) {
      var d = list[i] || {}, label = String(d.label || '');
      if (!label || NOT_HEADSET_RE.test(label)) continue;
      var isDefault = d.deviceId === 'default' || /^default\b/i.test(label);
      if (d.kind === 'audiooutput' && isDefault && HEADSET_GENERIC_RE.test(label)) hit = label;
      else if (d.kind === 'audioinput' && (isDefault ? HEADSET_GENERIC_RE : HEADSET_ANDROID_RE).test(label)) hit = label;
    }
    return hit;
  }
  var ECHO_NORM_RE;
  try { ECHO_NORM_RE = new RegExp('[^\\p{L}\\p{N}]+', 'gu'); } catch (e) { ECHO_NORM_RE = /[\s.,!?;:'"()\-]+/g; }
  function echoNorm(s) { return String(s || '').toLowerCase().replace(ECHO_NORM_RE, ''); }
  function bigrams(s) { var out = {}, n = 0; for (var i = 0; i < s.length - 1; i++) { var g = s.slice(i, i + 2); out[g] = (out[g] || 0) + 1; n++; } return { map: out, n: n }; }
  function textSimilarity(a, b) {
    a = echoNorm(a); b = echoNorm(b);
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (a.length < 2 || b.length < 2) return 0;
    var x = bigrams(a), y = bigrams(b), inter = 0;
    Object.keys(x.map).forEach(function (g) { if (y.map[g]) inter += Math.min(x.map[g], y.map[g]); });
    return 2 * inter / (x.n + y.n);
  }
  var DENSE_SCRIPT_RE = /[\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF]/;
  var TOKEN_SPLIT_RE;
  try { TOKEN_SPLIT_RE = new RegExp('[^\\p{L}\\p{N}]+', 'u'); } catch (e) { TOKEN_SPLIT_RE = /[\s.,!?;:'"()\-]+/; }
  function tokensOf(text) {
    var out = [];
    String(text || '').toLowerCase().split(TOKEN_SPLIT_RE).forEach(function (w) {
      if (!w) return;
      if (DENSE_SCRIPT_RE.test(w)) { for (var i = 0; i < w.length; i++) out.push(w[i]); }
      else out.push(w);
    });
    return out;
  }
  function overlapRatio(outText, inText) {
    var o = tokensOf(outText), inp = tokensOf(inText);
    if (!o.length || !inp.length) return { ratio: 0, n: o.length };
    var set = {}, hit = 0;
    inp.forEach(function (w) { set[w] = 1; });
    o.forEach(function (w) { if (set[w]) hit++; });
    return { ratio: hit / o.length, n: o.length };
  }
  function pcm16ToFloat(bytes) {
    var n = bytes.length >> 1, out = new Float32Array(n), view = new DataView(bytes.buffer, bytes.byteOffset, n * 2);
    for (var i = 0; i < n; i++) out[i] = view.getInt16(i * 2, true) / 32768;
    return out;
  }
  function Resampler(fromRate, toRate) {
    this.ratio = fromRate / toRate;
    this.pos = 0;
  }
  Resampler.prototype.process = function (input) {
    var ratio = this.ratio, out = [], pos = this.pos, len = input.length;
    if (ratio <= 1.0001 && ratio >= 0.9999) {
      var direct = new Int16Array(len);
      for (var d = 0; d < len; d++) { var dv = Math.max(-1, Math.min(1, input[d])); direct[d] = dv < 0 ? dv * 32768 : dv * 32767; }
      return direct;
    }
    while (pos < len) {
      var a = Math.floor(pos), b = Math.min(len, Math.floor(pos + ratio)), sum = 0, n = 0;
      if (b <= a) b = Math.min(len, a + 1);
      for (var j = a; j < b; j++) { sum += input[j]; n++; }
      var v = n ? sum / n : 0;
      v = Math.max(-1, Math.min(1, v));
      out.push(v < 0 ? v * 32768 : v * 32767);
      pos += ratio;
    }
    this.pos = pos - len;
    return Int16Array.from(out);
  };

  function parseRetryDelayMs(text) {
    var s = String(text || '');
    var m = s.match(/retry(?:[ _-]?delay)?["':\s]*(?:in|after)?\s*([\d.]+)\s*(ms|s)\b/i) || s.match(/"retryDelay"\s*:\s*"([\d.]+)(s)"/i);
    if (!m) return 0;
    var v = parseFloat(m[1]);
    if (!isFinite(v)) return 0;
    return Math.min(300000, Math.round(m[2].toLowerCase() === 'ms' ? v : v * 1000));
  }
  function classifyError(code, text) {
    var raw = String(text || '') + ' ' + String(code || '');
    if (code === 429 || /RESOURCE_EXHAUSTED|quota|rate.?limit|too many requests|\b429\b/i.test(raw)) return 'quota';
    if (code === 401 || code === 403 || /API.?key not valid|API_KEY_INVALID|API key expired|PERMISSION_DENIED|UNAUTHENTICATED|\b40[13]\b|not authorized|permission/i.test(raw)) return 'auth';
    if (code === 404 || /NOT_FOUND|is not found|not supported for|\b404\b|model.*not (?:found|available|supported)|unknown model/i.test(raw)) return 'model';
    if (code === 400 || /INVALID_ARGUMENT|invalid argument|Invalid JSON|Unknown name|invalid value|\b400\b|FAILED_PRECONDITION/i.test(raw)) return 'bad_request';
    if (code === 'timeout') return 'timeout';
    return 'transient';
  }
  function quotaKind(raw) {
    raw = String(raw || '');
    if (/per.?day|PerDay|daily|\bRPD\b/i.test(raw)) return 'day';
    if (/concurrent|sessions?\b|too many (?:open|active)/i.test(raw)) return 'sessions';
    if (/token/i.test(raw)) return 'tpm';
    return 'minute';
  }
  function tx(key, vars) { return global.AppI18n.t(key, vars); }
  function friendlyError(kind, raw) {
    if (kind === 'quota') {
      var q = quotaKind(raw);
      if (q === 'day') return tx('tl.e_quota_day');
      if (q === 'sessions') return tx('tl.e_quota_sessions');
      if (q === 'tpm') return tx('tl.e_quota_tpm');
      return tx('tl.e_quota_min');
    }
    if (kind === 'auth') return tx('tl.e_auth');
    if (kind === 'model') return tx('tl.e_model');
    if (kind === 'bad_request') return tx('tl.e_bad_request');
    if (kind === 'timeout') return tx('tl.e_timeout');
    return tx('tl.e_lost');
  }
  function jitter(ms) { return Math.round(ms * (0.8 + Math.random() * 0.4)); }
  function backoffMs(attempt, base) { return jitter(Math.min(30000, base * Math.pow(2, Math.max(0, attempt)))); }
  function avg(a) { return a.length ? Math.round(a.reduce(function (x, y) { return x + y; }, 0) / a.length) : 0; }
  function pct(a, p) { if (!a.length) return 0; var s = a.slice().sort(function (x, y) { return x - y; }); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; }
  function pushBounded(arr, v, max) { arr.push(v); if (arr.length > (max || 300)) arr.shift(); }

  function KeyPool(clock) { this.clock = clock; this.keys = []; this.state = []; this.index = 0; }
  KeyPool.prototype.setKeys = function (keys) {
    var seen = {};
    this.keys = (keys || []).map(function (k) { return String(k || '').trim(); }).filter(function (k) { if (!k || seen[k]) return false; seen[k] = 1; return true; });
    this.state = this.keys.map(function () { return { cooldownUntil: 0, dead: false }; });
    this.index = 0;
  };
  KeyPool.prototype.alive = function () { return this.state.some(function (s) { return !s.dead; }); };
  KeyPool.prototype.pick = function () {
    var now = this.clock.now(), n = this.keys.length, i, s;
    for (var k = 0; k < n; k++) {
      i = (this.index + k) % n; s = this.state[i];
      if (!s.dead && s.cooldownUntil <= now) { this.index = i; return { index: i, key: this.keys[i], waitMs: 0 }; }
    }
    var best = -1;
    for (i = 0; i < n; i++) { s = this.state[i]; if (!s.dead && (best < 0 || s.cooldownUntil < this.state[best].cooldownUntil)) best = i; }
    if (best < 0) return null;
    return { index: best, key: this.keys[best], waitMs: Math.max(0, this.state[best].cooldownUntil - now) };
  };
  KeyPool.prototype.cool = function (i, ms) {
    var s = this.state[i]; if (!s) return;
    s.cooldownUntil = Math.max(s.cooldownUntil, this.clock.now() + ms);
    if (i === this.index && this.keys.length > 1) this.index = (i + 1) % this.keys.length;
  };
  KeyPool.prototype.kill = function (i) {
    var s = this.state[i]; if (!s) return;
    s.dead = true;
    if (i === this.index && this.keys.length > 1) this.index = (i + 1) % this.keys.length;
  };

  function Player(opts) {
    this.opts = opts || {};
    this.Ctx = this.opts.AudioContext || global.AudioContext || global.webkitAudioContext || null;
    this.ctx = null; this.gain = null; this.nextTime = 0; this.items = [];
    this.endByOwner = {}; this.volume = 1; this.muted = false; this.closed = false;
    this.stats = { scheduledMs: 0, chunks: 0, dropped: 0, underruns: 0 };
    this.blockedNotified = false;
  }
  Player.prototype.ensure = function () {
    if (this.ctx) return this.ctx;
    if (!this.Ctx || this.closed) return null;
    try { this.ctx = new this.Ctx({ latencyHint: 'interactive' }); } catch (e) { this.ctx = new this.Ctx(); }
    this.gain = this.ctx.createGain();
    this.gain.gain.value = this.muted ? 0 : this.volume;
    this.gain.connect(this.ctx.destination);
    return this.ctx;
  };
  Player.prototype.unlock = function () {
    var ctx = this.ensure();
    if (!ctx) return Promise.resolve(false);
    var p;
    try { p = ctx.resume ? ctx.resume() : null; } catch (e) { p = null; }
    try {
      var b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource();
      s.buffer = b; s.connect(ctx.destination); s.start(0);
    } catch (e) {}
    return Promise.resolve(p).then(function () { return ctx.state === 'running'; }, function () { return false; });
  };
  Player.prototype.outputLatencyMs = function () {
    var c = this.ctx;
    if (!c) return 0;
    var v = (Number(c.outputLatency) || 0) + (Number(c.baseLatency) || 0);
    return Math.max(0, Math.min(600, Math.round(v * 1000)));
  };
  Player.prototype.running = function () { return !!(this.ctx && this.ctx.state === 'running'); };
  Player.prototype.setVolume = function (v) {
    this.volume = Math.max(0, Math.min(1.5, Number(v) || 0));
    if (this.gain && !this.muted) this.gain.gain.value = this.volume;
  };
  Player.prototype.setMuted = function (m) {
    this.muted = !!m;
    if (this.gain) this.gain.gain.value = this.muted ? 0 : this.volume;
  };
  Player.prototype.enqueue = function (owner, floats, rate) {
    var ctx = this.ensure();
    if (!ctx || !floats || !floats.length) return false;
    if (ctx.state === 'suspended' && ctx.resume) { try { ctx.resume(); } catch (e) {} }
    var now = ctx.currentTime, dur = floats.length / rate;
    var base = (this.opts.leadMs || 200) / 1000, leadMax = Math.max(base, (this.opts.leadMaxMs || 700) / 1000);
    if (this.lead == null) this.lead = base;
    if (this.nextTime < now + 0.01) {
      var gap = now - this.nextTime;
      if (this.nextTime > 0 && gap < 0.6 && this.lastOwner === owner) {
        this.stats.underruns++;
        this.lead = Math.min(leadMax, this.lead + Math.max(0.04, Math.min(0.2, gap + 0.03)));
      } else if (this.lastOwner !== owner) {
        this.lead = Math.max(base, this.lead - 0.03);
      }
      this.nextTime = now + this.lead;
    }
    this.lastOwner = owner;
    if ((this.nextTime - now) * 1000 > (this.opts.maxAheadMs || 15000)) { this.stats.dropped++; return false; }
    var buf = ctx.createBuffer(1, floats.length, rate);
    if (buf.copyToChannel) buf.copyToChannel(floats, 0); else buf.getChannelData(0).set(floats);
    var src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.gain);
    var start = this.nextTime, self = this;
    var item = { src: src, owner: owner, start: start, end: start + dur };
    src.onended = function () { var i = self.items.indexOf(item); if (i >= 0) self.items.splice(i, 1); };
    src.start(start);
    this.items.push(item);
    this.nextTime = start + dur;
    this.endByOwner[owner] = this.nextTime;
    this.stats.scheduledMs += dur * 1000; this.stats.chunks++;
    return start;
  };
  Player.prototype.now = function () { return this.ctx ? this.ctx.currentTime : 0; };
  Player.prototype.msUntilIdle = function (owner) {
    if (!this.ctx) return 0;
    var end = owner == null ? this.nextTime : (this.endByOwner[owner] || 0);
    return Math.max(0, (end - this.ctx.currentTime) * 1000);
  };
  Player.prototype.busyFor = function (owner) { return this.msUntilIdle(owner) > 0; };
  Player.prototype.msSinceEnd = function (owner) {
    var end = this.endByOwner[owner];
    if (!this.ctx || !end) return Infinity;
    return Math.max(0, (this.ctx.currentTime - end) * 1000);
  };
  Player.prototype.leadMs = function () { return Math.round((this.lead == null ? (this.opts.leadMs || 200) / 1000 : this.lead) * 1000); };
  Player.prototype.flush = function (owner) {
    var keep = [];
    for (var i = 0; i < this.items.length; i++) {
      var it = this.items[i];
      if (owner == null || it.owner === owner) { try { it.src.onended = null; it.src.stop(); } catch (e) {} try { it.src.disconnect(); } catch (e) {} }
      else keep.push(it);
    }
    this.items = keep;
    if (owner == null) { this.nextTime = 0; this.endByOwner = {}; }
    else {
      delete this.endByOwner[owner];
      var last = 0;
      keep.forEach(function (x) { last = Math.max(last, x.end); });
      this.nextTime = last;
    }
  };
  Player.prototype.close = function () {
    this.closed = true;
    this.flush();
    var ctx = this.ctx;
    this.ctx = null; this.gain = null;
    if (ctx && ctx.close) { try { return Promise.resolve(ctx.close()).catch(function () {}); } catch (e) {} }
    return Promise.resolve();
  };

  var WORKLET_SRC = "class V13Cap extends AudioWorkletProcessor{constructor(){super();this.buf=new Float32Array(1024);this.n=0}process(inputs){var ch=inputs[0]&&inputs[0][0];if(ch){for(var i=0;i<ch.length;i++){this.buf[this.n++]=ch[i];if(this.n===this.buf.length){this.port.postMessage(this.buf.slice(0));this.n=0}}}return true}}registerProcessor('v13-capture',V13Cap);";

  function micErrorMessage(e) {
    var name = e && e.name || '';
    if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return tx('tl.e_mic_denied');
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return tx('tl.e_mic_missing');
    if (name === 'NotReadableError' || name === 'TrackStartError') return tx('tl.e_mic_busy');
    return tx('tl.e_mic_open');
  }

  function Interpreter(opts) {
    opts = opts || {};
    this.opts = opts;
    this.on = opts.on || {};
    this.clock = opts.clock || REALCLOCK;
    var cfg = opts.config || {};
    this.models = modelCandidates(opts.model || cfg.model, cfg.models);
    this.model = this.models[0] || modelName(opts.model || cfg.model);
    this.modelReported = false;
    this.tuning = clampTuning(Object.assign({}, cfg.tuning || {}, opts.tuning || {}));
    var support = global.AppI18n && global.AppI18n.support && global.AppI18n.support();
    this.langA = normLang(opts.langA || cfg.lang_a || (support !== 'en' && support) || 'vi');
    this.langB = normLang(opts.langB || cfg.lang_b || 'en');
    if (!this.langA || !this.langB) throw new Error(tx('tl.e_unsupported_lang'));
    if (this.langA === this.langB) throw new Error(tx('tl.e_same_lang'));
    this.mode = normMode(opts.mode || cfg.mode);
    this.rootFields = cleanRootFields(opts.rootFields) || this._loadLayout() || ROOT_FIELDS_DEFAULT.slice();
    this.layoutTries = 0;
    this.saveHistory = cfg.save_history !== false && opts.saveHistory !== false;
    this.keyPool = new KeyPool(this.clock);
    this.player = new Player({ AudioContext: opts.AudioContext, maxAheadMs: this.tuning.maxAheadMs, leadMs: this.tuning.playLeadMs, leadMaxMs: this.tuning.playLeadMaxMs });
    this.state = 'idle';
    this.gen = 0; this.socks = {}; this.allSocks = []; this.connecting = null;
    this.closedByUser = false; this.paused = false; this.standby = false;
    this.reconnects = 0; this.reconnectTimer = null; this.rotateTimer = null; this.pauseTimer = null; this.idleTimer = null; this.floorTimer = null;
    this.sendBuf = []; this.sendBufBytes = 0; this.backlog = []; this.backlogBytes = 0; this.backlogLead = 0; this.backlogSpeech = false; this.preroll = []; this.prerollBytes = 0;
    this.vad = { speaking: false, loudMs: 0, silenceMs: 0, noise: 0.003, gated: true, lastSentAt: 0, lastLevelAt: 0, lastSpeechAt: 0, onsetAt: 0, tailLeftMs: 0, speechAvg: 0 };
    this.segs = []; this.byId = {}; this.nextSeq = 0; this.floor = null; this.held = [];
    this.sessionId = 'v13-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    this.savedSeqs = {}; this.savedTotal = 0; this.saveChain = Promise.resolve(); this.autosave = null; this.autosaveBusy = false;
    this.mic = null; this.resampler = null;
    this.startedAt = 0; this.lastError = '';
    this.stats = {
      socketsOpened: 0, setupFailures: 0, reconnects: 0, rotations: 0, quotaEvents: 0, conflicts: 0, heldChunks: 0, droppedHeldMs: 0,
      outOfPair: 0, inputAudioMs: 0, gatedMs: 0, sentMs: { A: 0, B: 0 }, outputAudioMs: 0, latency: [], tokens: 0,
      byDirection: {}, finals: 0, standbyCount: 0, echoGuardMs: 0, silentOutMs: 0, echoSuppressed: 0, resolvedConflicts: 0,
      echoPassMs: 0, bargeIns: 0, skips: 0, modelFallbacks: 0
    };
    this.diag = []; this.diagStart = 0; this.lastOverlapAt = -Infinity;
    this.echoGuardUntil = 0;
    this.echo = { active: false, pass: false, passStart: 0, quietMs: 0, loudMs: 0, ref: 0, learnUntil: 0, hardUntil: 0, lastPlayAt: 0, ring: [], ringBytes: 0 };
    this.output = { mode: 'auto', effective: 'speaker', detected: '', checked: false };
    this.ecMode = '';
    this.deviceListener = null;
    this.setOutputMode(opts.outputMode || (opts.headphones ? 'headphones' : 'auto'));
  }

  Interpreter.prototype.emit = function (name) {
    var args = [].slice.call(arguments, 1);
    var fn = this.on[name];
    if (fn) try { fn.apply(null, args); } catch (e) { if (global.console && console.error) console.error('[LiveVoiceInterpreter]', e); }
  };
  Interpreter.prototype.now = function () { return this.clock.now(); };
  Interpreter.prototype._specs = function () {
    if (this.mode === 'a2b') return [{ role: 'B', target: this.langB }];
    if (this.mode === 'b2a') return [{ role: 'A', target: this.langA }];
    return [{ role: 'A', target: this.langA }, { role: 'B', target: this.langB }];
  };
  Interpreter.prototype.sessionsPlanned = function () { return this._specs().length; };
  Interpreter.prototype._sourceFor = function (role) { return role === 'A' ? this.langB : this.langA; };
  Interpreter.prototype._targetFor = function (role) { return role === 'A' ? this.langA : this.langB; };
  Interpreter.prototype._setState = function (s, extra) {
    this.state = s;
    this.emit('status', s, extra || {});
  };
  Interpreter.prototype._sessionStatus = function (role, state, extra) {
    this.emit('session', Object.assign({ role: role, target: this._targetFor(role), state: state }, extra || {}));
  };
  Interpreter.prototype.unlockAudio = function () { return this.player.unlock(); };
  Interpreter.prototype.setVolume = function (v) { this.player.setVolume(v); };
  Interpreter.prototype.setMuted = function (m) { this.player.setMuted(m); if (m) { this.player.flush(); this._resetEcho(); } };
  Interpreter.prototype.setSilenceGate = function (on) {
    on = !!on;
    if (this.tuning.silenceGate === on) return;
    this.tuning.silenceGate = on;
    var v = this.vad;
    v.gated = on ? !(v.speaking || v.tailLeftMs > 0) : false;
    this.preroll = []; this.prerollBytes = 0;
    this._log('-', 'silence-gate', { on: on });
  };
  Interpreter.prototype.setHeadphones = function (on) { this.setOutputMode(on ? 'headphones' : 'speaker'); };
  Interpreter.prototype.setOutputMode = function (mode) {
    mode = mode === 'speaker' || mode === 'headphones' ? mode : 'auto';
    this.output.mode = mode;
    this._applyOutput();
    if (mode === 'auto' && this.mic) this._detectOutput();
  };
  Interpreter.prototype.outputState = function () {
    return { mode: this.output.mode, effective: this.output.effective, device: this.output.detected, checked: this.output.checked, echoCancellation: this.ecMode };
  };
  Interpreter.prototype._applyOutput = function () {
    var o = this.output;
    var eff = o.mode === 'auto' ? (o.detected ? 'headphones' : 'speaker') : o.mode;
    var changed = eff !== o.effective;
    o.effective = eff;
    this.tuning.echoGuard = eff !== 'headphones';
    if (!this.tuning.echoGuard) this._resetEcho();
    this.emit('output', this.outputState());
    if (changed) this._log('-', 'output', { mode: o.mode, eff: eff, dev: String(o.detected || '').slice(0, 40) });
  };
  Interpreter.prototype._resetEcho = function () {
    var e = this.echo;
    this.echoGuardUntil = 0; e.hardUntil = 0; e.active = false; e.pass = false; e.loudMs = 0; e.quietMs = 0; e.ring = []; e.ringBytes = 0;
  };
  Interpreter.prototype._detectOutput = async function () {
    var nav = this.opts.navigator || global.navigator;
    if (!nav || !nav.mediaDevices || !nav.mediaDevices.enumerateDevices) { this.output.checked = true; this._applyOutput(); return; }
    var self = this;
    try { this.output.detected = detectHeadset(await nav.mediaDevices.enumerateDevices()); } catch (e) { this.output.detected = ''; }
    this.output.checked = true;
    this._applyOutput();
    if (!this.deviceListener && nav.mediaDevices.addEventListener) {
      this.deviceListener = function () { if (!self.closedByUser) self._detectOutput(); };
      try { nav.mediaDevices.addEventListener('devicechange', this.deviceListener); } catch (e) { this.deviceListener = null; }
    }
  };
  Interpreter.prototype._stopDeviceWatch = function () {
    var nav = this.opts.navigator || global.navigator, fn = this.deviceListener;
    this.deviceListener = null;
    if (fn && nav && nav.mediaDevices && nav.mediaDevices.removeEventListener) { try { nav.mediaDevices.removeEventListener('devicechange', fn); } catch (e) {} }
  };
  Interpreter.prototype._echoGate = function (level, now, ms, thr) {
    var e = this.echo, t = this.tuning, v = this.vad, playing = this.player.msUntilIdle();
    if (playing > 0) {
      if (!e.active) {
        e.active = true; e.loudMs = 0; e.quietMs = 0; e.ring = []; e.ringBytes = 0;
        e.learnUntil = now + (e.ref ? 120 : 250);
        e.pass = !!v.lastSpeechAt && now - v.lastSpeechAt <= t.vadHangMs + 100;
        e.passStart = now;
        this._log('-', e.pass ? 'echo-pass' : 'echo-gate', { ref: Math.round(e.ref * 10000) / 10000 });
      }
      e.lastPlayAt = now;
      e.hardUntil = now + playing + this.player.outputLatencyMs() + t.echoTailMs;
      this.echoGuardUntil = e.hardUntil;
    } else if (!e.active) return '';
    else if (now >= e.hardUntil) {
      e.active = false; e.pass = false; e.loudMs = 0; e.ring = []; e.ringBytes = 0;
      this._log('-', 'echo-open', { ref: Math.round(e.ref * 10000) / 10000 });
      return '';
    }
    if (e.pass) {
      var passThr = Math.max(thr, e.ref * 1.5, v.speechAvg * 0.3);
      if (level > passThr) e.quietMs = 0; else e.quietMs += ms;
      if (e.quietMs < t.vadHangMs && now - e.passStart < t.echoPassMaxMs) { this.stats.echoPassMs += ms; return ''; }
      e.pass = false; e.loudMs = 0; e.learnUntil = now + (e.ref ? 120 : 250);
      this._log('-', 'echo-gate', { after: Math.round(now - e.passStart) });
    }
    var learning = now < e.learnUntil, bar = Math.max(thr, e.ref) * t.echoReleaseRatio;
    if (!learning && level > bar) {
      e.loudMs += ms;
      if (e.loudMs >= t.bargeInMs) {
        e.pass = true; e.passStart = now; e.quietMs = 0;
        this.stats.bargeIns++;
        this._log('-', 'barge-in', { lvl: Math.round(level * 10000) / 10000, ref: Math.round(e.ref * 10000) / 10000 });
        return 'barge';
      }
    } else {
      e.loudMs = 0;
      var k = learning ? 0.3 : (level > e.ref ? 0.15 : 0.03);
      e.ref = e.ref ? e.ref * (1 - k) + level * k : level;
    }
    return 'gate';
  };
  Interpreter.prototype.echoGated = function () {
    var e = this.echo;
    return !!(this.tuning.echoGuard && !this.player.muted && e.active && !e.pass && (this.player.msUntilIdle() > 0 || this.now() < e.hardUntil));
  };
  Interpreter.prototype._echoKeep = function (bytes, now) {
    var e = this.echo, cap = (this.tuning.bargeInMs + 250) * IN_BYTES_PER_MS;
    e.ring.push({ b: bytes.slice ? bytes.slice(0) : bytes, at: now }); e.ringBytes += bytes.length;
    while (e.ringBytes > cap && e.ring.length > 1) e.ringBytes -= e.ring.shift().b.length;
  };
  Interpreter.prototype._echoBarge = function (now) {
    var e = this.echo, ring = e.ring, v = this.vad;
    e.ring = []; e.ringBytes = 0;
    v.loudMs = Math.max(v.loudMs, e.loudMs);
    if (this.tuning.silenceGate) {
      this.preroll = ring; this.prerollBytes = 0;
      for (var i = 0; i < ring.length; i++) this.prerollBytes += ring[i].b.length;
      return;
    }
    for (var j = 0; j < ring.length; j++) this._forward(ring[j].b, ring[j].at);
  };
  Interpreter.prototype.isPlaying = function () { return this.player.msUntilIdle() > 0 || this.held.length > 0; };
  Interpreter.prototype.skipPlayback = function () {
    var self = this, had = this.isPlaying();
    this.segs.forEach(function (s) {
      if (s.state === 'translating' || s.held || (s.graceQueue && s.graceQueue.length)) s.skipAudio = true;
      s.graceQueue = []; s.graceMs = 0;
    });
    this.player.flush();
    var held = this.held; this.held = [];
    held.forEach(function (s) { s.holdQueue = []; s.holdMs = 0; s.held = false; self._emitSeg(s); });
    this.floor = null;
    if (this.floorTimer) { this.clock.clearTimeout(this.floorTimer); this.floorTimer = null; }
    var now = this.now(), e = this.echo;
    if (e.active) { e.pass = false; e.loudMs = 0; e.hardUntil = now + this.player.outputLatencyMs() + 150; this.echoGuardUntil = e.hardUntil; }
    this.stats.skips++;
    this._log('-', 'skip', { had: had });
    return had;
  };
  Interpreter.prototype._reportModel = function (ok, status, raw) {
    try { var m = global.AppWebView && global.AppWebView.models; if (m && m.report) m.report(this.model, !!ok, status || (ok ? 200 : 0), 'live_translate', String(raw || '').slice(0, 200)); } catch (e) {}
  };
  Interpreter.prototype._nextModel = function (raw) {
    var failed = this.model, i = this.models.indexOf(failed), next = this.models[i + 1];
    this._reportModel(false, 404, raw);
    if (!next) return false;
    this.model = next; this.modelReported = false;
    this.stats.modelFallbacks++;
    this._log('-', 'model-fallback', { from: failed, to: next });
    this.emit('model', { model: next, previous: failed, reason: 'unavailable' });
    this.emit('diagnostic', { stage: 'model_fallback', from: failed, to: next });
    return true;
  };

  Interpreter.prototype._loadLayout = function () {
    try {
      var st = this.opts.storage || global.localStorage;
      return st ? cleanRootFields(JSON.parse(st.getItem(LAYOUT_STORE) || 'null')) : null;
    } catch (e) { return null; }
  };
  Interpreter.prototype._saveLayout = function () {
    try {
      var st = this.opts.storage || global.localStorage;
      if (st) st.setItem(LAYOUT_STORE, JSON.stringify(this.rootFields));
    } catch (e) {}
  };
  Interpreter.prototype._preflight = function () {
    if (this.state !== 'idle') throw new Error(tx('tl.e_started'));
    this.keyPool.setKeys(this.opts.getKeys ? this.opts.getKeys() : []);
    if (!this.keyPool.keys.length) throw new Error(tx('tl.no_key'));
    var active = global.__V13_INTERPRETER_ACTIVE__;
    if (active && active !== this && active.state !== 'ended' && active.state !== 'idle') throw new Error(tx('tl.e_other_running'));
    if (global.__V12_TRANSLATOR_ACTIVE__) throw new Error(tx('tl.e_captions_running'));
  };

  Interpreter.prototype.start = async function () {
    this._preflight();
    global.__V13_INTERPRETER_ACTIVE__ = this;
    this.closedByUser = false;
    this._setState('starting');
    var unlocked = this.player.unlock();
    try {
      await this.openMic();
    } catch (e) {
      this._setState('idle');
      if (global.__V13_INTERPRETER_ACTIVE__ === this) global.__V13_INTERPRETER_ACTIVE__ = null;
      await this._closeMic();
      await this.player.close();
      throw e;
    }
    var ok = await unlocked;
    if (!ok && !this.player.running()) this.emit('audio', { blocked: true });
    try {
      this._setState('connecting');
      await this._connectPair('start');
    } catch (e) {
      await this.stop();
      this.state = 'idle';
      if (global.__V13_INTERPRETER_ACTIVE__ === this) global.__V13_INTERPRETER_ACTIVE__ = null;
      throw e;
    }
    this.startedAt = this.now();
    this._armIdle();
  };
  Interpreter.prototype.startWithoutMic = async function () {
    this._preflight();
    global.__V13_INTERPRETER_ACTIVE__ = this;
    this.closedByUser = false;
    this._setState('connecting');
    try { await this._connectPair('start'); }
    catch (e) { this.state = 'idle'; if (global.__V13_INTERPRETER_ACTIVE__ === this) global.__V13_INTERPRETER_ACTIVE__ = null; throw e; }
    this.startedAt = this.now();
    this._armIdle();
  };

  Interpreter.prototype._connectPair = function (reason) {
    var self = this;
    if (this.connecting) return this.connecting;
    var run = (async function () {
      var tried = {}, lastErr = null, n = Math.max(1, self.keyPool.keys.length);
      for (var attempt = 0; attempt < n; attempt++) {
        if (self.closedByUser) return null;
        var pick = self.keyPool.pick();
        if (!pick || tried[pick.index]) break;
        tried[pick.index] = 1;
        for (;;) {
          if (pick.waitMs > 0) {
            await new Promise(function (r) { self.clock.setTimeout(r, pick.waitMs); });
            pick.waitMs = 0;
            if (self.closedByUser) return null;
          }
          var gen = ++self.gen, specs = self._specs();
          specs.forEach(function (sp) { self._sessionStatus(sp.role, 'connecting'); });
          var results = await Promise.all(specs.map(function (sp) {
            return self._openSession(sp.role, sp.target, pick.index, gen).then(function (s) { return { ok: true, sock: s }; }, function (e) { return { ok: false, err: e, role: sp.role }; });
          }));
          var good = results.filter(function (r) { return r.ok; }).map(function (r) { return r.sock; });
          var bad = results.filter(function (r) { return !r.ok; });
          if (self.closedByUser || gen !== self.gen) { good.forEach(function (s) { self._closeSock(s, 1000, 'stopped'); }); return null; }
          if (!bad.length) { self._activate(good, reason); return good; }
          good.forEach(function (s) { self._closeSock(s, 1000, 'partner failed'); self._sessionStatus(s.role, 'closed', { reason: 'Phiên còn lại lỗi nên đóng để tránh phiên mồ côi' }); });
          bad.forEach(function (r) { self._sessionStatus(r.role, 'failed', { error: r.err && r.err.message }); });
          var layout = null;
          for (var b = 0; b < bad.length && !layout; b++) if (bad[b].err && bad[b].err.kind === 'bad_request') layout = adjustLayout(self.rootFields, bad[b].err.raw);
          if (layout && self.layoutTries < 4) {
            self.layoutTries++;
            self.rootFields = layout;
            self.emit('diagnostic', { stage: 'setup_layout_adjusted', rootFields: layout.slice() });
            continue;
          }
          var modelErr = null;
          for (var b2 = 0; b2 < bad.length && !modelErr; b2++) if (bad[b2].err && bad[b2].err.kind === 'model') modelErr = bad[b2].err;
          if (modelErr && self._nextModel(modelErr.raw)) continue;
          break;
        }
        var rank = { model: 5, bad_request: 4, auth: 3, quota: 2, timeout: 1, transient: 0 };
        bad.sort(function (x, y) { return (rank[y.err && y.err.kind] || 0) - (rank[x.err && x.err.kind] || 0); });
        lastErr = bad[0].err;
        self.stats.setupFailures++;
        var kind = lastErr && lastErr.kind;
        if (kind === 'quota') { self.stats.quotaEvents++; self.keyPool.cool(pick.index, lastErr.retryMs || 60000); }
        else if (kind === 'auth') self.keyPool.kill(pick.index);
        else break;
        if (self.keyPool.keys.length < 2) break;
      }
      throw lastErr || Object.assign(new Error(tx('tl.e_connect')), { kind: 'transient' });
    })();
    this.connecting = run;
    var clear = function () { if (self.connecting === run) self.connecting = null; };
    run.then(clear, clear);
    return run;
  };

  Interpreter.prototype._openSession = function (role, target, keyIndex, gen) {
    var self = this, clock = this.clock, WS = this.opts.WebSocket || global.WebSocket, model = this.model;
    var sock = { role: role, target: target, keyIndex: keyIndex, gen: gen, ws: null, ready: false, retiring: false, closed: false,
      openedAt: 0, readyAt: 0, inbound: Promise.resolve(), inBuf: '', inBufAt: 0, lastInAt: 0, seg: null, segTimer: null,
      lastOutAt: 0, detected: '', carry: null, lastError: '', sentMs: 0 };
    return new Promise(function (resolve, reject) {
      var settled = false, timer = null, ws;
      function fail(message, kind, retryMs) {
        if (settled) return;
        settled = true;
        if (timer) clock.clearTimeout(timer);
        var err = new Error(friendlyError(kind, message));
        err.kind = kind; err.raw = String(message || ''); err.retryMs = retryMs || 0; err.role = role;
        sock.closed = true;
        try { if (ws && ws.readyState <= 1) ws.close(1000, 'setup failed'); } catch (e) {}
        self._detach(sock);
        reject(err);
      }
      try {
        ws = new WS(WS_URL + '?key=' + encodeURIComponent(self.keyPool.keys[keyIndex]));
        ws.binaryType = 'arraybuffer';
        sock.ws = ws;
        self.allSocks.push(sock);
        self.stats.socketsOpened++;
      } catch (e) {
        fail(tx('tl.e_socket', { msg: e && e.message || e }), 'transient');
        return;
      }
      timer = clock.setTimeout(function () { fail('setupComplete timeout', 'timeout'); }, self.tuning.setupTimeoutMs);
      ws.onopen = function () {
        sock.openedAt = clock.now();
        try { ws.send(JSON.stringify(buildSetup(model, target, self.rootFields))); self._log(role, 'setup', { target: target, root: self.rootFields.join(',') }); }
        catch (e) { fail(tx('tl.e_setup', { msg: e && e.message || e }), 'transient'); }
      };
      ws.onmessage = function (ev) {
        sock.inbound = sock.inbound.then(function () { return decodeFrame(ev && ev.data); }).then(function (text) {
          if (!text || sock.closed && !sock.ready) return;
          var msg;
          try { msg = JSON.parse(text); } catch (e) { self.emit('diagnostic', { stage: 'non_json_frame', role: role }); return; }
          if (!msg || typeof msg !== 'object') return;
          if (msg.setupComplete || msg.setup_complete) {
            if (settled) return;
            settled = true; clock.clearTimeout(timer);
            sock.ready = true; sock.readyAt = clock.now();
            self._log(role, 'ready', { ms: sock.readyAt - sock.openedAt });
            resolve(sock);
            return;
          }
          if (msg.error) {
            var detail = msg.error.message || msg.error.status || JSON.stringify(msg.error);
            sock.lastError = String(detail);
            var kind = classifyError(msg.error.code || 0, detail + ' ' + (msg.error.status || ''));
            if (!settled) { fail(detail, kind, parseRetryDelayMs(JSON.stringify(msg.error))); return; }
            self.emit('diagnostic', { stage: 'server_error', role: role, kind: kind });
            return;
          }
          if (!settled) return;
          self._onMessage(sock, msg);
        }).catch(function (e) { self.emit('diagnostic', { stage: 'handler_error', role: role, error: String(e && e.message || e) }); });
      };
      ws.onerror = function () { sock.lastError = sock.lastError || 'WebSocket error'; };
      ws.onclose = function (ev) {
        ev = ev || {};
        var reason = String(ev.reason || '') + (sock.lastError ? ' ' + sock.lastError : '');
        var wasReady = sock.ready;
        sock.closed = true;
        self._log(role, 'ws-close', { code: ev.code || 0, reason: collapse(reason).slice(0, 200) });
        if (!settled) {
          var code = ev.code === 1008 && /not found|NOT_FOUND|model/i.test(reason) ? 404 : 0;
          fail(tx('tl.e_closed_early', { code: ev.code || '?', reason: reason }), classifyError(code, reason || ('close ' + ev.code)), parseRetryDelayMs(reason));
          return;
        }
        self._detach(sock);
        if (wasReady) self._onSockClosed(sock, ev.code, reason);
      };
    });
  };
  function decodeFrame(raw) {
    if (typeof raw === 'string') return raw;
    if (raw instanceof ArrayBuffer) return new TextDecoder('utf-8').decode(new Uint8Array(raw));
    if (raw && ArrayBuffer.isView && ArrayBuffer.isView(raw)) return new TextDecoder('utf-8').decode(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength));
    if (raw && typeof raw.text === 'function') return raw.text();
    return '';
  }
  Interpreter.prototype._detach = function (sock) {
    var i = this.allSocks.indexOf(sock);
    if (i >= 0) this.allSocks.splice(i, 1);
    if (sock.segTimer) { this.clock.clearTimeout(sock.segTimer); sock.segTimer = null; }
  };
  Interpreter.prototype._closeSock = function (sock, code, reason) {
    if (!sock) return;
    sock.retiring = true;
    try { if (sock.ws && sock.ws.readyState <= 1) sock.ws.close(code || 1000, reason || 'close'); } catch (e) {}
  };
  Interpreter.prototype._current = function () {
    var out = [], s = this.socks;
    if (s.A) out.push(s.A);
    if (s.B) out.push(s.B);
    return out;
  };
  Interpreter.prototype._activate = function (socks, reason) {
    var self = this, old = this._current();
    if (this.layoutTries) this._saveLayout();
    if (!this.modelReported) { this.modelReported = true; this._reportModel(true, 200); this.emit('model', { model: this.model, reason: 'ready' }); }
    this.socks = {};
    socks.forEach(function (s) { self.socks[s.role] = s; self._sessionStatus(s.role, 'ready', { setupMs: s.readyAt - s.openedAt }); });
    old.forEach(function (s) { if (socks.indexOf(s) < 0) self._retire(s, 'rotate'); });
    this.reconnects = 0;
    this.standby = false;
    if (!this.paused) this._setState('live', { sessions: socks.length, reason: reason });
    this.emit('connection', { state: 'live', sessions: socks.length, planned: this.sessionsPlanned() });
    if (this.rotateTimer) { this.clock.clearTimeout(this.rotateTimer); this.rotateTimer = null; }
    if (this.tuning.rotateMs > 0) this.rotateTimer = this.clock.setTimeout(function () { self.rotateTimer = null; self._rotate('time'); }, this.tuning.rotateMs);
    this._flushBacklog();
  };
  Interpreter.prototype._retire = function (sock, why) {
    var self = this;
    if (!sock || sock.retiring) return;
    sock.retiring = true;
    this.clock.setTimeout(function () {
      if (sock.seg) self._closeSeg(sock, 'retire');
      try { if (sock.ws && sock.ws.readyState <= 1) sock.ws.close(1000, why || 'retire'); } catch (e) {}
    }, this.tuning.retireGraceMs);
  };
  Interpreter.prototype._isCurrent = function (sock) { return this.socks[sock.role] === sock; };
  Interpreter.prototype._onSockClosed = function (sock, code, reason) {
    if (sock.seg) this._closeSeg(sock, 'closed');
    if (this.closedByUser || sock.retiring || !this._isCurrent(sock)) return;
    var kind = classifyError(0, reason);
    this._pairLost(kind, reason || ('close ' + code), parseRetryDelayMs(reason), sock.role);
  };
  Interpreter.prototype._pairLost = function (kind, reason, retryMs, role) {
    var self = this, cur = this._current();
    this.socks = {};
    if (this.rotateTimer) { this.clock.clearTimeout(this.rotateTimer); this.rotateTimer = null; }
    cur.forEach(function (s) {
      self._sessionStatus(s.role, s.role === role ? 'lost' : 'closed', s.role === role ? { error: collapse(reason).slice(0, 160) } : { reason: 'Đóng cùng cặp để khôi phục đồng bộ' });
      if (s.role !== role) self._retire(s, 'partner lost');
    });
    this.emit('connection', { state: 'lost', role: role, kind: kind });
    if (kind === 'model' && this._nextModel(reason)) { this._scheduleReconnect(0); return; }
    if (kind === 'model' || kind === 'bad_request') { this._fatal(new Error(friendlyError(kind, reason))); return; }
    if (kind === 'auth') {
      if (cur[0]) this.keyPool.kill(cur[0].keyIndex);
      if (!this.keyPool.alive()) { this._fatal(new Error(friendlyError('auth', reason))); return; }
    }
    if (kind === 'quota') {
      this.stats.quotaEvents++;
      if (cur[0]) this.keyPool.cool(cur[0].keyIndex, retryMs || 60000);
      this.emit('quota', { kind: quotaKind(reason), retryMs: retryMs || 60000, message: friendlyError('quota', reason) });
    }
    if (this.paused) { this.standby = true; return; }
    if (this.now() - this.vad.lastSpeechAt > this.tuning.standbyAfterMs && kind !== 'quota') { this._enterStandby('lost'); return; }
    this._scheduleReconnect(kind === 'quota' ? Math.max(retryMs || 0, this._pickWait()) : null);
  };
  Interpreter.prototype._pickWait = function () {
    var p = this.keyPool.pick();
    return p ? p.waitMs : 60000;
  };
  Interpreter.prototype._enterStandby = function (why) {
    var self = this;
    this.standby = true;
    this.stats.standbyCount++;
    this._current().forEach(function (s) { self._retire(s, 'standby'); });
    this.socks = {};
    this._specs().forEach(function (sp) { self._sessionStatus(sp.role, 'standby'); });
    this._setState('standby', { reason: why });
    this.emit('connection', { state: 'standby' });
  };
  Interpreter.prototype._wake = function () {
    var self = this;
    if (!this.standby || this.connecting || this.closedByUser || this.paused || this.reconnectTimer) return;
    this.standby = false;
    this._setState('connecting', { reason: 'wake' });
    this._connectPair('wake').catch(function (e) { self._handleConnectError(e); });
  };
  Interpreter.prototype._scheduleReconnect = function (delay) {
    var self = this;
    if (this.closedByUser || this.reconnectTimer || this.connecting) return;
    if (this.reconnects >= this.tuning.maxReconnects) {
      this._fatal(new Error(tx('tl.e_reconnects', { n: this.tuning.maxReconnects })));
      return;
    }
    var n = this.reconnects++;
    this.stats.reconnects++;
    var wait = delay != null ? delay : backoffMs(n, this.tuning.reconnectBaseMs);
    this._setState('reconnecting', { attempt: n + 1, delayMs: wait });
    this.emit('connection', { state: 'reconnecting', attempt: n + 1, delayMs: wait });
    this.reconnectTimer = this.clock.setTimeout(function () {
      self.reconnectTimer = null;
      if (self.closedByUser) return;
      self._connectPair('reconnect').catch(function (e) { self._handleConnectError(e); });
    }, Math.max(0, wait));
  };
  Interpreter.prototype._handleConnectError = function (e) {
    if (this.closedByUser) return;
    var kind = e && e.kind;
    if (kind === 'model' || kind === 'bad_request' || (kind === 'auth' && !this.keyPool.alive())) { this._fatal(e); return; }
    if (kind === 'quota') this.emit('quota', { kind: quotaKind(e.raw), retryMs: e.retryMs || 60000, message: e.message });
    this._scheduleReconnect(kind === 'quota' ? Math.max(e.retryMs || 0, this._pickWait()) : null);
  };
  Interpreter.prototype._fatal = function (err) {
    var self = this;
    this.lastError = err.message;
    if (this.reconnectTimer) { this.clock.clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    this._current().forEach(function (s) { self._closeSock(s, 1000, 'fatal'); });
    this.socks = {};
    this._setState('failed', { error: err.message });
    this.emit('connection', { state: 'failed' });
    this.emit('error', err);
    this.emit('fatal', err);
  };
  Interpreter.prototype._rotate = function (why) {
    var self = this;
    if (this.closedByUser || this.connecting || this.paused || this.standby || !this._current().length) return;
    this.emit('diagnostic', { stage: 'rotate', reason: why });
    this._connectPair('rotate').then(function (r) { if (r) self.stats.rotations++; }, function (e) {
      if (self.closedByUser) return;
      if (e && e.kind === 'quota' && self._current().length) {
        var cur = self._current();
        self.socks = {};
        cur.forEach(function (s) { self._retire(s, 'rotate-fallback'); });
        self.stats.rotations++;
        self._scheduleReconnect(self.tuning.retireGraceMs + 500);
        return;
      }
      self._handleConnectError(e);
    });
  };

  Interpreter.prototype._log = function (role, kind, info) {
    var max = this.tuning.diagEntries;
    if (!(max > 0)) return;
    var now = this.now();
    if (!this.diagStart) this.diagStart = now;
    var e = { t: now - this.diagStart, r: role || '-', k: kind };
    if (info) Object.keys(info).forEach(function (k) { e[k] = info[k]; });
    this.diag.push(e);
    if (this.diag.length > max) this.diag.splice(0, this.diag.length - max);
  };
  Interpreter.prototype.diagnostics = function () {
    return { engine: 'LiveVoiceInterpreter', model: this.model, mode: this.mode, langA: this.langA, langB: this.langB,
      rootFields: this.rootFields.slice(), userAgent: global.navigator && navigator.userAgent || '',
      sessions: this._specs().map(function (sp) { return { role: sp.role, target: sp.target }; }),
      stats: this.publicStats(), events: this.diag.slice() };
  };
  Interpreter.prototype._onMessage = function (sock, msg) {
    if (this.closedByUser && this.state === 'ended') return;
    var scx = msg.serverContent || msg.server_content;
    if (scx) {
      var flags = [];
      ['turnComplete', 'generationComplete', 'interrupted', 'waitingForInput'].forEach(function (k) { if (scx[k]) flags.push(k); });
      if (flags.length) this._log(sock.role, 'flags', { f: flags.join(',') });
    }
    if (msg.goAway || msg.go_away) this._log(sock.role, 'goAway');
    if (msg.goAway || msg.go_away) {
      this.emit('diagnostic', { stage: 'go_away', role: sock.role, timeLeft: (msg.goAway || msg.go_away).timeLeft || '' });
      if (this._isCurrent(sock)) this._rotate('goAway');
    }
    var u = msg.usageMetadata || msg.usage_metadata;
    if (u && typeof u.totalTokenCount === 'number') this.stats.tokens += u.totalTokenCount;
    var sc = msg.serverContent || msg.server_content;
    if (!sc) return;
    var it = sc.inputTranscription || sc.input_transcription;
    if (it && it.text != null) this._onInputText(sock, String(it.text), it.languageCode || it.language_code || '');
    var ot = sc.outputTranscription || sc.output_transcription;
    if (ot && ot.text != null && String(ot.text)) this._onOutputText(sock, String(ot.text));
    var turn = sc.modelTurn || sc.model_turn;
    var parts = turn && turn.parts || [];
    for (var i = 0; i < parts.length; i++) {
      var d = parts[i] && (parts[i].inlineData || parts[i].inline_data);
      if (d && d.data) this._onAudio(sock, d.data, d.mimeType || d.mime_type || '');
      else if (parts[i] && parts[i].text && !ot) this._onOutputText(sock, String(parts[i].text));
    }
    if (sc.interrupted) this.emit('diagnostic', { stage: 'interrupted', role: sock.role });
    if (sc.turnComplete || sc.turn_complete) { if (sock.seg) this._closeSeg(sock, 'turnComplete'); }
  };
  Interpreter.prototype._onInputText = function (sock, text, code) {
    var now = this.now();
    this._log(sock.role, 'in', { x: String(text).slice(0, 80), l: code || '' });
    if (code) {
      var n = normLang(code) || String(code);
      sock.detected = n; sock.detectedAt = now;
    }
    if (sock.seg) {
      sock.seg.source = mergeText(sock.seg.source, text);
      if (code) { sock.seg.detected = sock.detected; sock.seg.detectedAt = now; if (samePrimary(sock.detected, sock.target)) sock.seg.langEcho = true; }
      sock.lastInAt = now;
      this._emitSeg(sock.seg);
      return;
    }
    if (!sock.inBuf || now - sock.lastInAt > this.tuning.inputGapMs) { sock.inBuf = ''; sock.inBufAt = now; }
    sock.inBuf = mergeText(sock.inBuf, text);
    sock.lastInAt = now;
    if (this._isInterimOwner(sock)) this.emit('interim', { text: collapse(sock.inBuf), role: sock.role, language: sock.detected || '' });
  };
  Interpreter.prototype._isInterimOwner = function (sock) {
    var cur = this._current();
    if (!cur.length) return true;
    for (var i = 0; i < cur.length; i++) if (!cur[i].seg) return cur[i] === sock;
    return cur[0] === sock;
  };
  Interpreter.prototype._ensureSeg = function (sock) {
    if (sock.seg) return sock.seg;
    var now = this.now();
    var startAt = sock.inBuf && now - sock.lastInAt <= this.tuning.inputGapMs * 3 ? sock.inBufAt : (this.vad.onsetAt && now - this.vad.onsetAt < 30000 ? this.vad.onsetAt : now);
    var seg = { id: 'g' + this.nextSeq, seq: this.nextSeq++, role: sock.role, sourceLanguage: this._sourceFor(sock.role), targetLanguage: sock.target,
      source: sock.inBuf || '', translation: '', state: 'translating', startedAt: startAt, createdAt: now, firstAudioAt: 0, latencyMs: 0,
      audioMs: 0, detected: sock.detected || '', outOfPair: false, held: false, heldSince: 0, holdQueue: [], holdMs: 0, dropped: false,
      overlap: false, closedAt: 0, lastOutAt: now, gen: sock.gen, voicedMs: 0, echo: false, echoReason: '', graceMs: 0, graceQueue: null, graceTimer: null, graceDone: false,
      detectedAt: sock.detectedAt || 0,
      langEcho: !!(sock.detected && sock.detectedAt && now - sock.detectedAt <= this.tuning.langEchoMs && samePrimary(sock.detected, sock.target)) };
    if (seg.detected && !samePrimary(seg.detected, this.langA) && !samePrimary(seg.detected, this.langB)) { seg.outOfPair = true; this.stats.outOfPair++; }
    sock.inBuf = ''; sock.inBufAt = 0;
    sock.seg = seg;
    this.segs.push(seg); this.byId[seg.id] = seg;
    if (this.segs.length > 600) { var old = this.segs.shift(); delete this.byId[old.id]; }
    this._log(sock.role, 'seg', { id: seg.id, langEcho: seg.langEcho, det: seg.detected });
    this.emit('interim', { text: '', role: sock.role });
    if (!seg.langEcho) this.emit('detected', { language: seg.sourceLanguage, transcriptLanguage: seg.detected, target: seg.targetLanguage, role: sock.role, outOfPair: seg.outOfPair });
    this._emitSeg(seg);
    return seg;
  };
  Interpreter.prototype._touchSeg = function (sock) {
    var self = this, seg = sock.seg;
    seg.lastOutAt = this.now(); sock.lastOutAt = seg.lastOutAt;
    if (sock.segTimer) this.clock.clearTimeout(sock.segTimer);
    sock.segTimer = this.clock.setTimeout(function () {
      sock.segTimer = null;
      if (sock.seg === seg) self._closeSeg(sock, 'idle');
    }, this.tuning.segmentIdleMs);
  };
  Interpreter.prototype._onOutputText = function (sock, text) {
    this._log(sock.role, 'out', { x: String(text).slice(0, 80) });
    var seg = this._ensureSeg(sock);
    seg.translation = mergeText(seg.translation, text);
    this._touchSeg(sock);
    if (seg.echo) return;
    if (this._classify(seg) === 'echo') { this._suppress(seg, 'text-echo'); return; }
    this._emitSeg(seg);
    if (seg.graceTimer && this._classify(seg, seg.graceKind === 'rival') === 'real') this._endGrace(seg);
  };
  Interpreter.prototype._sourceTexts = function (seg) {
    var out = [seg.source];
    for (var i = this.segs.length - 1, n = 0; i >= 0 && n < 6; i--, n++) {
      var o = this.segs[i];
      if (o !== seg && o.source && Math.abs((o.createdAt || 0) - seg.createdAt) < 15000) out.push(o.source);
    }
    this.allSocks.forEach(function (k) { if (k.inBuf) out.push(k.inBuf); });
    return out.join(' ');
  };
  Interpreter.prototype._isTextEcho = function (seg) {
    var dst = collapse(seg.translation);
    if (!dst) return false;
    var src = this._sourceTexts(seg);
    var ov = overlapRatio(dst, src);
    if (ov.n >= 3 && ov.ratio >= 0.6) return true;
    var a = echoNorm(seg.source), b = echoNorm(dst);
    return a.length >= 4 && b.length >= 4 && b.length >= a.length * 0.6 && textSimilarity(a, b) >= 0.85;
  };
  Interpreter.prototype._classify = function (seg, strict) {
    if (seg.echo) return 'echo';
    if (this._isTextEcho(seg)) return 'echo';
    var dst = collapse(seg.translation);
    if (dst) {
      var ov = overlapRatio(dst, this._sourceTexts(seg));
      if (ov.n >= 3 && ov.ratio <= 0.3) return 'real';
    }
    if (!strict && seg.detected && seg.detectedAt && !samePrimary(seg.detected, seg.targetLanguage) && !seg.langEcho) return 'real';
    return 'unknown';
  };
  Interpreter.prototype._echoScore = function (seg) {
    var v = this._classify(seg), sc = v === 'echo' ? 5 : v === 'real' ? -3 : 0;
    if (seg.langEcho) sc += 2;
    if (seg.voicedMs < 150 && !collapse(seg.translation)) sc += 1;
    return sc;
  };
  Interpreter.prototype._rival = function (seg) {
    var now = this.now();
    for (var i = this.segs.length - 1; i >= 0; i--) {
      var o = this.segs[i];
      if (now - o.createdAt > 20000) break;
      if (o === seg || o.role === seg.role || o.echo || o.state === 'removed') continue;
      if (!o.voicedMs && !collapse(o.translation)) continue;
      if (!o.closedAt || this.player.busyFor(o.id) || now - o.closedAt < 800) return o;
    }
    return null;
  };
  Interpreter.prototype._echoRival = function (seg) {
    if (!this.tuning.echoGuard || this.player.muted) return null;
    var now = this.now(), win = 600 + this.player.outputLatencyMs();
    for (var i = this.segs.length - 1; i >= 0; i--) {
      var o = this.segs[i];
      if (now - o.createdAt > 20000) break;
      if (o === seg || o.role === seg.role || o.echo || o.state === 'removed') continue;
      if (this.player.busyFor(o.id) || this.player.msSinceEnd(o.id) < win) return o;
    }
    return null;
  };
  Interpreter.prototype._suppress = function (seg, why) {
    if (seg.echo) return;
    seg.echo = true; seg.echoReason = why; seg.held = false; seg.holdQueue = []; seg.holdMs = 0; seg.graceQueue = []; seg.graceMs = 0;
    if (seg.graceTimer) { this.clock.clearTimeout(seg.graceTimer); seg.graceTimer = null; }
    this.stats.echoSuppressed++;
    this._log(seg.role, 'suppress', { id: seg.id, why: why });
    this.player.flush(seg.id);
    var i = this.held.indexOf(seg); if (i >= 0) this.held.splice(i, 1);
    seg.state = 'removed';
    this.emit('segment', this.view(seg));
    if (this.floor === seg.id) { this.floor = null; this._releaseFloor(); }
  };
  Interpreter.prototype._onAudio = function (sock, data, mime) {
    var info = parseMime(mime);
    if (!info.pcm) { this.emit('diagnostic', { stage: 'unsupported_audio', role: sock.role, mime: String(mime).slice(0, 40) }); return; }
    var bytes;
    try { bytes = b64decode(data); } catch (e) { this.emit('diagnostic', { stage: 'audio_decode_error', role: sock.role }); return; }
    if (sock.carry) { var merged = new Uint8Array(sock.carry.length + bytes.length); merged.set(sock.carry, 0); merged.set(bytes, sock.carry.length); bytes = merged; sock.carry = null; }
    if (bytes.length & 1) { sock.carry = bytes.slice(bytes.length - 1); bytes = bytes.subarray(0, bytes.length - 1); }
    if (!bytes.length) return;
    var floats = pcm16ToFloat(bytes), ms = floats.length / info.rate * 1000;
    var rms = floatRms(floats), voiced = rms >= this.tuning.outVoiceRms;
    this.stats.outputAudioMs += ms;
    this._log(sock.role, 'audio', { ms: Math.round(ms), rms: Math.round(rms * 10000) / 10000 });
    if (!voiced && (!sock.seg || !sock.seg.voicedMs)) { this.stats.silentOutMs += ms; return; }
    var seg = this._ensureSeg(sock);
    seg.audioMs += ms;
    if (voiced) seg.voicedMs += ms;
    if (seg.echo) { if (voiced) this._touchSeg(sock); return; }
    if (!seg.firstAudioAt) {
      seg.firstAudioAt = this.now();
      seg.latencyMs = Math.max(0, seg.firstAudioAt - seg.startedAt);
      pushBounded(this.stats.latency, seg.latencyMs);
      this.emit('latency', seg.latencyMs);
    }
    if (voiced) this._touchSeg(sock);
    if (this.closedByUser) return;
    this._route(seg, floats, info.rate, ms);
  };
  Interpreter.prototype._route = function (seg, floats, rate, ms) {
    if (seg.skipAudio) return;
    if (!seg.graceDone && !seg.graceKind && this.tuning.langEchoGraceMs > 0) {
      if (seg.langEcho) seg.graceKind = 'lang';
      else if (this._echoRival(seg)) seg.graceKind = 'rival';
      else seg.graceDone = true;
    }
    var verdict = this._classify(seg, seg.graceKind === 'rival' && !seg.graceDone);
    if (verdict === 'echo') { this._suppress(seg, 'text-echo'); return; }
    if (!seg.graceDone) {
      if (verdict === 'real') this._endGrace(seg);
      if (!seg.graceDone) {
        var self = this;
        if (!seg.graceQueue) seg.graceQueue = [];
        if (!seg.graceTimer) seg.graceTimer = this.clock.setTimeout(function () { self._endGrace(seg); }, this.tuning.langEchoGraceMs);
        if (seg.graceMs + ms <= this.tuning.maxHoldMs || !seg.graceMs) { seg.graceQueue.push({ floats: floats, rate: rate, ms: ms }); seg.graceMs = (seg.graceMs || 0) + ms; }
        return;
      }
      if (seg.echo || seg.skipAudio) return;
    }
    var owner = this.floor ? this.byId[this.floor] : null;
    if (owner && this._floorFree(owner)) { this.floor = null; owner = null; }
    if (!owner || owner === seg) {
      this.floor = seg.id;
      if (seg.held) this._drainHeld(seg);
      if (!this.player.muted) this.player.enqueue(seg.id, floats, rate);
      return;
    }
    if (owner.closedAt && owner.role === seg.role) {
      this.floor = seg.id;
      if (!this.player.muted) this.player.enqueue(seg.id, floats, rate);
      return;
    }
    if (!owner.closedAt || this.player.busyFor(owner.id)) {
      var so = this._echoScore(owner), ss = this._echoScore(seg);
      if (so !== ss && Math.max(so, ss) >= 2) {
        this.stats.resolvedConflicts++;
        if (so > ss) {
          this._suppress(owner, 'conflict');
          this._route(seg, floats, rate, ms);
        } else this._suppress(seg, 'conflict');
        return;
      }
    }
    if (!seg.held) {
      seg.held = true; seg.heldSince = this.now();
      if (this.held.indexOf(seg) < 0) this.held.push(seg);
      if (!owner.closedAt && this._classify(owner) === 'real' && this._classify(seg) === 'real') {
        seg.overlap = true; owner.overlap = true;
        this.stats.conflicts++;
        this._log(seg.role, 'overlap', { held: seg.id, playing: owner.id });
        var now = this.now();
        if (now - this.lastOverlapAt >= this.tuning.overlapNoticeMs) { this.lastOverlapAt = now; this.emit('overlap', { playing: this.view(owner), held: this.view(seg) }); }
        this._emitSeg(owner);
      } else this._log(seg.role, 'queued', { held: seg.id, playing: owner.id });
      this._emitSeg(seg);
    }
    this.stats.heldChunks++;
    if (seg.holdMs + ms > this.tuning.maxHoldMs) { seg.dropped = true; this.stats.droppedHeldMs += ms; return; }
    seg.holdQueue.push({ floats: floats, rate: rate }); seg.holdMs += ms;
    this._armFloorRelease(owner);
  };
  Interpreter.prototype._endGrace = function (seg) {
    if (seg.graceTimer) { this.clock.clearTimeout(seg.graceTimer); seg.graceTimer = null; }
    if (seg.echo || this.closedByUser) { seg.graceDone = true; seg.graceQueue = []; seg.graceMs = 0; return; }
    var v = this._classify(seg, seg.graceKind === 'rival');
    if (v === 'echo') { this._suppress(seg, 'text-echo'); return; }
    if (v === 'unknown' && seg.graceKind === 'lang') { this._suppress(seg, 'lang-echo'); return; }
    if (v === 'unknown') {
      var rival = this._rival(seg);
      if (rival && this._classify(rival) === 'real') {
        var ov = overlapRatio(collapse(seg.translation), this._sourceTexts(seg));
        if (ov.n < 3 && !seg.graceExt) {
          var self = this;
          seg.graceExt = true;
          seg.graceTimer = this.clock.setTimeout(function () { self._endGrace(seg); }, this.tuning.langEchoGraceMs);
          return;
        }
        if (!(ov.n >= 3 && ov.ratio < 0.45)) { this._suppress(seg, 'rival-real'); return; }
      }
    }
    seg.graceDone = true;
    var q = seg.graceQueue || [];
    seg.graceQueue = []; seg.graceMs = 0;
    this._log(seg.role, 'grace-play', { id: seg.id, verdict: v, kind: seg.graceKind || '' });
    for (var i = 0; i < q.length && !seg.echo && !seg.skipAudio; i++) this._route(seg, q[i].floats, q[i].rate, q[i].ms);
  };
  Interpreter.prototype._drainHeld = function (seg) {
    var q = seg.holdQueue;
    seg.holdQueue = []; seg.holdMs = 0; seg.held = false;
    var i = this.held.indexOf(seg); if (i >= 0) this.held.splice(i, 1);
    if (this.player.muted) return;
    for (var k = 0; k < q.length; k++) this.player.enqueue(seg.id, q[k].floats, q[k].rate);
  };
  Interpreter.prototype._floorFree = function (owner) {
    if (this.player.busyFor(owner.id)) return false;
    return !!(owner.closedAt || owner.echo || this.now() - owner.lastOutAt >= this.tuning.floorIdleMs);
  };
  Interpreter.prototype._armFloorRelease = function (owner) {
    var self = this;
    if (this.floorTimer) return;
    var wait = Math.max(30, this.player.msUntilIdle(owner.id) + 40, owner.closedAt ? 0 : owner.lastOutAt + this.tuning.floorIdleMs - this.now() + 10);
    this.floorTimer = this.clock.setTimeout(function () { self.floorTimer = null; self._releaseFloor(); }, wait);
  };
  Interpreter.prototype._releaseFloor = function () {
    var owner = this.floor ? this.byId[this.floor] : null;
    if (owner && !this._floorFree(owner)) { this._armFloorRelease(owner); return; }
    this.floor = null;
    var now = this.now();
    this.held.sort(function (a, b) { return a.seq - b.seq; });
    while (this.held.length) {
      var next = this.held[0];
      if (now - next.heldSince > this.tuning.maxHoldAgeMs) {
        this.held.shift();
        next.dropped = true; next.held = false;
        this.stats.droppedHeldMs += next.holdMs;
        next.holdQueue = []; next.holdMs = 0;
        this.emit('notice', { kind: 'held_dropped', segment: this.view(next) });
        this._emitSeg(next);
        continue;
      }
      this.floor = next.id;
      this._drainHeld(next);
      this._emitSeg(next);
      if (this.held.length) this._armFloorRelease(next);
      break;
    }
  };
  Interpreter.prototype._closeSeg = function (sock, why) {
    var seg = sock.seg;
    if (!seg) return;
    sock.seg = null;
    if (sock.segTimer) { this.clock.clearTimeout(sock.segTimer); sock.segTimer = null; }
    seg.closedAt = this.now(); seg.closeReason = why;
    this._current().concat(this.allSocks).forEach(function (o) {
      if (o !== sock && !o.seg && o.inBuf && o.inBufAt && o.inBufAt <= seg.lastOutAt) { o.inBuf = ''; o.inBufAt = 0; }
    });
    this._log(sock.role, 'close', { id: seg.id, why: why, echo: seg.echo, voicedMs: Math.round(seg.voicedMs) });
    if (seg.echo || (!collapse(seg.translation) && !seg.voicedMs)) { seg.state = 'removed'; this._emitSeg(seg); }
    else {
      seg.state = 'final';
      this.stats.finals++;
      var dir = langTag(seg.sourceLanguage) + '>' + langTag(seg.targetLanguage);
      this.stats.byDirection[dir] = (this.stats.byDirection[dir] || 0) + 1;
      this._emitSeg(seg);
      this._afterFinal();
    }
    if (this.floor === seg.id) {
      if (this.held.length) this._armFloorRelease(seg);
      else if (!this.player.busyFor(seg.id)) this.floor = null;
    }
    this._emitStats();
  };
  Interpreter.prototype.view = function (s) {
    return { id: s.id, seq: s.seq, role: s.role, source: collapse(s.source), translation: collapse(s.translation), state: s.state,
      sourceLanguage: s.sourceLanguage, targetLanguage: s.targetLanguage, detected: s.detected, outOfPair: s.outOfPair,
      latencyMs: s.latencyMs, audioMs: Math.round(s.audioMs), held: s.held, overlap: s.overlap, dropped: s.dropped };
  };
  Interpreter.prototype._emitSeg = function (s) { this.emit('segment', this.view(s)); };

  Interpreter.prototype.onPcm = function (pcm) {
    if (this.closedByUser || this.paused) return;
    if (this.state === 'idle' || this.state === 'ended' || this.state === 'failed') return;
    var bytes = toBytes(pcm);
    if (!bytes || bytes.length < 2) return;
    var ms = bytes.length / IN_BYTES_PER_MS, level = pcmRms(bytes), now = this.now(), v = this.vad, t = this.tuning;
    this.stats.inputAudioMs += ms;
    if (now - v.lastLevelAt >= 100) { v.lastLevelAt = now; this.emit('level', Math.min(1, level * 6), v.speaking); }
    var thr = Math.max(t.vadMinRms, v.noise * t.vadNoiseRatio);
    if (t.echoGuard && !this.player.muted) {
      var gate = this._echoGate(level, now, ms, thr);
      if (gate === 'gate') {
        this.stats.echoGuardMs += ms;
        v.loudMs = 0; v.speaking = false; v.tailLeftMs = 0;
        this._echoKeep(bytes, now);
        if (t.silenceGate) {
          if (!v.gated) { v.gated = true; this._flushSend(); }
          this.preroll = []; this.prerollBytes = 0;
        } else {
          this._forward(new Uint8Array(bytes.length), now);
        }
        return;
      }
      if (gate === 'barge') this._echoBarge(now);
    }
    if (!t.clientVad) { this._forward(bytes, now); return; }
    if (level > thr) {
      v.loudMs += ms; v.silenceMs = 0;
      if (v.speaking && !this.echo.active) v.speechAvg = v.speechAvg ? v.speechAvg * 0.95 + level * 0.05 : level;
      if (!v.speaking && v.loudMs >= t.vadOnsetMs) { v.speaking = true; v.onsetAt = now - v.loudMs; this._onSpeechStart(); }
    } else {
      v.loudMs = 0; v.silenceMs += ms;
      if (!v.speaking) v.noise = Math.min(0.05, v.noise * 0.97 + level * 0.03);
    }
    if (v.speaking && v.silenceMs >= t.vadHangMs) v.speaking = false;
    if (v.speaking) { v.lastSpeechAt = now; v.tailLeftMs = t.tailMs; }
    if (!t.silenceGate) { this._forward(bytes, now); return; }
    if (v.speaking || v.tailLeftMs > 0) {
      if (v.gated) { v.gated = false; this._forwardPreroll(now); }
      this._forward(bytes, now);
      if (!v.speaking) {
        v.tailLeftMs -= ms;
        if (v.tailLeftMs <= 0) {
          v.tailLeftMs = 0; v.gated = true;
          this._flushSend();
          if (t.streamEnd) this._sendAll(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
        }
      }
      return;
    }
    this._pushPreroll(bytes, now);
    this.stats.gatedMs += ms;
    if (t.keepaliveMs > 0 && this._current().length && now - v.lastSentAt >= t.keepaliveMs) { this._forward(bytes, now); this._flushSend(); }
  };
  Interpreter.prototype.sendPcm = Interpreter.prototype.onPcm;
  Interpreter.prototype._onSpeechStart = function () {
    this._armIdle();
    if (this.standby) this._wake();
  };
  Interpreter.prototype._armIdle = function () {
    var self = this;
    if (this.idleTimer) { this.clock.clearTimeout(this.idleTimer); this.idleTimer = null; }
    if (!(this.tuning.idleSleepMs > 0) || this.closedByUser) return;
    this.idleTimer = this.clock.setTimeout(function () {
      self.idleTimer = null;
      if (self.closedByUser || self.paused || self.standby || self.vad.speaking) return;
      if (self.now() - self.vad.lastSpeechAt < self.tuning.idleSleepMs) { self._armIdle(); return; }
      if (self._current().some(function (s) { return s.seg; })) { self._armIdle(); return; }
      self._enterStandby('idle');
    }, this.tuning.idleSleepMs);
  };
  Interpreter.prototype._pushPreroll = function (bytes, now) {
    this.preroll.push({ b: bytes.slice ? bytes.slice(0) : bytes, at: now }); this.prerollBytes += bytes.length;
    var cap = this.tuning.prerollMs * IN_BYTES_PER_MS;
    while (this.prerollBytes > cap && this.preroll.length) this.prerollBytes -= this.preroll.shift().b.length;
  };
  Interpreter.prototype._forwardPreroll = function (now) {
    var list = this.preroll; this.preroll = []; this.prerollBytes = 0;
    for (var i = 0; i < list.length; i++) this._forward(list[i].b, list[i].at);
  };
  Interpreter.prototype._ready = function () {
    var cur = this._current();
    if (!cur.length || cur.length !== this.sessionsPlanned()) return false;
    for (var i = 0; i < cur.length; i++) if (!cur[i].ready || cur[i].closed || cur[i].retiring || !cur[i].ws || cur[i].ws.readyState !== 1) return false;
    return true;
  };
  Interpreter.prototype._forward = function (bytes, at) {
    if (!this._ready()) {
      if (!(this.tuning.backlogMs > 0)) return;
      var copy = bytes.slice ? bytes.slice(0) : bytes, v = this.vad, when = at || this.now();
      var speech = v.speaking || (v.lastSpeechAt > 0 && when - v.lastSpeechAt < this.tuning.tailMs);
      this.backlog.push({ b: copy, at: when, sp: speech }); this.backlogBytes += copy.length;
      if (speech) this.backlogSpeech = true;
      else if (!this.backlogSpeech) this.backlogLead += copy.length;
      var lead = this.tuning.prerollMs * IN_BYTES_PER_MS;
      while (!this.backlogSpeech && this.backlogLead > lead && this.backlog.length > 1) { var x = this.backlog.shift(); this.backlogBytes -= x.b.length; this.backlogLead -= x.b.length; }
      var cap = this.tuning.backlogMs * IN_BYTES_PER_MS;
      while (this.backlogBytes > cap && this.backlog.length) this.backlogBytes -= this.backlog.shift().b.length;
      return;
    }
    this.sendBuf.push(bytes.slice ? bytes.slice(0) : bytes); this.sendBufBytes += bytes.length;
    if (this.sendBufBytes >= this.tuning.sendChunkMs * IN_BYTES_PER_MS) this._flushSend();
  };
  Interpreter.prototype._flushSend = function () {
    if (!this.sendBufBytes) return;
    var data = concatBytes(this.sendBuf, this.sendBufBytes);
    this.sendBuf = []; this.sendBufBytes = 0;
    var chunk = this.tuning.sendChunkMs * IN_BYTES_PER_MS;
    for (var o = 0; o < data.length; o += chunk) this._sendAudio(data.subarray(o, Math.min(data.length, o + chunk)));
  };
  Interpreter.prototype._sendAudio = function (bytes) {
    var payload = JSON.stringify({ realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: b64encode(bytes) } } });
    var ms = bytes.length / IN_BYTES_PER_MS, sent = this._sendAll(payload);
    if (sent.length) this.vad.lastSentAt = this.now();
    for (var i = 0; i < sent.length; i++) { this.stats.sentMs[sent[i].role] += ms; sent[i].sentMs += ms; }
  };
  Interpreter.prototype._sendAll = function (payload) {
    var out = [], cur = this._current();
    for (var i = 0; i < cur.length; i++) {
      var s = cur[i];
      if (!s.ready || s.retiring || !s.ws || s.ws.readyState !== 1) continue;
      try { s.ws.send(payload); out.push(s); } catch (e) { this.emit('diagnostic', { stage: 'send_failed', role: s.role }); }
    }
    return out;
  };
  Interpreter.prototype._flushBacklog = function () {
    if (!this.backlogBytes) return;
    var now = this.now(), maxAge = this.tuning.backlogMaxAgeMs;
    var list = this.backlog.filter(function (x) { return now - x.at <= maxAge; });
    var dropped = this.backlog.length - list.length;
    this.backlog = []; this.backlogBytes = 0; this.backlogLead = 0; this.backlogSpeech = false;
    var total = 0;
    for (var i = 0; i < list.length; i++) { this.sendBuf.push(list[i].b); this.sendBufBytes += list[i].b.length; total += list[i].b.length; }
    this._flushSend();
    this.emit('diagnostic', { stage: 'backlog_flushed', ms: Math.round(total / IN_BYTES_PER_MS), dropped: dropped });
  };

  Interpreter.prototype.openMic = async function () {
    var nav = this.opts.navigator || global.navigator;
    if (!nav || !nav.mediaDevices || !nav.mediaDevices.getUserMedia) throw new Error(tx('tl.e_no_record'));
    var ctx = this.player.ensure();
    if (!ctx) throw new Error(tx('tl.e_no_webaudio'));
    var stream;
    var audio = { channelCount: 1, echoCancellation: 'all', noiseSuppression: true, autoGainControl: true };
    try {
      try { stream = await nav.mediaDevices.getUserMedia({ audio: audio }); }
      catch (e1) {
        if (!e1 || (e1.name !== 'TypeError' && e1.name !== 'OverconstrainedError')) throw e1;
        audio.echoCancellation = true;
        stream = await nav.mediaDevices.getUserMedia({ audio: audio });
      }
    } catch (e) { this.emit('mic', 'denied'); throw new Error(micErrorMessage(e)); }
    if (this.closedByUser) { stream.getTracks().forEach(function (t) { t.stop(); }); throw new Error(tx('tl.e_stopped')); }
    var self = this, mic = { stream: stream, source: ctx.createMediaStreamSource(stream), node: null, mute: ctx.createGain(), url: '' };
    mic.mute.gain.value = 0;
    this.mic = mic;
    this.resampler = new Resampler(ctx.sampleRate || 48000, IN_RATE);
    var handle = function (f32) {
      if (self.closedByUser || self.paused || !self.resampler) return;
      var out = self.resampler.process(f32);
      if (out.length) self.onPcm(new Uint8Array(out.buffer));
    };
    var usedWorklet = false;
    if (ctx.audioWorklet && global.AudioWorkletNode && global.Blob && global.URL && URL.createObjectURL) {
      try {
        mic.url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
        await ctx.audioWorklet.addModule(mic.url);
        mic.node = new global.AudioWorkletNode(ctx, 'v13-capture', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
        mic.node.port.onmessage = function (e) { handle(e.data); };
        usedWorklet = true;
      } catch (e) { mic.node = null; }
    }
    if (!usedWorklet) {
      mic.node = ctx.createScriptProcessor(1024, 1, 1);
      mic.node.onaudioprocess = function (e) { handle(e.inputBuffer.getChannelData(0)); };
    }
    mic.source.connect(mic.node); mic.node.connect(mic.mute); mic.mute.connect(ctx.destination);
    var track = stream.getAudioTracks && stream.getAudioTracks()[0];
    try { var st = track && track.getSettings ? track.getSettings() : null; this.ecMode = st && st.echoCancellation != null ? String(st.echoCancellation) : ''; } catch (e) { this.ecMode = ''; }
    if (this.output.mode === 'auto') this._detectOutput();
    if (track) track.onended = function () { if (!self.closedByUser) { self.emit('mic', 'lost'); self.emit('error', new Error(tx('tl.e_mic_cut'))); } };
    this.emit('mic', 'on', { worklet: usedWorklet, sampleRate: ctx.sampleRate, echoCancellation: this.ecMode });
  };
  Interpreter.prototype._closeMic = async function () {
    var m = this.mic;
    this.mic = null; this.resampler = null;
    if (!m) return;
    try {
      if (m.node) { if (m.node.port) m.node.port.onmessage = null; m.node.onaudioprocess = null; m.node.disconnect(); }
      if (m.source) m.source.disconnect();
      if (m.mute) m.mute.disconnect();
      if (m.stream) m.stream.getTracks().forEach(function (t) { t.stop(); });
      if (m.url && global.URL && URL.revokeObjectURL) URL.revokeObjectURL(m.url);
    } catch (e) {}
    this.emit('mic', 'off');
  };

  Interpreter.prototype.pause = function () {
    var self = this;
    if (this.paused || this.closedByUser || this.state === 'idle' || this.state === 'ended' || this.state === 'failed') return;
    this.paused = true;
    this.sendBuf = []; this.sendBufBytes = 0; this.backlog = []; this.backlogBytes = 0; this.backlogLead = 0; this.backlogSpeech = false; this.preroll = []; this.prerollBytes = 0;
    this.vad.speaking = false; this.vad.gated = true; this.vad.tailLeftMs = 0;
    if (this.reconnectTimer) { this.clock.clearTimeout(this.reconnectTimer); this.reconnectTimer = null; this.standby = true; }
    this._setState('paused');
    this.pauseTimer = this.clock.setTimeout(function () {
      self.pauseTimer = null;
      if (!self.paused || !self._current().length) return;
      self._enterStandby('paused');
      self._setState('paused');
    }, this.tuning.pauseDisconnectMs);
  };
  Interpreter.prototype.resume = async function () {
    if (!this.paused || this.closedByUser) return;
    this.paused = false;
    if (this.pauseTimer) { this.clock.clearTimeout(this.pauseTimer); this.pauseTimer = null; }
    this.player.unlock();
    this._armIdle();
    if (this.standby || !this._current().length) {
      this.standby = false;
      this._setState('connecting', { reason: 'resume' });
      try { await this._connectPair('resume'); } catch (e) { this._handleConnectError(e); }
      return;
    }
    this._setState('live');
  };

  Interpreter.prototype._waitFor = function (cond, maxMs) {
    var self = this, start = this.now();
    return new Promise(function (resolve) {
      (function poll() {
        if (cond() || self.now() - start >= maxMs) { resolve(); return; }
        self.clock.setTimeout(poll, 100);
      })();
    });
  };
  Interpreter.prototype.stop = function () {
    if (this.stopping) return this.stopping;
    if (this.state === 'idle') { this.state = 'ended'; return Promise.resolve(); }
    var self = this;
    this.stopping = (async function () {
      self.closedByUser = true;
      if (global.__V13_INTERPRETER_ACTIVE__ === self) global.__V13_INTERPRETER_ACTIVE__ = null;
      [self.reconnectTimer, self.rotateTimer, self.pauseTimer, self.idleTimer, self.floorTimer].forEach(function (t) { if (t) self.clock.clearTimeout(t); });
      self.reconnectTimer = self.rotateTimer = self.pauseTimer = self.idleTimer = self.floorTimer = null;
      self._setState('stopping');
      self._stopDeviceWatch();
      await self._closeMic();
      await self.player.close();
      self.held = []; self.floor = null;
      self.segs.forEach(function (g) { if (g.graceTimer) { self.clock.clearTimeout(g.graceTimer); g.graceTimer = null; } g.graceQueue = []; });
      self.backlog = []; self.backlogBytes = 0; self.backlogLead = 0; self.backlogSpeech = false; self.preroll = []; self.prerollBytes = 0;
      if (self._ready()) self._flushSend();
      self.sendBuf = []; self.sendBufBytes = 0;
      var open = function () { return self.allSocks.some(function (s) { return s.seg; }); };
      if (open()) await self._waitFor(function () { return !open(); }, self.tuning.finalGraceMs);
      self.allSocks.slice().forEach(function (s) { if (s.seg) self._closeSeg(s, 'stop'); self._closeSock(s, 1000, 'session end'); });
      self._current().forEach(function (s) { if (s.seg) self._closeSeg(s, 'stop'); self._closeSock(s, 1000, 'session end'); self._sessionStatus(s.role, 'closed'); });
      self.socks = {};
      self.state = 'ended';
      self.emit('connection', { state: 'ended' });
      self.emit('stats', self.publicStats());
      self.emit('status', 'ended', {});
    })();
    return this.stopping;
  };

  Interpreter.prototype.items = function () {
    var out = [];
    for (var i = 0; i < this.segs.length; i++) {
      var s = this.segs[i];
      var tr = collapse(s.translation);
      if (s.state !== 'final' || !tr) continue;
      out.push({ seq: s.seq, source: collapse(s.source) || '…', translation: tr, source_language: s.sourceLanguage, target_language: s.targetLanguage });
    }
    return out;
  };
  Interpreter.prototype.publicStats = function () {
    var st = this.stats, now = this.now();
    var sentA = st.sentMs.A || 0, sentB = st.sentMs.B || 0;
    return {
      mode: this.mode, langA: this.langA, langB: this.langB, sessionsPlanned: this.sessionsPlanned(),
      activeSessions: this._current().filter(function (s) { return s.ready && !s.closed; }).length,
      socketsOpened: st.socketsOpened, setupFailures: st.setupFailures, reconnects: st.reconnects, rotations: st.rotations,
      quotaEvents: st.quotaEvents, conflicts: st.conflicts, heldChunks: st.heldChunks, droppedAudioSec: Math.round(st.droppedHeldMs / 100) / 10,
      outOfPair: st.outOfPair, segments: st.finals, finals: st.finals, byDirection: Object.assign({}, st.byDirection),
      inputAudioSec: Math.round(st.inputAudioMs / 100) / 10, gatedSec: Math.round(st.gatedMs / 100) / 10,
      audioSentSecA: Math.round(sentA / 100) / 10, audioSentSecB: Math.round(sentB / 100) / 10,
      audioSentSec: Math.round((sentA + sentB) / 100) / 10, outputAudioSec: Math.round(st.outputAudioMs / 100) / 10,
      avgLatencyMs: avg(st.latency), p90LatencyMs: pct(st.latency, 0.9), totalTokens: st.tokens,
      playbackUnderruns: this.player.stats.underruns, playbackDropped: this.player.stats.dropped, standbyCount: st.standbyCount,
      echoGuardSec: Math.round(st.echoGuardMs / 100) / 10, headphones: !this.tuning.echoGuard,
      silentOutputSec: Math.round(st.silentOutMs / 100) / 10, echoSuppressed: st.echoSuppressed, resolvedConflicts: st.resolvedConflicts,
      model: this.model, modelFallbacks: st.modelFallbacks, outputMode: this.output.mode, outputEffective: this.output.effective, outputDevice: this.output.detected,
      echoCancellation: this.ecMode, echoPassSec: Math.round(st.echoPassMs / 100) / 10, bargeIns: st.bargeIns, echoRef: Math.round(this.echo.ref * 10000) / 10000,
      outputLatencyMs: this.player.outputLatencyMs(), playLeadMs: this.player.leadMs(), silenceGate: !!this.tuning.silenceGate, skips: st.skips,
      durationSec: this.startedAt ? Math.round((now - this.startedAt) / 1000) : 0
    };
  };
  Interpreter.prototype._emitStats = function () {
    var self = this;
    if (this.statsTimer) return;
    this.statsTimer = this.clock.setTimeout(function () { self.statsTimer = null; self.emit('stats', self.publicStats()); }, 300);
  };
  Interpreter.prototype._afterFinal = function () {
    var a = this.autosave;
    if (!a || this.autosaveBusy || this.closedByUser) return;
    var self = this;
    var unsaved = this.items().filter(function (x) { return !self.savedSeqs[x.seq]; }).length;
    if (!unsaved) return;
    if (unsaved < this.tuning.autosaveEvery && this.now() - a.lastAt < this.tuning.autosaveMs) return;
    this.autosaveBusy = true; a.lastAt = this.now();
    this.save(a.initData, a.mode).then(function (d) { self.emit('autosaved', d); }, function (e) { self.emit('autosaveError', e); })
      .then(function () { self.autosaveBusy = false; });
  };
  Interpreter.prototype.enableAutosave = function (initData, mode) { this.autosave = { initData: initData || '', mode: mode || 'standalone', lastAt: this.now() }; };
  Interpreter.prototype.save = function (initData, mode) {
    if (!this.saveHistory) return Promise.resolve({ ok: true, saved: 0, disabled: true });
    var self = this;
    var run = this.saveChain.then(async function () {
      var items = self.items().filter(function (x) { return !self.savedSeqs[x.seq]; });
      if (!items.length) return { ok: true, saved: 0, total: self.savedTotal, session_id: self.sessionId };
      var f = self.opts.fetch || global.fetch, savedNow = 0, last = {};
      for (var i = 0; i < items.length; i += 300) {
        var batch = items.slice(i, i + 300);
        var body = { mode: mode || 'standalone', session_id: self.sessionId, engine: 'live-translate', language_pair: self.langA + '|' + self.langB + '|' + self.mode, segments: batch, stats: self.publicStats() };
        var res = await f.call(global, '/api/vip/translator/history', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-App-Session': initData || '' }, body: JSON.stringify(body) });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok || !data.ok) throw new Error(data.message || tx('tl.e_save'));
        batch.forEach(function (x) { self.savedSeqs[x.seq] = 1; });
        savedNow += data.saved || 0; last = data;
        if (data.session_id) self.sessionId = data.session_id;
        if (data.total != null) self.savedTotal = data.total;
      }
      return Object.assign({}, last, { saved: savedNow, total: self.savedTotal });
    });
    this.saveChain = run.catch(function () {});
    return run;
  };

  Interpreter.MODEL = MODEL;
  Interpreter.DEFAULT_MODELS = DEFAULT_MODELS.slice();
  Interpreter.WS_URL = WS_URL;
  Interpreter.LANGUAGES = LANGUAGES;
  Interpreter.DEFAULT_TUNING = DEFAULT_TUNING;
  Interpreter.normLang = normLang;
  Interpreter.langInfo = langInfo;
  Interpreter.langLabel = langLabel;
  Interpreter.langTag = langTag;
  Interpreter._internals = { mergeText: mergeText, classifyError: classifyError, parseRetryDelayMs: parseRetryDelayMs, buildSetup: buildSetup, adjustLayout: adjustLayout, unknownFields: unknownFields,
    Resampler: Resampler, Player: Player, KeyPool: KeyPool, parseMime: parseMime, clampTuning: clampTuning, normMode: normMode,
    modelName: modelName, modelCandidates: modelCandidates, detectHeadset: detectHeadset, friendlyError: friendlyError, quotaKind: quotaKind, b64encode: b64encode, b64decode: b64decode };
  global.LiveVoiceInterpreter = Interpreter;
})(typeof window !== 'undefined' ? window : this);
