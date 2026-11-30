// Tests the website's Uma Farm sync code (uma-sync.js) against a real SQLite database that behaves
// like Cloudflare D1.
//   node tests/sync-server.mjs [path to uma-sync.js]
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const file = process.argv[2] || path.resolve('..', 'RyanBarnal-Website', 'ryanbarnal-website', 'ryanbarnal-website', 'uma-sync.js');
const { handleUmaApi, handleUmaLinkPage } = await import(pathToFileURL(file).href);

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
          return /^\s*(select|.*returning)/is.test(s.sql) ? { results: st.all(...s.args) } : { meta: { changes: Number(st.run(...s.args).changes) } };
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
// The farm tracker's tables, with one owner's records and a farm shared with another member.
sqlite.exec(`CREATE TABLE farm_entries (id INTEGER PRIMARY KEY, owner TEXT, date TEXT, season TEXT, crop TEXT, category TEXT, subcategory TEXT, description TEXT, type TEXT, quantity REAL, unit TEXT, unit_price REAL, amount REAL, payment_mode TEXT, paid_from TEXT, party TEXT, notes TEXT);
  CREATE TABLE farm_lists (owner TEXT PRIMARY KEY, data TEXT);
  CREATE TABLE farm_shares (owner TEXT, member TEXT, role TEXT);
  INSERT INTO farm_entries VALUES (1,'maria@example.com','2026-02-01','Cycle 1','Corn','Production Supplies','Fertilizers','Urea','expense',4,'bag',1500,6000,'Cash','Farm Income','','');
  INSERT INTO farm_entries VALUES (2,'maria@example.com','2026-05-20','Cycle 1','Corn','Harvest Sale','','Corn grain','income',2000,'kg',18,36000,'','','Mill','');
  INSERT INTO farm_entries VALUES (3,'juan@example.com','2026-03-01','','Farm-wide','Admin & Utilities','Electricity','Bill','expense',null,'',null,800,'','','','');
  INSERT INTO farm_lists VALUES ('maria@example.com','{"crops":[{"name":"Corn","kind":"cycle"}]}');
  INSERT INTO farm_shares VALUES ('juan@example.com','maria@example.com','viewer');`);
const trackerRead = async (db, owner) => ({
  entries: sqlite.prepare('SELECT * FROM farm_entries WHERE owner = ? ORDER BY date').all(owner),
  lists: JSON.parse(sqlite.prepare('SELECT data FROM farm_lists WHERE owner = ?').get(owner)?.data || 'null'),
});

