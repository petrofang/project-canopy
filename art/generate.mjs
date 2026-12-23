// Paints every texture and leaves raw pixels in art/.cache; encode.py turns them into webp files.
//   node art/generate.mjs [name ...]      paint everything, or only the named textures
//   python art/encode.py [name ...]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { finish } from './lib.mjs';
import { paintTracks } from './tracks.mjs';

const CACHE = join(import.meta.dirname, '.cache');

async function jobs() {
  const { BARKS, MOSS } = await import('./bark.mjs');
  const list = {};
  for (const [id, d] of Object.entries(BARKS)) list[id] = { kind: 'bark', w: 512, h: 1024, ss: 2, def: d };
  list.moss_base = { kind: 'bark', w: 512, h: 512, ss: 2, def: MOSS };
  const optional = (file) => (existsSync(join(import.meta.dirname, file)) ? import(`./${file}`) : null);
  const ground = await optional('ground.mjs');
  if (ground) for (const [id, d] of Object.entries(ground.GROUNDS)) list[id] = { kind: 'ground', w: 1024, h: 1024, ss: d.ss ?? 2, def: d };
  const decals = await optional('decals.mjs');
  if (decals) list.atlas = { kind: 'decals', w: 1024, h: 1024, ss: 2, def: decals.ATLAS };
  list.tracks = { stamps: true };
  return list;
}

if (isMainThread) {
  mkdirSync(CACHE, { recursive: true });
  const all = Object.keys(await jobs());
  const asked = process.argv.slice(2);
  const names = asked.length ? all.filter((n) => asked.includes(n)) : all;
  const queue = [...names];
  const workers = Math.min(names.length, Math.max(1, availableParallelism() - 2), 8);
  await Promise.all(Array.from({ length: workers }, () => new Promise((resolve, reject) => {
    const w = new Worker(fileURLToPath(import.meta.url));
    const next = () => (queue.length ? w.postMessage(queue.shift()) : (w.terminate(), resolve()));
    w.on('message', (text) => {
      console.log(text);
      next();
    });
    w.on('error', reject);
    next();
  })));
} else {
  const list = await jobs();
  parentPort.on('message', (name) => {
    const start = performance.now();
    if (list[name].stamps) {
      paintTracks(CACHE);
      parentPort.postMessage(`tracks               ${((performance.now() - start) / 1000).toFixed(1)} s`);
      return;
    }
    const { kind, w, h, ss, def } = list[name];
    let surf = def.make(w * ss, h * ss);
    for (let k = ss; k > 1; k /= 2) surf = surf.half();
    const out = finish(surf, def.finish);
    writeFileSync(join(CACHE, `${name}.rgb`), out.rgb);
    writeFileSync(join(CACHE, `${name}.detail`), out.detail);
    writeFileSync(join(CACHE, `${name}.height`), out.height);
    writeFileSync(join(CACHE, `${name}.json`), JSON.stringify({ kind, w, h, alpha: !!surf.A, mean: out.mean, range: out.range, encode: def.encode ?? {} }));
    parentPort.postMessage(`${name.padEnd(20)} ${w}x${h}  albedo ${out.mean.toFixed(3)}  relief ${out.range.toFixed(1)} mm  ${((performance.now() - start) / 1000).toFixed(1)} s`);
  });
}
