// Photographs the view through the field glasses. Usage: node tests/glasses-tour.mjs [shot names...] (needs a build).
// Pictures go to SMOKE_SCREENSHOTS, or shots.local/ (git-ignored) by default.
import { mkdirSync } from 'node:fs';
process.env.SMOKE_SCREENSHOTS ??= 'shots.local';
mkdirSync(process.env.SMOKE_SCREENSHOTS, { recursive: true });
const { cleanup, launch, sleep, waitFor } = await import('./browser.mjs');

/** An animal, the place it stands, how far off the player is (m) and from which bearing, in what light. */
const ANIMALS = {
  'deer-40': { id: 'white_tailed_deer', place: 'reach', distance: 40, light: 'noon' },
  'deer-150': { id: 'white_tailed_deer', place: 'reach', distance: 150, light: 'noon' },
  'deer-150-dusk': { id: 'white_tailed_deer', place: 'reach', distance: 150, light: 'evening' },
  'deer-80-night': { id: 'white_tailed_deer', place: 'reach', distance: 80, light: 'night', day: 14 },
  'moose-120': { id: 'moose', place: 'beaver', distance: 120, light: 'noon' },
  'bird-60': { id: 'wood_thrush', place: 'farm', distance: 60, light: 'noon' },
  'bird-25': { id: 'black_capped_chickadee', place: 'farm', distance: 25, light: 'noon' },
  'hawk-60': { id: 'red_tailed_hawk', place: 'farm', distance: 60, light: 'noon' },
  'broadwing-60': { id: 'broad_winged_hawk', place: 'farm', distance: 60, light: 'noon' },
  'jay-30': { id: 'blue_jay', place: 'farm', distance: 30, light: 'noon' },
  'robin-20': { id: 'american_robin', place: 'farm', distance: 20, light: 'noon' },
  'heron-90': { id: 'great_blue_heron', place: 'beaver', distance: 90, light: 'dusk' },
};
const wanted = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const on = (name) => !wanted.length || wanted.some((w) => name.startsWith(w));

