# Project Canopy

A first-person watershed-restoration game built with TypeScript, Vite and Three.js (WebGPU, with automatic WebGL2 fallback). You walk a real-scale valley, read its soil and water, and bring a degraded stream back to life with shade, stone, roots and time.

**Play it in your browser: <https://petrofang.github.io/project-canopy/>**. It needs a keyboard and a mouse or trackpad, and runs best in an up-to-date Chrome or Edge. Saves stay in the browser you play in.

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

### Publishing

Every push to `main` is tested, built and published to GitHub Pages by `.github/workflows/pages.yml`. The build uses relative addresses, so `dist/` works from any folder on any web host. After a build, `node tests/hosted.mjs` checks it the way a host serves it, with and without WebGPU; give it an address to check a published copy. The typefaces that stand in for Georgia and the two handwritings are open, and their licences are in `public/THIRD-PARTY.txt`.

## Playing

You start at the field station at the head of the valley at dawn. Days pass in real time (about 8 minutes each); at each dawn the ecosystem advances one simulated day. Sleep by the fire to skip ahead. You also carry a light camp: press `K` to choose a spot for it, and wake among a different habitat's animals. The preview explains what makes a good, low-impact site.

Animals see, hear and smell you, each in its own way (`src/nature/Senses.ts`, with the distances and their sources in `src/nature/Wariness.ts`). Go slowly, crouch, and keep the wind in your face. The woods fall silent when you blunder in and wake again after a few minutes of sitting still. `node tests/wary-watch.mjs <output dir>` photographs all this in a build.

| Input | Action |
| --- | --- |
| Click | Capture the mouse / resume |
| `W A S D`, `Shift`, `C` | Walk, stride, crouch (you wade slowly through the stream) |
| `B` | Your pack: everything you carry, laid out on a roll of canvas with its picture, its name, its key and what it is for. Point with the mouse or trackpad and click, or use the arrow keys and `Enter`. For a quick pick, hold `B`, point, and let go. You can go on walking with `W A S D` while it is open |
| `1`–`9`, `0` | The tools you carry, in the order you earned them. You begin with empty hands, field glasses and a kick-net; each place you work out gives you what the next one needs |
| `Q` | With the planting kit in hand: lay out the seedlings, stones, soil and spade and choose, by pointing, arrows or number. Taking up the kit does the same. A mark on each shows whether it suits the ground you are looking at |
| `[` `]` | With the planting kit in hand: the thing on either side. One swipe of a trackpad or one click of a wheel does the same |
| `E` / left click | Use the tool in your hands |
| `V` / right mouse | Look closely. On nothing in particular: take in where you are, once your field crafts have something to say about it |
| `Enter` | Put a message away, or open the question in hand again |
| `N` | Raise or lower the compass; hold it (or the right mouse button) to look closer |
| Compass up: `Q` `E`, `X` | Turn the ring anticlockwise and clockwise (tap for one degree; the wheel and `[` `]` turn it too), hold to turn the declination screw. Point the arrow at something, bring the ring's N to the red end and hold still a moment: the bearing is noted |
| `G` | Raise or lower the 8×42 field glasses; hold it for a quick look. The wheel focuses by hand, and holding `V` or the right mouse button studies what they show |
| `R` | Sleep until dawn (at the station or your tent) |
| `H` | Strap the trail camera to the trunk in front of you, or take it down (once you have earned it); anywhere else, open its album. `E` on a hanging camera looks through its card |
| `K` | Preview the tent, then pitch it (hold `K` or press `Esc` to cancel); beside the tent, pack it up |
| `Tab` | The field book, open where you left it, or at *Today* on a new day. While a find or a message is showing, or once a question can be answered, at that page |
| `J` | The brook's page: its health from top to bottom, who lives in it, and in the restoration challenge what it needs |
| `F` | What is known about the ground you stand on |
| `M` | Unfold the map, from the land or from the field book: mark, measure, plot bearings, pin where you think you are. Turn it with `Q` `E` or the right mouse button; `Space` lowers it. Point at a place you have been to for its page in the book. At the reach, `O` lays the brook's readings over it on tracing paper |
| `O` | Cycle the survey lens (temperature, O₂, turbidity, pH or moisture painted on the land) |
| `Ctrl+Z` | Undo your last action |
| `Esc` | Pause, every key there is, and settings: mouse sensitivity, volume, quality (Low/Medium/High), hold a time of day, wayfinding (Orienteering, or Guided with directions on screen, and you and your tent on the map) |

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
- **The great moments of the year:** sixteen events that keep their own dates, hours and weather, among them the salamanders' first warm rain, the woodcock's sky dance, hawks over the ridge in September and the morning the maples let go. Nothing marks them; the signs are in the weather, the sounds and Maren's almanac, and a note explains each once it is over. It stays in the field book, under *Nature*, *The year*. Dates, conditions, signs and sources are in `src/data/wonders.json`, timing in `src/nature/Wonders.ts`, and the drawing in `src/world/wonders/`. `canopy.scene.wonders.force(id)` brings one on, and `node tests/wonders-tour.mjs <dir> --only=<id>` photographs it.
- **Leaves by height:** spring climbs the mountain and autumn comes down it (`src/nature/LeafCalendar.ts`).
- **Soundscape:** fully procedural WebAudio. Wind, the stream and the falls change with where you stand, and the campfire crackles. Birdsong thickens as the watershed heals, with a dawn chorus. Frogs call on spring nights; crickets sing after dark.

