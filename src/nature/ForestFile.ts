/**
 * The forest file: the grown forest packed column by column into about ten bytes a tree.
 * All numbers are little-endian. Positions span the land in 16 bits, about 2.5 cm a step.
 */
import { LAND_HALF } from './Land';
import { STAND_SPECIES } from './StandSpecies';
import type { FallCause, StandLog, StandSnag, StandTree } from './StandSim';

const MAGIC = 0x52544645;
const VERSION = 1;
const SPAN = LAND_HALF * 2;
const FIRST_YEAR = 1769;
const CAUSES: readonly FallCause[] = ['wind', 'hurricane', 'decay'];

const SPROUT = 16;
const SAPLING = 32;
const BROKEN = 64;
const LEAN = 128;

export interface PackedTree extends Omit<StandTree, 'height' | 'light'> {
  /** Height relative to a mature tree. */
  scale: number;
  sapling: boolean;
}

export interface PackedSnag extends Omit<StandSnag, 'height'> {
  scale: number;
}

export interface PackedForest {
  year: number;
  trees: PackedTree[];
  snags: PackedSnag[];
  logs: StandLog[];
}

const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
const packAngle = (a: number): number => Math.round((((a / (2 * Math.PI)) % 1) + 1) * 256) % 256;
const packPlace = (v: number): number => Math.max(0, Math.min(65535, Math.round(((v + LAND_HALF) / SPAN) * 65535)));
/** 0 means none; releases older than the farms are left out. */
const packYear = (y: number | undefined): number => (y === undefined || y <= FIRST_YEAR ? 0 : byte(y - FIRST_YEAR));

class Writer {
  private readonly bytes: number[] = [];

  u8(v: number): void {
    this.bytes.push(v & 255);
  }

  u16(v: number): void {
    this.bytes.push(v & 255, (v >> 8) & 255);
  }

  column<T>(items: readonly T[], value: (t: T) => number, wide = false): void {
    for (const t of items) wide ? this.u16(value(t)) : this.u8(value(t));
  }

