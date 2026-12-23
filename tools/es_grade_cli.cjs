const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const load = (n) => JSON.parse(fs.readFileSync(path.join(ROOT, 'bot/content/es', n + '.json'), 'utf8'));
const G = require('../bot/webapp/es_grader.js').create({ grading: load('grading'), verbs: load('verbs'), bank: load('bank') });
const jobs = JSON.parse(fs.readFileSync(0, 'utf8'));
process.stdout.write(JSON.stringify(jobs.map((j) => {
  const result = G.grade(j.item, j.answer, { locale: j.locale, channel: j.channel, confidence: j.confidence });
  return { result, feedback: ['vi', 'en', 'es'].map((l) => G.feedback(result, l, 'X')) };
})));
