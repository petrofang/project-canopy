import { describe, expect, it } from 'vitest';
import faunaData from '../src/data/fauna.json';
import type { FaunaRecord } from '../src/nature/types';
import { composeCue, CUES, type CueName } from '../src/sound/Cues';
import { fft } from '../src/sound/render';
import { renderNotes, scoreDuration, splitScore, type Note } from '../src/sound/Score';
import { compose, VOICES } from '../src/sound/voices';

const callers = (faunaData.fauna as unknown as FaunaRecord[]).filter((f) => f.call).map((f) => f.id);
const RATE = 24000;
/** Rendering every species takes a while on a busy machine. */
const PATIENCE = 60000;

/**
 * Where field guides and sonograms put each voice: the band (Hz) holding most of its energy, and how long
 * one performance may last (s). Species with two kinds of call span both. The bands from blue_jay to american_toad
 * were set from general knowledge of these voices and written descriptions, not measured from recordings.
 */
const PUBLISHED: Record<string, [low: number, high: number, shortest: number, longest: number]> = {
  hermit_thrush: [1500, 7000, 6, 12], wood_thrush: [1700, 8000, 4, 7], veery: [1700, 5800, 1.5, 3],
  bicknells_thrush: [2400, 7500, 1, 2.5], black_throated_blue_warbler: [3000, 7000, 0.8, 2.5], black_throated_green_warbler: [3500, 6800, 1, 2],
  ovenbird: [2500, 7000, 2, 4.5], winter_wren: [3000, 9000, 5, 10], white_throated_sparrow: [2600, 4600, 2.5, 4.5],
  dark_eyed_junco: [3000, 7000, 1, 2.2], boreal_chickadee: [1800, 7500, 0.3, 3], black_capped_chickadee: [2400, 8500, 0.6, 4],
  canada_jay: [1000, 4500, 1.5, 5], spruce_grouse: [60, 300, 0.8, 2.5], ruffed_grouse: [30, 150, 7, 11.5], american_woodcock: [2300, 7000, 2, 8],
  bobolink: [1700, 8000, 2.5, 5], barred_owl: [220, 950, 3.4, 5], pileated_woodpecker: [380, 3200, 0.9, 3], yellow_bellied_sapsucker: [500, 3000, 1.2, 4],
  belted_kingfisher: [2000, 7500, 1.3, 3], great_blue_heron: [200, 2300, 0.4, 2.2], wood_duck: [1000, 6000, 0.8, 3], common_raven: [300, 2000, 0.6, 3],
  american_pipit: [4000, 7600, 0.3, 4], broad_winged_hawk: [3500, 4800, 0.8, 1.5], wild_turkey: [450, 2700, 0.7, 3], moose: [90, 700, 1.5, 5],
  white_tailed_deer: [700, 5500, 0.25, 3], american_beaver: [50, 5000, 0.8, 1.6], river_otter: [700, 5500, 0.4, 3], red_fox: [450, 3200, 0.6, 1.8],
  porcupine: [300, 2200, 0.8, 5], red_squirrel: [1800, 9000, 1.2, 4], eastern_chipmunk: [1000, 7000, 2.5, 6.5], wood_frog: [450, 2200, 0.6, 3],
  blue_jay: [1500, 6000, 0.7, 3], american_robin: [1700, 3700, 3, 10], american_goldfinch: [3000, 6000, 1.5, 4.5],
  white_breasted_nuthatch: [1100, 4000, 0.4, 2.5], red_breasted_nuthatch: [1700, 5200, 1.2, 4.5], downy_woodpecker: [700, 5200, 0.5, 3],
  hairy_woodpecker: [500, 6000, 0.5, 3], red_winged_blackbird: [1500, 5000, 0.8, 1.6], song_sparrow: [2000, 7500, 1.5, 4], american_crow: [450, 3500, 0.8, 3.5],
  red_tailed_hawk: [1300, 5500, 1.8, 3.2], bald_eagle: [1800, 5000, 0.7, 2.5], common_loon: [500, 2600, 1, 7], great_horned_owl: [200, 700, 2, 3.5],
  northern_saw_whet_owl: [950, 1300, 4, 11], mallard: [500, 3800, 0.9, 3.2], canada_goose: [280, 2700, 1, 5], ruby_throated_hummingbird: [4500, 9500, 0.5, 5],
  mourning_dove: [380, 800, 2.8, 4.5], coyote: [400, 3500, 3, 10], eastern_gray_squirrel: [900, 6000, 0.8, 4], woodchuck: [1500, 4500, 0.6, 1.5],
  northern_flying_squirrel: [3500, 7000, 1, 7], american_toad: [1350, 1950, 5, 13], spring_peeper: [2500, 3400, 2, 7], gray_treefrog: [900, 2600, 2.5, 5], green_frog: [150, 1800, 0.2, 1.8],
};

/** The band that holds the middle 90 % of a performance's energy. */
function heardBand(notes: readonly Note[]): [number, number] {
  const { left, right } = renderNotes(notes, RATE, 1);
  const size = 1024;
  const power = new Float64Array(size / 2);
  const re = new Float32Array(size);
  const im = new Float32Array(size);
  for (let at = 0; at + size < left.length; at += size) {
    for (let i = 0; i < size; i++) {
      const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
      re[i] = (left[at + i] + (right ? right[at + i] : 0)) * window;
      im[i] = 0;
    }
    fft(re, im);
    for (let b = 1; b < size / 2; b++) power[b] += re[b] * re[b] + im[b] * im[b];
  }
  const total = power.reduce((a, b) => a + b, 0);
  let sum = 0;
  let low = 0;
  let high = 0;
  for (let b = 0; b < size / 2; b++) {
    sum += power[b];
    if (!low && sum > total * 0.05) low = b;
    if (!high && sum > total * 0.95) high = b;
  }
  return [(low * RATE) / size, (high * RATE) / size];
}

