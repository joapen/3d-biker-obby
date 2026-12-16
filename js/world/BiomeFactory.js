import * as THREE from 'three';
import { SEVILLA_BIOME } from './biomes/sevilla.js';

/**
 * BiomeFactory
 * A biome is pure theme data (colors, fog, lighting, material palette) plus an
 * optional `decorate()` hook that scatters non-colliding scenery around the
 * course. Phases pick a biome by key; adding a new landscape means adding one
 * entry to BIOMES below — no engine changes needed.
 *
 * Optional biome keys:
 *   road: style passed to ObstacleFactory for road slabs, e.g.
 *         { sidewalk: 2.5, centerLine: 'oneway' } (see buildSlab there).
 *   decorate(group, bounds, materials, obstacles): returns geometries/materials
 *         it created so they can be disposed with the biome.
 *
 * applyBiome(scene, key) returns a handle:
 *   { key, def, materials, group, decorate(bounds, obstacles), dispose() }
 */

/** Small deterministic RNG so scenery is identical on every load. */
export function seededRandom(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pick a random point around the course but outside the riding corridor. */
function scatterPoint(rand, bounds, minClear, spread) {
  const side = rand() < 0.5 ? -1 : 1;
  const x = bounds.center.x + side * (bounds.halfWidth + minClear + rand() * spread);
  const z = bounds.min.z - 20 + rand() * (bounds.max.z - bounds.min.z + 40);
  return { x, z };
}

/** Black-and-white "ONE WAY" sign texture; the arrow points right or left. */
function oneWayTexture(pointRight) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 80;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, 256, 80);
  if (!pointRight) {
    ctx.translate(256, 0);
    ctx.scale(-1, 1);
  }
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(12, 26);
  ctx.lineTo(186, 26);
  ctx.lineTo(186, 8);
  ctx.lineTo(246, 40);
  ctx.lineTo(186, 72);
  ctx.lineTo(186, 54);
  ctx.lineTo(12, 54);
  ctx.closePath();
  ctx.fill();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#111';
  ctx.font = '900 22px Helvetica, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ONE WAY', pointRight ? 100 : 156, 41);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * "ONE WAY" sign mounted flat against a facade, arrow pointing down the
 * course (-Z) on both faces. On a BoxGeometry the +x face's u axis runs toward
 * -Z and the -x face's toward +Z, hence the two textures.
 */
function makeOneWaySign(owned) {
  const texPos = oneWayTexture(true);
  const texNeg = oneWayTexture(false);
  const facePos = new THREE.MeshStandardMaterial({ map: texPos, roughness: 0.5 });
  const faceNeg = new THREE.MeshStandardMaterial({ map: texNeg, roughness: 0.5 });
  const edge = new THREE.MeshStandardMaterial({ color: 0x111111 });
  const geo = new THREE.BoxGeometry(0.05, 0.42, 1.35);
  owned.push(texPos, texNeg, facePos, faceNeg, edge, geo);
  // BoxGeometry material order: +x, -x, +y, -y, +z, -z
  return new THREE.Mesh(geo, [facePos, faceNeg, edge, edge, edge, edge]);
}

// ---------------------------------------------------------------------------
// Biome definitions
// ---------------------------------------------------------------------------

