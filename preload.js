// The only API the page gets. Every entry is a named operation handled in main.js.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const call = (channel) => async (...args) => {
  const r = await ipcRenderer.invoke(channel, ...args);
  if (r.error) throw new Error(r.error);
  return r.value;
};
const listen = (channel) => (fn) => {
  const handler = (_event, value) => fn(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.off(channel, handler);
};

contextBridge.exposeInMainWorld('mdDesk', {
  platform: process.platform,
  fs: {
    readdir: call('fs:readdir'),
    stat: call('fs:stat'),
    readFile: call('fs:readFile'),
    writeFile: call('fs:writeFile'),
    createFile: call('fs:createFile'),
    createImage: call('fs:createImage'),
    exists: call('fs:exists'),
    realpath: call('fs:realpath'),
  },
  homedir: call('homedir'),
  pickFolder: call('pickFolder'),
  pickFile: call('pickFile'),
  pickNewFile: call('pickNewFile'),
  savePdf: call('savePdf'),
  reveal: call('reveal'),
  initialPath: call('initialPath'),
  // macOS shows the menus at the top of the screen and draws its own window buttons.
  ...(process.platform !== 'darwin' && {
    getMenu: call('getMenu'),
    runMenu: call('runMenu'),
    window: {
      isMaximized: call('window:isMaximized'),
      onMaximized: listen('maximized'),
      minimize: () => call('window:minimize')(),
      toggleMaximize: () => call('window:toggleMaximize')(),
      close: () => call('window:close')(),
    },
  }),
  getTheme: call('getTheme'),
  setTheme: call('setTheme'),
  getLanguage: call('getLanguage'),
  setLanguage: call('setLanguage'),
  updates: {
    mode: call('updates:mode'),
    setAutomatic: call('updates:setAutomatic'),
    check: call('updates:check'),
    checkIfDue: call('updates:checkIfDue'),
    skip: call('updates:skip'),
    open: call('updates:open'),
  },
  setDirty: call('setDirty'),
  closeNow: call('closeNow'),
  onMenu: listen('menu'),
  onOpenPath: listen('open-path'),
  pathForFile: (file) => webUtils.getPathForFile(file),
});
