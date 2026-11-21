import './ui/style.css';
import { WatershedSim } from './sim/WatershedSim';
import { SaveStore } from './ui/SaveStore';
import { TitleScreen } from './ui/TitleScreen';

async function main(): Promise<void> {
  const app = document.querySelector<HTMLDivElement>('#app')!;
  app.innerHTML = '<div id="viewport"></div><div id="hud"></div>';

  const sim = new WatershedSim({ mode: 'campaign' });
  const title = new TitleScreen(app, SaveStore.hasSave());

  // Three.js and the HUD live in lazily loaded chunks so the title screen paints immediately.
  const worldReady = Promise.all([import('./world/SceneManager'), import('./ui/HudController')]).then(async ([world, hud]) => {
    const scene = await world.SceneManager.create(app.querySelector('#viewport')!, sim);
    title.setLoaded(scene.backend);
    return { scene, HudController: hud.HudController };
  });

  const choice = await title.choose();
  let restored = false;
  if (choice === 'continue') {
    try {
      sim.load(SaveStore.read()!);
      restored = true;
    } catch (err) {
      console.warn('Discarding unreadable save', err);
    }
  }
  if (!restored) sim.reset(choice === 'sandbox' ? 'sandbox' : 'campaign');

  const loading = document.createElement('div');
  loading.className = 'loading';
  loading.textContent = 'Surveying the watershed…';
  app.appendChild(loading);
  const { scene, HudController } = await worldReady;
  loading.remove();
  new HudController(app.querySelector('#hud')!, sim, scene, {
    startTutorial: choice === 'campaign' && !SaveStore.tutorialDone,
  });

  // Exposed for debugging and the smoke test.
  Object.assign(window, { canopy: { sim, scene } });
}

main().catch((err) => {
  console.error(err);
  document.body.innerHTML = `<pre style="padding:24px;color:#600">Failed to start Project Canopy:\n${String(err?.stack ?? err)}</pre>`;
});
