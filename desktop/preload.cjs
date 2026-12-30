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
  takeHabits: () => ipcRenderer.invoke('take-habits'),
  onHabit: (listener) => {
    const pressed = () => listener()
    ipcRenderer.on('habit', pressed)
    return () => ipcRenderer.removeListener('habit', pressed)
  },
  choices: () => ipcRenderer.invoke('choices'),
  choose: (change) => ipcRenderer.invoke('choose', change),
})
