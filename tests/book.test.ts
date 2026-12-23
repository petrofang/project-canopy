import { describe, expect, it } from 'vitest';
import { Expedition, GLOSSARY } from '../src/nature/Expedition';
import { Land } from '../src/nature/Land';
import { gatherLessons, lessonsAbout } from '../src/ui/book/lessons';
import { Depth, Newness } from '../src/ui/book/Newness';
import { argOf, readRoute, sectionOf } from '../src/ui/book/route';
import { find } from '../src/ui/book/search';
import { Words } from '../src/ui/book/Words';
import { CONTROLS } from '../src/ui/controls';
import camp from '../src/ui/CampSetup.ts?raw';
import glasses from '../src/ui/Glasses.ts?raw';
import hud from '../src/ui/HudController.ts?raw';
import compass from '../src/ui/Orienteering.ts?raw';
import walker from '../src/world/Player.ts?raw';
import { NoticeQueue } from '../src/ui/Notices';
import { LESSONS } from '../src/nature/Wayfinding';

describe('addresses in the field book', () => {
  it('still answers to every page name of the two older books', () => {
    const older = ['objectives', 'survey', 'here', 'trees', 'map', 'almanac', 'log', 'contents', 'specimens', 'places', 'cases', 'progress', 'letters', 'glossary', 'sightings'];
    for (const name of older) expect(sectionOf(readRoute(name)), name).not.toBeNull();
    expect(readRoute('trees')).toBe('kinds:tree');
    expect(readRoute('no such page')).toBe('today');
  });

  it('keeps what an address points at, colons and all, and sends places to their own page', () => {
    expect(argOf('entry:flora:sugar_maple')).toBe('flora:sugar_maple');
    expect(readRoute('entry:place:farm')).toBe('place:farm');
  });
});

describe('search', () => {
  const items = [
    { sort: 'Lesson', name: 'The star that stays', words: 'Polaris north maple', route: 'a' },
    { sort: 'Tree', name: 'Silver Maple', route: 'b' },
    { sort: 'Tree', name: 'Maple', route: 'c' },
    { sort: 'Moss', name: 'Robbins’ Moss', route: 'd' },
  ];
  it('puts a name before a mention, and wants every word answered', () => {
    expect(find(items, 'maple').map((f) => f.route)).toEqual(['c', 'b', 'a']);
    expect(find(items, 'silver polaris')).toEqual([]);
    expect(find(items, 'silver tree').map((f) => f.route)).toEqual(['b']);
  });
  it('does not mind which apostrophe is typed', () => {
    expect(find(items, "robbins'").map((f) => f.route)).toEqual(['d']);
  });
});

describe('words in running text', () => {
  const words = new Words(GLOSSARY);
  it('links a word once a page, escapes the rest, and leaves everyday senses alone', () => {
    words.reset();
    const html = words.text('Riffles <b> and a riffle. Stand still by the talus.');
    expect(html.match(/data-arg="Riffle"/g)).toHaveLength(1);
    expect(html).toContain('&lt;b&gt;');
    expect(html).toContain('data-arg="Talus"');
    expect(html).not.toContain('data-arg="Stand"');
    words.reset();
    expect(words.text('a riffle')).toContain('data-arg="Riffle"');
  });
});

describe('what is new', () => {
  it('takes an older save as already read, and marks only what comes after', () => {
    const n = new Newness();
    expect(n.load(undefined)).toBe(false);
    n.begin(['a', 'b']);
    expect([n.isNew('a'), n.isNew('c')]).toEqual([false, true]);
    const again = new Newness();
    again.load(n.serialize());
    expect([again.isNew('b'), again.isNew('c')]).toEqual([false, true]);
  });
  it('lets a mark go a step at a time: the tab, then the list, then the thing itself', () => {
    const n = new Newness();
    const marks = () => [n.isNew('a', Depth.Section), n.isNew('a', Depth.List), n.isNew('a')];
    n.see(['a'], Depth.Section);
    expect(marks()).toEqual([false, true, true]);
    n.see(['a'], Depth.List);
    n.see(['a'], Depth.Section);
    expect(marks()).toEqual([false, false, true]);
    const again = new Newness();
    again.load(JSON.parse(JSON.stringify(n.serialize())));
    expect([again.isNew('a', Depth.List), again.isNew('a')]).toEqual([false, true]);
  });
});

describe('lessons', () => {
  const e = new Expedition(new Land(() => 0, (x) => Math.abs(x)));
  const gather = (hasCamera = false) => gatherLessons({ wayfinding: LESSONS.map((l) => ({ ...l, unlocked: l.unlock === 'start' })), signs: ['halo'], logbook: e.logbook, hasCamera });
  it('gathers only what has been come to', () => {
    const keys = gather().map((l) => l.key);
    expect(keys).toContain('compass/reading_compass');
    expect(keys).toContain('weather/halo');
    expect(keys).not.toContain('sky/polaris');
    expect(keys.some((k) => /^(camera|tracks)/.test(k))).toBe(false);
    expect(gather(true).some((l) => l.group === 'camera')).toBe(true);
  });
  it('tells how an animal moves once it has a name, and of no other', () => {
    e.observe({ kind: 'fauna', id: 'red_fox', day: 1, season: 'spring', hour: 8, habitat: 'meadow', elevationM: 300, x: 0, z: 0 });
    const tracks = gather().filter((l) => l.group === 'tracks');
    expect(tracks).toHaveLength(1);
    expect(JSON.stringify(tracks)).not.toMatch(/Moose|Raccoon/);
    expect(lessonsAbout('fauna:red_fox', gather()).map((l) => l.key)).toEqual(['tracks/trot']);
  });
});

describe('notices that lead somewhere', () => {
  it('keep the page they are about, so that Tab can open it', () => {
    const q = new NoticeQueue();
    q.say('Something to puzzle out: {}.', 'note', { group: 'arrival', join: 'A', leads: 'case:a' });
    q.say('The Old Farm', 'note', { group: 'arrival', leads: 'place:farm' });
    q.update(1);
    expect(q.current?.leads).toBe('case:a');
  });
});

describe('the list of keys', () => {
  it('has every key the game listens for', () => {
    const used = new Set([...[hud, compass, glasses, camp, walker].join('\n').matchAll(/'Key([A-Z])'/g)].map((m) => m[1]));
    const listed = CONTROLS.flatMap((g) => g.list.map((c) => c.keys)).join(' ');
    for (const k of used) expect(new RegExp(`(^|[^A-Za-z])${k}([^A-Za-z]|$)`).test(listed), k).toBe(true);
  });
});
