# Project Canopy

A 3D watershed-restoration game built with TypeScript, Vite and Three.js (WebGPU, with automatic WebGL2 fallback). Shade a degraded stream, stabilize its banks and aerate its riffles until sensitive species return.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server with hot reload |
| `npm run build` | Type-check (`tsc`) and production build to `dist/` |
| `npm test` | Headless ecology unit tests (vitest) |
| `npm run test:e2e` | Build, serve with `vite preview`, and drive headless Edge/Chrome over the DevTools Protocol. Fails on any console error. No extra dependencies, localhost only. Set `SMOKE_BROWSER` to use a different browser, or `SMOKE_SCREENSHOTS=<dir>` to save PNGs. |

## Game modes

- **Campaign:** seasons, random disturbances, a budget, a crew of 6 actions per day, and seven objectives with deadlines. Every intervention has a price set in `src/data` (species, amendments and `economy.json`). Funds come from a daily grant, a stipend for each indicator species present, first-sighting awards and objective rewards. You lose if Watershed Health stays at 8 or below for 5 days, or the final deadline passes.
- **Sandbox:** seasons and plant maturity only. Unlimited actions, no objectives or disturbances.
- **Lab** (code only, `new WatershedSim()`): no seasons, disturbances or limits. The unit tests use it as the baseline.

## Controls

| Input | Action |
| --- | --- |
| Left-drag / wheel | Orbit / zoom |
| Click tile | Use the selected tool |
| `Space` / `Shift+Space` | Advance 1 / 5 days |
| `Ctrl+Z` | Undo the last action or day |
| `1`–`4` | Soil Corer, Kick-Net, Field Guide, Riffle |

The progress autosaves to `localStorage`. The ☰ menu starts new games, saves, loads and replays the tutorial. The map-overlay bar colours tiles by water temperature, dissolved oxygen, turbidity, soil pH or moisture.

## Ecology model

- **Hydrology:** the stream flows from the spring to the mouth. Riffles add flow and aeration. Mature Speckled Alders on adjacent banks cool a reach by 2.5 °C each, up to 4. Bare ground sheds silt, while Blue Flag Iris and ground cover filter it. Dissolved oxygen comes from temperature saturation, scaled by aeration and reduced by turbidity.
- **Indicators:** midge larvae signal degraded water. Caddisflies need moderate oxygen. Dragonfly nymphs need DO ≥ 7.5 and turbidity ≤ 0.3. Stoneflies need DO ≥ 9 and ≤ 16 °C. Adult Eastern Clubtails emerge after 5 days of nymphs. Monarchs need blooming milkweed, and Fritillaries need violets.
- **Seasons** (15 days each): summer heat and low flow; autumn and winter leaf-fall reduces shade; no blooms or adult insects in winter.
- **Disturbances:**
  - Thunderstorms flush silt off bare banks.
  - Summer heat waves warm the water.
  - Japanese Knotweed spreads, smothers natives and erodes banks.
  - Beavers fell alders and build dams. A dam traps silt downstream but stills and warms its pond.

## Layout

```
src/
  data/    species.json, amendments.json, objectives.json, economy.json
  sim/     WatershedSim (engine, economy, persistence, undo), Seasons, Disturbances, Diagnostics, Rng, Types
  world/   SceneManager, Atmosphere (sky, day/night, fog, light shafts), TerrainMesh (+ analysis overlay), WaterSystem, FoliageRenderer, WildlifeRenderer, OverlayRamps
  ui/      HudController, TitleScreen, Tutorial, SaveStore, MicroscopeModal, LitmusOverlay, style.css
tests/     ecology.test.ts (vitest), smoke.mjs (browser smoke test)
```

`src/sim/` has no Three.js or DOM dependencies, so it runs headless in tests. The Three.js world and the HUD load as lazy chunks, so the title screen appears before the 3D engine has downloaded.
