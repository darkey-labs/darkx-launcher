'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const on = (ch) => (cb) => {
  const fn = (_e, payload) => cb(payload);
  ipcRenderer.on(ch, fn);
  return () => ipcRenderer.removeListener(ch, fn);
};

contextBridge.exposeInMainWorld('setupApi', {
  init: () => ipcRenderer.invoke('setup:init'),
  pickFolder: (currentDir) => ipcRenderer.invoke('setup:pickFolder', currentDir),
  startInstall: (opts) => ipcRenderer.invoke('setup:start', opts),
  launchApp: () => ipcRenderer.invoke('setup:launch'),
  winMin: () => ipcRenderer.invoke('setup:winMin'),
  winClose: () => ipcRenderer.invoke('setup:winClose'),
  onProgress: on('setup:progress'),
  onDone: on('setup:done'),
  onError: on('setup:error')
});
