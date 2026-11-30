// A local stand-in for ryanbarnal.com's Uma Farm sync, for trying sync in development.
// Runs the website's real uma-sync.js on an in-memory SQLite database at http://localhost:8787.
// The sign-in page skips the email step: it asks which email to pretend to be.
//   node tests/sync-dev-server.mjs [path to uma-sync.js]
// Then run the app with VITE_UMA_SITE=http://localhost:8787. Nothing touches the live site.
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const file = process.argv[2] || path.resolve('..', 'RyanBarnal-Website', 'ryanbarnal-website', 'ryanbarnal-website', 'uma-sync.js');
const { handleUmaApi, handleUmaLinkPage, handleUmaLogin, webSessionEmail } = await import(pathToFileURL(file).href);
// A web build to serve at /uma-farm/app/ like the real site (build it with VITE_UMA_SITE=http://localhost:8787).
const DIST = process.env.UMA_DIST || path.resolve('dist-gate');
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', webmanifest: 'application/manifest+json', json: 'application/json' };

const sqlite = new DatabaseSync(':memory:');
const wrap = (sql, args = []) => ({
  sql,
  args,
  bind: (...a) => wrap(sql, a),
  first: async () => sqlite.prepare(sql).get(...args) ?? null,
  all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
  run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } }),
});
const db = {
  prepare: (sql) => wrap(sql),
  batch: async (stmts) => stmts.map((s) => ({ meta: { changes: Number(sqlite.prepare(s.sql).run(...s.args).changes) } })),
};
// A farm tracker account with a few records, to try the import.
sqlite.exec(`CREATE TABLE farm_entries (id INTEGER PRIMARY KEY, owner TEXT, date TEXT, season TEXT, crop TEXT, category TEXT, subcategory TEXT, description TEXT, type TEXT, quantity REAL, unit TEXT, unit_price REAL, amount REAL, payment_mode TEXT, paid_from TEXT, party TEXT, notes TEXT);
  CREATE TABLE farm_lists (owner TEXT PRIMARY KEY, data TEXT);
  CREATE TABLE farm_shares (owner TEXT, member TEXT, role TEXT);
  INSERT INTO farm_entries VALUES (1,'tester@example.com','2026-02-01','Cycle 1','Corn Silage','Production Supplies','Fertilizers','Urea, 4 bags','expense',4,'bag',1500,6000,'GCash','Farm Income','Agri store','');
  INSERT INTO farm_entries VALUES (2,'tester@example.com','2026-02-03','Cycle 1','Corn Silage','Labor & Custom Hire','Planting','Planting crew','expense',null,'',null,3500,'Cash','','','');
  INSERT INTO farm_entries VALUES (3,'tester@example.com','2026-05-20','Cycle 1','Corn Silage','Harvest Sale','','Silage, 12 t','income',12000,'kg',3,36000,'','','Dairy farm','');
  INSERT INTO farm_entries VALUES (4,'tester@example.com','2026-03-10','','Farm-wide','Farm Infrastructure','Water System (Deep Well)','Deep well','expense',null,'',null,85000,'Bank transfer','','','');
  INSERT INTO farm_lists VALUES ('tester@example.com','{"crops":[{"name":"Corn Silage","kind":"cycle"},{"name":"Farm-wide","kind":"shared"}],"categories":[{"name":"Production Supplies","capital":false,"subs":["Fertilizers"]},{"name":"Farm Infrastructure","capital":true,"subs":["Water System (Deep Well)"]}]}');`);
const trackerRead = async (_db, owner) => ({
  entries: sqlite.prepare('SELECT * FROM farm_entries WHERE owner = ? ORDER BY date').all(owner),
  lists: JSON.parse(sqlite.prepare('SELECT data FROM farm_lists WHERE owner = ?').get(owner)?.data || 'null'),
});
const env = { FARM_DB: db };
const page = (title, body) => new Response(`<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font:16px system-ui;max-width:560px;margin:40px auto"><h1>${title}</h1>${body}</body>`, { headers: { 'content-type': 'text/html; charset=utf-8' } });

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost:8787');
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const headers = new Headers(Object.entries(req.headers).filter(([, v]) => typeof v === 'string'));
    // Pages served here post back to themselves; the stand-in uses this server's own origin.
    if (url.pathname === '/farm/app/api/uma-link' && req.method === 'POST') headers.set('origin', 'http://localhost:8787');
    const request = new Request(url, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
    let out;
    try {
      if (url.pathname === '/farm/app/api/uma-login') {
        // Stands in for Cloudflare Access: you are tester@example.com (or ?as=).
        out = await handleUmaLogin(request, env, url, { email: url.searchParams.get('as') || 'tester@example.com' }, page, async (s) => console.log('EMAIL TO OWNER:', s));
      } else if (url.pathname === '/cdn-cgi/access/logout') {
        out = page('Signed out', '<p>You are signed out of ryanbarnal.com.</p>');
      } else if (url.pathname.startsWith('/uma-farm/app/')) {
        // The same gate as the real site: the app itself needs a session; tools and the manual don't.
        if ((url.pathname === '/uma-farm/app/' || url.pathname === '/uma-farm/app/index.html') && !(await webSessionEmail(request, env))) {
          out = new Response(null, { status: 302, headers: { Location: '/farm/app/api/uma-login?return=' + encodeURIComponent(url.pathname) } });
        } else {
          let p = path.join(DIST, decodeURIComponent(url.pathname.slice('/uma-farm/app/'.length)));
          if (p.endsWith(path.sep) || url.pathname.endsWith('/')) p = path.join(p, 'index.html');
          try {
            out = new Response(fs.readFileSync(p), { headers: { 'content-type': TYPES[p.split('.').pop()] || 'application/octet-stream' } });
          } catch {
            out = new Response('Not found', { status: 404 });
          }
        }
      } else if (url.pathname === '/farm/app/api/uma-link') {
        const as = url.searchParams.get('as') || 'tester@example.com';
        out = await handleUmaLinkPage(request, env, url, { email: as }, page);
      } else if (url.pathname.startsWith('/uma-farm/api/')) {
        out = await handleUmaApi(request, env, url, trackerRead);
        // Let any local dev origin in (the real site only allows its own and the desktop app).
        const o = req.headers.origin;
        if (o && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(o)) {
          out = new Response(out.body, out);
          out.headers.set('Access-Control-Allow-Origin', o);
          out.headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
          out.headers.set('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
        }
      } else out = new Response('Not found', { status: 404 });
    } catch (e) {
      console.error(e);
      out = new Response(String(e), { status: 500 });
    }
    res.writeHead(out.status, Object.fromEntries(out.headers));
    res.end(Buffer.from(await out.arrayBuffer()));
  })
  .listen(8787, () => console.log('Uma Farm sync stand-in on http://localhost:8787'));
