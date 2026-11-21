# Project Canopy

A first-person watershed-restoration game built with TypeScript, Vite and Three.js (WebGPU, with automatic WebGL2 fallback). You walk a real-scale valley, read its soil and water, and bring a degraded stream back to life with shade, stone, roots and time.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173 (headphones recommended)
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server with hot reload |
| `npm run build` | Type-check (`tsc`) and production build to `dist/` |
| `npm test` | Headless ecology unit tests (vitest) |
| `npm run test:e2e` | Build, serve with `vite preview`, and drive headless Edge/Chrome over the DevTools Protocol, using real keyboard input. Fails on any console error. No extra dependencies, localhost only. Set `SMOKE_BROWSER` to use another browser, or `SMOKE_SCREENSHOTS=<dir>` to save PNGs. |

## Playing

You start at a camp at the head of the valley at dawn. Days pass in real time (about 8 minutes each); at each dawn the ecosystem advances one simulated day. Sleep by the fire to skip ahead.

| Input | Action |
| --- | --- |
| Click | Capture the mouse / resume |
| `W A S D`, `Shift`, `C` | Walk, stride, crouch (you wade slowly through the stream) |
| `1`–`6` | Soil corer, kick-net, river cobbles, seedlings, amendments, spade |
| Mouse wheel / `Q` | Choose a species or amendment |
| `E` / left click | Use the tool on the ground or water you're looking at |
| `R` | Sleep until dawn (at camp) |
| `Tab` | Field journal: objectives, survey, notes on where you stand, map, log, controls |
| `F` / `M` | Journal straight to "Here" / "Map" |
| `O` | Cycle the survey lens (temperature, O₂, turbidity, pH or moisture painted on the land) |
| `Ctrl+Z` | Undo your last action |
| `Esc` | Pause and settings: mouse sensitivity, volume, quality (Low/Medium/High), hold a time of day |

- **Expedition:** seasons, storms, invasive knotweed, beavers, and seven objectives with deadlines.
- **Sandbox expedition:** seasons only. No deadlines or disturbances.

Progress autosaves each dawn and every 45 seconds, including where you're standing and the time of day.

## The world

- **Valley:** about 192 m of restorable reach (a 16×16 survey grid of 12 m tiles) inside walkable meadow, under forested valley walls. Upstream, the valley narrows to a rocky gorge with a waterfall, a streaked falling curtain over a foaming plunge pool with drifting spray.
- **Sky and light:** a physically based sky with clouds and a day/night cycle, golden-hour light shafts, valley mist, moonlight and stars. Storms bring rain, lightning, thunder and wind.
- **Life responds visibly:** colonies spread from where you plant. Alder canopies turn and drop their leaves with the seasons, and the water clears from brown to teal. Dragonflies dip to lay eggs, trout rise, butterflies drift over their host plants, and fireflies come out over restored banks.
- **Soundscape:** fully procedural WebAudio. Wind, the stream and the falls change with where you stand, and the campfire crackles. Birdsong thickens as the watershed heals, with a dawn chorus. Frogs call on spring nights; crickets sing after dark.

### Performance

- **Wind sway** runs on the GPU and is measured from each plant's own base, so tall trees on high ridges move no more than those on the valley floor.
- **The forest** is split into 150 m chunks, each with full-detail and low-detail trees. Distant chunks switch to simple silhouettes, and off-screen chunks are skipped.
- **Grass** is scattered only in a disc around you, using fast height lookups from the terrain mesh.
- **The Quality setting** scales render resolution, shadow detail, grass distance and forest detail distance.

## Ecology model

- **Hydrology:** the stream flows from the spring to the mouth. Riffles add flow and aeration. Mature Speckled Alders on adjacent banks cool a reach by 2.5 °C each, up to 4. Bare ground sheds silt, while Blue Flag Iris and ground cover filter it. Dissolved oxygen comes from temperature saturation, scaled by aeration and reduced by turbidity.
- **Indicators:**
  - Midge larvae signal degraded water. Caddisflies need moderate oxygen.
  - Dragonfly nymphs need DO ≥ 7.5 and turbidity ≤ 0.3. Stoneflies need DO ≥ 9 and ≤ 16 °C.
  - Adult Eastern Clubtails emerge after 5 days of nymphs. Monarchs need blooming milkweed; Fritillaries need violets.
- **Seasons** (15 days each): summer heat and low flow; leaf-fall reduces shade; no blooms or adult insects in winter.
- **Disturbances:** storms flush silt off bare banks. Heat waves warm the water. Knotweed spreads and smothers native plants. Beavers fell alders and dam the stream, which traps silt but stills and warms the water.

Game modes are defined in `MODE_FLAGS` in `WatershedSim.ts`. The game uses **expedition** and **sandbox**. **Lab** (no seasons or limits) is the baseline for unit tests. **Campaign** adds a budget and a crew-actions-per-day limit; it's kept in the simulation and its tests, with prices in `src/data/economy.json` and the species/amendment data, but isn't offered in the first-person game.

## Layout

```
src/
  data/    species.json, amendments.json, objectives.json, economy.json
  sim/     WatershedSim (engine, persistence, undo), Seasons, Disturbances, Diagnostics, Rng, Types
  world/   SceneManager (frame loop, picking, quality), Player (first-person controller), HeldTool,
           Atmosphere, Soundscape, TerrainMesh, Landscape (forest LOD, rocks, camp), Waterfall,
           WaterSystem, FoliageRenderer, WildlifeRenderer, OverlayRamps
  ui/      HudController (in-world HUD), Journal, TitleScreen, Tutorial, SaveStore, MicroscopeModal,
           LitmusOverlay, style.css
tests/     ecology.test.ts (vitest), smoke.mjs (browser smoke test)
```

`src/sim/` has no Three.js or DOM dependencies, so it runs headless in tests. The Three.js world and the HUD load as lazy chunks, so the title screen appears before the 3D engine has downloaded.
