// Takes pictures of every tree species with tests/trees-viewer.html, for judging them by eye.
// Needs a build in dist (npm run build). Usage:
//   SMOKE_SCREENSHOTS=<existing dir> node tests/trees-viewer.mjs [set ...]
// Sets: sheets, near, forest, autumn, winter, tiers, close, trunks, light, measure, stats (default: all).
import { build } from 'vite';
import { cleanup, launch, sleep, waitFor } from './browser.mjs';

const only = process.argv.slice(2);
const wants = (name) => !only.length || only.includes(name);

async function main() {
  await build({ logLevel: 'error', build: { outDir: 'dist', emptyOutDir: false, rollupOptions: { input: 'tests/trees-viewer.html' } } });
  const { cdp, errors } = await launch();
  const port = process.env.SMOKE_APP_PORT ?? 4174;
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/tests/trees-viewer.html` });
  await waitFor(() => cdp.eval(`!!window.viewer?.ready`), 90000, 'tree viewer');
  errors.length = 0;
  const species = await cdp.eval(`viewer.species`);
  console.log(`materials and textures built in ${(await cdp.eval('viewer.buildMs')).toFixed(0)} ms`);
  const shot = async (name, s) => {
    await cdp.eval(`viewer.show(${JSON.stringify(s)})`);
    await cdp.screenshot(name);
  };
  // The first frame can be caught before the canvas has settled to the window size.
  await cdp.eval(`viewer.show({ items: [], eye: [0, 2, 9], look: [0, 2, 0] })`);
  await sleep(800);
  if (wants('stats')) console.table(await cdp.eval(`viewer.stats()`));

  if (wants('measure')) {
    const rows = {};
    for (const s of species) {
      const m = await cdp.eval(`viewer.measure('${s.id}', 200, 0.4)`);
      const w = s.type === 'conifer' ? null : await cdp.eval(`viewer.measure('${s.id}', 200, 0.85)`);
      rows[s.id] = Object.fromEntries(Object.entries(m).map(([t, v]) => [t, `${v.cover} ${v.rgb}`]));
      if (w) for (const t of ['mid', 'far', 'puff']) rows[s.id][`bare ${t}`] = `${w[t].cover} ${w[t].rgb}`;
    }
    console.table(rows);
  }

  const groups = [];
  for (let i = 0; i < species.length; i += 4) groups.push(species.slice(i, i + 4));
  const row = (g, over = {}) => {
    const gap = 24;
    return g.map((s, i) => ({ id: s.id, x: (i - (g.length - 1) / 2) * gap, label: s.id, ...over }));
  };
  const wide = { eye: [0, 5, 84], look: [0, 14, 0], fov: 34, human: [-24, 4] };
  for (const [k, g] of groups.entries()) {
    if (wants('near')) await shot(`near-${k}`, { ...wide, items: row(g) });
    if (wants('forest')) await shot(`forest-${k}`, { ...wide, items: row(g, { forest: true }) });
    if (wants('autumn')) await shot(`autumn-${k}`, { ...wide, items: row(g), year: 0.62 });
    if (wants('winter')) await shot(`winter-${k}`, { ...wide, items: row(g), year: 0.85 });
    if (wants('tiers')) {
      const items = g.flatMap((s, i) => ['near', 'mid', 'far', 'puff'].map((tier, j) => ({ id: s.id, tier, x: (i * 4 + j - 7.5) * 13, forest: true, label: tier === 'near' ? s.id : tier })));
      await shot(`tiers-${k}`, { items, eye: [0, 16, 330], look: [0, 13, 0], fov: 21 });
      await shot(`tiers-winter-${k}`, { items, eye: [0, 16, 330], look: [0, 13, 0], fov: 21, year: 0.85 });
    }
  }
  if (wants('close')) {
    for (const s of species) {
      const w = s.width / 2;
      await shot(`close-${s.id}`, { items: [{ id: s.id, x: 0 }], eye: [w * 0.55 + 2.5, 1.7, w * 0.75 + 3], look: [0, s.height * 0.27 + 1, 0], fov: 68, human: [1.6, 1.4] });
    }
  }
  if (wants('trunks')) {
    for (const id of ['northern_red_oak', 'white_oak']) {
      for (const [k, forest] of [[0, false], [1, true]]) {
        // Two metres from the bark, at eye level: first level, then looking up the bole.
        const item = { id, x: 0, forest, seed: 11 + k };
        await shot(`trunk-${id}-${k ? 'forest' : 'open'}`, { items: [item], eye: [0.9, 1.7, 2.3], look: [0, 1.9, 0], fov: 68, canopy: 0.4 });
        await shot(`trunk-${id}-${k ? 'forest' : 'open'}-up`, { items: [item], eye: [0.9, 1.7, 2.3], look: [0, 5.2, 0], fov: 68, canopy: 0.4 });
      }
    }
  }
  if (wants('light')) {
    const stand = [];
    const ids = ['sugar_maple', 'eastern_hemlock', 'american_beech', 'yellow_birch', 'eastern_white_pine', 'northern_red_oak', 'red_spruce', 'paper_birch'];
    for (let i = 0; i < 46; i++) {
      const a = i * 2.4;
      const r = 5 + Math.sqrt(i) * 6.4;
      stand.push({ id: ids[(i * 5) % ids.length], forest: true, seed: i, x: Math.cos(a) * r, z: Math.sin(a) * r - 18, tier: r > 40 ? 'mid' : 'near' });
    }
    for (const [name, time, year] of [['noon', 'noon', 0.4], ['dawn', 'dawn', 0.4], ['dusk', 'dusk', 0.4], ['autumn', 'noon', 0.61], ['winter', 'noon', 0.85]]) {
      await shot(`stand-${name}`, { items: stand, eye: [2, 1.7, 14], look: [0, 6.5, -10], fov: 68, time, year, human: [1, 6], canopy: year > 0.7 ? 0.2 : 0.75 });
    }
    await shot('stand-up', { items: stand, eye: [2, 1.7, -8], look: [4, 14, -16], fov: 68, canopy: 0.75 });
  }
  if (wants('sheets')) {
    for (let i = 0; i < species.length; i += 6) {
      const g = species.slice(i, i + 6);
      const cover = await cdp.eval(`viewer.sheets(${JSON.stringify(g.map((s) => s.leaf))}, ${JSON.stringify(g.map((s) => s.spray))})`);
      console.log(g.map((s, k) => `${s.leaf} ${(cover[k] * 100).toFixed(0)}%`).join('  '));
      await sleep(100);
      await cdp.screenshot(`sheets-${i / 6}`);
    }
  }
  if (errors.length) console.log(`console errors:\n${[...new Set(errors)].slice(0, 6).join('\n')}`);
  cdp.ws.close();
  return errors.length;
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
