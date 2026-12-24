// Tests Key Maker's password vault with a throwaway signing key (the real one never goes in tests).
//   node tests/keymaker-vault.cjs
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uma-farm-km-'));
process.env.UMA_KEYMAKER_DIR = dir;
const file = path.join(__dirname, '..', 'keymaker', 'keys.cjs');
const real = fs.readFileSync(file, 'utf8');
const ok = (name, fn) => { fn(); console.log('ok  ', name); };

ok('Key Maker knows the app’s public key', () => assert.equal(real.match(/const APP_PUBLIC_KEY = '([^']+)'/)[1], require('../electron/license-public-key.cjs')));

const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
const pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
// keys.cjs with the throwaway public key in place of the app's
const m = new Module(file); m.paths = module.paths;
m._compile(real.replace(/const APP_PUBLIC_KEY = '[^']+'/, `const APP_PUBLIC_KEY = '${pub}'`), file);
const k = m.exports;
const other = crypto.generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' });

ok('wrong signing key refused', () => assert.throws(() => k.setup(other, 'long password 1', 'long password 1'), /does not match/));
ok('short password refused', () => assert.throws(() => k.setup(pem, 'short', 'short'), /at least 10/));
ok('passwords must match', () => assert.throws(() => k.setup(pem, 'long password 1', 'long password 2'), /different/));
// Key Maker 1.0 left an unencrypted key and a list
fs.writeFileSync(k.KEY_FILE, pem);
fs.writeFileSync(k.LOG_FILE, 'Issued,Key ID,Name,Email,Devices,Note\n"2026-12-01","1a2b3c4d","Old Customer","old@example.com","3","GCash 1"\n');
ok('setup takes the old key file', () => k.setup('', 'correct horse battery', 'correct horse battery'));
ok('old unencrypted files deleted', () => assert(!fs.existsSync(k.KEY_FILE) && !fs.existsSync(k.LOG_FILE)));
const vault = fs.readFileSync(k.VAULT, 'utf8');
ok('vault holds nothing readable', () => assert(!vault.includes('PRIVATE KEY') && !vault.includes('Old Customer') && !vault.includes(pem.split('\n')[1])));
ok('second setup refused', () => assert.throws(() => k.setup(pem, 'correct horse battery', 'correct horse battery'), /already set up/));
ok('no second signing key', () => assert.throws(() => k.createKeyPair('correct horse battery', 'correct horse battery'), /already exists/));
let made;
ok('make a key; Uma Farm’s check accepts it', () => {
  made = k.issue({ name: 'Maria Santos', email: 'maria@example.com', devices: 2, note: 'GCash 99' });
  const r = k.decodeKey(made.key, publicKey);
  assert(r.ok && r.license.n === 'Maria Santos' && r.license.dv === 2 && /^[0-9a-f]{8}$/.test(r.license.id) && r.license.p === 'uma-farm');
});
ok('locked: no keys, no list', () => { k.lock(); assert.throws(() => k.issue({ name: 'X', email: 'x@y.z' }), /locked/); assert.equal(k.issuedLog(), ''); assert.deepEqual(k.issuedRows(), []); });
ok('wrong password refused', () => assert.throws(() => k.unlock('nope'), /Wrong password/));
ok('right password unlocks; list kept', () => {
  k.unlock('correct horse battery');
  assert.deepEqual(k.issuedRows().map((x) => x.name), ['Maria Santos', 'Old Customer']);
  assert(k.issuedLog().includes(made.key) && k.issuedLog().startsWith('Issued,Key ID,Name,Email,Devices,Note,Key'));
});
const backup = path.join(dir, 'backup.json');
fs.copyFileSync(k.VAULT, backup);
ok('change password', () => { k.changePassword('correct horse battery', 'a new long password', 'a new long password'); k.lock(); assert.throws(() => k.unlock('correct horse battery'), /Wrong password/); k.unlock('a new long password'); k.lock(); });
ok('a backup opens with its own password', () => { k.unlock('correct horse battery', backup); assert.equal(k.unlockedPublic(), pub); k.lock(); });
ok('too many wrong tries: wait', () => { assert.throws(() => k.unlock('x'), /Wrong/); assert.throws(() => k.unlock('y'), /Wrong/); assert.throws(() => k.unlock('z'), /Wrong/); assert.throws(() => k.unlock('a new long password'), /Too many/); });
fs.rmSync(dir, { recursive: true, force: true });
console.log('all passed');
