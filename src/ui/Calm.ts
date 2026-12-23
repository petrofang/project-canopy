import type { SceneManager } from '../world/SceneManager';
import './calm.css';

/** Seconds the tool in hand stays raised after it was last wanted. */
const TOOLS_OUT = 7;
/** Seconds of standing still, eyes up, before the page furniture steps aside for the view. */
const STILL = 7;
/** Seconds the camp keys are shown on coming into camp. */
const CAMP_KEYS = 12;
/** Close enough (m) to a camp to be asking what can be done there. */
const AT_THE_FIRE = 3.4;

/**
 * Decides when the furniture of the screen can go: what tools have to say once they are idle, and nearly everything
 * while the player takes in a view or the night sky. What is in hand (ui/pack) only fades. It works by classes on the root, so whoever
 * draws the furniture need not know.
 */
export class Calm {
  private readonly root: HTMLElement;
  private readonly scene: SceneManager;
  private out = TOOLS_OUT + 5;
  private still = 0;
  private camp = 0;
  private inCamp = false;
  /** Looking up at the stars. */
  stargazing = false;

  constructor(root: HTMLElement, scene: SceneManager) {
    this.root = root;
    this.scene = scene;
    const tools = (e: KeyboardEvent) => {
      // These keys turn the ring of a raised compass.
      if (scene.compass.up && !e.code.startsWith('Digit') && e.code !== 'KeyL') return;
      if (e.code.startsWith('Digit') || e.code === 'KeyQ' || e.code.startsWith('Bracket') || e.code === 'KeyE' || e.code === 'KeyL') this.reach();
    };
    window.addEventListener('keydown', tools);
    document.addEventListener('wheel', () => this.reach(), { passive: true });
  }

  /** The player wants the tools. */
  reach(seconds = TOOLS_OUT): void {
    this.out = Math.max(this.out, seconds);
  }

  /** Whether the tools are in hand, rather than hanging at the player's side. */
  get toolsOut(): boolean {
    return this.out > 0;
  }

  /** Whether the camp keys are worth showing. */
  get campKeys(): boolean {
    return this.camp > 0;
  }

  update(dt: number, campRange: number): void {
    const { player, atmosphere, held, campDistance } = this.scene;
    this.out -= dt;
    held.resting = !this.toolsOut;

    const inCamp = campDistance <= campRange;
    if (inCamp && (!this.inCamp || campDistance < AT_THE_FIRE)) this.camp = CAMP_KEYS;
    this.inCamp = inCamp;
    this.camp = inCamp ? this.camp - dt : 0;

    this.stargazing = atmosphere.night > 0.6 && player.pitch > 0.16;
    const eyesUp = player.pitch > -0.12 && player.speed < 0.25;
    this.still = this.stargazing ? this.still + dt * 4 : eyesUp ? this.still + dt : 0;
    this.root.classList.toggle('tools-idle', !this.toolsOut);
    this.root.classList.toggle('gazing', this.still > STILL);
    this.root.classList.toggle('stargazing', this.stargazing && this.still > STILL);
  }
}
