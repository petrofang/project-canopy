/**
 * How a person holds a map and turns it: which hand has the paper, where, and when it takes a fresh grip.
 *
 * The hands belong to the reader, not to the sheet. A grip is a spot on the sheet's edge, and stays on that spot
 * while the paper turns, until arm or wrist would be strained. Then one hand holds on while the other lets go,
 * goes back round the outside of the sheet and takes the edge again. Nothing here draws or reads a clock.
 *
 * Reach is worked out in the right hand's frame, for a window 900 px high, measured from the middle of the view:
 * +x is away from the body's midline, +y is down. The left hand is its mirror image. Angles are radians, clockwise.
 */

/** The left hand, or the right. */
export type Side = -1 | 1;

export interface Sheet {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The part of the sheet in view: its middle, the scale (px per sheet unit), and the scale that would show it all. */
export interface View {
  width: number;
  height: number;
  x: number;
  z: number;
  scale: number;
  fit: number;
}

/** Something a hand must not cover, in view pixels: a circle, or a box if it has a width. */
export interface Keep {
  x: number;
  y: number;
  r: number;
  w?: number;
  h?: number;
}

export interface Pose {
  side: Side;
  /** Where the edge of the sheet lies in the fork of the thumb, in view pixels. */
  x: number;
  y: number;
  /** Turn of the hand and of the forearm from how they are painted, in the right hand's frame. */
  hand: number;
  arm: number;
  /** How far the wrist is bent sideways to hold on. */
  bend: number;
  wristX: number;
  wristY: number;
  /** 0 with the thumb down on the paper, 1 with the hand open. */
  open: number;
  /** Size of a hand unit in pixels. */
  size: number;
  /** 0 where it is most comfortable, 1 at the limit of the arm or wrist. */
  strain: number;
  /** Not in view, and so taken to be holding an edge that is not in view either. */
  gone: boolean;
  /** On its way in or out of view, thumb and all behind the sheet. */
  behind: boolean;
}

interface Hand {
  side: Side;
  mode: 'hold' | 'move' | 'gone';
  /** Distance clockwise round the edge from the top left corner, in sheet units. May run past either end while moving. */
  u: number;
  from: number;
  to: number;
  t: number;
  seconds: number;
  /** 0 against the edge, 1 clear of the paper. */
  lift: number;
  liftFrom: number;
  /** 0 at the sheet, 1 dropped out of view. */
  away: number;
  awayFrom: number;
  awayTo: number;
  /** Thumb eased while the edge runs through the fingers. */
  slack: number;
  clearing: number | null;
}

const RAD = Math.PI / 180;
/** Half the sheet's width at the scale that shows it all, in a window 900 px high. The yardstick for everything else. */
const HALF = 375;
const REST = { x: 375, y: 190 };
const ELBOW = { x: 546, below: 305 };
/** Painted size of the hand, and where its wrist is, in hand units from the fork of the thumb. */
export const HAND_SIZE = 0.54;
export const WRIST = { x: 104, y: 246 };
/** The way across the edge that suits the hand as painted, and the forearm's lean when the wrist is straight. */
const ACROSS = 183 * RAD;
const STRAIGHT = 14 * RAD;
export const BEND_MAX = 38 * RAD;
/** How near the midline, and how high, a hand will hold. */
const NEAR_MIDLINE = 62;
const HIGHEST = -305;
/** Room to leave at a corner, and how far out a hand swings to clear the paper. */
const CORNER = 50;
const CLEAR = 66;
/** Strain at which a turning hand looks for a new grip, and at which a resting one does. */
const TIRED = 0.86;
const UNEASY = 0.86;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** To −π … π. */
export const wrapPi = (a: number) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

/** What an arm makes of a spot. `parts` are its separate discomforts, each 1 at the limit. */
interface Reach {
  hand: number;
  arm: number;
  bend: number;
  wristX: number;
  wristY: number;
  strain: number;
  cost: number;
}

export class Grips {
  /** The angle the sheet is drawn at, and the one asked for. */
  turn = 0;
  goal = 0;
  /** The sheet sinking a little on the side nobody holds: a small turn, and a shift in pixels. Nothing once both hands have it. */
  readonly sag = { turn: 0, x: 0, y: 0 };
  /** Fresh grips taken so far. */
  regrips = 0;
  /** With reduced motion, everything is simply where it is going. */
  still = false;
  private readonly sheet: Sheet;
  private readonly sides: number[];
  private readonly around: number;
  private readonly hands: [Hand, Hand];
  private readonly sagSpeed = { turn: 0, x: 0, y: 0 };
  private view: View = { width: 1600, height: 900, x: 0, z: 0, scale: 1, fit: 1 };
  private keep: readonly Keep[] = [];
  private brisk = true;
  private speed = 0;
  private seen = 0;
  private easing = false;
  private calm = 1;

