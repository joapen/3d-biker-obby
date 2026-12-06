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

## Layout

```
index.html               canvas, import map, HUD and menu overlays
css/styles.css           HUD, speedometer, modals
js/main.js               renderer, bloom, main loop, wiring
js/core/                 InputManager, GameState, CameraRig, AudioManager, Hud
js/entities/Biker.js     bike + rider model and arcade physics
js/world/                BiomeFactory, ObstacleFactory, PhaseManager
js/phases/phase01_base.js  "Proving Grounds" starter course
```

## Extending

- **New phase:** add `js/phases/phaseNN_name.js` exporting a data object (see `phase01_base.js`, including its `difficulty` label) and append it to `PHASES` in `js/world/PhaseManager.js`. The HUD shows the distance to the next checkpoint (then the finish) in kilometres automatically.
- **New biome:** add an entry to `BIOMES` in `js/world/BiomeFactory.js` (palette, fog, lights, optional `decorate()`). `street`, `forest` and `desert` are already scaffolded.
- **New obstacle:** add a builder to `BUILDERS` in `js/world/ObstacleFactory.js`, or call `registerObstacle(type, builder)`. Builders return the shared `{ mesh, collider, type, update() }` contract.
