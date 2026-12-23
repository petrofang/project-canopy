// Photographs the trail camera on a tree, and makes pictures with it of chosen animals at a chosen spot.
//   node tests/trailcam-shots.mjs <output dir> [--only=night-fox,model] [--quality=medium]   (needs a build)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, launch, sleep, waitFor } from './browser.mjs';

const out = process.argv[2];
mkdirSync(out, { recursive: true });
const flag = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const only = flag('only', '').split(',').filter(Boolean);
const wants = (name) => !only.length || only.some((o) => name.startsWith(o));

/** name, place, heading, height, day, hour, species, distance, off, facing relative to the lens, pose, speed, sky */
const SHOTS = [
  ['night-fox', 'erratic', 20, 0.7, 34, 1.9, 'red_fox', 4.2, 4, 80, 'walk', 1.5],
  ['night-deer', 'sugarbush', 330, 0.95, 33, 5.1, 'white_tailed_deer', 5.2, -6, 62, 'forage', 0],
  ['night-bear', 'cove', 200, 0.9, 21, 22.6, 'black_bear', 4.4, 6, 110, 'walk', 0.9],
  ['night-moose', 'spruce', 60, 1.2, 32, 3.05, 'moose', 6.2, -4, 285, 'walk', 1.1],
  ['night-fisher', 'ravine', 10, 0.6, 31, 21.4, 'fisher', 3.6, -7, 100, 'walk', 1.5],
  ['night-bobcat', 'talus', 90, 0.6, 38, 23.2, 'bobcat', 4, 3, 150, 'alert', 0],
  ['night-edge', 'sugarbush', 330, 0.95, 33, 4.2, 'white_tailed_deer', 3.4, 27, 275, 'walk', 0.9],
  ['night-porcupine', 'ravine', 10, 0.6, 24, 2.5, 'porcupine', 2.8, 5, 60, 'walk', 0.35],
  ['night-hare', 'spruce', 60, 0.6, 50, 1.2, 'snowshoe_hare', 3, -5, 70, 'idle', 0],
  ['night-empty', 'cove', 200, 0.9, 21, 1.5, null],
  ['day-deer', 'sugarbush', 330, 0.95, 20, 8.5, 'white_tailed_deer', 5.5, 5, 250, 'alert', 0],
  ['day-squirrel', 'spruce', 60, 0.5, 20, 9.4, 'red_squirrel', 1.7, -4, 80, 'forage', 0],
  ['day-turkey', 'ridge', 20, 0.7, 36, 9.8, 'wild_turkey', 4, 4, 100, 'walk', 0.7],
  ['day-bear', 'cove', 200, 0.9, 25, 17.6, 'black_bear', 5, -5, 75, 'forage', 0],
  ['day-chipmunk', 'erratic', 20, 0.5, 8, 14, 'eastern_chipmunk', 1.5, 3, 60, 'idle', 0],
  ['dusk-moose', 'spruce', 60, 1.2, 30, 18.4, 'moose', 7, 3, 100, 'walk', 1],
];

