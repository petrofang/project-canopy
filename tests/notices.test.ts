import { describe, expect, it } from 'vitest';
import { NoticeQueue, readingTime } from '../src/ui/Notices';

const text = (q: NoticeQueue) => (q.current ? q.textOf(q.current) : null);
/** Lets time pass in small steps, as frames do, and lists what was shown. */
function run(q: NoticeQueue, seconds: number, attention: Parameters<NoticeQueue['update']>[1] = 'free'): string[] {
  const seen: string[] = [];
  for (let t = 0; t < seconds; t += 0.1) {
    q.update(0.1, attention);
    const now = text(q);
    if (now && seen[seen.length - 1] !== now) seen.push(now);
  }
  return seen;
}

describe('the notice queue', () => {
  it('shows one thing at a time, the most important first', () => {
    const q = new NoticeQueue();
    q.say('A jay calls.', 'whisper');
    q.say('Rain is coming.');
    q.say('You found her lens.', 'news');
    expect(run(q, 14)).toEqual(['You found her lens.', 'Rain is coming.', 'A jay calls.']);
    run(q, 5);
    expect(q.current).toBeNull();
  });

  it('merges notices that differ only in what they name, and joins a group into one', () => {
    const q = new NoticeQueue();
    q.say('You now carry the borer.', 'news', { group: 'reward' });
    for (const place of ['The Old Farm', 'The Falls', 'The Old Farm', 'The Pool']) q.say('Marked on your map: {}.', 'news', { group: 'reward', join: place });
    q.update(0.1);
    expect(text(q)).toBe('You now carry the borer. Marked on your map: The Old Farm, The Falls and The Pool.');
    expect(q.pending).toBe(0);
  });

  it('does not rewrite what is being read, or mix one place with the next', () => {
    const q = new NoticeQueue();
    q.say('The Old Farm', 'note', { group: 'farm' });
    q.say('A question: {}.', 'note', { group: 'farm', join: 'the field' });
    run(q, 2.8);
    q.say('A question: {}.', 'note', { group: 'farm', join: 'the wall' });
    q.say('Oak Ridge', 'note', { group: 'ridge' });
    expect(run(q, 14)).toEqual(['The Old Farm A question: the field.', 'A question: the wall.', 'Oak Ridge']);
  });

  it('holds back while the player is watching something, but not for ever', () => {
    const q = new NoticeQueue();
    q.say('Rain is coming.');
    q.say('You found her lens.', 'news');
    expect(run(q, 20, 'busy')).toEqual([]);
    expect(run(q, 12, 'busy')).toEqual(['You found her lens.']);
    q.dismiss();
    expect(run(q, 2)).toEqual(['Rain is coming.']);
  });

  it('answers the player at once, then goes back to what it was saying', () => {
    const q = new NoticeQueue();
    q.say('Rain is coming over the western mountain.');
    run(q, 1);
    q.say('The corer needs dry ground', 'answer');
    expect(text(q)).toBe('The corer needs dry ground');
    q.say('The corer needs dry ground', 'answer');
    expect(q.pending).toBe(1);
    expect(run(q, 5)).toContain('Rain is coming over the western mountain.');
  });

  it('keeps its place behind a full page, and lets small talk go stale', () => {
    const q = new NoticeQueue();
    q.say('A jay calls.', 'whisper');
    q.say('You found her lens.', 'news');
    expect(run(q, 60, 'covered')).toEqual([]);
    expect(q.pending).toBe(2);
    expect(run(q, 26, 'busy')).toEqual([]);
    expect(run(q, 12)).toEqual(['You found her lens.']);
  });

  it('forgets the day before after a night, except for news', () => {
    const q = new NoticeQueue();
    q.say('Rain is coming.');
    q.say('You found her lens.', 'news');
    q.say('A lesson.', 'note', { page: 'lesson', fresh: Infinity });
    q.settle();
    q.say('Day 4, spring.', 'answer');
    expect(run(q, 20)).toEqual(['Day 4, spring.', 'You found her lens.', 'A lesson.']);
  });

  it('takes back what is no longer true', () => {
    const q = new NoticeQueue();
    q.say('Something to puzzle out: {}.', 'note', { join: 'The stone' });
    q.say('Something to puzzle out: {}.', 'note', { join: 'The pool' });
    q.say('You can argue {}. Go on.', 'news', { join: '<b>Who fell?</b>' });
    q.say('You can argue {}. Go on.', 'news', { join: '<b>The stone</b>' });
    q.retract('<b>The stone</b>');
    q.retract('The stone');
    expect(run(q, 12)).toEqual(['You can argue <b>Who fell?</b> Go on.', 'Something to puzzle out: The pool.']);
  });

  it('puts a new tool before everything else, and never lets a card be lost to a short reply', () => {
    const q = new NoticeQueue();
    q.say('Oak Ridge');
    q.say('Marked on your map.', 'news');
    q.say('Now in your pack: hand lens.', 'gift', { page: 'tool-card' });
    run(q, 1);
    expect(text(q)).toBe('Now in your pack: hand lens.');
    q.say('Too far off.', 'answer');
    expect(run(q, 40)).toEqual(['Too far off.', 'Now in your pack: hand lens.', 'Marked on your map.', 'Oak Ridge']);
    q.say('New: bloodroot.', 'answer', { page: 'find-card', fresh: 20 });
    q.say('New: wild ginger.', 'answer', { page: 'find-card', fresh: 20 });
    q.say('Too far off.', 'answer');
    expect(run(q, 20)).toEqual(['Too far off.', 'New: wild ginger.']);
  });

  it('cuts a find short when a tool has been earned, but gives it time to be seen', () => {
    const q = new NoticeQueue();
    q.say(`New: ${'word '.repeat(50)}`, 'answer', { page: 'find-card' });
    run(q, 2);
    q.say('Now in your pack: hand lens.', 'gift', { page: 'tool-card' });
    run(q, 1);
    expect(text(q)).toContain('New:');
    run(q, 2);
    expect(text(q)).toBe('Now in your pack: hand lens.');
  });

  it('drops what has stopped being true by the time its turn comes', () => {
    const q = new NoticeQueue();
    let sealed = true;
    q.say('You cannot read this place yet.', 'note', { still: () => sealed });
    run(q, 5, 'busy');
    sealed = false;
    expect(run(q, 5)).toEqual([]);
  });

  it('gives longer words longer, not counting markup', () => {
    expect(readingTime('<b class="a b c d e f g h i j k l m">Short</b>')).toBe(3);
    expect(readingTime('word '.repeat(20))).toBeGreaterThan(8);
    expect(readingTime('word '.repeat(500))).toBe(16);
  });
});
