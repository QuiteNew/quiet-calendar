// The only things the page can ask the desktop app for; see src/desktop.ts.
// Plain CommonJS, as preload scripts in a sandboxed window have to be.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('desktop', {
  sync: (serverUrl, token, body) =>
    ipcRenderer.invoke('sync', serverUrl, token, body),
  takeFile: () => ipcRenderer.invoke('take-file'),
  onFile: (listener) => {
    const heard = () => listener()
    ipcRenderer.on('file', heard)
    return () => ipcRenderer.removeListener('file', heard)
  },
  show: () => ipcRenderer.invoke('show'),
  notify: (note) => ipcRenderer.invoke('notify', note),
  takePressed: () => ipcRenderer.invoke('take-pressed'),
  onPressed: (listener) => {
    const heard = () => listener()
    ipcRenderer.on('pressed', heard)
    return () => ipcRenderer.removeListener('pressed', heard)
  },
  choices: () => ipcRenderer.invoke('choices'),
  choose: (change) => ipcRenderer.invoke('choose', change),
  copyDue: () => ipcRenderer.invoke('copy-due'),
  keepCopy: (backup) => ipcRenderer.invoke('keep-copy', backup),
  showCopies: () => ipcRenderer.invoke('show-copies'),
})
