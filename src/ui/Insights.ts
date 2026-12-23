import { bearingOfYaw } from '../nature/Bearing';
import type { CatalogueEntry, EntryLevel } from '../nature/Logbook';
import { dayPartOf } from '../nature/Logbook';
import type { Expedition } from '../nature/Expedition';
import type { FocusTarget } from '../nature/Field';
import { plainName } from '../nature/FieldBook';
import * as insight from '../nature/Insight';
import { ageInWords, type Substrate } from '../nature/TrackGround';
import type { FaunaRecord, Observable } from '../nature/types';
import { sunDirection, sunTimes } from '../sky/Astronomy';
import type { SceneManager } from '../world/SceneManager';
import treesData from '../data/trees.json';
import './progress.css';

/** Seconds of looking at nothing in particular before the place begins to speak. */
const TAKE_IN = 0.9;
/** Seconds a line stays once the look is over. */
const LINGER = 5;
const VOICE_LINGER = 5;
/** Seconds before the same kind of bird is named by voice again. */
const VOICE_REST = 40;
const VOICE_RANGE = 90;
const SCOLDERS = new Set(['black_capped_chickadee', 'boreal_chickadee', 'canada_jay', 'blue_jay', 'red_squirrel', 'eastern_chipmunk', 'american_robin', 'red_breasted_nuthatch', 'white_breasted_nuthatch', 'tufted_titmouse', 'american_crow']);
const HUNTERS = new Set(['barred_owl', 'great_horned_owl', 'northern_saw_whet_owl', 'broad_winged_hawk', 'red_tailed_hawk', 'coopers_hawk', 'fisher', 'american_marten', 'bobcat', 'red_fox', 'coyote', 'american_mink']);
const HUNTER_RANGE = 55;
/** Trees this thin are left out when judging the age of a wood. */
const GROWN_CM = 12;
const THIS_YEAR = 2025;
/** Share of the usual noise an animal hears once the player walks quietly. */
const SOFT = 0.7;

const LEAST_LIGHT: Record<string, number> = { 'very tolerant': 0.05, tolerant: 0.12, intermediate: 0.35, intolerant: 0.6 };
const SITE_TREES: insight.SiteTree[] = treesData.trees.map((t) => ({ name: t.name, soilPh: t.soilPh, moistureRange: t.moistureRange, light: LEAST_LIGHT[t.shadeTolerance] ?? 0.3 }));

/** What a glance adds to the label of whatever is being looked at. */
export interface Glance {
  /** Replaces the name, when it is too far off for this player to be sure. */
  name?: string;
  /** How far off it is, for a player who can judge that. */
  far?: string;
  /** Named with confidence in spite of the distance. */
  sure?: boolean;
  remark?: string;
}

/**
 * The field crafts at work: what a player with these abilities notices about what they look at, hear, or simply
 * stand in. Holding the look key on nothing in particular takes in the place itself.
 */
export class Insights {
  private readonly scene: SceneManager;
  private readonly expedition: Expedition;
  private readonly line: HTMLElement;
  private readonly heard = new Map<string, number>();
  private held = 0;
  /** Whether this look has had something to say. */
  private taken = false;
  private stay = 0;
  private clock = 0;

  constructor(host: HTMLElement, scene: SceneManager, expedition: Expedition) {
    this.scene = scene;
    this.expedition = expedition;
    this.line = document.createElement('div');
    this.line.className = 'take-in';
    host.appendChild(this.line);
    const before = scene.fauna.onCall;
    scene.fauna.onCall = (record, at, volume) => {
      before?.(record, at, volume);
      this.voice(record, at);
    };
  }

  private has(a: Parameters<Expedition['crafts']['has']>[0]): boolean {
    return this.expedition.crafts.has(a);
  }

  /** What a tracker sees in a print or sign without kneeling, or null for anybody else. */
  sign(maker: string, state: string, ageDays: number, substrate: Substrate): string | null {
    const e = this.expedition.logbook.entry(maker, 'fauna');
    const named = this.has('track_name') && !!e && this.expedition.logbook.level(e) !== 'unknown';
    const age = this.has('track_age') ? ageInWords(ageDays, substrate) : '';
    if (!named && !age) return null;
    return `<b class="${named ? 'found' : 'unknown'}">${named ? e!.name : insight.capital(state)}</b>${named ? ` · ${state}` : ''}${age ? `<span class="remark">${age}</span>` : ''}`;
  }

  private get heading(): number {
    return bearingOfYaw(this.scene.player.yaw);
  }

  /** Sun, stars or neither to steer by from here. */
  private get skyGuide(): 'sun' | 'stars' | null {
    const { atmosphere: a, weatherNow: w } = this.scene;
    if (a.canopy > 0.6 || (w.sky !== 'clear' && w.sky !== 'fair')) return null;
    return a.night > 0.8 ? 'stars' : a.daylight > 0.3 ? 'sun' : null;
  }

