const { app, BrowserWindow, dialog, clipboard, ipcMain } = require('electron');
const { parseArgs } = require('node:util');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const optionalKeys = ['library', 'id', 'workspace', 'workspace-identity', 'operation'];
const appIndex = process.argv.findIndex((arg, i) => i > 0 && path.resolve(arg) === __dirname);
const { values } = parseArgs({
  args: process.argv.slice(appIndex < 0 ? 2 : appIndex + 1),
  strict: false,
  options: Object.fromEntries(optionalKeys.map(key => [key, { type: 'string' }])),
});

const page = pathToFileURL(path.resolve(__dirname, '../plugins/forgerail/assets/studio/index.html')).href;
let service;
app.whenReady().then(async () => {
  const { createStudio } = await import("../plugins/forgerail/scripts/lib/studio-service.mjs");
  const win = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 900,
    minHeight: 620,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  service = createStudio(values, async kind => {
    const result = await dialog.showOpenDialog(win, { properties: kind === 'library' ? ['openDirectory', 'createDirectory'] : ['openDirectory'] });
    return result.canceled ? null : result.filePaths[0];
  });
  const { t } = service;
  win.webContents.on('will-prevent-unload', event => {
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      message: t('放弃未保存的正文并关闭窗口？', 'Close and discard unsaved edits?', '未保存の変更を破棄して閉じますか？'),
      buttons: [t('继续编辑', 'Keep editing', '編集を続ける'), t('放弃修改', 'Discard changes', '変更を破棄')],
      defaultId: 0,
      cancelId: 0,
    });
    if (choice === 1) event.preventDefault();
  });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());

  for (const [channel, handler] of service.handlers) {
    ipcMain.handle(channel, async (event, ...args) => {
      if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame || event.senderFrame.url !== page)
        throw new Error('Unauthorized request origin');
      const result = await handler(...args);
      if (channel === 'studio:copySetupGuidance') clipboard.writeText(result);
      else return result;
    });
  }
  win.loadURL(page);
});
app.on('window-all-closed', async () => { try { await service?.close(); } finally { app.quit(); } });
