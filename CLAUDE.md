# CLAUDE.md - Project Context & Architectural Blueprint

## 1. Project Overview
We are building the foundational codebase for a 3D **Biker Obby (Obstacle Course)** web game using HTML5, JavaScript (ES Modules), and **Three.js**. 
- **Core Premise:** The player controls a physics-driven stunt biker navigating a floating/elevated 3D parkour obstacle course ("obby"). Gameplay relies on momentum, acceleration, braking, jumping, mid-air pitch control, and timing across gaps and hazards.
- **Architectural Goal:** Build a clean, decoupled, modular **Base Engine** that establishes core bike physics, camera tracking, collision detection, and UI states. This base must be strictly designed so future iterations can effortlessly plug in new **Phases (Levels)**, **Biomes/Landscapes** (e.g., Urban Street, Dense Forest, Arid Desert), and **Dynamic Obstacles** (e.g., lava pits, spike strips, swinging pendulums, moving platforms).

---

## 2. Tech Stack & Dependencies
- **Rendering Engine:** Three.js (loaded via ES Module CDN or local Vite bundler; use `importmap` with `three` v0.170+ and `three/addons/`).
- **Physics / Collision Strategy:** Lightweight custom arcade-physics + AABB/OBB/Raycasting collision system (preferred for tight, predictable obby platforming feel over heavy rigid-body engines like Cannon.js, which can feel floaty for bikes).
- **Language:** Vanilla JavaScript (ES6+ Modules) + HTML5 + CSS3 (HUD overlay).
- **Audio (Placeholder/Extensible):** Web Audio API procedural synth hooks (engine hum, jump whoosh, crash, checkpoint chime) so no external `.mp3` assets are required for the base build.

---

## 3. Directory & File Structure
Keep the codebase strictly modular so future prompts can add new phases and biomes without touching core engine files:

```text
/
├── index.html              # Canvas container, importmap, minimal HUD & menu overlays
├── CLAUDE.md               # This architectural guide
├── css/
│   └── styles.css          # Clean arcade HUD, speedo, phase indicator, and modal styles
└── js/
    ├── main.js             # Entry point, Three.js WebGLRenderer setup, main requestAnimationFrame loop
    ├── core/
    │   ├── InputManager.js # Keyboard (WASD / Arrows / Space / R) & state buffering (coyote time, jump buffer); press()/release() for touch
    │   ├── TouchControls.js # On-screen steer/gas/brake/jump/pause/respawn buttons on touch devices only, rotate-your-phone screen
    │   ├── CameraRig.js    # Smooth third-person spring-arm camera with dynamic FOV based on speed
    │   ├── GameState.js    # State machine (MENU, PLAYING, PAUSED, QUIZ, LEVEL_COMPLETE, GAME_OVER), checkpoints
    │   ├── QuizManager.js  # Checkpoint quiz overlay: 3 shuffled answers above the question, no repeats per run
    │   └── Voice.js        # Spoken Spanish wipeout lines per cause via browser speechSynthesis (es-ES voice, new line cancels old)
    ├── entities/
    │   ├── Biker.js        # Procedural 3D Bike + Rider mesh, wheel spin, leaning, arcade physics & raycast ground detection
    │   └── Champion.js     # The rider on foot: arms-raised jumping figure for finish celebrations
    ├── world/
    │   ├── BiomeFactory.js # Theme definitions (colors, lighting, fog, skybox, materials) -> 'base', 'street', 'forest', 'desert'
    │   ├── biomes/sevilla.js # 'sevilla' biome: Av. Eduardo Dato, themed by stretch (Sevilla FC / Semana Santa / Feria), stadium + signs, Feria gate, Giralda
    │   ├── obstacles/sevilla.js # Sevilla obstacle builders, spread into ObstacleFactory's BUILDERS
    │   ├── ObstacleFactory.js # Modular builders for platforms, ramps, lava, spikes, moving platforms, spinners
    │   └── PhaseManager.js # Loads/unloads level JSON/data blueprints, tracks checkpoints & finish line
    ├── quiz/
    │   ├── questions.js    # 100-question bank for ages 10-11 ({ category, q, answers: [correct, wrong, wrong] })
    │   ├── questions_sevilla.js # Sevilla city questions (phase 3)
    │   └── banks.js        # Question banks by key; a phase picks one with `quizBank: 'sevilla'`
    └── phases/
        ├── phase01_base.js # First playable test course utilizing all base mechanics & obstacles
        ├── phase02_philadelphia.js # Medium one-way street course: 'philadelphia' biome + traffic lights, Art Museum steps finale
        └── phase03_sevilla.js # Medium: stadium -> Av. Eduardo Dato -> top of Puente de San Bernardo, Giralda ahead
```