  /** @param settled the player is still looking at something they have already written down */
  update(dt: number, looking: boolean, target: FocusTarget | null, settled = false): void {
    this.clock += dt;
    this.scene.footfall = this.has('soft_step') ? SOFT : 1;
    const idle = looking && !this.scene.binoculars.raised && (settled || !target || (!!target.obstacle && target.obstacle !== 'needs_loupe'));
    const before = this.held;
    this.held = idle ? this.held + dt : 0;
    if (idle) {
      if (before < TAKE_IN && this.held >= TAKE_IN) {
        const text = this.takeIn().join(' ');
        this.taken = !!text;
        this.show(text, LINGER);
      }
      if (this.held >= TAKE_IN && this.taken) this.stay = Math.max(this.stay, LINGER * 0.6);
    }
    if (this.stay > 0 && (this.stay -= dt) <= 0) this.line.classList.remove('on');
  }

  private show(text: string, seconds: number): void {
    if (!text) return;
    this.line.textContent = text;
    this.line.classList.add('on');
    this.stay = seconds;
  }

  /* ---------------------------------------------------------------- one thing */

  glance(t: FocusTarget, entry: CatalogueEntry, level: EntryLevel): Glance {
    if (level === 'unknown' || t.byEar) return {};
    const s = t.subject;
    const far = t.obstacle === 'too_far';
    if (far && entry.group === 'bird' && !this.has('bird_by_shape')) return { name: 'A bird, too far off to be sure of' };
    const said: string[] = [];
    if (entry.kind === 'sky') {
      if (s.id === 'moon' && this.has('moon_clock')) said.push(insight.moonClock(this.scene.yearDay, this.scene.hour).replace(/\.$/, ''));
      if (s.id === 'UMa' && this.has('star_hour')) said.push(insight.starHour(this.scene.hour, sunTimes(this.scene.day + 1).sunrise * 24 - 0.5).replace(/\.$/, ''));
    } else {
      if (entry.group === 'tree') said.push(...this.treeRemarks(s));
      else if (entry.kind === 'flora' && entry.subject.kind === 'flora') {
        const r = entry.subject.record;
        if (this.has('soil_by_plants') && r.substrate !== 'bark' && r.substrate !== 'rock' && r.substrate !== 'dead_wood') said.push(insight.soilByPlants([r])!.replace(/\.$/, ''));
        const time = this.has('flowering_time') && insight.floweringTime(r.bloom, this.scene.season, s.state);
        if (time) said.push(time);
      }
      if (entry.group === 'mammal' && this.has('animal_mood')) said.push(insight.animalMood(s.awareness, s.state) ?? '');
    }
    const remark = said.filter(Boolean).slice(0, 2).join('. ');
    const howFar = this.has('distance_by_eye') && entry.kind !== 'sky' && t.distance > 12 ? insight.distanceWords(t.distance) : undefined;
    return { sure: far, far: howFar, remark: remark ? `${remark}.` : undefined };
  }

  private treeRemarks(s: Observable): string[] {
    if (!this.has('tree_age') && !this.has('tree_origin')) return [];
    const tree = this.scene.landscape.trees.near(s.x, s.z, 0.6)[0];
    if (!tree) return [];
    return [this.has('tree_age') ? insight.treeAge(tree, THIS_YEAR) : '', this.has('tree_origin') ? (insight.treeOrigin(tree) ?? '') : ''].filter(Boolean);
  }

  /* ---------------------------------------------------------------- the place itself */

  /** Everything these crafts can tell from here, in the direction the player is looking, at most two or three sentences. */
  takeIn(): string[] {
    const { pitch } = this.scene.player;
    const lines = pitch > 0.3 ? this.upward() : this.downward(pitch) ?? this.outward();
    return lines.filter((l): l is string => !!l).slice(0, 3);
  }

  private upward(): Array<string | null> {
    const { scene } = this;
    const sun = sunDirection(scene.yearDay);
    const north = this.skyGuide;
    return [
      this.has('weather_tomorrow') ? insight.weatherTomorrow(scene.weatherNow, [3, 6, 9, 12].map((h) => scene.weather.model.at(Math.floor(scene.yearDay) + 1 + h / 24))) : null,
      this.has('light_left') && north !== 'stars' ? insight.lightLeft(scene.yearDay, scene.hour, sun.altitude) : null,
      this.has('sun_and_star_north') && north ? insight.facingWords(this.heading, north) : null,
    ];
  }

