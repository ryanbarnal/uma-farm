// Local-first storage in IndexedDB. Works offline in the browser and in the desktop app.
// Several farms can be kept side by side; each has its settings, lists, budgets, stock and records.
//
// For sync, every local change is also noted in a "dirty" list (farm settings or one record, with
// when it changed). sync.js sends those, then merges what other devices changed: per farm and per
// record, the newer change wins.
import { get, set, del, clear } from 'idb-keyval';
import { withDefaults, guessKind as guessKindLazy } from './lists.js';
import { uid, today, prefs } from './util.js';
import { guessCurrency, guessRegion, guessUnits } from './format.js';

const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
const changed = (what) => listeners.forEach((fn) => fn(what));

let farms = [];
let farm = null; // the open farm
let records = [];
let writable = true; // false once a desktop trial has ended
let dirty = {}; // 'farm:<id>' or 'record:<id>' → { kind, id, farm, at, deleted }
let roles = {}; // farm id → 'owner' | 'editor' | 'viewer', for farms synced with an account
let owners = {}; // farm id → owner's email, for farms shared with you

export const state = {
  get farms() {
    return farms;
  },
  get farm() {
    return farm;
  },
  get records() {
    return records;
  },
  /** Your role on the open farm. Farms only on this device are yours. */
  get role() {
    return (farm && roles[farm.id]) || 'owner';
  },
  get owner() {
    return (farm && owners[farm.id]) || '';
  },
  roleOf: (id) => roles[id] || 'owner',
  /** True while the open farm can be changed: the trial or key allows it, and you aren't a viewer. */
  get canEdit() {
    return writable && state.role !== 'viewer';
  },
  /** The trial or key allows changes (e.g. making a new farm of your own). */
  get licensed() {
    return writable;
  },
};
export function setRoles(list) {
  const r = {};
  const o = {};
  for (const f of list) {
    r[f.id] = f.role;
    o[f.id] = f.owner;
  }
  const changedRoles = JSON.stringify(r) !== JSON.stringify(roles);
  roles = r;
  owners = o;
  set('sync:roles', { roles, owners });
  if (changedRoles) changed('license');
}
export const setWritable = (v) => {
  writable = !!v;
  changed('license');
};

function blankFarm(name = 'My farm') {
  return {
    id: uid(),
    name,
    country: guessRegion(),
    currency: guessCurrency(),
    units: guessUnits(),
    yearStart: 1, // month the farm's year starts
    lists: withDefaults(null),
    areas: {}, // crop name → { area, unit, head }
    budgets: [], // { id, crop, cycle, category, amount, year }
    stock: [], // { id, name, unit, low, moves: [{ id, date, qty, note }] }
    created: today(),
    updated: Date.now(),
  };
}

const fill = (f) => {
  f.lists = withDefaults(f.lists);
  f.areas ||= {};
  f.budgets ||= [];
  f.stock ||= [];
  return f;
};

export async function load() {
  farms = (await get('farms')) || [];
  dirty = (await get('sync:dirty')) || {};
  ({ roles = {}, owners = {} } = (await get('sync:roles')) || {});
  if (!farms.length) {
    const f = blankFarm();
    farms = [f];
    await set('farms', farms);
    track('farm', f.id, f.id);
  }
  const id = prefs.get('farm');
  await open(farms.find((f) => f.id === id)?.id || farms[0].id);
}

export async function open(id) {
  farm = fill(farms.find((f) => f.id === id) || farms[0]);
  records = (await get('records:' + farm.id)) || [];
  prefs.set('farm', farm.id);
  changed('farm');
}

// ---- Change tracking for sync ----
let dirtySave = null;
function track(kind, id, farmId, deleted = false) {
  dirty[`${kind}:${id}`] = { kind, id, farm: farmId, at: Date.now(), deleted };
  // Saved, and announced to sync.js, once a burst of changes (an import, say) is over.
  clearTimeout(dirtySave);
  dirtySave = setTimeout(() => {
    set('sync:dirty', dirty);
    changed('local');
  }, 50);
}