  constructor(sheet: Sheet) {
    this.sheet = sheet;
    const w = sheet.right - sheet.left;
    const h = sheet.bottom - sheet.top;
    this.sides = [w, h, w, h];
    this.around = 2 * (w + h);
    const hand = (side: Side): Hand => ({ side, mode: 'gone', u: 0, from: 0, to: 0, t: 0, seconds: 1, lift: 0, liftFrom: 0, away: 1, awayFrom: 1, awayTo: 1, slack: 0, clearing: null });
    this.hands = [hand(-1), hand(1)];
  }

  // ---------------------------------------------------------------- asking for a turn

  /** The paper goes with the mouse: at once, and exactly. */
  follow(turn: number): void {
    this.turn = this.goal = turn;
    this.easing = false;
  }

  /** The paper is turned to an angle at the pace of a pair of hands; `brisk` for small steps that must keep up with a key. */
  turnTo(goal: number, brisk = true): void {
    this.goal = goal;
    this.brisk = brisk;
    this.easing = goal !== this.turn;
    if (this.still) this.follow(goal);
  }

  /** Both hands where they are most at ease, with nothing in motion. */
  place(view: View, keep: readonly Keep[] = []): void {
    this.view = view;
    this.keep = keep;
    this.turn = this.goal;
    this.seen = this.turn;
    this.easing = false;
    this.speed = 0;
    this.calm = 1;
    Object.assign(this.sag, { turn: 0, x: 0, y: 0 });
    Object.assign(this.sagSpeed, { turn: 0, x: 0, y: 0 });
    for (const h of this.hands) {
      const u = this.best(h.side, 0, 0, null);
      Object.assign(h, { mode: u === null ? 'gone' : 'hold', u: u ?? h.u, lift: 0, slack: 0, clearing: null, away: u === null ? 1 : 0 });
    }
  }

  // ---------------------------------------------------------------- time

  /** Moves everything on by `dt` seconds. Returns whether there is more to come. */
  step(dt: number, view: View, keep: readonly Keep[] = []): boolean {
    const was = this.view;
    const shifted = was.x !== view.x || was.z !== view.z || was.scale !== view.scale || was.width !== view.width || was.height !== view.height;
    this.view = view;
    this.keep = keep;
    if (this.still) {
      this.stand();
      return false;
    }
    const time = Math.min(dt, 0.25);
    const n = Math.max(1, Math.ceil(time * 60 - 0.01));
    const h = time / n;
    // A dragged sheet has already gone where the mouse went; the hands see it as a steady movement.
    const dragged = this.easing ? 0 : (this.turn - this.seen) / Math.max(time, 1e-4);
    for (let i = 0; i < n; i++) {
      if (this.easing) this.ease(h);
      else {
        this.speed += (dragged - this.speed) * (1 - Math.exp(-h / 0.06));
        if (Math.abs(this.speed) < 2 * RAD) this.speed = dragged ? this.speed : 0;
      }
      this.calm = shifted || this.speed ? 0 : this.calm + h;
      this.sink(h);
      this.manage(h);
    }
    this.seen = this.turn;
    return this.moving;
  }

