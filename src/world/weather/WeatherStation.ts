import * as THREE from 'three/webgpu';
import { attribute, mix, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { snowMask } from '../GroundMaterial';

/** Where Maren set it up, from the station's hearth (m), and which way it looks: back toward the camp, out of the sun. */
const PLACE = { x: 3.1, z: 3.0 };
const FACING = Math.atan2(-PLACE.x, -PLACE.z);
/** Range of the barometer's dial (hPa) and the turn of its hand from end to end. */
const [LOW, HIGH, SWEEP] = [960, 1050, 300];
/** Range of the thermometer (C) and the height of its scale (m). */
const [COLD, HOT, TUBE] = [-36, 40, 0.3];
/** Dials can be read from this near (m). */
const READING = 2.6;

interface Ground {
  heightAt(x: number, z: number): number;
}

/** Turn of the barometer's hand (degrees clockwise from straight up) at a pressure. */
export const barometerTurn = (hPa: number): number => (Math.min(HIGH, Math.max(LOW, hPa)) - LOW) * (SWEEP / (HIGH - LOW)) - SWEEP / 2;
/** Height of the thermometer's column as a share of its scale. */
export const columnShare = (c: number): number => (Math.min(HOT, Math.max(COLD, c)) - COLD) / (HOT - COLD);

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const INK = '#2a2219';
const PAPER = '#e6ddc6';
const SERIF = 'Georgia, "Times New Roman", serif';

/** An aneroid's dial, words and all. The words are tradition; the numbers are what to read. */
const barometerFace = () =>
  canvas(512, 512, (g) => {
    g.fillStyle = PAPER;
    g.fillRect(0, 0, 512, 512);
    g.translate(256, 256);
    g.strokeStyle = g.fillStyle = INK;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(0, 0, 214, 0, 7);
    g.stroke();
    for (let p = LOW; p <= HIGH; p++) {
      const a = (barometerTurn(p) * Math.PI) / 180;
      const inner = p % 10 === 0 ? 186 : p % 5 === 0 ? 196 : 204;
      g.lineWidth = p % 10 === 0 ? 4 : 1.6;
      g.beginPath();
      g.moveTo(Math.sin(a) * 214, -Math.cos(a) * 214);
      g.lineTo(Math.sin(a) * inner, -Math.cos(a) * inner);
      g.stroke();
      if (p % 10) continue;
      g.font = `bold 27px ${SERIF}`;
      g.fillText(String(p), Math.sin(a) * 158, -Math.cos(a) * 158);
    }
    g.font = `22px ${SERIF}`;
    for (const [p, word] of [[974, 'Stormy'], [990, 'Rain'], [1005, 'Change'], [1020, 'Fair'], [1036, 'Very dry']] as const) {
      const a = (barometerTurn(p) * Math.PI) / 180;
      g.save();
      g.translate(Math.sin(a) * 112, -Math.cos(a) * 112);
      g.rotate(Math.abs(a) > Math.PI / 2 ? a + Math.PI : a);
      g.fillText(word, 0, 0);
      g.restore();
    }
    g.font = `italic 19px ${SERIF}`;
    g.fillText('hPa at sea level', 0, 196);
    g.fillText('set for 300 m   M. T.', 0, 66);
  });

const thermometerFace = () =>
  canvas(192, 640, (g) => {
    g.fillStyle = PAPER;
    g.fillRect(0, 0, 192, 640);
    g.strokeStyle = g.fillStyle = INK;
    g.textBaseline = 'middle';
    // The scale fills the middle 0.3 m of a 0.36 m plate.
    const y = (c: number) => 640 - (0.045 / 0.36 + columnShare(c) * (TUBE / 0.36)) * 640;
    g.font = `bold 26px ${SERIF}`;
    g.textAlign = 'right';
    g.fillText('F', 52, 18);
    g.textAlign = 'left';
    g.fillText('C', 142, 18);
    for (let c = COLD; c <= HOT; c += 2) {
      const major = c % 10 === 0;
      g.lineWidth = major ? 3 : 1.4;
      g.beginPath();
      g.moveTo(112, y(c));
      g.lineTo(major ? 134 : 124, y(c));
      g.stroke();
      g.font = `bold 23px ${SERIF}`;
      if (major) g.fillText(String(c), 139, y(c));
    }
    g.textAlign = 'right';
    for (let f = -30; f <= 104; f += 2) {
      const major = f % 20 === 0;
      const at = y((f - 32) / 1.8);
      g.lineWidth = major ? 3 : f % 10 === 0 ? 2 : 1;
      g.beginPath();
      g.moveTo(80, at);
      g.lineTo(major ? 58 : f % 10 === 0 ? 64 : 71, at);
      g.stroke();
      if (major) g.fillText(String(f), 53, at);
    }
  });

/** A weather board and a wind vane, showing the true weather to anyone who walks up and looks. */
export class WeatherStation {
  readonly group = new THREE.Group();
  /** What the player must walk round. */
  readonly obstacles: ReadonlyArray<{ x: number; z: number; radius: number }>;
  private readonly hand: THREE.Mesh;
  /** Brass hand left where the glass stood at dawn, so that the change since can be seen at a glance. */
  private readonly marker: THREE.Mesh;
  private readonly column: THREE.Mesh;
  private readonly vane = new THREE.Group();
  private readonly dial = new THREE.Vector3();
  private readonly tube = new THREE.Vector3();
  private readonly top = new THREE.Vector3();
  private readonly toward = new THREE.Vector3();
  private turn = 0;
  private swing = 0;
  private hPa = 1015;
  private trend = 0;
  private tempC = 10;
  private from = 270;

  constructor(terrain: Ground, camp: { x: number; z: number }) {
    const x = camp.x + PLACE.x;
    const z = camp.z + PLACE.z;
    const base = terrain.heightAt(x, z);
    this.obstacles = [{ x, z, radius: 0.42 }];
    this.group.position.set(x, base, z);
    this.group.name = 'weather-station';

    const parts: THREE.BufferGeometry[] = [];
    const add = (g: THREE.BufferGeometry, color: string, at: [number, number, number], turn: [number, number, number] = [0, 0, 0], open = 1) => {
      const n = g.index ? g.toNonIndexed() : g;
      n.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1)));
      const c = new THREE.Color(color);
      const count = n.attributes.position.count;
      const col = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        const k = 0.9 + 0.2 * Math.abs(Math.sin(n.attributes.position.getX(i) * 91 + n.attributes.position.getY(i) * 37));
        col.set([c.r * k, c.g * k, c.b * k, open], i * 4);
      }
      n.setAttribute('paint', new THREE.BufferAttribute(col, 4));
      parts.push(n);
    };
    const wood = '#6f5d47';
    const pale = '#8b7a60';
    const brass = '#9c7b3a';
    // Two posts, a boarded back and a small pitched roof.
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.07, 1.95, 0.07), wood, [s * 0.36, 0.875, -0.05]);
    for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(0.66, 0.112, 0.02), i % 2 ? pale : wood, [0, 1.17 + i * 0.116, -0.055]);
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.98, 0.022, 0.3), wood, [0, 1.8, s * 0.105 - 0.02], [s * 0.6, 0, 0]);
    // The barometer's case, and the plate behind the thermometer.
    add(new THREE.CylinderGeometry(0.128, 0.135, 0.05, 40).rotateX(Math.PI / 2), brass, [-0.15, 1.35, -0.018], [0, 0, 0], 0);
    add(new THREE.TorusGeometry(0.122, 0.01, 8, 48), brass, [-0.15, 1.35, 0.01], [0, 0, 0], 0);
    add(new THREE.BoxGeometry(0.128, 0.38, 0.016), '#4d3b29', [0.17, 1.35, -0.036], [0, 0, 0], 0);
    // The mast behind, with arms pointing to true north, east, south and west.
    add(new THREE.CylinderGeometry(0.018, 0.028, 3.7, 8), pale, [0.62, 1.75, -0.05]);
    const mast = new THREE.Vector3(0.62, 3.42, -0.05);
    const iron = '#35322e';
    for (const deg of [0, 90, 180, 270]) {
      const a = (deg * Math.PI) / 180 + FACING;
      const [ax, az] = [Math.sin(a), -Math.cos(a)];
      add(new THREE.BoxGeometry(0.012, 0.012, 0.3), iron, [mast.x + ax * 0.15, mast.y, mast.z + az * 0.15], [0, -a, 0], 0);
      if (deg === 0) {
        // Only north wears its letter.
        const at = (u: number, v: number): [number, number, number] => [mast.x + ax * 0.36 + Math.cos(a) * u, mast.y + v, mast.z + az * 0.36 + Math.sin(a) * u];
        for (const u of [-0.045, 0.045]) add(new THREE.BoxGeometry(0.018, 0.13, 0.012), iron, at(u, 0), [0, -a, 0], 0);
        add(new THREE.BoxGeometry(0.018, 0.15, 0.012), iron, at(0, 0), [0, -a, 0.62], 0);
      }
    }
    const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.82 });
    const paint = attribute<'vec4'>('paint', 'vec4');
    material.colorNode = mix(paint.rgb, vec3(0.78, 0.82, 0.88), snowMask().mul(paint.w));
    const body = new THREE.Mesh(mergeGeometries(parts.map((p) => (p.deleteAttribute('uv'), p))), material);
    body.castShadow = body.receiveShadow = true;

    const face = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, roughness: 0.38 });
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.117, 48), face(barometerFace()));
    dial.position.set(-0.15, 1.35, 0.009);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.108, 0.36), face(thermometerFace()));
    plate.position.set(0.17, 1.35, -0.027);

    const pointer = (length: number, width: number, color: number) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([-width, -length * 0.25, 0, width, -length * 0.25, 0, width * 0.8, length * 0.72, 0, -width * 0.8, length * 0.72, 0, 0, length, 0], 3));
      g.setIndex([0, 1, 2, 0, 2, 3, 3, 2, 4]);
      g.computeVertexNormals();
      return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.4 }));
    };
    this.marker = pointer(0.098, 0.0026, 0xb58a35);
    this.marker.position.set(-0.15, 1.35, 0.012);
    this.hand = pointer(0.1, 0.0032, 0x14120f);
    this.hand.position.set(-0.15, 1.35, 0.015);
    this.column = new THREE.Mesh(new THREE.BoxGeometry(0.0055, 1, 0.003).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0xa3231a, roughness: 0.25 }));
    this.column.position.set(0.17, 1.17 + 0.01, -0.024);

    const vaneParts = [
      new THREE.BoxGeometry(0.014, 0.014, 0.62).translate(0, 0.12, 0.02),
      new THREE.ConeGeometry(0.035, 0.12, 8).rotateX(-Math.PI / 2).translate(0, 0.12, -0.34),
      new THREE.BoxGeometry(0.006, 0.17, 0.2).translate(0, 0.14, 0.3),
      new THREE.CylinderGeometry(0.009, 0.009, 0.16, 6).translate(0, 0.04, 0),
    ].map((g) => g.toNonIndexed());
    const arrow = new THREE.Mesh(mergeGeometries(vaneParts), new THREE.MeshStandardMaterial({ color: 0x4a4038, roughness: 0.6, metalness: 0.3 }));
    arrow.castShadow = true;
    this.vane.add(arrow);
    this.vane.position.copy(mast).setY(3.6);

    this.group.rotation.y = FACING;
    this.group.add(body, dial, plate, this.marker, this.hand, this.column, this.vane);
    this.group.updateMatrixWorld(true);
    this.dial.set(-0.15, 1.35, 0.01).applyMatrix4(this.group.matrixWorld);
    this.tube.set(0.17, 1.35, 0).applyMatrix4(this.group.matrixWorld);
    this.top.set(mast.x, 3.7, mast.z).applyMatrix4(this.group.matrixWorld);
  }

  /** Shows the weather. `dawn` is where the barometer stood this morning; `gust` jostles the vane. */
  update(dt: number, w: { pressure: number; pressureTrend: number; tempC: number; windFrom: number; windMs: number }, dawn: number, gust: number): void {
    this.hPa = w.pressure;
    this.trend = w.pressureTrend;
    this.tempC = w.tempC;
    this.from = w.windFrom;
    this.hand.rotation.z = (-barometerTurn(w.pressure) * Math.PI) / 180;
    this.marker.rotation.z = (-barometerTurn(dawn) * Math.PI) / 180;
    this.column.scale.y = Math.max(0.01, 0.035 + columnShare(w.tempC) * TUBE - 0.01);
    // The arrow's head points into the wind; in a calm it stays where the last breath left it.
    const push = Math.min(1, w.windMs / 2.5);
    const wander = Math.sin(performance.now() * 0.0013) * 0.13 + Math.sin(performance.now() * 0.0031) * 0.07;
    const target = (-w.windFrom * Math.PI) / 180 + wander * gust;
    const off = Math.atan2(Math.sin(target - this.turn), Math.cos(target - this.turn));
    this.swing += (off * 5 * push - this.swing * (1.4 + push)) * Math.min(0.05, dt);
    this.turn += this.swing * Math.min(0.05, dt) * 2.2;
    this.vane.rotation.y = this.turn - FACING;
  }

  /** Puts everything where it belongs at once, after time has been skipped. */
  settle(windFrom: number): void {
    this.turn = (-windFrom * Math.PI) / 180;
    this.swing = 0;
  }

  /** The instrument someone is looking at from close by, and what it says; null when none. */
  reading(eye: THREE.Vector3, ahead: THREE.Vector3): { id: 'barometer' | 'thermometer' | 'wind_vane'; text: string } | null {
    const seen = (at: THREE.Vector3, range: number, spread: number) => {
      const d = this.toward.copy(at).sub(eye).length();
      return d < range && this.toward.dot(ahead) / d > Math.cos(Math.atan2(spread, d));
    };
    if (seen(this.dial, READING, 0.15)) {
      const t = this.trend;
      const way = t < -3 ? 'falling fast' : t < -0.8 ? 'falling' : t > 3 ? 'rising fast' : t > 0.8 ? 'rising' : 'steady';
      return { id: 'barometer', text: `${Math.round(this.hPa)} hPa, ${way}` };
    }
    if (seen(this.tube, READING, 0.12)) return { id: 'thermometer', text: `${Math.round(this.tempC)} °C (${Math.round(this.tempC * 1.8 + 32)} °F)` };
    if (seen(this.top, 14, 0.5)) return { id: 'wind_vane', text: `Wind from the ${compassPoint(this.from)}` };
    return null;
  }
}

const POINTS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
export const compassPoint = (deg: number): string => POINTS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
