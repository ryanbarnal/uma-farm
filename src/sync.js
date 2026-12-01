// Sync between devices through the ryanbarnal.com account, and the one-click farm tracker import.
// Optional: without signing in, Uma Farm stays entirely on this device.
//
// Signing in: the app makes a random link code and opens ryanbarnal.com/farm/app/api/uma-link in
// a browser. You sign in there with your email (the farm tracker's sign-in) and confirm that the
// page shows the same 6-character code as the app. The app then receives its own sign-in token.
import { get, set, del } from 'idb-keyval';
import * as store from './store.js';

// VITE_UMA_SITE points a development build at a local test server (tests/sync-dev-server.mjs).
// 'same-origin' makes a test build act as if it were served by ryanbarnal.com from wherever it is.
const SITE = import.meta.env.VITE_UMA_SITE === 'same-origin' ? location.origin : import.meta.env.VITE_UMA_SITE || 'https://ryanbarnal.com';
const API = location.origin === SITE ? '/uma-farm/api/' : `${SITE}/uma-farm/api/`;
const EVERY_MS = 2 * 60 * 1000;
const AFTER_CHANGE_MS = 4000;

let meta = null; // { token, email, cursor, last, error }
let running = null;
let timer = null;
const listeners = new Set();
export const onSyncChange = (fn) => listeners.add(fn);
const emit = () => listeners.forEach((fn) => fn(status()));

/** The site's public API (no sign-in), e.g. for buying a key. */
export async function publicApi(path, body) {
  const r = await fetch(API + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Something went wrong. Try again.'), { errors: j.errors || {} });
  return j;
}

export const status = () => ({
  web: WEB,
  signedIn: !!meta?.token,
  email: meta?.email || '',
  last: meta?.last || 0,
  busy: !!running,
  error: meta?.error || '',
  pending: store.pendingChanges().length,
});

async function call(path, { method = 'GET', body, token = meta?.token } = {}) {
  const r = await fetch(API + path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && token) {
    await signOutHere();
    if (WEB) goToSignIn();
    throw new Error('You were signed out. Sign in again to keep syncing.');
  }
  if (!r.ok) throw new Error(j.error || `Sync failed (${r.status}).`);
  return j;
}

let listening = false;
export async function init() {
  meta = (await get('sync:meta')) || null;
  if (meta?.token) startLoops();
}

// ---- The web app on ryanbarnal.com: signing in is required ----
// The site lets /uma-farm/app/ open only after signing in with email and a one-time PIN (Cloudflare
// Access, the farm tracker's sign-in). That sets a session cookie; the app swaps it for a sync token,
// so the web app always syncs. The desktop app keeps sign-in optional.
export const WEB = location.origin === SITE && !window.desktop;
const goToSignIn = () => location.replace(`/farm/app/api/uma-login?return=${encodeURIComponent(location.pathname)}`);

/** Web app only: makes sure someone is signed in. Returns false while it sends them to sign in. */
export async function ensureWebSignIn() {
  if (!WEB) return true;
  meta = (await get('sync:meta')) || null;
  if (meta?.token) return true;
  let r;
  try {
    r = await fetch(API + 'session', { headers: { 'X-Uma-App': '1' }, credentials: 'same-origin' });
  } catch {
    throw new Error('Connect to the internet to sign in to Uma Farm.');
  }
  if (r.status === 401) {
    goToSignIn();
    return false;
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.token) throw new Error(j.error || 'Sign-in didn’t work. Reload the page to try again.');
  meta = { token: j.token, email: j.email, cursor: 0, last: 0, error: '' };
  await set('sync:meta', meta);
  await store.markAllForSync();
  return true;
}

/** Web app only: sends any last changes, signs out, and clears this browser's copy of the farms. */
export async function webSignOut() {
  await syncNow();
  try {
    await fetch(API + 'logout', { method: 'POST', headers: { 'X-Uma-App': '1', ...(meta?.token ? { Authorization: `Bearer ${meta.token}` } : {}) }, credentials: 'same-origin' });
  } catch {
    /* signed out here either way */
  }
  meta = null;
  await store.wipeAll();
  // Also ends the email sign-in for the site, so the next person on this computer must sign in.
  location.replace('/cdn-cgi/access/logout');
}

function startLoops() {
  if (listening) return syncNow();
  listening = true;
  store.onChange((what) => {
    if (what === 'local' && meta?.token) {
      clearTimeout(timer);
      timer = setTimeout(() => syncNow(), AFTER_CHANGE_MS);
      emit();
    }
  });
  setInterval(() => meta?.token && document.visibilityState !== 'hidden' && syncNow(), EVERY_MS);
  window.addEventListener('online', () => syncNow());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && syncNow());
  return syncNow();
}

