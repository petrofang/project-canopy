/** Joins the tracks to the rest of the world, so SceneManager needs only a few lines. */
import * as THREE from 'three/webgpu';
import { evidenceClearings, planEvidence } from '../../nature/EvidencePlan';
import type { SceneManager } from '../SceneManager';
import { TrackField, type TrackContext } from './TrackField';

const torch = new THREE.Vector3();

/** Loads the print images and sets the field up around the player. Null when the images cannot be had. */
export async function attachTracks(s: SceneManager): Promise<TrackField | null> {
  const { terrain, landscape } = s;
  const { query } = landscape;
  const drawn = new Map(landscape.forest.trees.map((t) => [`${t.x},${t.z}`, t]));
  const field = await TrackField.create({
    land: terrain.land,
    world: { heightAt: query.heightAt, waterAt: query.waterAt, habitatAt: query.habitatAt, treesNear: query.treesNear, streamDistance: (x, z) => terrain.distanceToStream(x, z), treadAt: (x, z) => s.trails.treadAt(x, z) },
    trees: (x, z, r) => landscape.trees.near(x, z, r),
    trunk: (t) => {
      const d = drawn.get(`${t.x},${t.z}`);
      return d ? { geometry: d.meshes.tiers[0][0].geometry, matrix: new THREE.Matrix4().fromArray(d.matrix) } : null;
    },
    keepOff: [{ x: landscape.camp.x, z: landscape.camp.z, radius: 14 }, ...evidenceClearings(planEvidence(terrain.land, (z) => terrain.axisX(z)))],
  });
  if (field) {
    s.scene.add(field.group);
    field.settle(trackContext(s));
  }
  return field;
}

export function trackContext(s: SceneManager): TrackContext {
  const { position } = s.player;
  // At night the flashlight decides which way the shadows in a print fall. It is held low and to the right.
  const lit = s.flashlight.on && s.atmosphere.night > 0.5;
  if (lit) {
    const ahead = s.player.forward();
    torch.set(-ahead.x * 1.5, 0.8, -ahead.z * 1.5).normalize();
  }
  return { x: position.x, z: position.z, yearDay: s.yearDay, yearPhase: s.yearPhase, season: s.season, weather: s.weatherNow, light: s.atmosphere.lightDir, torch: lit ? torch : null };
}
