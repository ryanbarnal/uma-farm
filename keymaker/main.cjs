// Uma Farm Key Maker: a small desktop window for making product keys after a customer pays.
// Password protected: the signing key is kept only in an encrypted vault (~/.uma-farm/keymaker-vault.json)
// and unlocked with your password. Never ship this with Uma Farm.
const { app, BrowserWindow, ipcMain, clipboard, shell, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const keys = require('./keys.cjs');

const AUTO_LOCK_MIN = 10;
let win;
let picked = null; // text of a chosen signing-key.pem, in memory only, until setup
let lastUse = Date.now();

const state = () => ({ setup: !keys.hasVault(), hasOld: !!keys.oldPem(), picked: !!picked, unlocked: keys.unlocked(), autoLock: AUTO_LOCK_MIN, vault: keys.VAULT });
const run = async (fn) => {
  lastUse = Date.now();
  try {
    const r = await fn();
    return { ok: true, ...(r || {}), state: state() };
  } catch (e) {
    return { ok: false, reason: e.message, state: state() };
  }
};

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.whenReady().then(() => {
  ipcMain.handle('state', () => state());
  ipcMain.handle('choose-key', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Choose signing-key.pem', filters: [{ name: 'Signing key', extensions: ['pem'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return { ok: false, state: state() };
    return run(() => {
      const text = fs.readFileSync(r.filePaths[0], 'utf8');
      keys.checkPem(text);
      picked = text;
      return { file: path.basename(r.filePaths[0]) };
    });
  });
  ipcMain.handle('setup', (_e, { pem, pw, pw2 }) =>
    run(() => {
      keys.setup(pem || picked, pw, pw2);
      picked = null;
    }),
  );
  ipcMain.handle('unlock', (_e, pw) => run(() => keys.unlock(pw)));
  ipcMain.handle('lock', () => run(() => keys.lock()));
  ipcMain.handle('change-password', (_e, { old, pw, pw2 }) => run(() => keys.changePassword(old, pw, pw2)));
  ipcMain.handle('issue', (_e, form) => run(() => keys.issue(form)));
  ipcMain.handle('verify', (_e, key) => {
    lastUse = Date.now();
    return keys.decodeKey(key);
  });
  ipcMain.handle('copy', (_e, text) => {
    lastUse = Date.now();
    clipboard.writeText(String(text));
  });
  ipcMain.handle('log', () => keys.issuedRows());
  ipcMain.handle('export-log', () =>
    run(async () => {
      if (!keys.unlocked()) throw new Error('Key Maker is locked.');
      const r = await dialog.showSaveDialog(win, { title: 'Save the list of keys made', defaultPath: 'uma-farm-keys-made.csv', filters: [{ name: 'CSV', extensions: ['csv'] }] });
      if (r.canceled || !r.filePath) return { saved: false };
      fs.writeFileSync(r.filePath, keys.issuedLog());
      shell.showItemInFolder(r.filePath);
      return { saved: true };
    }),
  );
  // A copy of the encrypted vault (for a USB stick or cloud drive): useless without the password.
  ipcMain.handle('backup', () =>
    run(async () => {
      if (!keys.unlocked()) throw new Error('Key Maker is locked.');
      const r = await dialog.showSaveDialog(win, { title: 'Save a backup of Key Maker', defaultPath: `uma-farm-keymaker-backup-${new Date().toISOString().slice(0, 10)}.json`, filters: [{ name: 'Key Maker backup', extensions: ['json'] }] });
      if (r.canceled || !r.filePath) return { saved: false };
      fs.copyFileSync(keys.VAULT, r.filePath);
      shell.showItemInFolder(r.filePath);
      return { saved: true };
    }),
  );
  // Restore: put a backup in place of a missing vault (asks for its password to make sure it's right).
  ipcMain.handle('restore', (_e, pw) =>
    run(async () => {
      if (keys.hasVault()) throw new Error('Key Maker is already set up.');
      const r = await dialog.showOpenDialog(win, { title: 'Choose a Key Maker backup', filters: [{ name: 'Key Maker backup', extensions: ['json'] }], properties: ['openFile'] });
      if (r.canceled || !r.filePaths[0]) return { restored: false };
      keys.unlock(pw, r.filePaths[0]);
      if (keys.unlockedPublic() !== keys.APP_PUBLIC_KEY) {
        keys.lock();
        throw new Error('That backup holds a signing key that does not match the Uma Farm app.');
      }
      fs.mkdirSync(keys.DIR, { recursive: true, mode: 0o700 });
      fs.copyFileSync(r.filePaths[0], keys.VAULT);
      return { restored: true };
    }),
  );

  // Lock again after a while without use.
  setInterval(() => {
    if (keys.unlocked() && Date.now() - lastUse > AUTO_LOCK_MIN * 60e3) {
      keys.lock();
      if (win) win.webContents.send('locked');
    }
  }, 30e3);

  win = new BrowserWindow({
    width: 760,
    height: 820,
    title: 'Uma Farm Key Maker',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, devTools: !app.isPackaged },
  });
  win.loadFile(path.join(__dirname, 'page.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto):/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
});
app.on('window-all-closed', () => {
  keys.lock();
  app.quit();
});
