/**
 * AeroPlayer v2.0 — Zero-Load Native MPV Media Player Engine
 * High-Performance Vanilla JS Frontend Controller
 */

// ============================================================================
// State Management
// ============================================================================
const state = {
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  volume: 100, // 0 to 200%
  isMuted: false,
  speed: 1.0,
  voiceClarity: (typeof localStorage !== 'undefined' && localStorage.getItem('aeroplayer_voice_clarity') === 'true'),
  aspectRatioIndex: 0,
  rotationIndex: 0,
  audioDelayMs: 0,
  subtitleDelayMs: 0,
  currentTrackIndex: -1,
  playlist: [],
  audioTracks: [],
  subtitleTracks: [],
  activeAudioTrackId: 1,
  activeSubtitleTrackId: 'no',
  isNativeFullscreen: false,
  isMaximized: false,
  isScrubbingTimeline: false,
  idleTimer: null,
  availableUpdate: null
};

const ASPECT_RATIOS = [
  { label: 'Original', value: 'no' },
  { label: '16:9', value: '16:9' },
  { label: '4:3', value: '4:3' },
  { label: '21:9', value: '2.35:1' }
];

const ROTATIONS = [0, 90, 180, 270];

// ============================================================================
// DOM References
// ============================================================================
let els = {};

function initDomReferences() {
  els = {
    appWindow: document.getElementById('app-window'),
    viewport: document.getElementById('player-viewport'),
    videoViewport: document.getElementById('video-viewport'),
    titlebar: document.getElementById('custom-titlebar'),
    titlebarFilename: document.getElementById('titlebar-filename'),
    titlebarMediaPill: document.getElementById('titlebar-media-pill'),
    btnClearMedia: document.getElementById('btn-clear-media'),
    floatingControls: document.getElementById('floating-controls'),

    // Playback Buttons
    btnPlayPause: document.getElementById('btn-play-pause'),
    iconPlay: document.getElementById('icon-play'),
    iconPause: document.getElementById('icon-pause'),
    btnPrev: document.getElementById('btn-prev-track'),
    btnNext: document.getElementById('btn-next-track'),
    btnSeekBack: document.getElementById('btn-seek-backward'),
    btnSeekFwd: document.getElementById('btn-seek-forward'),
    btnFrameStep: document.getElementById('btn-frame-step'),
    timeCurrent: document.getElementById('time-current'),
    timeDuration: document.getElementById('time-duration'),

    // Timeline
    timelineContainer: document.getElementById('timeline-container'),
    timelineProgress: document.getElementById('timeline-progress'),
    timelineBuffered: document.getElementById('timeline-buffered'),
    timelineScrubber: document.getElementById('timeline-scrubber'),
    timelineHoverPreview: document.getElementById('timeline-hover-preview'),
    previewHoverTime: document.getElementById('preview-hover-time'),

    // Volume
    sliderVolume: document.getElementById('slider-volume'),
    btnMute: document.getElementById('btn-mute'),
    iconVolHigh: document.getElementById('icon-vol-high'),
    iconVolBoost: document.getElementById('icon-vol-boost'),
    iconVolMute: document.getElementById('icon-vol-mute'),
    volumeTextBadge: document.getElementById('volume-text-badge'),

    // Quick Toggles
    btnClarityMode: document.getElementById('btn-clarity-mode'),
    btnNightMode: document.getElementById('btn-night-mode'),
    btnAspectRatio: document.getElementById('btn-aspect-ratio'),
    badgeAspectRatio: document.getElementById('badge-aspect-ratio'),
    btnRotate: document.getElementById('btn-rotate-video'),
    btnSnapshot: document.getElementById('btn-snapshot'),
    btnFullscreen: document.getElementById('btn-fullscreen'),
    iconFsEnter: document.getElementById('icon-fs-enter'),
    iconFsExit: document.getElementById('icon-fs-exit'),

    // Audio & Subtitle Popovers
    btnAudioTracks: document.getElementById('btn-audio-tracks'),
    popoverAudioMenu: document.getElementById('popover-audio-menu'),
    audioTracksList: document.getElementById('audio-tracks-list'),
    sliderAudioDelay: document.getElementById('slider-audio-delay'),
    valAudioDelay: document.getElementById('val-audio-delay'),

    btnSubtitleTracks: document.getElementById('btn-subtitle-tracks'),
    popoverSubtitleMenu: document.getElementById('popover-subtitle-menu'),
    subtitleTracksList: document.getElementById('subtitle-tracks-list'),
    inputLoadSubtitle: document.getElementById('input-load-subtitle'),
    sliderSubDelay: document.getElementById('slider-sub-delay'),
    valSubDelay: document.getElementById('val-sub-delay'),
    bufferingSpinner: document.getElementById('buffering-spinner'),

    // Speed
    btnSpeedPicker: document.getElementById('btn-speed-picker'),
    badgeSpeedVal: document.getElementById('badge-speed-val'),
    popoverSpeedMenu: document.getElementById('popover-speed-menu'),
    sliderSpeedFine: document.getElementById('slider-speed-fine'),
    valSpeedFine: document.getElementById('val-speed-fine'),

    // OSD HUD
    osdHud: document.getElementById('osd-hud'),
    osdIcon: document.getElementById('osd-icon'),
    osdLabel: document.getElementById('osd-label'),
    osdBarFill: document.getElementById('osd-bar-fill'),

    // Playlist Drawer
    playlistDrawer: document.getElementById('playlist-drawer'),
    btnTogglePlaylist: document.getElementById('btn-toggle-playlist'),
    btnClosePlaylist: document.getElementById('btn-close-playlist'),
    playlistItems: document.getElementById('playlist-items'),
    playlistSearchInput: document.getElementById('playlist-search-input'),
    playlistCountBadge: document.getElementById('playlist-count-badge'),
    btnClearPlaylist: document.getElementById('btn-clear-playlist'),

    // Audio Mode Overlay
    audioModeOverlay: document.getElementById('audio-mode-overlay'),
    audioTitle: document.getElementById('audio-title'),
    audioArtist: document.getElementById('audio-artist'),

    // Context Menu
    contextMenu: document.getElementById('custom-context-menu'),

    // Titlebar Window Controls
    btnOpenFile: document.getElementById('btn-open-file'),
    btnOpenFolder: document.getElementById('btn-open-folder'),
    btnWinMin: document.getElementById('btn-win-min'),
    btnWinMax: document.getElementById('btn-win-max'),
    btnWinClose: document.getElementById('btn-win-close'),

    // Update Elements
    btnUpdateAvailable: document.getElementById('btn-update-available'),
    updateBtnText: document.getElementById('update-btn-text'),
    updateModal: document.getElementById('update-modal'),
    btnCloseUpdateModal: document.getElementById('btn-close-update-modal'),
    btnUpdateDismiss: document.getElementById('btn-update-dismiss'),
    btnUpdateExecute: document.getElementById('btn-update-execute'),
    btnUpdateExecuteText: document.getElementById('btn-update-execute-text'),
    updateBadgeCurrent: document.getElementById('update-badge-current'),
    updateBadgeLatest: document.getElementById('update-badge-latest'),
    updateModalVersionSub: document.getElementById('update-modal-version-sub'),
    updateChangelogContent: document.getElementById('update-changelog-content'),
    updateProgressBlock: document.getElementById('update-progress-block'),
    updateProgressLabel: document.getElementById('update-progress-label'),
    updateProgressPercent: document.getElementById('update-progress-percent'),
    updateProgressBarFill: document.getElementById('update-progress-bar-fill')
  };
}

