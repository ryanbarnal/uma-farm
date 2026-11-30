const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('maker', {
  state: () => ipcRenderer.invoke('state'),
  issue: (form) => ipcRenderer.invoke('issue', form),
  verify: (key) => ipcRenderer.invoke('verify', key),
  copy: (text) => ipcRenderer.invoke('copy', text),
  log: () => ipcRenderer.invoke('log'),
  openLog: () => ipcRenderer.invoke('open-log'),
  chooseKey: () => ipcRenderer.invoke('choose-key'),
  createKey: () => ipcRenderer.invoke('create-key'),
});