- **Trail camera:** solve the wood by the wolf tree and Maren's old camera is yours. It faces back past you at the height you look at, and goes on taking pictures while you are elsewhere or asleep. What it catches depends on the season, the hour, the animal's habits and above all where you aimed it. Each picture is a real rendering of that spot at that hour with that animal in it, by infrared after dark. Name what you see and it goes into the logbook; enough of them and the field book draws the hours each animal keeps. `node tests/trailcam-shots.mjs <dir>` makes sample pictures and `node tests/trailcam-play.mjs <dir>` plays it through (both need a build).
- **Tracks and sign:** animals write each day's errands on the ground: a deer from bed to food to water, a fox that crossed a hare, an owl that heard a vole. Trails lie in snow, mud and bare soil, with each animal's own feet and gait, and soften until new snow wipes them out. Crouch over a print and hold `V` to measure it and work out who made it. Sizes, gaits and sources are in `src/data/tracks.json`, which says which numbers still need checking. `node tests/tracks-tour.mjs <dir> fox_round:day=52,hour=9` photographs any story; `node art/generate.mjs tracks` then `python art/encode.py tracks tracks_slope` repaints the prints.

- **What you carry:** every object in the pack is modelled in `src/world/held/`, once for both the hand and its picture. `src/world/HeldModels.ts` poses it in a gloved hand; `node art/pack/bake.mjs` traces the pictures in `src/ui/pack/art/` (`--draft`, `--sheet` and `--hands` make quick looks), and `picture(id, { size, state })` in `src/ui/pack/pictures.ts` shows one.

### Performance

- **Wind sway** runs on the GPU and is measured from each plant's own base, so tall trees on high ridges move no more than those on the valley floor.
- **The forest** (about 3,000 trees) shares two grown templates per species. As you turn or walk, each tree in view is assigned to one of three meshes by distance: every branch and leaf, a thinned crown with fewer, larger leaf cards, or a solid silhouette. Trees behind you are skipped. Each tree swaps at its own distance, so detail never changes in a visible ring. Planted trees regrow under a per-frame time budget.
- **Weather** adds no lights and never rebuilds a material: everything it changes is a uniform. Rain and snow are one instanced draw moved by the GPU, as is the mist. All cloud overhead comes from two painted textures, read only when there is cloud to show.
- **Shadows** come from separate thinned meshes that only the shadow camera sees, limited to what can actually reach the shadow map around you.
- **Herbs** are drawn in full within about 20 m and in a few triangles beyond that.
- **`npm run perf`** times real GPU frames from fixed viewpoints. `node tests/perf.mjs --breakdown` switches subsystems off one at a time to show what each costs.
- **`node tests/perf-pair.mjs <other build dir>`** compares two builds side by side, a few frames each in turn, so a busy machine slows both alike. `--draw=ground` or `--draw=forest` times one shader on its own.
- **Ground and bark** wear painted textures (`art/`, `src/world/Textures.ts`), block-compressed in workers while the title screen is up: about 32 MB of graphics memory instead of 180. `src/nature/GroundCover.ts` decides what lies where, from the community, the trees overhead, slope and water; `GroundMaterial.ts` draws it with one colour read at most pixels. `groundWear.set(id, (x, z) => 0–1)` wears a path or a bare patch into it.
- **Grass** is scattered only in a disc around you, using fast height lookups from the terrain mesh.
- **The Quality setting** scales render resolution, shadow detail, grass distance and forest detail distance.

## The field book

One leather notebook (`src/ui/book/`) holds everything the player knows. It has five sections, and a sixth from the first question answered.

