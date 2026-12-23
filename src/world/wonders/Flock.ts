import * as THREE from 'three/webgpu';
import { abs, attribute, cos, faceDirection, float, normalGeometry, positionGeometry, sign, sin, transformNormalToView, varying, vec3, vertexColor } from 'three/tsl';
import type { Node } from 'three/webgpu';

type V3 = Node<'vec3'>;

/**
 * Many small rigid bodies with hinged wings in one draw call: hawks, geese, mayflies, leaves. Each has a place, a
 * heading and a wing angle; the graphics card does the turning. Models face +Z, and `wing` on the geometry runs from 0
 * at the shoulder to ±1 at the tip.
 */
export class Flock {
  readonly mesh: THREE.Mesh;
  private readonly place: THREE.InstancedBufferAttribute;
  private readonly turn: THREE.InstancedBufferAttribute;
  private readonly tint: THREE.InstancedBufferAttribute;
  private readonly geometry: THREE.InstancedBufferGeometry;

  /** @param through daylight showing through thin wings from behind, for birds seen against the sky */
  constructor(name: string, model: THREE.BufferGeometry, capacity: number, material: THREE.MeshStandardNodeMaterial | THREE.MeshBasicNodeMaterial, shoulder = 0, through: Node<'float'> | null = null) {
    const g = new THREE.InstancedBufferGeometry();
    g.index = model.index;
    for (const [key, a] of Object.entries(model.attributes)) g.setAttribute(key, a as THREE.BufferAttribute);
    const n = model.attributes.position.count;
    if (!model.attributes.wing) g.setAttribute('wing', new THREE.BufferAttribute(new Float32Array(n), 1));
    if (!model.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    const make = (size: number, fill = 0) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size).fill(fill), size);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.place = make(4);
    this.turn = make(4);
    this.tint = make(3, 1);
    g.setAttribute('iPlace', this.place);
    g.setAttribute('iTurn', this.turn);
    g.setAttribute('iTint', this.tint);
    g.instanceCount = 0;
    this.geometry = g;

    const place = attribute<'vec4'>('iPlace', 'vec4');
    const turn = attribute<'vec4'>('iTurn', 'vec4');
    const wing = attribute<'float'>('wing', 'float');
    const rotate = (v: V3): V3 => {
      const [cy, sy, cp, sp, cr, sr] = [cos(turn.x), sin(turn.x), cos(turn.y), sin(turn.y), cos(turn.z), sin(turn.z)];
      const a = vec3(v.x.mul(cr).sub(v.y.mul(sr)), v.x.mul(sr).add(v.y.mul(cr)), v.z);
      const b = vec3(a.x, a.y.mul(cp).sub(a.z.mul(sp)), a.y.mul(sp).add(a.z.mul(cp)));
      return vec3(b.x.mul(cy).add(b.z.mul(sy)), b.y, b.z.mul(cy).sub(b.x.mul(sy))) as unknown as V3;
    };
    const p = positionGeometry;
    const side = sign(wing);
    const out = p.x.mul(side).sub(shoulder).max(0);
    // The outer wing lags the inner a little, so the beat travels to the tip.
    const angle = turn.w.mul(float(0.8).add(abs(wing).mul(0.35)));
    const hinged = vec3(side.mul(out.mul(cos(angle)).add(shoulder)), p.y.add(out.mul(sin(angle))), p.z);
    const body = wing.equal(0).select(p, hinged) as unknown as V3;
    material.positionNode = rotate(body.mul(place.w) as unknown as V3).add(place.xyz);
    if ('roughness' in material) material.normalNode = varying(transformNormalToView(rotate(normalGeometry as unknown as V3))).normalize().mul(faceDirection);
    const own = material.colorNode as unknown as V3 | null;
    const paint = vertexColor().rgb.mul(varying(attribute<'vec3'>('iTint', 'vec3')));
    material.colorNode = own ? paint.mul(own) : paint;
    if (through && 'emissive' in material) material.emissiveNode = paint.mul(through) as never;

    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
  }

  /** @param flap wing angle above the level (radians) */
  set(i: number, x: number, y: number, z: number, scale: number, yaw: number, pitch = 0, roll = 0, flap = 0): void {
    const p = this.place.array;
    const t = this.turn.array;
    const o = i * 4;
    p[o] = x;
    p[o + 1] = y;
    p[o + 2] = z;
    p[o + 3] = scale;
    t[o] = yaw;
    t[o + 1] = pitch;
    t[o + 2] = roll;
    t[o + 3] = flap;
  }

  paint(i: number, r: number, g: number, b: number): void {
    this.tint.setXYZ(i, r, g, b);
    this.tint.needsUpdate = true;
  }

  commit(count: number): void {
    this.geometry.instanceCount = count;
    this.mesh.visible = count > 0;
    if (!count) return;
    for (const a of [this.place, this.turn]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, count * 4);
      a.needsUpdate = true;
    }
  }
}

