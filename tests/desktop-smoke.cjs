// Starts the real desktop app (or the Key Maker with --keymaker), waits for it to render and saves
// a screenshot. Pass --expired to start with an ended trial.
//   npm run build:desktop && npx electron tests/desktop-smoke.cjs out.png [--expired] [--keymaker]
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHmac } = require('node:crypto');

const out = process.argv.find((a) => a.endsWith('.png')) || path.join(os.tmpdir(), 'uma-smoke.png');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uma-smoke-'));
process.env.UMA_LICENSE_DIR = dir;
app.setPath('userData', path.join(dir, 'user'));
// Test machines and CI often have no usable GPU.
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('no-sandbox');

if (process.argv.includes('--expired')) {
  const o = { start: Date.now() - 40 * 86400000, last: Date.now(), key: null };
  o.seal = createHmac('sha256', 'uma-farm/trial/v1').update(`${o.start}|${o.last}|`).digest('hex').slice(0, 24);
  for (const f of [path.join(dir, 'a', 'license.json'), path.join(dir, 'b', '.uma-farm-trial')]) {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(o));
  }
}

require(process.argv.includes('--keymaker') ? '../keymaker/main.cjs' : '../electron/main.cjs');

app.whenReady().then(() => {
  setTimeout(async () => {
    const win = BrowserWindow.getAllWindows()[0];
    const errors = [];
    win.webContents.on('console-message', (e) => e.level === 'error' && errors.push(e.message));
    const img = await win.webContents.capturePage();
    fs.writeFileSync(out, img.toPNG());
    const title = await win.webContents.executeJavaScript('document.title');
    console.log(`title: ${title}\nscreenshot: ${out}${errors.length ? '\nerrors: ' + errors.join(' | ') : ''}`);
    app.exit(0);
  }, 7000);
});
