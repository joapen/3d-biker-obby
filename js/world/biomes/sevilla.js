import * as THREE from 'three';

/**
 * Sevilla biome: Avenida Eduardo Dato in warm afternoon light. Whitewashed and
 * albero-yellow blocks with iron balconies, orange trees along the kerbs, and a
 * stylised Giralda and cathedral on the skyline straight ahead (west, -Z).
 *
 * The street is themed by stretch, using the phase's checkpoints as borders:
 *   before checkpoint 1   'fc'     red-and-white bunting, flags, the stadium on the right (generic
 *                                  club colours only: no real crests or logos)
 *   checkpoint 1 .. 2     'santa'  Semana Santa: purple-and-gold balcony drapes,
 *                                  candle stands along the facades
 *   after checkpoint 2    'feria'  Feria: paper-lantern strings (also over the bridge),
 *                                  mantones on the balconies, the illuminated Feria entrance gate
 *                                  on the left with casetas behind it
 *
 * Everything here is scenery (no colliders). Instanced "kit" parts take a colour
 * per instance so the whole city is a handful of draw calls.
 */

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const C = {
  white: 0xf7f2e7,
  cream: 0xf2e4c4,
  albero: 0xe3b048,
  almagra: 0xb5552e,
  pink: 0xf1c8b0,
  stone: 0xe6dccb,
  glass: 0x26323d,
  shutter: 0x2f6b3a,
  wood: 0x5a3a22,
  iron: 0x1d1e21,
  red: 0xd71920,
  purple: 0x4b1f73,
  gold: 0xd4a017,
  candle: 0xfbf3df,
  flame: 0xffc45a,
  leaf: 0x2f6b2c,
  orange: 0xff8a1c,
  trunk: 0x6b4a2b,
  brick: 0xc9875a,
  brickDark: 0xa8653e,
  ground: 0xbf9d68,
};

const FERIA_LANTERNS = [0xff3b3b, 0x2fbf63, 0xffffff, 0xffd23f, 0xff7fbf, 0xff3b3b, 0xffffff];
const MANTONES = [0xd71920, 0xffd23f, 0x2fbf63, 0xff7fbf, 0xffffff, 0x2f6bd9];

/** Instanced, per-instance-coloured parts. add() records; build() makes the meshes. */
function makeKit(owned) {
  const pennant = new THREE.ConeGeometry(0.5, 1, 3);
  pennant.rotateX(Math.PI); // point down
  const geos = {
    box: new THREE.BoxGeometry(1, 1, 1),
    sphere: new THREE.SphereGeometry(0.5, 10, 8),
    cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
    cone: new THREE.ConeGeometry(0.5, 1, 8),
    pyramid: new THREE.ConeGeometry(0.5, 1, 4),
    pennant,
  };
  const mats = {
    matte: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 }),
    glossy: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.25 }),
    glow: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  };
  owned.push(...Object.values(geos), ...Object.values(mats));
  const lists = new Map();
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  return {
    add(geo, mat, hex, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
      const key = `${geo}|${mat}`;
      if (!lists.has(key)) lists.set(key, { geo, mat, m: [], c: [] });
      dummy.position.set(x, y, z);
      dummy.rotation.set(rx, ry, rz);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      const l = lists.get(key);
      l.m.push(dummy.matrix.clone());
      l.c.push(hex);
    },
    build(group) {
      for (const l of lists.values()) {
        const inst = new THREE.InstancedMesh(geos[l.geo], mats[l.mat], l.m.length);
        l.m.forEach((m, i) => {
          inst.setMatrixAt(i, m);
          inst.setColorAt(i, color.setHex(l.c[i]));
        });
        inst.instanceMatrix.needsUpdate = true;
        inst.instanceColor.needsUpdate = true;
        inst.castShadow = l.mat !== 'glow' && l.geo !== 'pennant';
        inst.receiveShadow = l.mat !== 'glow';
        group.add(inst);
      }
    },
  };
}

