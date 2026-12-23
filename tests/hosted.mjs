// Checks a build as a web host serves it: from inside a folder, where a wrong address is a plain 404, and in a browser
// without WebGPU as well as with it. Needs a build. Usage: node tests/hosted.mjs [address of a published copy]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { cleanup, connect, launch, sleep, waitFor } from './browser.mjs';

const FOLDER = '/project-canopy/';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? ` — ${detail}` : ''}`);
};

const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  try {
    if (!path.startsWith(FOLDER)) throw new Error('outside');
    const file = normalize(path.slice(FOLDER.length)) === '.' ? 'index.html' : normalize(path.slice(FOLDER.length));
    const body = await readFile(join('dist', file));
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});

async function visit(url, name, before) {
  const cdp = await connect('about:blank');
  const missing = [], errors = [];
  let bytes = 0;
  cdp.on((m) => {
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) missing.push(`${m.params.response.status} ${m.params.response.url}`);
    if (m.method === 'Network.loadingFinished') bytes += m.params.encodedDataLength;
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && /error|warning/.test(m.params.type)) errors.push(m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300));
  });
  await cdp.send('Network.enable');
  if (before) await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: before });
  await cdp.send('Page.bringToFront');
  await cdp.send('Page.navigate', { url });
  const note = () => cdp.eval(`document.querySelector('.loading-note')?.textContent ?? ''`);
  await waitFor(async () => /ready|could not/.test(await note()), 180000, `${name}: the 3D renderer`).catch((e) => check(String(e), false));
  await cdp.screenshot(`hosted-${name}-title`);
  if (name === 'broken') return check('a browser that cannot draw it is told so', /could not/.test(await note()));
  check(`${name}: starts`, /ready/.test(await note()), await note());
  await cdp.eval(`document.querySelector('[data-choice="sandbox"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud && canopy.scene.fps > 0`), 120000, `${name}: the valley`);
  await cdp.eval(`canopy.hud.hidePause()`);
  await sleep(6000);
  await cdp.screenshot(`hosted-${name}-valley`);
  await cdp.press('KeyM');
  await sleep(3500);
  await cdp.screenshot(`hosted-${name}-map`);
  await cdp.press('KeyM');
  const fonts = await cdp.eval(`[...document.fonts].filter((f) => f.status !== 'loaded').map((f) => f.family + ' ' + f.style + ' ' + f.weight + ' ' + f.status).join(', ')`);
  check(`${name}: no typeface failed`, !/error/.test(fonts), fonts);
  check(`${name}: nothing missing`, missing.length === 0, missing.slice(0, 5).join(', '));
  // Three.js says so whenever it falls back, which is what is being tried. The other is Edge talking to itself.
  const odd = errors.filter((e) => !/WebGPU is not available, running under WebGL2|MCP functionality disabled/.test(e));
  check(`${name}: nothing complains`, odd.length === 0, [...new Set(odd)].slice(0, 5).join(' | '));
  console.log(`    ${(bytes / 1e6).toFixed(1)} MB fetched, ${await cdp.eval('canopy.scene.backend')}`);
  cdp.ws.close();
}

async function main() {
  await launch();
  let url = process.argv[2];
  if (!url) {
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    url = `http://127.0.0.1:${server.address().port}${FOLDER}`;
  }
  await visit(url, 'webgpu');
  const hideGpu = `Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined });`;
  await visit(url, 'webgl', hideGpu);
  await visit(url, 'broken', `${hideGpu} HTMLCanvasElement.prototype.getContext = () => null;`);
}

main()
  .catch((e) => check(String(e), false))
  .finally(() => {
    server.close();
    cleanup();
    console.log(failed ? `${failed} failed.` : 'All good.');
    process.exit(failed ? 1 : 0);
  });