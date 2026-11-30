// Trial and activation for the Uma Farm desktop app.
//
// The trial starts the first time the app runs and lasts 30 days. After that records can still be
// viewed, printed and exported, but not changed, until a product key is entered. Keys are checked
// offline against the public key in license-public-key.cjs; they are made with the Uma Farm Key
// Maker (keymaker/) or scripts/license.mjs.
//
// The trial start is kept in two places and the earliest wins, and the latest date ever seen is
// remembered, so reinstalling or moving the clock back does not restart the trial. This deters
// casual resets; it is not meant to stop someone determined.
const { app } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { createPublicKey, verify, createHmac } = require('node:crypto');
const PUBLIC_KEY_DER = require('./license-public-key.cjs');

const TRIAL_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;
const SEAL = 'uma-farm/trial/v1';
const PREFIX = 'UMA1-';

const testing = !app.isPackaged;
const now = () => (testing && process.env.UMA_TEST_NOW ? Number(process.env.UMA_TEST_NOW) : Date.now());

function stores() {
  const base = testing && process.env.UMA_LICENSE_DIR;
  return base
    ? [path.join(base, 'a', 'license.json'), path.join(base, 'b', '.uma-farm-trial')]
    : [path.join(app.getPath('userData'), 'license.json'), path.join(os.homedir(), '.uma-farm-trial')];
}

const seal = (o) => createHmac('sha256', SEAL).update(`${o.start}|${o.last}|${o.key || ''}`).digest('hex').slice(0, 24);

function read(file) {
  try {
    const o = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (typeof o.start !== 'number' || o.seal !== seal(o)) return { tampered: true };
    return o;
  } catch {
    return null;
  }
}

function write(state) {
  const o = { start: state.start, last: state.last, key: state.key || null };
  o.seal = seal(o);
  for (const file of stores()) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(o));
    } catch {
      /* a store we cannot write is skipped; the other one still counts */
    }
  }
}

function load() {
  const found = stores().map(read);
  const good = found.filter((o) => o && !o.tampered);
  const t = now();
  if (!good.length) {
    // An edited file counts as an expired trial rather than a fresh one.
    const tampered = found.some((o) => o?.tampered);
    const state = { start: tampered ? t - TRIAL_DAYS * DAY : t, last: t, key: null };
    write(state);
    return state;
  }
  const state = {
    start: Math.min(...good.map((o) => o.start)),
    last: Math.max(t, ...good.map((o) => o.last || 0)),
    key: good.find((o) => o.key)?.key || null,
  };
  write(state);
  return state;
}

let publicKey = null;
function checkKey(key) {
  const der = (testing && process.env.UMA_TEST_PUBLIC_KEY) || PUBLIC_KEY_DER;
  publicKey ||= createPublicKey({ key: Buffer.from(der, 'base64'), format: 'der', type: 'spki' });
  const m = String(key || '').trim().replace(/\s+/g, '').match(/^UMA1-([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/);
  if (!m) return { ok: false, reason: `That does not look like an Uma Farm product key. Keys start with ${PREFIX}` };
  const body = Buffer.from(m[1], 'base64url');
  let good = false;
  try {
    good = verify(null, body, publicKey, Buffer.from(m[2], 'base64url'));
  } catch {
    good = false;
  }
  if (!good) return { ok: false, reason: 'This key is not valid. Check that it was copied completely.' };
  try {
    const lic = JSON.parse(body.toString('utf8'));
    if (lic.p && lic.p !== 'uma-farm') return { ok: false, reason: 'This key is for a different app.' };
    return { ok: true, key: `${PREFIX}${m[1]}.${m[2]}`, license: lic };
  } catch {
    return { ok: false, reason: 'This key is damaged. Copy it again from the original message.' };
  }
}

function status() {
  const s = load();
  if (s.key) {
    const k = checkKey(s.key);
    if (k.ok) return { state: 'active', name: k.license.n, email: k.license.e, id: k.license.id, since: k.license.d, devices: k.license.dv || 3 };
  }
  const used = Math.max(0, s.last - s.start);
  const daysLeft = Math.max(0, TRIAL_DAYS - Math.floor(used / DAY));
  if (daysLeft > 0) return { state: 'trial', daysLeft, endsOn: new Date(s.start + TRIAL_DAYS * DAY).toLocaleDateString('en-CA'), trialDays: TRIAL_DAYS };
  return { state: 'expired', trialDays: TRIAL_DAYS };
}

function activate(key) {
  const k = checkKey(key);
  if (!k.ok) return { ok: false, reason: k.reason };
  const s = load();
  s.key = k.key;
  write(s);
  return { ok: true, status: status() };
}

function deactivate() {
  const s = load();
  s.key = null;
  write(s);
  return status();
}

function setupLicense(ipcMain) {
  ipcMain.handle('license-status', () => status());
  ipcMain.handle('license-activate', (_e, key) => activate(key));
  ipcMain.handle('license-deactivate', () => deactivate());
}

module.exports = { setupLicense, status, checkKey, TRIAL_DAYS };