  private get moving(): boolean {
    if (this.easing || this.speed || this.sag.turn || this.sag.x || this.sag.y) return true;
    return this.calm < 0.3 || this.hands.some((h) => h.mode === 'move' || h.slack > 0 || h.clearing !== null);
  }

  /** Sets off gently, never overshoots, and ends exactly on the angle asked for. */
  private ease(dt: number): void {
    const left = this.goal - this.turn;
    const far = Math.abs(left);
    const most = this.brisk ? Math.max(170 * RAD, far * 4) : 112 * RAD;
    const want = Math.min(most, Math.sqrt(2 * 420 * RAD * far), far * 14);
    const now = this.speed * Math.sign(left);
    const next = want < now ? want : Math.min(want, Math.max(0, now) + 900 * RAD * dt);
    this.speed = next * Math.sign(left);
    if (far < 0.03 * RAD || next * dt >= far) {
      this.turn = this.goal;
      this.easing = false;
    } else this.turn += this.speed * dt;
  }

  /** One hand cannot keep a sheet of paper level. */
  private sink(dt: number): void {
    const [l, r] = this.hands;
    const free = l.mode === 'move' && r.mode === 'hold' ? l : r.mode === 'move' && l.mode === 'hold' ? r : null;
    const to = { turn: 0, x: 0, y: 0 };
    if (free && free.awayTo === 0) {
      const holder = free === l ? r : l;
      const k = this.k;
      to.turn = free.side * 1.15 * RAD * smooth(0.1, 0.9, free.lift);
      const p = this.spot(holder.u, 0);
      // Turned about the hand that has it, which gives a little too.
      const x = p.x - this.view.width / 2 - this.sag.x;
      const y = p.y - this.view.height / 2 - this.sag.y;
      to.x = y * to.turn;
      to.y = -x * to.turn + 3 * k * free.lift;
    }
    let quiet = !to.turn;
    for (const c of ['turn', 'x', 'y'] as const) {
      const small = c === 'turn' ? 0.0002 : 0.12;
      this.sagSpeed[c] += (320 * (to[c] - this.sag[c]) - 24 * this.sagSpeed[c]) * dt;
      this.sag[c] += this.sagSpeed[c] * dt;
      if (Math.abs(this.sag[c]) > small || Math.abs(this.sagSpeed[c]) > small * 12) quiet = false;
    }
    if (!quiet) return;
    Object.assign(this.sag, { turn: 0, x: 0, y: 0 });
    Object.assign(this.sagSpeed, { turn: 0, x: 0, y: 0 });
  }

  // ---------------------------------------------------------------- which hand, and when

  private manage(dt: number): void {
    const [l, r] = this.hands;
    for (const h of this.hands) {
      if (h.mode === 'move') this.travel(h, h === l ? r : l, dt);
      else if (h.mode === 'gone') this.comeBack(h);
      else this.hold(h, dt);
    }
    if (l.mode === 'move' || r.mode === 'move') return;

    // The hand that is in more trouble, now or in a moment, goes first.
    const soon = this.ahead(0.1);
    let pick: Hand | null = null;
    let worst = 0;
    for (const h of this.hands) {
      if (h.mode !== 'hold') continue;
      const now = this.reach(h, 0).strain;
      const then = this.reach(h, soon).strain;
      const tired = this.speed ? then >= TIRED && then > now : this.calm > 0.14 ? now >= UNEASY : now >= 0.94;
      const hidden = h.clearing === null && this.covers(h.side, h.u, 0);
      const need = hidden ? 2 : tired ? then : 0;
      if (need > worst) {
        worst = need;
        pick = h;
      }
    }
    if (!pick) return;
    const lead = this.lead;
    const u = this.best(pick.side, this.ahead(0.2), lead, pick.u);
    if (u === null) return;
    if (worst < 2 && this.reach(pick, lead, u).cost > this.reach(pick, lead).cost * 0.72) return;
    this.setOff(pick, u, 0);
  }

