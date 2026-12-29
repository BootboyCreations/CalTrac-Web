const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('caltracDesktop', {
  openInstallerPage: () => ipcRenderer.invoke('open-installer-page')
});