async function main() {
  const { cdp, errors } = await launch();
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 240000, '3D renderer');
  await cdp.eval(`document.querySelector('[data-choice="sandbox"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 60000, 'HUD');
  await cdp.eval(`canopy.hud.hidePause(); canopy.sim.day = 20; canopy.scene.syncFromSim(); document.querySelector('.tutorial')?.classList.add('hidden')`);
  await waitFor(() => cdp.eval(`canopy.scene.fps > 0`), 120000, 'first frames');
  console.log('backend', await cdp.eval('canopy.scene.backend'));
  const light = (l, day = 20) => cdp.eval(`(() => { const s = canopy.scene; canopy.sim.day = ${day}; if ('${l}' === 'evening' || '${l}' === 'dark') { s.atmosphere.preset = 'cycle'; s.atmosphere.phase = s.atmosphere.phaseAt('${l}'); s.atmosphere.cycleSeconds = 1e9; } else s.setTimeOfDay('${l}'); })()`);
  const stats = () => cdp.eval(`(() => { const s = canopy.scene, b = s.binoculars; return s.fps + ' fps, ' + s.renderer.info.render.triangles + ' triangles, ' + s.renderer.info.render.drawCalls + ' draws, focus ' + b.focusDistance.toFixed(0) + ' m, power ' + b.seeing.power.toFixed(1) + ', seen: ' + (canopy.hud.subject()?.id ?? 'nothing') + ' | ' + document.querySelector('.look-label').textContent; })()`);
  const raise = (up) => cdp.eval(`canopy.hud.glasses.raise(${up})`).then(() => waitFor(() => cdp.eval(`canopy.scene.binoculars.${up ? 'raise === 1' : 'raise === 0'}`), 30000, 'the glasses'));

  const tries = {};
  const shots = Object.entries(ANIMALS);
  while (shots.length) {
    const [name, a] = shots.shift();
    if (!on(name)) continue;
    await light(a.light, a.day);
    // Look for ground the animal is in plain view from.
    const placed = await cdp.eval(`(() => {
      const s = canopy.scene, p = s.terrain.land.place('${a.place}');
      for (let i = ${(tries[name] ?? 0) * 37}; i < 500; i++) {
        const t = i * 2.39996, r = Math.sqrt(i) * 2.4, x = p.x + Math.cos(t) * r, z = p.z + Math.sin(t) * r;
        const b = i * 1.7, px = x + Math.sin(b) * ${a.distance}, pz = z - Math.cos(b) * ${a.distance};
        if (s.terrain.waterSurfaceAt(px, pz) !== null) continue;
        const eye = { x: px, y: s.terrain.heightAt(px, pz) + 1.65, z: pz };
        const body = { x, y: s.terrain.heightAt(x, z) + 0.9, z, radius: 0.5 };
        if (s.sight.blocked(eye, body)) continue;
        s.player.teleport(px, pz);
        s.player.crouching = false;
        s.fauna.brain.animals.length = 0;
        const at = s.fauna.force('${a.id}', x, z);
        if (!at) continue;
        const one = s.fauna.brain.animals.at(-1);
        window.star = one;
        const drop = { x: one.x, y: one.y + one.size * 0.35, z: one.z, radius: one.size * 0.5 };
        if (s.sight.blocked(eye, drop)) { s.fauna.brain.animals.pop(); continue; }
        s.player.lookAt(drop.x, drop.y, drop.z);
        return Math.hypot(one.x - px, one.z - pz);
      }
      return null;
    })()`);
    if (placed === null) {
      console.log(name, 'could not be placed');
      continue;
    }
    const follow = `(() => { const s = canopy.scene, o = window.star; s.player.lookAt(o.x, o.y + o.size * 0.35, o.z); return o.state; })()`;
    await sleep(2500);
    await cdp.eval(follow);
    await sleep(300);
    await cdp.screenshot(`glasses-${name}-eye`);
    console.log(name, placed.toFixed(0) + ' m, by eye:', await stats());
    await raise(true);
    for (let i = 0; i < 10; i++) {
      await cdp.eval(follow);
      await sleep(400);
    }
    // Shrubs far off are only planted once the glasses are on them; try elsewhere if one is in the way.
    if ((tries[name] = (tries[name] ?? 0) + 1) < 8 && (await cdp.eval(`(() => { const s = canopy.scene, o = window.star; return s.sight.blocked(s.camera.position, { x: o.x, y: o.y + o.size * 0.35, z: o.z, radius: o.size * 0.5 }); })()`))) {
      await raise(false);
      shots.unshift([name, a]);
      continue;
    }
    const state = await cdp.eval(follow);
    await sleep(120);
    await cdp.screenshot(`glasses-${name}`);
    console.log('   ', state, await stats());
    await cdp.eval('canopy.hud.look(true)');
    for (let i = 0; i < 6; i++) {
      await cdp.eval(follow);
      await sleep(300);
    }
    await cdp.screenshot(`glasses-${name}-study`);
    await cdp.eval('canopy.hud.look(false)');
    await raise(false);
  }

  if (on('raise')) {
    await light('noon');
    await cdp.eval(`(() => { const s = canopy.scene, p = s.terrain.land.place('farm'); s.player.teleport(p.x + 6, p.z + 14, -0.6, -0.05); })()`);
    await sleep(1500);
    for (const at of [0.25, 0.45, 0.58, 0.68]) {
      await cdp.eval(`(() => { const b = canopy.scene.binoculars; b.up = false; b.tick = function (dt, h, sky) { this.raise = ${at}; this.show(sky); return false; }; })()`);
      await sleep(500);
      await cdp.screenshot(`glasses-raise-${Math.round(at * 100)}`);
    }
    await cdp.eval(`(() => { const b = canopy.scene.binoculars; delete b.tick; })()`);
    await sleep(800);
  }

  if (on('near')) {
    // A trunk close by at the edge of the view, with the focus left far, then brought in by the wheel.
    await light('noon');
    await cdp.eval(`(() => { const s = canopy.scene, p = s.terrain.land.place('sugarbush'); const t = s.landscape.trees.near(p.x, p.z, 40).filter((t) => t.dbhCm > 25)[2]; s.player.teleport(t.x + 7, t.z + 0.35); s.player.lookAt(t.x, t.y + 1.7, t.z); s.player.yaw += 0.045; })()`);
    await sleep(2500);
    await raise(true);
    await sleep(2500);
    await cdp.screenshot('glasses-near-far');
    console.log('near, set far:', await stats());
    await cdp.eval(`(() => { const b = canopy.scene.binoculars; for (let i = 0; i < 18; i++) b.turnWheel(-1); })()`);
    await sleep(700);
    await cdp.screenshot('glasses-near-near');
    console.log('near, set near:', await stats());
    await raise(false);
  }

  if (on('sky')) {
    const aim = async (name, dir, day) => {
      await light('dark', day);
      await sleep(900);
      const up = await cdp.eval(`(() => { const s = canopy.scene, d = (${dir})(s.atmosphere.nightSky); if (!d || d.y < 0.08) return d ? d.y : null; const p = s.terrain.land.place('summit'); s.player.teleport(p.x, p.z); const e = s.camera.position; s.player.lookAt(e.x + d.x * 100, e.y + d.y * 100, e.z + d.z * 100); return d.y; })()`);
      if (up === null || up < 0.08) return console.log(name, 'is down', up);
      await cdp.eval(`canopy.scene.atmosphere.clouds = 0`);
      await sleep(1500);
      await cdp.screenshot(`glasses-sky-${name}-eye`);
      await raise(true);
      await sleep(2500);
      await cdp.screenshot(`glasses-sky-${name}`);
      console.log(name, await stats());
      await raise(false);
    };
    const star = (ra, dec) => `(n) => { const r = n.ephemeris.rotation, a = ${ra} * Math.PI / 180, d = ${dec} * Math.PI / 180, v = [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]; return { x: r[0] * v[0] + r[1] * v[1] + r[2] * v[2], y: r[3] * v[0] + r[4] * v[1] + r[5] * v[2], z: r[6] * v[0] + r[7] * v[1] + r[8] * v[2] }; }`;
    for (const day of [2, 8, 22, 30, 38, 46, 54]) {
      const high = await cdp.eval(`(() => { canopy.sim.day = ${day}; const s = canopy.scene; s.atmosphere.preset = 'cycle'; s.atmosphere.yearDay = ${day}; s.atmosphere.phase = s.atmosphere.phaseAt('dark'); s.atmosphere.nightSky.ephemeris.update(${day}, s.atmosphere.phase); const e = s.atmosphere.nightSky.ephemeris; return { moon: e.moonAltitude, lit: e.moonLit, jupiter: e.planets.find((p) => p.id === 'Jupiter').dir.y }; })()`);
      console.log('day', day, JSON.stringify(high));
      if (high.moon > 12 && high.lit > 0.2 && high.lit < 0.8 && on('sky-moon') && !main.moon) {
        main.moon = true;
        await aim('moon', '(n) => n.ephemeris.moon.dir', day);
      }
      if (high.jupiter > 0.2 && !main.jupiter) {
        main.jupiter = true;
        await aim('jupiter', `(n) => n.ephemeris.planets.find((p) => p.id === 'Jupiter').dir`, day);
      }
    }
    await aim('milky-way', star(305, 38), 36);
    await aim('double-cluster', star(35.2, 57.1), 40);
    await aim('andromeda', star(10.7, 41.3), 40);
    await aim('pleiades', star(56.8, 24.1), 50);
    await aim('orion', star(83.8, -5.4), 54);
  }
  if (errors.length) console.log('ERRORS', [...new Set(errors)].slice(0, 6).join('\n'));
  cdp.ws.close();
}

main()
  .catch((err) => console.error(err))
  .finally(() => {
    cleanup();
    process.exit(0);
  });
