// Photographs the sky at set dates and hours.
//   node tests/sky-viewer.mjs [names…] [--day=22 --hour=21 --look=180 --up=30 --fov=68 --clouds=0.1 --aurora=1 --figure=Ori --guide --name=test]
//   --measure prints the cost of the sky for each picture.
//   --game takes the same pictures in the real game, from the meadow by the stream (or --place=summit).
// Pictures go to SMOKE_SCREENSHOTS, or dist-ssr/sky/shots (git-ignored) by default.
import { mkdirSync } from 'node:fs';
import { build } from 'vite';

process.env.SMOKE_SCREENSHOTS ??= 'dist-ssr/sky/shots';
mkdirSync(process.env.SMOKE_SCREENSHOTS, { recursive: true });
const { cleanup, launch, sleep, waitFor } = await import('./browser.mjs');

// Days: 7 = early May, 22 = early August, 37 = early November, 52 = early February.
const SHOTS = {
  'spring-north': { day: 6, hour: 21, look: 0, up: 34 },
  'spring-south': { day: 6, hour: 21, look: 180, up: 34 },
  'summer-north': { day: 22, hour: 21.5, look: 0, up: 34, aurora: 0 },
  'summer-south': { day: 22, hour: 21.5, look: 180, up: 34 },
  'autumn-north': { day: 36, hour: 21, look: 0, up: 34 },
  'autumn-south': { day: 36, hour: 21, look: 180, up: 34 },
  'winter-north': { day: 51, hour: 21, look: 0, up: 34 },
  'winter-south': { day: 51, hour: 21, look: 180, up: 34 },
  'first-light': { day: 4, hour: 4.35, look: 82, up: 14 },
  dawn: { day: 4, hour: 5.5, look: 82, up: 14, clouds: 0.35 },
  noon: { day: 10, hour: 12, look: 330, up: 20, clouds: 0.35 },
  afternoon: { day: 18, hour: 16, look: 250, up: 24, clouds: 0.3 },
  sunset: { day: 30, hour: 18.05, look: 268, up: 12, clouds: 0.35 },
  'belt-of-venus': { day: 30, hour: 18.3, look: 90, up: 12, clouds: 0.05 },
  dusk: { day: 30, hour: 18.6, look: 268, up: 14, clouds: 0.3 },
  'blue-hour': { day: 30, hour: 19.0, look: 262, up: 16, clouds: 0.12 },
  'moon-full': { day: 41, hour: 20, look: 90, up: 28 },
  'moonlit-land': { day: 41, hour: 23.9, look: 0, up: 2 },
  'moon-rising': { day: 41, hour: 17.6, moon: true, below: 6 },
  'moon-half': { day: 37, hour: 19, moon: true, below: 12 },
  'moon-thin': { day: 32, hour: 18.2, moon: true, below: 4 },
  'moon-crescent': { day: 30, hour: 18.9, look: 235, up: 10 },
  'milky-way': { day: 25, hour: 21.4, look: 200, up: 32, clouds: 0 },
  'milky-way-cygnus': { day: 25, hour: 21.4, look: 200, up: 72, clouds: 0 },
  aurora: { day: 34, hour: 22, look: 350, up: 18, aurora: 1, clouds: 0.05 },
  orion: { day: 51, hour: 21, look: 185, up: 42, fov: 40, figure: 'Ori' },
  guide: { day: 22, hour: 22, look: 0, up: 45, fov: 80, guide: true, clouds: 0, aurora: 0 },
  meteor: { day: 23, hour: 23, look: 40, up: 40, meteor: true },
  'moon-day2': { day: 2, hour: 19.6, moon: true, fov: 3, clouds: 0 },
  'moon-day4-afternoon': { day: 4, hour: 15.5, moon: true, fov: 3, clouds: 0 },
  'moon-day4-late': { day: 4, hour: 23, moon: true, fov: 3, clouds: 0 },
  'moon-day11-rising': { day: 11, hour: 19.2, moon: true, fov: 3, clouds: 0 },
  'moon-day11-high': { day: 11, hour: 0.2, moon: true, fov: 3, clouds: 0 },
  'moon-day18-morning': { day: 18, hour: 5.9, moon: true, fov: 3, clouds: 0 },
  'moon-by-day': { day: 5, hour: 16, look: 120, up: 34, clouds: 0.1 },
  pointers: { day: 6, hour: 20.9, look: 5, up: 58, clouds: 0 },
  overcast: { day: 12, hour: 14, look: 200, up: 20, weather: 'overcast' },
  // Weather: every kind of sky the lessons ask one to read.
  'w-mares_tails': { day: 22, hour: 15, look: 250, up: 32, weather: 'mares_tails' },
  'w-mackerel': { day: 22, hour: 10, look: 150, up: 36, weather: 'mackerel' },
  'w-halo': { day: 22, hour: 12, look: 180, up: 44, weather: 'halo' },
  'w-altostratus': { day: 22, hour: 14, look: 215, up: 34, weather: 'altostratus' },
  'w-overcast': { day: 22, hour: 13, look: 200, up: 22, weather: 'overcast' },
  'w-fair': { day: 22, hour: 13.5, look: 320, up: 24, weather: 'fair' },
  'w-towering': { day: 22, hour: 15, look: 285, up: 18, weather: 'towering' },
  'w-lenticular': { day: 22, hour: 16, look: 310, up: 18, weather: 'lenticular' },
  'w-rain': { day: 22, hour: 12, look: 200, up: 16, weather: 'rain' },
  'w-thunderstorm': { day: 22, hour: 16, look: 265, up: 16, weather: 'thunderstorm' },
  'w-clearing': { day: 22, hour: 18, look: 95, up: 20, weather: 'clearing' },
  'w-snow': { day: 22, hour: 12, look: 200, up: 16, weather: 'snow' },
  'w-halo-moon': { day: 41, hour: 21, look: 105, up: 36, weather: 'halo' },
  'w-fair-dusk': { day: 30, hour: 18.3, look: 262, up: 14, weather: 'fair' },
  'w-mackerel-dusk': { day: 30, hour: 18.1, look: 262, up: 20, weather: 'mackerel' },
};

