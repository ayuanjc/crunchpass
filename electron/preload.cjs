const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cramDesktop', {
  isDesktop: true,
  httpRequest: (req) => ipcRenderer.invoke('http:request', req),
  secretGet: (k) => ipcRenderer.invoke('secret:get', k),
  secretSet: (k, v) => ipcRenderer.invoke('secret:set', k, v),
});
