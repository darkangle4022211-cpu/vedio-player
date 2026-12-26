const { app, BrowserWindow, ipcMain, dialog, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { MpvController } = require('./mpvController.cjs');
const { initUpdater } = require('./updater.cjs');

// Prevent glibc iconv SIGSEGV on static Linux environments
process.env.GCONV_PATH = '/dev/null';

// Force Electron to run on X11 so X11 Window IDs (--wid) are guaranteed to work even under Wayland sessions via XWayland
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('ozone-platform', 'x11');
}

// Universal high-performance hardware acceleration flags for Linux (Intel/AMD/NVIDIA) & Windows
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('allow-file-access-from-files');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-accelerated-video-decode');
app.commandLine.appendSwitch('enable-features', 'VaapiVideoDecodeLinuxGL,VaapiVideoDecoder');

let videoWindow = null;
let mainWindow = null;
let mpv = null;
let updaterService = null;
let isSyncing = false;

const MEDIA_EXTENSIONS = new Set([
  '.mp4', '.mkv', '.avi', '.webm', '.mov', '.flv', '.wmv', '.m4v', '.ts',
  '.3gp', '.ogv', '.vob', '.mts', '.m2ts', '.mpg', '.mpeg',
  '.mp3', '.flac', '.wav', '.ogg', '.opus', '.aac', '.m4a', '.wma'
]);

const SUBTITLE_EXTENSIONS = new Set(['.srt', '.vtt', '.ass', '.ssa', '.sub']);

function isMediaFile(file) {
  const ext = path.extname(file).toLowerCase();
  return MEDIA_EXTENSIONS.has(ext);
}

function scanSubtitlesInFolder(mediaFilePath) {
  try {
    const dir = path.dirname(mediaFilePath);
    const base = path.basename(mediaFilePath, path.extname(mediaFilePath)).toLowerCase();
    const files = fs.readdirSync(dir);
    const results = [];

    files.forEach(f => {
      const ext = path.extname(f).toLowerCase();
      if (SUBTITLE_EXTENSIONS.has(ext)) {
        const fullPath = path.join(dir, f);
        const fBase = path.basename(f, ext).toLowerCase();
        let label = f;
        if (fBase.includes('eng') || fBase.includes('.en')) label = 'English (External)';
        else if (fBase.includes('spa') || fBase.includes('.es')) label = 'Spanish (External)';
        else if (fBase.includes('fre') || fBase.includes('fra') || fBase.includes('.fr')) label = 'French (External)';
        else if (fBase.includes('ger') || fBase.includes('deu') || fBase.includes('.de')) label = 'German (External)';
        else if (fBase.includes('hin') || fBase.includes('.hi')) label = 'Hindi (External)';
        else if (fBase.includes('ara') || fBase.includes('.ar')) label = 'Arabic (External)';
        else if (fBase.includes('chi') || fBase.includes('zho') || fBase.includes('.zh')) label = 'Chinese (External)';
        else if (fBase.includes('jpn') || fBase.includes('.ja')) label = 'Japanese (External)';
        else label = `${f} (External)`;

        results.push({
          path: fullPath,
          label,
          ext: ext.replace('.', '').toUpperCase(),
          matchesMedia: fBase.startsWith(base) || base.startsWith(fBase)
        });
      }
    });

    results.sort((a, b) => (b.matchesMedia ? 1 : 0) - (a.matchesMedia ? 1 : 0));
    return results;
  } catch (err) {
    return [];
  }
}

function scanSiblingMedia(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return null;
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return null;

    const dir = path.dirname(filePath);
    const files = fs.readdirSync(dir);
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

    const mediaFiles = files
      .filter(f => isMediaFile(f))
      .sort((a, b) => collator.compare(a, b))
      .map(f => path.join(dir, f));

    const targetIndex = mediaFiles.indexOf(filePath);
    return {
      episodes: mediaFiles,
      targetIndex: targetIndex >= 0 ? targetIndex : 0
    };
  } catch (err) {
    console.error('[Main] scanSiblingMedia error:', err);
    return null;
  }
}

function findMediaFilesInDir(dirPath, maxDepth = 2, currentDepth = 0) {
  const results = [];
  if (currentDepth > maxDepth) return results;

  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        results.push(...findMediaFilesInDir(fullPath, maxDepth, currentDepth + 1));
      } else if (entry.isFile() && isMediaFile(entry.name)) {
        results.push(fullPath);
      }
    }
  } catch (_) {}

  return results;
}

