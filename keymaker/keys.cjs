// Uma Farm product keys. Shared by the Key Maker app and scripts/license.mjs.
//
// A key is UMA1-<payload>.<signature>, both base64url. The payload is compact JSON:
//   { p: 'uma-farm', v: 1, n: name, e: email, d: issued date, id: 8 hex chars, dv: devices }
// signed with an Ed25519 private key that only Ryan has. The app checks keys offline with the
// public half (electron/license-public-key.cjs).
//
// Password protection (Key Maker 2.0): the signing key and the list of keys made are kept only in an
// encrypted vault, ~/.uma-farm/keymaker-vault.json (AES-256-GCM, key from your password with scrypt). The
// signing key is never written to disk unencrypted, and it is held in memory only while unlocked.
// The unencrypted ~/.uma-farm/signing-key.pem of Key Maker 1.0 is moved into the vault, then deleted.
// Never commit the vault or a .pem file.
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// The public key built into the Uma Farm app (electron/license-public-key.cjs; a test checks they match).
const APP_PUBLIC_KEY = 'MCowBQYDK2VwAyEAe3ZcKtHc6NoQGqM6jPKOOhWTeekewK7P6B1W/7RBH/Q=';
const DIR = process.env.UMA_KEYMAKER_DIR || path.join(os.homedir(), '.uma-farm');
const VAULT = path.join(DIR, 'keymaker-vault.json');
const KEY_FILE = path.join(DIR, 'signing-key.pem'); // Key Maker 1.0, unencrypted
const LOG_FILE = path.join(DIR, 'issued-keys.csv'); // Key Maker 1.0
const SCRYPT = { N: 1 << 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const publicDer = (priv) => crypto.createPublicKey(priv).export({ type: 'spki', format: 'der' }).toString('base64');
const publicFromDer = (der) => crypto.createPublicKey({ key: Buffer.from(der, 'base64'), format: 'der', type: 'spki' });

function encodeKey(payload, privateKey) {
  const body = Buffer.from(JSON.stringify(payload));
  return `UMA1-${b64u(body)}.${b64u(crypto.sign(null, body, privateKey))}`;
}

function decodeKey(key, publicKey = publicFromDer(APP_PUBLIC_KEY)) {
  const m = String(key).trim().replace(/\s+/g, '').match(/^UMA1-([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/);
  if (!m) return { ok: false, reason: 'That does not look like an Uma Farm key (UMA1-…).' };
  const body = Buffer.from(m[1], 'base64url');
  let good = false;
  try {
    good = crypto.verify(null, body, publicKey, Buffer.from(m[2], 'base64url'));
  } catch {
    good = false;
  }
  if (!good) return { ok: false, reason: 'This key is not valid. Uma Farm would refuse it.' };
  try {
    return { ok: true, license: JSON.parse(body.toString('utf8')) };
  } catch {
    return { ok: false, reason: 'This key is damaged.' };
  }
}

let session = null; // { priv, pem, log, k, salt } while unlocked

const hasVault = () => fs.existsSync(VAULT);
const oldPem = () => {
  try {
    return fs.readFileSync(KEY_FILE, 'utf8');
  } catch {
    return null;
  }
};

/** Checks signing-key text. Returns the private key, or throws a plain-English error. */
function checkPem(text, appPublic = APP_PUBLIC_KEY) {
  const pem = String(text || '').trim();
  if (!/^-----BEGIN PRIVATE KEY-----[\s\S]+-----END PRIVATE KEY-----$/.test(pem)) throw new Error('Choose signing-key.pem, or paste the whole key from -----BEGIN PRIVATE KEY----- to -----END PRIVATE KEY-----.');
  let priv;
  try {
    priv = crypto.createPrivateKey(pem);
  } catch {
    throw new Error('That is not a valid signing key.');
  }
  if (priv.asymmetricKeyType !== 'ed25519' || (appPublic && publicDer(priv) !== appPublic)) throw new Error('This signing key does not match the Uma Farm app. Keys made with it would not work.');
  return { priv, pem: pem + '\n' };
}
function checkPassword(pw, pw2) {
  pw = String(pw || '');
  if (pw.length < 10) throw new Error('Choose a password of at least 10 characters.');
  if (pw !== String(pw2 ?? '')) throw new Error('The two passwords are different.');
  return pw;
}
const derive = (pw, salt) => crypto.scryptSync(pw, salt, 32, SCRYPT);

function writeVault() {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', session.k, iv);
  const data = Buffer.concat([c.update(JSON.stringify({ pem: session.pem, log: session.log }), 'utf8'), c.final()]);
  const out = { app: 'uma-farm-key-maker', v: 1, kdf: 'scrypt', N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, salt: b64u(session.salt), iv: b64u(iv), tag: b64u(c.getAuthTag()), data: b64u(data) };
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  const tmp = VAULT + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(out), { mode: 0o600 });
  fs.renameSync(tmp, VAULT);
}

/** The list from Key Maker 1.0 (issued-keys.csv: Issued, Key ID, Name, Email, Devices, Note). */
function oldLog() {
  let text = '';
  try {
    text = fs.readFileSync(LOG_FILE, 'utf8');
  } catch {
    return [];
  }
  const rows = [];
  for (const line of text.split(/\r?\n/).slice(1)) {
    const c = [...line.matchAll(/"((?:[^"]|"")*)"/g)].map((m) => m[1].replace(/""/g, '"'));
    if (c.length >= 6) rows.push({ date: c[0], id: c[1], name: c[2], email: c[3], devices: Number(c[4]) || 3, note: c[5], key: '' });
  }
  return rows;
}
/** Deletes Key Maker 1.0's unencrypted files. The key file is overwritten first. */
function removeOldFiles() {
  for (const f of [KEY_FILE, LOG_FILE]) {
    try {
      if (f === KEY_FILE) fs.writeFileSync(f, crypto.randomBytes(fs.statSync(f).size));
      fs.rmSync(f);
    } catch {
      /* not there */
    }
  }
}

/** First run: the signing key (chosen file, pasted text, or Key Maker 1.0's file) and a new password. */
function setup(pemText, pw, pw2) {
  if (hasVault()) throw new Error('Key Maker is already set up. Unlock it with your password.');
  const { priv, pem } = checkPem(pemText || oldPem());
  checkPassword(pw, pw2);
  const salt = crypto.randomBytes(16);
  session = { priv, pem, log: oldLog(), k: derive(pw, salt), salt };
  writeVault();
  removeOldFiles();
}

/** Makes a brand-new signing key pair straight into a new vault (only once, ever). Returns the public key. */
function createKeyPair(pw, pw2) {
  if (hasVault() || oldPem()) throw new Error('A signing key already exists. Never make a second one: keys from it would not work in Uma Farm.');
  checkPassword(pw, pw2);
  const { privateKey } = crypto.generateKeyPairSync('ed25519');
  const salt = crypto.randomBytes(16);
  session = { priv: privateKey, pem: privateKey.export({ type: 'pkcs8', format: 'pem' }), log: [], k: derive(pw, salt), salt };
  writeVault();
  return publicDer(privateKey);
}

let fails = 0;
let waitUntil = 0;
function unlock(pw, file = VAULT) {
  if (Date.now() < waitUntil) throw new Error(`Too many wrong passwords. Wait ${Math.ceil((waitUntil - Date.now()) / 1000)} seconds.`);
  let v;
  try {
    v = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    throw new Error('The Key Maker vault can’t be read.');
  }
  const salt = Buffer.from(v.salt, 'base64url');
  const k = crypto.scryptSync(String(pw || ''), salt, 32, { N: v.N, r: v.r, p: v.p, maxmem: SCRYPT.maxmem });
  let plain;
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', k, Buffer.from(v.iv, 'base64url'));
    d.setAuthTag(Buffer.from(v.tag, 'base64url'));
    plain = JSON.parse(Buffer.concat([d.update(Buffer.from(v.data, 'base64url')), d.final()]).toString('utf8'));
  } catch {
    fails++;
    if (fails >= 3) waitUntil = Date.now() + Math.min(300, 15 * 2 ** (fails - 3)) * 1000;
    throw new Error('Wrong password.');
  }
  fails = 0;
  session = { priv: crypto.createPrivateKey(plain.pem), pem: plain.pem, log: plain.log || [], k, salt };
}
function lock() {
  session = null;
}
const unlocked = () => !!session;
const unlockedPublic = () => (session ? publicDer(session.priv) : null);