---

## 4. Core Gameplay & Physics Specifications (`Biker.js`)
To make an obby fun and fair, the bike must feel responsive, snappy, and forgiving:
1. **Controls:**
   - `W` / `Up Arrow`: Accelerate forward.
   - `S` / `Down Arrow`: Brake / Reverse.
   - `A` / `D` or `Left` / `Right`: Steer on ground; tilt/roll or slight air-steer in mid-air.
   - `Space`: Bunny-hop / Jump (with **Coyote Time** of `0.12s` after leaving a ledge and **Jump Buffering** of `0.15s` before landing).
   - `R`: Instant respawn at last active Checkpoint.
2. **Arcade Bike Physics:**
   - Maintain `velocity` (`THREE.Vector3`), `speed` (scalar forward speed), `heading` (yaw angle), and `isGrounded` (boolean).
   - **Ground Detection:** Cast downward rays from the front wheel, center chassis, and rear wheel to detect platform surfaces, slopes, and ramps accurately.
   - **Visual Juice:**
     - Rotate front and rear wheel meshes proportionally to `speed`.
     - Lean the bike chassis into turns (`chassis.rotation.z`).
     - Pitch the bike slightly backward on acceleration/jump and forward on braking.
     - Tilt the bike to match surface normals when riding up/down ramps.

---

## 5. Extensibility Contracts (Crucial for Future Phases)

### A. Biome / Landscape Contract (`BiomeFactory.js`)
Every Phase specifies a `biome` key. The base build must implement `'default'` (clean geometric test-track aesthetic) and scaffold the structure for future biomes:
- `applyBiome(scene, biomeKey)` configures:
  - `scene.background` and `scene.fog` (`THREE.FogExp2`).
  - Directional sunlight (with PCFSoftShadowMap) + Hemisphere ambient light.
  - Shared `THREE.MeshStandardMaterial` palettes (primary platform, accent trim, hazard, decorative props).
  - *Future hooks:* `'street'` (asphalt, streetlights, buildings), `'forest'` (grass, dirt trails, low-poly pines), `'desert'` (sand dunes, sandstone mesas, cacti).

### B. Obstacle & Platform Contract (`ObstacleFactory.js`)
Every obstacle must implement a standard interface so `PhaseManager` can update and check collisions uniformly:
```javascript
{
  mesh: THREE.Object3D,       // Visual representation added to scene
  collider: THREE.Box3,       // Updated every frame for dynamic objects
  type: 'solid' | 'hazard' | 'checkpoint' | 'finish' | 'boost',
  update(deltaTime, elapsedTime) { /* Optional animation/movement logic */ }
}
```
**Base Obstacles to Implement Now:**
1. **`platform`**: Static box/road segment of configurable `[width, height, depth]`.
2. **`ramp`**: Angled wedge (`Math.PI / 8` to `Math.PI / 4`) that launches the biker smoothly.
3. **`lava`**: Glowing emissive red/orange hazard plane/box (`type: 'hazard'`). Touching triggers immediate wipeout & respawn.
4. **`spikes`**: Instanced or grouped cone meshes on a base plate (`type: 'hazard'`).
5. **`moving_platform`**: Oscillates along a `startPos` to `endPos` vector using `Math.sin(elapsedTime * speed)`. *Must transfer platform delta movement to the biker when grounded on it.*
6. **`sweeper`**: Rotating hazard bar (`type: 'hazard'`) that forces the player to time their acceleration or jump over it.
7. **`checkpoint`**: Glowing arch/pad that updates `GameState.activeCheckpoint` when crossed.
8. **`finish`**: Checkered/glowing goal gate that triggers `LEVEL_COMPLETE`.
9. **`traffic_light`**: Gantry that cycles green/yellow/red (`cycle: [g, y, r]`, `offset`). `type: 'hazard'` but only deadly on red, via `hitTest()`: a glowing barrier fills the stop line.

Checkpoints accept an optional `sign: 'South St.'` to mount a street-name sign on top of the arch.

Landmark pieces (used by the Philadelphia finale):
10. **`grand_stairs`**: Rideable flights of stone steps rising toward -Z (`width`, `flights`, `steps`, `tread`, `riser`, `landing`). An invisible ride surface runs through the step noses so the bike climbs smoothly.
11. **`museum`**: Decorative neoclassical museum (columned portico, pediment, blue roof, wings around a court) on a stone hill. Main block acts as a wall.

