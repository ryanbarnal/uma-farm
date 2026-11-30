// Local-first storage in IndexedDB. Works offline in the browser and in the desktop app.
// Several farms can be kept side by side; each has its settings, lists, budgets, stock and records.
import { get, set, del } from 'idb-keyval';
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
  get canEdit() {
    return writable;
  },
};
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

export async function load() {
  farms = (await get('farms')) || [];
  if (!farms.length) {
    farms = [blankFarm()];
    await set('farms', farms);
  }
  const id = prefs.get('farm');
  await open(farms.find((f) => f.id === id)?.id || farms[0].id);
}

export async function open(id) {
  farm = farms.find((f) => f.id === id) || farms[0];
  farm.lists = withDefaults(farm.lists);
  farm.areas ||= {};
  farm.budgets ||= [];
  farm.stock ||= [];
  records = (await get('records:' + farm.id)) || [];
  prefs.set('farm', farm.id);
  changed('farm');
}

async function saveFarms() {
  farm.updated = Date.now();
  await set('farms', farms);
}
async function saveRecords() {
  await set('records:' + farm.id, records);
}

function guard() {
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
  guard();
  const f = blankFarm(name);
  farms.push(f);
  await set('farms', farms);
  await open(f.id);
  return f;
}

export async function deleteFarm(id) {
  guard();
  if (farms.length < 2) return false;
  farms = farms.filter((f) => f.id !== id);
  await set('farms', farms);
  await del('records:' + id);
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
  learn([rec]);
  await saveRecords();
  await saveFarms();
  changed('records');
  return rec;
}

export async function addRecords(list) {
  guard();
  const recs = list.map(clean);
  records.push(...recs);
  learn(recs);
  await saveRecords();
  await saveFarms();
  changed('records');
  return recs.length;
}

export async function deleteRecord(id) {
  guard();
  records = records.filter((r) => r.id !== id);
  await saveRecords();
  changed('records');
}

/** Rename a crop, category or person everywhere it is used. */
export async function renameEverywhere(field, from, to) {
  guard();
  for (const r of records) if (r[field] === from) r[field] = to;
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
    const i = farms.findIndex((x) => x.id === meta.id);
    if (i >= 0) farms[i] = meta;
    else farms.push(meta);
    await set('records:' + meta.id, recs.map(clean));
  }
  await set('farms', farms);
  await open(data.farms[0].id);
  return data.farms.length;
}
