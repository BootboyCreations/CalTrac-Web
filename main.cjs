const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const HOST = '127.0.0.1';
const PORT = 51347;
const APP_ORIGIN = `http://${HOST}:${PORT}`;
const INSTALLER_WORKFLOW_URL = 'https://github.com/BootboyCreations/CalTrac-Web/actions/workflows/windows-installer.yml';
const APP_ROOT = path.resolve(__dirname);
let mainWindow;
let server;

function resolveRequestPath(requestUrl) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(requestUrl, APP_ORIGIN).pathname);
  } catch (_) {
    return null;
  }
  const relativePath = pathname.replace(/^[/\\]+/, '') || 'index.html';
  const filePath = path.resolve(APP_ROOT, relativePath);
  const relativeToRoot = path.relative(APP_ROOT, filePath);
  if (relativeToRoot.startsWith('..') || path.isAbsolute(relativeToRoot)) return null;
  return filePath;
}

function contentType(filePath) {
  switch (path.extname(filePath).toLowerCase()) {
    case '.html': return 'text/html; charset=utf-8';
    case '.js':
    case '.cjs': return 'application/javascript; charset=utf-8';
    case '.css': return 'text/css; charset=utf-8';
    case '.json': return 'application/json; charset=utf-8';
    case '.webmanifest': return 'application/manifest+json; charset=utf-8';
    case '.txt': return 'text/plain; charset=utf-8';
    case '.svg': return 'image/svg+xml';
    case '.png': return 'image/png';
    default: return 'application/octet-stream';
  }
}

function startLocalServer() {
  return new Promise((resolve, reject) => {
    server = http.createServer((request, response) => {
      if (request.headers.host !== `${HOST}:${PORT}`) {
        response.writeHead(403).end('Forbidden');
        return;
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.writeHead(405, { Allow: 'GET, HEAD' }).end();
        return;
      }
      const filePath = resolveRequestPath(request.url || '/');
      if (!filePath) {
        response.writeHead(403).end('Forbidden');
        return;
      }
      fs.readFile(filePath, (error, contents) => {
        if (error) {
          response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
          return;
        }
        response.writeHead(200, {
          'Content-Type': contentType(filePath),
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store'
        });
        response.end(request.method === 'HEAD' ? undefined : contents);
      });
    });
    server.once('error', reject);
    server.listen(PORT, HOST, resolve);
  });
}

async function setWindowIconFromBrand() {
  if (process.platform !== 'win32' || !mainWindow) return;

  try {
    const iconBounds = await mainWindow.webContents.executeJavaScript(`(() => {
      const mark = document.querySelector('.brand-mark');
      if (!mark) return null;
      const bounds = mark.getBoundingClientRect();
      const size = Math.ceil(Math.max(bounds.width, bounds.height));
      return {
        x: Math.max(0, Math.floor(bounds.x + (bounds.width - size) / 2)),
        y: Math.max(0, Math.floor(bounds.y + (bounds.height - size) / 2)),
        width: size,
        height: size
      };
    })()`);
    if (!iconBounds) return;

    const image = await mainWindow.capturePage(iconBounds);
    if (!image.isEmpty()) mainWindow.setIcon(image);
  } catch (_) {}
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 900,
    minHeight: 620,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#101411',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, 'preload.cjs'),
      webSecurity: true
    }
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(`${APP_ORIGIN}/`)) event.preventDefault();
  });
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    void setWindowIconFromBrand();
  });
  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.loadURL(`${APP_ORIGIN}/`);
}

const hasSingleInstance = app.requestSingleInstanceLock();
if (!hasSingleInstance) {
  app.quit();
} else {
  ipcMain.handle('open-installer-page', async (event) => {
    if (event.sender !== mainWindow?.webContents) return false;
    await shell.openExternal(INSTALLER_WORKFLOW_URL);
    return true;
  });
  app.setAppUserModelId('com.caltrac.desktop');
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    try {
      await startLocalServer();
      createWindow();
    } catch (error) {
      dialog.showErrorBox('CalTrac could not start', `The local app server could not open port ${PORT}. Close the other app using that port and try again.\n\n${error.message}`);
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && server?.listening) createWindow();
  });
  app.on('before-quit', () => server?.close());
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
