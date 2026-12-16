// The only bridge between the game page (sandboxed, no Node) and the desktop shell.
const { contextBridge, ipcRenderer } = require('electron');

const listen = (channel, callback) => {
  const handler = (_event, value) => callback(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.off(channel, handler);
};

const bridge = {
  info: () => ipcRenderer.invoke('app:info'),
  setLocale: locale => ipcRenderer.invoke('app:set-locale', locale),
  lan: {
    interfaces: () => ipcRenderer.invoke('lan:interfaces'),
    status: () => ipcRenderer.invoke('lan:status'),
    session: () => ipcRenderer.invoke('lan:session'),
    disconnectFriends: () => ipcRenderer.invoke('lan:disconnect-friends'),
    host: address => ipcRenderer.invoke('lan:host', address),
    stop: () => ipcRenderer.invoke('lan:stop'),
    closeToSolo: () => ipcRenderer.invoke('lan:close-to-solo'),
    parseInvite: text => ipcRenderer.invoke('lan:parse-invite', text),
    onChange: callback => listen('lan:changed', callback),
  },
  update: {
    status: () => ipcRenderer.invoke('update:status'),
    check: () => ipcRenderer.invoke('update:check'),
    setAutomatic: value => ipcRenderer.invoke('update:set-automatic', value),
    download: () => ipcRenderer.invoke('update:download'),
    install: () => ipcRenderer.invoke('update:install'),
    onChange: callback => listen('update:changed', callback),
  },
};

if (process.isMainFrame && location.protocol === 'app:' && location.host === 'ember-quay') {
  contextBridge.exposeInMainWorld('emberDesktop', bridge);
}
