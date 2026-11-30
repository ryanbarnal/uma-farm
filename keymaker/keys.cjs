// Uma Farm product keys. Shared by the Key Maker app and scripts/license.mjs.
//
// A key is UMA1-<payload>.<signature>, both base64url. The payload is compact JSON:
//   { p: 'uma-farm', v: 1, n: name, e: email, d: issued date, id: 8 hex chars, dv: devices }
// signed with an Ed25519 private key that only Ryan has. The app checks keys offline with the
// public half (electron/license-public-key.cjs).
//
// The private key lives at ~/.uma-farm/signing-key.pem (or UMA_SIGNING_KEY). Never commit it.
const { generateKeyPairSync, createPrivateKey, createPublicKey, sign, verify, randomBytes } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DIR = path.join(os.homedir(), '.uma-farm');
const KEY_FILE = process.env.UMA_SIGNING_KEY || path.join(DIR, 'signing-key.pem');
const LOG_FILE = path.join(DIR, 'issued-keys.csv');

const b64u = (buf) => Buffer.from(buf).toString('base64url');

function encodeKey(payload, privateKey) {
  const body = Buffer.from(JSON.stringify(payload));
  return `UMA1-${b64u(body)}.${b64u(sign(null, body, privateKey))}`;
}

function decodeKey(key, publicKey) {
  const m = String(key).trim().replace(/\s+/g, '').match(/^UMA1-([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/);
  if (!m) return { ok: false, reason: 'That does not look like an Uma Farm key (UMA1-…).' };
  const body = Buffer.from(m[1], 'base64url');
  let good = false;
  try {
    good = verify(null, body, publicKey, Buffer.from(m[2], 'base64url'));
  } catch {
    good = false;
  }
  if (!good) return { ok: false, reason: 'This key is not valid for this signing key.' };
  try {
    return { ok: true, license: JSON.parse(body.toString('utf8')) };
  } catch {
    return { ok: false, reason: 'This key is damaged.' };
  }
}

const hasPrivateKey = (file = KEY_FILE) => fs.existsSync(file);
const loadPrivate = (file = KEY_FILE) => createPrivateKey(fs.readFileSync(file, 'utf8'));
const publicDer = (priv) => createPublicKey(priv).export({ type: 'spki', format: 'der' }).toString('base64');
const publicFromDer = (der) => createPublicKey({ key: Buffer.from(der, 'base64'), format: 'der', type: 'spki' });

/** Makes a new signing key pair. Refuses to overwrite an existing private key. Returns the public key (base64 DER). */
function createKeyPair(file = KEY_FILE) {
  if (fs.existsSync(file)) throw new Error(`A signing key already exists at ${file}.`);
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  return publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
}

function issue({ name, email, devices = 3, note = '' }, privateKey = loadPrivate()) {
  name = String(name || '').trim();
  email = String(email || '').trim();
  if (!name) throw new Error('Enter the customer’s name.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Enter a valid email address.');
  const payload = { p: 'uma-farm', v: 1, n: name, e: email, d: new Date().toISOString().slice(0, 10), id: randomBytes(4).toString('hex'), dv: Number(devices) || 3 };
  const key = encodeKey(payload, privateKey);
  logIssued(payload, note);
  return { key, payload };
}

function logIssued(p, note) {
  try {
    fs.mkdirSync(DIR, { recursive: true });
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    if (!fs.existsSync(LOG_FILE)) fs.writeFileSync(LOG_FILE, 'Issued,Key ID,Name,Email,Devices,Note\n');
    fs.appendFileSync(LOG_FILE, [p.d, p.id, p.n, p.e, p.dv, note].map(q).join(',') + '\n');
  } catch {
    /* the log is a convenience */
  }
}

function issuedLog() {
  try {
    return fs.readFileSync(LOG_FILE, 'utf8');
  } catch {
    return '';
  }
}

module.exports = { KEY_FILE, LOG_FILE, encodeKey, decodeKey, hasPrivateKey, loadPrivate, publicDer, publicFromDer, createKeyPair, issue, issuedLog };
