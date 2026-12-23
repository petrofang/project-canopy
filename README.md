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

You start at the field station at the head of the valley at dawn. Days pass in real time (about 8 minutes each); at each dawn the ecosystem advances one simulated day. Sleep by the fire to skip ahead. You also carry a light camp: press `K` to choose a spot for it, and wake among a different habitat's animals. The preview explains what makes a good, low-impact site.

| Input | Action |
| --- | --- |
| Click | Capture the mouse / resume |
| `W A S D`, `Shift`, `C` | Walk, stride, crouch (you wade slowly through the stream) |
| `1`–`6` | Soil corer, kick-net, river cobbles, seedlings, amendments, spade |
| Mouse wheel / `Q` | Choose a species or amendment |
| `E` / left click | Use the tool on the ground or water you're looking at |
| `N` | Raise or lower the compass; hold it (or the right mouse button) to look closer |
| Compass up: wheel or `[` `]`, `E`, `X` | Turn the ring, take a bearing on what is ahead, hold to turn the declination screw |
| `R` | Sleep until dawn (at the station or your tent) |
| `K` | Preview the tent, then pitch it (hold `K` or press `Esc` to cancel); beside the tent, pack it up |
| `Tab` | Field journal: objectives, survey, notes on where you stand, native tree guide, map, log, controls |
| `F` / `M` | Journal straight to "Here" / "Map" |
| `O` | Cycle the survey lens (temperature, O₂, turbidity, pH or moisture painted on the land) |
| `Ctrl+Z` | Undo your last action |
| `Esc` | Pause and settings: mouse sensitivity, volume, quality (Low/Medium/High), hold a time of day, wayfinding (Orienteering, or Guided with directions on screen) |

- **Expedition:** seasons, storms, invasive knotweed, beavers, and seven objectives with deadlines.
- **Sandbox expedition:** seasons only. No deadlines or disturbances.

Progress autosaves each dawn and every 45 seconds, including where you're standing and the time of day.

## The world

- **Valley:** about 192 m of restorable reach (a 16×16 survey grid of 12 m tiles) inside walkable meadow, under forested valley walls. Upstream, the valley narrows to a rocky gorge with a waterfall, a streaked falling curtain over a foaming plunge pool with drifting spray.
- **Sky and light:** a physically based sky with a day/night cycle, golden-hour light shafts, moonlight and stars.
- **Weather you can read:** highs, fronts and northeasters pass through on a course fixed by the seed and the date, fitted to NOAA's 1991-2020 normals for Saint Johnsbury, Vermont. Mares' tails, a ring around the sun and a falling glass really do come before rain, because the same front makes them all. Still, clear nights fill the valley with cold air and fog that you can climb out of; snow lies first and longest on the heights; rime grows on the summit. Thunder arrives as late as it should. The storm and heat days of the ecology model are the storms and hot spells you see. A barometer, thermometer and wind vane at the station show true readings, and `src/data/weather.json` says which signs and sayings hold up.
- **Native forest of yesteryear:** ten historically common northeastern trees, including American chestnut and American elm, shown as the healthy forest of before the blight and Dutch elm disease (neither disease is simulated). Each species grows where it belongs: hemlock in the cool gorge and along streams, elm on the floodplain, sugar maple and beech on rich mid-slopes, oaks and chestnut on drier south-facing ridges, red spruce and balsam fir on the cold heights, and paper birch in old disturbance patches.
- **Trees grow branch by branch:** every tree is grown by a procedural model. Broadleaves use space colonization inside a species-shaped crown (the elm's vase, the white oak's wide limbs, the birch's narrow multi-stem form). Conifers use annual whorls (hemlock's nodding leader and drooping sprays, spruce's bottlebrush, fir's spire). A planted tree grows incrementally as it ages, leaning away from neighbouring crowns and toward the open light over the stream, and its lower limbs self-prune as the crown lifts.
- **Seasons in the canopy:** spring flush, summer green, autumn colour leaf by leaf (maple red, birch and chestnut gold, red oak russet), then leaf fall. Beech and oaks keep some brown leaves through winter, and evergreens stay green.
- **Life responds visibly:** herb colonies spread from where you plant, and the water clears from brown to teal. Dragonflies dip to lay eggs, trout rise, butterflies drift over their host plants, and fireflies come out over restored banks.
- **Soundscape:** fully procedural WebAudio. Wind, the stream and the falls change with where you stand, and the campfire crackles. Birdsong thickens as the watershed heals, with a dawn chorus. Frogs call on spring nights; crickets sing after dark.

### Performance

