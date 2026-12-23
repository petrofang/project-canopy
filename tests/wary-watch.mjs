// Watches animals react to people in the running game, and photographs what happens. Needs a build.
// Usage: node tests/wary-watch.mjs <output dir> [--only=deer,pond,light,woods]
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, launch, sleep, waitFor } from './browser.mjs';

const out = process.argv[2];
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');

/** Takes over the clock of the animals, so that minutes of behaviour pass in seconds on a slow machine. */
const DRIVER = `(() => {
  const s = canopy.scene, f = s.fauna, real = f.update.bind(f), zoom = s.setZoom.bind(s);
  // The study ring would keep setting the lens back.
  s.setZoom = () => {};
  let ctx = null;
  f.update = (dt, c) => { ctx = c; if (!window.wary.held) real(dt, c); };
  window.wary = {
    zoom,
    held: false, log: [],
    /** Moves the player toward a point (or nowhere) for some seconds. */
    go(seconds, speed, crouching, tx, tz) {
      this.held = true;
      const p = s.player;
      p.crouching = crouching;
      for (let t = 0; t < seconds; t += 0.05) {
        const dx = (tx ?? p.position.x) - p.position.x, dz = (tz ?? p.position.z) - p.position.z, d = Math.hypot(dx, dz);
        const v = speed && d > 1 ? speed : 0;
        if (v) p.position.set(p.position.x + dx / d * v * 0.05, 0, p.position.z + dz / d * v * 0.05);
        p.position.y = s.terrain.heightAt(p.position.x, p.position.z);
        real(0.05, { ...ctx, x: p.position.x, y: p.position.y, z: p.position.z, forwardX: d > 1 ? dx / d : p.forward().x, forwardZ: d > 1 ? dz / d : p.forward().z, speed: v, crouching });
      }
      p.teleport(p.position.x, p.position.z);
    },
    see(id) { const e = s.player.position; return f.observables().filter((o) => !id || o.id === id).map((o) => ({ id: o.id, d: Math.round(Math.hypot(o.x - e.x, o.z - e.z)), state: o.state, a: +o.awareness.toFixed(2), x: o.x, y: o.y, z: o.z, r: o.radius, who: o.individual })).sort((a, b) => a.d - b.d); },
    aim(o, fill = 5) { s.player.lookAt(o.x, o.y, o.z); zoom(Math.min(60, Math.max(5, o.r * fill / Math.max(1, o.d) * 57))); },
  };
  f.onHint = (id, text) => window.wary.log.push(text);
})()`;

