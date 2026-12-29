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
  reveal: (full: string) => ipcRenderer.invoke('designs:reveal', full),
  recent: () => ipcRenderer.invoke('designs:recent'),
  openRecent: (full: string) => ipcRenderer.invoke('designs:openRecent', full),
  forget: (full: string) => ipcRenderer.invoke('designs:forget', full),
  readAt: (full: string) => ipcRenderer.invoke('designs:readAt', full),
  pickSave: (defaultName: string) => ipcRenderer.invoke('designs:pickSave', defaultName),
  pickOpen: () => ipcRenderer.invoke('designs:pickOpen'),
  writeAt: (full: string, text: string) => ipcRenderer.invoke('designs:writeAt', full, text),
  keep: (full: string | null, mark?: string) => ipcRenderer.invoke('designs:keep', full, mark),
  resume: (mark: string) => ipcRenderer.invoke('designs:resume', mark),
  boxes: (next?: string) => ipcRenderer.invoke('designs:boxes', next),
  savePdf: (defaultName: string) => ipcRenderer.invoke('pdf:save', defaultName),
  writeBeside: (full: string, files: { name: string; text: string }[]) => ipcRenderer.invoke('designs:writeBeside', full, files),
});