async function saveFarms(touched = farm) {
  if (touched) {
    touched.updated = Date.now();
    track('farm', touched.id, touched.id);
  }
  await set('farms', farms);
}
async function saveRecords() {
  await set('records:' + farm.id, records);
}

function guard() {
  if (!state.canEdit) throw new Error('read-only');
}
function guardLicense() {
  if (!writable) throw new Error('read-only');
}

/** Change farm settings, lists, budgets or stock. `fn` edits the farm object in place. */
export async function updateFarm(fn) {
  guard();
  fn(farm);
  await saveFarms();
  changed('farm');
}

export async function addFarm(name) {
  guardLicense();
  const f = blankFarm(name);
  farms.push(f);
  await saveFarms(f);
  await open(f.id);
  return f;
}

export async function deleteFarm(id) {
  guardLicense();
  if ((roles[id] || 'owner') !== 'owner') throw new Error('Only the farm’s owner can delete it. You can leave it instead (Settings → Sharing).');
  if (farms.length < 2) return false;
  const recs = (await get('records:' + id)) || [];
  farms = farms.filter((f) => f.id !== id);
  await set('farms', farms);
  await del('records:' + id);
  track('farm', id, id, true);
  for (const r of recs) track('record', r.id, id, true);
  await open(farms[0].id);
  return true;
}

const clean = (r) => ({
  id: r.id || uid(),
  type: r.type === 'income' ? 'income' : 'expense',
  date: r.date || today(),
  crop: String(r.crop || '').trim(),
  cycle: String(r.cycle || '').trim(),
  category: String(r.category || '').trim(),
  sub: String(r.sub || '').trim(),
  description: String(r.description || '').trim(),
  quantity: r.quantity === '' || r.quantity == null ? null : Number(r.quantity),
  unit: String(r.unit || '').trim(),
  unitPrice: r.unitPrice === '' || r.unitPrice == null ? null : Number(r.unitPrice),
  amount: Math.abs(Number(r.amount) || 0),
  payment: String(r.payment || '').trim(),
  source: String(r.source || '').trim(),
  party: String(r.party || '').trim(),
  notes: String(r.notes || '').trim(),
  updated: Date.now(),
});

/** Add or replace a record. New crops, categories and people are added to the farm's lists. */
export async function saveRecord(r) {
  guard();
  const rec = clean(r);
  const i = records.findIndex((x) => x.id === rec.id);
  if (i >= 0) records[i] = rec;
  else records.push(rec);
  track('record', rec.id, farm.id);
  learn([rec]);
  await saveRecords();
  await saveFarms();
  changed('records');
  return rec;
}

export async function addRecords(list) {
  return upsertRecords(list);
}

/** Adds records, replacing any with the same id (so an import run twice updates instead of doubling). */
export async function upsertRecords(list) {
  guard();
  const recs = list.map(clean);
  const index = new Map(records.map((r, i) => [r.id, i]));
  for (const rec of recs) {
    if (index.has(rec.id)) records[index.get(rec.id)] = rec;
    else {
      index.set(rec.id, records.length);
      records.push(rec);
    }
    track('record', rec.id, farm.id);
  }
  learn(recs);
  await saveRecords();
  await saveFarms();
  changed('records');
  return recs.length;
}

export async function deleteRecord(id) {
  guard();
  records = records.filter((r) => r.id !== id);
  track('record', id, farm.id, true);
  await saveRecords();
  changed('records');
}

/** Rename a crop, category or person everywhere it is used. */
export async function renameEverywhere(field, from, to) {
  guard();
  const now = Date.now();
  for (const r of records)
    if (r[field] === from) {
      r[field] = to;
      r.updated = now;
      track('record', r.id, farm.id);
    }
  await saveRecords();
}

function learn(recs) {
  const L = farm.lists;
  const addTo = (arr, v) => v && !arr.some((x) => String(x.name ?? x).toLowerCase() === v.toLowerCase()) && arr.push(v);
  for (const r of recs) {
    if (r.crop && !L.crops.some((c) => c.name === r.crop)) L.crops.push({ name: r.crop, kind: guessKindLazy(r.crop) });
    if (r.type === 'income') addTo(L.incomeTypes, r.category);
    else if (r.category && !L.categories.some((c) => c.name === r.category)) L.categories.push({ name: r.category, capital: false, subs: r.sub ? [r.sub] : [] });
    else if (r.sub) {
      const c = L.categories.find((x) => x.name === r.category);
      if (c && !c.subs.includes(r.sub)) c.subs.push(r.sub);
    }
    addTo(L.units, r.unit);
    addTo(L.paymentModes, r.payment);
    addTo(L.fundSources, r.source);
    addTo(L.people, r.party);
  }
}