export const SEVILLA_BIOME = {
  name: 'Sevilla',
  sky: 0x9fd2f6,
  fog: { color: 0xf1dcb8, density: 0.0042 },
  sun: { color: 0xffdcaa, intensity: 2.6, position: [-34, 52, -18] },
  hemi: { sky: 0xfff0d6, ground: 0x8a6a45, intensity: 1.15 },
  road: { sidewalk: 3, kerb: 0.18 },
  palette: {
    platform: { color: 0x47494f, roughness: 0.95 }, // asphalt
    trim: { color: 0xf5f2ea, roughness: 0.6 }, // road paint
    hazard: { color: 0xff3d00, emissive: 0xff2200, emissiveIntensity: 1.6, roughness: 0.5 },
    prop: { color: 0xf7f2e7, roughness: 0.85 }, // whitewash
    accent: { color: 0xffd23f, emissive: 0xffb000, emissiveIntensity: 1.2, roughness: 0.3 },
    boost: { color: 0x00ffa2, emissive: 0x00ff88, emissiveIntensity: 1.4, roughness: 0.3 },
    metal: { color: 0x1d1e21, roughness: 0.45, metalness: 0.6 }, // wrought iron
    sidewalk: { color: 0xd8ccb6, roughness: 0.9 }, // pale paving
    kerb: { color: 0xa69c8b, roughness: 0.85 },
    stone: { color: 0xe6dccb, roughness: 0.7 },
    lantern: { color: 0xfff1c4, emissive: 0xffc861, emissiveIntensity: 2.2, roughness: 0.3 },
    ramp: { color: 0xc27a3a, roughness: 0.85 }, // plywood ramp
  },

  decorate(group, bounds, materials, obstacles = []) {
    const rand = rng(1248);
    const owned = [];
    const kit = makeKit(owned);
    const add = kit.add;
    const pick = (arr) => arr[Math.floor(rand() * arr.length)];

    const centreZ = (o) => o.collider.getCenter(new THREE.Vector3()).z;
    const cps = obstacles.filter((o) => o.kind === 'checkpoint').sort((a, b) => a.order - b.order).map(centreZ);
    const z1 = cps[0] ?? -Infinity;
    const z2 = cps[1] ?? -Infinity;
    const section = (z) => (z > z1 ? 'fc' : z > z2 ? 'santa' : 'feria');

    const blocks = obstacles.filter((o) => o.kind === 'platform' && o.segment?.surface !== 'plaza');
    const bridges = obstacles.filter((o) => o.kind === 'bridge');
    const BASE = -30;
    const FLOOR = 3.3;
    const DEPTH = 12;

    // ---------------------------------------------------------------- buildings
    const facade = (side, face, street, z, w, floors, sec) => {
      const inward = -side;
      const h = floors * FLOOR + 1.0;
      const r = rand();
      const body = r < 0.58 ? C.white : r < 0.82 ? C.albero : r < 0.93 ? C.almagra : C.pink;
      const trim = body === C.white ? (rand() < 0.6 ? C.albero : C.almagra) : C.white;
      const cz = z - w / 2;
      add('box', 'matte', body, face + side * DEPTH / 2, (BASE + street + h) / 2, cz, DEPTH, h - BASE + street, w - 0.05);
      const fx = face + inward * 0.02;
      // Plinth, cornice and parapet.
      add('box', 'matte', trim, fx + inward * 0.03, street + 0.35, cz, 0.12, 0.7, w);
      add('box', 'matte', trim, fx + inward * 0.2, street + h - 0.35, cz, 0.45, 0.4, w);
      add('box', 'matte', body, fx - inward * 0.2, street + h + 0.3, cz, 0.3, 0.6, w);
      const cols = w > 7 ? 3 : 2;
      for (let f = 1; f < floors; f++) {
        const wy = street + f * FLOOR + 1.5;
        for (let k = 0; k < cols; k++) {
          const wz = cz - w / 2 + (k + 0.5) * (w / cols);
          add('box', 'matte', trim, fx, wy, wz, 0.06, 2.1, 1.45); // frame
          add('box', 'glossy', C.glass, fx + inward * 0.03, wy, wz, 0.06, 1.8, 1.05);
          if (rand() < 0.5) {
            for (const s of [-1, 1]) add('box', 'matte', C.shutter, fx + inward * 0.05, wy, wz + s * 0.8, 0.05, 1.8, 0.5);
          }
          // Balcony: stone slab + iron railing.
          add('box', 'matte', C.stone, face + inward * 0.4, wy - 0.95, wz, 0.8, 0.12, 1.7);
          add('box', 'glossy', C.iron, face + inward * 0.78, wy - 0.45, wz, 0.04, 0.9, 1.7);
          add('box', 'glossy', C.iron, face + inward * 0.78, wy - 0.02, wz, 0.07, 0.06, 1.75);
          for (const s of [-1, 1]) add('box', 'glossy', C.iron, face + inward * 0.4, wy - 0.45, wz + s * 0.84, 0.76, 0.9, 0.04);
          // Section hangings over the railing.
          const hx = face + inward * 0.82;
          if (sec === 'fc' && rand() < 0.55) {
            add('box', 'matte', C.red, hx, wy - 1.05, wz - 0.35, 0.03, 1.4, 0.7);
            add('box', 'matte', 0xffffff, hx, wy - 1.05, wz + 0.35, 0.03, 1.4, 0.7);
          } else if (sec === 'santa' && rand() < 0.7) {
            add('box', 'matte', C.purple, hx, wy - 0.9, wz, 0.03, 1.2, 1.6);
            add('box', 'glossy', C.gold, hx + inward * 0.01, wy - 1.45, wz, 0.03, 0.12, 1.6);
            add('box', 'glossy', C.gold, hx + inward * 0.01, wy - 0.85, wz, 0.03, 0.35, 0.35, Math.PI / 4);
          } else if (sec === 'feria' && rand() < 0.55) {
            const col = pick(MANTONES);
            add('box', 'matte', col, hx, wy - 0.95, wz, 0.03, 1.1, 1.5);
            add('pyramid', 'matte', col === 0xffffff ? C.red : 0xffffff, hx + inward * 0.02, wy - 0.95, wz, 0.5, 0.04, 0.5, 0, 0, Math.PI / 2);
          }
        }
      }
      // Ground floor: wooden door + window with an iron reja.
      const doorZ = cz + (w / 2 - 1.2) * (rand() < 0.5 ? 1 : -1);
      add('box', 'matte', trim, fx, street + 1.35, doorZ, 0.06, 2.9, 1.7);
      add('box', 'glossy', C.wood, fx + inward * 0.03, street + 1.25, doorZ, 0.06, 2.5, 1.3);
      const winZ = doorZ > cz ? cz - w / 4 : cz + w / 4;
      add('box', 'glossy', C.glass, fx + inward * 0.03, street + 1.7, winZ, 0.06, 1.6, 1.1);
      for (let b = -2; b <= 2; b++) add('box', 'glossy', C.iron, fx + inward * 0.2, street + 1.7, winZ + b * 0.25, 0.04, 1.8, 0.04);
      add('box', 'glossy', C.iron, fx + inward * 0.2, street + 2.62, winZ, 0.3, 0.06, 1.3);
      // Big club flag down the facade in the stadium stretch.
      if (sec === 'fc' && rand() < 0.35) {
        const fz = cz + (rand() - 0.5) * (w - 2);
        add('box', 'matte', C.red, fx + inward * 0.05, street + h - 3.2, fz - 0.4, 0.03, 4.2, 0.8);
        add('box', 'matte', 0xffffff, fx + inward * 0.05, street + h - 3.2, fz + 0.4, 0.03, 4.2, 0.8);
      }
      // Semana Santa candle stands along the facade.
      if (sec === 'santa') {
        for (const cz2 of [cz - w / 4, cz + w / 4]) {
          const x = face + inward * 0.55;
          add('cyl', 'glossy', C.gold, x, street + 0.8, cz2, 0.12, 1.6, 0.12);
          add('cyl', 'glossy', C.gold, x, street + 1.62, cz2, 0.4, 0.06, 0.4);
          add('cyl', 'matte', C.candle, x, street + 1.95, cz2, 0.12, 0.6, 0.12);
          add('sphere', 'glow', C.flame, x, street + 2.32, cz2, 0.09, 0.18, 0.09);
        }
      }
    };

    // Stadium: replaces the buildings on the right of the first block.
    // `s` is the outward side (+1 right, -1 left); every x offset grows away from the road.
    const stadium = (s, face, street, zTop, zBottom) => {
      const x0 = face + s * 5; // facade line, behind a small plaza
      const len = zTop - zBottom + 70;
      const zc = (zTop + zBottom) / 2 + 10;
      const H = 26;
      add('box', 'matte', C.stone, face + s * 2.5, street - 0.05, zc, 5, 0.3, len); // plaza
      add('box', 'matte', C.white, x0 + s * 40, (BASE + street + H) / 2, zc, 80, H - BASE + street, len);
      // Red fins and bands (club colours, no crest).
      for (let z = zc - len / 2 + 2; z < zc + len / 2; z += 4) {
        add('box', 'matte', C.red, x0 - s * 0.3, street + H / 2 + 1, z, 0.6, H - 4, 0.9);
      }
      add('box', 'matte', C.red, x0 - s * 0.4, street + H - 1.2, zc, 0.8, 2.4, len);
      add('box', 'matte', C.red, x0 - s * 0.4, street + 7.5, zc, 0.6, 0.9, len);
      // Roof canopy leaning out over the facade.
      add('box', 'glossy', 0xe9e9ea, x0 + s * 6, street + H + 1.2, zc, 16, 0.6, len + 4, 0, 0, s * 0.12);
      // Gates at street level.
      for (let z = zc - len / 2 + 10; z < zc + len / 2 - 6; z += 14) {
        add('box', 'matte', C.red, x0 - s * 0.2, street + 2.2, z, 0.4, 4.6, 4.2);
        add('box', 'glossy', C.iron, x0 - s * 0.45, street + 1.9, z, 0.2, 3.8, 3.4);
      }
      // Floodlight masts behind.
      for (const z of [zc - len / 2 + 12, zc + len / 2 - 12]) {
        add('box', 'glossy', C.iron, x0 + s * 45, (BASE + street + 52) / 2, z, 1.2, 52 - BASE + street, 1.2);
        add('box', 'glow', 0xfffbe8, x0 + s * 44.2, street + 52, z, 0.6, 3.5, 7);
      }
      // Red-and-white banner poles in the plaza.
      for (let z = zTop - 4; z > zBottom; z -= 9) {
        add('cyl', 'glossy', C.iron, face + s * 1.2, street + 3, z, 0.12, 6, 0.12);
        add('box', 'matte', C.red, face + s * 1.2, street + 4.6, z - 0.45, 0.04, 2.6, 0.9);
        add('box', 'matte', 0xffffff, face + s * 1.2, street + 4.6, z + 0.45, 0.04, 2.6, 0.9);
      }
      // Stadium name across the facade, facing the road.
      const name = textSign('RAMÓN SÁNCHEZ PIZJUÁN', { width: 30, height: 2.6, bg: '#d71920', fg: '#ffffff', border: '#ffffff' });
      name.position.set(x0 - s * 0.9, street + 15, (zTop + zBottom) / 2);
      name.rotation.y = -s * Math.PI / 2;
      group.add(name);
    };

    /**
     * Canvas text sign: a thin box whose front and back faces both read
     * correctly from their side. Its faces point along local ±Z.
     */
    const textSign = (text, { width, height, bg, fg, border, font = '"Segoe UI", Helvetica, Arial, sans-serif', italic = false }) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = Math.max(64, Math.round(1024 * (height / width)));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (border) {
        ctx.strokeStyle = border;
        ctx.lineWidth = Math.max(4, canvas.height * 0.06);
        ctx.strokeRect(ctx.lineWidth, ctx.lineWidth, canvas.width - ctx.lineWidth * 2, canvas.height - ctx.lineWidth * 2);
      }
      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      let size = Math.floor(canvas.height * 0.62);
      const setFont = () => (ctx.font = `${italic ? 'italic ' : ''}800 ${size}px ${font}`);
      setFont();
      while (ctx.measureText(text).width > canvas.width * 0.9 && size > 10) {
        size -= 2;
        setFont();
      }
      ctx.fillText(text, canvas.width / 2, canvas.height / 2 + size * 0.04);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      const face = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25, roughness: 0.6 });
      const edge = new THREE.MeshStandardMaterial({ color: bg, roughness: 0.6 });
      const geo = new THREE.BoxGeometry(width, height, 0.12);
      owned.push(tex, face, edge, geo);
      // BoxGeometry material order: +x, -x, +y, -y, +z, -z
      const m = new THREE.Mesh(geo, [edge, edge, edge, edge, face, face]);
      m.castShadow = true;
      return m;
    };

    // Feria entrance gate (portada) on the left of the road, just past the
    // Av. de la Buhaira checkpoint, opening onto a small fairground of casetas.
    const gateBlock = blocks.find((b) => z2 < b.collider.max.z && z2 > b.collider.min.z);
    const GATE_HALF = 12; // half its length along the street
    const gateZ = z2 - 18;
    const nearGate = (block, side, z0, z1) => block === gateBlock && side < 0 && z0 > gateZ - GATE_HALF - 5 && z1 < gateZ + GATE_HALF + 5;

    blocks.forEach((block, bi) => {
      const c = block.collider;
      const street = c.max.y;
      for (const side of [-1, 1]) {
        const face = side < 0 ? c.min.x : c.max.x;
        if (bi === 0 && side > 0) {
          stadium(side, face, street, c.max.z, c.min.z);
          continue;
        }
        let z = c.max.z;
        while (z > c.min.z + 1) {
          const w = Math.min(6 + rand() * 4, z - c.min.z);
          const floors = 3 + (rand() < 0.5 ? 1 : 0) + (rand() < 0.15 ? 1 : 0);
          if (!nearGate(block, side, z, z - w)) facade(side, face, street, z, w, floors, section(z - w / 2));
          z -= w;
        }
      }
      // Orange trees along both kerbs, in square tree pits.
      const road = block.roadWidth ?? 12.5;
      for (const side of [-1, 1]) {
        for (let z = c.max.z - 4 - (side > 0 ? 5 : 0); z > c.min.z + 2; z -= 10) {
          const x = side * (road / 2 + 0.75);
          add('box', 'matte', 0x6b5640, x, street + 0.19, z, 1.1, 0.02, 1.1);
          add('cyl', 'matte', C.trunk, x, street + 1.0, z, 0.22, 1.8, 0.22);
          add('sphere', 'matte', C.leaf, x, street + 2.55, z, 2.3, 2.0, 2.3);
          for (let k = 0; k < 7; k++) {
            const a = rand() * Math.PI * 2;
            const yy = (rand() - 0.3) * 0.9;
            add('sphere', 'matte', C.orange, x + Math.cos(a) * 1.08, street + 2.55 + yy, z + Math.sin(a) * 1.08, 0.2, 0.2, 0.2);
          }
        }
      }
    });

    // -------------------------------------------------------- across the street
    const spanHalf = (blocks[0]?.collider.max.x ?? 9.25) - (blocks[0]?.collider.getCenter(new THREE.Vector3()).x ?? 0);
    const bunting = (y, z, half) => {
      add('box', 'glossy', C.iron, 0, y, z, half * 2, 0.03, 0.03);
      let k = 0;
      for (let x = -half + 0.4; x < half; x += 0.75, k++) {
        add('pennant', 'matte', k % 2 ? C.red : 0xffffff, x, y - 0.33, z, 0.6, 0.65, 0.04);
      }
    };
    const lanterns = (y, z, half) => {
      add('box', 'glossy', C.iron, 0, y + 0.3, z, half * 2, 0.025, 0.025);
      for (let x = -half + 0.6; x < half; x += 1.1) {
        add('sphere', 'glow', pick(FERIA_LANTERNS), x, y, z, 0.42, 0.55, 0.42);
      }
    };
    for (const block of blocks) {
      const c = block.collider;
      const street = c.max.y;
      for (let z = c.max.z - 3; z > c.min.z + 1; z -= 2.5) {
        const sec = section(z);
        if (sec === 'fc' && Math.round((c.max.z - z) / 2.5) % 3 === 0) bunting(street + 7.4, z, spanHalf);
        if (sec === 'feria') lanterns(street + 6.6, z, spanHalf);
      }
    }
    for (const br of bridges) {
      const c = br.collider;
      const half = (c.max.x - c.min.x) / 2;
      for (let z = c.max.z - 2; z > c.min.z + 1; z -= 3) lanterns(br.surfaceY(z) + 6.2, z, half);
      // Railway under the bridge.
      const zc = (c.max.z + c.min.z) / 2;
      add('box', 'matte', 0x7c7064, bounds.center.x, BASE + 0.1, zc, 300, 0.2, 9);
      for (const off of [-2.6, -1.1, 1.1, 2.6]) add('box', 'glossy', 0x8a8f96, bounds.center.x, BASE + 0.3, zc + off, 300, 0.15, 0.1);
    }

    if (gateBlock) {
      const c = gateBlock.collider;
      const street = c.max.y;
      const face = c.min.x;
      const gx = face - 4; // gate line, behind a strip of albero
      const hz = GATE_HALF;
      // Albero ground: the strip by the sidewalk and the fairground behind the gate.
      add('box', 'matte', C.albero, face - 30, street - 0.05, gateZ, 60, 0.3, hz * 2 + 10);
      add('box', 'matte', C.albero, face - 30, (BASE + street) / 2 - 0.2, gateZ, 60, street - BASE, hz * 2 + 10);
      // Towers at each end and two inner pillars, striped red and white.
      for (const zz of [gateZ - hz, gateZ + hz]) {
        for (let k = 0; k < 6; k++) add('box', 'matte', k % 2 ? C.red : 0xffffff, gx, street + 1.25 + k * 2.5, zz, 2.4, 2.5, 2.4);
        add('pyramid', 'matte', C.albero, gx, street + 16.6, zz, 3.2, 3, 3.2, 0, Math.PI / 4, 0);
        for (let y = 0.5; y < 15; y += 0.8) for (const e of [-1, 1]) add('sphere', 'glow', 0xfff2b0, gx + 1.25, street + y, zz + e * 1.25, 0.22, 0.22, 0.22);
      }
      for (const zz of [gateZ - hz / 3, gateZ + hz / 3]) {
        for (let k = 0; k < 4; k++) add('box', 'matte', k % 2 ? 0xffffff : C.red, gx, street + 1.25 + k * 2.5, zz, 1.4, 2.5, 1.4);
        for (let y = 0.5; y < 10; y += 0.8) add('sphere', 'glow', 0xfff2b0, gx + 0.8, street + y, zz, 0.2, 0.2, 0.2);
      }
      // Lintel, cresting and the central pediment, all outlined in bulbs.
      add('box', 'matte', 0xffffff, gx, street + 11.2, gateZ, 1.6, 1.6, hz * 2);
      add('box', 'matte', C.albero, gx, street + 12.4, gateZ, 1.4, 0.8, hz * 2 - 2);
      add('box', 'matte', C.red, gx, street + 10.2, gateZ, 1.7, 0.4, hz * 2);
      add('pyramid', 'matte', 0xffffff, gx, street + 15.4, gateZ, 1.4, 5.2, 9, 0, Math.PI / 4, 0);
      add('sphere', 'glow', 0xffd23f, gx, street + 18.4, gateZ, 1.2, 1.2, 1.2);
      for (let z = gateZ - hz + 0.5; z < gateZ + hz; z += 0.7) {
        add('sphere', 'glow', 0xfff2b0, gx + 0.9, street + 10.0, z, 0.2, 0.2, 0.2);
        add('sphere', 'glow', 0xfff2b0, gx + 0.9, street + 12.0, z, 0.2, 0.2, 0.2);
      }
      for (let k = -6; k <= 6; k++) {
        add('sphere', 'glow', 0xfff2b0, gx + 0.8, street + 13 + (6 - Math.abs(k)) * 0.82, gateZ + k * 0.75, 0.22, 0.22, 0.22);
      }
      // Casetas behind the gate: striped tents in rows, with lanterns strung over the lanes.
      const stripes = [[C.red, 0xffffff], [0x2fbf63, 0xffffff]];
      for (let row = 0; row < 3; row++) {
        const x = gx - 9 - row * 10;
        for (const zz of [gateZ - hz + 3, gateZ - hz / 3 - 1, gateZ + hz / 3 + 1, gateZ + hz - 3]) {
          const [a, b2] = pick(stripes);
          add('box', 'matte', 0xffffff, x, street + 1.5, zz, 5, 3, 5);
          for (let k = 0; k < 5; k++) add('box', 'matte', k % 2 ? b2 : a, x - 2 + k, street + 3.4, zz, 1, 0.8, 5.2);
          add('pyramid', 'matte', a, x, street + 4.6, zz, 7.2, 1.6, 7.2, 0, Math.PI / 4, 0);
        }
        for (let z = gateZ - hz; z <= gateZ + hz; z += 2) add('sphere', 'glow', pick(FERIA_LANTERNS), x + 5, street + 5.2, z, 0.38, 0.5, 0.38);
      }
    }

    // Supporter banner on the left in the stadium stretch, facing the road.
    if (blocks[0]) {
      const c = blocks[0].collider;
      const viva = textSign('Viva el Sevilla FC', { width: 14, height: 2.4, bg: '#ffffff', fg: '#d71920', border: '#d71920' });
      viva.position.set(c.min.x + 1.0, c.max.y + 6.4, c.max.z - 30);
      viva.rotation.y = Math.PI / 2;
      group.add(viva);
    }
    // "Macarena, ¡guapa!" banner hung across the street in the Semana Santa stretch.
    const santaBlock = blocks.find((b) => b.collider.max.z > (z1 + z2) / 2 && b.collider.min.z < (z1 + z2) / 2);
    if (santaBlock && Number.isFinite(z2)) {
      const c = santaBlock.collider;
      const z = Math.min(c.max.z - 4, z1 - 28);
      const banner = textSign('Macarena, ¡guapa!', { width: 11, height: 1.8, bg: '#4b1f73', fg: '#f5d76e', border: '#d4a017', italic: true, font: 'Georgia, "Times New Roman", serif' });
      banner.position.set(0, c.max.y + 7.6, z);
      group.add(banner);
      for (const side of [-1, 1]) {
        add('box', 'glossy', C.iron, side * (5.5 + (spanHalf - 5.5) / 2), c.max.y + 8.45, z, spanHalf - 5.5, 0.03, 0.03);
      }
    }

    // ------------------------------------------------------- ground and skyline
    const ground = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: C.ground, roughness: 1 }));
    owned.push(ground.geometry, ground.material);
    ground.scale.set(600, 1, bounds.max.z - bounds.min.z + 600);
    ground.position.set(bounds.center.x, BASE - 0.5, bounds.center.z - 150);
    ground.receiveShadow = true;
    group.add(ground);

    const giraldaZ = bounds.min.z - 175;
    for (let i = 0; i < 70; i++) {
      const side = rand() < 0.5 ? -1 : 1;
      const x = bounds.center.x + side * (bounds.halfWidth + 28 + rand() * 110);
      const z = bounds.max.z + 40 - rand() * (bounds.max.z - giraldaZ + 120);
      const h = 18 + rand() * 30;
      const w = 10 + rand() * 18;
      add('box', 'matte', pick([C.white, C.white, C.cream, C.albero, C.pink]), x, BASE + h / 2, z, w, h, w * (0.7 + rand() * 0.6));
    }

    // The Giralda, straight ahead on the course line, with the cathedral beside it.
    const gx = bounds.center.x;
    const g = (geo, mat, hex, x, y, z, sx, sy, sz, ry = 0) => add(geo, mat, hex, gx + x, BASE + y, giraldaZ + z, sx, sy, sz, 0, ry, 0);
    g('box', 'matte', C.brick, 0, 32, 0, 14, 64, 14); // shaft
    for (const [fx, fz, rx, rz] of [[7.1, 0, 0.3, 8], [-7.1, 0, 0.3, 8], [0, 7.1, 8, 0.3], [0, -7.1, 8, 0.3]]) {
      g('box', 'matte', C.brickDark, fx, 50, fz, rx, 20, rz); // sebka lattice panels
      for (let y = 10; y < 40; y += 7) g('box', 'glossy', C.glass, fx * 1.01, y, fz * 1.01, fx ? 0.3 : 1.4, 2.6, fz ? 0.3 : 1.4);
      g('box', 'matte', C.cream, fx * 1.01, 63, fz * 1.01, fx ? 0.4 : 14.4, 1, fz ? 0.4 : 14.4);
    }
    g('box', 'matte', C.cream, 0, 69, 0, 12.4, 10, 12.4); // belfry
    for (const [fx, fz] of [[6.25, 0], [-6.25, 0], [0, 6.25], [0, -6.25]]) {
      for (const o of [-3.6, 0, 3.6]) g('box', 'glossy', C.glass, fx + (fz ? o : 0), 69, fz + (fx ? o : 0), fx ? 0.2 : 2, 5.5, fz ? 0.2 : 2);
    }
    for (let k = -2; k <= 2; k++) {
      for (const [fx, fz] of [[6.2, k * 2.7], [-6.2, k * 2.7], [k * 2.7, 6.2], [k * 2.7, -6.2]]) g('pyramid', 'matte', C.albero, fx, 74.8, fz, 1, 1.4, 1, Math.PI / 4);
    }
    g('box', 'matte', C.albero, 0, 78, 0, 9, 7, 9);
    g('box', 'matte', C.cream, 0, 84, 0, 6.6, 5, 6.6);
    g('box', 'matte', C.albero, 0, 88, 0, 4.6, 3.2, 4.6);
    g('sphere', 'glossy', C.cream, 0, 90.4, 0, 4, 3.4, 4);
    g('cyl', 'glossy', C.gold, 0, 93.2, 0, 0.3, 3, 0.3);
    g('box', 'glossy', C.gold, 0, 95.8, 0, 0.9, 2.4, 0.7); // the Giraldillo weathervane figure
    g('box', 'glossy', C.gold, 0.9, 96.2, 0, 1.4, 1.1, 0.08);
    // Cathedral: a long Gothic mass with pinnacles and a dome, to the left.
    g('box', 'matte', 0xd9c39a, -48, 20, -30, 70, 40, 80);
    g('box', 'matte', 0xcdb68b, -48, 46, -30, 18, 12, 60);
    g('sphere', 'matte', 0xcdb68b, -48, 52, -18, 12, 10, 12);
    for (let x = -80; x <= -16; x += 8) {
      for (const z of [10, -70]) g('cone', 'matte', 0xd9c39a, x, 44, z, 1.6, 8, 1.6);
    }

    kit.build(group); // instanced meshes are disposed by applyBiome's dispose()
    return owned;
  },
};
