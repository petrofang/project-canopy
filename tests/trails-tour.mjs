// Photographs the trails on the land: tread, signs, blazes, cairns, bridge, stepping stones and bog bridges, then
// the paper map as the game opens it. Usage: node tests/trails-tour.mjs [--only=bridge,sign] [--day=20] [--light=noon]
// Needs a build. Pictures go to SMOKE_SCREENSHOTS, or dist-ssr/trails (git-ignored) by default.
import { mkdirSync } from 'node:fs';

process.env.SMOKE_SCREENSHOTS ??= 'dist-ssr/trails';
mkdirSync(process.env.SMOKE_SCREENSHOTS, { recursive: true });
const { cleanup, launch, sleep, waitFor } = await import('./browser.mjs');

const flag = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const only = flag('only', '').split(',').filter(Boolean);

/** Stands at a point and looks at another, `up` metres above the ground there. */
const stand = (body) => `(() => { const s = canopy.scene, n = s.trails.network, h = (x, z) => s.terrain.heightAt(x, z);
  const go = (x, z, tx, tz, up) => { s.player.teleport(x, z); s.player.lookAt(tx, h(tx, tz) + up, tz); s.player.update(0); };
  const face = (sign, back, side = 0) => { const r = sign.faces * Math.PI / 180, x = sign.x + Math.sin(r) * back + Math.cos(r) * side, z = sign.z - Math.cos(r) * back + Math.sin(r) * side; go(x, z, sign.x, sign.z, 1.5); };
  const along = (id, share, look = 5) => { const t = n.trails.find((q) => q.id.includes(id)), i = Math.floor(t.points.length * share), a = t.points[i], b = t.points[Math.min(t.points.length - 1, i + look)]; go(a.x, a.z, b.x, b.z, 0.5); };
  ${body} })()`;

const SHOTS = {
  station: `face(n.signs.find((q) => q.node === 'station'), 3.2, 0.6)`,
  sign: `face(n.signs.find((q) => q.node === 'fork-1'), 2.6)`,
  bridge: `const c = n.crossings.find((q) => q.kind === 'bridge'); go(c.a.x + 3.2, c.a.z + 4.6, (c.a.x + c.b.x) / 2, (c.a.z + c.b.z) / 2, 0.8)`,
  'on-bridge': `const c = n.crossings.find((q) => q.kind === 'bridge'); go(c.a.x + (c.a.x - c.b.x) * 0.1, c.a.z, c.b.x, c.b.z, 0.2)`,
  stones: `const c = n.crossings.find((q) => q.kind === 'stones'); go(c.a.x + (c.a.x - c.b.x) * 0.45, c.a.z + (c.a.z - c.b.z) * 0.45, (c.a.x + c.b.x) / 2, (c.a.z + c.b.z) / 2, 0.4)`,
  path: `along('sugarbush-station', 0.35)`,
  road: `along('farm', 0.45, 6)`,
  blaze: `const b = [...s.trails.group.children].find((o) => o.name === 'trail-blazes'); const p = b.geometry.attributes.position, m = b.geometry.attributes.normal, k = 20 * 6 + 7; go(p.getX(k) + m.getX(k) * 2.2, p.getZ(k) + m.getZ(k) * 2.2, p.getX(k), p.getZ(k), 1.5)`,
  spruce: `along('summit', 0.42)`,
  cairn: `const c = n.cairns.find((q) => h(q.x, q.z) > 225); go(c.x + 2.6, c.z + 1.8, c.x, c.z, 0.5)`,
  alpine: `along('summit', 0.06, 9)`,
  planks: `const b = n.bogBridges[0]; go(b.a.x - (b.b.x - b.a.x) * 1.1 + 0.7, b.a.z - (b.b.z - b.a.z) * 1.1, b.b.x, b.b.z, 0)`,
};

let failed = false;
try {
  const { cdp, errors } = await launch();
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 240000, '3D renderer');
  await cdp.eval(`document.querySelector('[data-choice="sandbox"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 60000, 'HUD');
  await cdp.eval(`canopy.hud.hidePause(); canopy.sim.day = ${flag('day', 20)}; canopy.scene.syncFromSim(); canopy.scene.setTimeOfDay('${flag('light', 'noon')}'); document.querySelector('.tutorial')?.classList.add('hidden')`);
  await waitFor(() => cdp.eval(`canopy.scene.fps > 0`), 120000, 'first frames');
  for (const [name, body] of Object.entries(SHOTS)) {
    if (only.length && !only.includes(name)) continue;
    await cdp.eval(stand(body));
    await sleep(7000);
    await cdp.eval(stand(body));
    await sleep(2500);
    await cdp.screenshot(name);
    console.log(name, await cdp.eval(`canopy.scene.fps + ' fps, sign: ' + (document.querySelector('.trail-sign:not(.hidden)')?.innerText.replace(/\\n/g, ' ') ?? 'none')`));
  }
  if (!only.length || only.includes('map')) {
    await cdp.eval(`canopy.hud.wayfinding.open()`);
    await sleep(4000);
    await cdp.screenshot('map-in-game');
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
