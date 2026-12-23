// Draws labelled spectrograms of every synthesised voice into contact sheets, to be checked by eye against
// published sonograms. Usage: node tests/sound-sheet.mjs [--only=veery,moose] [--kinds=engine,calls,cues,distance,ambience]
// [--out=dir] [--no-build]. Sheets go to dist/sound-sheets unless told otherwise.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import { cleanup, launch, waitFor } from './browser.mjs';

const flag = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const only = flag('only', '').split(',').filter(Boolean);
const kinds = flag('kinds', only.length ? 'calls' : 'engine,calls,cues,distance,ambience').split(',');
const out = resolve(flag('out', 'dist/sound-sheets'));
const PER_SHEET = 6;

async function main() {
  if (!process.argv.includes('--no-build')) {
    await build({ logLevel: 'error', build: { emptyOutDir: false, rollupOptions: { input: ['index.html', 'tests/sound-sheet.html'] } } });
  }
  mkdirSync(out, { recursive: true });
  const { cdp, errors } = await launch();
  const origin = await waitFor(() => cdp.eval(`location.protocol.startsWith('http') && location.origin`), 20000, 'the app page');
  await cdp.send('Page.navigate', { url: `${origin}/tests/sound-sheet.html` });
  await waitFor(() => cdp.eval(`!!window.sheets`), 30000, 'the sheet page').catch((err) => { throw new Error(`${err.message} ${errors.join(' ')}`); });
  errors.length = 0;
  const sheet = async (name, kind, ids = []) => {
    const { png, levels } = await cdp.eval(`sheets.draw(${JSON.stringify(kind)}, ${JSON.stringify(ids)})`);
    writeFileSync(join(out, `${name}.png`), Buffer.from(png, 'base64'));
    console.log(join(out, `${name}.png`));
    for (const l of levels) console.log(`  ${l.title.padEnd(38)} ${String(l.seconds).padStart(6)} s  peak ${l.peak}  loud ${l.loudDb} dB`);
  };
  for (const kind of kinds) {
    if (kind === 'engine') {
      const r = await cdp.eval('sheets.engineCheck()');
      console.log('live engine', r);
      if (r.together > 7 || r.afterStop || r.afterEnd) throw new Error('Calls were not limited or released');
      continue;
    }
    if (kind !== 'calls') {
      await sheet(kind, kind);
      continue;
    }
    const ids = only.length ? only : await cdp.eval('sheets.ids');
    for (let i = 0; i < ids.length; i += PER_SHEET) await sheet(`calls-${i / PER_SHEET + 1}`, 'calls', ids.slice(i, i + PER_SHEET));
  }
  if (errors.length) throw new Error(`Page errors: ${errors.slice(0, 5).join('\n')}`);
  cdp.ws.close();
}

let failed = 0;
main()
  .catch((err) => {
    failed = 1;
    console.error(err);
  })
  .finally(() => {
    cleanup();
    process.exit(failed);
  });
