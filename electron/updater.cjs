/**
 * AeroPlayer Store-Aware Silent Background Delta Auto-Updater
 * Integrates electron-updater with automatic delta-blockmap downloads
 * and graceful pass-through for Microsoft Store (APPX) and Snap Store.
 */

let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch (err) {
  console.warn('[Updater] electron-updater module not loaded (dev environment or standalone):', err.message);
}

function initUpdater(mainWindow) {
  // 1. Check Store Sandboxes
  // Microsoft Store (process.windowsStore) and Canonical Snap Store (process.env.SNAP)
  // handle updates natively and silently via the OS package manager daemon.
  const isWindowsStore = Boolean(process.windowsStore);
  const isSnap = Boolean(process.env.SNAP);

  if (isWindowsStore || isSnap) {
    const storeType = isWindowsStore ? 'Microsoft Store' : 'Canonical Snap Store';
    console.log(`[Updater] Running in ${storeType} sandbox: Automatic background updates managed by system.`);
    return {
      isStoreManaged: true,
      storeType,
      checkForUpdates: async () => ({ storeManaged: true, message: `Managed by ${storeType}` }),
      installUpdate: () => {}
    };
  }

  if (!autoUpdater) {
    return {
      isStoreManaged: false,
      checkForUpdates: async () => ({ updateAvailable: false, error: 'Updater not available in development environment' }),
      installUpdate: () => {}
    };
  }

  // 2. Configure Silent Delta Background Updater
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;
  autoUpdater.allowPrerelease = false;

  // Use custom logger
  autoUpdater.logger = {
    info: (...args) => console.log('[Updater]', ...args),
    warn: (...args) => console.warn('[Updater]', ...args),
    error: (...args) => console.error('[Updater]', ...args)
  };

  // 3. Event Forwarding to UI
  autoUpdater.on('checking-for-update', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update-status', { status: 'checking' });
    }
  });

  autoUpdater.on('update-available', (info) => {
    console.log(`[Updater] Update found: v${info.version}. Commencing silent delta download...`);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update-available', {
        version: info.version,
        releaseDate: info.releaseDate,
        releaseNotes: info.releaseNotes || 'Bug fixes, performance improvements, and media engine optimizations.',
        isDelta: true
      });
    }
  });

  autoUpdater.on('update-not-available', (info) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update-not-available', { version: info.version });
    }
  });

  autoUpdater.on('download-progress', (progressObj) => {
    const percent = Math.round(progressObj.percent || 0);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update-download-progress', {
        percent,
        bytesPerSecond: progressObj.bytesPerSecond || 0,
        transferred: progressObj.transferred || 0,
        total: progressObj.total || 0
      });
    }
  });

  autoUpdater.on('update-downloaded', (info) => {
    console.log(`[Updater] Update v${info.version} downloaded and verified via blockmap! Ready for installation.`);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update-downloaded', {
        version: info.version,
        releaseNotes: info.releaseNotes
      });
    }
  });

  autoUpdater.on('error', (err) => {
    console.warn('[Updater] Update check error:', err?.message || err);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update-error', { error: err?.message || String(err) });
    }
  });

  // 4. Trigger initial background check (delayed by 3.5s to never block app launch)
  setTimeout(() => {
    try {
      autoUpdater.checkForUpdates().catch(() => {});
    } catch (_) {}
  }, 3500);

  return {
    isStoreManaged: false,
    checkForUpdates: () => autoUpdater.checkForUpdates(),
    installUpdate: () => autoUpdater.quitAndInstall(true, true)
  };
}

module.exports = { initUpdater };
