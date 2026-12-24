#!/usr/bin/env node
// Uma Farm product keys from the command line. The Key Maker app (npm run keymaker) does the same.
//
//   node scripts/license.mjs issue --name "Maria Santos" --email maria@example.com [--devices 3]
//   node scripts/license.mjs verify <key>
//   node scripts/license.mjs init        create the signing key pair (once, ever)
//   node scripts/license.mjs sync        copy the public key into the app after restoring a backup
//
// The signing key is in Key Maker's password-locked vault, ~/.uma-farm/keymaker-vault.json: these commands ask
// for the password. Set up the vault first in the Key Maker app (npm run keymaker).
import { createRequire } from 'node:module';
import { writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const keys = require('../keymaker/keys.cjs');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_FILE = join(ROOT, 'electron', 'license-public-key.cjs');

const writePublic = (der) =>
  writeFileSync(PUBLIC_FILE, `// Public half of the Uma Farm product-key signing key. Safe to publish.\n// Created by: node scripts/license.mjs init\nmodule.exports = '${der}';\n`);
const appPublic = () => readFileSync(PUBLIC_FILE, 'utf8').match(/'([A-Za-z0-9+/=]+)'/)?.[1];

const a = process.argv.slice(2);

// Asks for a password without showing it.
function askPassword(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (str) => { if (str.startsWith(question)) process.stdout.write(question); };
    rl.question(question, (pw) => { rl.close(); process.stdout.write('\n'); resolve(pw); });
  });
}
async function unlock() {
  if (!keys.hasVault()) {
    console.error(keys.oldPem() ? 'Open the Key Maker app (npm run keymaker) once to lock your signing key with a password.' : 'Key Maker is not set up. Open the Key Maker app: npm run keymaker');
    process.exit(1);
  }
  try {
    keys.unlock(process.env.UMA_KEYMAKER_PASSWORD || (await askPassword('Key Maker password: ')));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
const opt = (n) => {
  const i = a.indexOf('--' + n);
  return i >= 0 ? a[i + 1] : undefined;
};

switch (a[0]) {
  case 'init': {
    const pw = await askPassword('New Key Maker password (at least 10 characters): ');
    const der = keys.createKeyPair(pw, await askPassword('Password again: '));
    writePublic(der);
    console.log(`Signing key created, locked in ${keys.VAULT}\nSave a backup from the Key Maker app. Without it (and the password) you cannot make keys that work in your released app.\nPublic key written to electron/license-public-key.cjs (also update APP_PUBLIC_KEY in keymaker/keys.cjs).`);
    break;
  }
  case 'sync': {
    await unlock();
    writePublic(keys.unlockedPublic());
    console.log('electron/license-public-key.cjs now matches your signing key.');
    break;
  }
  case 'issue': {
    await unlock();
    if (keys.unlockedPublic() !== appPublic()) {
      console.error('Your signing key does not match the public key in this copy of the app. Run: node scripts/license.mjs sync');
      process.exit(1);
    }
    const { key, payload } = keys.issue({ name: opt('name'), email: opt('email'), devices: opt('devices'), note: opt('note') });
    console.log(`\nUma Farm product key for ${payload.n} <${payload.e}> (ID ${payload.id}):\n\n${key}\n`);
    break;
  }
  case 'verify': {
    const r = keys.decodeKey(a[1] || '', keys.publicFromDer(appPublic()));
    console.log(r.ok ? `Valid. Issued ${r.license.d} to ${r.license.n} <${r.license.e}>, ID ${r.license.id}, ${r.license.dv || 3} devices.` : r.reason);
    process.exit(r.ok ? 0 : 1);
  }
  default:
    console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split("\n").slice(1, 11).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
}
