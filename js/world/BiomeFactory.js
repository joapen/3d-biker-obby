import * as THREE from 'three';

/**
 * BiomeFactory
 * A biome is pure theme data (colors, fog, lighting, material palette) plus an
 * optional `decorate()` hook that scatters non-colliding scenery around the
 * course. Phases pick a biome by key; adding a new landscape means adding one
 * entry to BIOMES below — no engine changes needed.
 *
 * applyBiome(scene, key) returns a handle:
 *   { key, def, materials, group, decorate(bounds), dispose() }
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
    decorate(bounds) {
      if (def.decorate) ownedGeometries.push(...(def.decorate(group, bounds, materials) ?? []));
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
      });
      for (const g of ownedGeometries) g.dispose();
      for (const m of Object.values(materials)) m.dispose();
      sun.shadow.map?.dispose();
    },
  };
}
