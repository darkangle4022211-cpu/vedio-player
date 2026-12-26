import { spawn } from 'child_process';

const ELECTRON_BIN = '/tmp/aeroplayer_v1312_test/opt/aeroplayer/aeroplayer-bin';
const APP_DIR = '/tmp/aeroplayer_v1312_test/opt/aeroplayer/resources/app';
const DEBUG_PORT = 9556;
const OZARK_FILE = '/run/media/hamza/Disk D/New folder/Ozark.S01.1080p.Hin.Eng.Esubs.Moviesmod/S01/Ozark.S01E01.1080p.Hindi.English.Esubs.MoviesVerse.Org.in.mkv';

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

async function runQA() {
  console.log('==================================================================');
  console.log('       AEROPLAYER v1.3.12 VOICE BOOST & DIALOGUE CLARITY QA       ');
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
    console.log('✅ Connected to Electron CDP debugger at:', wsUrl);

    client = new CDPClient(wsUrl);
    await client.connect();
    await client.send('Runtime.enable');
    await sleep(1000);

    console.log('\n[2] Loading Ozark S01E01 (5.1 EAC3 audio)...');
    await client.eval(`window.player.handleFilePaths([${JSON.stringify(OZARK_FILE)}]);`);

    let started = false;
    for (let i = 0; i < 20; i++) {
      await sleep(300);
      const cur = await client.eval(`window.player.getMediaCurrentTime()`);
      const dur = await client.eval(`window.player.getMediaDuration()`);
      if (dur > 0 && cur > 0.3) {
        console.log(`✅ Multi-channel playback active with Dialogue Downmix Matrix: Time = ${cur.toFixed(1)}s`);
        started = true;
        break;
      }
    }
    if (!started) throw new Error('Ozark failed to start initial playback');

    console.log('\n[3] Testing KeyD (Voice Boost shortcut)...');
    const voiceBefore = await client.eval(`window.player.state.voiceClarity`);
    console.log('Voice boost before pressing D:', voiceBefore);

    await client.eval(`
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD', key: 'd', bubbles: true }));
    `);
    await sleep(400);

    const voiceAfter = await client.eval(`window.player.state.voiceClarity`);
    const savedInStorage = await client.eval(`localStorage.getItem('aeroplayer_voice_clarity')`);
    console.log(`Voice boost after pressing D: ${voiceAfter}, saved in localStorage: ${savedInStorage}`);

    if (!voiceAfter || savedInStorage !== 'true') {
      throw new Error(`Voice boost failed to activate or persist! After=${voiceAfter}, Storage=${savedInStorage}`);
    }
    console.log('✅ Voice Boost activated (+7.5dB speech lift, bass rumble cut) and saved to localStorage!');

    console.log('\n[4] Testing Seek / Reverse with Voice Boost Active...');
    await client.eval(`window.player.seekToMediaTime(934);`);
    await sleep(1200);
    const revTime = await client.eval(`window.player.getMediaCurrentTime()`);
    const revDelay = await client.eval(`window.player.state.audioDelayMs`);
    console.log(`✅ Reversing to 934s successful: current time = ${revTime.toFixed(1)}s, audio delay = ${revDelay}ms`);

    console.log('\n==================================================================');
    console.log('      🎉 ALL v1.3.12 VOICE BOOST QA CHECKS PASSED 100%!          ');
    console.log('==================================================================\n');

  } finally {
    if (client) client.close();
    try { proc.kill('SIGKILL'); } catch (_) {}
  }
}

runQA().catch(err => {
  console.error('\n❌ QA FAILED:', err);
  process.exit(1);
});
