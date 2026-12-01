// A local stand-in for ryanbarnal.com's Uma Farm server, for trying sign-in, sync and sharing in
// development. Runs the website's real uma-sync.js on an in-memory SQLite database at
// http://localhost:8787 (also http://127.0.0.1:8787, which a browser keeps apart, so two people
// can be signed in at once), and serves a web build of the app at /uma-farm/app/ behind the same
// sign-in gate as the real site.
//
// Cloudflare Access is simulated: you sign in as tester@example.com, or as anyone with ?as= on the
// sign-in address. The tracker tables hold a sample farm tracker: tester@example.com owns it,
// partner@example.com is a viewer and helper@example.com an editor.
//   VITE_UMA_SITE=same-origin npx vite build --outDir dist-gate
//   node tests/sync-dev-server.mjs [path to uma-sync.js]
// Nothing here touches the live site.
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const file = process.argv[2] || path.resolve('..', 'RyanBarnal-Website', 'ryanbarnal-website', 'ryanbarnal-website', 'uma-sync.js');
const { handleUmaApi, handleUmaLinkPage, handleUmaLogin, webSessionEmail, payInfo, payOrder, createPayRequest } = await import(pathToFileURL(file).href);
const DIST = process.env.UMA_DIST || path.resolve('dist-gate');
// The website's own payment settings and pictures (QR codes), for Buy a key.
const SITE_DIR = path.dirname(file);
const loadPayments = async () => JSON.parse(fs.readFileSync(path.join(SITE_DIR, 'data', 'payments.json'), 'utf8'));
const TYPES = { webp: 'image/webp', html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', webmanifest: 'application/manifest+json', json: 'application/json' };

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

// The farm tracker's real tables, with a sample farm and two partners.
sqlite.exec(`CREATE TABLE farm_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, date TEXT NOT NULL, season TEXT,
    crop TEXT NOT NULL, category TEXT, description TEXT, type TEXT NOT NULL DEFAULT 'expense', quantity REAL, unit TEXT, amount REAL NOT NULL,
    batch TEXT, created_at TEXT NOT NULL, updated_at TEXT, created_by TEXT, updated_by TEXT, subcategory TEXT, payment_mode TEXT,
    paid_from TEXT, party TEXT, notes TEXT, unit_price REAL);
  CREATE TABLE farm_lists (owner TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE TABLE farm_shares (owner TEXT NOT NULL, member TEXT NOT NULL, role TEXT NOT NULL, added_at TEXT NOT NULL, PRIMARY KEY (owner, member));`);
const add = sqlite.prepare(`INSERT INTO farm_entries (owner, date, season, crop, category, subcategory, description, type, quantity, unit, unit_price, amount, payment_mode, paid_from, party, created_at)
  VALUES ('tester@example.com', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
for (const r of [
  ['2026-02-01', 'Cycle 1', 'Corn Silage', 'Production Supplies', 'Fertilizers', 'Urea, 4 bags', 'expense', 4, 'bag', 1500, 6000, 'GCash', 'Farm Income', 'Agri store'],
  ['2026-02-03', 'Cycle 1', 'Corn Silage', 'Labor & Custom Hire', 'Planting', 'Planting crew', 'expense', null, '', null, 3500, 'Cash', '', 'Crew'],
  ['2026-05-20', 'Cycle 1', 'Corn Silage', 'Harvest Sale', '', 'Silage, 12 t', 'income', 12000, 'kg', 3, 36000, '', '', 'Dairy farm'],
  ['2026-07-02', 'Cycle 2', 'Corn Silage', 'Production Supplies', 'Fertilizers', 'Urea', 'expense', 4, 'bag', 1550, 6200, 'GCash', 'Farm Income', 'Agri store'],
  ['2026-10-28', 'Cycle 2', 'Corn Silage', 'Harvest Sale', '', 'Silage, 11 t', 'income', 11000, 'kg', 3.1, 34100, '', '', 'Dairy farm'],
  ['2026-03-10', '', 'Farm-wide', 'Farm Infrastructure', 'Water System (Deep Well)', 'Deep well', 'expense', null, '', null, 85000, 'Bank transfer', '', 'Driller'],
  ['2026-04-05', '', 'Farm-wide', 'Production Supplies', 'Fuel & Transport', 'Fuel', 'expense', null, '', null, 2500, 'Cash', '', 'Station'],
  ['2026-03-15', 'Batch 2026-A', 'Pigs', 'Animal Purchase', 'Chicks & Piglets', '10 piglets', 'expense', 10, 'head', 3500, 35000, 'Cash', '', 'Breeder'],
  ['2026-04-15', 'Batch 2026-A', 'Pigs', 'Feed', 'Grower', 'Grower feed', 'expense', 20, 'sack', 1500, 30000, 'Cash', '', 'Feed store'],
  ['2026-09-20', 'Batch 2026-A', 'Pigs', 'Animal Sale', '', '10 pigs', 'income', 10, 'head', 11000, 110000, '', '', 'Butcher'],
]) add.run(...r, `${r[0]}T08:00:00Z`);
sqlite.prepare('INSERT INTO farm_lists VALUES (?, ?, ?)').run('tester@example.com', JSON.stringify({
  crops: [{ name: 'Corn Silage', kind: 'cycle' }, { name: 'Pigs', kind: 'livestock' }, { name: 'Farm-wide', kind: 'shared' }],
  categories: [{ name: 'Production Supplies', capital: false, subs: ['Fertilizers'] }, { name: 'Farm Infrastructure', capital: true, subs: ['Water System (Deep Well)'] }],
}), '2026-01-01');
sqlite.exec(`INSERT INTO farm_shares VALUES ('tester@example.com','partner@example.com','viewer','2026-01-01'), ('tester@example.com','helper@example.com','editor','2026-01-01');`);

const trackerRead = async (_db, owner) => ({
  entries: sqlite.prepare('SELECT * FROM farm_entries WHERE owner = ? ORDER BY date').all(owner),
  lists: JSON.parse(sqlite.prepare('SELECT data FROM farm_lists WHERE owner = ?').get(owner)?.data || 'null'),
});
const env = { FARM_DB: db };
const page = (title, body) => new Response(`<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font:16px system-ui;max-width:560px;margin:40px auto"><h1>${title}</h1>${body}</body>`, { headers: { 'content-type': 'text/html; charset=utf-8' } });

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost:8787'}`);
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const headers = new Headers(Object.entries(req.headers).filter(([, v]) => typeof v === 'string'));
    // Pages served here post back to themselves; the stand-in uses this server's own origin.
    if (url.pathname === '/farm/app/api/uma-link' && req.method === 'POST') headers.set('origin', url.origin);
    const request = new Request(url, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
    let out;
    try {
      if (url.pathname === '/farm/app/api/uma-login') {
        // Stands in for Cloudflare Access: you are tester@example.com (or ?as=).
        out = await handleUmaLogin(request, env, url, { email: url.searchParams.get('as') || 'tester@example.com' }, page, async (s) => console.log('EMAIL TO OWNER:', s));
        // Secure cookies need https except on localhost; 127.0.0.1 needs it without Secure.
        const c = out.headers.get('set-cookie');
        if (c && url.hostname !== 'localhost') {
          out = new Response(out.body, out);
          out.headers.set('set-cookie', c.replace('; Secure', ''));
        }
      } else if (url.pathname === '/api/pay/info') {
        const info = await payInfo(db, loadPayments, url.origin, url.searchParams.get('r'));
        out = Response.json(info || { error: 'This payment link isn’t valid any more.' }, { status: info ? 200 : 404 });
      } else if (url.pathname === '/write/api/pay-request' && req.method === 'POST') {
        // Stands in for /write/ (the real one needs the owner's sign-in).
        const r = await createPayRequest(db, loadPayments, url.origin, JSON.parse(Buffer.concat(chunks).toString() || '{}'));
        out = Response.json(r, { status: r.status || 200 });
      } else if (url.pathname === '/api/pay/order' && req.method === 'POST') {
        const r = await payOrder(request, db,{ ...JSON.parse(Buffer.concat(chunks).toString() || '{}'), device: 'ryanbarnal.com/pay' }, loadPayments, url.origin, async (s, lines) => console.log('EMAIL TO OWNER:', [s, ...(lines || [])].join(' | ')));
        out = Response.json(r, { status: r.status || 200 });
      } else if (/^\/(pay\/|assets\/|data\/|favicon|site\.webmanifest)/.test(url.pathname)) {
        // The website's own pages and files, for trying /pay/.
        let p = path.join(SITE_DIR, decodeURIComponent(url.pathname));
        if (url.pathname.endsWith('/')) p = path.join(p, 'index.html');
        out = fs.existsSync(p) ? new Response(fs.readFileSync(p), { headers: { 'content-type': TYPES[p.split('.').pop()] || 'application/octet-stream' } }) : new Response('Not found', { status: 404 });
      } else if (url.pathname.startsWith('/assets/img/pay/')) {
        const p = path.join(SITE_DIR, decodeURIComponent(url.pathname));
        out = fs.existsSync(p) ? new Response(fs.readFileSync(p), { headers: { 'content-type': TYPES[p.split('.').pop()] || 'application/octet-stream' } }) : new Response('Not found', { status: 404 });
      } else if (url.pathname === '/cdn-cgi/access/logout') {
        out = page('Signed out', '<p>You are signed out of ryanbarnal.com.</p>');
      } else if (url.pathname.startsWith('/uma-farm/app/')) {
        // The same gate as the real site: the app itself needs a session; tools and the manual don't.
        if ((url.pathname === '/uma-farm/app/' || url.pathname === '/uma-farm/app/index.html') && !(await webSessionEmail(request, env))) {
          out = new Response(null, { status: 302, headers: { Location: '/farm/app/api/uma-login?return=' + encodeURIComponent(url.pathname) } });
        } else {
          let p = path.join(DIST, decodeURIComponent(url.pathname.slice('/uma-farm/app/'.length)));
          if (url.pathname.endsWith('/')) p = path.join(p, 'index.html');
          try {
            out = new Response(fs.readFileSync(p), { headers: { 'content-type': TYPES[p.split('.').pop()] || 'application/octet-stream' } });
          } catch {
            out = new Response('Not found', { status: 404 });
          }
        }
      } else if (url.pathname === '/farm/app/api/uma-link') {
        out = await handleUmaLinkPage(request, env, url, { email: url.searchParams.get('as') || 'tester@example.com' }, page);
      } else if (url.pathname.startsWith('/uma-farm/api/')) {
        out = await handleUmaApi(request, env, url, trackerRead, async (s, lines) => console.log('EMAIL TO OWNER:', [s, ...(lines || [])].join(' | ')), loadPayments);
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
    // Set-Cookie must stay one header per cookie.
    const hdrs = {};
    out.headers.forEach((v, k) => (hdrs[k] = k === 'set-cookie' ? out.headers.getSetCookie() : v));
    res.writeHead(out.status, hdrs);
    res.end(Buffer.from(await out.arrayBuffer()));
  })
  .listen(8787, () => console.log('Uma Farm server stand-in on http://localhost:8787 and http://127.0.0.1:8787'));