  /** How much further the paper will have turned in so many seconds. */
  private ahead(seconds: number): number {
    const by = clamp(this.speed * seconds, -60 * RAD, 60 * RAD);
    if (!this.easing) return by;
    const left = this.outlook;
    return left > 0 ? Math.min(left, Math.max(by, 0)) : Math.max(left, Math.min(by, 0));
  }

  /** How far on a new grip ought to be at its best: a good handful of turn, so that there are few of them. */
  private get lead(): number {
    if (Math.abs(this.speed) < 8 * RAD) return 0;
    const by = Math.sign(this.speed) * clamp(Math.abs(this.speed) * 0.25 + 36 * RAD, 0, 66 * RAD);
    if (!this.easing) return by;
    const left = this.outlook;
    return Math.abs(left) < Math.abs(by) ? left : by;
  }

  /** What is left of the turn, as far as one can tell: a key that is held down will ask for more. */
  private get outlook(): number {
    return (this.goal - this.turn) * (this.brisk ? 3 : 1);
  }

  private setOff(h: Hand, to: number, awayTo: number): void {
    // Whichever way round the edge is shorter.
    const by = to - h.u - Math.round((to - h.u) / this.around) * this.around;
    if (h.mode !== 'move') this.regrips += awayTo || h.away ? 0 : 1;
    h.from = h.away > 0.98 ? to : h.u;
    h.to = h.away > 0.98 ? to : h.u + by;
    h.u = h.from;
    h.liftFrom = h.lift;
    h.awayFrom = h.away;
    h.awayTo = awayTo;
    h.t = 0;
    h.seconds = 0.27 + 0.17 * Math.min(1, (Math.abs(h.to - h.from) * this.view.scale) / (420 * this.k)) + (h.awayFrom !== awayTo ? 0.12 : 0);
    h.mode = 'move';
    h.clearing = null;
  }

  private travel(h: Hand, other: Hand, dt: number): void {
    // Hurries when the paper is turning fast, and when the hand left holding it is running out of reach.
    const strained = other.mode === 'hold' ? smooth(0.7, 1, this.reach(other, 0).strain) : 0;
    const pace = 1 + Math.abs(this.speed) / (260 * RAD) + strained * 1.4;
    h.t = Math.min(1, h.t + (dt / h.seconds) * pace);
    h.lift = mix(h.liftFrom, 1, smooth(0, 0.34, h.t)) * (h.awayTo ? 1 : 1 - smooth(0.64, 1, h.t));
    h.u = mix(h.from, h.to, smooth(0.08, 0.9, h.t));
    // Clear of the edge before it drops away, and drawn up to the edge before it closes on it.
    h.away = mix(h.awayFrom, h.awayTo, h.awayTo ? smooth(0.2, 1, h.t) : smooth(0, 0.72, h.t));
    h.slack = 0;
    if (h.awayTo) {
      if (h.t === 1) Object.assign(h, { mode: 'gone', away: 1, lift: 0 });
      return;
    }
    const landing = this.ahead(((1 - h.t) * h.seconds) / pace);
    if (h.t > 0.35 && h.t < 0.75 && (this.reach(h, landing, h.to).strain > 0.98 || this.covers(h.side, h.to, landing))) {
      const u = this.best(h.side, this.ahead(0.2), this.lead, h.u);
      if (u === null) this.setOff(h, h.u, 1);
      else if (Math.abs(wrapPi(((u - h.to) / this.around) * 2 * Math.PI)) > 0.01) {
        // A change of mind on the way, not a fresh start.
        this.setOff(h, u, 0);
        h.seconds *= 0.7;
      }
      return;
    }
    if (h.t < 1) return;
    h.mode = 'hold';
    h.u = this.wrap(h.to);
    h.lift = 0;
    h.away = 0;
    this.slip(h);
  }

  private comeBack(h: Hand): void {
    const u = this.best(h.side, 0, this.ahead(0.2), null);
    if (u !== null && this.reach(h, 0, u).strain < 0.88) this.setOff(h, u, 0);
  }

