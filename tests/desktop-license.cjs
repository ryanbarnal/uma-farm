// Runs inside Electron: checks the trial, expiry, tamper handling and product-key activation.
//   npx electron tests/desktop-license.cjs
const { app, ipcMain } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { generateKeyPairSync } = require('node:crypto');
const keys = require('../keymaker/keys.cjs');

const DAY = 86400000;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uma-lic-'));
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
process.env.UMA_LICENSE_DIR = dir;
process.env.UMA_TEST_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');

let failed = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${extra ? ' · ' + extra : ''}`);
  if (!cond) failed++;
};

app.whenReady().then(() => {
  const lic = require('../electron/license.cjs');
  const start = Date.now();
  process.env.UMA_TEST_NOW = String(start);
  let s = lic.status();
  check('new install starts a 30-day trial', s.state === 'trial' && s.daysLeft === 30, JSON.stringify(s));

  process.env.UMA_TEST_NOW = String(start + 12 * DAY);
  s = lic.status();
  check('day 12: 18 days left', s.state === 'trial' && s.daysLeft === 18, JSON.stringify(s));

  process.env.UMA_TEST_NOW = String(start + 3 * DAY);
  s = lic.status();
  check('moving the clock back does not add days', s.daysLeft === 18, JSON.stringify(s));

  process.env.UMA_TEST_NOW = String(start + 31 * DAY);
  s = lic.status();
  check('day 31: trial ended', s.state === 'expired');

  fs.rmSync(path.join(dir, 'a'), { recursive: true, force: true });
  check('deleting one store keeps the trial ended', lic.status().state === 'expired');

  const bad = lic.checkKey('UMA1-abc.def');
  check('garbage key rejected', !bad.ok);
  const foreign = keys.encodeKey({ p: 'uma-farm', n: 'X', e: 'x@y.z' }, generateKeyPairSync('ed25519').privateKey);
  check('key signed by someone else rejected', !lic.checkKey(foreign).ok);

  const good = keys.encodeKey({ p: 'uma-farm', v: 1, n: 'Maria Santos', e: 'maria@example.com', d: '2026-11-29', id: 'abcd1234', dv: 3 }, privateKey);
  ipcMain.handle = () => {};
  const res = require('../electron/license.cjs');
  const act = (() => {
    // call activate through the module's IPC-free path
    const handlers = {};
    res.setupLicense({ handle: (n, f) => (handlers[n] = f) });
    return handlers['license-activate'](null, good);
  })();
  check('valid key activates', act.ok && act.status.state === 'active' && act.status.name === 'Maria Santos', JSON.stringify(act.status));
  check('activation survives a restart', lic.status().state === 'active');

  // Tampering: edit the stored file → treated as expired, not a fresh trial.
  const file = path.join(dir, 'b', '.uma-farm-trial');
  const o = JSON.parse(fs.readFileSync(file, 'utf8'));
  o.start = Date.now();
  o.key = null;
  fs.writeFileSync(file, JSON.stringify(o));
  fs.rmSync(path.join(dir, 'a'), { recursive: true, force: true });
  check('hand-edited trial file does not restart the trial', lic.status().state === 'expired');

  fs.rmSync(dir, { recursive: true, force: true });
  console.log(failed ? `\n${failed} failed` : '\nall passed');
  app.exit(failed ? 1 : 0);
});
