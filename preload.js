const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('store', {
  load: () => ipcRenderer.invoke('store:load'),
  save: text => ipcRenderer.invoke('store:save', text),
  onReload: fn => ipcRenderer.on('store:reload', () => fn()),
});
