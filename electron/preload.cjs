const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,

  // Window Controls
  minimize: () => ipcRenderer.send('window-min'),
  maximize: () => ipcRenderer.send('window-max'),
  close: () => ipcRenderer.send('window-close'),
  toggleFullscreen: () => ipcRenderer.send('window-fullscreen'),
  onWindowMaximizeChange: (cb) => ipcRenderer.on('window-maximized-state', (e, isMax) => cb(isMax)),
  onWindowFullscreenChange: (cb) => ipcRenderer.on('window-fullscreen-state', (e, isFs) => cb(isFs)),

  // Native File Dialogs & Directory Probing
  openFileDialog: () => ipcRenderer.invoke('dialog-open-file'),
  openFolderDialog: () => ipcRenderer.invoke('dialog-open-folder'),
  scanSiblingEpisodes: (filePath) => ipcRenderer.invoke('scan-sibling-episodes', filePath),
  getInitialFiles: () => ipcRenderer.invoke('get-initial-files'),
  findSubtitles: (filePath) => ipcRenderer.invoke('find-subtitles', filePath),
  onOpenFile: (cb) => ipcRenderer.on('open-file-arg', (e, filePath) => cb(filePath)),

  // Native MPV Core Media Engine Controls
  mpvLoad: (filePath) => ipcRenderer.invoke('mpv-load', filePath),
  mpvPlay: () => ipcRenderer.invoke('mpv-play'),
  mpvPause: () => ipcRenderer.invoke('mpv-pause'),
  mpvTogglePlay: () => ipcRenderer.invoke('mpv-toggle-play'),
  mpvSeek: (seconds, mode = 'absolute') => ipcRenderer.invoke('mpv-seek', seconds, mode),
  mpvSetVolume: (vol) => ipcRenderer.invoke('mpv-set-volume', vol),
  mpvSetSpeed: (speed) => ipcRenderer.invoke('mpv-set-speed', speed),
  mpvSetMute: (muted) => ipcRenderer.invoke('mpv-set-mute', muted),
  mpvSetVoiceClarity: (enabled) => ipcRenderer.invoke('mpv-set-voice-clarity', enabled),
  mpvSetAudioDelay: (delaySec) => ipcRenderer.invoke('mpv-set-audio-delay', delaySec),
  mpvSetSubDelay: (delaySec) => ipcRenderer.invoke('mpv-set-sub-delay', delaySec),
  mpvSetAspectRatio: (ratio) => ipcRenderer.invoke('mpv-set-aspect-ratio', ratio),
  mpvSetRotation: (degrees) => ipcRenderer.invoke('mpv-set-rotation', degrees),
  mpvSelectAudioTrack: (trackId) => ipcRenderer.invoke('mpv-select-audio-track', trackId),
  mpvSelectSubtitleTrack: (trackId) => ipcRenderer.invoke('mpv-select-subtitle-track', trackId),
  mpvSetSubVisibility: (visible) => ipcRenderer.invoke('mpv-set-sub-visibility', visible),
  mpvAddSubtitle: (filePath) => ipcRenderer.invoke('mpv-add-subtitle', filePath),
  mpvGetState: () => ipcRenderer.invoke('mpv-get-state'),

  // MPV Reactive Event Streams
  onMpvPropertyChange: (cb) => ipcRenderer.on('mpv-property-change', (e, data) => cb(data)),
  onMpvTracksUpdated: (cb) => ipcRenderer.on('mpv-tracks-updated', (e, data) => cb(data)),
  onMpvFileLoaded: (cb) => ipcRenderer.on('mpv-file-loaded', () => cb()),
  onMpvEndFile: (cb) => ipcRenderer.on('mpv-end-file', (e, data) => cb(data)),

  // System Power Monitor
  onPowerSuspend: (cb) => ipcRenderer.on('power-suspend', () => cb()),
  onPowerResume: (cb) => ipcRenderer.on('power-resume', () => cb()),

  // Silent Delta Auto-Updater
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  installUpdate: () => ipcRenderer.invoke('install-update'),
  onUpdateAvailable: (cb) => ipcRenderer.on('update-available', (e, data) => cb(data)),
  onUpdateNotAvailable: (cb) => ipcRenderer.on('update-not-available', (e, data) => cb(data)),
  onUpdateDownloadProgress: (cb) => ipcRenderer.on('update-download-progress', (e, data) => cb(data)),
  onUpdateDownloaded: (cb) => ipcRenderer.on('update-download-progress', (e, data) => cb(data)),
  onUpdateError: (cb) => ipcRenderer.on('update-error', (e, data) => cb(data))
});
