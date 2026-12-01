// Tests the website's Uma Farm server code (uma-sync.js) against a real SQLite database that
// behaves like Cloudflare D1: sign-in, shared farms with owner/editor/viewer roles, the one-time
// move of farm tracker data and partners, web sessions and the owner's user list.
//   node tests/sync-server.mjs [path to uma-sync.js]
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const file = process.argv[2] || path.resolve('..', 'RyanBarnal-Website', 'ryanbarnal-website', 'ryanbarnal-website', 'uma-sync.js');
const { handleUmaApi, handleUmaLinkPage, handleUmaLogin, webSessionEmail, umaAccounts } = await import(pathToFileURL(file).href);

// ---- A D1-shaped wrapper around node:sqlite ----
function d1(sqlite) {
  const wrap = (sql, args = []) => ({
    sql,
    args,
    bind: (...a) => wrap(sql, a),
    first: async () => sqlite.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } }),
  });
  return {
    prepare: (sql) => wrap(sql),
    batch: async (stmts) => {
      sqlite.exec('BEGIN');
      try {
        const out = stmts.map((s) => {
          const st = sqlite.prepare(s.sql);
          return /^\s*select/i.test(s.sql) ? { results: st.all(...s.args) } : { meta: { changes: Number(st.run(...s.args).changes) } };
        });
        sqlite.exec('COMMIT');
        return out;
      } catch (e) {
        sqlite.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

const sqlite = new DatabaseSync(':memory:');
const env = { FARM_DB: d1(sqlite) };
// The farm tracker's real tables. Maria shares her farm with Juan (viewer) and Pedro (editor).
sqlite.exec(`CREATE TABLE farm_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, date TEXT NOT NULL, season TEXT,
    crop TEXT NOT NULL, category TEXT, description TEXT, type TEXT NOT NULL DEFAULT 'expense', quantity REAL, unit TEXT, amount REAL NOT NULL,
    batch TEXT, created_at TEXT NOT NULL, updated_at TEXT, created_by TEXT, updated_by TEXT, subcategory TEXT, payment_mode TEXT,
    paid_from TEXT, party TEXT, notes TEXT, unit_price REAL);
  CREATE TABLE farm_lists (owner TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE TABLE farm_shares (owner TEXT NOT NULL, member TEXT NOT NULL, role TEXT NOT NULL, added_at TEXT NOT NULL, PRIMARY KEY (owner, member));
  INSERT INTO farm_entries (owner, date, season, crop, category, subcategory, description, type, quantity, unit, unit_price, amount, payment_mode, paid_from, party, notes, created_at, created_by)
    VALUES ('maria@example.com','2026-02-01','Cycle 1','Corn','Production Supplies','Fertilizers','Urea','expense',4,'bag',1500,6000,'Cash','Farm Income','Agri store','','2026-02-01T08:00:00.000Z','pedro@example.com');
  INSERT INTO farm_entries (owner, date, season, crop, category, description, type, quantity, unit, unit_price, amount, party, created_at)
    VALUES ('maria@example.com','2026-05-20','Cycle 1','Corn','Harvest Sale','Corn grain','income',2000,'kg',18,36000,'Mill','2026-05-21T08:00:00.000Z');
  INSERT INTO farm_entries (owner, date, season, crop, category, description, type, amount, created_at) VALUES ('juan@example.com','2026-03-01','','Pigs','Feed','Grower','expense',800,'2026-03-01T08:00:00.000Z');
  INSERT INTO farm_lists VALUES ('maria@example.com','{"crops":[{"name":"Corn","kind":"cycle"}]}','2026-01-01');
  INSERT INTO farm_shares VALUES ('maria@example.com','juan@example.com','viewer','2026-01-01'), ('maria@example.com','pedro@example.com','editor','2026-01-01');
  -- Sync data saved by Uma Farm 0.2.x, before shared farms.
  CREATE TABLE uma_docs (email TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, farm TEXT, updated INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, data TEXT, seq INTEGER NOT NULL, PRIMARY KEY (email, kind, id));
  INSERT INTO uma_docs VALUES ('maria@example.com','farm','oldfarm01','oldfarm01',10,0,'{"id":"oldfarm01","name":"From 0.2"}',1);
  INSERT INTO uma_docs VALUES ('maria@example.com','record','oldrec001','oldfarm01',10,0,'{"id":"oldrec001","amount":5}',2);`);
const trackerRead = async (db, owner) => ({
  entries: sqlite.prepare('SELECT * FROM farm_entries WHERE owner = ? ORDER BY date').all(owner),
  lists: JSON.parse(sqlite.prepare('SELECT data FROM farm_lists WHERE owner = ?').get(owner)?.data || 'null'),
});

const BASE = 'https://ryanbarnal.com';
async function api(method, route, { token, body, origin = 'app://uma-farm', headers = {} } = {}) {
  const req = new Request(`${BASE}/uma-farm/api/${route}`, {
    method,
    headers: { origin, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const res = await handleUmaApi(req, env, new URL(req.url), trackerRead, async () => {});
  return { status: res.status, headers: res.headers, json: res.status === 204 ? null : await res.json() };
}
const page = (title, body) => new Response(`<h1>${title}</h1>${body}`);
async function confirm(code, email, origin = BASE) {
  const url = `${BASE}/farm/app/api/uma-link?code=${code}`;
  const shown = await (await handleUmaLinkPage(new Request(url), env, new URL(url), { email }, page)).text();
  const done = await (await handleUmaLinkPage(new Request(url, { method: 'POST', headers: { origin } }), env, new URL(url), { email }, page)).text();
  return { shown, done };
}
const newCode = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
async function signIn(email) {
  const code = newCode();
  const pending = await api('POST', 'link/claim', { body: { code } });
  const { shown } = await confirm(code, email);
  const got = await api('POST', 'link/claim', { body: { code, device: 'test' } });
  return { code, pending, shown, got, token: got.json.token };
}
const pull = async (token, since = 0) => (await api('POST', 'sync', { token, body: { since, push: [] } })).json;
const push = async (token, docs, since = 0) => (await api('POST', 'sync', { token, body: { since, push: docs } })).json;
const tag = (s) => {
  let h = 0x811c9dc5;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h.toString(16).padStart(8, '0');
};

let failed = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${extra && !cond ? ' · ' + extra : ''}`);
  if (!cond) failed++;
};

// ---- Sign-in ----
const a = await signIn('maria@example.com');
check('claim waits until the link is confirmed', a.pending.json.pending === true);
check('confirm page shows the pairing code', a.shown.includes(a.code.slice(0, 6).toUpperCase()));
check('confirmed link gives a token', a.got.status === 200 && a.token && a.got.json.email === 'maria@example.com');
check('a link code works only once', (await api('POST', 'link/claim', { body: { code: a.code } })).status === 410);
const reuse = await confirm(a.code, 'eve@example.com');
check('a used link cannot be confirmed again by someone else', /already used/i.test(reuse.shown) && /already used/i.test(reuse.done));
const cross = await confirm(newCode(), 'maria@example.com', 'https://evil.example');
check('confirm from another site is blocked', /blocked/i.test(cross.done));
check('no token: 401', (await api('GET', 'me')).status === 401);
check('wrong token: 401', (await api('GET', 'me', { token: 'x'.repeat(43) })).status === 401);
check('CORS preflight allows the desktop app', (await api('OPTIONS', 'sync')).headers.get('access-control-allow-origin') === 'app://uma-farm');
check('CORS preflight refuses other sites', !(await api('OPTIONS', 'sync', { origin: 'https://evil.example' })).headers.get('access-control-allow-origin'));

const M = a.token;
const J = (await signIn('juan@example.com')).token;
const P = (await signIn('pedro@example.com')).token;
const E = (await signIn('eve@example.com')).token;

// ---- The one-time move from the farm tracker, and from 0.2.x sync ----
const trkFarm = `trk-farm-${tag('maria@example.com')}`;
let m = await pull(M);
check('sync answers with version 2', m.epoch === 2);
const mFarm = m.docs.find((d) => d.id === trkFarm);
check('the tracker became a farm, owned by Maria', mFarm && mFarm.data.importedFrom === 'maria@example.com' && mFarm.data.currency === 'PHP' && m.farms.find((f) => f.id === trkFarm)?.role === 'owner', JSON.stringify(m.farms));
const rec = m.docs.find((d) => d.id === `trk-${tag('maria@example.com')}-1`);
check('tracker records came over with cycle, item and payment', rec && rec.farm === trkFarm && rec.data.cycle === 'Cycle 1' && rec.data.sub === 'Fertilizers' && rec.data.amount === 6000 && rec.data.payment === 'Cash' && rec.data.unitPrice === 1500, JSON.stringify(rec?.data));
check('tracker lists came over', mFarm.data.lists.crops[0].name === 'Corn');
check('0.2.x sync data is kept, owned by its account', m.docs.some((d) => d.id === 'oldfarm01') && m.docs.some((d) => d.id === 'oldrec001') && m.farms.find((f) => f.id === 'oldfarm01')?.role === 'owner');
let j = await pull(J);
check('Juan sees his own tracker farm and Maria’s as a viewer', j.farms.find((f) => f.id === `trk-farm-${tag('juan@example.com')}`)?.role === 'owner' && j.farms.find((f) => f.id === trkFarm)?.role === 'viewer');
check('…including Maria’s records', j.docs.filter((d) => d.farm === trkFarm && d.kind === 'record').length === 2);
check('…but not her 0.2.x farm', !j.docs.some((d) => d.farm === 'oldfarm01'));
let p = await pull(P);
check('Pedro is an editor of Maria’s farm', p.farms.find((f) => f.id === trkFarm)?.role === 'editor');
check('Eve sees nothing', (await pull(E)).docs.length === 0);

// ---- Roles ----
const newRec = (id, farm, updated, data = {}) => ({ kind: 'record', id, farm, updated, data: { id, amount: 1, ...data } });
let r = await push(J, [newRec('juanrec01', trkFarm, 100)]);
check('a viewer cannot add records', r.accepted === 0 && r.rejected.length === 1);
r = await push(P, [newRec('pedrorec1', trkFarm, 100, { amount: 250 })]);
check('an editor can add records', r.accepted === 1 && r.rejected.length === 0);
check('the owner gets the editor’s record', (await pull(M, m.cursor)).docs.some((d) => d.id === 'pedrorec1' && d.data.amount === 250));
r = await push(P, [{ kind: 'farm', id: trkFarm, updated: Date.now(), data: { ...mFarm.data, name: 'Renamed by Pedro' } }]);
check('an editor can change farm settings and lists', r.accepted === 1);
r = await push(P, [{ kind: 'farm', id: trkFarm, updated: Date.now() + 5, deleted: true }]);
check('an editor cannot delete the farm', r.accepted === 0 && r.rejected.length === 1);
r = await push(E, [newRec('everec001', trkFarm, 100)]);
check('an outsider cannot add records', r.accepted === 0 && r.rejected.length === 1);
r = await push(E, [{ kind: 'farm', id: trkFarm, updated: Date.now() + 9, data: { name: 'Mine now' } }]);
check('an outsider cannot take over a farm by its id', r.accepted === 0 && r.rejected.length === 1);
r = await push(E, [{ kind: 'farm', id: 'evefarm01', updated: 5, data: { id: 'evefarm01', name: 'Eve farm' } }, newRec(`trk-${tag('maria@example.com')}-1`, 'evefarm01', Date.now() + 99, { amount: 1 })]);
check('a new farm belongs to whoever creates it', r.farms.find((f) => f.id === 'evefarm01')?.role === 'owner');
check('a record id from another farm cannot be taken over', (await pull(M)).docs.find((d) => d.id === `trk-${tag('maria@example.com')}-1`).data.amount === 6000);

// ---- Newer wins, deletions ----
r = await push(P, [newRec('pedrorec1', trkFarm, 50, { amount: 1 })]);
check('an older change does not overwrite a newer one', r.accepted === 0);
r = await push(M, [newRec('pedrorec1', trkFarm, 200, { amount: 275 })]);
check('a newer change wins', r.accepted === 1);
const before = (await pull(P)).cursor;
await push(M, [{ kind: 'record', id: 'pedrorec1', farm: trkFarm, updated: 300, deleted: true }]);
const after = await pull(P, before);
check('deletions sync to partners', after.docs.length === 1 && after.docs[0].deleted === true);

// ---- Members ----
let mem = await api('GET', `members?farm=${trkFarm}`, { token: J });
check('members can see who has access', mem.status === 200 && mem.json.members.length === 3 && mem.json.members[0].role === 'owner');
check('a viewer cannot share', (await api('POST', 'members', { token: J, body: { farm: trkFarm, email: 'x@example.com', role: 'viewer' } })).status === 403);
check('an editor cannot share', (await api('POST', 'members', { token: P, body: { farm: trkFarm, email: 'x@example.com', role: 'viewer' } })).status === 403);
check('the owner shares with Eve as viewer', (await api('POST', 'members', { token: M, body: { farm: trkFarm, email: 'Eve@Example.com', role: 'viewer' } })).status === 200);
let e = await pull(E);
check('Eve now sees the farm, as a viewer', e.farms.find((f) => f.id === trkFarm)?.role === 'viewer');
const fd = await api('POST', 'farm-docs', { token: E, body: { farm: trkFarm } });
check('a new member gets all of the farm’s records at once', fd.status === 200 && fd.json.docs.some((d) => d.kind === 'farm') && fd.json.docs.filter((d) => d.kind === 'record').length === 2);
check('…and nothing from farms they are not in', (await api('POST', 'farm-docs', { token: E, body: { farm: 'oldfarm01' } })).status === 403);
check('Eve the viewer cannot add records', (await push(E, [newRec('everec002', trkFarm, 100)])).accepted === 0);
await api('POST', 'members', { token: M, body: { farm: trkFarm, email: 'eve@example.com', role: 'editor' } });
check('after becoming an editor, Eve can', (await push(E, [newRec('everec002', trkFarm, 100)])).accepted === 1);
check('the owner cannot leave their own farm', (await api('DELETE', 'members', { token: M, body: { farm: trkFarm, email: 'maria@example.com' } })).status === 403);
check('an editor cannot remove others', (await api('DELETE', 'members', { token: E, body: { farm: trkFarm, email: 'juan@example.com' } })).status === 403);
check('a member can leave', (await api('DELETE', 'members', { token: E, body: { farm: trkFarm, email: 'eve@example.com' } })).status === 200 && !(await pull(E)).farms.some((f) => f.id === trkFarm));
await api('DELETE', 'members', { token: M, body: { farm: trkFarm, email: 'pedro@example.com' } });
p = await pull(P);
check('a removed partner loses access', !p.farms.some((f) => f.id === trkFarm) && !p.docs.some((d) => d.farm === trkFarm) && (await push(P, [newRec('pedrorec2', trkFarm, 100)])).accepted === 0);

// ---- Deleting a farm ----
await push(M, [{ kind: 'farm', id: 'oldfarm01', updated: 999, deleted: true }]);
check('the owner can delete a farm; it leaves everyone’s list', !(await pull(M)).farms.some((f) => f.id === 'oldfarm01'));

// ---- Paging and limits ----
const many = Array.from({ length: 200 }, (_, i) => newRec(`bulk${String(i).padStart(4, '0')}`, trkFarm, 1000 + i, { i }));
for (let k = 0; k < 6; k++) await push(M, many.map((d) => ({ ...d, id: d.id + k, data: { ...d.data, id: d.id + k } })));
let all = [], since = 0, rounds = 0, more = true;
while (more && rounds < 10) {
  const x = await pull(J, since);
  all.push(...x.docs);
  since = x.cursor;
  more = x.more;
  rounds++;
}
check('large pulls come in pages', rounds === 2 && all.filter((d) => d.id.startsWith('bulk')).length === 1200, `rounds ${rounds}, docs ${all.length}`);
check('too many changes at once is refused', (await api('POST', 'sync', { token: M, body: { since: 0, push: Array(201).fill(newRec('x0000000', trkFarm, 1)) } })).status === 400);
check('bad ids are ignored', (await push(M, [{ kind: 'record', id: "x'; DROP", farm: trkFarm, updated: 5, data: {} }])).accepted === 0);

// ---- Farm tracker endpoint (still there for the app's import) ----
let tr = await api('GET', 'tracker', { token: M });
check('tracker gives your own records and lists', tr.json.entries.length === 2 && tr.json.shared.length === 0);
tr = await api('GET', 'tracker?farm=maria@example.com', { token: J });
check('tracker gives a farm shared with you', tr.status === 200 && tr.json.entries.length === 2);
check('tracker refuses a farm not shared with you', (await api('GET', 'tracker?farm=maria@example.com', { token: E })).status === 403);

// ---- Web app sign-in (email and one-time PIN in front of /uma-farm/app/) ----
const mails = [];
const notify = async (subject) => mails.push(subject);
const loginUrl = `${BASE}/farm/app/api/uma-login?return=${encodeURIComponent('/uma-farm/app/')}`;
let res = await handleUmaLogin(new Request(loginUrl), env, new URL(loginUrl), { email: 'ana@example.com' }, page, notify);
const cookie = (res.headers.get('set-cookie') || '').split(';')[0];
check('web sign-in sets a session cookie and returns to the app', res.status === 302 && res.headers.get('location') === '/uma-farm/app/' && /^uma_s=/.test(cookie) && /HttpOnly/.test(res.headers.get('set-cookie')));
const evilReturn = `${BASE}/farm/app/api/uma-login?return=${encodeURIComponent('https://evil.example/')}`;
res = await handleUmaLogin(new Request(evilReturn), env, new URL(evilReturn), { email: 'ana@example.com' }, page, notify);
check('sign-in never sends you to another site', res.headers.get('location') === '/uma-farm/app/');
check('the site knows who the cookie belongs to', (await webSessionEmail(new Request(`${BASE}/uma-farm/app/`, { headers: { cookie } }), env)) === 'ana@example.com');
check('no cookie, no session', (await webSessionEmail(new Request(`${BASE}/uma-farm/app/`), env)) === '');
check('the owner is emailed once, for a new user', mails.length === 1 && mails[0].includes('ana@example.com'), JSON.stringify(mails));
check('session needs the app header', (await api('GET', 'session', { headers: { cookie } })).status === 401);
const web = await api('GET', 'session', { headers: { cookie, 'x-uma-app': '1' } });
check('the web app gets a sync token from its cookie', web.status === 200 && web.json.email === 'ana@example.com' && !!web.json.token);
const out = await api('POST', 'logout', { token: web.json.token, headers: { cookie, 'x-uma-app': '1' } });
check('web sign-out clears the cookie', out.status === 200 && /Max-Age=0/.test(out.headers.get('set-cookie') || ''));
check('…ends the session', (await webSessionEmail(new Request(`${BASE}/uma-farm/app/`, { headers: { cookie } }), env)) === '');
check('…and the sync token', (await api('GET', 'me', { token: web.json.token })).status === 401);

// ---- The owner's user list ----
const list = await umaAccounts(env.FARM_DB);
const maria = list.find((u) => u.email === 'maria@example.com');
const juan = list.find((u) => u.email === 'juan@example.com');
check('the owner’s list shows each user with farms, roles and records', maria && maria.farms === 1 && maria.records > 1200 && juan && juan.farms === 2 && /viewer/.test(juan.roles), JSON.stringify(list.map((u) => [u.email, u.farms, u.roles, u.records])));

// ---- Buying a key (desktop app, no account needed) ----
const payments = {
  products: { 'uma-farm-key': { name: 'Uma Farm lifetime key', price: 499, currency: 'PHP', note: 'One person, up to 3 computers.' } },
  methods: [
    { id: 'gcash', name: 'GCash', enabled: true, currency: 'PHP', details: 'Scan the QR code', qr: '/assets/img/pay/gcash-qr.webp' },
    { id: 'ph-bank', name: 'Bank transfer (Philippines)', enabled: true, currency: 'PHP', details: 'Account number: 123456789' },
    { id: 'maya', name: 'Maya', enabled: false, currency: 'PHP', details: '' },
    { id: 'uae-bank', name: 'Bank transfer (UAE)', enabled: true, currency: 'AED', details: '' },
  ],
};
const orderMails = [];
const buy = async (method, route, body, headers = {}) => {
  const req = new Request(`${BASE}/uma-farm/api/${route}`, { method, headers: { origin: 'app://uma-farm', ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const res = await handleUmaApi(req, env, new URL(req.url), trackerRead, async (subject, lines, reply) => orderMails.push({ subject, lines, reply }), async () => payments);
  return { status: res.status, cors: res.headers.get('access-control-allow-origin'), json: await res.json() };
};
const info = await buy('GET', 'buy/info');
check('the app gets the price and the switched-on PHP methods, without signing in', info.status === 200 && info.json.product.price === 499 && info.json.methods.map((m) => m.id).join() === 'gcash,ph-bank' && info.cors === 'app://uma-farm', JSON.stringify(info.json));
check('QR codes come back as full addresses the desktop app can load', info.json.methods[0].qr === 'https://ryanbarnal.com/assets/img/pay/gcash-qr.webp');
const good = { name: 'Juan Dela Cruz', email: 'juan@example.com', mobile: '0917 000 0000', method: 'gcash', reference: '1234 567 890', device: 'Desktop app', elapsed: 20000 };
let ord = await buy('POST', 'buy/order', good, { 'cf-connecting-ip': '1.1.1.1' });
check('an order is accepted and gets an order number', ord.status === 200 && /^UF-[A-Z2-9]{6}$/.test(ord.json.order));
const mail = orderMails[0];
check('the owner is emailed with the order, amount, method and reference', mail && mail.subject.includes(ord.json.order) && mail.subject.includes('₱499') && mail.lines.join('\n').includes('1234 567 890') && mail.lines.join('\n').includes('GCash'));
check('…and replying goes to the buyer', mail.reply && mail.reply.email === 'juan@example.com' && mail.reply.name === 'Juan Dela Cruz');
let bad = await buy('POST', 'buy/order', { ...good, email: 'nope', reference: '', method: 'maya' }, { 'cf-connecting-ip': '1.1.1.2' });
check('a bad form is refused with reasons, including a switched-off method', bad.status === 422 && bad.json.errors.email && bad.json.errors.reference && bad.json.errors.method);
const bots = orderMails.length;
const bot = await buy('POST', 'buy/order', { ...good, website: 'spam.example' }, { 'cf-connecting-ip': '1.1.1.3' });
check('a bot filling the hidden field is thanked but nothing is stored or emailed', bot.status === 200 && orderMails.length === bots);
for (let i = 0; i < 4; i++) await buy('POST', 'buy/order', good, { 'cf-connecting-ip': '1.1.1.1' });
check('more than 5 orders an hour from one place are refused', (await buy('POST', 'buy/order', good, { 'cf-connecting-ip': '1.1.1.1' })).status === 429);
const { umaOrders, setUmaOrderStatus } = await import(pathToFileURL(file).href);
const orders = await umaOrders(env.FARM_DB);
check('the owner’s list shows the orders, newest first, waiting for a key', orders.length === 5 && orders.every((o) => o.status === 'new') && orders[0].amount === 499);
check('an order can be marked key sent', (await setUmaOrderStatus(env.FARM_DB, ord.json.order, 'sent')) && (await umaOrders(env.FARM_DB)).find((o) => o.order_no === ord.json.order).status === 'sent');
check('only real statuses are allowed', !(await setUmaOrderStatus(env.FARM_DB, ord.json.order, 'free')));

// ---- The private payment page (/pay/?r=…): it opens only from a link the owner makes ----
payments.products.other = { name: 'Other payment', price: null, currency: 'PHP', note: 'Anything else' };
const { payInfo, payOrder, createPayRequest, payRequests, cancelPayRequest } = await import(pathToFileURL(file).href);
const load = async () => payments;
check('the page shows nothing without a link, or with a made-up one', (await payInfo(env.FARM_DB, load, BASE, '')) === null && (await payInfo(env.FARM_DB, load, BASE, 'abcdefghijkmnpqrstuv')) === null);
check('a link for an open payment needs an amount and what it’s for', (await createPayRequest(env.FARM_DB, load, BASE, { product: 'other', amount: '' })).status === 422 && (await createPayRequest(env.FARM_DB, load, BASE, { product: 'other', amount: '1500' })).status === 422);
const link = await createPayRequest(env.FARM_DB, load, BASE, { product: 'other', amount: '1,500.50', note: 'Website work', name: 'Ana Santos', email: 'ana@example.com', days: 30 });
check('the owner makes a payment link', link.ok && link.url === `${BASE}/pay/?r=${link.id}`);
const pinfo = await payInfo(env.FARM_DB, load, BASE, link.id);
check('the link shows what it’s for, the amount, the payer and the PHP methods', pinfo && pinfo.request.amount === 1500.5 && pinfo.request.note === 'Website work' && pinfo.request.email === 'ana@example.com' && pinfo.methods.map((m) => m.id).join() === 'gcash,ph-bank');
const payReq = (ip) => new Request(`${BASE}/api/pay/order`, { method: 'POST', headers: { 'cf-connecting-ip': ip } });
const payMails = [];
const pmail = async (subject, lines, reply) => payMails.push({ subject, lines, reply });
check('“I’ve paid” without a valid link is refused', (await payOrder(payReq('2.2.2.1'), env.FARM_DB, { ...good, request: 'abcdefghijkmnpqrstuv' }, load, BASE, pmail)).status === 404);
let pay = await payOrder(payReq('2.2.2.1'), env.FARM_DB, { ...good, method: 'ph-bank', request: link.id, amount: '1', product: 'uma-farm-key' }, load, BASE, pmail);
check('a payment is accepted with an RB- number, at the link’s amount and purpose', pay.ok && /^RB-[A-Z2-9]{6}$/.test(pay.order));
check('…and emailed with the amount and what it’s for, with no key steps', payMails[0] && payMails[0].subject.includes('₱1,500.5') && payMails[0].subject.includes('Website work') && !payMails[0].lines.join('\n').includes('Key Maker'));
const prow = (await umaOrders(env.FARM_DB)).find((o) => o.order_no === pay.order);
check('…and listed for the owner with what it was for', prow && prow.product === 'other' && prow.note === 'Website work' && prow.amount === 1500.5);
check('a paid link closes', (await payInfo(env.FARM_DB, load, BASE, link.id)) === null && (await payRequests(env.FARM_DB, BASE)).find((r) => r.id === link.id).order_no === pay.order);
const keyLink = await createPayRequest(env.FARM_DB, load, BASE, { product: 'uma-farm-key' });
check('a key link takes the key’s price', keyLink.ok && (await payInfo(env.FARM_DB, load, BASE, keyLink.id)).request.amount === 499);
check('a link can be cancelled, and then stops working', (await cancelPayRequest(env.FARM_DB, keyLink.id)) && (await payInfo(env.FARM_DB, load, BASE, keyLink.id)) === null);


// ---- Signing out ----
await api('DELETE', 'token', { token: P });
check('signed-out token stops working', (await api('GET', 'me', { token: P })).status === 401);
check('other devices stay signed in', (await api('GET', 'me', { token: M })).status === 200);

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