// ============================================================================
// Formatting Utilities
// ============================================================================
function formatTime(seconds) {
  if (isNaN(seconds) || seconds < 0) return '00:00:00';
  const s = Math.floor(seconds);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

// ============================================================================
// Zero-Compositor-Load: Inactive Mouse Idle Management
// ============================================================================
function resetIdleTimer() {
  if (els.appWindow) {
    els.appWindow.classList.remove('ui-idle');
  }
  document.body.classList.remove('ui-idle');

  if (state.idleTimer) clearTimeout(state.idleTimer);

  // If media is actively playing, fade out floating glass controls after 2.5s
  if (state.isPlaying) {
    state.idleTimer = setTimeout(() => {
      if (state.isPlaying && !isAnyPopoverOpen() && !state.isScrubbingTimeline) {
        if (els.appWindow) els.appWindow.classList.add('ui-idle');
        document.body.classList.add('ui-idle');
      }
    }, 2500);
  }
}

function isAnyPopoverOpen() {
  return (
    (els.popoverAudioMenu && els.popoverAudioMenu.classList.contains('open')) ||
    (els.popoverSubtitleMenu && els.popoverSubtitleMenu.classList.contains('open')) ||
    (els.popoverSpeedMenu && els.popoverSpeedMenu.classList.contains('open')) ||
    (els.playlistDrawer && (els.playlistDrawer.classList.contains('open') || els.playlistDrawer.classList.contains('drawer-open'))) ||
    (els.updateModal && els.updateModal.style.display === 'flex')
  );
}

// ============================================================================
// On-Screen Display (OSD) HUD Badge
// ============================================================================
let osdTimeout = null;
function showOSD(iconType, text, barPercent = null) {
  if (!els.osdHud) return;
  if (osdTimeout) clearTimeout(osdTimeout);

  if (els.osdLabel) els.osdLabel.textContent = text;
  if (els.osdBarFill) {
    if (barPercent !== null) {
      els.osdBarFill.parentElement.style.display = 'block';
      els.osdBarFill.style.width = `${Math.max(0, Math.min(100, barPercent))}%`;
    } else {
      els.osdBarFill.parentElement.style.display = 'none';
    }
  }

  els.osdHud.classList.add('visible');
  osdTimeout = setTimeout(() => {
    els.osdHud.classList.remove('visible');
  }, 1200);
}

// ============================================================================
// Core Playback Operations (Wired Directly to Native MPV Controller)
// ============================================================================
async function loadTrack(index, autoPlay = true) {
  if (index < 0 || index >= state.playlist.length) return;
  state.currentTrackIndex = index;
  const track = state.playlist[index];

  // Update Titlebar & Labels
  if (els.titlebarFilename) {
    els.titlebarFilename.textContent = track.title;
    els.titlebarFilename.title = track.title;
  }
  document.title = `${track.title} — AeroPlayer`;

  if (els.titlebarMediaPill) {
    els.titlebarMediaPill.classList.add('has-media');
    els.titlebarMediaPill.classList.remove('is-paused');
  }

  // Audio Mode view
  const ext = (track.rawPath || '').split('.').pop().toLowerCase();
  const isAudio = ['mp3', 'flac', 'wav', 'ogg', 'opus', 'aac', 'm4a'].includes(ext);
  if (els.audioModeOverlay) {
    els.audioModeOverlay.style.display = isAudio ? 'flex' : 'none';
    if (isAudio) {
      if (els.audioTitle) els.audioTitle.textContent = track.title;
      if (els.audioArtist) els.audioArtist.textContent = 'High-Resolution Audio Stream';
    }
  }

  // Force hide any buffering indicator on file load
  if (els.bufferingSpinner) els.bufferingSpinner.style.display = 'none';

  // Load into native MPV engine with zero disk latency
  if (window.electronAPI && window.electronAPI.mpvLoad) {
    await window.electronAPI.mpvLoad(track.rawPath);
    if (autoPlay) {
      window.electronAPI.mpvPlay();
    }
    // Apply persisted Voice Clarity state on new file load
    window.electronAPI.mpvSetVoiceClarity(state.voiceClarity);
  }

  updatePlaylistDOM();
  resetIdleTimer();
}

function playVideo() {
  if (window.electronAPI && window.electronAPI.mpvPlay) {
    window.electronAPI.mpvPlay();
  }
  state.isPlaying = true;
  updatePlayPauseUI(true);
  resetIdleTimer();
  showOSD('play', 'Playing');
}

function pauseVideo() {
  if (window.electronAPI && window.electronAPI.mpvPause) {
    window.electronAPI.mpvPause();
  }
  state.isPlaying = false;
  updatePlayPauseUI(false);
  resetIdleTimer();
  showOSD('pause', 'Paused');
}

function togglePlayPause() {
  if (state.isPlaying) pauseVideo();
  else playVideo();
}

function updatePlayPauseUI(isPlaying) {
  if (els.iconPlay && els.iconPause) {
    els.iconPlay.style.display = isPlaying ? 'none' : 'block';
    els.iconPause.style.display = isPlaying ? 'block' : 'none';
  }
  if (els.titlebarMediaPill) {
    els.titlebarMediaPill.classList.toggle('is-paused', !isPlaying);
  }
}

let seekThrottleTimer = null;
let pendingScrubTime = null;

function performScrubSeek(targetSeconds) {
  pendingScrubTime = targetSeconds;
  if (!seekThrottleTimer) {
    seekThrottleTimer = setTimeout(() => {
      seekThrottleTimer = null;
      if (pendingScrubTime !== null && window.electronAPI && window.electronAPI.mpvSeek) {
        window.electronAPI.mpvSeek(pendingScrubTime, 'absolute');
      }
    }, 50);
  }
}

function seekToMediaTime(targetSeconds) {
  if (seekThrottleTimer) {
    clearTimeout(seekThrottleTimer);
    seekThrottleTimer = null;
  }
  pendingScrubTime = null;
  const clamped = Math.max(0, Math.min(state.duration || 0, targetSeconds));
  if (window.electronAPI && window.electronAPI.mpvSeek) {
    window.electronAPI.mpvSeek(clamped, 'absolute');
  }
  state.currentTime = clamped;
  updateTimelineUI(clamped, state.duration);
  resetIdleTimer();
}

function seekBy(seconds) {
  if (window.electronAPI && window.electronAPI.mpvSeek) {
    window.electronAPI.mpvSeek(seconds, 'relative');
  }
  const sign = seconds > 0 ? '+' : '';
  showOSD('seek', `Seek: ${sign}${seconds}s`);
  resetIdleTimer();
}

function setVolume(val) {
  const clamped = Math.max(0, Math.min(200, Math.round(val)));
  state.volume = clamped;
  if (window.electronAPI && window.electronAPI.mpvSetVolume) {
    window.electronAPI.mpvSetVolume(clamped);
  }

  if (els.sliderVolume) els.sliderVolume.value = clamped;
  if (els.volumeTextBadge) els.volumeTextBadge.textContent = `${clamped}%`;

  if (els.iconVolMute && els.iconVolHigh && els.iconVolBoost) {
    els.iconVolMute.style.display = clamped === 0 || state.isMuted ? 'block' : 'none';
    els.iconVolHigh.style.display = clamped > 0 && clamped <= 100 && !state.isMuted ? 'block' : 'none';
    els.iconVolBoost.style.display = clamped > 100 && !state.isMuted ? 'block' : 'none';
  }

  showOSD('volume', `Volume: ${clamped}%`, clamped / 2);
  resetIdleTimer();
}

function toggleMute() {
  state.isMuted = !state.isMuted;
  if (window.electronAPI && window.electronAPI.mpvSetMute) {
    window.electronAPI.mpvSetMute(state.isMuted);
  }
  if (els.iconVolMute && els.iconVolHigh && els.iconVolBoost) {
    els.iconVolMute.style.display = state.isMuted ? 'block' : 'none';
    els.iconVolHigh.style.display = !state.isMuted && state.volume <= 100 ? 'block' : 'none';
    els.iconVolBoost.style.display = !state.isMuted && state.volume > 100 ? 'block' : 'none';
  }
  showOSD('volume', state.isMuted ? 'Muted' : `Volume: ${state.volume}%`);
  resetIdleTimer();
}

function setSpeed(speedVal) {
  state.speed = speedVal;
  if (window.electronAPI && window.electronAPI.mpvSetSpeed) {
    window.electronAPI.mpvSetSpeed(speedVal);
  }
  if (els.badgeSpeedVal) els.badgeSpeedVal.textContent = `${speedVal.toFixed(1)}x`;
  if (els.sliderSpeedFine) els.sliderSpeedFine.value = speedVal;
  if (els.valSpeedFine) els.valSpeedFine.textContent = `${speedVal.toFixed(2)}x`;
  showOSD('speed', `Speed: ${speedVal.toFixed(2)}x`);
  resetIdleTimer();
}

function toggleVoiceClarity() {
  state.voiceClarity = !state.voiceClarity;
  localStorage.setItem('aeroplayer_voice_clarity', String(state.voiceClarity));

  if (window.electronAPI && window.electronAPI.mpvSetVoiceClarity) {
    window.electronAPI.mpvSetVoiceClarity(state.voiceClarity);
  }

  if (els.btnClarityMode) {
    els.btnClarityMode.classList.toggle('active', state.voiceClarity);
  }

  showOSD(
    'sound',
    state.voiceClarity ? 'Voice Boost Active (+7dB Speech Lift)' : 'Voice Boost Off (Direct Pass-through)'
  );
  resetIdleTimer();
}

function cycleAspectRatio() {
  state.aspectRatioIndex = (state.aspectRatioIndex + 1) % ASPECT_RATIOS.length;
  const ar = ASPECT_RATIOS[state.aspectRatioIndex];

  if (window.electronAPI && window.electronAPI.mpvSetAspectRatio) {
    window.electronAPI.mpvSetAspectRatio(ar.value);
  }
  if (els.badgeAspectRatio) els.badgeAspectRatio.textContent = ar.label;
  showOSD('aspect', `Aspect Ratio: ${ar.label}`);
  resetIdleTimer();
}

function cycleRotation() {
  state.rotationIndex = (state.rotationIndex + 1) % ROTATIONS.length;
  const deg = ROTATIONS[state.rotationIndex];

  if (window.electronAPI && window.electronAPI.mpvSetRotation) {
    window.electronAPI.mpvSetRotation(deg);
  }
  showOSD('rotate', `Rotation: ${deg}°`);
  resetIdleTimer();
}

function setAudioDelay(ms) {
  state.audioDelayMs = ms;
  if (window.electronAPI && window.electronAPI.mpvSetAudioDelay) {
    window.electronAPI.mpvSetAudioDelay(ms / 1000);
  }
  if (els.valAudioDelay) els.valAudioDelay.textContent = `${ms > 0 ? '+' : ''}${ms} ms`;
  if (els.sliderAudioDelay) els.sliderAudioDelay.value = ms;
  showOSD('sync', `Audio Sync: ${ms > 0 ? '+' : ''}${ms} ms`);
  resetIdleTimer();
}

function setSubtitleDelay(ms) {
  state.subtitleDelayMs = ms;
  if (window.electronAPI && window.electronAPI.mpvSetSubDelay) {
    window.electronAPI.mpvSetSubDelay(ms / 1000);
  }
  if (els.valSubDelay) els.valSubDelay.textContent = `${ms > 0 ? '+' : ''}${ms} ms`;
  if (els.sliderSubDelay) els.sliderSubDelay.value = ms;
  showOSD('sync', `Subtitle Sync: ${ms > 0 ? '+' : ''}${ms} ms`);
  resetIdleTimer();
}

function selectAudioTrack(trackId) {
  state.activeAudioTrackId = trackId;
  if (window.electronAPI && window.electronAPI.mpvSelectAudioTrack) {
    window.electronAPI.mpvSelectAudioTrack(trackId);
  }
  showOSD('audio', `Audio Track ${trackId}`);
  renderAudioTracksMenu();
  resetIdleTimer();
}

function selectSubtitleTrack(trackId) {
  state.activeSubtitleTrackId = trackId;
  if (window.electronAPI && window.electronAPI.mpvSelectSubtitleTrack) {
    window.electronAPI.mpvSelectSubtitleTrack(trackId);
  }
  showOSD('sub', trackId === 'no' ? 'Subtitles Disabled' : `Subtitle Track ${trackId}`);
  renderSubtitleTracksMenu();
  resetIdleTimer();
}

function updateTimelineUI(current, duration) {
  if (state.isScrubbingTimeline) return;
  const dur = duration || 0;
  const percent = dur > 0 ? (current / dur) * 100 : 0;

  if (els.timelineProgress) els.timelineProgress.style.width = `${percent}%`;
  if (els.timelineScrubber) els.timelineScrubber.style.left = `${percent}%`;
  if (els.timeCurrent) els.timeCurrent.textContent = formatTime(current);
}

// ============================================================================
// Track Lists Popover UI Rendering
// ============================================================================
function renderAudioTracksMenu() {
  if (!els.audioTracksList) return;
  els.audioTracksList.innerHTML = '';

  if (!state.audioTracks || !state.audioTracks.length) {
    els.audioTracksList.innerHTML = '<div class="empty-hint">No alternative audio streams found</div>';
    return;
  }

  state.audioTracks.forEach(t => {
    const btn = document.createElement('button');
    btn.className = `track-item-btn ${t.selected || t.id === state.activeAudioTrackId ? 'active' : ''}`;
    btn.innerHTML = `
      <div class="track-info-row">
        <span class="track-name">${t.label}</span>
        <span class="track-badge">${t.codec}</span>
      </div>
      <div class="track-detail-row">${t.channels}</div>
    `;
    btn.onclick = () => selectAudioTrack(t.id);
    els.audioTracksList.appendChild(btn);
  });
}

function renderSubtitleTracksMenu() {
  if (!els.subtitleTracksList) return;
  els.subtitleTracksList.innerHTML = '';

  // None (Disable) option
  const noneBtn = document.createElement('button');
  noneBtn.className = `track-item-btn ${state.activeSubtitleTrackId === 'no' ? 'active' : ''}`;
  noneBtn.innerHTML = `
    <div class="track-info-row">
      <span class="track-name">Subtitles Disabled (Off)</span>
    </div>
  `;
  noneBtn.onclick = () => selectSubtitleTrack('no');
  els.subtitleTracksList.appendChild(noneBtn);

  if (!state.subtitleTracks || !state.subtitleTracks.length) return;

  state.subtitleTracks.forEach(t => {
    const btn = document.createElement('button');
    btn.className = `track-item-btn ${t.selected || t.id === state.activeSubtitleTrackId ? 'active' : ''}`;
    btn.innerHTML = `
      <div class="track-info-row">
        <span class="track-name">${t.label}</span>
        <span class="track-badge">${t.codec}</span>
      </div>
      <div class="track-detail-row">${t.external ? 'External Subtitle' : 'Embedded Stream'}</div>
    `;
    btn.onclick = () => selectSubtitleTrack(t.id);
    els.subtitleTracksList.appendChild(btn);
  });
}

// ============================================================================
// Playlist Management
// ============================================================================
async function handleFilePaths(filePaths) {
  if (!filePaths || !filePaths.length) return;

  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

  // If a single media file was opened, auto-scan its folder for sibling episodes!
  if (filePaths.length === 1 && window.electronAPI && window.electronAPI.scanSiblingEpisodes) {
    try {
      const singleFile = filePaths[0];
      const siblingResult = await window.electronAPI.scanSiblingEpisodes(singleFile);
      if (siblingResult && siblingResult.episodes && siblingResult.episodes.length > 0) {
        state.playlist = siblingResult.episodes.map(filePath => {
          const fileName = filePath.split(/[/\\]/).pop();
          const ext = fileName.split('.').pop().toUpperCase();
          return {
            title: fileName,
            rawPath: filePath,
            format: ext
          };
        });

        updatePlaylistDOM();
        const targetIdx = siblingResult.targetIndex >= 0 ? siblingResult.targetIndex : 0;
        loadTrack(targetIdx, true);
        showOSD('playlist', `Loaded ${state.playlist.length} episode(s)`);
        return;
      }
    } catch (err) {
      console.warn('scanSiblingEpisodes fallback:', err);
    }
  }

  // Multiple files: naturally sort them all
  const sortedPaths = [...filePaths].sort((a, b) => {
    const nameA = a.split(/[/\\]/).pop();
    const nameB = b.split(/[/\\]/).pop();
    return collator.compare(nameA, nameB);
  });

  const newTracks = [];
  sortedPaths.forEach((filePath) => {
    const exists = state.playlist.some(p => p.rawPath === filePath);
    if (!exists) {
      const fileName = filePath.split(/[/\\]/).pop();
      const ext = fileName.split('.').pop().toUpperCase();
      newTracks.push({
        title: fileName,
        rawPath: filePath,
        format: ext
      });
    }
  });

  if (newTracks.length > 0) {
    state.playlist.push(...newTracks);
    // Keep playlist naturally sorted
    state.playlist.sort((a, b) => collator.compare(a.title, b.title));

    const firstLoadedIdx = state.playlist.findIndex(p => p.rawPath === sortedPaths[0]);
    if (state.currentTrackIndex === -1) {
      loadTrack(firstLoadedIdx >= 0 ? firstLoadedIdx : 0, true);
    }
    updatePlaylistDOM();
    showOSD('playlist', `Queued ${newTracks.length} item(s)`);
  }
}

function playNextTrack() {
  if (state.currentTrackIndex < state.playlist.length - 1) {
    loadTrack(state.currentTrackIndex + 1, true);
  }
}

function playPrevTrack() {
  if (state.currentTrackIndex > 0) {
    loadTrack(state.currentTrackIndex - 1, true);
  }
}

function updatePlaylistDOM() {
  if (!els.playlistItems) return;
  els.playlistItems.innerHTML = '';

  if (els.playlistCountBadge) {
    els.playlistCountBadge.textContent = state.playlist.length;
  }

  state.playlist.forEach((track, idx) => {
    const item = document.createElement('div');
    const isActive = idx === state.currentTrackIndex;
    item.className = `playlist-item ${isActive ? 'active' : ''}`;
    item.innerHTML = `
      <div class="pl-item-left">
        <span class="pl-item-index">${idx + 1}</span>
        <span class="pl-item-title" title="${track.title}">${track.title}</span>
      </div>
      <span class="pl-item-format">${track.format}</span>
    `;
    item.onclick = () => loadTrack(idx, true);
    els.playlistItems.appendChild(item);

    if (isActive) {
      requestAnimationFrame(() => item.scrollIntoView({ block: 'nearest' }));
    }
  });
}

function unloadMediaAndReset() {
  if (window.electronAPI && window.electronAPI.mpvPause) {
    window.electronAPI.mpvPause();
  }
  state.playlist = [];
  state.currentTrackIndex = -1;
  state.isPlaying = false;
  state.currentTime = 0;
  state.duration = 0;

  updatePlayPauseUI(false);
  updateTimelineUI(0, 0);

  if (els.titlebarFilename) {
    els.titlebarFilename.textContent = 'Ready — Open file or folder to start';
    els.titlebarFilename.title = 'No media loaded';
  }
  if (els.titlebarMediaPill) {
    els.titlebarMediaPill.classList.remove('has-media', 'is-paused');
  }
  if (els.audioModeOverlay) els.audioModeOverlay.style.display = 'none';

  updatePlaylistDOM();
  showOSD('stop', 'Player Reset');
}

// ============================================================================
// Event Stream Setup & Wiring
// ============================================================================
function initMpvEventListeners() {
  if (!window.electronAPI) return;

  // 1. Reactive Property Observations from MPV
  window.electronAPI.onMpvPropertyChange(({ name, data }) => {
    switch (name) {
      case 'time-pos':
        state.currentTime = typeof data === 'number' ? data : 0;
        updateTimelineUI(state.currentTime, state.duration);
        if (els.bufferingSpinner && els.bufferingSpinner.style.display !== 'none') {
          els.bufferingSpinner.style.display = 'none';
        }
        break;
      case 'duration':
        state.duration = typeof data === 'number' ? data : 0;
        if (els.timeDuration) els.timeDuration.textContent = formatTime(state.duration);
        break;
      case 'pause':
        state.isPlaying = !data;
        updatePlayPauseUI(state.isPlaying);
        break;
      case 'volume':
        if (typeof data === 'number' && !state.isMuted) {
          state.volume = Math.round(data);
          if (els.sliderVolume) els.sliderVolume.value = state.volume;
          if (els.volumeTextBadge) els.volumeTextBadge.textContent = `${state.volume}%`;
        }
        break;
      case 'mute':
        state.isMuted = Boolean(data);
        if (els.iconVolMute && els.iconVolHigh && els.iconVolBoost) {
          els.iconVolMute.style.display = state.isMuted ? 'block' : 'none';
        }
        break;
      case 'demuxer-cache-state':
        if (data && els.timelineBuffered && state.duration > 0) {
          const fwBytes = data['fw-bytes'] || 0;
          const cacheSec = Math.min(state.duration, (fwBytes / 1024 / 1024) * 0.8);
          const bufPercent = Math.min(100, ((state.currentTime + cacheSec) / state.duration) * 100);
          els.timelineBuffered.style.width = `${bufPercent}%`;
        }
        break;
      case 'eof-reached':
        if (data && state.playlist.length > 1) {
          playNextTrack();
        }
        break;
    }
  });

  // 2. Dynamic Audio & Subtitle Tracks Updated
  window.electronAPI.onMpvTracksUpdated(({ audio, subtitles }) => {
    state.audioTracks = audio || [];
    state.subtitleTracks = subtitles || [];
    renderAudioTracksMenu();
    renderSubtitleTracksMenu();
  });

  // 3. Playback lifecycle
  window.electronAPI.onMpvFileLoaded(() => {
    if (els.bufferingSpinner) els.bufferingSpinner.style.display = 'none';
  });

  window.electronAPI.onMpvEndFile(() => {
    if (state.currentTrackIndex < state.playlist.length - 1) {
      playNextTrack();
    }
  });

  // 4. Initial CLI or open-with files
  window.electronAPI.getInitialFiles().then(files => {
    if (files && files.length) handleFilePaths(files);
  });

  window.electronAPI.onOpenFile((filePath) => {
    if (filePath) handleFilePaths([filePath]);
  });

  // 5. Silent Delta Auto-Updater Events
  window.electronAPI.onUpdateAvailable((info) => {
    state.availableUpdate = info;
    if (els.btnUpdateAvailable) {
      els.btnUpdateAvailable.style.display = 'inline-flex';
      els.btnUpdateAvailable.title = `New version v${info.version} available!`;
    }
    if (els.updateBtnText) els.updateBtnText.textContent = `Update available (v${info.version})`;
  });

  window.electronAPI.onUpdateDownloadProgress((prog) => {
    if (els.updateProgressBarFill) els.updateProgressBarFill.style.width = `${prog.percent}%`;
    if (els.updateProgressPercent) els.updateProgressPercent.textContent = `${prog.percent}%`;
    if (els.updateProgressBlock) els.updateProgressBlock.style.display = 'block';
  });

  window.electronAPI.onUpdateDownloaded((info) => {
    if (els.updateBtnText) els.updateBtnText.textContent = 'Restart to Apply Update';
    if (els.btnUpdateExecuteText) els.btnUpdateExecuteText.textContent = 'Restart & Install Now';
    showOSD('download', `Update v${info.version} Ready!`);
  });
}

// ============================================================================
// UI Interactions & Event Handlers
// ============================================================================
function setupUIListeners() {
  // Viewport interactions (click to play/pause, dblclick for fullscreen)
  if (els.viewport) {
    let clickTimeout = null;
    els.viewport.onclick = (e) => {
      if (e.target === els.viewport || e.target === els.videoViewport) {
        if (clickTimeout) {
          clearTimeout(clickTimeout);
          clickTimeout = null;
        } else {
          clickTimeout = setTimeout(() => {
            clickTimeout = null;
            togglePlayPause();
          }, 220);
        }
      }
    };
    els.viewport.ondblclick = (e) => {
      if (e.target === els.viewport || e.target === els.videoViewport) {
        if (clickTimeout) {
          clearTimeout(clickTimeout);
          clickTimeout = null;
        }
        if (window.electronAPI && window.electronAPI.toggleFullscreen) {
          window.electronAPI.toggleFullscreen();
        }
      }
    };
  }

  // Transport buttons
  if (els.btnPlayPause) els.btnPlayPause.onclick = togglePlayPause;
  if (els.btnNext) els.btnNext.onclick = playNextTrack;
  if (els.btnPrev) els.btnPrev.onclick = playPrevTrack;
  if (els.btnSeekBack) els.btnSeekBack.onclick = () => seekBy(-10);
  if (els.btnSeekFwd) els.btnSeekFwd.onclick = () => seekBy(10);
  if (els.btnMute) els.btnMute.onclick = toggleMute;
  if (els.sliderVolume) els.sliderVolume.oninput = (e) => setVolume(parseFloat(e.target.value));

  // Toggles
  if (els.btnClarityMode) {
    els.btnClarityMode.onclick = toggleVoiceClarity;
    els.btnClarityMode.classList.toggle('active', state.voiceClarity);
  }
  if (els.btnAspectRatio) els.btnAspectRatio.onclick = cycleAspectRatio;
  if (els.btnRotate) els.btnRotate.onclick = cycleRotation;

  // Speed
  if (els.btnSpeedPicker && els.popoverSpeedMenu) {
    els.btnSpeedPicker.onclick = (e) => {
      e.stopPropagation();
      els.popoverSpeedMenu.classList.toggle('open');
    };
  }
  document.querySelectorAll('.speed-preset-btn').forEach(btn => {
    btn.onclick = () => {
      const spd = parseFloat(btn.dataset.speed || '1.0');
      setSpeed(spd);
      if (els.popoverSpeedMenu) els.popoverSpeedMenu.classList.remove('open');
    };
  });
  if (els.sliderSpeedFine) {
    els.sliderSpeedFine.oninput = (e) => setSpeed(parseFloat(e.target.value));
  }

  // Audio & Subtitle Popovers
  if (els.btnAudioTracks && els.popoverAudioMenu) {
    els.btnAudioTracks.onclick = (e) => {
      e.stopPropagation();
      closeAllPopovers(els.popoverAudioMenu);
      els.popoverAudioMenu.classList.toggle('open');
    };
  }
  if (els.sliderAudioDelay) {
    els.sliderAudioDelay.oninput = (e) => setAudioDelay(parseInt(e.target.value, 10));
  }

  if (els.btnSubtitleTracks && els.popoverSubtitleMenu) {
    els.btnSubtitleTracks.onclick = (e) => {
      e.stopPropagation();
      closeAllPopovers(els.popoverSubtitleMenu);
      els.popoverSubtitleMenu.classList.toggle('open');
    };
  }
  if (els.sliderSubDelay) {
    els.sliderSubDelay.oninput = (e) => setSubtitleDelay(parseInt(e.target.value, 10));
  }

  // Load external subtitle file dialog
  if (els.inputLoadSubtitle) {
    els.inputLoadSubtitle.onchange = (e) => {
      const file = e.target.files[0];
      if (file && file.path && window.electronAPI.mpvAddSubtitle) {
        window.electronAPI.mpvAddSubtitle(file.path);
        showOSD('sub', `Loaded: ${file.name}`);
      }
    };
  }

  // Timeline Scrubbing
  if (els.timelineContainer) {
    const handleSeekEvent = (e, isFinal = false) => {
      const rect = els.timelineContainer.getBoundingClientRect();
      const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const targetTime = pos * (state.duration || 0);

      state.currentTime = targetTime;
      updateTimelineUI(targetTime, state.duration);

      if (isFinal) {
        seekToMediaTime(targetTime);
      } else {
        performScrubSeek(targetTime);
      }
    };

    els.timelineContainer.onmousedown = (e) => {
      state.isScrubbingTimeline = true;
      handleSeekEvent(e, false);
      const onMove = (ev) => handleSeekEvent(ev, false);
      const onUp = (ev) => {
        state.isScrubbingTimeline = false;
        handleSeekEvent(ev, true);
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    };

    // Timeline Hover Preview Time
    els.timelineContainer.onmousemove = (e) => {
      if (!state.duration || !els.timelineHoverPreview) return;
      const rect = els.timelineContainer.getBoundingClientRect();
      const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const hoverSec = pos * state.duration;
      if (els.previewHoverTime) els.previewHoverTime.textContent = formatTime(hoverSec);
      els.timelineHoverPreview.style.left = `${pos * 100}%`;
      els.timelineHoverPreview.style.display = 'block';
    };

    els.timelineContainer.onmouseleave = () => {
      if (els.timelineHoverPreview) els.timelineHoverPreview.style.display = 'none';
    };
  }

  // Playlist Drawer
  if (els.btnTogglePlaylist && els.playlistDrawer) {
    els.btnTogglePlaylist.onclick = (e) => {
      e.stopPropagation();
      const isOpen = els.playlistDrawer.classList.toggle('open');
      els.playlistDrawer.classList.toggle('drawer-open', isOpen);
      els.btnTogglePlaylist.classList.toggle('active', isOpen);
      resetIdleTimer();
    };
  }
  if (els.btnClosePlaylist && els.playlistDrawer) {
    els.btnClosePlaylist.onclick = (e) => {
      e.stopPropagation();
      els.playlistDrawer.classList.remove('open', 'drawer-open');
      if (els.btnTogglePlaylist) els.btnTogglePlaylist.classList.remove('active');
      resetIdleTimer();
    };
  }
  if (els.titlebarMediaPill && els.playlistDrawer) {
    els.titlebarMediaPill.onclick = (e) => {
      if (e.target.closest('.media-pill-clear')) return;
      const isOpen = els.playlistDrawer.classList.toggle('open');
      els.playlistDrawer.classList.toggle('drawer-open', isOpen);
      if (els.btnTogglePlaylist) els.btnTogglePlaylist.classList.toggle('active', isOpen);
      resetIdleTimer();
    };
  }
  if (els.btnClearPlaylist) {
    els.btnClearPlaylist.onclick = unloadMediaAndReset;
  }
  if (els.btnClearMedia) {
    els.btnClearMedia.onclick = unloadMediaAndReset;
  }

  // Window Controls
  if (els.btnWinMin && window.electronAPI) els.btnWinMin.onclick = window.electronAPI.minimize;
  if (els.btnWinMax && window.electronAPI) els.btnWinMax.onclick = window.electronAPI.maximize;
  if (els.btnWinClose && window.electronAPI) els.btnWinClose.onclick = window.electronAPI.close;
  if (els.btnFullscreen && window.electronAPI) els.btnFullscreen.onclick = window.electronAPI.toggleFullscreen;

  // Native Open Dialogs
  if (els.btnOpenFile && window.electronAPI) {
    els.btnOpenFile.onclick = async () => {
      const files = await window.electronAPI.openFileDialog();
      if (files && files.length) handleFilePaths(files);
    };
  }
  if (els.btnOpenFolder && window.electronAPI) {
    els.btnOpenFolder.onclick = async () => {
      const files = await window.electronAPI.openFolderDialog();
      if (files && files.length) handleFilePaths(files);
    };
  }

  // Update dialog
  if (els.btnUpdateAvailable) {
    els.btnUpdateAvailable.onclick = () => {
      if (state.availableUpdate && els.updateModal) {
        if (els.updateBadgeCurrent) els.updateBadgeCurrent.textContent = 'v2.0.0';
        if (els.updateBadgeLatest) els.updateBadgeLatest.textContent = `v${state.availableUpdate.version}`;
        if (els.updateChangelogContent) els.updateChangelogContent.textContent = state.availableUpdate.releaseNotes;
        els.updateModal.style.display = 'flex';
      }
    };
  }
  if (els.btnCloseUpdateModal && els.updateModal) {
    els.btnCloseUpdateModal.onclick = () => { els.updateModal.style.display = 'none'; };
  }
  if (els.btnUpdateDismiss && els.updateModal) {
    els.btnUpdateDismiss.onclick = () => { els.updateModal.style.display = 'none'; };
  }
  if (els.btnUpdateExecute) {
    els.btnUpdateExecute.onclick = () => {
      if (window.electronAPI && window.electronAPI.installUpdate) {
        window.electronAPI.installUpdate();
      }
    };
  }

  // Global mouse idle listeners
  window.addEventListener('mousemove', resetIdleTimer);
  window.addEventListener('pointermove', resetIdleTimer);
  window.addEventListener('mousedown', resetIdleTimer);
  window.addEventListener('wheel', resetIdleTimer, { passive: true });
  window.addEventListener('click', (e) => {
    // Dismiss popovers when clicking outside
    if (!e.target.closest('.controls-popover') && !e.target.closest('.ctrl-btn-round')) {
      closeAllPopovers();
    }
  });

  // Keyboard Shortcuts
  window.addEventListener('keydown', handleKeyboardShortcuts);

  // Drag & Drop
  window.addEventListener('dragover', (e) => { e.preventDefault(); });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files).map(f => f.path).filter(Boolean);
    if (files.length) handleFilePaths(files);
  });
}