| Section | What to look for there |
| --- | --- |
| **Today** | The date and weather, the question in hand and what is still missing, two or three things worth doing, animals waiting for a name, the last things written down, Maren's almanac. The restoration challenge puts its objectives first |
| **Mysteries** | Each question with its evidence board, which says what there is still to do and with which tool; each answer with the page of Maren's it earned |
| **Nature** | Every kind of thing in eighteen groups, animals still to name, the trail camera's prints and hours, and the great moments of the year. A native tree has a second page, *How it lives* |
| **Places** | Every place with what was found, answered and is happening there; the ground underfoot; the brook |
| **Skills** | Field crafts, field trips, every lesson (compass, map, north without a compass, weather, how animals move, the trail camera) and the word list |
| **Your own book** | The natural history of the valley that the player is slowly writing |

- **Addresses:** every page has one (`route.ts`): `entry:flora:sugar_maple`, `case:bare_banks`, `place:farm`, `lessons:sky/polaris`. `hud.logbook.open(address)` goes there; names from the two older books still work. Give a notice `leads: address` and `Tab` opens the book at that page while it is on screen.
- **A section** (`Desk.ts`) says what is on a page (`spread`), what in it can be new (`items`) and what search may find (`findables`), which must never name anything the player has not found.
- **What is new:** a dot leads to things that came from elsewhere: a question, a page of Maren's, a lesson, a place heard of. It leaves the tab once the section is opened, the list once that is, and the title once it is read (`Newness.ts`). What the player wrote down never carries one.
- **Typography:** everything is measured in the book's own text size, so 720 and 1080 lines show the same pages. Give a page `flow` and its text runs from page to page by itself.
- **The map** is always the one paper sheet: a page puts down `<div class="bk-sheet">` and fills it with `desk.sheet(host, options)`, which mounts a `SheetView` (`src/ui/map/SheetView.ts`) and clears it away when the page is turned. No copy shows where the player is, unless wayfinding is guided. Where things were recorded is told in words by `src/nature/RecordPlaces.ts`.
- `node tests/logbook-viewer.mjs pages` photographs every page empty, early and well filled, at both sizes, without the 3D scene, then checks search, links, Back, keys and marks. `node tests/book-tour.mjs <dir>` asks the book twenty questions in the real game, with real keys, and counts the steps.

## Learning the valley

- **Tools** (`src/data/tools.json`, `src/nature/Toolkit.ts`, `src/ui/Toolbar.ts`): ten, one slot each, earned from one site and needed at the next. A system brings its own behaviour with `toolbar.register({ id, select, deselect, use, release, prompt, options })`.
- **The pack** (`src/ui/pack/`): `Roll.ts` is the canvas and the pointing (it keeps the mouse captured and moves a pencil of its own), `Pack.ts` fills it with what is carried or with the seedling tray, and draws the corner that always says what is in hand. `offers.ts` decides when the right tool offers itself: by the kind of thing in view and what the question in hand has already asked for, never by which thing is the clue, and only for a few seconds. `tray.ts` puts the simulation's own rules of planting into words. `picture(id)` in `pictures.ts` draws anything carried. A tool with choices of its own registers `taken` and `again` to open them. `node tests/pack-tour.mjs <dir>` plays it all with real keys and mouse (needs a build).
- **Questions with a shape of their own** (`src/data/reasoning.json`, `src/nature/Reasoning.ts`, `src/ui/book/Reasoned.ts`): six cases are argued rather than answered from four choices. *Predict* says what each idea expects before looking, *order* lays finds on a timeline, *revise* breaks a tempting first idea, *doubt* says what would change your mind and goes to look for it, *wait* keeps two ideas until winter, *join* links earlier cases.
- **Which tree to core** (`src/nature/Coring.ts`, `TreeSigns.ts`): scars, lean, broken tops, stout old trunks and doubled stems are drawn from the stand's real history, and every core says something, if only that the tree is too young.
- **Site surveys** (`survey` and `key` in `src/data/cases.json`, `src/nature/Survey.ts`): three to five things to do at each place. Measurements become evidence that can be pinned. A case's `requires.tools` says what it cannot be read without, and `tease` what somebody without them makes of it. Tools report through `expedition.measure(...)`.
- **Field crafts** (`src/data/crafts.json`, `src/nature/Crafts.ts`): seven crafts whose steps are earned by meeting different things under different circumstances, never by repetition. Each gives an ability: `expedition.crafts.has('bird_by_voice')`. `src/nature/Insight.ts` turns facts into what a practised eye would think; `src/ui/Insights.ts` shows it.
- **Field trips** (`src/data/trips.json`, `src/nature/Trips.ts`): Maren's assignments, most of them small versions of real citizen-science protocols, each cited. No timers, no failure.
- **The player's own book** (`src/nature/FieldBook.ts`): put together from what was really recorded and argued.
- **What next** (`src/nature/Suggest.ts`): at most three suggestions for the season, the hour, the weather and what is already known.