Sevilla pieces (`js/world/obstacles/sevilla.js`; street-spanning ones take the road width and add the biome's sidewalks):
12. **`rolling_balls`** (hazard) red-and-white footballs rolling across the road. 13. **`fan_barriers`** (hazard) barriers closing in from both kerbs leaving one drifting gap. 14. **`wax`** / **`sand`** (`type: 'zone'`, an `effect` read by `PhaseManager.surfaceAt()` and `Biker.update()`): wax = loose grip, sliding, weak brakes; sand = speed cap + drag. 15. **`chairs`** (solid wall) folding-chair rows. 16. **`bollards`** (hazard while up) rising on `cycle: [down, rising, up, sinking]`. 17. **`carriage`** (hazard) horse and carriage crossing back and forth. 18. **`bridge`** rideable deck (`length`, `rise`, `flat`, `works`). Looks: `sweeper` `look: 'turnstile' | 'ride'`, `moving_platform` `look: 'swing'`.
Semana Santa is decoration only, never an obstacle. Use generic club colours only (no real crests or logos).

`platform` accepts `surface: 'plaza'` for stone paving with no road markings, sidewalks or rowhouses.

A phase may set `finale: { celebration: true, message }`: crossing the finish enters the `CELEBRATING` state, the bike rolls to a stop, the rider (`Champion.js`) jumps with arms raised, the camera orbits and `AudioManager.victory(finale.music)` plays the phase's music file (preloaded on phase load; licensed files live in `assets/audio/`, are git-ignored and uploaded to the server by hand), falling back to the original synthesised `fanfare()` if the file is missing (`finale.fanfare: 'sevillana'` picks the original sevillana-style piece instead of the brass one), before `LEVEL_COMPLETE`. Never copy or imitate copyrighted film music or characters for these scenes.

### C. Phase Data Schema (`phases/phase01_base.js`)
Levels must be declarative data structures so new phases can be authored rapidly:
```javascript
export const phase01 = {
  id: 1,
  name: "Proving Grounds",
  difficulty: "easy",          // 'easy' | 'medium' | 'hard', shown as a HUD badge; score multiplier 1.0 / 1.5 / 2.0
  parTime: 36,                 // seconds (a good run + ~20%); 2 points per second under par, max 100
  biome: "default",
  checkpointQuiz: true,        // optional: question at each checkpoint (phases 1 and 2); +20 correct, −10 wrong (max −40), × difficulty
  spawnPoint: { x: 0, y: 2, z: 0 },
  fallThresholdY: -15,
  segments: [
    { type: 'platform', pos: [0, 0, -10], size: [8, 1, 25] },
    { type: 'spikes',   pos: [0, 0.5, -15], size: [4, 0.8, 2] },
    { type: 'ramp',     pos: [0, 0, -25], size: [8, 2, 6], angle: 0.25 },
    { type: 'lava',     pos: [0, -1, -35], size: [12, 0.5, 14] },
    // ... subsequent platforms, moving blocks, checkpoints, and finish
  ]
};
```

---

## 6. Coding Standards & Performance Rules
- **Delta Time Clamping:** Always clamp `deltaTime = Math.min(clock.getDelta(), 0.05)` in `main.js` so switching browser tabs never causes physics tunneling through platforms.
- **No External Asset Blockers:** Use procedural Three.js geometries (`CylinderGeometry`, `BoxGeometry`, `TorusGeometry`, `ConeGeometry`) and `MeshStandardMaterial` so the game runs immediately offline or on any static server without missing `.gltf` or texture errors.
- **Memory Management:** When `PhaseManager` loads a new phase, cleanly dispose of previous geometries/materials and remove old meshes from the `scene`.
- **Visual Polish:** Enable shadows (`renderer.shadowMap.enabled = true`), subtle bloom or emissive materials for lava/checkpoints, and speed lines / dynamic camera FOV (`60` at rest -> `75` at max speed).

---

## 7. Implementation Checklist for Base Build
When instructed to build the base game, execute in this order:
1. Create `index.html` and `css/styles.css` with a clean start screen, HUD (Speedometer, Phase Name, Death/Reset counter, Controls hint), and Phase Complete modal.
2. Implement `InputManager.js` and `GameState.js`.
3. Implement `BiomeFactory.js` with the `'default'` theme and clean extension slots for `'street'`, `'forest'`, and `'desert'`.
4. Implement `ObstacleFactory.js` with all 8 base obstacle/platform types.
5. Implement `Biker.js` with a distinct, stylized low-poly motorcycle + rider model, smooth arcade physics, coyote-time jumping, and moving-platform carry physics.
6. Implement `CameraRig.js` and `PhaseManager.js`, create `phase01_base.js` (a complete, fun 10-segment starter obby course), and wire everything together in `main.js`.