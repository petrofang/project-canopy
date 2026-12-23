// Watches the hands turn the paper map: plays each movement frame by frame, at an even 60 frames a second whatever the
// machine is doing, and lays the frames out as contact sheets.
//   node tests/map-hands.mjs [movements…] [--video] [--frames]      Pictures go to SMOKE_SCREENSHOTS, or dist-ssr/map-hands.
// --video also records everything in real time as map-hands.webm; --frames saves each frame full size.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'vite';

const out = (process.env.SMOKE_SCREENSHOTS ??= 'dist-ssr/map-hands');
mkdirSync(out, { recursive: true });
const { cleanup, launch, sleep, waitFor } = await import('./browser.mjs');

const args = process.argv.slice(2);
const wanted = args.filter((a) => !a.startsWith('--'));
const RAD = 'Math.PI / 180';

/** `start` sets the scene, `during(t)` acts at time t (s). Frames are kept every `every` sixtieths. */
const MOVES = {
  'turn-right': { seconds: 2.9, every: 6, start: `map.fit()`, during: `if (first) map.grips.turnTo(180 * ${RAD}, false)` },
  'turn-left': { seconds: 2.9, every: 6, start: `map.fit()`, during: `if (first) map.grips.turnTo(-180 * ${RAD}, false)` },
  'slow-drag-right': { seconds: 5.2, every: 8, start: `map.fit()`, during: `drag(t, 4.6, (t) => -20 + 180 * t / 4.6)` },
  'slow-drag-left': { seconds: 5.2, every: 8, start: `map.fit()`, during: `drag(t, 4.6, (t) => 200 - 180 * t / 4.6)` },
  'quick-drag': { seconds: 1.6, every: 3, start: `map.fit()`, during: `drag(t, 0.5, (t) => 20 + 160 * (t / 0.5) ** 2 * (3 - 2 * t / 0.5))` },
  'small-turn': { seconds: 1.6, every: 4, start: `map.fit()`, during: `if (first || (t > 0.1 && t < 0.3 && n % 2 === 0)) map.key({ code: 'KeyE' })` },
  'key-held': { seconds: 2.4, every: 5, start: `map.fit()`, during: `if (t < 1.4 && n % 2 === 0) map.key({ code: 'KeyQ' })` },
  'north-up': { seconds: 2.4, every: 5, start: `map.look(0, 100, map.fitScale, 137)`, during: `if (first) map.northUp()` },
  'zoom-in-out': { seconds: 3.4, every: 7, start: `map.fit()`, during: `if (n % 9 === 0 && t < 3.1) map.zoomAt(700, 500, Math.exp(t < 1.5 ? 0.16 : -0.16))` },
  pan: { seconds: 4, every: 8, start: `map.look(0, 100, map.fitScale * 1.25)`, during: `carry(t, 3.4, (t) => [800 + 420 * Math.sin(t * 1.85), 420 + 330 * Math.sin(t * 2.9)])` },
  open: { seconds: 1.3, every: 3, start: `map.isOpen = false; map.look(0, 100, map.fitScale); map.open()`, during: `` },
  fold: { seconds: 0.6, every: 1, start: `map.look(0, 100, map.fitScale)`, during: `if (first) map.close()`, after: `map.open()` },
  'open-turned': { seconds: 1.3, every: 3, start: `map.isOpen = false; map.look(0, 100, map.fitScale, 70); map.open()`, during: `` },
  lower: { seconds: 1.6, every: 3, start: `map.look(0, 100, map.fitScale)`, during: `if (first || n === 48) map.key({ code: 'Space', preventDefault() {} })` },
  'zoom-to-corner': { seconds: 2.6, every: 5, start: `map.look(0, 100, map.fitScale, 20)`, during: `if (n % 7 === 0 && t < 2.3) map.zoomAt(1100, 620, Math.exp(t < 1.1 ? 0.16 : -0.16))` },
  'lower-close': { seconds: 1.9, every: 4, start: `map.look(-300, -200, 1.6, 35)`, during: `if (first || n === 60) map.key({ code: 'Space', preventDefault() {} })` },
  cursor: { seconds: 2.6, every: 5, start: `map.fit()`, during: `map.move({ offsetX: 560 - 160 * Math.min(1, t / 0.8), offsetY: 610 + 70 * Math.max(0, t - 0.8) })`, after: `map.cursor = null` },
};