export const BIOMES = {
  /** Clean geometric test-track aesthetic. */
  default: {
    name: 'Test Track',
    sky: 0x8fc8ff,
    fog: { color: 0xa9d4ff, density: 0.0065 },
    sun: { color: 0xffffff, intensity: 2.4, position: [40, 80, 30] },
    hemi: { sky: 0xcfe8ff, ground: 0x3a4a6a, intensity: 1.1 },
    palette: {
      platform: { color: 0xeef1f8, roughness: 0.65, metalness: 0.05 },
      trim: { color: 0xffb400, roughness: 0.4, metalness: 0.2 },
      hazard: { color: 0xff3d00, emissive: 0xff2200, emissiveIntensity: 1.6, roughness: 0.5 },
      prop: { color: 0x5c7cfa, roughness: 0.5, metalness: 0.1 },
      accent: { color: 0x00e5ff, emissive: 0x00bcd4, emissiveIntensity: 1.2, roughness: 0.3 },
      boost: { color: 0x00ffa2, emissive: 0x00ff88, emissiveIntensity: 1.4, roughness: 0.3 },
      metal: { color: 0x39415a, roughness: 0.35, metalness: 0.7 },
    },
    decorate(group, bounds, materials) {
      const rand = seededRandom(1337);
      // Far-below reference floor so heights read clearly.
      const grid = new THREE.GridHelper(1200, 120, 0x6c8cc7, 0x9fb7e0);
      grid.position.set(bounds.center.x, -45, bounds.center.z);
      grid.material.transparent = true;
      grid.material.opacity = 0.35;
      group.add(grid);

      // Floating geometric pillars and cubes.
      const box = new THREE.BoxGeometry(1, 1, 1);
      for (let i = 0; i < 46; i++) {
        const p = scatterPoint(rand, bounds, 16, 70);
        const h = 4 + rand() * 30;
        const w = 2 + rand() * 6;
        const mat = rand() < 0.25 ? materials.trim : materials.prop;
        const m = new THREE.Mesh(box, mat);
        m.scale.set(w, h, w);
        // Pillars near the track stay below riding height so they never block the view.
        const near = Math.abs(p.x - bounds.center.x) - bounds.halfWidth < 60;
        const top = near ? Math.min(-30 + rand() * 25 + h, -3) : -30 + rand() * 25 + h;
        m.position.set(p.x, top - h / 2, p.z);
        m.rotation.y = rand() * Math.PI;
        m.castShadow = false;
        m.receiveShadow = true;
        group.add(m);
      }
      return [box];
    },
  },

  /**
   * Philadelphia: a one-way street through blocks of red-brick rowhouses with
   * white marble steps, sidewalks on both sides and warm evening light.
   * Each road platform is a city block; gaps between blocks are cross streets.
   */
  philadelphia: {
    name: 'Philadelphia',
    sky: 0xf1c7a2,
    fog: { color: 0xe7b892, density: 0.0105 },
    sun: { color: 0xffd6a0, intensity: 2.3, position: [38, 66, 22] },
    hemi: { sky: 0xffe3c8, ground: 0x4a3328, intensity: 1.05 },
    road: { sidewalk: 2.5, kerb: 0.18, centerLine: 'oneway' },
    palette: {
      platform: { color: 0x3c3e44, roughness: 0.95 }, // asphalt
      trim: { color: 0xf3f0e6, roughness: 0.6 }, // road paint
      hazard: { color: 0xff3d00, emissive: 0xff2200, emissiveIntensity: 1.6, roughness: 0.5 },
      prop: { color: 0x9e3d2b, roughness: 0.9 }, // brick
      accent: { color: 0xffc94a, emissive: 0xffa400, emissiveIntensity: 1.2, roughness: 0.3 },
      boost: { color: 0x00ffa2, emissive: 0x00ff88, emissiveIntensity: 1.4, roughness: 0.3 },
      metal: { color: 0x1f2125, roughness: 0.45, metalness: 0.6 }, // black iron
      sidewalk: { color: 0xb8b2a6, roughness: 0.92 },
      kerb: { color: 0x8e8981, roughness: 0.85 },
      brickDark: { color: 0x7d2c20, roughness: 0.92 },
      brickLight: { color: 0xb4583c, roughness: 0.9 },
      stone: { color: 0xede7db, roughness: 0.55 }, // marble steps, lintels
      glass: { color: 0x1c2531, roughness: 0.15, metalness: 0.5 },
      windowLit: { color: 0xffe0a0, emissive: 0xffb84d, emissiveIntensity: 0.9, roughness: 0.4 },
      cornice: { color: 0x2d2926, roughness: 0.7 },
      door: { color: 0xffffff, roughness: 0.55 },
      lantern: { color: 0xfff1c4, emissive: 0xffc861, emissiveIntensity: 2.2, roughness: 0.3 },
      street: { color: 0x2b2a2c, roughness: 1.0 },
      ramp: { color: 0xc27a3a, roughness: 0.85 }, // plywood construction ramp
      museum: { color: 0xd8b98c, roughness: 0.8 }, // warm buff stone of the Art Museum
      museumRoof: { color: 0x2f6d9e, roughness: 0.45, metalness: 0.2 }, // blue glazed tiles
    },
    decorate(group, bounds, materials, obstacles = []) {
      const rand = seededRandom(1682); // the year Philadelphia was founded
      const box = new THREE.BoxGeometry(1, 1, 1);
      const owned = [box];
      const dummy = new THREE.Object3D();
      const bricks = [materials.prop, materials.brickDark, materials.brickLight];
      const doorColors = [0x1f3b6e, 0x14532d, 0x111111, 0x7a1f1f, 0x2b4c5c, 0x5b3a1e].map((c) => new THREE.Color(c));

      // Collected transforms for instanced details (one draw call each).
      const parts = { glass: [], windowLit: [], stone: [], cornice: [], door: [], lantern: [], metal: [] };
      const doorTints = [];
      const push = (key, x, y, z, sx, sy, sz) => {
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        parts[key].push(dummy.matrix.clone());
      };

      // Rowhouses line street blocks only, not stone plazas (e.g. the museum terrace).
      const blocks = obstacles.filter((o) => o.kind === 'platform' && o.segment?.surface !== 'plaza');
      const museum = obstacles.find((o) => o.kind === 'museum');
      const FLOOR = 3.1;
      const DEPTH = 12;
      const BASE = -42;

      for (const block of blocks) {
        const c = block.collider;
        const street = c.max.y; // sidewalk height
        for (const side of [-1, 1]) {
          const face = side < 0 ? c.min.x : c.max.x; // facade line = outer edge of the sidewalk
          const inward = -side; // facade normal points back toward the road
          let z = c.max.z;
          let first = true;
          while (z > c.min.z + 1) {
            const w = Math.min(4.8 + rand() * 2.6, z - c.min.z);
            const floors = 3 + (rand() < 0.4 ? 1 : 0);
            const h = floors * FLOOR + 1.2;
            const cz = z - w / 2;
            const mat = bricks[Math.floor(rand() * bricks.length)];

            const body = new THREE.Mesh(box, mat);
            body.scale.set(DEPTH, h - BASE + street, w - 0.04);
            body.position.set(face + side * DEPTH / 2, (BASE + street + h) / 2, cz);
            body.castShadow = true;
            body.receiveShadow = true;
            group.add(body);

            const fx = face + inward * 0.02; // just proud of the brick
            // Cornice along the roofline.
            push('cornice', fx + inward * 0.25, street + h - 0.25, cz, 0.55, 0.5, w);
            // Upper floors: 2-3 windows each with a white lintel and sill.
            const cols = w > 6 ? 3 : 2;
            for (let f = 1; f < floors; f++) {
              const wy = street + f * FLOOR + 1.5;
              for (let k = 0; k < cols; k++) {
                const wz = cz - w / 2 + (k + 0.5) * (w / cols);
                push(rand() < 0.22 ? 'windowLit' : 'glass', fx, wy, wz, 0.1, 1.6, 1.0);
                push('stone', fx + inward * 0.05, wy + 0.92, wz, 0.18, 0.2, 1.25);
                push('stone', fx + inward * 0.06, wy - 0.86, wz, 0.2, 0.1, 1.15);
              }
            }
            // Ground floor: door with marble steps, plus a window.
            const doorZ = cz + (w / 2 - 1.1) * (rand() < 0.5 ? 1 : -1);
            push('door', fx, street + 1.35, doorZ, 0.1, 2.3, 1.0);
            doorTints.push(doorColors[Math.floor(rand() * doorColors.length)]);
            push('stone', fx + inward * 0.06, street + 2.62, doorZ, 0.22, 0.22, 1.35);
            for (let st = 0; st < 3; st++) {
              const depth = 0.75 - st * 0.22;
              push('stone', face + inward * depth / 2, street + 0.1 + st * 0.18, doorZ, depth, 0.2, 1.4);
            }
            const winZ = doorZ > cz ? cz - w / 4 + 0.2 : cz + w / 4 - 0.2;
            push(rand() < 0.3 ? 'windowLit' : 'glass', fx, street + 1.6, winZ, 0.1, 1.5, 1.2);
            push('stone', fx + inward * 0.05, street + 2.45, winZ, 0.18, 0.2, 1.45);

            // Wall lantern beside every other door.
            if (rand() < 0.5) {
              const lz = doorZ + (doorZ > cz ? -0.9 : 0.9);
              push('metal', fx + inward * 0.15, street + 2.4, lz, 0.3, 0.08, 0.08);
              push('lantern', fx + inward * 0.3, street + 2.2, lz, 0.28, 0.42, 0.28);
            }

            // "ONE WAY" blade sign at the start of each block.
            if (first) {
              const sign = makeOneWaySign(owned);
              sign.position.set(face + inward * 0.75, street + 3.4, z - 0.6);
              group.add(sign);
              first = false;
            }
            z -= w;
          }
        }
      }

      for (const [key, mats] of Object.entries(parts)) {
        if (!mats.length) continue;
        const inst = new THREE.InstancedMesh(box, materials[key], mats.length);
        mats.forEach((m, i) => inst.setMatrixAt(i, m));
        if (key === 'door') doorTints.forEach((col, i) => inst.setColorAt(i, col));
        inst.instanceMatrix.needsUpdate = true;
        inst.castShadow = key === 'stone' || key === 'cornice';
        inst.receiveShadow = true;
        group.add(inst);
      }

      // The cross street far below, so gaps read as a drop into the city.
      const ground = new THREE.Mesh(box, materials.street);
      ground.scale.set(400, 1, bounds.max.z - bounds.min.z + 200);
      ground.position.set(bounds.center.x, BASE - 0.5, bounds.center.z);
      ground.receiveShadow = true;
      group.add(ground);

      // Skyline beyond the rowhouses.
      for (let i = 0; i < 26; i++) {
        const p = scatterPoint(rand, bounds, 30, 90);
        const h = 25 + rand() * 70;
        const wd = 10 + rand() * 14;
        // Keep the museum's hill clear of towers.
        if (museum && p.z < museum.collider.max.z + 30 && Math.abs(p.x - museum.collider.getCenter(new THREE.Vector3()).x) < 75) continue;
        const t = new THREE.Mesh(box, rand() < 0.5 ? materials.kerb : materials.brickDark);
        t.scale.set(wd, h, wd);
        t.position.set(p.x, BASE + h / 2, p.z);
        group.add(t);
      }
      return owned;
    },
  },

  /** Sevilla: Av. Eduardo Dato, themed by stretch (see js/world/biomes/sevilla.js). */
  sevilla: SEVILLA_BIOME,

  // -------------------------------------------------------------------------
  // Future biomes: palettes and simple props are in place so a new phase can
  // set `biome: 'street' | 'forest' | 'desert'` today. Flesh out decorate()
  // with richer props in later iterations.
  // -------------------------------------------------------------------------

  /** Urban street: asphalt, concrete, streetlights, buildings. */
  street: {
    name: 'Urban Street',
    sky: 0x2b2f45,
    fog: { color: 0x3a3f5c, density: 0.012 },
    sun: { color: 0xffd7a8, intensity: 1.6, position: [-30, 60, 20] },
    hemi: { sky: 0x8090c0, ground: 0x202020, intensity: 0.8 },
    palette: {
      platform: { color: 0x3b3d44, roughness: 0.9 },
      trim: { color: 0xf5f5f5, roughness: 0.6 },
      hazard: { color: 0xff5500, emissive: 0xff3300, emissiveIntensity: 1.5 },
      prop: { color: 0x6b7280, roughness: 0.8 },
      accent: { color: 0xffe066, emissive: 0xffcc00, emissiveIntensity: 1.2 },
      boost: { color: 0x00ffa2, emissive: 0x00ff88, emissiveIntensity: 1.4 },
      metal: { color: 0x2a2d34, roughness: 0.4, metalness: 0.7 },
    },
    decorate(group, bounds, materials) {
      const rand = seededRandom(42);
      const box = new THREE.BoxGeometry(1, 1, 1);
      const pole = new THREE.CylinderGeometry(0.15, 0.15, 1, 6);
      for (let i = 0; i < 40; i++) {
        const p = scatterPoint(rand, bounds, 12, 40);
        const h = 15 + rand() * 50;
        const w = 8 + rand() * 10;
        const b = new THREE.Mesh(box, materials.prop);
        b.scale.set(w, h, w);
        b.position.set(p.x, -40 + h / 2, p.z);
        group.add(b);
      }
      for (let z = bounds.max.z; z > bounds.min.z; z -= 18) {
        for (const side of [-1, 1]) {
          const l = new THREE.Mesh(pole, materials.metal);
          l.scale.y = 7;
          l.position.set(bounds.center.x + side * (bounds.halfWidth + 3), -2, z);
          group.add(l);
          const lamp = new THREE.Mesh(box, materials.accent);
          lamp.scale.set(0.8, 0.3, 0.8);
          lamp.position.set(l.position.x, 1.6, z);
          group.add(lamp);
        }
      }
      return [box, pole];
    },
  },

  /** Dense forest: grass, dirt trails, low-poly pines. */
  forest: {
    name: 'Dense Forest',
    sky: 0x9ed1a7,
    fog: { color: 0x9cc9a0, density: 0.014 },
    sun: { color: 0xfff1c9, intensity: 2.0, position: [30, 70, -20] },
    hemi: { sky: 0xd8f5d0, ground: 0x2f4f2f, intensity: 1.0 },
    palette: {
      platform: { color: 0x8b5a2b, roughness: 1.0 },
      trim: { color: 0x4caf50, roughness: 0.9 },
      hazard: { color: 0xff4400, emissive: 0xff2200, emissiveIntensity: 1.5 },
      prop: { color: 0x2e7d32, roughness: 0.9 },
      accent: { color: 0xfff176, emissive: 0xffeb3b, emissiveIntensity: 1.1 },
      boost: { color: 0x00ffa2, emissive: 0x00ff88, emissiveIntensity: 1.4 },
      metal: { color: 0x5d4037, roughness: 0.9 },
    },
    decorate(group, bounds, materials) {
      const rand = seededRandom(7);
      const cone = new THREE.ConeGeometry(1, 1, 7);
      const trunk = new THREE.CylinderGeometry(0.3, 0.4, 1, 6);
      for (let i = 0; i < 90; i++) {
        const p = scatterPoint(rand, bounds, 8, 50);
        const h = 6 + rand() * 10;
        const base = -12 + rand() * 6;
        const t = new THREE.Mesh(trunk, materials.metal);
        t.scale.y = h * 0.4;
        t.position.set(p.x, base + h * 0.2, p.z);
        const c = new THREE.Mesh(cone, materials.prop);
        c.scale.set(h * 0.35, h, h * 0.35);
        c.position.set(p.x, base + h * 0.4 + h / 2, p.z);
        group.add(t, c);
      }
      return [cone, trunk];
    },
  },

  /** Arid desert: sand, sandstone mesas, cacti. */
  desert: {
    name: 'Arid Desert',
    sky: 0xffd59e,
    fog: { color: 0xf6c98a, density: 0.009 },
    sun: { color: 0xfff0d0, intensity: 2.8, position: [50, 90, 10] },
    hemi: { sky: 0xffe9c4, ground: 0x9c6b3c, intensity: 1.0 },
    palette: {
      platform: { color: 0xe0b878, roughness: 1.0 },
      trim: { color: 0xb5651d, roughness: 0.9 },
      hazard: { color: 0xff3300, emissive: 0xff2200, emissiveIntensity: 1.6 },
      prop: { color: 0xc1693c, roughness: 0.95 },
      accent: { color: 0x40c4ff, emissive: 0x00b0ff, emissiveIntensity: 1.1 },
      boost: { color: 0x00ffa2, emissive: 0x00ff88, emissiveIntensity: 1.4 },
      metal: { color: 0x3e8e41, roughness: 0.8 },
    },
    decorate(group, bounds, materials) {
      const rand = seededRandom(99);
      const mesa = new THREE.CylinderGeometry(1, 1.2, 1, 7);
      const cactus = new THREE.CylinderGeometry(0.3, 0.35, 1, 6);
      for (let i = 0; i < 30; i++) {
        const p = scatterPoint(rand, bounds, 15, 70);
        const h = 10 + rand() * 30;
        const r = 6 + rand() * 12;
        const m = new THREE.Mesh(mesa, materials.prop);
        m.scale.set(r, h, r);
        m.position.set(p.x, -30 + h / 2, p.z);
        group.add(m);
      }
      for (let i = 0; i < 40; i++) {
        const p = scatterPoint(rand, bounds, 6, 30);
        const c = new THREE.Mesh(cactus, materials.metal);
        c.scale.y = 2 + rand() * 3;
        c.position.set(p.x, -8 + c.scale.y / 2, p.z);
        group.add(c);
      }
      return [mesa, cactus];
    },
  },
};