// ---- Backup and restore (all farms, one file) ----
export async function backup() {
  const out = { app: 'uma-farm', version: 1, exported: new Date().toISOString(), farms: [] };
  for (const f of farms) out.farms.push({ ...f, records: (await get('records:' + f.id)) || [] });
  return JSON.stringify(out, null, 1);
}

/** Restores farms from a backup. Farms with the same id are replaced; others are added. */
export async function restore(text) {
  guard();
  const data = JSON.parse(text);
  if (data.app !== 'uma-farm' || !Array.isArray(data.farms)) throw new Error('This is not an Uma Farm backup file.');
  for (const f of data.farms) {
    const { records: recs = [], ...meta } = f;
    meta.updated = Date.now();
    const i = farms.findIndex((x) => x.id === meta.id);
    if (i >= 0) farms[i] = meta;
    else farms.push(meta);
    const cleaned = recs.map(clean);
    await set('records:' + meta.id, cleaned);
    track('farm', meta.id, meta.id);
    for (const r of cleaned) track('record', r.id, meta.id);
  }
  await set('farms', farms);
  await open(data.farms[0].id);
  return data.farms.length;
}

// ================= For sync.js =================
const readRecords = async (farmId) => (farm && farmId === farm.id ? records : (await get('records:' + farmId)) || []);

/** What changed here since the last sync. */
export const pendingChanges = () => Object.values(dirty);

/** The doc to send for one change: the current farm settings or record, or a deletion. */
export async function docFor(change) {
  if (change.kind === 'farm') {
    const f = farms.find((x) => x.id === change.id);
    return f && !change.deleted ? { kind: 'farm', id: f.id, farm: f.id, updated: f.updated || change.at, data: f } : { kind: 'farm', id: change.id, farm: change.id, updated: change.at, deleted: true };
  }
  const r = (await readRecords(change.farm)).find((x) => x.id === change.id);
  return r && !change.deleted
    ? { kind: 'record', id: r.id, farm: change.farm, updated: r.updated || change.at, data: r }
    : { kind: 'record', id: change.id, farm: change.farm, updated: change.at, deleted: true };
}

/** Forget changes that were sent, unless they changed again while sending. */
export async function changesSent(sent) {
  for (const c of sent) {
    const k = `${c.kind}:${c.id}`;
    if (dirty[k] && dirty[k].at === c.at) delete dirty[k];
  }
  await set('sync:dirty', dirty);
}

// The empty starter farm a new install makes. It isn't sent, so it doesn't appear on other devices.
const pristine = async (f) => f.name === 'My farm' && !f.budgets?.length && !f.stock?.length && !(await readRecords(f.id)).length;

/** After the first sync: drop this device's empty starter farm if real farms arrived. */
export async function dropEmptyStarter() {
  if (farms.length < 2) return;
  for (const f of [...farms]) if (await pristine(f)) {
    farms = farms.filter((x) => x.id !== f.id);
    delete dirty[`farm:${f.id}`];
  }
  await set('farms', farms);
  await set('sync:dirty', dirty);
  if (!farms.some((f) => f.id === farm.id)) await open(farms[0].id);
}

/** On first sign-in: send everything on this device. */
export async function markAllForSync() {
  for (const f of farms) {
    if (await pristine(f)) {
      delete dirty[`farm:${f.id}`];
      continue;
    }
    dirty[`farm:${f.id}`] = { kind: 'farm', id: f.id, farm: f.id, at: f.updated || Date.now(), deleted: false };
    for (const r of await readRecords(f.id)) dirty[`record:${r.id}`] = { kind: 'record', id: r.id, farm: f.id, at: r.updated || Date.now(), deleted: false };
  }
  await set('sync:dirty', dirty);
}