/** Sends this device's changes and merges everyone else's. Safe to call often. */
export function syncNow() {
  if (!meta?.token) return Promise.resolve(false);
  if (running) return running;
  running = (async () => {
    emit();
    try {
      // A device on an older sync version starts over (newer change still wins, so nothing is lost).
      if (meta.epoch !== EPOCH) {
        meta.cursor = 0;
        meta.known = [];
        meta.epoch = EPOCH;
      }
      // Send in chunks the server accepts, then fetch until there's nothing more.
      let changes = store.pendingChanges();
      let since = meta.cursor || 0;
      const first = !since;
      let farms = null;
      const refused = new Map(); // farm id → ids the server refused (your role on it changed)
      do {
        const chunk = changes.slice(0, 200);
        const push = await Promise.all(chunk.map((c) => store.docFor(c)));
        const res = await call('sync', { method: 'POST', body: { since, push, epoch: EPOCH } });
        await store.changesSent(chunk);
        for (const r of res.rejected || []) refused.set(r.farm, [...(refused.get(r.farm) || []), r.id]);
        await store.applyRemote(res.docs || []);
        if (res.farms) farms = res.farms;
        since = res.cursor;
        meta.cursor = since;
        await set('sync:meta', meta);
        changes = changes.slice(200);
        if (!changes.length && res.more) continue;
        if (!changes.length) break;
      } while (true);
      if (farms) await farmsChanged(farms, refused);
      if (first) await store.dropEmptyStarter();
      meta.last = Date.now();
      meta.error = '';
      await set('sync:meta', meta);
      return true;
    } catch (e) {
      if (meta) {
        meta.error = navigator.onLine === false ? 'Offline. Changes are kept and sent when you’re back online.' : e.message;
        await set('sync:meta', meta);
      }
      return false;
    } finally {
      running = null;
      emit();
    }
  })();
  return running;
}

const EPOCH = 2; // sync version 2: shared farms

// After a sync: the farms this account belongs to, with your role on each.
async function farmsChanged(farms, refused) {
  store.setRoles(farms);
  const ids = new Set(farms.map((f) => f.id));
  const local = new Set(store.state.farms.map((f) => f.id));
  const pending = new Set(store.pendingChanges().filter((c) => c.kind === 'farm').map((c) => c.id));
  // Newly shared with you: fetch the whole farm.
  for (const f of farms) if (!local.has(f.id)) await fetchFarm(f.id);
  // No longer shared with you, or deleted by its owner: remove it from this device.
  for (const id of meta.known || []) if (!ids.has(id) && local.has(id) && !pending.has(id)) await store.removeLocalFarm(id);
  // Changes refused because your role changed: put back the farm's own copy.
  for (const [farm, refusedIds] of refused) if (ids.has(farm)) await store.replaceFromServer(farm, await fetchFarm(farm, false), refusedIds);
  meta.known = [...ids];
  await set('sync:meta', meta);
}

async function fetchFarm(farm, apply = true) {
  const docs = [];
  let after = 0;
  for (let guard = 0; guard < 200; guard++) {
    const res = await call('farm-docs', { method: 'POST', body: { farm, after } });
    docs.push(...res.docs);
    after = res.after;
    if (!res.more) break;
  }
  if (apply) await store.applyRemote(docs);
  return docs;
}

// ---- Sharing a farm (its owner) ----
export const members = (farm) => call(`members?farm=${encodeURIComponent(farm)}`);
export const share = (farm, email, role) => call('members', { method: 'POST', body: { farm, email, role } });
export const unshare = (farm, email) => call('members', { method: 'DELETE', body: { farm, email } });

// ---- Signing in and out ----
const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Starts a sign-in. Returns { code, pairing, url, wait() } — wait() resolves when it finishes. */
export function startSignIn() {
  const code = hex(32);
  let stop = false;
  const wait = async () => {
    const until = Date.now() + 10 * 60 * 1000;
    while (!stop && Date.now() < until) {
      await new Promise((r) => setTimeout(r, 2500));
      if (stop) break;
      let res;
      try {
        res = await call('link/claim', { method: 'POST', body: { code, device: window.desktop ? 'Desktop app' : 'Web app' }, token: null });
      } catch (e) {
        if (/expired|used/i.test(e.message)) throw e;
        continue; // offline for a moment: keep waiting
      }
      if (res.token) {
        meta = { token: res.token, email: res.email, cursor: 0, last: 0, error: '' };
        await set('sync:meta', meta);
        await store.markAllForSync();
        emit();
        await startLoops();
        return res.email;
      }
    }
    if (!stop) throw new Error('The sign-in took too long. Try again.');
    return null;
  };
  return { code, pairing: code.slice(0, 6).toUpperCase(), url: `${SITE}/farm/app/api/uma-link?code=${code}`, wait, cancel: () => (stop = true) };
}

async function signOutHere() {
  meta = null;
  await del('sync:meta');
  await store.forgetSyncChanges();
  emit();
}

/** Signs this device out. Records stay on this device. */
export async function signOut() {
  try {
    if (meta?.token) await call('token', { method: 'DELETE' });
  } catch {
    /* signed out here either way */
  }
  await signOutHere();
}

// ---- Farm tracker import ----
/** The signed-in account's farm tracker records (or a farm shared with it). */
export const trackerData = (owner = '') => call('tracker' + (owner ? `?farm=${encodeURIComponent(owner)}` : ''));