  private hold(h: Hand, dt: number): void {
    const before = h.u;
    if (!this.slip(h)) return;
    // Out from under the pencil: the fingers run along the edge.
    if (this.covers(h.side, h.u, 0)) h.clearing = this.clearSpot(h);
    if (h.clearing !== null) {
      const left = h.clearing - h.u;
      const most = (620 * this.k * dt) / this.view.scale;
      h.u += clamp(left * (1 - Math.exp(-dt * 13)), -most, most);
      if (Math.abs(left) * this.view.scale < 0.6) h.clearing = null;
    }
    const slid = (Math.abs(h.u - before) * this.view.scale) / (this.k * dt);
    h.slack += (smooth(20, 400, slid) * 0.4 - h.slack) * (1 - Math.exp(-dt * 16));
    if (h.slack < 0.01) h.slack = 0;
  }

  /** Past the limit of the arm the edge runs through the fingers. Lets go only when there is no edge to be had. */
  private slip(h: Hand): boolean {
    if (this.reach(h, 0).strain <= 1) return true;
    const stride = (6 * this.k) / this.view.scale;
    for (let d = stride; d < this.around / 2; d += stride) {
      for (const s of [-1, 1]) {
        const u = this.wrap(h.u + s * d);
        if (this.offCorner(u) && this.reach(h, 0, u).strain <= 0.995) {
          h.u = u;
          h.clearing = null;
          return true;
        }
      }
    }
    this.setOff(h, h.u, 1);
    return false;
  }

  /** The nearest spot on the same edge from which the hand hides nothing. */
  private clearSpot(h: Hand): number | null {
    const stride = (8 * this.k) / this.view.scale;
    const [from, to] = this.edgeOf(h.u);
    const margin = this.margin;
    for (let d = stride; d < to - from; d += stride) {
      for (const s of [1, -1]) {
        const u = h.u + s * d;
        if (u < from + margin || u > to - margin) continue;
        if (this.reach(h, 0, u).strain < 0.9 && !this.covers(h.side, u, 0)) return u;
      }
    }
    return null;
  }

  /** The best spot to take hold of: within reach when the hand gets there, and at ease `lead` further round. */
  private best(side: Side, landing: number, lead: number, near: number | null): number | null {
    const stride = Math.max((26 * this.k) / this.view.scale, this.around / 4000);
    const margin = this.margin;
    let found: number | null = null;
    let least = Infinity;
    let start = 0;
    for (const length of this.sides) {
      const room = length - margin * 2;
      const n = room > 0 ? Math.ceil(room / stride) : -1;
      for (let i = 0; i <= n; i++) {
        const u = start + margin + (room * i) / Math.max(1, n);
        const first = this.reachAt(side, u, landing);
        if (first.strain > 0.95) continue;
        const then = lead === landing ? first : this.reachAt(side, u, lead);
        let cost = first.cost * 0.35 + then.cost + (then.strain > 1 ? 1.5 : 0);
        if (near !== null) cost += 0.12 * Math.abs(wrapPi(((u - near) / this.around) * 2 * Math.PI));
        if (cost < least && !this.covers(side, u, landing)) {
          least = cost;
          found = u;
        }
      }
      start += length;
    }
    return found;
  }

  /** Reduced motion: hands stand wherever the next grip would be. */
  private stand(): void {
    this.speed = 0;
    this.seen = this.turn;
    for (const h of this.hands) {
      const fine = h.mode === 'hold' && this.reach(h, 0).strain < TIRED && !this.covers(h.side, h.u, 0);
      if (fine) continue;
      const u = this.best(h.side, 0, 0, null);
      if (h.mode === 'hold' && u !== null) this.regrips++;
      Object.assign(h, { mode: u === null ? 'gone' : 'hold', u: u ?? h.u, lift: 0, slack: 0, clearing: null, away: u === null ? 1 : 0 });
    }
  }

  // ---------------------------------------------------------------- the edge

  private get k(): number {
    return (this.view.fit * this.sides[0]) / 2 / HALF;
  }

  private get margin(): number {
    return Math.min((CORNER * this.k) / this.view.scale, this.sides[0] * 0.3);
  }

