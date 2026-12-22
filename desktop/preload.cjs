// The only things the page can ask the desktop app for; see src/desktop.ts.
// Plain CommonJS, as preload scripts in a sandboxed window have to be.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('desktop', {
  sync: (serverUrl, token, body) =>
    ipcRenderer.invoke('sync', serverUrl, token, body),
  show: () => ipcRenderer.invoke('show'),
  choices: () => ipcRenderer.invoke('choices'),
  choose: (change) => ipcRenderer.invoke('choose', change),
})
