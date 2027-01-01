// Main process: window, native menu, and every file operation. The page only reaches these through preload.js.
const { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, net, screen, shell, session } = require('electron');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath } = require('node:url');

const { LANGUAGES, pick, translate } = require('./main-text');
const { findUpdate, isDue } = require('./updates');

const REPO = 'https://github.com/joaoecmachado/markdown-desk';
const DEV_URL = app.isPackaged ? null : process.env.ELECTRON_RENDERER_URL || null;
const RENDERER = path.join(__dirname, 'renderer');
const INDEX = path.join(RENDERER, 'index.html');
const MARKDOWN = ['md', 'markdown', 'mdx'];
const IMPORT = ['docx', 'pdf', 'txt'];
const IMAGES = ['png', 'jpg', 'gif', 'webp'];
const THEMES = ['system', 'light', 'dark'];

// On Windows and Linux the page's top bar is the title bar, with the menus and the window buttons in it. macOS keeps its own.
const OWN_TITLE_BAR = process.platform !== 'darwin';

let win = null;
let dirtyCount = 0;
let closing = false;
let pendingPath = null;
let pageReady = false;

/* ---------- Settings kept by the main process: window size and theme ---------- */
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let settings = {};
function loadSettings() {
  try { settings = JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) || {}; } catch { settings = {}; }
}
function saveSettings() {
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));
  } catch (e) { console.error('Could not save settings:', e.message); }
}
const languageMode = () => (settings.language in LANGUAGES ? settings.language : 'system');
const t = (s) => translate(pick(languageMode(), app.getPreferredSystemLanguages()), s);
function windowBounds() {
  const b = settings.bounds;
  if (!b || ![b.x, b.y, b.width, b.height].every(Number.isFinite)) return { width: 1280, height: 800 };
  // Ignore a saved position on a monitor that is no longer connected.
  const visible = screen.getAllDisplays().some(({ workArea: a }) =>
    b.x < a.x + a.width - 80 && b.x + b.width > a.x + 80 && b.y >= a.y - 20 && b.y < a.y + a.height - 80);
  return visible ? b : { width: b.width, height: b.height };
}

/* ---------- Paths from the command line, "Open with", or a second launch ---------- */
function pathFromArgs(argv, cwd) {
  for (const arg of argv.slice(1).reverse()) {
    if (!arg || arg.startsWith('-')) continue;
    const full = path.resolve(cwd, arg);
    if (full === path.resolve(app.getAppPath()) || full === path.resolve(process.execPath)) continue;
    if (fs.existsSync(full)) return full;
  }
  return null;
}
function openPath(p) {
  if (!p) return;
  if (win && pageReady) win.webContents.send('open-path', p);
  else pendingPath = p;
}

/* ---------- Window ---------- */
const fillsScreen = () => win.isMaximized() || win.isFullScreen();
function createWindow() {
  pageReady = false; dirtyCount = 0; closing = false;
  win = new BrowserWindow({
    ...windowBounds(),
    minWidth: 640,
    minHeight: 400,
    show: false,
    title: 'Markdown Desk',
    icon: process.platform === 'linux' && !app.isPackaged ? path.join(__dirname, 'build', 'icon.png') : undefined,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0a0a0a' : '#ffffff',
    ...(OWN_TITLE_BAR && { titleBarStyle: 'hidden' }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  if (settings.maximized) win.maximize();
  for (const event of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) win.on(event, () => win.webContents.send('maximized', fillsScreen()));
  win.once('ready-to-show', () => win.show());

  // The page never navigates and never opens windows; web links go to the default browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto):/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  win.on('close', (e) => {
    settings.maximized = win.isMaximized();
    settings.bounds = win.getNormalBounds();
    saveSettings();
    if (closing || !dirtyCount) return;
    e.preventDefault();
    askBeforeClose();
  });
  win.on('closed', () => { win = null; });

  if (DEV_URL) win.loadURL(DEV_URL); else win.loadFile(INDEX);
}
let asking = false;
async function askBeforeClose() {
  if (asking) return;
  asking = true;
  try {
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning',
      message: dirtyCount === 1 ? t('1 file has unsaved changes.') : t('{n} files have unsaved changes.').replace('{n}', dirtyCount),
      detail: t('If you don\'t save, the changes are lost.'),
      buttons: [t('Save all'), t('Don\'t save'), t('Cancel')],
      defaultId: 0, cancelId: 2, noLink: true,
    });
    if (response === 0) win?.webContents.send('menu', 'save-all-and-close');
    if (response === 1) {
      // The page first drops the copies it keeps for recovery. If it doesn't answer, the window closes anyway.
      const asked = win;
      asked?.webContents.send('menu', 'discard-and-close');
      setTimeout(() => { if (win && win === asked) closeNow(); }, 1500);
    }
  } finally { asking = false; }
}
function closeNow() { if (closing) return; closing = true; win?.close(); }