  private wrap(u: number): number {
    return ((u % this.around) + this.around) % this.around;
  }

  /** Where the edge that `u` lies on begins and ends. */
  private edgeOf(u: number): [number, number, number] {
    let start = 0;
    let i = 0;
    while (i < 3 && u >= start + this.sides[i]) start += this.sides[i++];
    return [start, start + this.sides[i], i];
  }

  private offCorner(u: number): boolean {
    const [from, to] = this.edgeOf(u);
    return u - from >= this.margin && to - u >= this.margin;
  }

  /** A spot on the edge, in sheet units, and the direction into the paper. That swings round gradually at a corner. */
  edge(at: number): { x: number; z: number; inward: number } {
    const u = this.wrap(at);
    const { left, right, top, bottom } = this.sheet;
    const [from, to, i] = this.edgeOf(u);
    const d = u - from;
    const x = i === 0 ? left + d : i === 1 ? right : i === 2 ? right - d : left;
    const z = i === 0 ? top : i === 1 ? top + d : i === 2 ? bottom : bottom - d;
    const soft = this.margin;
    let inward = Math.PI / 2 + (i * Math.PI) / 2;
    if (d < soft) inward -= (1 - Math.sin(((d / soft) * Math.PI) / 2)) * (Math.PI / 4);
    else if (to - u < soft) inward += (1 - Math.sin((((to - u) / soft) * Math.PI) / 2)) * (Math.PI / 4);
    return { x, z, inward };
  }

  /** The same in view pixels, with the paper turned `more` than now. */
  private spot(u: number, more: number): { x: number; y: number; inward: number } {
    const p = this.edge(u);
    const { width, height, x, z, scale } = this.view;
    const a = this.turn + this.sag.turn + more;
    const c = Math.cos(a) * scale;
    const s = Math.sin(a) * scale;
    return { x: width / 2 + this.sag.x + (p.x - x) * c - (p.z - z) * s, y: height / 2 + this.sag.y + (p.x - x) * s + (p.z - z) * c, inward: p.inward + a };
  }

  // ---------------------------------------------------------------- the arm

  private reach(h: Hand, more: number, u = h.u): Reach {
    return this.reachAt(h.side, u, more);
  }

  private reachAt(side: Side, u: number, more: number): Reach {
    const p = this.spot(u, more);
    return this.arm(side, p.x, p.y, p.inward);
  }

  /** How the arm would lie with the edge at this spot in the fork of its thumb, and what it would cost. */
  private arm(side: Side, x: number, y: number, inward: number): Reach {
    const k = this.k;
    const wide = this.view.width / 2 / k;
    const tall = this.view.height / 2 / k;
    const px = (side * (x - this.view.width / 2)) / k;
    const py = (y - this.view.height / 2) / k;
    const across = side > 0 ? inward : Math.PI - inward;
    const s = this.size / k;
    const ex = ELBOW.x + 0.55 * (px - REST.x);
    const ey = tall + ELBOW.below + (py > REST.y ? 0.9 : 0.25) * (py - REST.y);
    let hand = 0;
    let arm = 0;
    let bend = 0;
    let twist = 0;
    let wx = 0;
    let wy = 0;
    // The hand's turn moves the wrist, which moves the forearm, which turns the hand; it settles at once.
    for (let i = 0; i < 4; i++) {
      wx = px + s * (Math.cos(hand) * WRIST.x - Math.sin(hand) * WRIST.y);
      wy = py + s * (Math.sin(hand) * WRIST.x + Math.cos(hand) * WRIST.y);
      arm = -Math.atan2(ex - wx, Math.max(40, ey - wy));
      twist = wrapPi(across - ACROSS - arm - STRAIGHT);
      bend = BEND_MAX * Math.tanh((0.62 * twist) / BEND_MAX) * (1 - smooth(110 * RAD, Math.PI, Math.abs(twist)));
      hand = arm + STRAIGHT + bend;
    }
    const sideways = px < REST.x ? (REST.x - px) / (REST.x - NEAR_MIDLINE) : (px - REST.x) / Math.max(90, wide + 50 - REST.x);
    const upright = py < REST.y ? (REST.y - py) / (REST.y - HIGHEST) : (py - REST.y) / Math.max(90, tall + 25 - REST.y);
    const mid = 15 * RAD;
    const wrist = twist > mid ? (twist - mid) / (82 * RAD) : (mid - twist) / (76 * RAD);
    return { hand, arm, bend, wristX: wx, wristY: wy, strain: Math.max(sideways, upright, wrist), cost: sideways * sideways + upright * upright + wrist * wrist };
  }

