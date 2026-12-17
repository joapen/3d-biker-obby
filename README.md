# 3D Biker Obby

A browser-based 3D stunt-bike obstacle course built with vanilla JavaScript ES modules and [three.js](https://threejs.org/). There's no build step and no external assets: everything is procedural.

![Gameplay](docs/screenshot.png)

## Run it

Serve the folder over HTTP (ES modules don't load from `file://`):

```bash
npx serve .            # or: python3 -m http.server 8000
```

Then open the printed URL. three.js v0.170 loads from the jsDelivr CDN through the import map in `index.html`.

## Controls

| Key | Action |
| --- | --- |
| `W` / `↑` | Accelerate |
| `S` / `↓` | Brake / reverse (pitch the nose up in the air) |
| `A` `D` / `←` `→` | Steer (gentle air-steer when airborne) |
| `Space` | Bunny-hop (0.12 s coyote time, 0.15 s jump buffer) |
| `R` | Respawn at last checkpoint |
| `Esc` / `P` | Pause |

### Phones and tablets

On touch devices (Android, iPhone, tablets) on-screen buttons appear while riding: ◀ ▶ steer under the left thumb, GAS, BRAKE and JUMP under the right thumb (slide from GAS to JUMP without lifting), and pause / respawn at the top. A tap skips the finish celebration. Held upright, a phone shows a "turn your phone sideways" screen and pauses the ride. Desktop is unchanged. Finished runs report `meta.controls: 'touch' | 'keyboard'` to WordPress so phone runs can be told apart on the board. Logic lives in `js/core/TouchControls.js`.

## Layout

```
index.html               canvas, import map, HUD and menu overlays
css/styles.css           HUD, speedometer, modals
js/main.js               renderer, bloom, main loop, wiring
js/core/                 InputManager, GameState, CameraRig, AudioManager, Voice, Hud
js/entities/Biker.js     bike + rider model and arcade physics
js/world/                BiomeFactory, ObstacleFactory, PhaseManager
js/phases/phase01_base.js  "Proving Grounds" starter course (easy)
js/phases/phase02_philadelphia.js  "Philadelphia" one-way street course (medium)
```

## Worlds

Pick a world on the start screen (or press *Next phase* after finishing one). *Change world* in the pause and phase-complete menus returns to the picker.

- **Proving Grounds** (easy): clean test track that teaches every mechanic.
- **Philadelphia** (medium): a one-way street between red-brick rowhouses, with sidewalks, spikes, sweepers and traffic lights. Checkpoints carry South St., Broad St. and Latona St. street signs. The course ends by climbing the Philadelphia Museum of Art steps: at the top the rider hops off and jumps with arms raised while the camera circles and the victory music plays (Enter skips to the results). The music is `assets/audio/here-come-the-sixers.mp3`, which is not in git: upload it to the server next to the game. If it is missing, an original synthesised fanfare plays instead.

**Traffic light** (`traffic_light`): cycles green, yellow, red on a timer. On red a glowing barrier fills the stop line and touching it is a wipeout; yellow flashes the barrier as a warning but is still safe.

## Scoring and leaderboard

Each finished world earns a phase score:

```
score = round((100 finish + time bonus + no-wipeout bonus − wipeout penalty) × difficulty)
```

- **Time bonus:** 2 points per second under the world's par time, up to 100. Over par earns 0.
- **Wipeout penalty:** 10 per wipeout (including `R` respawns), up to 80.
- **No-wipeout bonus:** +25 for a clean run.
- **Difficulty:** easy ×1.0, medium ×1.5, hard ×2.0.

Par times: Proving Grounds 36 s, Philadelphia 35 s. The phase-complete screen shows the breakdown. Scores are kept in a local leaderboard (`localStorage`, this browser only): your total is the sum of your best score on each world. Finished runs are saved without a name prompt: inside the WordPress plugin the run is reported with the WordPress player's identity, and the local row uses the WordPress profile name when the host sends one (otherwise "Rider"). *Leaderboard → Change name* renames the local row. Logic lives in `js/core/Scoring.js`, `Leaderboard.js` and `ScoreScreen.js`.

## Extending

- **New phase:** add `js/phases/phaseNN_name.js` exporting a data object (see `phase01_base.js`, including its `difficulty` label and `parTime` in seconds) and append it to `PHASES` in `js/world/PhaseManager.js`. The HUD shows the distance to the next checkpoint (then the finish) in kilometres automatically.
- **New biome:** add an entry to `BIOMES` in `js/world/BiomeFactory.js` (palette, fog, lights, optional `decorate()`, optional `road` style for sidewalks and lane markings). `philadelphia` is fully built; `street`, `forest` and `desert` are scaffolded.
- **New obstacle:** add a builder to `BUILDERS` in `js/world/ObstacleFactory.js`, or call `registerObstacle(type, builder)`. Builders return the shared `{ mesh, collider, type, update() }` contract.