/* ---------- Menu ---------- */
function buildMenu() {
  const send = (action) => () => win?.webContents.send('menu', action);
  const mac = process.platform === 'darwin';
  const item = (label, action, accelerator) => ({ id: action, label: t(label), accelerator, click: send(action) });
  // The editor handles these keys itself, only while it has the focus.
  const inEditor = (label, action, accelerator) => ({ ...item(label, action, accelerator), registerAccelerator: false });
  const sep = { type: 'separator' };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ role: 'appMenu' }] : []),
    { label: t('&File'), submenu: [
      item('New File…', 'new-file', 'CmdOrCtrl+N'),
      sep,
      item('Open Folder…', 'open-folder', 'CmdOrCtrl+O'),
      item('Open File…', 'open-file', 'CmdOrCtrl+Shift+O'),
      item('Close Folder', 'close-folder'),
      item('Quick Open…', 'quick-open', 'CmdOrCtrl+P'),
      sep,
      item('Save', 'save', 'CmdOrCtrl+S'),
      item('Save All', 'save-all', 'CmdOrCtrl+Alt+S'),
      sep,
      item('Discard Changes', 'discard'),
      item('Show in Folder', 'reveal'),
      sep,
      item('Print…', 'print'),
      item('Save as PDF…', 'save-pdf'),
      sep,
      mac ? { role: 'close' } : { role: 'quit', label: t('Quit') },
    ] },
    { label: t('&Edit'), submenu: [
      { role: 'undo', label: t('Undo') }, { role: 'redo', label: t('Redo') },
      sep,
      { role: 'cut', label: t('Cut') }, { role: 'copy', label: t('Copy') }, { role: 'paste', label: t('Paste') }, { role: 'selectAll', label: t('Select All') },
      sep,
      item('Find…', 'find', 'CmdOrCtrl+F'),
      item('Replace…', 'replace', mac ? 'Alt+Cmd+F' : 'Ctrl+H'),
      item('Go to Heading…', 'headings', 'CmdOrCtrl+G'),
      sep,
      inEditor('Bold', 'bold', 'CmdOrCtrl+B'),
      inEditor('Italic', 'italic', 'CmdOrCtrl+I'),
      inEditor('Link', 'link', 'CmdOrCtrl+K'),
    ] },
    { label: t('&View'), submenu: [
      item('Files Column', 'toggle-files', 'CmdOrCtrl+1'),
      item('Source Column', 'toggle-source', 'CmdOrCtrl+2'),
      item('Preview Column', 'toggle-preview', 'CmdOrCtrl+3'),
      sep,
      item('Wrap Long Lines', 'toggle-wrap', 'Alt+Z'),
      sep,
      { label: t('Language'), submenu: ['system', ...Object.keys(LANGUAGES)].map((l) => ({
        id: `language-${l}`, label: LANGUAGES[l] ?? t('System'), type: 'radio', checked: l === languageMode(), click: send(`language-${l}`),
      })) },
      sep,
      { role: 'resetZoom', label: t('Actual Size') }, { role: 'zoomIn', label: t('Zoom In') }, { role: 'zoomOut', label: t('Zoom Out') },
      sep,
      { role: 'togglefullscreen', label: t('Full Screen') },
      ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' }]),
    ] },
    { role: 'windowMenu', label: t('&Window') },
    { role: 'help', label: t('&Help'), submenu: [
      item('Check for Updates…', 'check-updates'),
      item('What’s New', 'whats-new'),
      item('Report a Bug…', 'report-bug'),
      item('Suggest an Idea…', 'suggest-idea'),
      sep,
      { label: t('Markdown Desk on GitHub'), click: () => shell.openExternal(REPO) },
    ] },
  ]));
}

/** The menus as data for the page. The Window menu is left out: its entries are the window buttons. */
const menuEntries = (items, parent = '') => items.flatMap((item, i) => (!item.visible || item.role?.toLowerCase() === 'windowmenu' ? [] : [{
  id: `${parent}${i}`,
  type: item.type,
  label: item.label.replace(/&(.)/g, '$1'),
  enabled: item.enabled,
  checked: item.checked,
  keys: String(item.accelerator ?? item.getDefaultRoleAccelerator?.() ?? '').replace(/CmdOrCtrl|CommandOrControl|Control/, 'Ctrl').replace('Shift+Ctrl', 'Ctrl+Shift').replace(/Plus$/, '+'),
  submenu: item.submenu ? menuEntries(item.submenu.items, `${parent}${i}.`) : undefined,
}]));