// ---------------------------------------------------------------------------
// Application / teardown
// ---------------------------------------------------------------------------

export function applyBiome(scene, biomeKey = 'default') {
  const def = BIOMES[biomeKey] ?? BIOMES.default;
  if (!BIOMES[biomeKey]) console.warn(`BiomeFactory: unknown biome "${biomeKey}", using default`);

  scene.background = new THREE.Color(def.sky);
  scene.fog = new THREE.FogExp2(def.fog.color, def.fog.density);

  const group = new THREE.Group();
  group.name = `biome:${biomeKey}`;

  const hemi = new THREE.HemisphereLight(def.hemi.sky, def.hemi.ground, def.hemi.intensity);
  group.add(hemi);

  const sun = new THREE.DirectionalLight(def.sun.color, def.sun.intensity);
  sun.position.set(...def.sun.position);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 200;
  const s = 40;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  group.add(sun, sun.target);

  const materials = {};
  for (const [name, params] of Object.entries(def.palette)) {
    materials[name] = new THREE.MeshStandardMaterial(params);
  }

  scene.add(group);

  const ownedGeometries = [];

  return {
    key: biomeKey,
    def,
    materials,
    group,
    sun,
    sunOffset: new THREE.Vector3(...def.sun.position),
    /** Scatter scenery around the course bounds. */
    decorate(bounds, obstacles = []) {
      if (def.decorate) ownedGeometries.push(...(def.decorate(group, bounds, materials, obstacles) ?? []));
    },
    /** Keep the shadow camera centred on the player so shadows stay crisp. */
    followTarget(position) {
      sun.position.copy(position).add(this.sunOffset);
      sun.target.position.copy(position);
    },
    dispose() {
      scene.remove(group);
      group.traverse((o) => {
        if (o.isGridHelper) {
          o.geometry.dispose();
          o.material.dispose();
        }
        if (o.isInstancedMesh) o.dispose();
      });
      for (const g of ownedGeometries) g.dispose();
      for (const m of Object.values(materials)) m.dispose();
      sun.shadow.map?.dispose();
    },
  };
}
