const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('studio', {
  nativePicker: true,
  bootstrap: () => ipcRenderer.invoke('studio:bootstrap'),
  listStandards: () => ipcRenderer.invoke('studio:listStandards'),
  readStandard: id => ipcRenderer.invoke('studio:readStandard', id),
  listLibrary: () => ipcRenderer.invoke('studio:listLibrary'),
  readPractice: id => ipcRenderer.invoke('studio:readPractice', id),
  create: payload => ipcRenderer.invoke('studio:create', payload),
  derive: payload => ipcRenderer.invoke('studio:derive', payload),
  setLanguage: value => ipcRenderer.invoke('studio:language', value),
  save: payload => ipcRenderer.invoke('studio:save', payload),
  pickLibrary: raw => ipcRenderer.invoke('studio:pickLibrary', raw),
  pickWorkspace: raw => ipcRenderer.invoke('studio:pickWorkspace', raw),
  // Read-only report includes Profile selections, host binding and PATH discovery.
  workspaceStatus: () => ipcRenderer.invoke('studio:workspaceStatus'),
  copySetupGuidance: () => ipcRenderer.invoke('studio:copySetupGuidance'),
  readActive: payload => ipcRenderer.invoke('studio:readActive', payload),
  previewAdopt: payload => ipcRenderer.invoke('studio:previewAdopt', payload),
  applyAdopt: payload => ipcRenderer.invoke('studio:applyAdopt', payload),
  previewWithdraw: payload => ipcRenderer.invoke('studio:previewWithdraw', payload),
  applyWithdraw: payload => ipcRenderer.invoke('studio:applyWithdraw', payload),
});