/* ---------- Updates ---------- */
// Windows updates the Store version itself, and GitHub can have a release before the Store does, so that version never asks GitHub.
const FROM_STORE = !!process.windowsStore;
let found = null;
async function checkUpdate() {
  found = await findUpdate((...a) => net.fetch(...a), app.getVersion(), process);
  settings.updatesChecked = Date.now(); saveSettings();
  return found && { version: found.version, file: found.file };
}

/* ---------- Bridge: named operations only ---------- */
// Failures travel as data, so the page sees "ENOENT: ..." and not Electron's wrapper text.
function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!win || event.senderFrame !== win.webContents.mainFrame) return { error: 'EPERM: unknown sender' };
    try { return { value: await fn(...args) }; }
    catch (e) { return { error: e.code && !String(e.message).startsWith(e.code) ? `${e.code}: ${e.message}` : String(e.message || e) }; }
  });
}
const text = (v, what) => { if (typeof v !== 'string' || !v || v.includes('\0')) throw new Error(`EINVAL: ${what} is not valid`); return v; };
const absolute = (p) => { if (!path.isAbsolute(text(p, 'path'))) throw new Error('EINVAL: the path is not a full path'); return p; };

// The page only ever saves Markdown, so it can't write a program or a script.
const markdown = (p) => { if (!MARKDOWN.includes(path.extname(absolute(p)).slice(1).toLowerCase())) throw new Error('EINVAL: not a Markdown file'); return p; };
/** Whether a file: address is one of the app's own files. A document must not make Windows open one on another computer. */
function ownFile(url) {
  try {
    const p = path.relative(RENDERER, fileURLToPath(url));
    return p !== '' && !p.startsWith('..') && !path.isAbsolute(p);
  } catch { return false; }
}

