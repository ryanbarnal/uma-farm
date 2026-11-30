const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  saveAs: (name, bytes) => ipcRenderer.invoke('save-as', name, bytes),
  printToPdf: (name) => ipcRenderer.invoke('print-to-pdf', name),
  license: {
    status: () => ipcRenderer.invoke('license-status'),
    activate: (key) => ipcRenderer.invoke('license-activate', key),
    deactivate: () => ipcRenderer.invoke('license-deactivate'),
  },
  updates: {
    onChange: (cb) => ipcRenderer.on('update', (_e, state) => cb(state)),
    check: () => ipcRenderer.invoke('update-check'),
    install: () => ipcRenderer.invoke('update-install'),
    openDownloadPage: () => ipcRenderer.invoke('update-download-page'),
  },
});