async function main() {
  const { cdp, errors } = await launch();
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 180000, '3D renderer');
  await cdp.eval(`document.querySelector('[data-choice="sandbox"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 30000, 'HUD');
  await cdp.eval(`canopy.hud.hidePause(); canopy.scene.setQuality('${flag('quality', 'medium')}'); canopy.sim.day = 20; canopy.scene.syncFromSim(); canopy.scene.setTimeOfDay('noon'); document.querySelector('.tutorial')?.classList.add('hidden')`);
  await waitFor(() => cdp.eval(`canopy.scene.fps > 0`), 90000, 'first frames');
  let where = '';
  for (const [name, place, heading, height, day, hour, species, distance, off, rel, pose, speed, sky] of SHOTS) {
    if (!wants(name)) continue;
    if (where !== place) {
      // Stand at the camera, as the player does when looking through its card.
      const ok = await cdp.eval(`(() => { const s = canopy.scene, p = s.terrain.land.place('${place}');
        const open = (t, h) => { const a = h * Math.PI / 180; let worst = 9; for (const o of s.landscape.trees.near(t.x + Math.sin(a) * 4, t.z - Math.cos(a) * 4, 4)) if (o !== t) worst = Math.min(worst, Math.abs(Math.atan2((o.x - t.x) * Math.cos(a) + (o.z - t.z) * Math.sin(a), Math.max(.1, (o.x - t.x) * Math.sin(a) - (o.z - t.z) * Math.cos(a))))); for (const o of s.landscape.litter) { const d = Math.hypot(o.x - t.x - Math.sin(a) * 3, o.z - t.z + Math.cos(a) * 3); if (d < 3.6) worst = -1; } return worst; };
        const t = s.landscape.trees.near(p.x, p.z, p.radius).filter((t) => t.dbhCm > 14 && t.dbhCm < 60).sort((a, b) => open(b, ${heading}) - open(a, ${heading}))[0]; if (!t) return false;
        window.tcTree = t; s.player.teleport(t.x + 1.4, t.z + 1.2); s.trailcams.hang(0, { mount: s.trailcams.hold({ tree: t, heading: ${heading}, height: ${height} }).mount, tree: t }); return true; })()`);
      if (!ok) { console.log(name, 'no tree'); continue; }
      where = place;
      await sleep(2500);
    }
    const t0 = Date.now();
    const url = await cdp.eval(`new Promise((done) => { const s = canopy.scene, h = s.trailcams.hold({ tree: window.tcTree, heading: ${heading}, height: ${height} });
      const frame = { id: 1, at: ${day} * 24 + ((${hour} - 6 + 24) % 24), tempC: ${day > 44 ? -9 : day > 29 ? 4 : 13}, sky: '${sky ?? 'fair'}', species: ${JSON.stringify(species ?? null)}, seed: ${Math.round(day * 977 + hour * 131)}, distance: ${distance ?? 0}, off: ${off ?? 0}, facing: ${(heading + (rel ?? 0)) % 360}, pose: '${pose ?? 'walk'}', speed: ${speed ?? 0} };
      s.trailcams.order({ mount: h.mount, frame, record: canopy.scene.fauna.records.find((r) => r.id === frame.species) ?? null, shot: [1, 1], name: '${place}', done: (c) => done(c.toDataURL('image/jpeg', 0.8)) }); })`);
    writeFileSync(join(out, `${name}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
    console.log(name, Date.now() - t0, 'ms');
  }
  if (wants('model')) {
    for (const [k, light] of [['front', ''], ['side', '']].entries()) {
      await cdp.eval(`(() => { const s = canopy.scene, p = s.terrain.land.place('sugarbush'); s.setTimeOfDay('noon'); const t = s.landscape.trees.near(p.x, p.z, p.radius).filter((t) => t.dbhCm > 26 && t.dbhCm < 40)[0];
        const h = s.trailcams.hold({ tree: t, heading: 60, height: 1.35 }); s.trailcams.hang(0, { mount: h.mount, tree: t });
        const a = (60 + ${k ? 58 : 14}) * Math.PI / 180; s.player.teleport(t.x + Math.sin(a) * ${k ? 0.95 : 0.85}, t.z - Math.cos(a) * ${k ? 0.95 : 0.85}); s.player.obstacles = null; s.player.lookAt(h.mount.x, h.mount.y, h.mount.z); canopy.hud.look(true); document.getElementById('hud').style.opacity = 0; for (const o of s.camera.children) o.traverse((m) => { if (m.isMesh) m.layers.mask = 0; }); })()`);
      await sleep(3000);
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
      writeFileSync(join(out, `model-${light[0]}.jpg`), Buffer.from(data, 'base64'));
    }
  }
  if (errors.length) console.log('ERRORS', [...new Set(errors)].slice(0, 6));
  cdp.ws.close();
}

main()
  .catch((err) => console.error(err))
  .finally(() => {
    cleanup();
    process.exit(0);
  });
