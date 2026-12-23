// Photographs weather in the real game (needs a build).
//   node tests/weather-tour.mjs <output dir> name=scene,place,day,hour[,bearing[,up]] ...
// scene: a name from SCENES in src/nature/Weather.ts, or `date` for what the calendar brings. place: an id from Land's
// places, or valley, pond, station, board. Days 0-14 spring, 15-29 summer, 30-44 autumn, 45-59 winter.
//   --watch=place,day,from,to,step[,bearing,up]  one picture every `step` hours of the calendar's own weather
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, launch, sleep, waitFor } from './browser.mjs';

const out = process.argv[2];
const args = process.argv.slice(3);
const shots = args.filter((a) => !a.startsWith('--')).map((a) => { const [name, spec] = a.split('='); return [name, ...spec.split(',')]; });
const watch = args.find((a) => a.startsWith('--watch='))?.slice(8).split(',');
if (watch) for (let h = Number(watch[2]); h <= Number(watch[3]); h += Number(watch[4])) shots.push([`${watch[0]}-d${watch[1]}-${String(h).padStart(4, '0')}`, 'date', watch[0], String(Number(watch[1]) + Math.floor((h - 6) / 24)), String(h % 24), watch[5], watch[6]]);
const settle = Number(args.find((a) => a.startsWith('--settle='))?.slice(9) ?? 2600);

try {
  const { cdp, errors } = await launch();
  await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 240000, '3D renderer');
  await cdp.eval(`document.querySelector('[data-choice="naturalist"]').click()`);
  await waitFor(() => cdp.eval(`!!window.canopy?.hud`), 60000, 'HUD');
  await cdp.eval(`canopy.hud.hidePause(); document.querySelector('.tutorial')?.classList.add('hidden'); document.querySelector('#hud').style.opacity = 0.0`);
  await waitFor(() => cdp.eval(`canopy.scene.fps > 0`), 120000, 'first frames');
  for (const [name, scene, place, day, hour, look = '', up = '6'] of shots) {
    const text = await cdp.eval(`(() => {
      const s = canopy.scene, L = s.terrain.land, rad = Math.PI / 180;
      canopy.sim.day = ${day}; s.syncFromSim();
      s.setTimeOfDay('noon'); s.atmosphere.phase = ${hour} / 24;
      s.weather.force(${scene === 'date' ? 'null' : JSON.stringify(scene)});
      const camp = s.landscape.camp, board = s.weather.station.group.position;
      const spots = { valley: [-20, -60], pond: [L.place('beaver').x + 30, L.place('beaver').z + 34], station: [camp.x + 0.5, camp.z + 6.5], board: [board.x - 0.62, board.z - 0.62] };
      const p = L.places.find((q) => q.id === '${place}');
      const [x, z] = spots['${place}'] ?? [p.x + Math.min(24, p.radius * 0.4), p.z + Math.min(18, p.radius * 0.3)];
      s.player.teleport(x, z); s.player.update(0);
      const c = s.camera.position;
      if ('${place}' === 'board') s.player.lookAt(board.x, board.y + 1.35, board.z);
      else { const az = (${look || (place === 'station' ? 0 : 320)}) * rad, u = ${up} * rad; s.player.lookAt(c.x + Math.sin(az) * Math.cos(u) * 50, c.y + Math.sin(u) * 50, c.z - Math.cos(az) * Math.cos(u) * 50); }
    })()`);
    await sleep(settle);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 84 });
    writeFileSync(join(out, `${name}.jpg`), Buffer.from(data, 'base64'));
    console.log(name.padEnd(22), text ?? '', await cdp.eval(`(() => { const s = canopy.scene, w = s.weather, n = w.now, h = w.here; return [w.words, n.sky, h.tempC.toFixed(1) + 'C', h.windMs.toFixed(1) + 'm/s from ' + h.windFrom.toFixed(0), 'rain ' + h.rain.toFixed(2), 'snow ' + h.snowfall.toFixed(2), 'fog ' + h.fog.toFixed(2), n.pressure.toFixed(0) + ' ' + n.pressureTrend.toFixed(1), JSON.stringify(n.clouds, (k, v) => typeof v === 'number' ? (v > 0.02 ? +v.toFixed(2) : undefined) : v), s.fps + 'fps', w.station.reading(s.camera.position, s.player.forward3?.() ?? s.camera.getWorldDirection(s.camera.position.clone()))?.text ?? ''].join(' | '); })()`));
  }
  if (errors.length) console.log('ERRORS', [...new Set(errors)].slice(0, 5).join('\n'));
  cdp.ws.close();
} catch (err) {
  console.error(err);
} finally {
  cleanup();
  process.exit(0);
}
