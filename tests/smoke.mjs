// Zero-dependency browser smoke test: builds are served by `vite preview`, then headless Edge/Chrome
// is driven over the Chrome DevTools Protocol (localhost only). Fails on any console error.
// Set SMOKE_SCREENSHOTS=<existing dir> to save PNGs of key views.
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

const KEYS = {
  KeyW: ['w', 87], KeyE: ['e', 69], KeyO: ['o', 79], KeyR: ['r', 82], KeyZ: ['z', 90],
  Digit2: ['2', 50], Digit4: ['4', 52], Tab: ['Tab', 9], Escape: ['Escape', 27],
};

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

const checks = [];
function check(name, ok, detail = '') {
  checks.push({ name, ok });
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? ` — ${detail}` : ''}`);
}

/** Stands the player on the bank beside a stream reach and aims at a point. */
const standBeside = (reach, side, aim) => `(() => {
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
      '--autoplay-policy=no-user-gesture-required',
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
  await waitFor(() => cdp.eval(`!!document.querySelector('[data-choice="expedition"]')`), 15000, 'title screen');
  check('title screen renders before the 3D chunk', true);
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 60000, '3D renderer');
  await cdp.screenshot('title');
  await cdp.eval(`document.querySelector('[data-choice="expedition"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 20000, 'HUD');
  const backend = await cdp.eval(`canopy.scene.backend`);
  check('expedition starts with objectives, no crew or budget limits', await cdp.eval(`canopy.sim.mode === 'expedition' && canopy.sim.objectives.length === 7 && !canopy.sim.flags.crew && !canopy.sim.flags.economy`), `renderer ${backend}`);
  check('first-person tutorial opens', await cdp.eval(`!document.querySelector('.tutorial').classList.contains('hidden')`));
  await cdp.eval(`canopy.hud.hidePause()`);
  await sleep(1500);
  await cdp.screenshot('fp-camp-dawn');

  // The first frames build shadow pipelines and the sky environment; wait for the loop to run.
  await waitFor(() => cdp.eval(`canopy.scene.fps > 0`), 60000, 'first frames');
  const start = await cdp.eval(`({ x: canopy.scene.player.position.x, z: canopy.scene.player.position.z })`);
  await cdp.keyDown('KeyW');
  await sleep(1200);
  await cdp.keyUp('KeyW');
  const walked = await cdp.eval(`Math.hypot(canopy.scene.player.position.x - ${start.x}, canopy.scene.player.position.z - ${start.z})`);
  check('W walks the player across the terrain', walked > 1.5, `${walked.toFixed(1)} m`);

  await cdp.eval(standBeside(10, 1, 0.3));
  await cdp.press('Digit2');
  await sleep(300);
  const netPrompt = await cdp.eval(`canopy.hud.action()`);
  await cdp.press('KeyE');
  await sleep(600);
  check('kick-net aimed at water opens the microscope', await cdp.eval(`canopy.hud.microscopeOpen()`), netPrompt ?? 'no prompt');
  await cdp.screenshot('fp-microscope');
  await cdp.eval(`canopy.hud.closeMicroscope(); canopy.hud.hidePause()`);

  await cdp.eval(standBeside(10, 1, 3.4));
  await cdp.press('Digit4');
  await sleep(300);
  const plantPrompt = await cdp.eval(`canopy.hud.action()`);
  const tileKey = await cdp.eval(`(() => { const t = canopy.scene.pickGround()?.tile; return t ? [t.x, t.z] : null; })()`);
  await cdp.press('KeyE');
  await sleep(400);
  const planted = tileKey && (await cdp.eval(`canopy.sim.tile(${tileKey[0]}, ${tileKey[1]}).plants.some(p => p.speciesId === 'speckled_alder')`));
  check('E plants an alder where the player aims', !!planted, plantPrompt ?? 'no prompt');
  await cdp.press('KeyZ', 2);
  await sleep(300);
  check('Ctrl+Z undoes the planting', tileKey && (await cdp.eval(`canopy.sim.tile(${tileKey[0]}, ${tileKey[1]}).plants.length === 0`)));

  await cdp.press('Tab');
  await sleep(400);
  check('Tab opens the field journal', await cdp.eval(`canopy.hud.journalOpen()`));
  await cdp.eval(`canopy.hud.journal('map')`);
  await sleep(300);
  await cdp.screenshot('fp-journal-map');
  await cdp.eval(`canopy.hud.closeJournal(); canopy.hud.hidePause()`);

  await cdp.press('KeyO');
  await sleep(300);
  check('O toggles the survey lens overlay', await cdp.eval(`canopy.scene.scene.getObjectByName('analysis-overlay').visible`));
  for (let i = 0; i < 5; i++) await cdp.press('KeyO');

  const day = await cdp.eval(`canopy.sim.day`);
  await cdp.eval(`(() => { const c = canopy.scene.landscape.camp; canopy.scene.player.teleport(c.x + 1.5, c.z + 2.5); })()`);
  await cdp.press('KeyR');
  await sleep(2600);
  check('R by the campfire sleeps until dawn', await cdp.eval(`canopy.sim.day === ${day + 1} && canopy.scene.atmosphere.phase > 0.25 && canopy.scene.atmosphere.phase < 0.3`));

  // Restore the reach and let it mature, then tour it.
  await cdp.eval(`(() => {
    const s = canopy.sim; s.reset('sandbox');
    const banks = new Set(); for (const t of s.streamPath) for (const n of s.neighbors(t)) if (n.terrain === 'bank') banks.add(n);
    for (const b of banks) { s.plant(b.x, b.z, 'speckled_alder'); s.plant(b.x, b.z, 'blue_flag_iris'); }
    s.streamPath.forEach((t, i) => i % 3 === 0 && s.placeRiffle(t.x, t.z));
    s.tiles.filter(t => t.terrain === 'meadow').slice(0, 12).forEach(m => s.plant(m.x, m.z, 'common_milkweed'));
    // A streamside grove of native trees on soil prepared to suit them.
    const grove = ['eastern_hemlock', 'sugar_maple', 'american_elm', 'american_beech', 'paper_birch', 'northern_red_oak'];
    [...banks].filter(b => b.plants.length < 3).slice(0, grove.length).forEach((b, i) => { b.soil.ph = 5.6; b.soil.moisture = 0.62; s.plant(b.x, b.z, grove[i]); });
    s.advanceDay(22);
  })()`);
  await sleep(3000);
  await cdp.eval(`canopy.scene.trees.flush()`);
  const grown = await cdp.eval(`canopy.scene.trees.individuals.map(t => [t.id, t.height])`);
  const tallest = {};
  for (const [id, h] of grown) tallest[id] = Math.max(tallest[id] ?? 0, h);
  check('planted native trees grow from saplings', grown.length >= 4 && grown.every(([, h]) => h > 3), Object.entries(tallest).map(([id, h]) => `${id} ${h.toFixed(1)} m`).join(', '));
  const census = await cdp.eval(`canopy.scene.landscape.forest.census()`);
  check('surrounding forest is zoned into native species', Object.values(census).filter((n) => n > 20).length >= 8, JSON.stringify(census));
  await cdp.eval(`(() => { const t = canopy.scene.trees.individuals.find((t) => t.id === 'sugar_maple') ?? canopy.scene.trees.individuals[0]; canopy.scene.player.teleport(t.x + 3, t.z + 3); canopy.hud.journal('trees'); document.querySelector('[data-tree="sugar_maple"]').click(); })()`);
  await sleep(400);
  check('journal Trees page shows the species guide', await cdp.eval(`document.querySelector('.tree-name')?.textContent.includes('Sugar Maple') && document.querySelectorAll('.tree-tabs button').length === 10`));
  if (process.env.SMOKE_SCREENSHOTS) await cdp.screenshot('fp-journal-trees');
  await cdp.eval(`canopy.hud.closeJournal()`);
  const wildlife = await cdp.eval(`canopy.scene.wildlife.activeCount`);
  check('restored reach spawns animated wildlife', wildlife > 0, `${wildlife} creatures`);
  const fps = await waitFor(() => cdp.eval(`canopy.scene.fps`), 5000, 'frame counter');
  check('render loop is running', fps > 0, `${fps} fps`);
  if (process.env.SMOKE_PERF) {
    const probe = async (label, setup) => {
      await cdp.eval(setup);
      await sleep(3500);
      console.log('PERF', label, await cdp.eval(`canopy.scene.fps`));
    };
    await probe('baseline', `canopy.scene.player.teleport(0, 0); canopy.scene.player.lookAt(120, 10, 0)`);
    await probe('forest all far', `canopy.scene.landscape.forest.lodDistance = 1; canopy.scene.landscape.updateLod(canopy.scene.camera.position)`);
    await probe('forest hidden', `canopy.scene.landscape.forest.group.visible = false`);
    await probe('planted hidden', `canopy.scene.trees.group.visible = false`);
    await probe('all restored', `canopy.scene.landscape.forest.group.visible = true; canopy.scene.trees.group.visible = true; canopy.scene.landscape.forest.lodDistance = 170; canopy.scene.landscape.updateLod(canopy.scene.camera.position)`);
    await probe('no shadows', `canopy.scene.renderer.shadowMap.enabled = false`);
    console.log('PERF frame', await cdp.eval(`new Promise((done) => {
      const sm = canopy.scene; const orig = sm.frame.bind(sm); const times = []; let last = performance.now(); const gaps = [];
      sm.frame = () => { const t = performance.now(); gaps.push(t - last); last = t; orig(); times.push(performance.now() - t); };
      setTimeout(() => { sm.frame = orig; const avg = (a) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1); done('js ' + avg(times) + ' ms / interval ' + avg(gaps) + ' ms over ' + times.length); }, 3000);
    })`));
  }

  if (process.env.SMOKE_SCREENSHOTS) {
    const shot = async (name, preset, setup) => {
      await cdp.eval(`canopy.scene.setTimeOfDay('${preset}'); ${setup}`);
      await sleep(2200);
      await cdp.screenshot(name);
    };
    await shot('fp-stream-dusk', 'dusk', standBeside(9, 1, 0.6));
    await shot('fp-riffle-noon', 'noon', standBeside(12, -1, 0.2));
    await shot('fp-valley-dawn', 'dawn', `(() => { const p = canopy.scene.player; p.teleport(-20, -60); p.lookAt(0, -2, 40); })()`);
    await shot('fp-camp-night', 'night', `(() => { const c = canopy.scene.landscape.camp; const p = canopy.scene.player; p.teleport(c.x + 1.5, c.z + 3.5); p.lookAt(c.x, c.y + 0.4, c.z); })()`);
    await shot('fp-falls', 'noon', `(() => { const t = canopy.scene.terrain; const z = -150; const x = t.axisX(z) + 5; const p = canopy.scene.player; p.teleport(x, -100); p.lookAt(t.axisX(z), t.waterLevelAt(z) + 3, z); })()`);
    const grove = `(() => { const all = canopy.scene.trees.individuals; const t = all.find((t) => t.id === 'sugar_maple') ?? all[0]; const p = canopy.scene.player; p.teleport(t.x + 14, t.z + 10); p.lookAt(t.x, canopy.scene.terrain.heightAt(t.x, t.z) + 6, t.z); })()`;
    await shot('fp-grove-noon', 'noon', grove);
    const forestView = (id) => `(() => {
      const b = canopy.scene.landscape.forest.batches.find((b) => b.id === '${id}');
      const t = b.trees.filter((t) => Math.abs(t.x) > 108 && Math.abs(t.x) < 150 && Math.abs(t.z) < 130).sort((a, c) => Math.abs(a.x) - Math.abs(c.x))[0];
      const p = canopy.scene.player; const s = Math.sign(t.x);
      p.teleport(t.x - s * 15, t.z + 7); p.lookAt(t.x, canopy.scene.terrain.heightAt(t.x, t.z) + 7, t.z);
    })()`;
    await shot('fp-forest-maple', 'noon', forestView('sugar_maple'));
    await shot('fp-forest-hemlock', 'dusk', forestView('eastern_hemlock'));
    await cdp.eval(`canopy.sim.day = 36`);
    await shot('fp-grove-autumn', 'noon', grove);
    await shot('fp-forest-maple-autumn', 'noon', forestView('sugar_maple'));
    await shot('fp-valley-autumn', 'dawn', `(() => { const p = canopy.scene.player; p.teleport(-20, -60); p.lookAt(0, -2, 40); })()`);
    await cdp.eval(`canopy.sim.day = 52`);
    await shot('fp-valley-winter', 'noon', `(() => { const p = canopy.scene.player; p.teleport(-20, -60); p.lookAt(0, -2, 40); })()`);
  }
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
