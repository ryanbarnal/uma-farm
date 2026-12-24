const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('maker', {
  state: () => ipcRenderer.invoke('state'),
  chooseKey: () => ipcRenderer.invoke('choose-key'),
  setup: (form) => ipcRenderer.invoke('setup', form),
  unlock: (pw) => ipcRenderer.invoke('unlock', pw),
  lock: () => ipcRenderer.invoke('lock'),
  changePassword: (form) => ipcRenderer.invoke('change-password', form),
  issue: (form) => ipcRenderer.invoke('issue', form),
  verify: (key) => ipcRenderer.invoke('verify', key),
  copy: (text) => ipcRenderer.invoke('copy', text),
  log: () => ipcRenderer.invoke('log'),
  exportLog: () => ipcRenderer.invoke('export-log'),
  backup: () => ipcRenderer.invoke('backup'),
  restore: (pw) => ipcRenderer.invoke('restore', pw),
  onLocked: (cb) => ipcRenderer.on('locked', () => cb()),
});