const args = process.argv.slice(2);
const names = args.filter((a) => !a.startsWith('--'));
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v === undefined ? true : Number.isNaN(Number(v)) ? v : Number(v)]; }));
const shots = flags.day === undefined ? Object.entries(SHOTS).filter(([n]) => !names.length || names.includes(n)) : [[flags.name ?? 'custom', flags]];

let failed = false;
try {
  if (!flags.nobuild) await build({ logLevel: 'error', build: { target: 'es2022', rollupOptions: { input: ['index.html', 'tests/sky-viewer.html'] } } });
  const { cdp, errors } = await launch();
  if (flags.game) {
    await waitFor(() => cdp.eval(`/Renderer ready/.test(document.querySelector('.loading-note')?.textContent ?? '')`), 120000, '3D renderer');
    await cdp.eval(`document.querySelector('[data-choice="sandbox"]').click()`);
    await waitFor(() => cdp.eval('!!window.canopy?.hud'), 20000, 'HUD');
    await cdp.eval(`canopy.hud.hidePause(); document.querySelector('.tutorial')?.classList.add('hidden')`);
    for (const [name, o] of shots) {
      const text = await cdp.eval(`(() => {
        const o = ${JSON.stringify(o)}, s = canopy.scene, a = s.atmosphere, p = s.player, rad = Math.PI / 180;
        canopy.sim.day = Math.floor(o.day); s.syncFromSim();
        a.preset = 'noon'; a.yearDay = o.day; a.phase = o.hour / 24; a.clouds = o.weather ? null : (o.clouds ?? 0.12); s.weather?.force(o.weather ?? null); a.nightSky.aurora = o.aurora ?? null;
        const at = ${JSON.stringify(flags.place ?? '')} ? s.terrain.land.place(${JSON.stringify(flags.place ?? '')}) : { x: -20, z: -60 };
        p.teleport(at.x, at.z); p.update(0);
        // Pointed at the moon, with the land left in the lower part of the picture.
        const e = a.nightSky.ephemeris; e.update(o.day, o.hour / 24);
        const m = o.moon && e.moon.dir, up = m ? Math.asin(m.y) - (o.below ?? 0) * rad : (o.up ?? 20) * rad, az = m ? Math.atan2(m.x, -m.z) : o.look * rad, c = s.camera.position;
        p.lookAt(c.x + Math.sin(az) * Math.cos(up) * 50, c.y + Math.sin(up) * 50, c.z - Math.cos(az) * Math.cos(up) * 50);
        return 'sun ' + e.sunAltitude.toFixed(1) + ', moon ' + e.moonAltitude.toFixed(1) + ' up, ' + Math.round(e.moonLit * 100) + '% lit';
      })()`);
      await sleep(2800);
      console.log(name.padEnd(18), text, await cdp.eval('canopy.scene.fps'), 'fps');
      await cdp.screenshot(`game-${name}`);
    }
  } else {
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${process.env.SMOKE_APP_PORT ?? 4174}/tests/sky-viewer.html` });
    await waitFor(() => cdp.eval('!!window.sky'), 60000, 'sky viewer').catch((err) => { console.error(errors.join('\n')); throw err; });
    for (const [name, shot] of shots) {
      console.log(name.padEnd(18), await cdp.eval(`sky.show(${JSON.stringify(shot)})`));
      await cdp.screenshot(name);
      if (flags.measure) console.log('  ms a frame', JSON.stringify(await cdp.eval('sky.measure()')));
    }
  }
  if (errors.length) {
    failed = true;
    console.error([...new Set(errors)].slice(0, 6).join('\n'));
  }
} catch (err) {
  failed = true;
  console.error(err);
} finally {
  cleanup();
}
process.exit(failed ? 1 : 0);
