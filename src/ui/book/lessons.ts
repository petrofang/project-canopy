/** Every lesson of the game in one list: compass, map, sky, weather, tracks and the trail camera. Pure logic. */
import cameraNotes from '../../data/trailcam.json';
import tracksData from '../../data/tracks.json';
import weatherData from '../../data/weather.json';
import type { Logbook } from '../../nature/Logbook';
import type { Lesson } from '../../nature/Wayfinding';
import { MAP_LESSONS } from '../map/lessons';
import { capital } from './html';
import type { Route } from './route';

export type LessonGroup = 'compass' | 'sky' | 'map' | 'weather' | 'tracks' | 'camera';

export interface LessonPage {
  /** `group/id`, which is also how it is addressed. */
  key: string;
  group: LessonGroup;
  title: string;
  passages: Array<{ lead?: string; text: string }>;
  sources: readonly string[];
  verified: boolean;
}

/** The groups in order, each with how it grows. */
export const LESSON_GROUPS: ReadonlyArray<{ id: LessonGroup; label: string; grows: string }> = [
  { id: 'compass', label: 'With a compass', grows: 'Use the compass and more will be written here: walk on a bearing, look back along one, hold it near iron.' },
  { id: 'map', label: 'Reading the map', grows: 'Each of these can be tried on the paper map, on this ground.' },
  { id: 'sky', label: 'North without a compass', grows: 'Stop for the sun at noon, a clear night, a leaning tree or a mossy trunk. Each has something to say about north, and not all of it is true.' },
  { id: 'weather', label: 'Reading the weather', grows: 'Signs you notice in the sky, on the ground and on the instruments at the station are written here.' },
  { id: 'tracks', label: 'How they move', grows: 'Put a name to an animal, by sight or by its prints, and the way it walks goes in here.' },
  { id: 'camera', label: 'The trail camera', grows: 'What is worth knowing about leaving a camera in the woods.' },
];

const SKY = new Set(['shadow_stick', 'noon_sun', 'watch', 'polaris', 'orion', 'crescent_moon', 'natural_compasses', 'moss']);

interface Taught {
  id: string;
  title: string;
  body: string;
  tryIt: string;
  truth?: string;
  sources: readonly string[];
  verified?: boolean;
}

const page = (group: LessonGroup, l: Taught): LessonPage => ({
  key: `${group}/${l.id}`,
  group,
  title: l.title,
  passages: [{ text: l.body }, { lead: 'Try it.', text: l.tryIt }, ...(l.truth ? [{ lead: 'How well this works.', text: l.truth }] : [])],
  sources: l.sources,
  verified: l.verified ?? true,
});

const WEATHER = new Map((weatherData.lessons as Taught[]).map((l) => [l.id, page('weather', l)]));

interface TrackLike {
  id: string;
  name: string;
  usual: string;
  gait: string;
  tells: string;
  verified: boolean;
  sources: string[];
}

/** A page for each way of moving, telling only of animals already named. */
function gaits(logbook: Logbook): LessonPage[] {
  const tracks = tracksData.tracks as unknown as TrackLike[];
  return Object.entries(tracksData.gaits as Record<string, { name: string; words: string }>).flatMap(([id, g]) => {
    const known = tracks.filter((t) => {
      const e = logbook.entry(t.id, 'fauna');
      return t.usual === id && !!e && logbook.level(e) !== 'unknown';
    });
    if (!known.length) return [];
    const told = known.slice(0, 4);
    return [{
      key: `tracks/${id}`,
      group: 'tracks' as const,
      title: g.words,
      passages: [{ text: `${capital(g.name)}.` }, ...told.map((t) => ({ lead: `${t.name}.`, text: `${t.gait} ${t.tells}`.trim() })), ...(known.length > told.length ? [{ text: `Also: ${known.slice(4).map((t) => t.name.toLowerCase()).join(', ')}.` }] : [])],
      sources: [...new Set(told.flatMap((t) => t.sources))],
      verified: told.every((t) => t.verified),
    }];
  });
}

export function gatherLessons(from: {
  wayfinding: ReadonlyArray<Lesson & { unlocked: boolean }>;
  /** Signs of the weather noticed so far. */
  signs: Iterable<string>;
  logbook: Logbook;
  hasCamera: boolean;
}): LessonPage[] {
  const way = from.wayfinding.filter((l) => l.unlocked).map((l) => page(SKY.has(l.id) ? 'sky' : 'compass', l));
  const camera = from.hasCamera
    ? [...cameraNotes.practice, ...cameraNotes.learn].map((n, i): LessonPage => ({ key: `camera/${i}`, group: 'camera', title: n.title, passages: [{ text: n.text }], sources: n.sources, verified: n.verified }))
    : [];
  return [
    ...way.filter((l) => l.group === 'compass'),
    ...MAP_LESSONS.map((l) => page('map', l)),
    ...way.filter((l) => l.group === 'sky'),
    ...[...from.signs].flatMap((id) => WEATHER.get(id) ?? []),
    ...gaits(from.logbook),
    ...camera,
  ];
}

export const lessonRoute = (key: string): Route => `lessons:${key}`;

/** Where a wayfinding lesson is found. */
export const wayLesson = (id: string): Route => lessonRoute(`${SKY.has(id) ? 'sky' : 'compass'}/${id}`);

/** Things in the book that a lesson is about, by address without the page: `sky:UMa`, `evidence:flag_trees`, `place:beaver`. */
const ABOUT: Readonly<Record<string, readonly string[]>> = {
  'sky/polaris': ['sky:UMa', 'sky:UMi', 'sky:Cas'],
  'sky/orion': ['sky:Ori'],
  'sky/crescent_moon': ['sky:moon'],
  'sky/natural_compasses': ['evidence:flag_trees', 'evidence:pillow_and_cradle'],
  'weather/halo': ['sky:moon'],
  'weather/rime': ['place:summit', 'evidence:flag_trees'],
  'weather/glaze': ['evidence:ice_storm_crown'],
  'weather/steam': ['place:beaver'],
  'weather/sound': ['place:falls'],
  'map/handrails': ['place:ravine'],
  'map/vees': ['place:falls'],
  'map/contours': ['place:summit'],
  'map/resection': ['place:summit'],
};

export const subjectsOf = (lesson: string): readonly string[] => ABOUT[lesson] ?? [];
/** Lessons about an animal are found by how it moves; about anything else, from the list above. */
export function lessonsAbout(key: string, all: readonly LessonPage[], usual: (id: string) => string | undefined = gaitOf): LessonPage[] {
  const gait = key.startsWith('fauna:') ? usual(key.slice(6)) : undefined;
  return all.filter((l) => l.key === `tracks/${gait}` || ABOUT[l.key]?.includes(key));
}

function gaitOf(id: string): string | undefined {
  return (tracksData.tracks as unknown as TrackLike[]).find((t) => t.id === id)?.usual;
}
