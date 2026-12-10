/**
 * A stand-in for the Cloudflare runtime, so the journeys (tools/journeys/README.md) drive the real
 * Worker: its own code, a sqlite database behind the D1 interface, and dist/ as the assets binding.
 * Nothing here is part of the app; it runs only when a person runs the journeys.
 */
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import worker from '../../worker/index';

// The bundle runs from a temp directory, so the runner says where the repo is.
const ROOT = process.env.APP_ROOT || resolve(import.meta.dirname, '../..');
const DIST = join(ROOT, 'dist');
// Never inside the repo: a database is not something to commit.
const db = new DatabaseSync(process.env.DBFILE || join(tmpdir(), 'fintermship-journeys.db'));
db.exec('PRAGMA journal_mode = WAL');

/** Every statement the Worker runs, so a request's database work can be counted. */
export const counter = { n: 0, sql: [] as string[] };

const prepare = (sql: string) => {
  const run = (values: unknown[], how: 'first' | 'all' | 'run') => {
    counter.n++;
    counter.sql.push(sql.slice(0, 60));
    const s = db.prepare(sql);
    const args = values.map((v) => (v === undefined || v === null ? null : typeof v === 'boolean' ? (v ? 1 : 0) : (v as never)));
    if (how === 'run' && !/RETURNING/i.test(sql)) return s.run(...args);
    const rows = s.all(...args);
    return how === 'first' ? (rows[0] ?? null) : { results: rows };
  };
  const make = (values: unknown[]) => ({
    bind: (...v: unknown[]) => make(v),
    first: async () => run(values, 'first'),
    all: async () => run(values, 'all'),
    run: async () => run(values, 'run'),
  });
  return make([]);
};
const D1 = { prepare, batch: async (list: { run(): Promise<unknown> }[]) => { const out = []; for (const s of list) out.push(await s.run()); return out; } };

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

const ASSETS = {
  async fetch(request: Request) {
    const url = new URL(request.url);
    let file = join(DIST, normalize(decodeURIComponent(url.pathname)));
    if (!file.startsWith(DIST)) return new Response('No', { status: 403 });
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html');
    const body = readFileSync(file);
    const ext = extname(file);
    const immutable = /\/assets\//.test(file);
    return new Response(body, { headers: { 'content-type': TYPES[ext] ?? 'application/octet-stream', 'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache' } });
  },
};

/** The admin email the Worker expects as a secret; the journeys sign up with it. */
const env = { DB: D1 as never, ASSETS, ADMIN_EMAIL: 'owner@example.test' };

createServer(async (req, res) => {
  const url = `http://localhost:${process.env.PORT || 8787}${req.url}`;
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const request = new Request(url, { method: req.method, headers: req.headers as never, body: body as never });
  counter.n = 0;
  counter.sql = [];
  const started = performance.now();
  const out = await worker.fetch(request, env as never);
  const ms = performance.now() - started;
  const buf = Buffer.from(await out.arrayBuffer());
  const headers: Record<string, string> = {};
  out.headers.forEach((v, k) => { headers[k] = v; });
  headers['x-db-queries'] = String(counter.n);
  headers['x-worker-ms'] = ms.toFixed(1);
  res.writeHead(out.status, headers);
  res.end(buf);
  if (!/\/assets\//.test(req.url || '')) console.log(`${req.method} ${req.url} -> ${out.status} ${ms.toFixed(1)}ms db=${counter.n}`);
}).listen(Number(process.env.PORT) || 8787, () => console.log('listening'));
