// Works the compass ring with the real keys, as a player would: holds Q or E while there is far to go, then taps.
import { sleep, waitFor } from './browser.mjs';

/** Degrees the ring must still go to bring red home: positive needs E (clockwise), negative Q. */
export const ringOff = (cdp) => cdp.eval(`canopy.scene.compass.off`);

export async function turnRingHome(cdp) {
  await waitFor(() => cdp.eval(`canopy.scene.compass.raised === 1 && canopy.scene.compass.steady`), 90000, 'the needle to settle');
  for (let i = 0; i < 60; i++) {
    const off = await ringOff(cdp);
    if (Math.abs(off) < 0.8) return true;
    const key = off > 0 ? 'KeyE' : 'KeyQ';
    await cdp.keyDown(key);
    if (Math.abs(off) > 8) for (let t = 0; t < 200 && Math.sign(off) * (await ringOff(cdp)) > 5; t++) await sleep(15);
    await cdp.keyUp(key);
    await sleep(60);
  }
  return false;
}

/** Points the arrow, lines the ring up and holds still until it is written down. The compass must be up. */
export async function takeBearing(cdp, noted = () => cdp.eval(`canopy.hud.wayfinding.noted`), ms = 40000) {
  if (!(await turnRingHome(cdp))) return false;
  return !!(await waitFor(noted, ms, 'the bearing').catch(() => false));
}
