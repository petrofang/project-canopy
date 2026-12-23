// The game's real atmosphere over a bare ring of hills, so the sky can be judged without loading the forest.
import * as THREE from 'three/webgpu';
import { altitudeOf, azimuthOf, calendarDate } from '../src/sky/Astronomy';
import { stage, WeatherModel, type SceneName } from '../src/nature/Weather';
import { lookOf } from '../src/sky/SkyWeather';
import { Atmosphere } from '../src/world/Atmosphere';
import { fbm } from '../src/world/TerrainMesh';

const renderer = new THREE.WebGPURenderer({ antialias: true, trackTimestamp: true });
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.08, 4200);
camera.position.set(0, 3, 0);
scene.add(camera);

/** Forested ridges out to where the game's backdrop ends. */
function hills(): THREE.Mesh {
  const g = new THREE.RingGeometry(2, 3300, 240, 70);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getZ(i)];
    const r = Math.hypot(x, z);
    const rise = Math.max(0, r - 60) / 1000;
    p.setY(i, Math.min(1.6, rise) ** 1.1 * 130 * fbm(x * 0.0016 + 9, z * 0.0016 + 4) + fbm(x * 0.03, z * 0.03) * Math.min(8, r * 0.02));
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x3f4a2c, roughness: 1 }));
  m.receiveShadow = true;
  return m;
}
scene.add(hills());

const atmosphere = new Atmosphere(scene, renderer);
atmosphere.preset = 'noon';

export interface SkyShot {
  /** Game day, 0 – 59 (0 = 20 March). */
  day: number;
  hour: number;
  /** Compass bearing and height of the view, degrees. */
  look: number;
  up?: number;
  fov?: number;
  clouds?: number;
  aurora?: number;
  /** Weather set by hand (see SCENES in nature/Weather), or `true` for what the date brings. */
  weather?: SceneName | true;
  /** Seconds let pass before the picture. */
  after?: number;
  figure?: string;
  guide?: boolean;
  meteor?: boolean;
  /** Aim at the moon instead. */
  moon?: boolean;
}

async function show(o: SkyShot) {
  const a = atmosphere;
  a.yearDay = o.day;
  a.phase = o.hour / 24;
  a.clouds = o.weather ? null : (o.clouds ?? 0.12);
  if (o.weather) a.look = lookOf(o.weather === true ? new WeatherModel(1337).at(o.day + (((o.hour / 24 - 0.25) % 1) + 1) % 1) : stage(o.weather, o.day + 0.3).weather);
  a.nightSky.aurora = o.aurora ?? null;
  a.nightSky.setGuide(o.guide ?? false);
  a.nightSky.showFigure(o.figure ?? null);
  const [az, up] = [THREE.MathUtils.degToRad(o.look), THREE.MathUtils.degToRad(o.up ?? 22)];
  a.update(o.after ?? 0, camera.position);
  a.phase = o.hour / 24;
  a.sunThrough = 1;
  const m = a.nightSky.ephemeris.moon.dir;
  camera.fov = o.fov ?? 68;
  camera.updateProjectionMatrix();
  camera.lookAt(camera.position.x + Math.sin(az) * Math.cos(up), camera.position.y + Math.sin(up), camera.position.z - Math.cos(az) * Math.cos(up));
  if (o.moon) camera.lookAt(camera.position.x + m.x, camera.position.y + m.y, camera.position.z + m.z);
  for (let i = 0; i < 30; i++) {
    if (o.meteor && i === 26) {
      a.nightSky.fallingStar();
      const { x, y, z } = (a.nightSky as unknown as { meteorTo: { value: THREE.Vector3 } }).meteorTo.value;
      camera.lookAt(camera.position.x + x, camera.position.y + y, camera.position.z + z);
    }
    a.update(0.016, camera.position);
    await renderer.renderAsync(scene, camera);
    await new Promise((r) => setTimeout(r, i > 26 ? 60 : 20));
  }
  const e = a.nightSky.ephemeris;
  const date = calendarDate(o.day);
  const seen = a.nightSky.constellationAt(camera.getWorldDirection(new THREE.Vector3()));
  const text = `${date.month}/${date.day} ${o.hour.toFixed(1)}h  look ${o.look}°  sun ${e.sunAltitude.toFixed(1)}°  moon ${e.moonAltitude.toFixed(0)}° at ${azimuthOf(e.moon.dir).toFixed(0)}° lit ${e.moonLit.toFixed(2)}  looking at ${seen ? `${seen.id} (${seen.separation.toFixed(1)}°)` : '-'}`;
  document.getElementById('label')!.textContent = text;
  return `${text}  ${e.planets.map((p) => `${p.id} ${altitudeOf(p.dir).toFixed(0)}/${azimuthOf(p.dir).toFixed(0)} m${p.magnitude.toFixed(1)}`).join('  ')}`;
}

/** Milliseconds of GPU time: the whole picture, then what each part of the sky adds to it. */
async function measure(rounds = 40) {
  const parts = [scene.getObjectByName('sky-dome')!, ...atmosphere.nightSky.group.children].filter((o) => o.visible);
  const best = new Map<string, number>();
  // The least of many frames, taken turn about: other work on the machine can only add time.
  for (let round = 0; round < rounds; round++) {
    for (const part of [null, ...parts]) {
      if (part) part.visible = false;
      renderer.render(scene, camera);
      const ms = (await renderer.resolveTimestampsAsync('render')) ?? NaN;
      const name = part?.name ?? 'all';
      best.set(name, Math.min(best.get(name) ?? Infinity, ms));
      if (part) part.visible = true;
    }
  }
  const all = best.get('all')!;
  return Object.fromEntries([...best].map(([name, ms]) => [name, Number((name === 'all' ? ms : all - ms).toFixed(2))]));
}

await renderer.init();
atmosphere.ready = true;
Object.assign(window, { sky: { show, measure, atmosphere, scene, camera, renderer } });