  /** Looking at the ground or into water close by; null when nothing is that near. */
  private downward(pitch: number): Array<string | null> | null {
    const { scene, expedition } = this;
    const at = scene.pickGround();
    const { x, z } = scene.player.position;
    if (at?.onWater && at.tile?.water) {
      const { tile } = at;
      const known = tile.fauna.flatMap((id) => {
        const e = expedition.logbook.entry(id, 'fauna');
        return e?.group === 'stream_life' && expedition.logbook.level(e) !== 'unknown' ? [e.name] : [];
      });
      return [
        this.has('water_glance') ? insight.waterGlance(tile.water!) : null,
        this.has('water_tenants') ? insight.waterTenants(known) : null,
        this.has('water_upstream') && !at.wild ? scene.waterAbove(tile, insight.waterUpstream) : null,
      ];
    }
    if (!at || pitch > -0.22) return null;
    const land = scene.terrain.land;
    const habitat = land.habitatAt(at.point.x, at.point.z);
    const lines: Array<string | null> = [];
    if (this.has('ghost_pool') && habitat === 'vernal_pool') lines.push('The leaves lie flat and grey here, and the trunks are stained to the height of your knee. In spring this is under water.');
    const near = scene.understory.observables().filter((o) => Math.hypot(o.x - x, o.z - z) < 9);
    if (this.has('odd_one_out')) {
      const strange = near.find((o) => {
        const e = expedition.logbook.entry(o.id, 'flora');
        return !!e && expedition.logbook.level(e) === 'unknown';
      });
      if (strange) {
        const bearing = ((Math.atan2(strange.x - x, -(strange.z - z)) * 180) / Math.PI + 360) % 360;
        lines.push(`Something growing here is new to you: ${insight.sideWords(this.heading, bearing)}, ${Math.max(1, Math.round(Math.hypot(strange.x - x, strange.z - z)))} m.`);
      } else if (near.length) lines.push('You know everything growing here.');
    }
    if (this.has('soil_by_plants')) {
      const plants = [...new Set(near.map((o) => o.id))].flatMap((id) => {
        const e = expedition.logbook.entry(id, 'flora');
        const r = e?.subject.kind === 'flora' ? e.subject.record : null;
        return e && r && r.substrate === 'soil' && expedition.logbook.level(e) !== 'unknown' ? [r] : [];
      });
      if (plants.length > 1) lines.push(insight.soilByPlants(plants));
    }
    if (this.has('ground_for_trees')) lines.push(insight.treesForGround(at.wild ? land.soilAt(at.point.x, at.point.z) : at.tile!.soil, SITE_TREES));
    return lines;
  }

  private outward(): Array<string | null> {
    const { scene, expedition, heading } = this;
    const { x, z } = scene.player.position;
    const { land } = scene.terrain;
    const lines: Array<string | null> = [];
    if (this.has('map_in_the_head')) lines.push(insight.placeAhead(x, z, heading, land.places.filter((p) => expedition.visited.has(p.id))));
    const guide = this.skyGuide;
    if (this.has('sun_and_star_north') && guide) lines.push(insight.facingWords(heading, guide));
    if (this.has('stand_reading')) {
      lines.push(insight.standReading(scene.landscape.trees.near(x, z, 26).filter((t) => t.dbhCm >= GROWN_CM).map((t) => t.birthYear)));
    }
    if (this.has('animal_hours')) {
      const known = expedition.logbook.entries.filter((e) => e.group === 'mammal' && expedition.logbook.level(e) !== 'unknown');
      const turn = known.length ? scene.day % known.length : 0;
      const ordered = [...known.slice(turn), ...known.slice(0, turn)].map((e) => ({ ...e, name: plainName(e.name) }));
      lines.push(insight.animalHours(ordered, land.habitatAt(x, z), dayPartOf(scene.hour), scene.season));
    }
    if (this.has('way_home')) {
      const { camp } = scene.landscape;
      const side = (px: number, pz: number) => Math.sign(px - scene.terrain.axisX(pz));
      lines.unshift(insight.wayHome(x, z, heading, camp, side(x, z) !== side(camp.x, camp.z)));
    }
    return lines;
  }

  /* ---------------------------------------------------------------- voices */

  private voice(record: FaunaRecord, at: { x: number; y: number; z: number }): void {
    const { player } = this.scene;
    // One thing at a time: a voice waits its turn behind what is being taken in.
    if (player.speed > 0.4 || this.held > 0 || this.stay > 0) return;
    const { x, z } = player.position;
    const d = Math.hypot(at.x - x, at.z - z);
    if (d > VOICE_RANGE || this.clock < (this.heard.get(record.id) ?? 0)) return;
    const e = this.expedition.logbook.entry(record.id, 'fauna');
    if (!e || this.expedition.logbook.level(e) === 'unknown') return;
    const side = insight.sideWords(this.heading, ((Math.atan2(at.x - x, -(at.z - z)) * 180) / Math.PI + 360) % 360);
    if (this.has('bird_alarm') && SCOLDERS.has(record.id)) {
      const hunter = this.scene.fauna.observables().find((o) => HUNTERS.has(o.id) && Math.hypot(o.x - at.x, o.z - at.z) < HUNTER_RANGE);
      if (hunter) {
        this.heard.set(record.id, this.clock + VOICE_REST);
        this.show(`That ${plainName(e.name)} is scolding. Something it fears is close by, ${side}.`, VOICE_LINGER * 1.5);
        return;
      }
    }
    if (!this.has('bird_by_voice') || record.group !== 'bird') return;
    this.heard.set(record.id, this.clock + VOICE_REST);
    this.show(`${insight.capital(plainName(e.name))}, ${side}.`, VOICE_LINGER);
  }
}
