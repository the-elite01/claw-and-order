const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('store', {
  load: () => ipcRenderer.invoke('store:load'),
  save: text => ipcRenderer.invoke('store:save', text),
  // Each asks where to save, and resolves false if the person cancels.
  saveFile: (name, bytes, filters) => ipcRenderer.invoke('file:save', name, bytes, filters),
  savePdf: name => ipcRenderer.invoke('page:pdf', name),
  print: () => ipcRenderer.invoke('page:print'),
  onReload: fn => ipcRenderer.on('store:reload', () => fn()),
});
