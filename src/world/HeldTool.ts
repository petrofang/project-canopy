import * as THREE from 'three/webgpu';
import { buildFieldTool, type FieldKind } from './HeldModels';

export type ToolKind = 'corer' | 'net' | 'cobble' | 'seed' | 'amend' | 'clear' | FieldKind;
const KINDS: ToolKind[] = ['corer', 'net', 'cobble', 'seed', 'amend', 'clear', 'loupe', 'borer', 'tape', 'ear', 'tracks'];

function mat(color: number, roughness = 0.8, metalness = 0): THREE.MeshStandardMaterial {
  // Drawn over the world so tools never clip into nearby ground.
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
  m.depthTest = false;
  return m;
}

function buildTool(kind: ToolKind): THREE.Group {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, p: [number, number, number], r: [number, number, number] = [0, 0, 0]) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(...p);
    mesh.rotation.set(...r);
    mesh.renderOrder = 1000;
    g.add(mesh);
    return mesh;
  };
  const wood = mat(0x7a5a3c, 0.85);
  const steel = mat(0x9a9c9e, 0.35, 0.8);
  switch (kind) {
    case 'corer':
      add(new THREE.CylinderGeometry(0.018, 0.018, 0.5, 12), steel, [0, -0.1, 0]);
      add(new THREE.CylinderGeometry(0.02, 0.02, 0.22, 10), wood, [0, 0.16, 0], [0, 0, Math.PI / 2]);
      break;
    case 'net':
      add(new THREE.CylinderGeometry(0.012, 0.012, 0.9, 8), wood, [0, 0, 0]);
      add(new THREE.TorusGeometry(0.13, 0.008, 6, 24), steel, [0, -0.5, 0.0], [Math.PI / 2, 0, 0]);
      add(
        new THREE.ConeGeometry(0.13, 0.2, 16, 1, true),
        Object.assign(mat(0xd8d2c0, 0.9), { transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
        [0, -0.6, 0],
        [Math.PI, 0, 0],
      );
      break;
    case 'cobble': {
      const geo = new THREE.IcosahedronGeometry(0.07, 3).scale(1.3, 0.7, 1);
      add(geo, mat(0x77726a, 0.6), [0, 0, 0], [0.3, 0.4, 0]);
      break;
    }
    case 'seed':
      add(new THREE.CylinderGeometry(0.05, 0.038, 0.07, 14), mat(0x2f2a26, 0.9), [0, 0, 0]);
      add(new THREE.CylinderGeometry(0.046, 0.046, 0.01, 14), mat(0x3a2a1c, 1), [0, 0.035, 0]);
      add(new THREE.CylinderGeometry(0.003, 0.004, 0.1, 5), mat(0x5a7a3a), [0, 0.08, 0]);
      add(new THREE.SphereGeometry(0.025, 8, 6).scale(1.5, 0.15, 0.7), mat(0x5e8a3c), [0.02, 0.12, 0], [0, 0, 0.4]);
      add(new THREE.SphereGeometry(0.022, 8, 6).scale(1.5, 0.15, 0.7), mat(0x6a9442), [-0.02, 0.11, 0], [0, 0, -0.5]);
      break;
    case 'amend':
      add(new THREE.SphereGeometry(0.09, 12, 10).scale(1, 1.25, 0.8), mat(0x8a7656, 1), [0, 0, 0]);
      add(new THREE.CylinderGeometry(0.03, 0.05, 0.05, 10), mat(0x7a6a4c, 1), [0, 0.12, 0]);
      break;
    case 'clear':
      add(new THREE.CylinderGeometry(0.014, 0.014, 0.75, 8), wood, [0, 0.1, 0]);
      add(new THREE.BoxGeometry(0.13, 0.17, 0.008), steel, [0, -0.35, 0]);
      break;
    default:
      buildFieldTool(kind, add, mat);
  }
  return g;
}

/** Tool held in the lower right of the view; bobs with walking and dips when used. */
export class HeldTool {
  readonly root = new THREE.Group();
  /** A soft fill so whatever is in hand reads even in deep shade; dimmed at night. Never hidden, or every material would rebuild. */
  readonly fill = new THREE.PointLight(0xfff1e0, 0.6, 1.5);
  private readonly tools = new Map<ToolKind, THREE.Group>();
  private current: ToolKind | null = null;
  private use = 0;
  /** 0 (in hand) – 1 (put away while the hands are busy with something else). */
  stowed = 0;
  /** Not wanted for the moment, so it hangs out of the way. */
  resting = false;
  private rest = 0;
  private swap = 0;

  constructor(camera: THREE.Camera) {
    for (const kind of KINDS) {
      const t = buildTool(kind);
      t.visible = kind === this.current;
      this.tools.set(kind, t);
      this.root.add(t);
    }
    this.root.position.set(0.32, -0.3, -0.62);
    camera.add(this.root);
    this.fill.position.set(0.42, -0.05, -0.42);
    camera.add(this.fill);
  }

  /** Takes something in hand, or null for empty hands. */
  set(kind: ToolKind | null): void {
    if (kind === this.current) return;
    this.current = kind;
    this.swap = 1;
    this.tools.forEach((t, k) => (t.visible = k === kind));
  }

  /** Plays the use animation. */
  trigger(): void {
    this.use = 1;
  }

  tick(dt: number, walk: number, time: number): void {
    this.use = Math.max(0, this.use - dt * 2.2);
    this.swap = Math.max(0, this.swap - dt * 4);
    const u = Math.sin(this.use * Math.PI);
    const bob = Math.sin(time * 9) * 0.012 * walk;
    this.root.position.set(0.32 + Math.cos(time * 4.5) * 0.008 * walk, -0.3 + bob - this.swap * 0.25 - u * 0.12, -0.62 - u * 0.12);
    this.rest = Math.min(1, Math.max(0, this.rest + (this.resting && !this.use ? dt * 0.7 : -dt * 4)));
    const away = Math.max(this.stowed, this.rest * this.rest * (3 - 2 * this.rest));
    const tool = this.current && this.tools.get(this.current);
    if (tool) {
      tool.position.y = -0.8 * away;
      tool.visible = away < 0.99;
    }
    this.root.rotation.set(-0.15 - u * 0.9, -0.25, 0.08 + Math.sin(time * 4.5) * 0.02 * walk);
  }
}