function registerBridge() {
  handle('fs:readdir', async (p) => (await fsp.readdir(absolute(p), { withFileTypes: true })).map((e) => ({
    name: e.name, isDirectory: e.isDirectory(), isFile: e.isFile(), isSymbolicLink: e.isSymbolicLink(),
  })));
  handle('fs:stat', async (p) => {
    const s = await fsp.stat(absolute(p));
    return { isDirectory: s.isDirectory(), isFile: s.isFile(), size: s.size, mtimeMs: s.mtimeMs };
  });
  handle('fs:readFile', async (p, encoding) => {
    const data = await fsp.readFile(absolute(p));
    if (encoding === 'base64') return data.toString('base64');
    // Decoding anything else as UTF-8 would replace bytes, and saving would then damage the file.
    try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data); }
    catch { throw new Error('EENCODING: not UTF-8'); }
  });
  handle('fs:writeFile', async (p, data) => {
    if (typeof data !== 'string') throw new Error('EINVAL: content is not text');
    await fsp.writeFile(markdown(p), data, 'utf8');
  });
  handle('fs:createFile', async (p, data) => fsp.writeFile(markdown(p), String(data), { encoding: 'utf8', flag: 'wx' }));
  handle('fs:createImage', async (p, base64) => {
    if (!IMAGES.includes(path.extname(absolute(p)).slice(1))) throw new Error('EINVAL: not a picture');
    await fsp.writeFile(p, Buffer.from(String(base64), 'base64'), { flag: 'wx' });
  });
  handle('fs:exists', async (p) => fs.existsSync(absolute(p)));
  handle('fs:realpath', async (p) => {
    const typed = text(p, 'path');
    return fsp.realpath(path.resolve(os.homedir(), typed.replace(/^~(?=$|[\\/])/, os.homedir())));
  });
  handle('homedir', async () => os.homedir());
  handle('pickFolder', async (from) => {
    const r = await dialog.showOpenDialog(win, { defaultPath: from || undefined, properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });
  handle('pickFile', async (from) => {
    const r = await dialog.showOpenDialog(win, { defaultPath: from || undefined, properties: ['openFile'], filters: [
      { name: t('Markdown, Word, PDF and text'), extensions: [...MARKDOWN, ...IMPORT] }, { name: 'Markdown', extensions: MARKDOWN },
    ] });
    return r.canceled ? null : r.filePaths[0];
  });
  handle('pickNewFile', async (name, from) => {
    const file = path.basename(text(name, 'name'));
    const r = await dialog.showSaveDialog(win, { defaultPath: from ? path.join(absolute(from), file) : file, filters: [{ name: 'Markdown', extensions: MARKDOWN }] });
    if (r.canceled || !r.filePath) return null;
    if (MARKDOWN.includes(path.extname(r.filePath).slice(1).toLowerCase())) return r.filePath;
    // The dialog asked about the typed name only, so the name with .md must be free.
    const p = `${r.filePath}.md`;
    if (fs.existsSync(p)) throw new Error(`EEXIST: ${p}`);
    return p;
  });
  handle('savePdf', async (name, from) => {
    const file = path.basename(text(name, 'name'));
    const r = await dialog.showSaveDialog(win, { defaultPath: from ? path.join(absolute(from), file) : file, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (r.canceled || !r.filePath) return null;
    const typed = path.extname(r.filePath).toLowerCase() === '.pdf';
    const p = typed ? r.filePath : `${r.filePath}.pdf`;
    // The dialog asked about the typed name only, so the name with .pdf must be free.
    if (!typed && fs.existsSync(p)) throw new Error(`EEXIST: ${p}`);
    const pageSize = ['US', 'CA', 'MX'].includes(app.getLocaleCountryCode()) ? 'Letter' : 'A4';
    await fsp.writeFile(p, await win.webContents.printToPDF({ pageSize, printBackground: true, margins: { top: 0.7, bottom: 0.7, left: 0.7, right: 0.7 }, generateDocumentOutline: true }));
    return p;
  });
  handle('reveal', async (p) => shell.showItemInFolder(absolute(p)));
  handle('initialPath', async () => { pageReady = true; const p = pendingPath; pendingPath = null; return p; });
  handle('getTheme', async () => nativeTheme.themeSource);
  handle('setTheme', async (mode) => {
    if (!THEMES.includes(mode)) throw new Error('EINVAL: unknown theme');
    nativeTheme.themeSource = mode; settings.theme = mode; saveSettings();
  });
  // The page draws the menus itself, in its own colours. An entry's id is its place in them, such as "0.3".
  handle('getMenu', async () => menuEntries(Menu.getApplicationMenu().items));
  handle('runMenu', async (id) => {
    let items = Menu.getApplicationMenu().items, item;
    for (const i of text(id, 'menu entry').split('.')) { item = items?.[i]; items = item?.submenu?.items; }
    if (!item || item.submenu || !item.enabled) throw new Error('EINVAL: unknown menu entry');
    item.click({}, win, win.webContents);
  });
  handle('window:isMaximized', async () => fillsScreen());
  handle('window:minimize', async () => win.minimize());
  handle('window:toggleMaximize', async () => {
    if (win.isFullScreen()) win.setFullScreen(false);
    else if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  });
  handle('window:close', async () => win.close());
  handle('getLanguage', async () => ({ mode: languageMode(), system: app.getPreferredSystemLanguages() }));
  handle('setLanguage', async (mode) => {
    if (mode !== 'system' && !(mode in LANGUAGES)) throw new Error('EINVAL: unknown language');
    settings.language = mode; saveSettings(); buildMenu();
  });
  handle('updates:mode', async () => (FROM_STORE ? 'store' : settings.updates === false ? 'off' : 'on'));
  handle('updates:setAutomatic', async (on) => { settings.updates = on === true; saveSettings(); });
  handle('updates:check', async () => (FROM_STORE ? null : checkUpdate()));
  // Not while developing: UPDATE_CHECK is for the tests.
  handle('updates:checkIfDue', async () => {
    if (FROM_STORE || !(app.isPackaged || process.env.UPDATE_CHECK) || !isDue(settings, Date.now())) return null;
    const update = await checkUpdate();
    return update?.file && update.version !== settings.updatesSkipped ? update : null;
  });
  handle('updates:skip', async () => { if (found) { settings.updatesSkipped = found.version; saveSettings(); } });
  handle('updates:open', async () => {
    if (FROM_STORE) await shell.openExternal('ms-windows-store://downloadsandupdates');
    else if (found) await shell.openExternal(found.url);
  });
  handle('setDirty', async (n) => { dirtyCount = Number(n) || 0; if (process.platform === 'darwin') win.setDocumentEdited(dirtyCount > 0); });
  handle('closeNow', async () => closeNow());
}

/* ---------- Start ---------- */
if (!app.requestSingleInstanceLock()) app.quit();
else {
  pendingPath = pathFromArgs(process.argv, process.cwd());
  app.on('second-instance', (_e, argv, cwd) => {
    const p = pathFromArgs(argv, cwd);
    if (!win) { pendingPath = p; createWindow(); return; }
    if (win.isMinimized()) win.restore();
    win.focus();
    openPath(p);
  });
  app.on('open-file', (e, p) => { e.preventDefault(); openPath(p); if (!win && app.isReady()) createWindow(); });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.whenReady().then(() => {
    loadSettings();
    if (THEMES.includes(settings.theme)) nativeTheme.themeSource = settings.theme;
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, done) => done(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    // Otherwise Chromium downloads spelling dictionaries at start; the app stays offline.
    session.defaultSession.setSpellCheckerEnabled(false);
    if (process.platform !== 'darwin') session.defaultSession.setSpellCheckerLanguages([]);
    session.defaultSession.webRequest.onBeforeRequest((r, done) => done({ cancel: /^file:/i.test(r.url) && !ownFile(r.url) }));
    registerBridge(); buildMenu(); createWindow();
    app.on('activate', () => { if (!win) createWindow(); });
  });
}
