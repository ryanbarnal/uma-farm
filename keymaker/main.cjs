// Uma Farm Key Maker: a small desktop window for making product keys after a customer pays.
// Uses the private signing key at ~/.uma-farm/signing-key.pem. Never ship this with Uma Farm.
const { app, BrowserWindow, ipcMain, clipboard, shell, dialog } = require('electron');
const path = require('node:path');

const keys = require('./keys.cjs');

let win;
let keyFile = keys.KEY_FILE;

function state() {
  if (!keys.hasPrivateKey(keyFile)) return { ready: false, keyFile };
  try {
    const priv = keys.loadPrivate(keyFile);
    return { ready: true, keyFile, publicKey: keys.publicDer(priv) };
  } catch (e) {
    return { ready: false, keyFile, error: 'The signing key file could not be read: ' + e.message };
  }
}

app.whenReady().then(() => {
  ipcMain.handle('state', () => state());
  ipcMain.handle('issue', (_e, form) => {
    try {
      const priv = keys.loadPrivate(keyFile);
      const { key, payload } = keys.issue(form, priv);
      // Check the key the same way the app will.
      const back = keys.decodeKey(key, keys.publicFromDer(keys.publicDer(priv)));
      if (!back.ok) throw new Error(back.reason);
      return { ok: true, key, payload };
    } catch (e) {
      return { ok: false, reason: e.message };
    }
  });
  ipcMain.handle('verify', (_e, key) => {
    const s = state();
    if (!s.ready) return { ok: false, reason: 'No signing key loaded.' };
    return keys.decodeKey(key, keys.publicFromDer(s.publicKey));
  });
  ipcMain.handle('copy', (_e, text) => clipboard.writeText(String(text)));
  ipcMain.handle('log', () => keys.issuedLog());
  ipcMain.handle('open-log', () => shell.showItemInFolder(keys.LOG_FILE));
  ipcMain.handle('choose-key', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Choose signing-key.pem', filters: [{ name: 'Signing key', extensions: ['pem'] }], properties: ['openFile'] });
    if (!r.canceled && r.filePaths[0]) keyFile = r.filePaths[0];
    return state();
  });
  ipcMain.handle('create-key', async () => {
    const c = await dialog.showMessageBox(win, {
      type: 'warning',
      buttons: ['Cancel', 'Create new signing key'],
      defaultId: 0,
      cancelId: 0,
      message: 'Create a brand-new signing key?',
      detail: 'Only do this once, ever. Keys made with a new signing key only work in Uma Farm builds that carry its public key. Back the file up somewhere safe.',
    });
    if (c.response !== 1) return state();
    try {
      keys.createKeyPair(keyFile);
    } catch (e) {
      dialog.showErrorBox('Could not create the key', e.message);
    }
    return state();
  });

  win = new BrowserWindow({
    width: 760,
    height: 780,
    title: 'Uma Farm Key Maker',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'page.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto):/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
});
app.on('window-all-closed', () => app.quit());
