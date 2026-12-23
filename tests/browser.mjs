// Shared browser driver for the smoke test and benchmark: serves the build with `vite preview` and drives
// headless Edge/Chrome over the Chrome DevTools Protocol (localhost only).
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Override the ports to run several copies side by side. SMOKE_DIST serves another build, for comparisons.
const APP_PORT = Number(process.env.SMOKE_APP_PORT ?? 4174);
const CDP_PORT = Number(process.env.SMOKE_CDP_PORT ?? 9333);
const APP_URL = `http://127.0.0.1:${APP_PORT}/`;

const BROWSERS = [
  process.env.SMOKE_BROWSER,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

const KEYS = {
  KeyW: ['w', 87], KeyE: ['e', 69], KeyM: ['m', 77], KeyO: ['o', 79], KeyL: ['l', 76], KeyR: ['r', 82], KeyK: ['k', 75], KeyZ: ['z', 90],
  KeyQ: ['q', 81], ArrowLeft: ['ArrowLeft', 37], ArrowUp: ['ArrowUp', 38], ArrowRight: ['ArrowRight', 39], ArrowDown: ['ArrowDown', 40], BracketLeft: ['[', 219],
  KeyG: ['g', 71], KeyH: ['h', 72], KeyJ: ['j', 74], KeyV: ['v', 86], KeyN: ['n', 78], KeyX: ['x', 88], BracketRight: [']', 221],
  Digit0: ['0', 48], Digit1: ['1', 49], Digit2: ['2', 50], Digit3: ['3', 51], Digit4: ['4', 52], Digit5: ['5', 53], Digit6: ['6', 54], Digit7: ['7', 55], Digit8: ['8', 56], Digit9: ['9', 57], Tab: ['Tab', 9], Escape: ['Escape', 27], Enter: ['Enter', 13], Backspace: ['Backspace', 8], KeyF: ['f', 70],
  KeyA: ['a', 65], KeyD: ['d', 68], KeyS: ['s', 83], KeyC: ['c', 67], KeyB: ['b', 66], KeyY: ['y', 89], KeyT: ['t', 84], ShiftLeft: ['Shift', 16],
};

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const children = [];
let profileDir = '';

export function cleanup() {
  for (const c of children) {
    try {
      c.kill();
    } catch {}
  }
  if (profileDir) {
    try {
      rmSync(profileDir, { recursive: true, force: true });
    } catch {}
  }
}

export async function waitFor(fn, timeoutMs, label) {
  const start = Date.now();
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {}
    if (Date.now() - start > timeoutMs) throw new Error(`Timed out waiting for ${label}`);
    await sleep(250);
  }
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.listeners = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
      } else if (msg.method) {
        for (const l of this.listeners) l(msg);
      }
    });
  }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });
    return new Cdp(ws);
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  on(fn) {
    this.listeners.push(fn);
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`Page threw: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  }
  async keyDown(code, modifiers = 0) {
    const [key, vk] = KEYS[code];
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, modifiers, windowsVirtualKeyCode: vk });
  }
  async keyUp(code, modifiers = 0) {
    const [key, vk] = KEYS[code];
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers, windowsVirtualKeyCode: vk });
  }
  async press(code, modifiers = 0) {
    await this.keyDown(code, modifiers);
    await this.keyUp(code, modifiers);
  }
  async screenshot(name) {
    const dir = process.env.SMOKE_SCREENSHOTS;
    if (!dir) return;
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(dir, `${name}.png`), Buffer.from(data, 'base64'));
  }
}

/** Stands the player on the bank beside a stream reach and aims at a point. */
export const standBeside = (reach, side, aim) => `(() => {
  const { sim, scene } = canopy;
  const t = sim.streamPath[${reach}];
  const [cx, cz] = scene.water.nearestChannelPoint((t.x + 0.5) * 12 - 96, (t.z + 0.5) * 12 - 96);
  const dir = scene.water.flowDirectionAt(cx, cz);
  const nx = -dir.y * ${side}, nz = dir.x * ${side};
  scene.player.teleport(cx + nx * 4.2, cz + nz * 4.2);
  const ax = cx + nx * ${aim}, az = cz + nz * ${aim};
  const ay = ${aim} < 2 ? scene.terrain.waterLevelAt(az) : scene.terrain.heightAt(ax, az);
  scene.player.update(0);
  scene.player.lookAt(ax, ay, az);
  scene.player.update(0);
  return { tile: [t.x, t.z] };
})()`;

/** Serves the build, opens it in a headless browser and collects console errors. */
export async function launch() {
  const browser = BROWSERS.find((p) => existsSync(p));
  if (!browser) throw new Error('No Chromium-based browser found. Set SMOKE_BROWSER to its executable path.');

  const preview = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'preview', '--port', String(APP_PORT), '--strictPort', '--host', '127.0.0.1', ...(process.env.SMOKE_DIST ? ['--outDir', process.env.SMOKE_DIST] : [])],
    { stdio: 'ignore' },
  );
  children.push(preview);
  await waitFor(async () => (await fetch(APP_URL)).ok, 20000, 'vite preview');

  profileDir = mkdtempSync(join(tmpdir(), 'canopy-smoke-'));
  const browserProc = spawn(
    browser,
    [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--enable-unsafe-webgpu',
      '--autoplay-policy=no-user-gesture-required',
      '--window-size=1600,900',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  children.push(browserProc);
  const target = await waitFor(
    async () => (await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json()).find((t) => t.type === 'page'),
    60000,
    'browser DevTools endpoint',
  );

  const cdp = await Cdp.connect(target.webSocketDebuggerUrl);
  const errors = [];
  cdp.on((msg) => {
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      errors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
    } else if (msg.method === 'Runtime.exceptionThrown') {
      errors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
    } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error' && !/favicon/.test(msg.params.entry.url ?? '')) {
      errors.push(msg.params.entry.text);
    }
  });
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Page.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Page.navigate', { url: APP_URL });
  return { cdp, errors };
}

/** Opens another page in the running browser. */
export async function connect(url) {
  const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' });
  const cdp = await Cdp.connect((await res.json()).webSocketDebuggerUrl);
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  return cdp;
}
