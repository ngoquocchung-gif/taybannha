import fs from 'node:fs';
import vm from 'node:vm';
const ROOT = new URL('..', import.meta.url).pathname, reg = JSON.parse(fs.readFileSync(ROOT + 'bot/i18n/registry.json', 'utf8'));
const box = vm.createContext({ TextEncoder, crypto: globalThis.crypto, console });
box.AppI18n = { info: (c) => reg.locales.find((l) => l.code === c) || null, targetLocales: () => Object.entries(reg.targetLocales).map(([code, l]) => ({ code, ...l })) };
vm.runInContext(fs.readFileSync(ROOT + 'bot/webapp/lesson_voice.js', 'utf8'), box);
const out = [];
for (const [lesson, support, locale] of JSON.parse(fs.readFileSync(0, 'utf8'))) {
  const s = await box.LessonVoice.buildScript(lesson, support, locale);
  out.push({ script: s, tokens: box.LessonVoice.estimateTokens(s), why: box.LessonVoice.preflight(s) });
}
console.log(JSON.stringify(out));
