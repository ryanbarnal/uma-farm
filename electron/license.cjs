// Trial and activation for the Uma Farm desktop app.
//
// The trial starts the first time the app runs and lasts 30 days. After that records can still be
// viewed, printed and exported, but not changed, until a product key is entered. Keys are checked
// offline against the public key in license-public-key.cjs; they are made with the Uma Farm Key
// Maker, which is kept in a separate private repository.
//
// The trial start is kept in several places and the earliest wins, and the latest date ever seen is
// remembered, so reinstalling or moving the clock back does not restart the trial. This deters
// casual resets; it is not meant to stop someone determined.
//
// One activation covers the whole computer: the key (and the trial) is also kept in a folder that
// every user account on the computer can read and write, so another user doesn't need to enter the
// key again:
//   Windows  C:\ProgramData\Uma Farm\license.json   (the app gives the Users group Modify on it)
//   macOS    /Users/Shared/Uma Farm/license.json     (files made readable and writable by all)
//   Linux    /var/lib/uma-farm/license.json          (made by the .deb installer; not for AppImage)
// If that folder can't be used, the user's own copies still work for that user.
const { app } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { createPublicKey, verify, createHmac } = require('node:crypto');
const PUBLIC_KEY_DER = require('./license-public-key.cjs');

const TRIAL_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;
const SEAL = 'uma-farm/trial/v1';
const PREFIX = 'UMA1-';

const testing = !app.isPackaged;
const now = () => (testing && process.env.UMA_TEST_NOW ? Number(process.env.UMA_TEST_NOW) : Date.now());

/** The folder shared by every user account on this computer, or null where there is none. */
function machineDir() {
  const base = testing && process.env.UMA_LICENSE_DIR;
  if (base) return process.env.UMA_TEST_NO_MACHINE ? null : path.join(base, 'machine');
  if (process.platform === 'win32') return path.join(process.env.ProgramData || 'C:\\ProgramData', 'Uma Farm');
  if (process.platform === 'darwin') return '/Users/Shared/Uma Farm';
  return '/var/lib/uma-farm';
}

function stores() {
  const base = testing && process.env.UMA_LICENSE_DIR;
  // UMA_TEST_USER lets the tests act as a second user account on the same computer.
  const user = base ? path.join(base, process.env.UMA_TEST_USER || 'user1') : null;
  const own = user
    ? [path.join(user, 'a', 'license.json'), path.join(user, 'b', '.uma-farm-trial')]
    : [path.join(app.getPath('userData'), 'license.json'), path.join(os.homedir(), '.uma-farm-trial')];
  const m = machineDir();
  return m ? [...own, path.join(m, 'license.json')] : own;
}

const isMachine = (file) => {
  const m = machineDir();
  return !!m && path.dirname(file) === m;
};

/** Makes the shared folder (once) so that every user account can read and write it. */
function prepareMachineDir(dir) {
  if (fs.existsSync(dir)) return;
  // On Linux the .deb installer makes /var/lib/uma-farm; without it (AppImage) there is no shared folder.
  if (process.platform === 'linux' && !(testing && process.env.UMA_LICENSE_DIR)) return;
  fs.mkdirSync(dir, { recursive: true });
  try {
    if (process.platform === 'win32') {
      // Users (S-1-5-32-545, any language): Modify, for this folder and the files in it.
      execFileSync('icacls', [dir, '/grant', '*S-1-5-32-545:(OI)(CI)M'], { windowsHide: true, stdio: 'ignore', timeout: 10000 });
    } else {
      fs.chmodSync(dir, 0o777);
    }
  } catch {
    /* other users can still read it; only this user can change it */
  }
}

// `removed` (the key last removed from this computer) is sealed only when present, so files written
// by older versions still check out.
const seal = (o) =>
  createHmac('sha256', SEAL)
    .update(`${o.start}|${o.last}|${o.key || ''}${o.removed ? `|${o.removed}` : ''}`)
    .digest('hex')
    .slice(0, 24);

function read(file) {
  try {
    const o = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (typeof o.start !== 'number' || o.seal !== seal(o)) return { tampered: true };
    return o;
  } catch {
    return null;
  }
}

/** Writes every store; returns false when the shared (machine) one couldn't be written. */
function write(state) {
  const o = { start: state.start, last: state.last, key: state.key || null };
  if (state.removed) o.removed = state.removed;
  o.seal = seal(o);
  let machineOk = true;
  for (const file of stores()) {
    const shared = isMachine(file);
    try {
      if (shared) prepareMachineDir(path.dirname(file));
      else fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(o));
      if (shared && process.platform !== 'win32') {
        try {
          fs.chmodSync(file, 0o666);
        } catch {
          /* made by another user: already shared */
        }
      }
    } catch {
      /* a store we cannot write is skipped; the others still count */
      if (shared) machineOk = false;
    }
  }
  return machineOk;
}

function load() {
  const files = stores();
  const found = files.map(read);
  const good = found.filter((o) => o && !o.tampered);
  const t = now();
  if (!good.length) {
    // An edited file counts as an expired trial rather than a fresh one.
    const tampered = found.some((o) => o?.tampered);
    const state = { start: tampered ? t - TRIAL_DAYS * DAY : t, last: t, key: null };
    write(state);
    return state;
  }
  // The shared copy decides the key for the whole computer. A key only in this user's own files
  // (activated before keys were shared) is kept and shared, unless it is the one that was removed.
  const machine = found.find((o, i) => o && !o.tampered && isMachine(files[i]));
  const own = good.find((o) => o !== machine && o.key)?.key || null;
  const removed = machine ? machine.removed || null : null;
  const key = machine?.key || (own && own !== removed ? own : null);
  const state = {
    start: Math.min(...good.map((o) => o.start)),
    last: Math.max(t, ...good.map((o) => o.last || 0)),
    key,
    removed: key ? null : removed,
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
  s.removed = null;
  write(s);
  return { ok: true, status: status() };
}

/** Removes the key from this computer, for every user account. */
function deactivate() {
  const s = load();
  // Remember which key was removed, so a copy left in another user's files can't bring it back.
  s.removed = s.key || s.removed;
  s.key = null;
  const machineOk = write(s);
  const st = status();
  // The shared copy couldn't be changed (no permission), so the key is still there.
  if (st.state === 'active' && !machineOk) return { ...st, removeFailed: true };
  return st;
}

function setupLicense(ipcMain) {
  ipcMain.handle('license-status', () => status());
  ipcMain.handle('license-activate', (_e, key) => activate(key));
  ipcMain.handle('license-deactivate', () => deactivate());
}

module.exports = { setupLicense, status, checkKey, TRIAL_DAYS };