const LAB = `(() => {
  const { map } = viewer;
  map.canvas.setPointerCapture = () => undefined;
  const live = map.ask.bind(map);
  const W = 1600, H = 900;
  const frame = document.createElement('canvas');
  frame.width = W; frame.height = H;
  const f = frame.getContext('2d');
  let mouse = null;
  const at = (type, x, y, button) => map[type]({ offsetX: x, offsetY: y, button, pointerId: 1 });
  const go = (t, until, place, button) => {
    const [x, y] = place(Math.min(t, until));
    if (!mouse && t < until) { at('down', x, y, button); mouse = true; }
    else if (mouse) at('move', x, y);
    if (mouse && t >= until) { at('up', x, y, button); mouse = null; }
  };
  const drag = (t, until, angle) => go(t, until, (t) => { const a = angle(t) * ${RAD}; return [W / 2 + Math.cos(a) * 300, H / 2 + Math.sin(a) * 300]; }, 2);
  const carry = (t, until, place) => go(t, until, place, 0);
  const show = () => {
    f.fillStyle = '#5d6b4a';
    f.fillRect(0, 0, W, H);
    f.drawImage(map.canvas, 0, 0, W, H);
    if (map.cursor) { f.fillStyle = '#d22'; f.beginPath(); f.arc(map.cursor.x, map.cursor.y, 9, 0, 7); f.fill(); }
  };
  const compile = (code) => new Function('map', 't', 'n', 'first', 'drag', 'carry', code);
  let time = 1e6;
  window.lab = {
    frame,
    sheet(m, big) {
      const run = compile(m.during), n = Math.round(m.seconds * 60), shots = Math.floor((n - 1) / m.every) + 1;
      const cols = 5, w = 440, h = 248, rows = Math.ceil(shots / cols);
      const c = document.createElement('canvas');
      c.width = cols * w; c.height = rows * h;
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      map.ask = () => undefined;
      map.cursor = null; map.motion = null; map.clock = 0; mouse = null;
      new Function('map', m.start)(map);
      const full = [];
      for (let i = 0, s = 0; i < n; i++) {
        time += 1000 / 60;
        run(map, i / 60, i, i === 0, drag, carry);
        map.render(time);
        if (i % m.every) continue;
        show();
        const x = (s % cols) * w, y = Math.floor(s / cols) * h;
        g.drawImage(frame, x, y, w - 4, h - 4);
        g.fillStyle = '#fff'; g.font = '15px sans-serif';
        g.fillText((i / 60).toFixed(2) + ' s   ' + (map.view.turn * 180 / Math.PI).toFixed(0) + '\\u00b0', x + 8, y + 18);
        if (big) full.push(frame.toDataURL('image/jpeg', 0.85));
        s++;
      }
      if (m.after) new Function('map', m.after)(map);
      map.ask = live;
      return { sheet: c.toDataURL('image/jpeg', 0.88), full };
    },
    async film(moves) {
      const rec = new MediaRecorder(frame.captureStream(60), { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 9e6 });
      const parts = [];
      rec.ondataavailable = (e) => parts.push(e.data);
      map.ask = () => undefined;
      map.cursor = null;
      rec.start();
      for (const m of moves) {
        mouse = null;
        const run = compile(m.during);
        new Function('map', m.start)(map);
        await new Promise((done) => {
          let from = 0, n = 0;
          const tick = (now) => {
            from ||= now;
            const t = (now - from) / 1000;
            for (; n <= t * 60; n++) run(map, n / 60, n, n === 0, drag, carry);
            map.render(now);
            show();
            t < m.seconds + 0.35 ? requestAnimationFrame(tick) : done();
          };
          requestAnimationFrame(tick);
        });
        if (m.after) new Function('map', m.after)(map);
      }
      rec.stop();
      await new Promise((r) => (rec.onstop = r));
      map.ask = live;
      const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
      let s = '';
      for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return btoa(s);
    },
  };
})()`;

let failed = false;
try {
  await build({ logLevel: 'error', build: { target: 'es2022', outDir: 'dist', rollupOptions: { input: ['index.html', 'tests/map-viewer.html'] } } });
  const { cdp, errors } = await launch();
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${process.env.SMOKE_APP_PORT ?? 4174}/tests/map-viewer.html` });
  await waitFor(() => cdp.eval('!!window.viewer'), 120000, 'map viewer');
  await sleep(1500);
  await cdp.eval(LAB);
  const save = (name, url) => writeFileSync(join(out, name), Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
  const chosen = Object.entries(MOVES).filter(([name]) => !wanted.length || wanted.includes(name));
  for (const [name, m] of chosen) {
    const r = await cdp.eval(`lab.sheet(${JSON.stringify(m)}, ${args.includes('--frames')})`);
    save(`${name}.jpg`, r.sheet);
    r.full.forEach((u, i) => save(`${name}-${String(i).padStart(2, '0')}.jpg`, u));
    console.log(name);
  }
  if (args.includes('--video')) {
    save('map-hands.webm', ',' + (await cdp.eval(`lab.film(${JSON.stringify(chosen.map(([, m]) => m))})`)));
    console.log('map-hands.webm');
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
