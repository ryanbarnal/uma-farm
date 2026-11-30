// npm test: builds the web app and runs the trial and product-key checks inside Electron.
import { execSync } from 'node:child_process';

const run = (cmd) => {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { stdio: 'inherit' });
};
run('npx vite build');
run('npx vite build --mode desktop');
run('npx electron tests/desktop-license.cjs');
