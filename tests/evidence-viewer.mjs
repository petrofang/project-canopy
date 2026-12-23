// Screenshots every evidence object from about 6 m with a 1.7 m figure for scale.
//   node tests/evidence-viewer.mjs [ids…] [--distance=6] [--orbit=0] [--phase=0.2] [--seed=7] [--up=0] [--suffix=close]
// Pictures go to SMOKE_SCREENSHOTS, or dist-ssr/evidence (git-ignored) by default.
import { mkdirSync } from 'node:fs';
import { build } from 'vite';

process.env.SMOKE_SCREENSHOTS ??= 'dist-ssr/evidence';
mkdirSync(process.env.SMOKE_SCREENSHOTS, { recursive: true });
const { cleanup, launch, sleep, waitFor } = await import('./browser.mjs');

const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const number = (name) => (flag(name) === undefined ? undefined : Number(flag(name)));
const wanted = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const options = { distance: number('distance'), orbit: number('orbit'), phase: number('phase'), seed: number('seed'), lookUp: number('up') };
const suffix = flag('suffix') ? `-${flag('suffix')}` : '';

let failed = false;
try {
  await build({ logLevel: 'error', build: { target: 'es2022', rollupOptions: { input: ['index.html', 'tests/evidence-viewer.html'] } } });
  const { cdp, errors } = await launch();
  const port = process.env.SMOKE_APP_PORT ?? 4174;
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/tests/evidence-viewer.html` });
  await waitFor(() => cdp.eval('!!window.evidence'), 30000, 'evidence viewer');
  const ids = wanted.length ? wanted : await cdp.eval('[...evidence.ids]');
  for (const id of ids) {
    const r = await cdp.eval(`evidence.show(${JSON.stringify(id)}, ${JSON.stringify(options)})`);
    // The first capture after a new scene can catch a half-composited frame.
    await cdp.screenshot(id + suffix);
    await sleep(80);
    await cdp.screenshot(id + suffix);
    console.log(`${id.padEnd(22)} ${String(r.triangles).padStart(5)} tris  ${r.meshes} meshes  ${r.ms.toFixed(0)} ms`);
  }
  if (errors.length) {
    failed = true;
    console.error([...new Set(errors)].join('\n'));
  }
} catch (err) {
  failed = true;
  console.error(err);
} finally {
  cleanup();
}
process.exit(failed ? 1 : 0);