function syncVideoBounds() {
  if (isSyncing || !videoWindow || videoWindow.isDestroyed() || !mainWindow || mainWindow.isDestroyed()) return;
  isSyncing = true;
  try {
    const bounds = mainWindow.getBounds();
    videoWindow.setBounds(bounds);
  } catch (_) {}
  finally {
    isSyncing = false;
  }
}

function createWindow() {
  const defaultWidth = 1280;
  const defaultHeight = 720;
  const minWidth = 640;
  const minHeight = 360;

  // 1. videoWindow (Host Window):
  // Frameless, opaque black window that NEVER loads a webpage or Chromium compositor layer.
  // Pass videoWindow.getNativeWindowHandle() to MpvController (--wid).
  videoWindow = new BrowserWindow({
    width: defaultWidth,
    height: defaultHeight,
    minWidth,
    minHeight,
    frame: false,
    transparent: false,
    backgroundColor: '#000000',
    hasShadow: true,
    show: true,
    skipTaskbar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  // 2. mainWindow (Master UI Overlay Window):
  // Transient child of videoWindow (guarantees mainWindow is ALWAYS on top)
  // Transparent glassmorphic UI overlay on top of videoWindow.
  mainWindow = new BrowserWindow({
    width: defaultWidth,
    height: defaultHeight,
    minWidth,
    minHeight,
    frame: false,
    parent: videoWindow,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    show: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: false
    }
  });

  // Keep videoWindow synchronized with mainWindow
  mainWindow.on('move', syncVideoBounds);
  mainWindow.on('resize', syncVideoBounds);

  // Focus management: when videoWindow is focused, hand focus to mainWindow
  videoWindow.on('focus', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.focus();
    }
  });

  // Synchronize maximize / unmaximize
  mainWindow.on('maximize', () => {
    syncVideoBounds();
    mainWindow.webContents.send('window-maximized-state', true);
  });
  mainWindow.on('unmaximize', () => {
    syncVideoBounds();
    mainWindow.webContents.send('window-maximized-state', false);
  });

  // Synchronize minimize / restore
  mainWindow.on('minimize', () => {
    if (videoWindow && !videoWindow.isDestroyed()) {
      videoWindow.minimize();
    }
  });
  mainWindow.on('restore', () => {
    if (videoWindow && !videoWindow.isDestroyed()) {
      videoWindow.restore();
    }
    syncVideoBounds();
  });

  // Synchronize fullscreen: mainWindow remains on top and receives 100% of input
  mainWindow.on('enter-full-screen', () => {
    syncVideoBounds();
    mainWindow.webContents.send('window-fullscreen-state', true);
  });
  mainWindow.on('leave-full-screen', () => {
    syncVideoBounds();
    mainWindow.webContents.send('window-fullscreen-state', false);
  });

  // Initialize native MPV controller attached to videoWindow handle
  const windowHandle = videoWindow.getNativeWindowHandle();
  mpv = new MpvController({
    windowHandle,
    onReady: () => {
      console.log('[Main] MPV Controller ready');
    }
  });

  // Forward MPV reactive events to renderer
  mpv.on('property-change', ({ name, data }) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('mpv-property-change', { name, data });
    }
  });

  mpv.on('tracks-updated', ({ audio, subtitles }) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('mpv-tracks-updated', { audio, subtitles });
    }
  });

  mpv.on('file-loaded', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('mpv-file-loaded');
    }
  });

  mpv.on('end-file', (data) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('mpv-end-file', data);
    }
  });

  // Load frontend bundle or dev server
  const distIndex = path.join(__dirname, '../dist/index.html');
  if (fs.existsSync(distIndex)) {
    mainWindow.loadFile(distIndex);
  } else {
    mainWindow.loadURL('http://localhost:5173');
  }

  // Initialize store-aware delta updater
  updaterService = initUpdater(mainWindow);

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (videoWindow && !videoWindow.isDestroyed()) {
      videoWindow.close();
    }
  });

  videoWindow.on('closed', () => {
    videoWindow = null;
    if (mpv) {
      mpv.destroy();
      mpv = null;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.close();
    }
  });
}

// App lifecycle
app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  // Power monitor listeners
  powerMonitor.on('suspend', () => {
    if (mpv) mpv.pause();
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('power-suspend');
  });

  powerMonitor.on('resume', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('power-resume');
  });
});