const BASE = 'https://ryanbarnal.com';
async function api(method, route, { token, body, origin = 'app://uma-farm' } = {}) {
  const req = new Request(`${BASE}/uma-farm/api/${route}`, {
    method,
    headers: { origin, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const res = await handleUmaApi(req, env, new URL(req.url), trackerRead);
  return { status: res.status, headers: res.headers, json: res.status === 204 ? null : await res.json() };
}
const page = (title, body) => new Response(`<h1>${title}</h1>${body}`);
async function confirm(code, email) {
  const url = `${BASE}/farm/app/api/uma-link?code=${code}`;
  const get = await handleUmaLinkPage(new Request(url), env, new URL(url), { email }, page);
  const shown = await get.text();
  const post = await handleUmaLinkPage(new Request(url, { method: 'POST', headers: { origin: BASE } }), env, new URL(url), { email }, page);
  return { shown, done: await post.text() };
}
const newCode = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
async function signIn(email) {
  const code = newCode();
  const pending = await api('POST', 'link/claim', { body: { code } });
  const { shown } = await confirm(code, email);
  const got = await api('POST', 'link/claim', { body: { code, device: 'test' } });
  return { code, pending, shown, got };
}

let failed = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${extra && !cond ? ' · ' + extra : ''}`);
  if (!cond) failed++;
};

// ---- Sign-in ----
const a = await signIn('maria@example.com');
check('claim waits until the link is confirmed', a.pending.json.pending === true);
check('confirm page shows the pairing code', a.shown.includes(a.code.slice(0, 6).toUpperCase()));
check('confirmed link gives a token', a.got.status === 200 && a.got.json.token && a.got.json.email === 'maria@example.com', JSON.stringify(a.got.json));
const again = await api('POST', 'link/claim', { body: { code: a.code } });
check('a link code works only once', again.status === 410);
const reuse = await confirm(a.code, 'eve@example.com');
check('a used link cannot be confirmed again by someone else', /already used/i.test(reuse.shown) && /already used/i.test(reuse.done));
const crossSite = await handleUmaLinkPage(new Request(`${BASE}/farm/app/api/uma-link?code=${newCode()}`, { method: 'POST', headers: { origin: 'https://evil.example' } }), env, new URL(`${BASE}/farm/app/api/uma-link?code=${newCode()}`), { email: 'maria@example.com' }, page);
check('confirm from another site is blocked', /blocked/i.test(await crossSite.text()));
check('no token: 401', (await api('GET', 'me')).status === 401);
check('wrong token: 401', (await api('GET', 'me', { token: 'x'.repeat(43) })).status === 401);
const A = a.got.json.token;
check('token works', (await api('GET', 'me', { token: A })).json.email === 'maria@example.com');
const pre = await api('OPTIONS', 'sync', { origin: 'app://uma-farm' });
check('CORS preflight allows the desktop app', pre.status === 204 && pre.headers.get('access-control-allow-origin') === 'app://uma-farm');
const preBad = await api('OPTIONS', 'sync', { origin: 'https://evil.example' });
check('CORS preflight refuses other sites', !preBad.headers.get('access-control-allow-origin'));

// ---- Sync between two devices of the same person ----
const B = (await signIn('maria@example.com')).got.json.token;
const farm = { kind: 'farm', id: 'farm0001', updated: 100, data: { id: 'farm0001', name: 'Maria farm' } };
const r1 = { kind: 'record', id: 'rec00001', farm: 'farm0001', updated: 100, data: { id: 'rec00001', amount: 50 } };
let s = await api('POST', 'sync', { token: A, body: { since: 0, push: [farm, r1] } });
check('device A pushes 2 docs', s.json.accepted === 2 && s.json.docs.length === 2, JSON.stringify(s.json));
const cursorA = s.json.cursor;
s = await api('POST', 'sync', { token: B, body: { since: 0, push: [] } });
check('device B pulls them', s.json.docs.length === 2 && s.json.docs.find((d) => d.id === 'rec00001').data.amount === 50);
let cursorB = s.json.cursor;
s = await api('POST', 'sync', { token: B, body: { since: cursorB, push: [{ ...r1, updated: 50, data: { ...r1.data, amount: 1 } }] } });
check('an older change does not overwrite a newer one', s.json.accepted === 0);
s = await api('POST', 'sync', { token: B, body: { since: cursorB, push: [{ ...r1, updated: 200, data: { ...r1.data, amount: 75 } }] } });
check('a newer change wins', s.json.accepted === 1);
cursorB = s.json.cursor;
s = await api('POST', 'sync', { token: A, body: { since: cursorA, push: [] } });
check('device A gets only what changed since it last synced', s.json.docs.length === 1 && s.json.docs[0].data.amount === 75, JSON.stringify(s.json.docs));
s = await api('POST', 'sync', { token: A, body: { since: s.json.cursor, push: [{ ...r1, updated: 300, deleted: true }] } });
s = await api('POST', 'sync', { token: B, body: { since: cursorB, push: [] } });
check('deletions sync', s.json.docs.length === 1 && s.json.docs[0].deleted === true && s.json.docs[0].data === null);

// ---- Accounts are kept apart ----
const E = (await signIn('eve@example.com')).got.json.token;
s = await api('POST', 'sync', { token: E, body: { since: 0, push: [] } });
check('another account sees none of these docs', s.json.docs.length === 0);
s = await api('POST', 'sync', { token: E, body: { since: 0, push: [{ ...r1, updated: 999, data: { hacked: true } }] } });
s = await api('POST', 'sync', { token: B, body: { since: 0, push: [] } });
check('another account cannot change these docs', !s.json.docs.some((d) => d.data && d.data.hacked));

// ---- Paging and limits ----
const many = Array.from({ length: 200 }, (_, i) => ({ kind: 'record', id: `bulk${String(i).padStart(4, '0')}`, farm: 'farm0001', updated: 1000 + i, data: { i } }));
for (let k = 0; k < 6; k++) await api('POST', 'sync', { token: A, body: { since: 0, push: many.map((d) => ({ ...d, id: d.id + k, updated: d.updated + k * 1000 })) } });
let all = [], since = 0, rounds = 0, more = true;
while (more && rounds < 10) {
  const r = await api('POST', 'sync', { token: B, body: { since, push: [] } });
  all.push(...r.json.docs);
  since = r.json.cursor;
  more = r.json.more;
  rounds++;
}
check('large pulls come in pages', rounds === 2 && new Set(all.map((d) => d.id)).size === 1202, `rounds ${rounds}, docs ${all.length}`);
check('too many changes at once is refused', (await api('POST', 'sync', { token: A, body: { since: 0, push: Array(201).fill(r1) } })).status === 400);
check('bad ids are ignored', (await api('POST', 'sync', { token: A, body: { since: 0, push: [{ kind: 'record', id: "x'; DROP", updated: 5, data: {} }] } })).json.accepted === 0);

// ---- Farm tracker import ----
let t = await api('GET', 'tracker', { token: A });
check('tracker gives your own records and lists', t.json.entries.length === 2 && t.json.lists.crops[0].name === 'Corn' && t.json.shared.length === 1, JSON.stringify(t.json).slice(0, 200));
t = await api('GET', 'tracker?farm=juan@example.com', { token: A });
check('tracker gives a farm shared with you', t.status === 200 && t.json.entries.length === 1 && t.json.owner === 'juan@example.com');
t = await api('GET', 'tracker?farm=juan@example.com', { token: E });
check('tracker refuses a farm not shared with you', t.status === 403);

// ---- Signing out ----
await api('DELETE', 'token', { token: B });
check('signed-out token stops working', (await api('GET', 'me', { token: B })).status === 401);
check('other devices stay signed in', (await api('GET', 'me', { token: A })).status === 200);

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
