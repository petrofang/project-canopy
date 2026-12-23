// Draws the grown forest from above, with a stem map and size and age histograms for each place, as PNG files.
// Usage: node tests/stands-map.mjs <output dir> [--file=public/data/forest.bin] (needs a build).
import '../art/ts-loader.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cleanup, launch } from './browser.mjs';

const { createValley } = await import('../src/nature/StreamLine.ts');
const { decodeForest } = await import('../src/nature/ForestFile.ts');
const { DRAWN_CROWN } = await import('../src/nature/StandSample.ts');
const { STAND_SPECIES } = await import('../src/nature/StandSpecies.ts');

const out = resolve(process.argv[2] ?? '.');
const file = process.argv.find((a) => a.startsWith('--file='))?.slice(7) ?? 'public/data/forest.bin';
const bytes = readFileSync(file);
const forest = decodeForest(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
const { land } = createValley();

const COLORS = {
  sugar_maple: '#e8852c', american_beech: '#d9b45b', yellow_birch: '#e9d94a', paper_birch: '#f4f1e4', northern_red_oak: '#a8432f', white_oak: '#c98d86',
  american_chestnut: '#8fae3a', american_elm: '#5fc46b', eastern_hemlock: '#1d4d3a', eastern_white_pine: '#3f8f86', red_spruce: '#23402a', balsam_fir: '#3b6b4c',
  black_spruce: '#4a4f6e', tamarack: '#b7c95a', silver_maple: '#b05fc0',
};
const GROUND = {
  stream: '#5c86a3', alder_bank: '#8f9a68', meadow: '#b9b27a', old_field: '#c9bd80', hardwood: '#8c7d5e', rich_cove: '#7f8a55', hemlock_ravine: '#6c6650',
  oak_ridge: '#a08d6b', spruce_fir: '#6b6d58', krummholz: '#8b8d78', alpine: '#b8b6ac', bog: '#a9845a', beaver_pond: '#9aa56b', vernal_pool: '#7d7a5c',
};
const STEP = 4;
const ground = [];
for (let z = -798; z < 800; z += STEP) for (let x = -798; x < 800; x += STEP) ground.push(land.waterAt(x, z) !== null ? '#4f7f9f' : GROUND[land.habitatAt(x, z)]);

const trees = forest.trees.map((t) => {
  const sp = STAND_SPECIES[t.species];
  const r = Math.min(sp.crown[0] + sp.crown[1] * t.dbhCm, 0.35 + t.scale * sp.matureHeight * 0.3);
  return [+t.x.toFixed(1), +t.z.toFixed(1), +r.toFixed(2), t.species, t.dbhCm, t.birthYear, +(t.scale * sp.matureHeight).toFixed(1), t.sprout, t.brokenTop ? 1 : 0, t.releases, +(DRAWN_CROWN[sp.id] * t.scale).toFixed(2)];
});
const data = {
  ground,
  trees,
  snags: forest.snags.map((s) => [s.x, s.z, s.dbhCm]),
  logs: forest.logs.map((l) => [l.x, l.z, l.x + Math.cos(l.angle) * l.length, l.z + Math.sin(l.angle) * l.length, l.dbhCm, l.decay]),
  species: STAND_SPECIES.map((s) => [s.id, COLORS[s.id]]),
  places: land.places.filter((p) => p.id !== 'summit').map((p) => ({ id: p.id, name: p.name, x: p.x, z: p.z, radius: p.radius })),
};

/** Runs in the page: draws one square of the land. */
function drawMap(d, cx, cz, half, scale, trunks) {
  const c = document.createElement('canvas');
  c.width = c.height = half * 2 * scale;
  const g = c.getContext('2d');
  const X = (x) => (x - cx + half) * scale;
  const Z = (z) => (z - cz + half) * scale;
  const n = Math.round(1600 / 4);
  const img = document.createElement('canvas');
  img.width = img.height = n;
  const ig = img.getContext('2d');
  d.ground.forEach((color, k) => {
    ig.fillStyle = color;
    ig.fillRect(k % n, Math.floor(k / n), 1, 1);
  });
  g.drawImage(img, X(-800), Z(-800), 1600 * scale, 1600 * scale);
  g.lineCap = 'round';
  for (const [x1, z1, x2, z2, dbh, decay] of d.logs) {
    g.strokeStyle = `rgba(60,42,28,${0.95 - decay * 0.6})`;
    g.lineWidth = Math.max(1, (dbh / 100) * scale * 1.5);
    g.beginPath();
    g.moveTo(X(x1), Z(z1));
    g.lineTo(X(x2), Z(z2));
    g.stroke();
  }
  // Stem maps show real crowns; the overview shows them as wide as the game draws them.
  for (const [x, z, crown, s, dbh, , , sprout, broken, , drawn] of [...d.trees].sort((a, b) => a[6] - b[6])) {
    const r = trunks ? crown : drawn;
    if (Math.abs(x - cx) > half + 8 || Math.abs(z - cz) > half + 8) continue;
    g.fillStyle = 'rgba(15,20,12,.35)';
    g.beginPath();
    g.arc(X(x) + r * scale * 0.22, Z(z) + r * scale * 0.22, r * scale, 0, 7);
    g.fill();
    g.globalAlpha = trunks ? 0.62 : 0.95;
    g.fillStyle = d.species[s][1];
    g.beginPath();
    g.arc(X(x), Z(z), Math.max(0.7, r * scale), 0, 7);
    g.fill();
    g.globalAlpha = 1;
    if (trunks) {
      g.fillStyle = sprout ? '#b00020' : broken ? '#0033cc' : '#1a120c';
      g.beginPath();
      g.arc(X(x), Z(z), Math.max(1, (dbh / 200) * scale * 1.6), 0, 7);
      g.fill();
    }
  }
  g.strokeStyle = trunks ? '#fff' : 'rgba(255,255,255,.9)';
  for (const [x, z] of d.snags) {
    const w = trunks ? 4 : 1.4;
    g.lineWidth = trunks ? 1.6 : 0.8;
    g.beginPath();
    g.moveTo(X(x) - w, Z(z) - w);
    g.lineTo(X(x) + w, Z(z) + w);
    g.moveTo(X(x) + w, Z(z) - w);
    g.lineTo(X(x) - w, Z(z) + w);
    g.stroke();
  }
  g.font = `600 ${trunks ? 20 : 15}px Segoe UI`;
  g.lineWidth = 3;
  for (const p of d.places) {
    if (trunks) continue;
    g.strokeStyle = 'rgba(0,0,0,.7)';
    g.fillStyle = '#fff';
    g.strokeText(p.id, X(p.x) - 20, Z(p.z));
    g.fillText(p.id, X(p.x) - 20, Z(p.z));
  }
  return c;
}

/** Runs in the page: size and age histograms of the stands within each place. */
function drawCharts(d) {
  const w = 560;
  const h = 190;
  const c = document.createElement('canvas');
  c.width = w * 3;
  c.height = Math.ceil(d.places.length / 1) * h;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  d.places.forEach((p, k) => {
    const R = Math.max(45, Math.min(p.radius, 60));
    const list = d.trees.filter((t) => Math.hypot(t[0] - p.x, t[1] - p.z) < R);
    const top = k * h;
    const bars = (left, title, from, step, count, value) => {
      const stacks = Array.from({ length: count }, () => new Array(d.species.length).fill(0));
      for (const t of list) for (const v of value(t)) {
        const b = Math.floor((v - from) / step);
        if (b >= 0 && b < count) stacks[b][t[3]]++;
      }
      const max = Math.max(1, ...stacks.map((s) => s.reduce((a, b) => a + b, 0)));
      const bw = (w - 60) / count;
      stacks.forEach((s, b) => {
        let y = top + h - 26;
        s.forEach((v, sp) => {
          const bh = (v / max) * (h - 60);
          g.fillStyle = d.species[sp][1];
          g.fillRect(left + 30 + b * bw, y - bh, bw - 1, bh);
          y -= bh;
        });
        if (b % Math.ceil(count / 10) === 0) {
          g.fillStyle = '#333';
          g.font = '11px Segoe UI';
          g.fillText(String(from + b * step), left + 28 + b * bw, top + h - 12);
        }
      });
      g.fillStyle = '#111';
      g.font = '600 13px Segoe UI';
      g.fillText(`${title}  (max ${max})`, left + 30, top + 18);
    };
    bars(0, `${p.id}: ${list.length} stems in ${R} m, dbh cm`, 0, 5, 24, (t) => [t[4]]);
    bars(w, 'birth year (10 cm and over)', 1600, 10, 42, (t) => (t[4] >= 10 ? [t[5]] : []));
    bars(w * 2, 'release year', 1850, 2, 88, (t) => t[9]);
  });
  return c;
}

try {
  mkdirSync(out, { recursive: true });
  const { cdp } = await launch();
  await cdp.send('Page.navigate', { url: 'about:blank' });
  await new Promise((r) => setTimeout(r, 500));
  await cdp.eval(`globalThis.d = ${JSON.stringify(data)}; globalThis.drawMap = ${drawMap}; globalThis.drawCharts = ${drawCharts}; 1`);
  const save = async (name, call) => {
    const url = await cdp.eval(`${call}.toDataURL('image/png')`);
    writeFileSync(join(out, `${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
    console.log(join(out, `${name}.png`));
  };
  await save('map', 'drawMap(d, 0, 0, 800, 1, false)');
  await save('charts', 'drawCharts(d)');
  for (const p of data.places) await save(`stems-${p.id}`, `drawMap(d, ${p.x}, ${p.z}, 100, 5, true)`);
  cdp.ws.close();
} finally {
  cleanup();
}
process.exit(0);