app.on('before-quit', () => {
  if (mpv) {
    mpv.destroy();
    mpv = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ============================================================================
// IPC Handlers: Native MPV Engine Control
// ============================================================================

ipcMain.handle('mpv-load', async (event, filePath) => {
  if (!mpv) return { ok: false, error: 'Engine uninitialized' };
  try {
    await mpv.loadFile(filePath);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('mpv-play', () => mpv ? mpv.play() : null);
ipcMain.handle('mpv-pause', () => mpv ? mpv.pause() : null);
ipcMain.handle('mpv-toggle-play', () => mpv ? mpv.togglePlay() : null);
ipcMain.handle('mpv-seek', (event, seconds, mode) => mpv ? mpv.seek(seconds, mode) : null);
ipcMain.handle('mpv-set-volume', (event, vol) => mpv ? mpv.setVolume(vol) : null);
ipcMain.handle('mpv-set-speed', (event, speed) => mpv ? mpv.setSpeed(speed) : null);
ipcMain.handle('mpv-set-mute', (event, muted) => mpv ? mpv.setMute(muted) : null);
ipcMain.handle('mpv-set-voice-clarity', (event, enabled) => mpv ? mpv.setVoiceClarity(enabled) : null);
ipcMain.handle('mpv-set-audio-delay', (event, delaySec) => mpv ? mpv.setAudioDelay(delaySec) : null);
ipcMain.handle('mpv-set-sub-delay', (event, delaySec) => mpv ? mpv.setSubtitleDelay(delaySec) : null);
ipcMain.handle('mpv-set-aspect-ratio', (event, ratio) => mpv ? mpv.setAspectRatio(ratio) : null);
ipcMain.handle('mpv-set-rotation', (event, degrees) => mpv ? mpv.setRotation(degrees) : null);
ipcMain.handle('mpv-select-audio-track', (event, trackId) => mpv ? mpv.selectAudioTrack(trackId) : null);
ipcMain.handle('mpv-select-subtitle-track', (event, trackId) => mpv ? mpv.selectSubtitleTrack(trackId) : null);
ipcMain.handle('mpv-set-sub-visibility', (event, visible) => mpv ? mpv.setSubVisibility(visible) : null);
ipcMain.handle('mpv-add-subtitle', (event, filePath) => mpv ? mpv.addSubtitle(filePath) : null);
ipcMain.handle('mpv-get-state', () => mpv ? mpv.getState() : {});

// ============================================================================
// IPC Handlers: Window Controls & File Dialogs
// ============================================================================

ipcMain.send = (channel, ...args) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, ...args);
  }
};

ipcMain.on('window-min', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
});

ipcMain.on('window-max', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow.maximize();
  }
});

ipcMain.on('window-close', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
});

ipcMain.on('window-fullscreen', () => {
  if (!mainWindow) return;
  mainWindow.setFullScreen(!mainWindow.isFullScreen());
});

ipcMain.handle('dialog-open-file', async () => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open Media File',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'All Media Files', extensions: Array.from(MEDIA_EXTENSIONS).map(e => e.replace('.', '')) },
      { name: 'Video Files', extensions: ['mp4', 'mkv', 'webm', 'avi', 'mov', 'flv', 'wmv', 'ts', 'm4v'] },
      { name: 'Audio Files', extensions: ['mp3', 'flac', 'wav', 'ogg', 'opus', 'aac', 'm4a'] },
      { name: 'All Files', extensions: ['*'] }
    ]
  });
  if (result.canceled || !result.filePaths.length) return null;
  return result.filePaths;
});

ipcMain.handle('dialog-open-folder', async () => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open Folder (Series / Album)',
    properties: ['openDirectory']
  });
  if (result.canceled || !result.filePaths.length) return null;

  const folderPath = result.filePaths[0];
  try {
    const mediaFiles = findMediaFilesInDir(folderPath);
    // Natural sort: Episode 1, Episode 2, ... Episode 10
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    mediaFiles.sort((a, b) => collator.compare(path.basename(a), path.basename(b)));
    return mediaFiles;
  } catch (err) {
    return [];
  }
});

ipcMain.handle('scan-sibling-episodes', (event, filePath) => {
  return scanSiblingMedia(filePath);
});

ipcMain.handle('get-initial-files', () => {
  const args = process.argv.slice(1);
  return args.filter(a => !a.startsWith('--') && isMediaFile(a));
});

ipcMain.handle('find-subtitles', (event, filePath) => {
  return scanSubtitlesInFolder(filePath);
});

// ============================================================================
// IPC Handlers: Auto-Updater
// ============================================================================

ipcMain.handle('check-for-updates', async () => {
  if (updaterService) {
    return updaterService.checkForUpdates();
  }
  return { updateAvailable: false };
});

ipcMain.handle('install-update', () => {
  if (updaterService) {
    updaterService.installUpdate();
  }
});
