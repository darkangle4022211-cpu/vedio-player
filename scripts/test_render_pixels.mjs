import { spawn, execSync } from 'child_process';

const ELECTRON_BIN = '/home/hamza/.local/share/electron-v34/electron';
const APP_DIR = '/run/media/hamza/Disk D/vedio player';
const TEST_FILE = '/home/hamza/test_720p_hi10p.mkv';
const DEBUG_PORT = 9560;

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function getDebuggerUrl(port) {
  for (let i = 0; i < 30; i++) {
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
  throw new Error('CDP timed out');
}

async function main() {
  console.log('1. Launching AeroPlayer v2.0 with CDP on port', DEBUG_PORT);
  const proc = spawn(ELECTRON_BIN, [
    '--no-sandbox',
    `--remote-debugging-port=${DEBUG_PORT}`,
    APP_DIR
  ], {
    stdio: 'inherit',
    env: { ...process.env, DISPLAY: process.env.DISPLAY || ':0' }
  });

  try {
    const wsUrl = await getDebuggerUrl(DEBUG_PORT);
    console.log('Connected to CDP at:', wsUrl);
    const ws = new WebSocket(wsUrl);
    await new Promise(r => ws.onopen = r);

    let msgId = 1;
    function send(method, params = {}) {
      const id = msgId++;
      return new Promise((res, rej) => {
        const handler = (evt) => {
          const d = JSON.parse(evt.data);
          if (d.id === id) {
            ws.removeEventListener('message', handler);
            if (d.error) rej(d.error);
            else res(d.result);
          }
        };
        ws.addEventListener('message', handler);
        ws.send(JSON.stringify({ id, method, params }));
      });
    }

    async function evalCode(expr) {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      return r.result ? r.result.value : undefined;
    }

    await sleep(1000);
    console.log('2. Loading test video:', TEST_FILE);
    await evalCode(`window.player.handleFilePaths([${JSON.stringify(TEST_FILE)}]);`);

    console.log('3. Waiting for playback to start...');
    for (let i = 0; i < 20; i++) {
      await sleep(300);
      const cur = await evalCode(`window.player.state.currentTime`);
      const dur = await evalCode(`window.player.state.duration`);
      if (dur > 0 && cur > 0.1) {
        console.log(`Playing: ${cur.toFixed(2)}s / ${dur.toFixed(2)}s`);
        break;
      }
    }

    // Wait another 1 second to render stable video frames
    await sleep(1000);

    // Get window position and size
    const bounds = await evalCode(`({
      x: window.screenX,
      y: window.screenY,
      w: window.outerWidth,
      h: window.outerHeight
    })`);
    console.log('Window screen bounds:', bounds);

    // Take screenshot using ffmpeg x11grab
    const grabCmd = `DISPLAY=:0 ffmpeg -f x11grab -video_size ${bounds.w}x${bounds.h} -i :0.0+${bounds.x},${bounds.y} -vframes 1 -update 1 -y /tmp/aeroplayer_actual_frame.png 2>&1`;
    execSync(grabCmd);
    console.log('Screenshot saved to /tmp/aeroplayer_actual_frame.png');

    // Run Python inspection script
    const pyCmd = `python3 -c "
from PIL import Image
img = Image.open('/tmp/aeroplayer_actual_frame.png')
w, h = img.size
print('Screenshot size:', w, 'x', h)
pixels = img.load()
# Sample grid in middle (ignoring top titlebar 50px and bottom controls 80px)
center_y_start = int(h * 0.25)
center_y_end = int(h * 0.75)
center_x_start = int(w * 0.25)
center_x_end = int(w * 0.75)
non_black = 0
total = 0
colors = []
for y in range(center_y_start, center_y_end, 5):
    for x in range(center_x_start, center_x_end, 5):
        r, g, b = pixels[x, y][:3]
        total += 1
        if r > 10 or g > 10 or b > 10:
            non_black += 1
        if len(colors) < 10 and (r > 10 or g > 10 or b > 10):
            colors.append((r, g, b))

print(f'Total sampled video pixels: {total}, Non-black video pixels: {non_black} ({non_black/total*100:.1f}%)')
print('Sample non-black pixel colors:', colors[:5])
if non_black == 0:
    print('❌ ALL SAMPLED PIXELS ARE BLACK!')
    exit(1)
else:
    print('✅ VIDEO FRAMES ARE VISIBLE AND RENDERING PIXELS!')
"`;
    const pyOut = execSync(pyCmd).toString();
    console.log(pyOut);

  } finally {
    try { proc.kill('SIGKILL'); } catch (_) {}
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
