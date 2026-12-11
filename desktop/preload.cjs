// The only bridge between the game page (sandboxed, no Node) and the desktop shell.
const { contextBridge, ipcRenderer } = require('electron');

const listen = (channel, callback) => {
  const handler = (_event, value) => callback(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.off(channel, handler);
};

contextBridge.exposeInMainWorld('emberDesktop', {
  info: () => ipcRenderer.invoke('app:info'),
  lan: {
    interfaces: () => ipcRenderer.invoke('lan:interfaces'),
    status: () => ipcRenderer.invoke('lan:status'),
    host: address => ipcRenderer.invoke('lan:host', address),
    stop: () => ipcRenderer.invoke('lan:stop'),
    parseInvite: text => ipcRenderer.invoke('lan:parse-invite', text),
    onChange: callback => listen('lan:changed', callback),
  },
  update: {
    status: () => ipcRenderer.invoke('update:status'),
    check: () => ipcRenderer.invoke('update:check'),
    install: () => ipcRenderer.invoke('update:install'),
    onChange: callback => listen('update:changed', callback),
  },
});
