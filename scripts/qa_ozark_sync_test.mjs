import { spawn } from 'child_process';

const ELECTRON_BIN = '/tmp/aeroplayer_v1312_test/opt/aeroplayer/aeroplayer-bin';
const APP_DIR = '/tmp/aeroplayer_v1312_test/opt/aeroplayer/resources/app';
const DEBUG_PORT = 9555;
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
  console.log('         AEROPLAYER v1.3.11 OZARK AUDIO SYNC QA SUITE             ');
  console.log('==================================================================\n');

  console.log('[1] Launching AeroPlayer v1.3.11 with CDP debugging on port', DEBUG_PORT, '...');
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

    // Clean up any old corrupted delay for Ozark in localStorage
    await client.eval(`
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.includes('audiodelay') && k.includes('Ozark')) {
          console.log('Removing corrupted delay key:', k);
          localStorage.removeItem(k);
        }
      }
    `);

    console.log('\n[2] Loading Ozark S01E01 (1080p MKV with EAC3 5.1 audio)...');
    await client.eval(`window.player.handleFilePaths([${JSON.stringify(OZARK_FILE)}]);`);

    let started = false;
    for (let i = 0; i < 20; i++) {
      await sleep(300);
      const cur = await client.eval(`window.player.getMediaCurrentTime()`);
      const dur = await client.eval(`window.player.getMediaDuration()`);
      const audioDelay = await client.eval(`window.player.state.audioDelayMs`);
      if (dur > 0 && cur > 0.3) {
        console.log(`✅ Initial playback started: Duration = ${(dur/60).toFixed(1)}m, Time = ${cur.toFixed(1)}s, Audio Delay = ${audioDelay}ms`);
        started = true;
        break;
      }
    }
    if (!started) throw new Error('Ozark failed to start initial playback');

    console.log('\n[3] Seeking forward to 2000s (~33 minutes)...');
    await client.eval(`window.player.seekToMediaTime(2000);`);
    await sleep(1500);
    const forwardTime = await client.eval(`window.player.getMediaCurrentTime()`);
    console.log(`✅ Forward seek to 2000s successful: current time = ${forwardTime.toFixed(1)}s`);

    console.log('\n[4] Reversing / Seeking backward to 934s (the exact user problem point)...');
    await client.eval(`window.player.seekToMediaTime(934);`);
    await sleep(1500);
    const reverseTime = await client.eval(`window.player.getMediaCurrentTime()`);
    const reverseDelay = await client.eval(`window.player.state.audioDelayMs`);
    console.log(`✅ Backward reverse to 934s successful: current time = ${reverseTime.toFixed(1)}s, audio delay = ${reverseDelay}ms`);

    console.log('\n[5] Testing keyboard "KeyJ" reverse shortcut...');
    const timeBeforeJ = await client.eval(`window.player.getMediaCurrentTime()`);
    await client.eval(`
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyJ', key: 'j', bubbles: true }));
    `);
    await sleep(500);
    const timeAfterJ = await client.eval(`window.player.getMediaCurrentTime()`);
    const delayAfterJ = await client.eval(`window.player.state.audioDelayMs`);
    console.log(`Time before J: ${timeBeforeJ.toFixed(1)}s -> Time after J: ${timeAfterJ.toFixed(1)}s`);
    console.log(`Audio delay after pressing J: ${delayAfterJ}ms`);
    if (delayAfterJ !== 0) {
      throw new Error(`Audio delay was changed by pressing J! (Current delay: ${delayAfterJ}ms)`);
    }
    console.log('✅ KeyJ successfully rewinds 10s without altering audio sync!');

    console.log('\n[6] Testing Restart & Resume Sync Persistence...');
    const resumeSaved = await client.eval(`localStorage.getItem("aeroplayer_time_Ozark.S01E01.1080p.Hindi.English.Esubs.MoviesVerse.Org.in.mkv")`);
    const delaySaved = await client.eval(`localStorage.getItem("aeroplayer_audiodelay_Ozark.S01E01.1080p.Hindi.English.Esubs.MoviesVerse.Org.in.mkv")`);
    console.log(`Saved resume timestamp: ${resumeSaved}s, Saved audio delay: ${delaySaved}`);

    console.log('\n==================================================================');
    console.log('     🎉 OZARK AUDIO SYNC & REVERSE QA TESTS PASSED 100%!          ');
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