## Ecology model

- **Water through the year** (`WATER_YEAR` in `src/sim/Seasons.ts`): open water runs from about 1 °C in winter through 5 °C at the thaw to the mid twenties in summer; shaded water stays far below it in summer and only a little below in spring. `tempC` is today's reading, `summerC` what the same reach comes to in summer. Larvae, fish and health are judged by the summer.
- **Hydrology:** the stream flows from the spring to the mouth. Riffles add flow and aeration. Mature trees on adjacent banks shade and cool a reach: an alder by 2.5 °C, an eastern hemlock by 3.2 °C, up to 10 °C in total. Deciduous shade fades with leaf fall, but evergreens keep shading through winter. Bare ground sheds silt, while Blue Flag Iris and ground cover filter it. Dissolved oxygen comes from temperature saturation, scaled by aeration and reduced by turbidity.
- **Indicators:**
  - Midge larvae signal degraded water. Caddisflies need moderate oxygen.
  - Dragonfly nymphs need DO ≥ 7.5 and turbidity ≤ 0.3. Stoneflies need DO ≥ 9 and ≤ 16 °C.
  - Adult Eastern Clubtails emerge after 5 days of nymphs. Monarchs need blooming milkweed; Fritillaries need violets.
- **Naming animals** (`src/nature/Identify.ts`, `src/data/fieldmarks*.json`): an animal you do not know yields its field marks one at a time, each needing enough size in view, light, the right side turned to you and the right behaviour. The notes wait under *To name* in the field book until you match them against its look-alikes. The right name is inked; a wrong one stays in pencil until a mark argues with it. Each sheet lists its sources and whether it was checked. `node tests/identify.mjs <dir>` photographs the whole flow.
- **The hands on the map** (`src/ui/map/grip.ts`, `src/ui/map/hands.ts`): the first decides which hand holds the sheet, where, and when it takes a fresh grip as the paper turns, without drawing anything; the second paints the gloves once, in jointed pieces. `node tests/map-hands.mjs` lays every movement out as contact sheets, and `--video` films them.
- **Native trees** (`src/data/trees.json`): each species has its researched soil pH and moisture range, shade tolerance (which sets the light a seedling needs), growth time, and litter chemistry. Litter slowly drifts the soil pH: hemlock and spruce acidify it, while sugar maple and elm sweeten it. The field guide gives a *site reading* of the ground you stand on and the trees it suits. A tree's second page in the field book shows its leaf, form, bark, what it indicates, succession and history. Facts come from the USDA Forest Service Fire Effects Information System (FEIS), and from Wikipedia and The American Chestnut Foundation for chestnut, which has no FEIS review. Each record lists its sources and which fields were checked against them.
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
  ui/      HudController (in-world HUD), Notices (the one queue for messages), Calm (when the furniture hides), pack/ (what is carried, and what is in hand), TitleScreen, Tutorial, SaveStore, MicroscopeModal,
           LitmusOverlay, controls (every key, for the pause screen and the book's search), style.css
    book/  the field book: Book (cover, tabs, getting about, search), one file for each section, lessons (all of them gathered)
    logbook/ Sketches and sketch/ (every specimen, drawn), CoreView, charts, PartialSketch
tests/     ecology.test.ts, trees.test.ts (vitest), smoke.mjs (browser smoke test),
           ring-tour.mjs (turns the compass ring with real keys and photographs it),
           playthrough.mjs (every case, played on screen), newcomer.mjs (trying to break it), opening.mjs (the first minutes),
           weather-tour.mjs (photographs any weather, place and hour, or a whole day of the calendar's own),
           clue-shots.mjs (every clue from afar and close by, in three seasons, for comparing two builds)
```

**Telling the player something:** call `notices.say(text, priority)`. Priorities are `whisper` (nice to know, dropped if the player is busy), `note` (ordinary), `news` (not to be missed) and `answer` (a reply to what the player just did, shown at once). Give related messages the same `group` to show them together, and use `{}` in the text with `join` to merge a list: `say('Marked on your map: {}.', 'news', { join: name })`.

`src/sim/` has no Three.js or DOM dependencies, so it runs headless in tests. The Three.js world and the HUD load as lazy chunks, so the title screen appears before the 3D engine has downloaded.