function closeAllPopovers(except = null) {
  [els.popoverAudioMenu, els.popoverSubtitleMenu, els.popoverSpeedMenu].forEach(p => {
    if (p && p !== except) p.classList.remove('open');
  });
}

// ============================================================================
// Keyboard Shortcuts
// ============================================================================
function handleKeyboardShortcuts(e) {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

  switch (e.code) {
    case 'Space':
    case 'KeyK':
      e.preventDefault();
      togglePlayPause();
      break;
    case 'ArrowLeft':
    case 'KeyJ':
      e.preventDefault();
      seekBy(e.shiftKey ? -30 : -5);
      break;
    case 'ArrowRight':
    case 'KeyL':
      e.preventDefault();
      seekBy(e.shiftKey ? 30 : 5);
      break;
    case 'ArrowUp':
      e.preventDefault();
      setVolume(state.volume + 5);
      break;
    case 'ArrowDown':
      e.preventDefault();
      setVolume(state.volume - 5);
      break;
    case 'KeyM':
      toggleMute();
      break;
    case 'KeyD':
      toggleVoiceClarity();
      break;
    case 'KeyF':
      if (window.electronAPI) window.electronAPI.toggleFullscreen();
      break;
    case 'KeyA':
      cycleAspectRatio();
      break;
    case 'KeyR':
      cycleRotation();
      break;
    case 'BracketLeft':
      setAudioDelay(state.audioDelayMs - 50);
      break;
    case 'BracketRight':
      setAudioDelay(state.audioDelayMs + 50);
      break;
    case 'KeyN':
      playNextTrack();
      break;
    case 'KeyP':
      playPrevTrack();
      break;
  }
}

// ============================================================================
// Initialization Entry Point
// ============================================================================
function init() {
  initDomReferences();
  initMpvEventListeners();
  setupUIListeners();
  resetIdleTimer();

  // Expose global player instance for testing and debugging
  window.player = {
    state,
    loadTrack,
    playVideo,
    pauseVideo,
    togglePlayPause,
    seekToMediaTime,
    seekBy,
    setVolume,
    setSpeed,
    toggleVoiceClarity,
    handleFilePaths,
    unloadMediaAndReset
  };

  console.log('AeroPlayer v2.0 Native MPV Engine initialized successfully.');
}

document.addEventListener('DOMContentLoaded', init);