function changePassword(oldPw, pw, pw2) {
  const keep = session;
  unlock(oldPw);
  try {
    checkPassword(pw, pw2);
  } catch (e) {
    session = keep;
    throw e;
  }
  session.salt = crypto.randomBytes(16);
  session.k = derive(pw, session.salt);
  writeVault();
}

function issue({ name, email, devices = 3, note = '' }) {
  if (!session) throw new Error('Key Maker is locked.');
  name = String(name || '').trim();
  email = String(email || '').trim();
  if (!name) throw new Error('Enter the customer’s name.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Enter a valid email address.');
  const payload = { p: 'uma-farm', v: 1, n: name, e: email, d: new Date().toISOString().slice(0, 10), id: crypto.randomBytes(4).toString('hex'), dv: Number(devices) || 3 };
  const key = encodeKey(payload, session.priv);
  // Check the key the same way the app will.
  const back = decodeKey(key, publicFromDer(publicDer(session.priv)));
  if (!back.ok) throw new Error(back.reason);
  session.log.push({ date: payload.d, id: payload.id, name, email, devices: payload.dv, note: String(note || '').trim().slice(0, 100), key });
  writeVault();
  return { key, payload };
}

/** The list of keys made, as CSV, only while unlocked. */
function issuedLog() {
  if (!session) return '';
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return 'Issued,Key ID,Name,Email,Devices,Note,Key\n' + session.log.map((x) => [x.date, x.id, x.name, x.email, x.devices, x.note, x.key].map(q).join(',')).join('\n') + (session.log.length ? '\n' : '');
}
const issuedRows = () => (session ? session.log.slice().reverse() : []);

module.exports = {
  APP_PUBLIC_KEY, DIR, VAULT, KEY_FILE, LOG_FILE,
  encodeKey, decodeKey, publicDer, publicFromDer,
  hasVault, oldPem, checkPem, setup, createKeyPair, unlock, lock, unlocked, unlockedPublic, changePassword,
  issue, issuedLog, issuedRows,
};