  /** Hands grow only a little as the sheet comes nearer the eye. */
  private get size(): number {
    return this.k * HAND_SIZE * clamp((this.view.scale / this.view.fit) ** 0.22, 0.94, 1.24);
  }

  /** Whether the thumb would lie over something that is wanted. */
  private covers(side: Side, u: number, more: number): boolean {
    if (!this.keep.length) return false;
    const p = this.spot(u, more);
    const a = this.arm(side, p.x, p.y, p.inward);
    // Along the thumb as painted.
    const way = a.hand + 207 * RAD;
    const reach = this.size;
    for (const c of this.keep) {
      for (const far of [0, 48, 96]) {
        const x = p.x + side * Math.cos(way) * far * reach;
        const y = p.y + Math.sin(way) * far * reach;
        const dx = c.w === undefined ? x - c.x : x - clamp(x, c.x, c.x + c.w);
        const dy = c.w === undefined ? y - c.y : y - clamp(y, c.y, c.y + c.h!);
        if (Math.hypot(dx, dy) < c.r + 24 * reach) return true;
      }
    }
    return false;
  }

  /** Both hands, left first, as they should be drawn now. */
  poses(): [Pose, Pose] {
    return this.hands.map((h) => {
      const p = this.spot(h.u, 0);
      const out = h.lift * CLEAR * this.k;
      let x = p.x - Math.cos(p.inward) * out;
      let y = p.y - Math.sin(p.inward) * out;
      const k = this.k;
      if (h.mode === 'move') {
        // The paper may be flung round meanwhile, but an arm keeps to its own side of the body.
        x = this.view.width / 2 + h.side * Math.max(NEAR_MIDLINE * k, h.side * (x - this.view.width / 2));
        y = Math.max(this.view.height / 2 + (HIGHEST - CLEAR) * k, y);
      }
      if (h.away) {
        x = mix(x, this.view.width / 2 + h.side * (REST.x + 90) * k, h.away);
        y = mix(y, this.view.height + 210 * k, h.away);
      }
      return this.poseAt(h.side, x, y, p.inward, {
        open: Math.max(h.lift, h.slack, h.away && h.mode === 'move' ? Math.min(1, h.away * 3) : 0),
        gone: h.mode === 'gone',
        behind: h.mode === 'move' && (h.awayTo ? h.t > 0.34 : h.awayFrom > 0.02 && h.t < 0.64),
      });
    }) as [Pose, Pose];
  }

  /** A hand with its fork at any spot, for when the sheet is being unfolded between them. */
  poseAt(side: Side, x: number, y: number, inward: number, rest: Pick<Pose, 'open' | 'gone' | 'behind'> = { open: 0, gone: false, behind: false }): Pose {
    const { width, height } = this.view;
    const a = this.arm(side, x, y, inward);
    return { side, x, y, hand: a.hand, arm: a.arm, bend: a.bend, wristX: width / 2 + side * a.wristX * this.k, wristY: height / 2 + a.wristY * this.k, size: this.size, strain: a.strain, ...rest };
  }

  /** The spot each hand has hold of or is making for, in sheet units. */
  spots(): Array<{ side: Side; mode: Hand['mode']; u: number; x: number; z: number; inward: number }> {
    return this.hands.map((h) => {
      const u = this.wrap(h.mode === 'move' ? h.to : h.u);
      return { side: h.side, mode: h.mode, u, ...this.edge(u) };
    });
  }
}
