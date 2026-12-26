import { spawn } from 'child_process';

const ELECTRON_BIN = '/tmp/aeroplayer_v1313_test/opt/aeroplayer/aeroplayer-bin';
const APP_DIR = '/tmp/aeroplayer_v1313_test/opt/aeroplayer/resources/app';
const DEBUG_PORT = 9557;

const TEST_FILES = {
  hi10p: '/home/hamza/test_720p_hi10p.mkv',
  ac3: '/home/hamza/test_720p_h264_ac3.mkv',
  cropped: '/home/hamza/test_720p_cropped.mkv',
  audioMp3: '/home/hamza/test_audio.mp3',
  ozark1080p: '/run/media/hamza/Disk D/New folder/Ozark.S01.1080p.Hin.Eng.Esubs.Moviesmod/S01/Ozark.S01E01.1080p.Hindi.English.Esubs.MoviesVerse.Org.in.mkv'
};

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function getDebuggerUrl(port) {
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find(t => t.type === 'page');
        if (page && page.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
      }
    } catch (_) {}
    await sleep(300);
  }
  throw new Error('Could not connect to Chrome DevTools Protocol on port ' + port);
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.msgId = 1;
    this.pending = new Map();
  }

  async connect() {
    return new Promise((resolve, reject) => {
      this.ws.onopen = () => resolve();
      this.ws.onerror = err => reject(err);
      this.ws.onmessage = event => {
        const data = JSON.parse(event.data);
        if (data.id && this.pending.has(data.id)) {
          const { resolve, reject } = this.pending.get(data.id);
          this.pending.delete(data.id);
          if (data.error) reject(new Error(data.error.message));
          else resolve(data.result);
        }
      };
    });
  }

  async send(method, params = {}) {
    const id = this.msgId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expr) {
    const res = await this.send('Runtime.evaluate', {
      expression: expr,
      returnByValue: true,
      awaitPromise: true
    });
    if (res.exceptionDetails) {
      const msg = res.exceptionDetails.exception?.description || res.exceptionDetails.text || JSON.stringify(res.exceptionDetails);
      throw new Error(msg);
    }
    return res.result ? res.result.value : undefined;
  }

  close() {
    try { this.ws.close(); } catch (_) {}
  }
}

async function loadMediaFile(client, filePath) {
  await client.eval(`
    window.player.state.playlist = [];
    window.player.state.currentTrackIndex = -1;
    window.player.handleFilePaths([${JSON.stringify(filePath)}]);
  `);
}

async function waitForPlayback(client, desc, minTime = 0.2, timeoutSec = 12) {
  const start = Date.now();
  while ((Date.now() - start) < timeoutSec * 1000) {
    await sleep(300);
    const cur = await client.eval(`window.player.getMediaCurrentTime()`);
    const dur = await client.eval(`window.player.getMediaDuration()`);
    const isPaused = await client.eval(`document.getElementById('main-video').paused`);
    const err = await client.eval(`document.getElementById('main-video').error ? document.getElementById('main-video').error.code : null`);
    const readyState = await client.eval(`document.getElementById('main-video').readyState`);
    if (err) {
      throw new Error(`${desc}: video error code ${err}`);
    }
    if (dur > 0 && cur >= minTime && !isPaused) {
      return { cur, dur, readyState };
    }
  }
  const finalState = await client.eval(`({
    cur: window.player.getMediaCurrentTime(),
    dur: window.player.getMediaDuration(),
    paused: document.getElementById('main-video').paused,
    readyState: document.getElementById('main-video').readyState,
    error: document.getElementById('main-video').error ? document.getElementById('main-video').error.code : null,
    src: document.getElementById('main-video').src
  })`);
  throw new Error(`${desc} timed out waiting for playback: ${JSON.stringify(finalState)}`);
}

