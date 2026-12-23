// Makes the pictures of everything carried, from the models in src/world/held and art/pack, and puts them in src/ui/pack/art.
//   node art/pack/bake.mjs [name ...]            remake all of them, or only those named (fifteen minutes or so for the set)
//   node art/pack/bake.mjs --draft=<dir> [name]  quick rough PNGs somewhere else, to look at
//   node art/pack/bake.mjs --sheet=<file.png>    photograph the finished set as the game shows it, at 160, 64 and 40 px
//   node art/pack/bake.mjs --hands=<dir> [kind ...]  photograph what the hand holds, e.g. net or seed:paper_birch
// Needs Edge or Chrome, as tests/browser.mjs does; the same SMOKE_ variables choose the browser and ports.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';

const ROOT = resolve(import.meta.dirname, '../..');
const OUT = join(ROOT, 'src/ui/pack/art');
const APP = Number(process.env.SMOKE_APP_PORT ?? 4174);
const CDP = Number(process.env.SMOKE_CDP_PORT ?? 9333);
const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const asked = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const draft = flag('draft');
const sheet = flag('sheet');
const hands = flag('hands');

const BROWSER = [
  process.env.SMOKE_BROWSER,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => p && existsSync(p));

const server = await createServer({
  root: ROOT, configFile: join(ROOT, 'vite.config.ts'), logLevel: 'error', cacheDir: join(ROOT, 'art/.cache/vite'),
  server: { port: APP, strictPort: true, host: '127.0.0.1', hmr: false, watch: null, fs: { strict: false } },
  optimizeDeps: { entries: ['art/pack/studio.html', 'art/pack/sheet.html', 'art/pack/hands.html'] },
});
await server.listen();
const profile = mkdtempSync(join(tmpdir(), 'canopy-bake-'));
const browser = spawn(BROWSER, ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--enable-unsafe-webgpu', '--window-size=1600,1000', 'about:blank'], { stdio: 'ignore' });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 60000) {
  for (const start = Date.now(); Date.now() - start < ms; await wait(200)) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {}
  }
  throw new Error(`No ${what}`);
}

async function open(url) {
  const target = await until(async () => (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page'), 'browser');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let id = 0;
  const waiting = new Map();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id) waiting.get(m.id)?.(m);
    else if (m.method === 'Runtime.exceptionThrown') console.error(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') console.error(m.params.args.map((a) => a.value ?? a.description).join(' '));
  });
  const send = (method, params = {}) => new Promise((r) => {
    waiting.set(++id, r);
    ws.send(JSON.stringify({ id, method, params }));
  });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${APP}/${url}` });
  const evaluate = async (expression) => {
    const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  return { send, evaluate, close: () => ws.close() };
}

try {
  if (sheet) {
    const page = await open('art/pack/sheet.html');
    const { w, h } = await until(() => page.evaluate('window.ready'), 'contact sheet');
    const ratio = Number(flag('dpr') ?? 1);
    await page.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: ratio, mobile: false });
    await wait(1200);
    const { result } = await page.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(sheet, Buffer.from(result.data, 'base64'));
    console.log(`${sheet}  ${w} x ${h}`);
    page.close();
  } else if (hands) {
    mkdirSync(hands, { recursive: true });
    const page = await open('art/pack/hands.html');
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 675, deviceScaleFactor: 1, mobile: false });
    await until(() => page.evaluate('window.ready'), 'hands');
    const kinds = ['net', 'corer', 'borer', 'loupe', 'tape', 'ear', 'tracks', 'cobble', 'seed:sugar_maple', 'amend:crushed_limestone', 'clear'];
    for (const what of asked.length ? asked : kinds) {
      const triangles = await page.evaluate(`show(${JSON.stringify(what.split(':')[0])}, ${JSON.stringify(what)})`);
      await wait(250);
      const { result } = await page.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(hands, `${what.replace(':', '_')}.png`), Buffer.from(result.data, 'base64'));
      console.log(`${what.padEnd(28)} ${triangles} triangles`);
    }
    page.close();
  } else {
    const page = await open('art/pack/studio.html');
    await until(() => page.evaluate('!!window.studio'), 'studio');
    const names = (await page.evaluate('studio.names')).filter((n) => !asked.length || asked.some((a) => n === a || (a.endsWith('*') && n.startsWith(a.slice(0, -1)))));
    const workers = Math.max(1, Math.min(14, availableParallelism() - 6));
    const how = draft
      ? { size: 400, spp: Number(flag('spp') ?? 42), workers, type: 'image/png', sizes: [{ size: 400, quality: 1, sharpen: 0 }] }
      : { size: 640, spp: Number(flag('spp') ?? 140), workers, sizes: [{ size: 320, quality: 0.84, sharpen: 0.22 }, { size: 96, quality: 0.86, sharpen: 0.42 }] };
    mkdirSync(draft ?? OUT, { recursive: true });
    let total = 0;
    for (const n of names) {
      const { images, triangles, ms } = await page.evaluate(`studio.shoot(${JSON.stringify(n)}, ${JSON.stringify(how)})`);
      const sizes = images.map((data, i) => {
        const bytes = Buffer.from(data, 'base64');
        writeFileSync(draft ? join(draft, `${n}.png`) : join(OUT, `${n}${i ? '.small' : ''}.webp`), bytes);
        total += bytes.length;
        return `${(bytes.length / 1024).toFixed(1)} KB`;
      });
      console.log(`${n.padEnd(28)} ${String(triangles).padStart(7)} triangles  ${(ms / 1000).toFixed(1).padStart(5)} s  ${sizes.join(' + ')}`);
    }
    console.log(`total ${(total / 1024).toFixed(0)} KB`);
    page.close();
  }
} finally {
  browser.kill();
  await server.close();
  await wait(400);
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {}
}
process.exit(0);
