const { EventEmitter } = require('events');
const { spawn } = require('child_process');
const net = require('net');
const path = require('path');
const fs = require('fs');
const os = require('os');

/**
 * MpvController — High-Performance Native MPV Process & JSON-IPC Socket Controller
 * Provides zero-copy hardware decoded media playback directly within AeroPlayer.
 */
class MpvController extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = options;
    this.windowHandle = options.windowHandle || null;

    this.mpvProcess = null;
    this.socket = null;
    this.socketPath = this._resolveSocketPath();
    this.requestId = 1;
    this.pendingRequests = new Map();
    this.isReady = false;
    this.isDestroyed = false;

    // Track state locally for instant synchronous reads
    this.state = {
      filePath: null,
      timePos: 0,
      duration: 0,
      paused: false,
      speed: 1.0,
      volume: 100,
      muted: false,
      voiceClarity: false,
      audioDelay: 0,
      subDelay: 0,
      aspectRatio: 'no',
      rotation: 0,
      trackList: [],
      audioTracks: [],
      subtitleTracks: [],
      activeAudioTrackId: 1,
      activeSubtitleTrackId: 'no',
      cacheState: null,
      eofReached: false
    };

    this.dataBuffer = '';
    this._init();
  }

  /**
   * Resolve platform-specific MPV executable binary
   */
  _resolveMpvBinary() {
    const isWin = process.platform === 'win32';
    const binaryName = isWin ? 'mpv.exe' : 'mpv';

    const candidates = [
      // 1. Packaged Electron resources directory
      path.join(process.resourcesPath || '', 'bin', isWin ? 'win' : 'linux', binaryName),
      // 2. Local project repository bin directory
      path.join(__dirname, '..', 'bin', isWin ? 'win' : 'linux', binaryName),
      // 3. Platform common installation directories
      ...(isWin
        ? [
            path.join(process.env.LOCALAPPDATA || '', 'Programs', 'mpv', binaryName),
            path.join(process.env.ProgramFiles || '', 'mpv', binaryName),
            'mpv.exe'
          ]
        : [
            '/usr/bin/mpv',
            '/usr/local/bin/mpv',
            '/snap/bin/mpv',
            '/var/lib/flatpak/exports/bin/io.mpv.Mpv',
            'mpv'
          ])
    ];

    for (const cand of candidates) {
      try {
        if (cand && fs.existsSync(cand)) {
          return cand;
        }
      } catch (_) {}
    }

    return binaryName; // Fallback to system PATH resolution
  }

  /**
   * Determine OS-specific IPC socket or named pipe path
   */
  _resolveSocketPath() {
    if (process.platform === 'win32') {
      return `\\\\.\\pipe\\aeroplayer-mpv-${process.pid}-${Date.now()}`;
    }
    return path.join(os.tmpdir(), `aeroplayer-mpv-${process.pid}-${Date.now()}.sock`);
  }

  /**
   * Parse Electron native window handle Buffer to numeric string for --wid
   */
  _parseWindowId(handle) {
    if (!handle || !Buffer.isBuffer(handle)) return null;
    if (process.platform === 'win32' || process.platform === 'darwin') {
      return handle.length >= 8 && handle.readBigUInt64LE
        ? handle.readBigUInt64LE(0).toString()
        : handle.readUInt32LE(0).toString();
    }
    // Linux X11 window ID is 32-bit uint
    return handle.readUInt32LE(0).toString();
  }

  /**
   * Spawn native MPV child process and connect to JSON IPC socket
   */
  _init() {
    const mpvBin = this._resolveMpvBinary();
    console.log(`[MpvController] Launching native engine via: ${mpvBin}`);

    // Clean up stale socket file if existing on Linux/Unix
    if (process.platform !== 'win32') {
      try { fs.unlinkSync(this.socketPath); } catch (_) {}
    }

    const wid = this._parseWindowId(this.windowHandle);
    const gpuContext = process.platform === 'win32' ? 'd3d11' : 'x11egl';

    const args = [
      '--idle=yes',
      '--no-terminal',
      '--keep-open=yes',
      `--input-ipc-server=${this.socketPath}`,
      '--hwdec=auto-safe',
      '--vo=gpu',
      `--gpu-context=${gpuContext}`,
      '--hr-seek=yes',
      '--hr-seek-framedrop=no',
      '--cache=yes',
      '--demuxer-max-bytes=150MiB',
      '--demuxer-max-back-bytes=50MiB',
      '--sub-ass=yes',
      '--sub-auto=fuzzy',
      '--volume-max=200',
      '--input-default-bindings=no',
      '--osc=no',
      '--osd-level=0'
    ];

    if (wid) {
      args.push(`--wid=${wid}`);
      console.log(`[MpvController] Attached to native window handle: --wid=${wid} (gpu-context=${gpuContext})`);
    }

    try {
      this.mpvProcess = spawn(mpvBin, args, {
        stdio: ['ignore', 'ignore', 'pipe'],
        env: {
          ...process.env,
          GCONV_PATH: '/dev/null' // Prevent glibc gconv module SIGSEGV on static Linux builds
        }
      });

      this.mpvProcess.stderr.on('data', (d) => {
        const msg = d.toString().trim();
        if (msg) console.error('[MPV Stderr]', msg);
      });

      this.mpvProcess.on('exit', (code, sig) => {
        console.log(`[MpvController] MPV process exited (code=${code}, signal=${sig})`);
        this.isReady = false;
        this.emit('exit', { code, sig });
      });

      this._connectSocket();
    } catch (err) {
      console.error('[MpvController] Failed to launch MPV child process:', err);
      this.emit('error', err);
    }
  }

  /**
   * Connect to MPV JSON-IPC socket with retry mechanism
   */
  _connectSocket(attempt = 0) {
    if (this.isDestroyed) return;

    if (attempt > 35) {
      const err = new Error(`Failed to establish connection with MPV IPC socket at ${this.socketPath}`);
      console.error(err);
      this.emit('error', err);
      return;
    }

    const socket = net.connect(this.socketPath, () => {
      console.log(`[MpvController] Connected to JSON-IPC socket at: ${this.socketPath}`);
      this.socket = socket;
      this.isReady = true;
      this._setupPropertyObservers();
      this.emit('ready');
    });

    socket.on('data', (chunk) => {
      this._handleSocketData(chunk);
    });

    socket.on('error', () => {
      if (!this.isReady && attempt <= 35) {
        setTimeout(() => this._connectSocket(attempt + 1), 80);
      }
    });

    socket.on('close', () => {
      this.isReady = false;
      this.emit('close');
    });
  }

  /**
   * Process streaming line-delimited JSON chunks from socket
   */
  _handleSocketData(chunk) {
    this.dataBuffer += chunk.toString('utf8');
    const lines = this.dataBuffer.split('\n');
    this.dataBuffer = lines.pop(); // Keep partial line in buffer

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const msg = JSON.parse(trimmed);
        this._dispatchIpcMessage(msg);
      } catch (err) {
        console.warn('[MpvController] Malformed JSON from MPV:', trimmed, err);
      }
    }
  }

  /**
   * Handle incoming MPV JSON IPC responses and property-change events
   */
  _dispatchIpcMessage(msg) {
    // 1. Response to a pending command request
    if (msg.request_id && this.pendingRequests.has(msg.request_id)) {
      const { resolve, reject } = this.pendingRequests.get(msg.request_id);
      this.pendingRequests.delete(msg.request_id);
      if (msg.error && msg.error !== 'success') {
        reject(new Error(`MPV command error: ${msg.error}`));
      } else {
        resolve(msg.data);
      }
      return;
    }

    // 2. Property observation events
    if (msg.event === 'property-change') {
      const { name, data } = msg;
      this._updateInternalProperty(name, data);
      this.emit('property-change', { name, data });
      this.emit(name, data);
      return;
    }

    // 3. Playback lifecycle events
    if (msg.event === 'file-loaded') {
      this.state.eofReached = false;
      this.emit('file-loaded');
      return;
    }

    if (msg.event === 'end-file') {
      this.state.eofReached = true;
      this.emit('end-file', msg);
      return;
    }

    if (msg.event === 'playback-restart') {
      this.emit('playback-restart');
      return;
    }
  }

  /**
   * Update internal state cache when property changes
   */
  _updateInternalProperty(name, val) {
    switch (name) {
      case 'time-pos':
        this.state.timePos = typeof val === 'number' ? val : 0;
        break;
      case 'duration':
        this.state.duration = typeof val === 'number' ? val : 0;
        break;
      case 'pause':
        this.state.paused = Boolean(val);
        break;
      case 'speed':
        this.state.speed = typeof val === 'number' ? val : 1.0;
        break;
      case 'volume':
        this.state.volume = typeof val === 'number' ? val : 100;
        break;
      case 'mute':
        this.state.muted = Boolean(val);
        break;
      case 'demuxer-cache-state':
        this.state.cacheState = val;
        break;
      case 'eof-reached':
        this.state.eofReached = Boolean(val);
        break;
      case 'track-list':
        this._parseTrackList(val || []);
        break;
      case 'video-aspect-override':
        this.state.aspectRatio = val || 'no';
        break;
      case 'video-rotate':
        this.state.rotation = val || 0;
        break;
      case 'audio-delay':
        this.state.audioDelay = val || 0;
        break;
      case 'sub-delay':
        this.state.subDelay = val || 0;
        break;
    }
  }

  /**
   * Cleanly format audio and subtitle tracks for frontend UI selectors
   */
  _parseTrackList(tracks) {
    this.state.trackList = tracks;
    const audio = [];
    const subtitles = [];

    for (const t of tracks) {
      if (t.type === 'audio') {
        audio.push({
          id: t.id,
          codec: (t.codec || 'audio').toUpperCase(),
          label: t.title || t.lang ? `${t.title || ''} (${(t.lang || '').toUpperCase()})`.trim() : `Audio Track ${t.id}`,
          lang: t.lang || '',
          channels: t['audio-channels'] ? `${t['audio-channels']}ch` : 'Stereo',
          selected: Boolean(t.selected)
        });
        if (t.selected) this.state.activeAudioTrackId = t.id;
      } else if (t.type === 'sub') {
        subtitles.push({
          id: t.id,
          codec: (t.codec || 'sub').toUpperCase(),
          label: t.title || t.lang ? `${t.title || ''} [${(t.lang || '').toUpperCase()}]`.trim() : `Subtitle ${t.id}`,
          lang: t.lang || '',
          external: Boolean(t.external),
          selected: Boolean(t.selected)
        });
        if (t.selected) this.state.activeSubtitleTrackId = t.id;
      }
    }

    this.state.audioTracks = audio;
    this.state.subtitleTracks = subtitles;
    this.emit('tracks-updated', { audio, subtitles });
  }

  /**
   * Observe properties for reactive updates to the UI
   */
  _setupPropertyObservers() {
    const properties = [
      'time-pos',
      'duration',
      'pause',
      'speed',
      'volume',
      'mute',
      'track-list',
      'demuxer-cache-state',
      'eof-reached',
      'video-aspect-override',
      'video-rotate',
      'audio-delay',
      'sub-delay'
    ];

    properties.forEach((prop, idx) => {
      this.sendCommand(['observe_property', idx + 1, prop]).catch(() => {});
    });
  }

  /**
   * Send JSON-IPC command to MPV and return a Promise resolving to its response
   */
  sendCommand(commandArray) {
    return new Promise((resolve, reject) => {
      if (!this.socket || !this.isReady) {
        return reject(new Error('MPV IPC socket is not connected'));
      }

      const reqId = this.requestId++;
      const payload = JSON.stringify({ command: commandArray, request_id: reqId }) + '\n';

      const timeout = setTimeout(() => {
        if (this.pendingRequests.has(reqId)) {
          this.pendingRequests.delete(reqId);
          reject(new Error(`MPV command timeout: ${JSON.stringify(commandArray)}`));
        }
      }, 5000);

      this.pendingRequests.set(reqId, {
        resolve: (data) => {
          clearTimeout(timeout);
          resolve(data);
        },
        reject: (err) => {
          clearTimeout(timeout);
          reject(err);
        }
      });

      this.socket.write(payload, 'utf8', (err) => {
        if (err) {
          clearTimeout(timeout);
          this.pendingRequests.delete(reqId);
          reject(err);
        }
      });
    });
  }

  /**
   * Set an MPV property
   */
  setProperty(name, value) {
    return this.sendCommand(['set_property', name, value]);
  }

  /**
   * Query an MPV property
   */
  getProperty(name) {
    return this.sendCommand(['get_property', name]);
  }

  // ==========================================================================
  // Core Playback Controls
  // ==========================================================================

  /**
   * Load media file for playback (0ms startup latency)
   */
  loadFile(filePath, mode = 'replace') {
    if (!filePath) return Promise.reject(new Error('No file path provided'));
    this.state.filePath = filePath;
    return this.sendCommand(['loadfile', filePath, mode]);
  }

  play() {
    return this.setProperty('pause', false);
  }

  pause() {
    return this.setProperty('pause', true);
  }

  togglePlay() {
    return this.setProperty('pause', !this.state.paused);
  }

  /**
   * Seek by seconds: absolute or relative
   */
  seek(seconds, mode = 'absolute') {
    return this.sendCommand(['seek', seconds, mode]);
  }

  /**
   * Set playback volume: 0% to 200%
   */
  setVolume(volume) {
    const clamped = Math.max(0, Math.min(200, volume));
    this.state.volume = clamped;
    return this.setProperty('volume', clamped);
  }

  /**
   * Set playback speed: 0.25x to 4.0x
   */
  setSpeed(speed) {
    const clamped = Math.max(0.25, Math.min(4.0, speed));
    this.state.speed = clamped;
    return this.setProperty('speed', clamped);
  }

  /**
   * Set audio mute state
   */
  setMute(isMuted) {
    this.state.muted = Boolean(isMuted);
    return this.setProperty('mute', this.state.muted);
  }

  /**
   * Toggle or set 5.1/7.1 Voice Clarity & Dialogue Boost via native audio filter
   */
  setVoiceClarity(enabled) {
    this.state.voiceClarity = Boolean(enabled);
    if (this.state.voiceClarity) {
      // Intelligently downmix 5.1/7.1 surround while boosting center dialogue +7dB, cutting sub-85Hz rumble, and lifting 1.9kHz speech presence
      const filter = 'lavfi=[pan=stereo|c0=0.5*c0+0.707*c2+0.5*c4|c1=0.5*c1+0.707*c2+0.5*c5,highpass=f=85,equalizer=f=1900:t=q:w=1.2:g=4]';
      return this.setProperty('af', filter);
    } else {
      return this.setProperty('af', '');
    }
  }

  /**
   * Adjust live audio delay compensation in seconds
   */
  setAudioDelay(delaySeconds) {
    this.state.audioDelay = delaySeconds;
    return this.setProperty('audio-delay', delaySeconds);
  }

  /**
   * Adjust live subtitle delay compensation in seconds
   */
  setSubtitleDelay(delaySeconds) {
    this.state.subDelay = delaySeconds;
    return this.setProperty('sub-delay', delaySeconds);
  }

  /**
   * Override video aspect ratio ('no', '16:9', '4:3', '21:9', etc.)
   */
  setAspectRatio(ratio) {
    this.state.aspectRatio = ratio || 'no';
    return this.setProperty('video-aspect-override', this.state.aspectRatio);
  }

  /**
   * Rotate video (0, 90, 180, 270)
   */
  setRotation(degrees) {
    this.state.rotation = degrees || 0;
    return this.setProperty('video-rotate', this.state.rotation);
  }

  /**
   * Switch active audio track by ID
   */
  selectAudioTrack(trackId) {
    this.state.activeAudioTrackId = trackId;
    return this.setProperty('aid', trackId);
  }

  /**
   * Switch active subtitle track by ID ('no' to disable)
   */
  selectSubtitleTrack(trackId) {
    this.state.activeSubtitleTrackId = trackId;
    return this.setProperty('sid', trackId);
  }

  /**
   * Toggle subtitle visibility on/off
   */
  setSubVisibility(visible) {
    return this.setProperty('sub-visibility', Boolean(visible));
  }

  /**
   * Add external subtitle file (.srt, .ass, .vtt)
   */
  addSubtitle(filePath) {
    if (!filePath) return Promise.reject(new Error('Invalid subtitle file'));
    return this.sendCommand(['sub-add', filePath, 'select']);
  }

  /**
   * Return snapshot of current state
   */
  getState() {
    return { ...this.state };
  }

  /**
   * Gracefully terminate MPV process and clean up socket files
   */
  destroy() {
    this.isDestroyed = true;
    this.isReady = false;

    for (const [id, req] of this.pendingRequests.entries()) {
      req.reject(new Error('MpvController destroyed'));
    }
    this.pendingRequests.clear();

    try {
      if (this.socket) {
        this.sendCommand(['quit']).catch(() => {});
        this.socket.destroy();
        this.socket = null;
      }
    } catch (_) {}

    try {
      if (this.mpvProcess && !this.mpvProcess.killed) {
        this.mpvProcess.kill('SIGTERM');
      }
    } catch (_) {}

    if (process.platform !== 'win32') {
      try { fs.unlinkSync(this.socketPath); } catch (_) {}
    }
  }
}

module.exports = { MpvController };