async function main() {
  const { cdp, errors } = await launch();
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 180000, '3D renderer');
  await cdp.eval(`document.querySelector('[data-choice="sandbox"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 20000, 'HUD');
  await cdp.eval(`canopy.hud.hidePause(); document.querySelector('.tutorial')?.classList.add('hidden')`);
  await waitFor(() => cdp.eval(`canopy.scene.fps > 0`), 90000, 'first frames');
  await cdp.eval(DRIVER);
  const shot = async (name) => {
    await sleep(900);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 84 });
    writeFileSync(join(out, `${name}.jpg`), Buffer.from(data, 'base64'));
  };
  const set = (day, light) => cdp.eval(`canopy.sim.day = ${day}; canopy.scene.syncFromSim(); canopy.scene.setTimeOfDay('${light}')`);
  const at = (place, dx = 0, dz = 0) => cdp.eval(`(() => { const s = canopy.scene, p = s.terrain.land.place('${place}'); s.player.teleport(p.x + ${dx}, p.z + ${dz}); window.wary.held = false; })()`);
  const settle = async () => { await sleep(1500); await cdp.eval(`wary.go(3, 0, false)`); await sleep(500); };
  const list = async (label) => console.log(label.padEnd(26), `hush ${await cdp.eval('canopy.scene.fauna.hush.toFixed(2)')}`, JSON.stringify(await cdp.eval(`wary.see().slice(0, 14).map((o) => o.id + ' ' + o.d + 'm ' + o.state + ' ' + o.a)`)));
  const want = (k) => !only || only.includes(k);

  if (want('deer')) {
    await set(38, 'dawn');
    await at('farm', 0, 0);
    await settle();
    // A wild deer upwind across the old field.
    await cdp.eval(`(() => { const e = canopy.scene.player.position; window.deer = canopy.scene.fauna.force('white_tailed_deer', e.x - 62, e.z - 28, true); wary.go(0.5, 0, true); deer.who = wary.see('white_tailed_deer').sort((a, b) => Math.hypot(a.x - deer.x, a.z - deer.z) - Math.hypot(b.x - deer.x, b.z - deer.z))[0]?.who; })()`);
    const deer = `wary.see('white_tailed_deer').find((o) => o.who === deer.who)`;
    await cdp.eval(`wary.go(6, 0, true)`);
    await cdp.eval(`wary.aim(${deer}, 14)`);
    await shot('deer-1-at-ease');
    console.log('deer', JSON.stringify(await cdp.eval(deer)));
    let last = '';
    for (let i = 0; i < 40; i++) {
      await cdp.eval(`(() => { const o = ${deer}; if (o) wary.go(1, 3.2, false, o.x, o.z); })()`);
      const o = await cdp.eval(deer);
      if (!o) break;
      if (o.state !== last) {
        last = o.state;
        console.log('walking up:', o.d, 'm', o.state, o.a);
        await cdp.eval(`wary.aim(${deer}, 12)`);
        await shot(`deer-2-${i}-${o.state.replace(/ /g, '_')}`);
      }
      if (o.state === 'fleeing') { for (let k = 0; k < 6; k++) { await cdp.eval(`wary.go(0.12, 0, false)`); await sleep(100); } await cdp.eval(`wary.aim(${deer}, 12)`); await shot(`deer-3-${i}-flag`); if (o.d > 90) break; }
    }
  }

  for (const [key, place, day, light, dx, dz] of [['pond', 'beaver', 8, 'dusk', 52, 8], ['woods', 'cove', 9, 'dawn', 10, 0], ['field', 'farm', 20, 'dusk', 20, 10], ['spruce', 'spruce', 10, 'noon', 0, 0]]) {
    if (!want(key)) continue;
    await set(day, light);
    await at('summit');
    await sleep(800);
    await at(place, dx, dz);
    await settle();
    await list(`${key} on arrival`);
    await cdp.eval(`wary.go(25, 3.2, false, canopy.scene.player.position.x + 30, canopy.scene.player.position.z + 20)`);
    await list(`${key} after walking`);
    for (const wait of [60, 120, 180, 240]) {
      await cdp.eval(`wary.go(${wait}, 0, true)`);
      await list(`${key} +${wait}s sitting`);
    }
    const seen = await cdp.eval(`wary.see().filter((o) => o.r > 0.07).slice(0, 40)`);
    let n = 0;
    for (const id of new Set(seen.map((o) => o.id))) {
      if (n++ >= 5) break;
      await cdp.eval(`(() => { const o = wary.see('${id}')[0]; if (o) wary.aim(o, 9); })()`);
      await shot(`${key}-${id}`);
      await cdp.eval(`wary.zoom(null)`);
      await shot(`${key}-${id}-naked`);
    }
  }

  if (want('light')) {
    await set(22, 'night');
    for (const [id, place, dx, dz, d] of [['white_tailed_deer', 'reach', 40, 20, 20], ['red_fox', 'reach', 40, 20, 14], ['moose', 'bog', 45, 0, 22], ['barred_owl', 'cove', 0, 0, 12], ['green_frog', 'bog', 26, 0, 5]]) {
      await at(place, dx, dz);
      await settle();
      await cdp.eval(`while (canopy.scene.flashlight.mode !== 'white') canopy.scene.flashlight.cycle()`);
      // Tame ones pose; give it a head turned this way, as one that has just looked up.
      await cdp.eval(`(() => { const e = canopy.scene.player.position; canopy.scene.player.crouching = false; const b = canopy.scene.fauna.force('${id}', e.x - ${d}, e.z + 2, true); wary.go(0.3, 0, false); window.beast = wary.see('${id}').sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0]?.who; })()`);
      const aim = `(() => { const o = wary.see('${id}').find((o) => o.who === beast); if (o) { canopy.scene.player.lookAt(o.x, o.y, o.z); wary.zoom(Math.max(8, Math.min(45, o.r * 14 / Math.max(1, o.d) * 57))); } return o ? o.d + ' m ' + o.state + ' ' + o.a : 'gone'; })()`;
      for (let i = 0; i < 12; i++) {
        const now = await cdp.eval(aim);
        await sleep(250);
        await cdp.eval(`wary.go(0.5, 0, false)`);
        if (i === 3) await shot(`light-${id}`);
        if (i % 3 === 0 || now === 'gone') console.log('light', id, now);
      }
    }
  }
  console.log('hints:', await cdp.eval(`wary.log.join(' | ')`));
  if (errors.length) console.log('ERRORS', errors.slice(0, 6));
  cdp.ws.close();
}

main()
  .catch((err) => console.error(err))
  .finally(() => {
    cleanup();
    process.exit(0);
  });



