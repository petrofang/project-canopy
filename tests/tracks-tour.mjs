// Looks at tracks and sign in the running game. Usage: node tests/tracks-tour.mjs <output dir> <shot> [<shot> ...]   (needs a build)
// A shot is kind[:key=value,...]: a story kind from TrackStories.ts, with
//   day (game day), hour (0-24) or light (dawn|noon|dusk|night), h (eye height), at (0-1 along the first trail),
//   trail (index), sign (index: look at that sign instead), back (metres to stand off), side, fov, n (which of the nearest stories).
//   storm=1 for heavy cloud, torch=1 for the flashlight, boots=1 to walk a few steps first.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, launch, sleep, waitFor } from './browser.mjs';

const [out, ...shots] = process.argv.slice(2);

async function main() {
  const { cdp, errors } = await launch();
  cdp.on((m) => m.method === 'Runtime.consoleAPICalled' && m.params.type === 'warning' && console.log('warn', m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 400)));
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 240000, '3D renderer');
  await cdp.eval(`document.querySelector('[data-choice="sandbox"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 60000, 'HUD');
  await cdp.eval(`document.head.insertAdjacentHTML('beforeend', '<style>.status,.hotbar-wrap,.notice,.notice-page,.look-label,.lead-question,.prompt,.backend,.reticle,.look-ring{display:none!important}</style>'); canopy.hud.hidePause(); document.querySelector('.tutorial')?.classList.add('hidden')`);
  await waitFor(() => cdp.eval(`canopy.scene.fps > 0`), 120000, 'first frames');
  let i = 0;
  for (const shot of shots) {
    const [kind, rest = ''] = shot.split(':');
    const o = Object.fromEntries(rest.split(',').filter(Boolean).map((p) => p.split('=')));
    const day = Number(o.day ?? 52);
    const info = await cdp.eval(`(() => {
      const s = canopy.scene;
      canopy.sim.day = ${day};
      canopy.sim.weather.stormDays = ${o.storm ? 1 : 0};
      s.syncFromSim();
      ${o.light ? `s.setTimeOfDay('${o.light}');` : `s.setTimeOfDay('cycle'); s.atmosphere.phase = ${Number(o.hour ?? 10) / 24};`}
      s.adaptive = false;
      const t = s.tracks;
      window.__hold = null;
      const from = s.terrain.land.place('${o.near ?? 'reach'}');
      const ctx = () => ({ x: s.player.position.x, z: s.player.position.z, yearDay: s.yearDay, yearPhase: s.yearPhase, season: s.season, weather: s.weatherNow, light: s.atmosphere.lightDir });
      t.update(0, ctx());
      const kind = '${kind}';
      let f = null;
      if (kind === 'bark') {
        for (const q of s.landscape.trees.near(from.x, from.z, 700).sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z))) {
          s.player.position.set(q.x, 0, q.z);
          t.trunks.clear();
          for (let k = 0; k < 40; k++) t.workOut(q.x, q.z);
          const b = [...t.trunks.values()].find((b) => b && b.grid && b.sign.stamp === '${o.stamp ?? 'sapsucker'}');
          if (b) { f = { bark: b }; break; }
        }
        if (!f) return 'no bark sign';
        const a = f.bark.sign.facing, d = ${o.back ?? 2};
        s.player.teleport(f.bark.x + Math.cos(a) * d, f.bark.z + Math.sin(a) * d);
        t.settle(ctx());
        window.__hold = { x: f.bark.x, y: f.bark.y, z: f.bark.z, h: ${o.h ?? 1.6}, fov: ${o.fov ?? 45} };
        return JSON.stringify(f.bark.sign);
      }
      const state = '${o.state ?? ''}'.replaceAll('_', ' ');
      f = t.find(kind, from.x, from.z, state || undefined);
      if (!f) return 'none';
      const sign = state ? f.story.signs.findIndex((q) => q.state === state) : ${o.sign ?? 'null'};
      const tr = f.story.trails[${o.trail ?? 0}];
      let p = sign === null ? tr.route.sample(tr.route.length * ${o.at ?? 0.5}) : f.story.signs[sign];
      const g = 'prints';
      if (sign === null) {
        // The clearest print near there.
        s.player.teleport(p.x, p.z);
        t.settle(ctx());
        const near = [...t.told.values()].flatMap((q) => q.marks.flatMap((l) => l ?? [])).filter((m) => m.maker === tr.maker).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
        if (near) p = { x: near.x, z: near.z, heading: near.heading };
      }
      const a = p.heading + ${o.side ?? 0.5}, d = ${o.back ?? 1.6};
      s.player.teleport(p.x - Math.sin(a) * d, p.z + Math.cos(a) * d);
      t.settle(ctx());
      window.__hold = { x: p.x, y: s.terrain.heightAt(p.x, p.z) + ${o.up ?? 0}, z: p.z, h: ${o.h ?? 1.6}, fov: ${o.fov ?? 60} };
      const boot = ${o.boots ? 1 : 0};
      if (boot) for (let k = 0; k < 14; k++) t.step(p.x - Math.sin(a - 0.5) * (4 - k * 0.62) + 0.5, p.z + Math.cos(a - 0.5) * (4 - k * 0.62), -(a - 0.5));
      if (${o.torch ? 1 : 0}) while (s.flashlight.mode !== 'white') s.flashlight.cycle(); else while (s.flashlight.mode !== 'off') s.flashlight.cycle();
      return f.story.tale + ' | ' + f.story.signs.map((q) => q.state).join('/') + ' | ' + s.tracks.moment.now.toFixed(2) + ' made ' + (tr ?? f.story.signs[0]).madeAt.toFixed(2) + ' snow ' + s.tracks.lastSnow.toFixed(2) + ' at ' + p.x.toFixed(1) + ',' + p.z.toFixed(1) + ' ' + s.terrain.land.habitatAt(p.x, p.z);
    })()`).catch((e) => 'FAILED ' + e.message.slice(0, 200));
    // Hold the eye still at the wanted height; the game would otherwise stand the player up.
    await cdp.eval(`(() => {
      const s = canopy.scene, before = s.__frame ?? (s.__frame = s.onFrame);
      s.onFrame = (dt) => {
        before(dt);
        const h = window.__hold;
        if (!h) return;
        s.camera.position.y = s.terrain.heightAt(s.camera.position.x, s.camera.position.z) + h.h;
        s.camera.lookAt(h.x, h.y, h.z);
        // The flashlight follows the player's gaze, a frame behind.
        s.player.lookAt(h.x, h.y, h.z);
        s.camera.fov = h.fov; s.camera.updateProjectionMatrix(); s.camera.updateMatrixWorld();
        s.held.root.visible = false;
      };
    })()`);
    await sleep(Number(o.wait ?? 3500));
    const name = o.name ?? `${String(i).padStart(2, '0')}-${kind}`;
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
    writeFileSync(join(out, `${name}.jpg`), Buffer.from(data, 'base64'));
    console.log(name, '|', info, '|', await cdp.eval(`canopy.scene.fps + ' fps, vertices ' + canopy.scene.tracks.indexCount / 6 + ' quads'`));
    i++;
  }
  if (errors.length) console.log('ERRORS', errors.slice(0, 5).join('\n').slice(0, 3000));
  cdp.ws.close();
}

main()
  .catch((err) => console.error(err))
  .finally(() => {
    cleanup();
    process.exit(0);
  });

