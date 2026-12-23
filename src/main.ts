import './ui/style.css';
import { WatershedSim } from './sim/WatershedSim';
import { fontsReady } from './ui/fonts/fonts';
import { SaveStore } from './ui/SaveStore';
import { TitleScreen } from './ui/TitleScreen';

/** A page kept from before an update asks for files that are gone. Fetch the new page, but only once. */
function renewIfStale(): void {
  const KEY = 'canopy.renewed';
  window.addEventListener('vite:preloadError', () => {
    if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < 60000) return;
    sessionStorage.setItem(KEY, String(Date.now()));
    location.reload();
  });
}

async function main(): Promise<void> {
  const app = document.querySelector<HTMLDivElement>('#app')!;
  app.innerHTML = '<div id="viewport"></div><div id="hud"></div>';

  const sim = new WatershedSim({ mode: 'expedition' });
  const title = new TitleScreen(app, SaveStore.hasSave());
  renewIfStale();

  // Three.js and the HUD live in lazily loaded chunks so the title screen paints immediately.
  const worldReady = Promise.all([import('./world/SceneManager'), import('./ui/HudController')]).then(async ([world, hud]) => {
    await fontsReady();
    const scene = await world.SceneManager.create(app.querySelector('#viewport')!, sim);
    title.setLoaded(scene.backend);
    return { scene, HudController: hud.HudController };
  });
  worldReady.catch((err) => {
    console.error(err);
    title.setFailed();
  });

  const choice = await title.choose();
  const save = choice === 'continue' ? SaveStore.read() : null;
  let restored = false;
  if (save) {
    try {
      sim.load(save.sim);
      restored = true;
    } catch (err) {
      console.warn('Discarding unreadable save', err);
    }
  }
  if (!restored) sim.reset(choice === 'continue' ? 'naturalist' : choice);

  const damaged = choice === 'continue' && !(restored && SaveStore.legible(save));
  const setAside = damaged && SaveStore.setAside();

  const loading = document.createElement('div');
  loading.className = 'loading';
  loading.textContent = 'Walking down to the valley…';
  app.appendChild(loading);
  const { scene, HudController } = await worldReady;
  loading.remove();
  if (restored && save) {
    scene.player.teleport(save.player.x, save.player.z, save.player.yaw, save.player.pitch);
    scene.atmosphere.phase = save.phase;
    scene.camp.load(save.camp);
  }
  const hud = new HudController(app.querySelector('#hud')!, sim, scene, {
    field: restored ? save?.field : undefined,
    startTutorial: !restored && choice !== 'sandbox' && !SaveStore.tutorialDone,
  });
  if (damaged) hud.warnDamagedSave(setAside);

  // Exposed for debugging and the smoke test.
  Object.assign(window, { canopy: { sim, scene, hud: hud.debug } });
}

main().catch((err) => {
  console.error(err);
  document.body.innerHTML = `<pre style="padding:24px;color:#600">Failed to start Project Canopy:\n${String(err?.stack ?? err)}</pre>`;
});