/** Removes every farm and record from this browser (web sign-out on a shared computer). */
export async function wipeAll() {
  clearTimeout(dirtySave);
  await clear();
  farms = [];
  records = [];
  dirty = {};
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('uma:')) localStorage.removeItem(k);
  } catch {
    /* private mode */
  }
}

/** A farm you no longer have access to, or that its owner deleted: removed from this device only. */
export async function removeLocalFarm(id) {
  const recs = (await get('records:' + id)) || [];
  farms = farms.filter((f) => f.id !== id);
  for (const k of Object.keys(dirty)) if (dirty[k].farm === id) delete dirty[k];
  for (const r of recs) delete dirty['record:' + r.id];
  delete roles[id];
  await del('records:' + id);
  if (!farms.length) farms = [blankFarm()];
  await set('farms', farms);
  await set('sync:dirty', dirty);
  if (!farm || farm.id === id || !farms.some((f) => f.id === farm.id)) await open(farms[0].id);
  else changed('farm');
}

/** Undo changes the server refused (your role changed): the server's copy replaces this device's. */
export async function replaceFromServer(farmId, docs, refusedIds) {
  const ids = new Set(docs.map((d) => d.id));
  for (const id of refusedIds) delete dirty['record:' + id], delete dirty['farm:' + id];
  await applyRemote(docs, { force: true });
  const list = await readRecords(farmId);
  const gone = refusedIds.filter((id) => !ids.has(id));
  if (gone.length) {
    const keep = list.filter((r) => !gone.includes(r.id));
    if (farm && farm.id === farmId) records = keep;
    await set('records:' + farmId, keep);
  }
  await set('sync:dirty', dirty);
  changed('farm');
}

export async function forgetSyncChanges() {
  dirty = {};
  await set('sync:dirty', dirty);
}

/**
 * Merges docs from other devices. For each farm and record the newer change wins, and a change
 * made here that hasn't been sent yet is kept when it is newer. Works even when the trial has ended.
 */
export async function applyRemote(docs, { force = false } = {}) {
  const touched = new Map(); // farmId → records array to save
  let farmsChanged = false;
  const localAt = (kind, id, current) => (force ? -1 : Math.max(current || 0, dirty[`${kind}:${id}`]?.at || 0));
  // Farms first, so records have somewhere to go.
  for (const d of [...docs].sort((a, b) => (a.kind === 'farm' ? -1 : 0) - (b.kind === 'farm' ? -1 : 0))) {
    if (d.kind === 'farm') {
      const i = farms.findIndex((f) => f.id === d.id);
      const mine = i >= 0 ? farms[i] : null;
      if (d.updated <= localAt('farm', d.id, mine?.updated)) continue;
      if (d.deleted) {
        if (i >= 0 && farms.length > 1) {
          farms.splice(i, 1);
          await del('records:' + d.id);
          farmsChanged = true;
        }
      } else if (d.data && typeof d.data === 'object') {
        const f = fill({ ...d.data, id: d.id, updated: d.updated });
        if (i >= 0) farms[i] = f;
        else farms.push(f);
        if (farm && farm.id === d.id) farm = f;
        farmsChanged = true;
      }
      continue;
    }
    if (!farms.some((f) => f.id === d.farm)) continue; // its farm was deleted
    if (!touched.has(d.farm)) touched.set(d.farm, await readRecords(d.farm));
    const list = touched.get(d.farm);
    const i = list.findIndex((r) => r.id === d.id);
    if (d.updated <= localAt('record', d.id, i >= 0 ? list[i].updated : 0)) continue;
    if (d.deleted) {
      if (i >= 0) list.splice(i, 1);
    } else if (d.data && typeof d.data === 'object') {
      const r = { ...d.data, id: d.id, updated: d.updated };
      if (i >= 0) list[i] = r;
      else list.push(r);
    }
  }
  for (const [farmId, list] of touched) await set('records:' + farmId, list);
  if (farmsChanged) await set('farms', farms);
  if (farm && !farms.some((f) => f.id === farm.id)) await open(farms[0].id);
  else if (farmsChanged || touched.has(farm?.id)) changed('farm');
  return touched.size || farmsChanged;
}
