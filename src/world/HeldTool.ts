import * as THREE from 'three/webgpu';
import { TOOL_KINDS, buildHeld, heldLift, type ToolKind } from './HeldModels';

export type { ToolKind };

/** Even light on what is held, as a share of the fill light. */
const LIFT = 0.16;

/** Tool held in the lower right of the view; bobs with walking and dips when used. */
export class HeldTool {
  readonly root = new THREE.Group();
  /** A soft fill so whatever is in hand reads even in deep shade; dimmed at night. Never hidden, or every material would rebuild. */
  readonly fill = new THREE.PointLight(0xfff1e0, 0.6, 1.5);
  /** By kind, or kind and variant once a particular seedling or sack has been asked for. */
  private readonly tools = new Map<string, THREE.Group>();
  private current: string | null = null;
  private use = 0;
  /** 0 (in hand) – 1 (put away while the hands are busy with something else). */
  stowed = 0;
  /** Not wanted for the moment, so it hangs out of the way. */
  resting = false;
  private rest = 0;
  private swap = 0;

  constructor(camera: THREE.Camera) {
    for (const kind of TOOL_KINDS) this.tool(kind);
    // The net wears both materials, so it stands in for everything while the shaders are built; the first tick puts it away.
    this.tools.get('net')!.visible = true;
    this.root.position.set(0.32, -0.3, -0.62);
    camera.add(this.root);
    this.fill.position.set(0.42, -0.05, -0.42);
    camera.add(this.fill);
  }

  /** Seedlings and sacks are only modelled when first wanted; they share the materials that are already there. */
  private tool(kind: ToolKind, variant?: string): string {
    const key = variant ? `${kind}:${variant}` : kind;
    if (!this.tools.has(key)) {
      const t = buildHeld(kind, variant);
      t.visible = false;
      this.tools.set(key, t);
      this.root.add(t);
    }
    return key;
  }

  /**
   * Takes something in hand, or null for empty hands.
   * @param option which of its kind, as the planting kit names it: 'seed:paper_birch', 'amend:pine_needles'
   */
  set(kind: ToolKind | null, option?: string): void {
    const variant = kind === 'seed' || kind === 'amend' ? option?.slice(option.indexOf(':') + 1) : undefined;
    const key = kind && this.tool(kind, variant);
    if (key === this.current) return;
    this.current = key;
    this.swap = 1;
    this.tools.forEach((t, k) => (t.visible = k === key));
  }

  /** Plays the use animation. */
  trigger(): void {
    this.use = 1;
  }

  tick(dt: number, walk: number, time: number): void {
    heldLift.value.copy(this.fill.color).multiplyScalar(this.fill.intensity * LIFT);
    this.use = Math.max(0, this.use - dt * 2.2);
    this.swap = Math.max(0, this.swap - dt * 4);
    const u = Math.sin(this.use * Math.PI);
    const bob = Math.sin(time * 9) * 0.012 * walk;
    this.root.position.set(0.32 + Math.cos(time * 4.5) * 0.008 * walk, -0.3 + bob - this.swap * 0.25 - u * 0.12, -0.62 - u * 0.12);
    this.rest = Math.min(1, Math.max(0, this.rest + (this.resting && !this.use ? dt * 0.7 : -dt * 4)));
    const away = Math.max(this.stowed, this.rest * this.rest * (3 - 2 * this.rest));
    const tool = this.current ? this.tools.get(this.current) : null;
    if (!tool) this.tools.get('net')!.visible = false;
    else {
      tool.position.y = -0.8 * away;
      tool.visible = away < 0.99;
    }
    this.root.rotation.set(-0.15 - u * 0.9, -0.25, 0.08 + Math.sin(time * 4.5) * 0.02 * walk);
  }
}
