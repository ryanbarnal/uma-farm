// Sync between devices through the ryanbarnal.com account, and the one-click farm tracker import.
// Optional: without signing in, Uma Farm stays entirely on this device.
//
// Signing in: the app makes a random link code and opens ryanbarnal.com/farm/app/api/uma-link in
// a browser. You sign in there with your email (the farm tracker's sign-in) and confirm that the
// page shows the same 6-character code as the app. The app then receives its own sign-in token.
import { get, set, del } from 'idb-keyval';
import * as store from './store.js';

// VITE_UMA_SITE points a development build at a local test server (tests/sync-dev-server.mjs).
const SITE = import.meta.env.VITE_UMA_SITE || 'https://ryanbarnal.com';
const API = location.origin === SITE ? '/uma-farm/api/' : `${SITE}/uma-farm/api/`;
const EVERY_MS = 2 * 60 * 1000;
const AFTER_CHANGE_MS = 4000;

let meta = null; // { token, email, cursor, last, error }
let running = null;
let timer = null;
const listeners = new Set();
export const onSyncChange = (fn) => listeners.add(fn);
const emit = () => listeners.forEach((fn) => fn(status()));

export const status = () => ({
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
      // Send in chunks the server accepts, then fetch until there's nothing more.
      let changes = store.pendingChanges();
      let since = meta.cursor || 0;
      do {
        const chunk = changes.slice(0, 200);
        const push = await Promise.all(chunk.map((c) => store.docFor(c)));
        const res = await call('sync', { method: 'POST', body: { since, push } });
        await store.changesSent(chunk);
        await store.applyRemote(res.docs || []);
        since = res.cursor;
        meta.cursor = since;
        await set('sync:meta', meta);
        changes = changes.slice(200);
        if (!changes.length && res.more) continue;
        if (!changes.length) break;
      } while (true);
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
        await store.dropEmptyStarter();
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
