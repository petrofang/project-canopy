// Zero-dependency browser smoke test: builds are served by `vite preview`, then headless Edge/Chrome
// is driven over the Chrome DevTools Protocol (localhost only). Fails on any console error.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP_PORT = 4174;
const CDP_PORT = 9333;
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const children = [];
let profileDir = '';

function cleanup() {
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

async function waitFor(fn, timeoutMs, label) {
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
  async click(x, y) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }
  async key(key, code, keyCode, modifiers = 0) {
    const base = { key, code, modifiers, windowsVirtualKeyCode: keyCode };
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  }
  /** Saves a PNG when SMOKE_SCREENSHOTS points at an existing directory. */
  async screenshot(name) {
    const dir = process.env.SMOKE_SCREENSHOTS;
    if (!dir) return;
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(dir, `${name}.png`), Buffer.from(data, 'base64'));
  }
}

/** Projects a tile centre to viewport pixels using the live camera. */
const projectTile = (x, z, water) => `(() => {
  const { scene } = window.canopy;
  scene.camera.updateMatrixWorld();
  const wx = (${x} + 0.5) * 2 - 16, wz = (${z} + 0.5) * 2 - 16;
  const y = ${water} ? scene.terrain.waterLevelAt(wz) : scene.terrain.heightAt(wx, wz);
  const v = new (scene.camera.position.constructor)(wx, y, wz).project(scene.camera);
  return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
})()`;

const checks = [];
function check(name, ok, detail = '') {
  checks.push({ name, ok });
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function main() {
  const browser = BROWSERS.find((p) => existsSync(p));
  if (!browser) throw new Error('No Chromium-based browser found. Set SMOKE_BROWSER to its executable path.');

  const preview = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'preview', '--port', String(APP_PORT), '--strictPort', '--host', '127.0.0.1'],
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
      '--window-size=1600,900',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  children.push(browserProc);
  const target = await waitFor(
    async () => (await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json()).find((t) => t.type === 'page'),
    20000,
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

  console.log('Project Canopy smoke test');
  await waitFor(() => cdp.eval(`!!document.querySelector('[data-choice="campaign"]')`), 15000, 'title screen');
  check('title screen renders before the 3D chunk', true);
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 30000, '3D renderer');
  await cdp.screenshot('title');
  await cdp.eval(`document.querySelector('[data-choice="campaign"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.scene`), 15000, 'HUD');
  const backend = await cdp.eval(`window.canopy.scene.backend`);
  check(
    'campaign starts with objectives and crew limit',
    await cdp.eval(`canopy.sim.mode === 'campaign' && canopy.sim.objectives.length === 7 && canopy.sim.actionsLeft === 6`),
    `renderer ${backend}`,
  );
  check('tutorial opens for first campaign', await cdp.eval(`!document.querySelector('.tutorial').classList.contains('hidden')`));

  // Overhead camera so tiles project predictably.
  await cdp.eval(`(() => { const s = canopy.scene; s.camera.position.set(0.5, 34, 6); s.controls.target.set(0, -0.5, 0); s.controls.update(); })()`);
  await sleep(1500);

  const stream = await cdp.eval(`(() => { const t = canopy.sim.streamPath[12]; return { x: t.x, z: t.z }; })()`);
  await cdp.eval(`document.querySelector('[data-tool="kicknet"]').click()`);
  const sp = await cdp.eval(projectTile(stream.x, stream.z, true));
  await cdp.click(sp.x, sp.y);
  await sleep(500);
  check(
    'real mouse click on stream opens kick-net microscope',
    await cdp.eval(`!document.querySelector('.microscope-backdrop').classList.contains('hidden')`),
    await cdp.eval(`(() => { const e = document.elementFromPoint(${sp.x}, ${sp.y}); return 'at ' + ${Math.round(sp.x)} + ',' + ${Math.round(sp.y)} + ' ' + (e?.tagName + '.' + e?.className); })()`),
  );
  await cdp.key('Escape', 'Escape', 27);
  await sleep(200);

  const bank = await cdp.eval(
    `(() => { const s = canopy.sim; const t = s.neighbors(s.streamPath[12]).find(n => n.terrain === 'bank'); return { x: t.x, z: t.z }; })()`,
  );
  await cdp.eval(`document.querySelector('[data-tool="plant:speckled_alder"]').click()`);
  const bp = await cdp.eval(projectTile(bank.x, bank.z, false));
  await cdp.click(bp.x, bp.y);
  await sleep(300);
  check(
    'clicking a bank plants an alder and spends a crew action',
    await cdp.eval(`canopy.sim.tile(${bank.x}, ${bank.z}).plants.some(p => p.speciesId === 'speckled_alder') && canopy.sim.actionsLeft === 5`),
  );

  await cdp.key('z', 'KeyZ', 90, 2);
  await sleep(300);
  check('Ctrl+Z undoes the planting', await cdp.eval(`canopy.sim.tile(${bank.x}, ${bank.z}).plants.length === 0 && canopy.sim.actionsLeft === 6`));

  await cdp.eval(`document.querySelector('[data-overlay="temp"]').click()`);
  await sleep(200);
  await cdp.screenshot('campaign-overlay');
  check(
    'temperature overlay shows mesh and legend',
    await cdp.eval(
      `canopy.scene.scene.getObjectByName('analysis-overlay').visible && !document.querySelector('.overlay-legend').classList.contains('hidden')`,
    ),
  );
  await cdp.eval(`document.querySelector('[data-overlay="none"]').click()`);

  await cdp.key(' ', 'Space', 32);
  await sleep(700);
  check('Space advances a day and autosaves', await cdp.eval(`canopy.sim.day === 1 && JSON.parse(localStorage.getItem('canopy.save.v2')).day === 1`));

  await cdp.eval(`(() => {
    const s = canopy.sim; s.reset('sandbox');
    const banks = new Set(); for (const t of s.streamPath) for (const n of s.neighbors(t)) if (n.terrain === 'bank') banks.add(n);
    for (const b of banks) { s.plant(b.x, b.z, 'speckled_alder'); s.plant(b.x, b.z, 'blue_flag_iris'); }
    s.streamPath.forEach((t, i) => i % 3 === 0 && s.placeRiffle(t.x, t.z));
    s.tiles.filter(t => t.terrain === 'meadow').slice(0, 6).forEach(m => s.plant(m.x, m.z, 'common_milkweed'));
    s.advanceDay(20);
  })()`);
  await sleep(2500);
  await cdp.eval(`(() => { const s = canopy.scene; s.camera.position.set(24, 21, 30); s.controls.target.set(0, -0.5, 0); })()`);
  await sleep(1500);
  await cdp.screenshot('sandbox-restored');
  const wildlife = await cdp.eval(`canopy.scene.wildlife.activeCount`);
  check('restored sandbox spawns animated wildlife', wildlife > 0, `${wildlife} creatures`);
  const fps = await waitFor(() => cdp.eval(`canopy.scene.fps`), 5000, 'frame counter');
  check('render loop is running', fps > 0, `${fps} fps`);
  check('no console errors or exceptions', errors.length === 0, errors.slice(0, 3).join(' | '));

  const failed = checks.filter((c) => !c.ok).length;
  console.log(failed ? `\n${failed} check(s) failed.` : `\nAll ${checks.length} checks passed.`);
  cdp.ws.close();
  return failed;
}

main()
  .then((failed) => {
    cleanup();
    process.exit(failed ? 1 : 0);
  })
  .catch((err) => {
    console.error(err);
    cleanup();
    process.exit(1);
  });