type Rgb = [number, number, number];
const scratch = new THREE.Color();
export const rgb = (hex: number): Rgb => {
  scratch.set(hex);
  return [scratch.r, scratch.g, scratch.b];
};

/** Loose triangles gathered into one painted geometry. */
export class Facets {
  private readonly p: number[] = [];
  private readonly c: number[] = [];
  private readonly w: number[] = [];

  tri(a: number[], b: number[], c: number[], color: Rgb | [Rgb, Rgb, Rgb], wing: [number, number, number] = [0, 0, 0]): void {
    this.p.push(...a, ...b, ...c);
    const each = Array.isArray(color[0]) ? (color as [Rgb, Rgb, Rgb]) : ([color, color, color] as [Rgb, Rgb, Rgb]);
    for (const k of each) this.c.push(...k);
    this.w.push(...wing);
  }

  quad(a: number[], b: number[], c: number[], d: number[], color: Rgb | Rgb[], wing: number[] = [0, 0, 0, 0]): void {
    const k = Array.isArray(color[0]) ? (color as Rgb[]) : [color, color, color, color] as Rgb[];
    this.tri(a, b, c, [k[0], k[1], k[2]], [wing[0], wing[1], wing[2]]);
    this.tri(a, c, d, [k[0], k[2], k[3]], [wing[0], wing[2], wing[3]]);
  }

  /** A tapering body along z through [z, y, half-width, half-height] rings. */
  body(rings: number[][], sides: number, color: (z: number, up: number) => Rgb): void {
    const at = (r: number[], k: number) => {
      const a = (k / sides) * Math.PI * 2;
      return [Math.sin(a) * r[2], r[1] + Math.cos(a) * r[3], r[0]];
    };
    for (let i = 0; i + 1 < rings.length; i++) {
      for (let k = 0; k < sides; k++) {
        const [a, b, c, d] = [at(rings[i], k), at(rings[i], k + 1), at(rings[i + 1], k + 1), at(rings[i + 1], k)];
        const up = (q: number) => Math.cos((q / sides) * Math.PI * 2);
        this.quad(a, b, c, d, [color(rings[i][0], up(k)), color(rings[i][0], up(k + 1)), color(rings[i + 1][0], up(k + 1)), color(rings[i + 1][0], up(k))]);
      }
    }
  }

  /**
   * A flat wing on both sides. `outline` holds [x, leading z, trailing z, y]; `color` is given the share of the span
   * and of the chord from the leading edge.
   */
  wings(outline: number[][], rows: number, color: (span: number, chord: number) => Rgb): void {
    const tip = outline[outline.length - 1][0];
    const root = outline[0][0];
    for (const side of [1, -1]) {
      for (let i = 0; i + 1 < outline.length; i++) {
        for (let r = 0; r < rows; r++) {
          const at = (o: number[], v: number) => [side * o[0], o[3] ?? 0, o[1] + (o[2] - o[1]) * v];
          const w = (o: number[]) => side * Math.max(0.001, (o[0] - root) / (tip - root));
          const [v0, v1] = [r / rows, (r + 1) / rows];
          const [A, B] = [outline[i], outline[i + 1]];
          const [sa, sb] = [Math.abs(w(A)), Math.abs(w(B))];
          this.quad(at(A, v0), at(B, v0), at(B, v1), at(A, v1), [color(sa, v0), color(sb, v0), color(sb, v1), color(sa, v1)], [w(A), w(B), w(B), w(A)]);
        }
      }
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('wing', new THREE.Float32BufferAttribute(this.w, 1));
    g.computeVertexNormals();
    return g;
  }
}
