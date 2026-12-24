// npm test: builds the web and desktop apps, checks the trial and product keys inside Electron, and
// tests the website's sync code (uma-sync.js) when the website folder is next to this one.
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const run = (cmd) => {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { stdio: 'inherit' });
};
run('npx vite build');
run('npx vite build --mode desktop');
run('npx electron tests/desktop-license.cjs');
run('node tests/keymaker-vault.cjs');
const server = path.resolve('..', 'RyanBarnal-Website', 'ryanbarnal-website', 'ryanbarnal-website', 'uma-sync.js');
if (existsSync(server)) run(`node --no-warnings tests/sync-server.mjs "${server}"`);
else console.log('\nSkipped the sync server tests: the website folder is not next to this one.');