- **Wind sway** runs on the GPU and is measured from each plant's own base, so tall trees on high ridges move no more than those on the valley floor.
- **The forest** (about 3,000 trees) shares two grown templates per species. As you turn or walk, each tree in view is assigned to one of three meshes by distance: every branch and leaf, a thinned crown with fewer, larger leaf cards, or a solid silhouette. Trees behind you are skipped. Each tree swaps at its own distance, so detail never changes in a visible ring. Planted trees regrow under a per-frame time budget.
- **Weather** adds no lights and never rebuilds a material: everything it changes is a uniform. Rain and snow are one instanced draw moved by the GPU, as is the mist. All cloud overhead comes from two painted textures, read only when there is cloud to show.
- **Shadows** come from separate thinned meshes that only the shadow camera sees, limited to what can actually reach the shadow map around you.
- **Herbs** are drawn in full within about 20 m and in a few triangles beyond that.
- **`npm run perf`** times real GPU frames from fixed viewpoints. `node tests/perf.mjs --breakdown` switches subsystems off one at a time to show what each costs.
- **Grass** is scattered only in a disc around you, using fast height lookups from the terrain mesh.
- **The Quality setting** scales render resolution, shadow detail, grass distance and forest detail distance.

## Ecology model

- **Hydrology:** the stream flows from the spring to the mouth. Riffles add flow and aeration. Mature trees on adjacent banks shade and cool a reach: an alder by 2.5 °C, an eastern hemlock by 3.2 °C, up to 10 °C in total. Deciduous shade fades with leaf fall, but evergreens keep shading through winter. Bare ground sheds silt, while Blue Flag Iris and ground cover filter it. Dissolved oxygen comes from temperature saturation, scaled by aeration and reduced by turbidity.
- **Indicators:**
  - Midge larvae signal degraded water. Caddisflies need moderate oxygen.
  - Dragonfly nymphs need DO ≥ 7.5 and turbidity ≤ 0.3. Stoneflies need DO ≥ 9 and ≤ 16 °C.
  - Adult Eastern Clubtails emerge after 5 days of nymphs. Monarchs need blooming milkweed; Fritillaries need violets.
- **Native trees** (`src/data/trees.json`): each species has its researched soil pH and moisture range, shade tolerance (which sets the light a seedling needs), growth time, and litter chemistry. Litter slowly drifts the soil pH: hemlock and spruce acidify it, while sugar maple and elm sweeten it. The field guide gives a *site reading* of the ground you stand on and the trees it suits. The journal's **Trees** page shows each species' leaf, form, bark, what it indicates, succession and history. Facts come from the USDA Forest Service Fire Effects Information System (FEIS), and from Wikipedia and The American Chestnut Foundation for chestnut, which has no FEIS review. Each record lists its sources and which fields were checked against them.
- **Seasons** (15 days each): summer heat and low flow; leaf-fall reduces shade; no blooms or adult insects in winter.
- **Disturbances:** `src/nature/KnownDays.ts` tells the sky about them, and never lets heavy rain or thunder strike on a day the model has called quiet. Storms flush silt off bare banks. Heat waves warm the water. Knotweed spreads and smothers native plants. Beavers fell alders and dam the stream, which traps silt but stills and warms the water.

Game modes are defined in `MODE_FLAGS` in `WatershedSim.ts`. The game uses **expedition** and **sandbox**. **Lab** (no seasons or limits) is the baseline for unit tests. **Campaign** adds a budget and a crew-actions-per-day limit; it's kept in the simulation and its tests, with prices in `src/data/economy.json` and the species/amendment data, but isn't offered in the first-person game.

## Layout

```
src/
  data/    species.json, trees.json (researched native trees), amendments.json, objectives.json, economy.json
  sim/     WatershedSim (engine, persistence, undo), TreeSpecies, Seasons, Disturbances, Diagnostics, Rng, Types
  nature/  Weather (the weather at any moment and height, pure), KnownDays (the simulation's storm and heat days)
  sky/     Astronomy, Scattering, SkyDome, CloudTextures, CloudTowers, NightSky
  world/   SceneManager (frame loop, picking, quality), Player (first-person controller), HeldTool,
           Atmosphere, Soundscape, TerrainMesh, Landscape (far terrain, rocks), Camp (station and tent), Waterfall,
           WaterSystem, FoliageRenderer (herbs, grass), WildlifeRenderer, OverlayRamps
    weather/ WeatherDirector (`scene.weather`; `force('snow')` sets it by hand), WeatherNodes (shared wind, wet, snow
           and frost), Precipitation, Airborne (mist, smoke, midges, lightning), WeatherStation
    trees/ TreeGrower (growth model), TreeMesher, LeafAtlas (painted foliage and specimens),
           TreeMaterials (bark, seasonal leaves), TreeRenderer (planted), ForestRenderer (zoned forest, LOD)
  ui/      HudController (in-world HUD), Journal, TitleScreen, Tutorial, SaveStore, MicroscopeModal,
           LitmusOverlay, style.css
tests/     ecology.test.ts, trees.test.ts (vitest), smoke.mjs (browser smoke test),
           weather-tour.mjs (photographs any weather, place and hour, or a whole day of the calendar's own)
```

`src/sim/` has no Three.js or DOM dependencies, so it runs headless in tests. The Three.js world and the HUD load as lazy chunks, so the title screen appears before the 3D engine has downloaded.
