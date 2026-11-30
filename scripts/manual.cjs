// Makes the user manual's screenshots and PDF from the real desktop app.
//   npm run manual
// Step "shots": opens the app on a fresh demo farm (light theme, fresh trial), visits each screen and
// saves public/manual/img/*.png. Step "pdf": prints manual/ to docs/Uma-Farm-User-Manual.pdf and
// public/manual/Uma-Farm-User-Manual.pdf (served next to the online manual).
// Uses a temporary profile, so your own records and trial are never touched.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHmac } = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const IMG = path.join(ROOT, 'public', 'manual', 'img');
const step = process.argv.includes('pdf') ? 'pdf' : 'shots';
const expired = process.argv.includes('--expired');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uma-manual-'));
process.env.UMA_LICENSE_DIR = dir;
app.setPath('userData', path.join(dir, 'user'));
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('lang', 'en-US');
if (expired) {
  const o = { start: Date.now() - 40 * 86400000, last: Date.now(), key: null };
  o.seal = createHmac('sha256', 'uma-farm/trial/v1').update(`${o.start}|${o.last}|`).digest('hex').slice(0, 24);
  for (const f of [path.join(dir, 'a', 'license.json'), path.join(dir, 'b', '.uma-farm-trial')]) {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(o));
  }
}
require('../electron/main.cjs');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function shot(win, name, rect) {
  // Wait until the new page has actually been painted, or the capture can show the previous one.
  await wait(900);
  await win.webContents.executeJavaScript('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 300))))');
  win.webContents.invalidate();
  await wait(400);
  for (let i = 0; i < 3; i++) {
    try {
      const img = await win.webContents.capturePage(rect);
      fs.writeFileSync(path.join(IMG, name + '.png'), img.toPNG());
      console.log('saved', name);
      return;
    } catch {
      await wait(800);
    }
  }
  console.log('FAILED', name);
}

app.whenReady().then(async () => {
  await wait(2500);
  const win = BrowserWindow.getAllWindows()[0];
  const js = (code) => win.webContents.executeJavaScript(code);
  win.setContentSize(1280, 800);

  if (step === 'pdf') {
    await win.loadURL('app://uma-farm/manual/index.html');
    await wait(2000);
    const pdf = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: false, margins: { marginType: 'default' }, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="font:9px sans-serif;width:100%;text-align:center;color:#888">Uma Farm user manual · <span class="pageNumber"></span></div>' });
    fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
    fs.writeFileSync(path.join(ROOT, 'docs', 'Uma-Farm-User-Manual.pdf'), pdf);
    // Also next to the online manual, so the website serves it (it opens in the browser there).
    fs.writeFileSync(path.join(ROOT, 'public', 'manual', 'Uma-Farm-User-Manual.pdf'), pdf);
    console.log('saved docs/Uma-Farm-User-Manual.pdf and public/manual/Uma-Farm-User-Manual.pdf');
    return app.exit(0);
  }

  fs.mkdirSync(IMG, { recursive: true });
  await js(`localStorage.setItem('uma:theme', '"light"'); localStorage.setItem('uma:tool:place', JSON.stringify({ label: 'Iloilo City, Western Visayas', sub: 'Philippines', lat: 10.72, lon: 122.56 })); location.reload();`);
  await wait(2500);

  if (expired) {
    await shot(win, 'trial-ended', { x: 232, y: 0, width: 1048, height: 120 });
    return app.exit(0);
  }

  // A demo farm with sample records, then each screen.
  await js(`document.querySelector('[data-demo]').click()`);
  await wait(2500);
  const go = async (hash, name, rect) => {
    await js(`location.hash = '${hash}'; window.scrollTo(0, 0);`);
    await shot(win, name, rect);
  };
  await go('#/dashboard', 'dashboard');
  await go('#/records', 'records');
  await go('#/crops/Rice', 'crop');
  await go('#/reports', 'reports');
  await go('#/budget', 'budget');
  await go('#/stock', 'inventory');
  await go('#/tools/calendar', 'tools-calendar');
  await wait(4000); // climate data for the calendar
  await shot(win, 'tools-calendar');

  // The Add record form, partly filled in.
  await js(`location.hash = '#/records'`);
  await wait(500);
  await js(`document.querySelector('[data-add]').click()`);
  await wait(500);
  await js(`(() => { const f = document.querySelector('dialog form').elements;
    const set = (n, v) => { f[n].value = v; f[n].dispatchEvent(new Event('input', { bubbles: true })); f[n].dispatchEvent(new Event('change', { bubbles: true })); };
    set('crop', 'Rice'); set('cycle', 'Cycle 2'); set('category', 'Production supplies'); set('sub', 'Fertilizer');
    set('description', 'Urea for side-dressing'); set('quantity', '4'); set('unit', 'bag'); set('unitPrice', '25'); set('payment', 'Cash'); })()`);
  await shot(win, 'add-record');
  app.exit(0);
});