  done(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

class Reader {
  private at = 0;
  private readonly view: DataView;

  constructor(buffer: ArrayBuffer) {
    this.view = new DataView(buffer);
  }

  u8(): number {
    return this.view.getUint8(this.at++);
  }

  u16(): number {
    this.at += 2;
    return this.view.getUint16(this.at - 2, true);
  }

  column(n: number, wide = false): number[] {
    return Array.from({ length: n }, () => (wide ? this.u16() : this.u8()));
  }
}

export interface ForestSource {
  year: number;
  trees: ReadonlyArray<StandTree & { sapling: boolean }>;
  snags: readonly StandSnag[];
  logs: readonly StandLog[];
}

export function encodeForest({ year, trees, snags, logs }: ForestSource): Uint8Array {
  const w = new Writer();
  w.u16(MAGIC & 0xffff);
  w.u16(MAGIC >>> 16);
  w.u16(VERSION);
  w.u16(year);
  w.u16(trees.length);
  w.u16(snags.length);
  w.u16(logs.length);

  const clumps = new Map<number, number>();
  for (const t of trees) if (t.sprout && !clumps.has(t.sprout)) clumps.set(t.sprout, clumps.size + 1);
  w.column(trees, (t) => t.species | (t.sprout ? SPROUT : 0) | (t.sapling ? SAPLING : 0) | (t.brokenTop ? BROKEN : 0) | (t.lean !== null ? LEAN : 0));
  w.column(trees, (t) => packPlace(t.x), true);
  w.column(trees, (t) => packPlace(t.z), true);
  w.column(trees, (t) => byte((t.height / STAND_SPECIES[t.species].matureHeight) * 160));
  w.column(trees, (t) => byte(t.dbhCm * 2));
  w.column(trees, (t) => t.birthYear, true);
  w.column(trees, (t) => packYear(t.releases[0]));
  w.column(trees, (t) => packYear(t.releases[1]));
  w.column(trees.filter((t) => t.sprout), (t) => clumps.get(t.sprout)!, true);
  w.column(trees.filter((t) => t.lean !== null), (t) => packAngle(t.lean!));

  w.column(snags, (s) => s.species);
  w.column(snags, (s) => packPlace(s.x), true);
  w.column(snags, (s) => packPlace(s.z), true);
  w.column(snags, (s) => byte((s.height / STAND_SPECIES[s.species].matureHeight) * 160));
  w.column(snags, (s) => byte(s.dbhCm * 2));
  w.column(snags, (s) => byte(s.standing * 255));
  w.column(snags, (s) => packYear(s.deathYear));

  w.column(logs, (l) => l.species | (CAUSES.indexOf(l.cause) << 4));
  w.column(logs, (l) => packPlace(l.x), true);
  w.column(logs, (l) => packPlace(l.z), true);
  w.column(logs, (l) => packAngle(l.angle));
  w.column(logs, (l) => byte(l.length * 5));
  w.column(logs, (l) => byte(l.dbhCm * 2));
  w.column(logs, (l) => packYear(l.fellYear));
  w.column(logs, (l) => byte(l.decay * 255));
  return w.done();
}

export function decodeForest(buffer: ArrayBuffer): PackedForest {
  const r = new Reader(buffer);
  const magic = r.u16() + r.u16() * 65536;
  const version = r.u16();
  if (magic !== MAGIC || version !== VERSION) throw new Error(`Not a version ${VERSION} forest file`);
  const year = r.u16();
  const [nt, ns, nl] = [r.u16(), r.u16(), r.u16()];
  const place = (v: number) => (v / 65535) * SPAN - LAND_HALF;
  const angle = (v: number) => (v / 256) * 2 * Math.PI;

  const kind = r.column(nt);
  const [x, z] = [r.column(nt, true), r.column(nt, true)];
  const [scale, dbh] = [r.column(nt), r.column(nt)];
  const birth = r.column(nt, true);
  const [first, second] = [r.column(nt), r.column(nt)];
  const clump = r.column(kind.filter((k) => k & SPROUT).length, true);
  const lean = r.column(kind.filter((k) => k & LEAN).length);
  let c = 0;
  let l = 0;
  const trees = kind.map((k, i): PackedTree => ({
    species: k & 15,
    x: place(x[i]),
    z: place(z[i]),
    scale: scale[i] / 160,
    dbhCm: dbh[i] / 2,
    birthYear: birth[i],
    releases: [first[i], second[i]].filter((v) => v > 0).map((v) => v + FIRST_YEAR),
    sprout: k & SPROUT ? clump[c++] : 0,
    sapling: (k & SAPLING) !== 0,
    brokenTop: (k & BROKEN) !== 0,
    lean: k & LEAN ? angle(lean[l++]) : null,
  }));

  const s = { species: r.column(ns), x: r.column(ns, true), z: r.column(ns, true), scale: r.column(ns), dbh: r.column(ns), standing: r.column(ns), death: r.column(ns) };
  const snags = s.species.map((species, i): PackedSnag => ({
    species, x: place(s.x[i]), z: place(s.z[i]), scale: s.scale[i] / 160, dbhCm: s.dbh[i] / 2, standing: s.standing[i] / 255, deathYear: s.death[i] + FIRST_YEAR,
  }));

  const g = { kind: r.column(nl), x: r.column(nl, true), z: r.column(nl, true), angle: r.column(nl), length: r.column(nl), dbh: r.column(nl), fell: r.column(nl), decay: r.column(nl) };
  const logs = g.kind.map((k, i): StandLog => ({
    species: k & 15, cause: CAUSES[k >> 4], x: place(g.x[i]), z: place(g.z[i]), angle: angle(g.angle[i]), length: g.length[i] / 5, dbhCm: g.dbh[i] / 2, fellYear: g.fell[i] + FIRST_YEAR, decay: g.decay[i] / 255,
  }));
  return { year, trees, snags, logs };
}
