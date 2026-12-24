// Runs inside Electron: checks the trial, expiry, tamper handling and product-key activation.
//   npx electron tests/desktop-license.cjs
const { app, ipcMain } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { generateKeyPairSync, sign } = require('node:crypto');
// Makes a test key the way the (private) Key Maker does: UMA1-<payload>.<signature>, both base64url.
const keys = { encodeKey: (payload, privateKey) => { const body = Buffer.from(JSON.stringify(payload)); return `UMA1-${body.toString('base64url')}.${sign(null, body, privateKey).toString('base64url')}`; } };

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

  fs.rmSync(path.join(dir, 'user1', 'a'), { recursive: true, force: true });
  check('deleting one store keeps the trial ended', lic.status().state === 'expired');

  // Another user account on the same computer shares the trial: it doesn't get a fresh 30 days.
  process.env.UMA_TEST_USER = 'user2';
  check('another user on this computer gets no new trial', lic.status().state === 'expired');
  process.env.UMA_TEST_USER = 'user1';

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

  // One activation covers every user account on the computer.
  const machineFile = path.join(dir, 'machine', 'license.json');
  check('the key is kept in the shared folder', fs.existsSync(machineFile) && JSON.parse(fs.readFileSync(machineFile, 'utf8')).key);
  process.env.UMA_TEST_USER = 'user2';
  s = lic.status();
  check('another user on this computer is activated without entering the key', s.state === 'active' && s.name === 'Maria Santos', JSON.stringify(s));
  process.env.UMA_TEST_USER = 'user3';
  fs.rmSync(path.join(dir, 'user1'), { recursive: true, force: true });
  check('…even after the first user’s own files are gone', lic.status().state === 'active');
  const off = (() => {
    const handlers = {};
    res.setupLicense({ handle: (n, f) => (handlers[n] = f) });
    return handlers['license-deactivate']();
  })();
  check('removing the key is for every user', off.state !== 'active' && !off.removeFailed);
  process.env.UMA_TEST_USER = 'user2';
  check('…so the other user is back to the ended trial', lic.status().state === 'expired');
  check('a key entered by the other user works for everyone again', res.status && (() => {
    const handlers = {};
    res.setupLicense({ handle: (n, f) => (handlers[n] = f) });
    return handlers['license-activate'](null, good).ok;
  })());
  process.env.UMA_TEST_USER = 'user4';
  check('…including a user who never opened it before', lic.status().state === 'active');

  // Without a shared folder (Linux AppImage), a key still works for the user who entered it.
  process.env.UMA_TEST_NO_MACHINE = '1';
  process.env.UMA_TEST_USER = 'user5';
  check('without a shared folder, a new user starts their own trial', lic.status().state === 'trial');
  process.env.UMA_TEST_USER = 'user2';
  check('…and the user who has the key stays activated', lic.status().state === 'active');
  delete process.env.UMA_TEST_NO_MACHINE;

  // Tampering: edit the stored files → treated as expired, not a fresh trial.
  process.env.UMA_TEST_USER = 'user6';
  lic.status();
  for (const file of [path.join(dir, 'user6', 'b', '.uma-farm-trial'), machineFile]) {
    const o = JSON.parse(fs.readFileSync(file, 'utf8'));
    o.start = Date.now();
    o.key = null;
    fs.writeFileSync(file, JSON.stringify(o));
  }
  fs.rmSync(path.join(dir, 'user6', 'a'), { recursive: true, force: true });
  check('hand-edited trial file does not restart the trial', lic.status().state === 'expired');

  // Upgrading: a user who activated on an older version has the key only in their own files
  // (sealed the old way). They stay activated, and the key is shared with the other users.
  fs.rmSync(path.join(dir, 'machine'), { recursive: true, force: true });
  const { createHmac } = require('node:crypto');
  const t0 = start + 40 * DAY;
  const old = { start, last: t0, key: good };
  old.seal = createHmac('sha256', 'uma-farm/trial/v1').update(`${old.start}|${old.last}|${old.key}`).digest('hex').slice(0, 24);
  fs.mkdirSync(path.join(dir, 'user7', 'a'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'user7', 'a', 'license.json'), JSON.stringify(old));
  process.env.UMA_TEST_USER = 'user7';
  check('a key activated on an older version still works after upgrading', lic.status().state === 'active');
  process.env.UMA_TEST_USER = 'user8';
  check('…and is then shared with the other users', lic.status().state === 'active');

  fs.rmSync(dir, { recursive: true, force: true });
  console.log(failed ? `\n${failed} failed` : '\nall passed');
  app.exit(failed ? 1 : 0);
});
