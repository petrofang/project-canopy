import { rotate, unrotate, type Vec3 } from './Astronomy';

/**
 * Keeps glasses on the moon or a star. The game's day is short, so the sky turns some two hundred times too fast and
 * would carry anything out of a narrow field within seconds; the hands follow it, as they would without thinking.
 */
export class SkyHold {
  private readonly last = new Float64Array(9);
  private holding = false;
  private readonly from: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly to: Vec3 = { x: 0, y: 0, z: 0 };

  letGo(): void {
    this.holding = false;
  }

  /** @param rotation the star map's turn to the world, now */
  follow(rotation: ArrayLike<number>, dir: Vec3, hands: { look(yaw: number, pitch: number): void }): void {
    if (this.holding) {
      const { from, to } = this;
      Object.assign(from, { x: dir.x, y: dir.y, z: dir.z });
      rotate(rotation, unrotate(this.last, from, to), to);
      const yaw = Math.atan2(-to.x, -to.z) - Math.atan2(-dir.x, -dir.z);
      // A jump in the clock is not something to follow.
      if (to.x * dir.x + to.y * dir.y + to.z * dir.z > 0.999) hands.look(Math.atan2(Math.sin(yaw), Math.cos(yaw)), Math.asin(to.y) - Math.asin(dir.y));
    }
    for (let i = 0; i < 9; i++) this.last[i] = rotation[i];
    this.holding = true;
  }
}
