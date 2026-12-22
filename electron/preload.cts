// The only bridge between the page and the disk. Keep it this small.
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('boards', {
  // True in a window the automated checks opened: electron/main.cts passes the switch to such a window and to no other.
  testRun: process.argv.includes('--cutting-boards-test-run'),
  dir: () => ipcRenderer.invoke('designs:dir'),
  list: () => ipcRenderer.invoke('designs:list'),
  read: (file: string) => ipcRenderer.invoke('designs:read', file),
  write: (file: string, text: string) => ipcRenderer.invoke('designs:write', file, text),
  remove: (file: string) => ipcRenderer.invoke('designs:delete', file),
  reveal: () => ipcRenderer.invoke('designs:reveal'),
  pickSave: (defaultName: string) => ipcRenderer.invoke('designs:pickSave', defaultName),
  pickOpen: () => ipcRenderer.invoke('designs:pickOpen'),
  pathOf: (file: string) => ipcRenderer.invoke('designs:pathOf', file),
  writeAt: (full: string, text: string) => ipcRenderer.invoke('designs:writeAt', full, text),
  boxes: (next?: string) => ipcRenderer.invoke('designs:boxes', next),
  savePdf: (defaultName: string) => ipcRenderer.invoke('pdf:save', defaultName),
  saveSet: (defaultName: string, files: { suffix: string; text: string }[]) => ipcRenderer.invoke('files:saveSet', defaultName, files),
});