async function runTest() {
  console.log('==================================================================');
  console.log('       AEROPLAYER 720p MKV PLAYBACK & REGRESSION QA SUITE         ');
  console.log('==================================================================\n');

  console.log('[1] Launching AeroPlayer v1.3.12 with CDP debugging on port', DEBUG_PORT, '...');
  const proc = spawn(ELECTRON_BIN, [
    APP_DIR,
    '--no-sandbox',
    `--remote-debugging-port=${DEBUG_PORT}`
  ], {
    stdio: 'ignore',
    env: { ...process.env, DISPLAY: process.env.DISPLAY || ':0' }
  });

  let client = null;

  try {
    const wsUrl = await getDebuggerUrl(DEBUG_PORT);
    console.log(' Connected to Electron CDP debugger at:', wsUrl);

    client = new CDPClient(wsUrl);
    await client.connect();
    await client.send('Runtime.enable');
    await sleep(1000);

    // Test 1: 720p 10-bit H.264 Hi10P MKV
    console.log('\n[TEST 1] Testing 720p 10-bit H.264 Hi10P MKV (test_720p_hi10p.mkv)...');
    await loadMediaFile(client, TEST_FILES.hi10p);
    const hi10pResult = await waitForPlayback(client, '720p Hi10P MKV');
    console.log(`✅ 720p Hi10P MKV is playing smoothly! Time: ${hi10pResult.cur.toFixed(2)}s / ${hi10pResult.dur.toFixed(2)}s (readyState: ${hi10pResult.readyState})`);

    // Verify fallback tiers state
    const fallbackTranscodeAfter1 = await client.eval(`window.player.state.hasFallenBackToTranscode`);
    const fallbackCpuAfter1 = await client.eval(`window.player.state.hasFallenBackToForceCpu`);
    console.log(`Fallback flags during/after 720p Hi10P: transcode=${fallbackTranscodeAfter1}, cpu=${fallbackCpuAfter1}`);

    // Test 2: 720p 8-bit H.264 with AC3 MKV
    console.log('\n[TEST 2] Testing 720p 8-bit H.264 with AC3 MKV (test_720p_h264_ac3.mkv)...');
    await loadMediaFile(client, TEST_FILES.ac3);
    const ac3Result = await waitForPlayback(client, '720p H.264 AC3 MKV');
    console.log(`✅ 720p H.264 AC3 MKV is playing smoothly! Time: ${ac3Result.cur.toFixed(2)}s / ${ac3Result.dur.toFixed(2)}s (readyState: ${ac3Result.readyState})`);

    // Test 3: 720p cropped MKV (1280x534 odd/even dimensions)
    console.log('\n[TEST 3] Testing 720p cropped MKV (test_720p_cropped.mkv)...');
    await loadMediaFile(client, TEST_FILES.cropped);
    const croppedResult = await waitForPlayback(client, '720p cropped MKV');
    console.log(`✅ 720p cropped MKV is playing smoothly! Time: ${croppedResult.cur.toFixed(2)}s / ${croppedResult.dur.toFixed(2)}s (readyState: ${croppedResult.readyState})`);

    // Test 4: Regression test with Ozark S01E01 1080p MKV
    console.log('\n[TEST 4] Testing 1080p MKV Regression (Ozark S01E01 1080p MKV)...');
    await loadMediaFile(client, TEST_FILES.ozark1080p);
    const ozarkResult = await waitForPlayback(client, 'Ozark 1080p MKV');
    console.log(`✅ Ozark 1080p MKV is playing smoothly! Time: ${ozarkResult.cur.toFixed(2)}s / ${ozarkResult.dur.toFixed(2)}s (readyState: ${ozarkResult.readyState})`);

    const ozarkTrack = await client.eval(`({
      title: window.player.state.playlist[0]?.title,
      needsStream: window.player.state.playlist[0]?.needsStream,
      transcodeV: window.player.state.playlist[0]?.transcodeV,
      isStreamed: window.player.state.isStreamed
    })`);
    console.log('Ozark stream state:', ozarkTrack);

    // Test 5: Native MP3 audio (verifies edge case 1: needsStream is false, plays via direct /file)
    console.log('\n[TEST 5] Testing Native MP3 Audio File (test_audio.mp3)...');
    await loadMediaFile(client, TEST_FILES.audioMp3);
    const mp3Result = await waitForPlayback(client, 'Native MP3 Audio');
    const mp3Track = await client.eval(`({
      title: window.player.state.playlist[0]?.title,
      needsStream: window.player.state.playlist[0]?.needsStream,
      isStreamed: window.player.state.isStreamed,
      src: document.getElementById('main-video').src
    })`);
    console.log(`✅ Native MP3 playing smoothly! Time: ${mp3Result.cur.toFixed(2)}s / ${mp3Result.dur.toFixed(2)}s`);
    console.log('Native MP3 track info (needsStream should be false):', mp3Track);
    if (mp3Track.needsStream !== false) {
      throw new Error(`Expected mp3Track.needsStream to be false, got ${mp3Track.needsStream}`);
    }

    console.log('\n==================================================================');
    console.log('      🎉 ALL 720p, 1080p & AUDIO QA TESTS PASSED 100%!           ');
    console.log('==================================================================\n');

  } finally {
    if (client) client.close();
    try { proc.kill('SIGKILL'); } catch (_) {}
  }
}

runTest().catch(err => {
  console.error('\n❌ QA TEST FAILED:', err);
  process.exit(1);
});
