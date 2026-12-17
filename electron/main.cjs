// Proceso principal de Electron: abre el juego (dist/index.html) en una ventana de escritorio.
const { app, BrowserWindow, shell, Menu } = require('electron');
const path = require('node:path');

function crear_ventana() {
  const ventana = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 360,
    minHeight: 600,
    backgroundColor: '#030a07',
    title: 'Batalla Naval — Centro de Mando',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  // Los enlaces externos se abren en el navegador, nunca dentro de la app.
  ventana.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  ventana.webContents.on('will-navigate', (evento, url) => {
    if (!url.startsWith('file://')) {
      evento.preventDefault();
      if (/^https?:/.test(url)) void shell.openExternal(url);
    }
  });
  const url_dev = process.env.BATALLA_NAVAL_URL; // opcional: `desktop:dev` apunta al servidor de Vite
  if (url_dev) void ventana.loadURL(url_dev);
  else void ventana.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  crear_ventana();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) crear_ventana();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
