#!/usr/bin/env node
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const SRC = fs.readFileSync(path.join(DIR, 'worker.js'), 'utf8');
const { handle } = await import('data:text/javascript;base64,' + Buffer.from(SRC).toString('base64'));
const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(path.join(DIR, 'schema.sql'), 'utf8'));
const DB = {
  prepare(q) {
    let args = [];
    const st = {
      bind(...a) { args = a; return st; },
      async first() { const r = sql.prepare(q).get(...args); return r ? { ...r } : null; },
      async run() { const r = sql.prepare(q).run(...args); return { meta: { changes: Number(r.changes) } }; },
      async all() { return { results: sql.prepare(q).all(...args) }; },
    };
    return st;
  },
};
const env = { DB, APP_KEY: process.env.APP_KEY || '', FREE_LIMIT: process.env.FREE_LIMIT || '10', FREE_INTERP: process.env.FREE_INTERP || '2', CYCLE_DAYS: process.env.CYCLE_DAYS || '30',
  MAX_REFUNDS: process.env.MAX_REFUNDS || '3', RATE_MAX: process.env.RATE_MAX || '60' };
const port = Number(process.argv[2] || 8787);
http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const request = new Request(`http://127.0.0.1:${port}${req.url}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? undefined : body });
  const r = await handle(request, env, Date.now() + Number(process.env.FAKE_NOW_OFFSET_MS || 0));
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, '127.0.0.1', () => console.log(`eat-pro-quota dev: http://127.0.0.1:${port}/v1/quota`));
