import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ViewDetail } from '../src/world/ViewDetail';

const NOON = new THREE.Vector3(0.2, 1, 0.1).normalize();

function cameraAt(x: number, z: number, yawDeg: number, pitchDeg = 0): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.05, 2600);
  camera.position.set(x, 1.7, z);
  camera.rotation.set(THREE.MathUtils.degToRad(pitchDeg), THREE.MathUtils.degToRad(yawDeg), 0, 'YXZ');
  camera.updateMatrixWorld(true);
  return camera;
}

describe('view detail', () => {
  it('never hides anything on screen while the view drifts between passes', () => {
    const view = new ViewDetail();
    view.update(cameraAt(0, 0, 0), NOON);
    // Turned and stepped just short of the limits: the old answers must still cover this view.
    const drifted = cameraAt(1.3, 1.3, 4.9);
    expect(view.update(drifted, NOON)).toBe(false);
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(drifted.projectionMatrix, drifted.matrixWorldInverse));
    let visible = 0;
    for (let i = 0; i < 4000; i++) {
      const a = i * 2.39996;
      const r = Math.sqrt(i) * 5;
      const p = new THREE.Vector3(Math.cos(a) * r, (i % 13) * 2, Math.sin(a) * r);
      if (!frustum.containsPoint(p)) continue;
      visible++;
      expect(view.sees(p.x, p.y, p.z, 0)).toBe(true);
    }
    expect(visible).toBeGreaterThan(500);
  });

  it('drops what is behind the player and reports turns', () => {
    const view = new ViewDetail();
    view.update(cameraAt(0, 0, 0), NOON);
    expect(view.sees(0, 5, -60, 8)).toBe(true);
    expect(view.sees(0, 5, 60, 8)).toBe(false);
    expect(view.update(cameraAt(0, 0, 180), NOON)).toBe(true);
    expect(view.sees(0, 5, 60, 8)).toBe(true);
  });

  it('keeps shadow casters behind the player and far toward a low sun', () => {
    const view = new ViewDetail();
    view.update(cameraAt(0, 0, 0), NOON);
    expect(view.shades(0, 5, 20, 8)).toBe(true);
    expect(view.shades(0, 5, 110, 8)).toBe(false);
    const dawn = new THREE.Vector3(0.98, 0.2, 0).normalize();
    expect(view.update(cameraAt(0, 0, 0), dawn)).toBe(true);
    expect(view.shades(110, 25, 0, 8)).toBe(true);
    expect(view.shades(0, 5, 110, 8)).toBe(false);
  });
});
