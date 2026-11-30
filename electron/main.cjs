// Uma Farm desktop app. Serves the built app from dist-desktop/ over a private app:// scheme so
// IndexedDB storage is kept per app, and adds the trial, product key, auto-update and Save dialogs.
const { app, BrowserWindow, dialog, ipcMain, protocol, net, Menu, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const { pathToFileURL } = require('node:url');
const { setupUpdates } = require('./updater.cjs');
const { setupLicense } = require('./license.cjs');

const DIST = path.join(__dirname, '..', 'dist-desktop');
const ORIGIN = 'app://uma-farm/';
const isMac = process.platform === 'darwin';
let win = null;

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } },
]);

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 380,
    minHeight: 480,
    title: 'Uma Farm',
    backgroundColor: '#ffffff',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      devTools: !app.isPackaged,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadURL(ORIGIN + 'index.html');
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(ORIGIN + 'manual/')) {
      openManual(url.slice(ORIGIN.length));
      return { action: 'deny' };
    }
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(ORIGIN)) {
      e.preventDefault();
      if (/^https?:/.test(url)) shell.openExternal(url);
    }
  });
  win.on('closed', () => (win = null));
}

// The user manual ships inside the app, so it works offline. One window, reused.
let manualWin = null;
function openManual(page = 'manual/index.html') {
  const url = ORIGIN + (page.endsWith('/') ? page + 'index.html' : page);
  if (manualWin) {
    manualWin.loadURL(url);
    return manualWin.focus();
  }
  manualWin = new BrowserWindow({
    width: 1100,
    height: 820,
    title: 'Uma Farm User Manual',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true },
  });
  manualWin.loadURL(url);
  manualWin.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  manualWin.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(ORIGIN)) {
      e.preventDefault();
      if (/^https?:/.test(url)) shell.openExternal(url);
    }
  });
  manualWin.on('closed', () => (manualWin = null));
}

function menu() {
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    { role: 'fileMenu' },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        { label: 'User manual', accelerator: 'F1', click: () => openManual() },
        { label: 'Uma Farm website', click: () => shell.openExternal('https://ryanbarnal.com/tech/uma-farm/') },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.setAboutPanelOptions({
    applicationName: 'Uma Farm',
    applicationVersion: app.getVersion(),
    credits: 'Created by Ryan Ocbina Barnal',
    copyright: '© 2026 Ryan Ocbina Barnal',
  });

  app.whenReady().then(() => {
    protocol.handle('app', (request) => {
      const { pathname } = new URL(request.url);
      const file = path.normalize(path.join(DIST, decodeURIComponent(pathname)));
      if (file !== DIST && !file.startsWith(DIST + path.sep)) return new Response('Not found', { status: 404 });
      return net.fetch(pathToFileURL(file).toString());
    });

    ipcMain.handle('save-as', async (_e, name, bytes) => {
      const ext = path.extname(name).slice(1);
      const r = await dialog.showSaveDialog(win, {
        defaultPath: path.join(app.getPath('documents'), name),
        filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : [],
      });
      if (r.canceled || !r.filePath) return false;
      await fs.writeFile(r.filePath, Buffer.from(bytes));
      return true;
    });
    ipcMain.handle('print-to-pdf', async (e, name) => {
      const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), name), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
      if (r.canceled || !r.filePath) return false;
      const pdf = await e.sender.printToPDF({ printBackground: false, pageSize: 'A4', margins: { marginType: 'default' } });
      await fs.writeFile(r.filePath, pdf);
      shell.openPath(r.filePath);
      return true;
    });

    setupLicense(ipcMain);
    setupUpdates(() => win);
    menu();
    createWindow();
    app.on('activate', () => {
      if (!BrowserWindow.getAllWindows().length) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (!isMac) app.quit();
  });
}