const pitch = (n: Note): number => (typeof n.f === 'number' ? n.f : Math.max(...n.f));
const onsets = (notes: readonly Note[]): number[] => [...new Set(notes.map((n) => Math.round(n.t * 1e5) / 1e5))].sort((a, b) => a - b);

describe('animal voices', () => {
  it('has a score for every calling species and only for those', () => {
    expect(Object.keys(VOICES).sort()).toEqual([...callers].sort());
    expect(compose('black_bear', 1, 0)).toEqual([]);
  });

  it.each(callers)('%s stays in its published pitch range and length', (id) => {
    const [low, high, shortest, longest] = PUBLISHED[id];
    for (let seed = 1; seed <= 8; seed++) {
      const notes = compose(id, seed * 101, seed);
      const seconds = scoreDuration(notes);
      expect(seconds, `seed ${seed} length`).toBeGreaterThan(shortest);
      expect(seconds, `seed ${seed} length`).toBeLessThan(longest);
      const [from, to] = heardBand(notes);
      expect(from, `seed ${seed} lowest`).toBeGreaterThanOrEqual(low - RATE / 1024);
      expect(to, `seed ${seed} highest`).toBeLessThanOrEqual(high);
    }
  }, PATIENCE);

  it('never clips or falls silent on the way to the mixer', () => {
    for (const id of callers) {
      const { left, right } = renderNotes(compose(id, 5, 0), RATE, 5);
      let peak = 0;
      for (const ear of [left, right]) for (const v of ear ?? []) peak = Math.max(peak, Math.abs(v));
      expect(peak, id).toBeGreaterThan(0.12);
      expect(peak, id).toBeLessThan(1.5);
    }
  }, PATIENCE);

  it('is never sung twice alike, but an individual can be recalled exactly', () => {
    for (const id of callers) {
      expect(compose(id, 7, 0), id).toEqual(compose(id, 7, 0));
      expect(compose(id, 7, 1), id).not.toEqual(compose(id, 7, 0));
      expect(compose(id, 8, 0), id).not.toEqual(compose(id, 7, 0));
    }
  });

  it('keeps every note when a song is split for rendering', () => {
    const song = compose('winter_wren', 3, 0);
    const parts = splitScore(song, 0.5);
    expect(parts.flat()).toHaveLength(song.length);
    expect(song.length).toBeGreaterThan(100);
    for (const part of parts) expect(Math.max(...part.map((n) => n.t)) - part[0].t).toBeLessThan(0.5);
  });
});

describe('telltale rhythms and tunes', () => {
  it('a ruffed grouse accelerates and a sapsucker slows down', () => {
    const beats = (id: string) => onsets(compose(id, 4, 0).filter((n) => !n.noise)).map((t, i, all) => t - (all[i - 1] ?? 0)).slice(1);
    const grouse = beats('ruffed_grouse');
    expect(grouse.length).toBeGreaterThan(38);
    expect(grouse[0]).toBeGreaterThan(0.7);
    for (let i = 1; i < grouse.length - 9; i++) expect(grouse[i]).toBeLessThan(grouse[i - 1]);
    expect(grouse[grouse.length - 8]).toBeLessThan(0.07);
    const sapsucker = beats('yellow_bellied_sapsucker');
    expect(Math.max(...sapsucker.slice(0, 4))).toBeLessThan(0.07);
    expect(sapsucker[sapsucker.length - 1] + sapsucker[sapsucker.length - 2]).toBeGreaterThan(0.28);
  });

  it('an ovenbird gets louder and a veery spirals downward', () => {
    const teacher = compose('ovenbird', 2, 0);
    expect(teacher[teacher.length - 1].a!).toBeGreaterThan(teacher[1].a! * 5);
    const turns = compose('veery', 2, 0).filter((n) => (n.pan ?? 0) < 0).map(pitch);
    for (let i = 1; i < turns.length; i++) expect(turns[i]).toBeLessThan(turns[i - 1]);
  });

  it('a hermit thrush opens each phrase with a long note on a new pitch', () => {
    const opening = compose('hermit_thrush', 6, 0).filter((n) => n.d > 0.33 && !n.pan).map(pitch);
    expect(opening).toHaveLength(3);
    expect(Math.abs(Math.log2(opening[1] / opening[0]))).toBeGreaterThan(0.2);
    expect(Math.abs(Math.log2(opening[2] / opening[1]))).toBeGreaterThan(0.2);
  });

  it('a barred owl asks who cooks for you, who cooks for you-all', () => {
    const hoots = compose('barred_owl', 1, 0);
    expect(hoots).toHaveLength(9);
    const gaps = hoots.slice(1).map((n, i) => n.t - hoots[i].t - hoots[i].d);
    expect(gaps.indexOf(Math.max(...gaps))).toBe(3);
    const all = hoots[8].f as number[];
    expect(all[all.length - 1]).toBeLessThan(all[0] * 0.7);
  });
});

describe('interface cues', () => {
  it.each(Object.keys(CUES) as CueName[])('%s is short and gentle', (name) => {
    const notes = composeCue(name, 3);
    expect(scoreDuration(notes)).toBeLessThan(3.2);
    const { left } = renderNotes(notes, RATE, 1);
    expect(left.reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeLessThan(0.6);
  });
});
