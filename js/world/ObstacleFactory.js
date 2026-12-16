import * as THREE from 'three';
import { SEVILLA_BUILDERS, buildSwingLook, dressSweeper } from './obstacles/sevilla.js';

/**
 * ObstacleFactory
 * Builds obstacles from declarative phase segments. Every obstacle follows the
 * same contract so PhaseManager can update and collide them uniformly:
 *
 *   {
 *     kind:     segment type ('platform', 'ramp', ...)
 *     type:     'solid' | 'hazard' | 'checkpoint' | 'finish' | 'boost'
 *               (a hazard may be conditional, e.g. traffic_light is only deadly on red)
 *     mesh:     THREE.Object3D added to the scene
 *     collider: THREE.Box3 (refreshed every frame for moving obstacles)
 *     groundMeshes: meshes the biker's downward rays can land on
 *     blocksSides:  true if the collider should act as a wall
 *     delta:    THREE.Vector3 movement this frame (carried to a grounded biker)
 *     update(dt, elapsed)
 *     hitTest?(box) precise overlap test for odd shapes (e.g. rotating bars)
 *     dispose()
 *   }
 *
 * type 'zone' marks a surface patch (e.g. wax, sand) whose `effect` changes how
 * the bike handles while grounded on it (see PhaseManager.surfaceAt).
 *
 * Position conventions in segment data:
 *   - platform, lava, moving_platform: `pos` is the box centre.
 *   - ramp, spikes, sweeper, checkpoint, finish, boost, traffic_light: `pos` is the centre of
 *     the footprint, sitting on the surface (y = surface height).
 *
 * Builders receive (segment, materials, roadStyle). `roadStyle` comes from the
 * active biome (BIOMES[key].road) and lets a landscape dress road slabs, e.g.
 * sidewalks and one-way arrows for city streets, without touching phase data.
 *
 * Register new obstacle types by adding a builder to BUILDERS.
 */

const tmpVec = new THREE.Vector3();

/** Shared bookkeeping for geometries/materials an obstacle owns. */
export function makeBase(kind, type) {
  const owned = [];
  const obstacle = {
    kind,
    type,
    mesh: new THREE.Group(),
    collider: new THREE.Box3(),
    groundMeshes: [],
    blocksSides: false,
    delta: new THREE.Vector3(),
    update() {},
    own(resource) {
      owned.push(resource);
      return resource;
    },
    dispose() {
      for (const r of owned) r.dispose();
      owned.length = 0;
    },
  };
  obstacle.mesh.name = kind;
  return obstacle;
}

export function shadow(mesh, cast = true, receive = true) {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

export function addGround(obstacle, mesh) {
  mesh.userData.obstacle = obstacle;
  obstacle.groundMeshes.push(mesh);
}

/**
 * Box with contrasting trim strips along its top side edges.
 * `style` (from the biome) can add raised sidewalks outside the road width and
 * swap the dashed centre line for one-way arrows. The road itself keeps the
 * segment's `size`, so phase data never changes width per biome.
 */
function buildSlab(obstacle, size, materials, style = null) {
  const [w, h, d] = size;
  const body = shadow(new THREE.Mesh(obstacle.own(new THREE.BoxGeometry(w, h, d)), materials.platform));
  obstacle.mesh.add(body);
  addGround(obstacle, body);

  const trimGeo = obstacle.own(new THREE.BoxGeometry(0.25, 0.12, d));
  const edgeInset = style?.sidewalk ? 0.45 : 0.125;
  for (const side of [-1, 1]) {
    const trim = shadow(new THREE.Mesh(trimGeo, materials.trim), false, true);
    trim.position.set(side * (w / 2 - edgeInset), h / 2 + (style?.sidewalk ? 0.005 : 0.06), 0);
    if (style?.sidewalk) trim.scale.y = 0.15; // painted edge line, not a kerb
    obstacle.mesh.add(trim);
  }

  if (style?.centerLine === 'oneway') {
    // One-way street: no centre line, white arrows pointing down the course (-Z).
    const arrow = new THREE.Shape();
    arrow.moveTo(0, 1.6);
    arrow.lineTo(0.9, 0.5);
    arrow.lineTo(0.3, 0.5);
    arrow.lineTo(0.3, -1.4);
    arrow.lineTo(-0.3, -1.4);
    arrow.lineTo(-0.3, 0.5);
    arrow.lineTo(-0.9, 0.5);
    arrow.closePath();
    const arrowGeo = obstacle.own(new THREE.ShapeGeometry(arrow));
    for (let z = d / 2 - 6; z > -d / 2 + 3; z -= 16) {
      const a = new THREE.Mesh(arrowGeo, materials.trim);
      a.rotation.x = -Math.PI / 2;
      a.position.set(0, h / 2 + 0.01, z);
      obstacle.mesh.add(a);
    }
  } else {
    // Dashed centre line for a sense of speed.
    const dashGeo = obstacle.own(new THREE.BoxGeometry(0.18, 0.02, 1.2));
    for (let z = -d / 2 + 1.5; z < d / 2 - 1; z += 3) {
      const dash = new THREE.Mesh(dashGeo, materials.trim);
      dash.position.set(0, h / 2 + 0.01, z);
      obstacle.mesh.add(dash);
    }
  }

  if (style?.sidewalk) {
    // Raised pavement on both sides, outside the road width. It is rideable
    // (kerb height is well under the biker's step-up) and counts as ground.
    const sw = style.sidewalk;
    const kerb = style.kerb ?? 0.18;
    const walkMat = materials.sidewalk ?? materials.platform;
    const walkGeo = obstacle.own(new THREE.BoxGeometry(sw, h + kerb, d));
    const kerbGeo = obstacle.own(new THREE.BoxGeometry(0.22, h + kerb + 0.01, d));
    const seamGeo = obstacle.own(new THREE.BoxGeometry(sw - 0.3, 0.015, 0.06));
    for (const side of [-1, 1]) {
      const walk = shadow(new THREE.Mesh(walkGeo, walkMat), false, true);
      walk.position.set(side * (w / 2 + sw / 2), kerb / 2, 0);
      obstacle.mesh.add(walk);
      addGround(obstacle, walk);
      const k = shadow(new THREE.Mesh(kerbGeo, materials.kerb ?? materials.trim), false, true);
      k.position.set(side * (w / 2 + 0.11), kerb / 2, 0);
      obstacle.mesh.add(k);
      // Paving-slab seams.
      for (let z = -d / 2 + 1.5; z < d / 2; z += 1.5) {
        const seam = new THREE.Mesh(seamGeo, materials.metal);
        seam.position.set(side * (w / 2 + sw / 2 + 0.1), h / 2 + kerb + 0.008, z);
        obstacle.mesh.add(seam);
      }
    }
  }
  return body;
}

/**
 * Stone plaza slab (e.g. a museum terrace): pale paving with a grid of joints,
 * no road markings or sidewalks. Chosen per segment with `surface: 'plaza'`.
 */
function buildPlaza(obstacle, size, materials) {
  const [w, h, d] = size;
  const body = shadow(new THREE.Mesh(obstacle.own(new THREE.BoxGeometry(w, h, d)), materials.stone ?? materials.platform));
  obstacle.mesh.add(body);
  addGround(obstacle, body);
  const joint = materials.kerb ?? materials.metal;
  const alongGeo = obstacle.own(new THREE.BoxGeometry(0.05, 0.012, d));
  for (let x = -w / 2 + 3; x < w / 2 - 0.5; x += 3) {
    const j = new THREE.Mesh(alongGeo, joint);
    j.position.set(x, h / 2 + 0.006, 0);
    obstacle.mesh.add(j);
  }
  const acrossGeo = obstacle.own(new THREE.BoxGeometry(w, 0.012, 0.05));
  for (let z = -d / 2 + 3; z < d / 2 - 0.5; z += 3) {
    const j = new THREE.Mesh(acrossGeo, joint);
    j.position.set(0, h / 2 + 0.006, z);
    obstacle.mesh.add(j);
  }
  return body;
}

/**
 * Canvas-texture sign (e.g. a street-name blade). Returns a mesh whose front
 * and back faces show the text; both read correctly from their side.
 */
export function buildSign(obstacle, text, { width = 4.2, height = 0.9, bg = '#0b6b3a', fg = '#ffffff', border = '#ffffff' } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = Math.round(512 * (height / width));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = border;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = Math.floor(canvas.height * 0.62);
  ctx.font = `800 ${size}px "Segoe UI", Helvetica, Arial, sans-serif`;
  while (ctx.measureText(text).width > canvas.width - 50 && size > 10) {
    size -= 2;
    ctx.font = `800 ${size}px "Segoe UI", Helvetica, Arial, sans-serif`;
  }
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + size * 0.04);
  const tex = obstacle.own(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const face = obstacle.own(new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25, roughness: 0.5 }));
  const edge = obstacle.own(new THREE.MeshStandardMaterial({ color: bg, roughness: 0.5 }));
  // BoxGeometry material order: +x, -x, +y, -y, +z, -z
  const sign = new THREE.Mesh(obstacle.own(new THREE.BoxGeometry(width, height, 0.08)), [edge, edge, edge, edge, face, face]);
  sign.castShadow = true;
  return sign;
}

// ---------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------

const BUILDERS = {
  // Sevilla pieces (js/world/obstacles/sevilla.js): rolling_balls, fan_barriers,
  // wax, sand, chairs, bollards, carriage, bridge.
  ...SEVILLA_BUILDERS,

  /** 1. Static box / road segment. */
  platform(seg, materials, style) {
    const o = makeBase('platform', 'solid');
    o.blocksSides = true;
    if (seg.surface === 'plaza') buildPlaza(o, seg.size, materials);
    else buildSlab(o, seg.size, materials, style);
    o.mesh.position.set(...seg.pos);
    if (seg.rotationY) o.mesh.rotation.y = seg.rotationY;
    o.mesh.updateMatrixWorld(true);
    // Road plus any sidewalks: the whole slab acts as one wall when hit from the side.
    o.collider.makeEmpty();
    for (const g of o.groundMeshes) o.collider.expandByObject(g);
    o.roadWidth = seg.size[0];
    return o;
  },

  /**
   * 2. Wedge ramp rising toward -Z (the direction of travel).
   * size: [width, rise, depth]; if `angle` (radians) is given the rise is
   * derived from it: rise = depth * tan(angle).
   */
  ramp(seg, materials) {
    const o = makeBase('ramp', 'solid');
    const [w, sizeRise, d] = seg.size;
    const h = seg.angle != null ? d * Math.tan(seg.angle) : sizeRise;
    const hw = w / 2;
    const hd = d / 2;
    // Vertices: A,B at the low edge (+z), C,D bottom far edge, E,F top far edge.
    const A = [-hw, 0, hd], B = [hw, 0, hd], C = [-hw, 0, -hd], D = [hw, 0, -hd];
    const E = [-hw, h, -hd], F = [hw, h, -hd];
    const tris = [A, B, F, A, F, E, C, E, F, C, F, D, A, C, D, A, D, B, A, E, C, B, D, F];
    const geo = o.own(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
    geo.computeVertexNormals();
    const body = shadow(new THREE.Mesh(geo, materials.ramp ?? materials.trim));
    o.mesh.add(body);
    addGround(o, body);

    // Chevron stripes on the slope.
    const stripeGeo = o.own(new THREE.BoxGeometry(w * 0.6, 0.03, 0.35));
    const slopeAngle = Math.atan2(h, d);
    for (let i = 1; i < 4; i++) {
      const t = i / 4;
      const stripe = new THREE.Mesh(stripeGeo, materials.platform);
      stripe.position.set(0, t * h + 0.02, hd - t * d);
      stripe.rotation.x = slopeAngle;
      o.mesh.add(stripe);
    }

    o.mesh.position.set(...seg.pos);
    if (seg.rotationY) o.mesh.rotation.y = seg.rotationY;
    o.mesh.updateMatrixWorld(true);
    o.collider.setFromObject(body);
    return o;
  },

  /** 3. Glowing lava pool. Touching it is an instant wipeout. */
  lava(seg, materials) {
    const o = makeBase('lava', 'hazard');
    const [w, h, d] = seg.size;
    const mat = o.own(materials.hazard.clone());
    const body = new THREE.Mesh(o.own(new THREE.BoxGeometry(w, h, d)), mat);
    body.receiveShadow = true;
    o.mesh.add(body);
    o.mesh.position.set(...seg.pos);
    o.mesh.updateMatrixWorld(true);
    o.collider.setFromObject(body);
    o.collider.max.y += 0.15; // touching the surface counts
    const baseY = seg.pos[1];
    const phase = seg.pos[2] * 0.1;
    o.update = (dt, t) => {
      mat.emissiveIntensity = 1.3 + Math.sin(t * 3 + phase) * 0.4;
      o.mesh.position.y = baseY + Math.sin(t * 1.5 + phase) * 0.08;
    };
    return o;
  },

  /** 4. Field of cones on a base plate. size: [width, spikeHeight, depth] */
  spikes(seg, materials) {
    const o = makeBase('spikes', 'hazard');
    const [w, sh, d] = seg.size;
    const plate = shadow(new THREE.Mesh(o.own(new THREE.BoxGeometry(w, 0.1, d)), materials.metal));
    plate.position.y = 0.05;
    o.mesh.add(plate);

    const spacing = 0.55;
    const nx = Math.max(1, Math.floor(w / spacing));
    const nz = Math.max(1, Math.floor(d / spacing));
    const coneGeo = o.own(new THREE.ConeGeometry(0.2, sh, 6));
    const spikeMat = o.own(new THREE.MeshStandardMaterial({ color: 0xd8dde8, metalness: 0.8, roughness: 0.25 }));
    const cones = new THREE.InstancedMesh(coneGeo, spikeMat, nx * nz);
    cones.castShadow = true;
    const m = new THREE.Matrix4();
    let i = 0;
    for (let ix = 0; ix < nx; ix++) {
      for (let iz = 0; iz < nz; iz++) {
        const x = -w / 2 + (ix + 0.5) * (w / nx);
        const z = -d / 2 + (iz + 0.5) * (d / nz);
        m.makeTranslation(x, 0.1 + sh / 2, z);
        cones.setMatrixAt(i++, m);
      }
    }
    o.mesh.add(cones);

    // Hazard stripes around the plate edge for readability.
    const edgeGeo = o.own(new THREE.BoxGeometry(w + 0.2, 0.12, 0.15));
    for (const side of [-1, 1]) {
      const edge = new THREE.Mesh(edgeGeo, materials.hazard);
      edge.position.set(0, 0.06, side * (d / 2 + 0.05));
      o.mesh.add(edge);
    }

    o.mesh.position.set(...seg.pos);
    o.mesh.updateMatrixWorld(true);
    // Slightly forgiving hitbox: inset from the visual edges.
    const [px, py, pz] = seg.pos;
    o.collider.set(
      new THREE.Vector3(px - w / 2 + 0.15, py, pz - d / 2 + 0.15),
      new THREE.Vector3(px + w / 2 - 0.15, py + sh * 0.85, pz + d / 2 - 0.15),
    );
    return o;
  },

  /**
   * 5. Platform oscillating between `start` and `end` (box centres) using
   * sin(elapsed * speed + phase). Its per-frame `delta` is carried to a
   * grounded biker by Biker.update().
   */
  moving_platform(seg, materials) {
    const o = makeBase('moving_platform', 'solid');
    o.blocksSides = true;
    const body = buildSlab(o, seg.size, materials);
    body.material = materials.prop;
    const start = new THREE.Vector3(...(seg.start ?? seg.pos));
    const end = new THREE.Vector3(...(seg.end ?? seg.pos));
    const speed = seg.speed ?? 1;
    const phase = seg.phase ?? 0;

    // Glowing arrows on the sides hint at the direction of motion.
    const ledGeo = o.own(new THREE.BoxGeometry(seg.size[0] + 0.05, 0.12, seg.size[2] + 0.05));
    const led = new THREE.Mesh(ledGeo, materials.accent);
    led.position.y = -seg.size[1] / 2 + 0.1;
    o.mesh.add(led);

    // Everything built so far rides on `mover`; o.mesh itself stays put so a
    // look can add static scenery (e.g. the swing ride's frame).
    const mover = new THREE.Group();
    mover.add(...o.mesh.children);
    o.mesh.add(mover);
    if (seg.look === 'swing') buildSwingLook(o, mover, seg, start, end, materials);

    const prev = new THREE.Vector3();
    const place = (t) => {
      const k = (Math.sin(t * speed + phase) + 1) / 2;
      mover.position.lerpVectors(start, end, k);
    };
    place(0);
    o.mesh.updateMatrixWorld(true);
    o.collider.setFromObject(body);

    o.update = (dt, t) => {
      prev.copy(mover.position);
      place(t);
      o.delta.subVectors(mover.position, prev);
      o.mesh.updateMatrixWorld(true);
      o.collider.setFromObject(body);
    };
    o.reset = () => {
      place(0);
      o.delta.set(0, 0, 0);
      o.mesh.updateMatrixWorld(true);
      o.collider.setFromObject(body);
    };
    return o;
  },

  /**
   * 6. Rotating hazard bar around a central post.
   * length: bar length, height: bar height above the surface, speed: rad/s.
   */
  sweeper(seg, materials) {
    const o = makeBase('sweeper', 'hazard');
    const length = seg.length ?? 7;
    const barY = seg.height ?? 0.7;
    const speed = seg.speed ?? 1.5;
    const thick = 0.35;

    const post = shadow(new THREE.Mesh(o.own(new THREE.CylinderGeometry(0.35, 0.45, barY + 0.4, 12)), materials.metal));
    post.position.y = (barY + 0.4) / 2;
    o.mesh.add(post);

    const rotor = new THREE.Group();
    rotor.position.y = barY;
    const bar = shadow(new THREE.Mesh(o.own(new THREE.BoxGeometry(length, thick, thick)), materials.hazard));
    rotor.add(bar);
    // Optional themed looks (Sevilla): 'turnstile' (stadium gate arm) or 'ride' (fair ride arm).
    // The hit shape stays the same bar, so tuning carries over between looks.
    if (seg.look) dressSweeper(o, seg.look, rotor, bar, post, length, barY, materials);
    else {
      const capGeo = o.own(new THREE.SphereGeometry(0.3, 12, 8));
      for (const side of [-1, 1]) {
        const cap = shadow(new THREE.Mesh(capGeo, materials.trim));
        cap.position.x = side * length / 2;
        rotor.add(cap);
      }
    }
    o.mesh.add(rotor);
    o.mesh.position.set(...seg.pos);
    o.mesh.updateMatrixWorld(true);

    const [px, py, pz] = seg.pos;
    o.collider.set(
      new THREE.Vector3(px - length / 2, py, pz - length / 2),
      new THREE.Vector3(px + length / 2, py + barY + thick / 2, pz + length / 2),
    );
    o.update = (dt, t) => {
      rotor.rotation.y = t * speed + (seg.phase ?? 0);
    };
    /** Precise test in the rotor's local frame instead of the loose AABB. */
    o.hitTest = (box) => {
      if (!o.collider.intersectsBox(box)) return false;
      const center = box.getCenter(tmpVec);
      const r = Math.min(box.max.x - box.min.x, box.max.z - box.min.z) / 2;
      // Post
      const dxp = center.x - px;
      const dzp = center.z - pz;
      if (Math.hypot(dxp, dzp) < 0.4 + r && box.min.y < py + barY + 0.4) return true;
      // Bar: vertical overlap first
      if (box.min.y > py + barY + thick / 2 || box.max.y < py + barY - thick / 2) return false;
      const a = -rotor.rotation.y;
      const lx = dxp * Math.cos(a) + dzp * Math.sin(a);
      const lz = -dxp * Math.sin(a) + dzp * Math.cos(a);
      return Math.abs(lx) < length / 2 + r * 0.6 && Math.abs(lz) < thick / 2 + r * 0.6;
    };
    return o;
  },

  /** 7. Glowing arch + pad. Crossing it saves progress. */
  checkpoint(seg, materials) {
    const o = makeBase('checkpoint', 'checkpoint');
    const width = seg.width ?? 6;
    const mat = o.own(materials.accent.clone());
    const padMat = o.own(materials.accent.clone());
    padMat.transparent = true;
    padMat.opacity = 0.55;

    const arch = shadow(new THREE.Mesh(o.own(new THREE.TorusGeometry(width / 2, 0.18, 10, 32, Math.PI)), mat), true, false);
    o.mesh.add(arch);
    const pad = new THREE.Mesh(o.own(new THREE.BoxGeometry(width, 0.05, 2.5)), padMat);
    pad.position.y = 0.03;
    o.mesh.add(pad);
    // Either a spinning flag, or (with `sign: 'Name'`) a street-name sign on top of the arch.
    let flag = null;
    if (seg.sign) {
      const post = shadow(new THREE.Mesh(o.own(new THREE.CylinderGeometry(0.07, 0.07, 0.7, 8)), materials.metal));
      post.position.set(0, width / 2 + 0.35, 0);
      o.mesh.add(post);
      const sign = buildSign(o, seg.sign, seg.signStyle);
      sign.position.set(0, width / 2 + 0.7 + (seg.signStyle?.height ?? 0.9) / 2, 0);
      o.mesh.add(sign);
      o.signText = seg.sign;
    } else {
      flag = new THREE.Mesh(o.own(new THREE.BoxGeometry(0.9, 0.5, 0.05)), mat);
      flag.position.set(0, width / 2 + 0.6, 0);
      o.mesh.add(flag);
    }

    o.mesh.position.set(...seg.pos);
    o.mesh.updateMatrixWorld(true);
    const [px, py, pz] = seg.pos;
    o.collider.set(new THREE.Vector3(px - width / 2, py - 0.5, pz - 1.25), new THREE.Vector3(px + width / 2, py + width / 2, pz + 1.25));

    o.order = seg.order ?? 1;
    o.heading = seg.heading ?? 0;
    o.respawnPoint = { x: px, y: py + 0.2, z: pz };
    o.activated = false;
    o.activate = () => {
      if (o.activated) return;
      o.activated = true;
      for (const m of [mat, padMat]) {
        m.color.set(0x52ff7a);
        m.emissive.set(0x2bff5c);
      }
    };
    o.reset = () => {
      o.activated = false;
      for (const m of [mat, padMat]) {
        m.color.copy(materials.accent.color);
        m.emissive.copy(materials.accent.emissive);
      }
    };
    o.update = (dt, t) => {
      if (flag) flag.rotation.y = t * 2;
      mat.emissiveIntensity = (o.activated ? 1.0 : 1.2) + Math.sin(t * 4) * 0.3;
    };
    return o;
  },

  /** 8. Checkered goal gate. Crossing it completes the phase. */
  finish(seg, materials) {
    const o = makeBase('finish', 'finish');
    const width = seg.width ?? 8;
    const height = 5;

    // Procedural checkerboard (no external textures).
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const cell = 32;
    for (let y = 0; y < 2; y++) {
      for (let x = 0; x < 8; x++) {
        ctx.fillStyle = (x + y) % 2 ? '#111' : '#fff';
        ctx.fillRect(x * cell, y * cell, cell, cell);
      }
    }
    const tex = o.own(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    const bannerMat = o.own(new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35 }));

    const pillarGeo = o.own(new THREE.BoxGeometry(0.5, height, 0.5));
    for (const side of [-1, 1]) {
      const p = shadow(new THREE.Mesh(pillarGeo, materials.metal));
      p.position.set(side * (width / 2), height / 2, 0);
      o.mesh.add(p);
    }
    const banner = shadow(new THREE.Mesh(o.own(new THREE.BoxGeometry(width + 0.5, 1.2, 0.3)), bannerMat));
    banner.position.y = height;
    o.mesh.add(banner);

    const floorTex = o.own(tex.clone());
    floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(1, 1);
    floorTex.needsUpdate = true;
    const floorMat = o.own(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.6 }));
    const floor = new THREE.Mesh(o.own(new THREE.BoxGeometry(width, 0.04, 2)), floorMat);
    floor.position.y = 0.02;
    floor.receiveShadow = true;
    o.mesh.add(floor);

    const glowMat = o.own(materials.trim.clone());
    glowMat.emissive = new THREE.Color(0xffb400);
    glowMat.emissiveIntensity = 1.5;
    const orbGeo = o.own(new THREE.SphereGeometry(0.4, 16, 12));
    const orbs = [];
    for (const side of [-1, 1]) {
      const orb = new THREE.Mesh(orbGeo, glowMat);
      orb.position.set(side * (width / 2), height + 0.9, 0);
      o.mesh.add(orb);
      orbs.push(orb);
    }

    o.mesh.position.set(...seg.pos);
    o.mesh.updateMatrixWorld(true);
    const [px, py, pz] = seg.pos;
    o.collider.set(new THREE.Vector3(px - width / 2, py - 0.5, pz - 1), new THREE.Vector3(px + width / 2, py + height, pz + 1));
    o.update = (dt, t) => {
      orbs.forEach((orb, i) => (orb.position.y = height + 0.9 + Math.sin(t * 3 + i * Math.PI) * 0.2));
    };
    return o;
  },

  /**
   * Traffic light gantry over the road. Cycles green -> yellow -> red on a
   * fixed timer (driven by the phase clock, so it restarts with the phase).
   * On red a glowing barrier fills the stop line: touching it is a wipeout.
   * Yellow flashes the barrier as a warning but is still safe.
   *
   * pos: centre of the stop line on the road surface.
   * width: span to block (road + sidewalks), height: barrier height.
   * cycle: [green, yellow, red] seconds. offset: seconds into the cycle at t=0.
   */
  traffic_light(seg, materials) {
    const o = makeBase('traffic_light', 'hazard');
    const width = seg.width ?? 10;
    const height = seg.height ?? 4;
    const [green, yellow, red] = seg.cycle ?? [3, 1, 2.5];
    const period = green + yellow + red;
    const offset = seg.offset ?? 0;
    const poleH = height + 2;

    const darkMat = o.own(new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.6, metalness: 0.4 }));
    const housingMat = o.own(new THREE.MeshStandardMaterial({ color: 0x2b2a20, roughness: 0.5, metalness: 0.3 }));

    // Poles just outside the blocked span, joined by a mast arm.
    const poleGeo = o.own(new THREE.CylinderGeometry(0.16, 0.2, poleH, 10));
    for (const side of [-1, 1]) {
      const pole = shadow(new THREE.Mesh(poleGeo, darkMat));
      pole.position.set(side * (width / 2 + 0.35), poleH / 2, 0);
      o.mesh.add(pole);
    }
    const arm = shadow(new THREE.Mesh(o.own(new THREE.BoxGeometry(width + 0.9, 0.22, 0.22)), darkMat));
    arm.position.y = poleH - 0.2;
    o.mesh.add(arm);

    // Signal heads hanging from the arm, facing the approaching rider (+Z).
    const lensGeo = o.own(new THREE.CircleGeometry(0.2, 16));
    const visorGeo = o.own(new THREE.CylinderGeometry(0.24, 0.24, 0.22, 12, 1, true, Math.PI / 2, Math.PI));
    const lampDefs = [
      { key: 'red', color: 0xff2a1a, y: 0.48 },
      { key: 'yellow', color: 0xffb300, y: 0 },
      { key: 'green', color: 0x22ff6a, y: -0.48 },
    ];
    const lamps = { red: [], yellow: [], green: [] };
    const lampMats = {};
    for (const def of lampDefs) {
      lampMats[def.key] = o.own(new THREE.MeshStandardMaterial({ color: 0x222222, emissive: def.color, emissiveIntensity: 0 }));
    }
    const headXs = width > 9 ? [-width / 4, width / 4] : [0];
    const headGeo = o.own(new THREE.BoxGeometry(0.6, 1.5, 0.45));
    for (const hx of headXs) {
      const head = new THREE.Group();
      head.position.set(hx, poleH - 1.15, 0);
      const box = shadow(new THREE.Mesh(headGeo, housingMat));
      head.add(box);
      for (const def of lampDefs) {
        const lens = new THREE.Mesh(lensGeo, lampMats[def.key]);
        lens.position.set(0, def.y, 0.231);
        head.add(lens);
        const visor = new THREE.Mesh(visorGeo, darkMat);
        visor.rotation.x = Math.PI / 2;
        visor.position.set(0, def.y + 0.02, 0.34);
        head.add(visor);
        lamps[def.key].push(lens);
      }
      o.mesh.add(head);
    }

    // Stop line painted across the road.
    const stopLine = new THREE.Mesh(o.own(new THREE.BoxGeometry(width, 0.02, 0.5)), materials.trim);
    stopLine.position.set(0, 0.012, 0.45);
    o.mesh.add(stopLine);

    // Barrier: translucent glowing curtain + horizontal beams.
    const curtainMat = o.own(new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    const curtain = new THREE.Mesh(o.own(new THREE.PlaneGeometry(width, height)), curtainMat);
    curtain.position.y = height / 2;
    o.mesh.add(curtain);
    const beamMat = o.own(new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xff2010, emissiveIntensity: 2.2, transparent: true, opacity: 1 }));
    const beamGeo = o.own(new THREE.BoxGeometry(width, 0.07, 0.07));
    const beams = [];
    for (let y = 0.35; y < height; y += 0.6) {
      const b = new THREE.Mesh(beamGeo, beamMat);
      b.position.y = y;
      o.mesh.add(b);
      beams.push(b);
    }

    o.mesh.position.set(...seg.pos);
    o.mesh.updateMatrixWorld(true);
    const [px, py, pz] = seg.pos;
    o.collider.set(new THREE.Vector3(px - width / 2, py - 0.5, pz - 0.35), new THREE.Vector3(px + width / 2, py + height, pz + 0.35));

    o.light = 'green';
    o.stateAt = (t) => {
      const c = (((t + offset) % period) + period) % period;
      if (c < green) return { light: 'green', left: green - c };
      if (c < green + yellow) return { light: 'yellow', left: green + yellow - c };
      return { light: 'red', left: period - c };
    };
    const apply = (t) => {
      const { light } = o.stateAt(t);
      o.light = light;
      for (const key of Object.keys(lampMats)) lampMats[key].emissiveIntensity = key === light ? 3.2 : 0;
      const blink = light === 'yellow' && Math.sin(t * 22) > 0;
      const on = light === 'red';
      for (const b of beams) b.visible = on || blink;
      beamMat.opacity = on ? 1 : 0.35;
      curtainMat.opacity = on ? 0.18 + Math.sin(t * 9) * 0.04 : 0;
      curtain.visible = on;
    };
    apply(0);
    o.update = (dt, t) => apply(t);
    o.reset = () => apply(0);
    /** Only deadly while red. */
    o.hitTest = (box) => o.light === 'red' && o.collider.intersectsBox(box);
    return o;
  },

  /** Bonus: speed boost pad (uses the contract's 'boost' type). */
  boost(seg, materials) {
    const o = makeBase('boost', 'boost');
    const [w, , d] = seg.size ?? [3, 0.1, 3];
    const mat = o.own(materials.boost.clone());
    const pad = new THREE.Mesh(o.own(new THREE.BoxGeometry(w, 0.06, d)), mat);
    pad.position.y = 0.03;
    pad.receiveShadow = true;
    o.mesh.add(pad);
    // Chevrons pointing in the travel direction (-Z).
    const shape = new THREE.Shape();
    shape.moveTo(-0.6, 0);
    shape.lineTo(0, 0.6);
    shape.lineTo(0.6, 0);
    shape.lineTo(0.6, -0.25);
    shape.lineTo(0, 0.35);
    shape.lineTo(-0.6, -0.25);
    shape.closePath();
    const chevGeo = o.own(new THREE.ShapeGeometry(shape));
    const chevMat = o.own(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }));
    const chevrons = [];
    for (let i = 0; i < 3; i++) {
      const c = new THREE.Mesh(chevGeo, chevMat);
      c.rotation.x = -Math.PI / 2;
      c.scale.setScalar(Math.min(w, d) / 2.2);
      c.position.set(0, 0.07, d / 2 - (i + 0.7) * (d / 3));
      o.mesh.add(c);
      chevrons.push(c);
    }
    o.mesh.position.set(...seg.pos);
    if (seg.rotationY) o.mesh.rotation.y = seg.rotationY;
    o.mesh.updateMatrixWorld(true);
    const [px, py, pz] = seg.pos;
    o.collider.set(new THREE.Vector3(px - w / 2, py - 0.3, pz - d / 2), new THREE.Vector3(px + w / 2, py + 1.2, pz + d / 2));
    o.boostSpeed = seg.boostSpeed ?? 32;
    o.update = (dt, t) => {
      mat.emissiveIntensity = 1.2 + Math.sin(t * 8) * 0.4;
      chevMat.opacity = 0.55 + 0.4 * Math.abs(Math.sin(t * 4));
    };
    return o;
  },

  /**
   * Grand flight of stone steps climbing toward -Z (e.g. the Philadelphia
   * Museum of Art steps). Rideable: the visible steps sit under an invisible
   * ground surface laid through the step noses, with flat landings between
   * flights, so the bike climbs smoothly instead of bouncing on every riser.
   *
   * pos: centre of the bottom step's front edge, on the street surface.
   * width, flights, steps (per flight), tread, riser, landing: metres / counts.
   * The top of the last step is `flights * steps * riser` above pos.y, at
   * z = pos.z - (flights * steps * tread + (flights - 1) * landing).
   */
  grand_stairs(seg, materials) {
    const o = makeBase('grand_stairs', 'solid');
    const W = seg.width ?? 16;
    const flights = seg.flights ?? 3;
    const steps = seg.steps ?? 10;
    const tread = seg.tread ?? 0.7;
    const riser = seg.riser ?? 0.3;
    const landing = seg.landing ?? 2.4;
    const foundation = seg.foundation ?? 3; // how far the stone mass reaches below the street
    const stone = materials.stone ?? materials.platform;
    const unit = o.own(new THREE.BoxGeometry(1, 1, 1));
    const dummy = new THREE.Object3D();
    const stepMats = [];
    const noseMats = [];
    const box = (list, x, y, z, sx, sy, sz, rx = 0) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(rx, 0, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      list.push(dummy.matrix.clone());
    };

    // Invisible ride surface: a thin slab whose top runs from (z0, y0) to (z1, y1).
    const ground = (z0, y0, z1, y1) => {
      const len = Math.hypot(z1 - z0, y1 - y0);
      const a = Math.atan2(y1 - y0, z0 - z1); // rises toward -Z
      const m = new THREE.Mesh(unit, stone);
      m.visible = false;
      m.scale.set(W, 0.1, len);
      m.rotation.x = a;
      m.position.set(0, (y0 + y1) / 2 - 0.05 * Math.cos(a), (z0 + z1) / 2 - 0.05 * Math.sin(a));
      o.mesh.add(m);
      addGround(o, m);
    };

    const cheekGeo = o.own(new THREE.BoxGeometry(1, 1, 1));
    const lampGeo = o.own(new THREE.SphereGeometry(0.32, 12, 10));
    const lampMat = materials.lantern ?? materials.accent;
    const cheekMat = materials.kerb ?? stone;
    let z = 0;
    let y = 0;
    for (let f = 0; f < flights; f++) {
      const zs = z;
      const ys = y;
      for (let i = 0; i < steps; i++) {
        const top = ys + (i + 1) * riser;
        const front = zs - i * tread;
        const h = top + foundation;
        box(stepMats, 0, top - h / 2, front - tread / 2, W, h, tread);
        box(noseMats, 0, top + 0.004, front - 0.06, W, 0.012, 0.12);
      }
      z = zs - steps * tread;
      y = ys + steps * riser;
      // Ride surface through the step noses, extended back to the flight's foot.
      ground(zs + tread, ys, zs - (steps - 1) * tread, y);

      // Sloped cheek walls (balustrades) either side of the flight.
      const a = Math.atan2(steps * riser, steps * tread);
      const len = Math.hypot(steps * tread, steps * riser);
      for (const side of [-1, 1]) {
        const cheek = shadow(new THREE.Mesh(cheekGeo, cheekMat));
        cheek.scale.set(1, 1.6, len);
        cheek.rotation.x = a;
        cheek.position.set(side * (W / 2 + 0.5), ys + (steps * riser) / 2 + 0.55, zs - (steps * tread) / 2);
        o.mesh.add(cheek);
        // Footing under the cheek so it reads as solid stone.
        const foot = shadow(new THREE.Mesh(cheekGeo, cheekMat));
        foot.scale.set(1, (ys + y) / 2 + foundation, steps * tread);
        foot.position.set(side * (W / 2 + 0.5), ((ys + y) / 2 - foundation) / 2, zs - (steps * tread) / 2);
        o.mesh.add(foot);
      }

      const last = f === flights - 1;
      const flatEnd = last ? z : z - landing + tread; // next flight's ride surface starts one tread early
      if (!last) {
        const h = y + foundation;
        box(stepMats, 0, y - h / 2, z - landing / 2, W, h, landing);
        z -= landing;
      }
      ground(zs - (steps - 1) * tread, y, flatEnd, y);

      // Pedestal + globe lamp at each side of the landing (or the top).
      const pz = last ? z + 0.6 : z + landing / 2;
      for (const side of [-1, 1]) {
        const ped = shadow(new THREE.Mesh(cheekGeo, cheekMat));
        ped.scale.set(1.3, 1.8 + y + foundation, 1.3);
        ped.position.set(side * (W / 2 + 0.5), (1.8 + y - foundation) / 2, pz);
        o.mesh.add(ped);
        const lamp = new THREE.Mesh(lampGeo, lampMat);
        lamp.position.set(side * (W / 2 + 0.5), y + 2.15, pz);
        o.mesh.add(lamp);
      }
    }

    for (const [list, mat, cast] of [[stepMats, stone, true], [noseMats, cheekMat, false]]) {
      const inst = new THREE.InstancedMesh(unit, mat, list.length);
      list.forEach((m, i) => inst.setMatrixAt(i, m));
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = cast;
      inst.receiveShadow = true;
      o.mesh.add(inst);
    }

    o.mesh.position.set(...seg.pos);
    o.mesh.updateMatrixWorld(true);
    o.collider.makeEmpty();
    for (const g of o.groundMeshes) o.collider.expandByObject(g);
    o.topY = seg.pos[1] + y;
    o.topZ = seg.pos[2] + z;
    o.dispose = ((base) => () => {
      for (const c of o.mesh.children) if (c.isInstancedMesh) c.dispose();
      base();
    })(o.dispose);
    return o;
  },

  /**
   * Neoclassical art museum (decorative, solid): a columned central temple
   * front with a pediment and blue-tiled roof, flanked by two wings that
   * reach forward around a court, each with its own portico. It stands on a
   * stone hill that drops away to the city below.
   *
   * pos: centre of the main facade's base, on the terrace surface; the
   * building extends toward -Z and the wings reach toward +Z.
   */
  museum(seg, materials) {
    const o = makeBase('museum', 'solid');
    o.blocksSides = true;
    const wall = materials.museum ?? materials.stone ?? materials.platform;
    const trim = materials.stone ?? materials.trim;
    const roof = materials.museumRoof ?? materials.metal;
    const glass = materials.glass ?? materials.metal;
    const base = seg.foundation ?? 50;
    const unit = o.own(new THREE.BoxGeometry(1, 1, 1));
    const colGeo = o.own(new THREE.CylinderGeometry(0.55, 0.65, 1, 14));
    const add = (geo, mat, x, y, z, sx, sy, sz, cast = true) => {
      const m = shadow(new THREE.Mesh(geo, mat), cast, true);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      o.mesh.add(m);
      return m;
    };
    // Triangular prism (pediment or roof), ridge along Z, facing +Z.
    const prism = (w, h, d) => {
      const s = new THREE.Shape();
      s.moveTo(-w / 2, 0);
      s.lineTo(w / 2, 0);
      s.lineTo(0, h);
      s.closePath();
      const g = o.own(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }));
      g.translate(0, 0, -d / 2);
      return g;
    };

    /** Temple front: steps, columns, entablature, pediment. Faces +Z at z = fz. */
    const portico = (cx, fz, width, cols, colH) => {
      const depth = 5;
      add(unit, trim, cx, 0.4, fz - depth / 2, width + 1, 0.8, depth + 1); // stylobate
      const span = width - 2;
      for (let i = 0; i < cols; i++) {
        const x = cx - span / 2 + (i * span) / (cols - 1);
        add(colGeo, trim, x, 0.8 + colH / 2, fz - 1, 1, colH, 1);
        add(unit, trim, x, 0.8 + colH + 0.2, fz - 1, 1.5, 0.4, 1.5); // capital
      }
      const ent = 0.8 + colH + 0.4;
      add(unit, wall, cx, ent + 0.8, fz - depth / 2 + 0.5, width + 0.6, 1.6, depth + 1.4); // entablature
      add(unit, trim, cx, ent + 1.7, fz - depth / 2 + 0.5, width + 1, 0.25, depth + 1.6); // cornice
      const pedH = width * 0.16;
      const ped = add(prism(width + 1, pedH, 1), wall, cx, ent + 1.82, fz + 0.6, 1, 1, 1);
      ped.userData.pediment = true;
      // Recessed coloured tympanum inside the pediment.
      add(prism(width - 2.4, pedH * 0.68, 0.3), roof, cx, ent + 2.25, fz + 1.12, 1, 1, 1, false);
      return ent + 1.82 + pedH;
    };

    // Stone hill the museum sits on.
    // It counts as ground so a rider who strays off the terrace isn't swallowed by it.
    const hill = add(unit, materials.kerb ?? wall, 0, -base / 2 - 0.03, -10, 120, base, 70, false);
    addGround(o, hill);

    // Main block + central temple front.
    const mainW = 30;
    const mainH = 15;
    add(unit, wall, 0, mainH / 2, -14, mainW + 8, mainH, 22);
    const peak = portico(0, 3, mainW, 6, 11.5);
    // Roof behind the pediment.
    add(prism(mainW + 1, peak - mainH - 0.2, 20), roof, 0, mainH + 0.1, -10.5, 1, 1, 1);
    // Bronze doors and tall windows on the main facade (behind the columns).
    for (const x of [-6, 0, 6]) add(unit, glass, x, 4, -2.98, 2.6, 6, 0.1, false);

    // Wings flanking the court.
    const wingX = seg.wingX ?? 32;
    const wingW = 16;
    const wingLen = seg.wingLength ?? 40;
    for (const side of [-1, 1]) {
      const x = side * wingX;
      add(unit, wall, x, mainH / 2 - 1, wingLen / 2 - 25, wingW, mainH - 2, wingLen);
      // Link from wing to main block.
      add(unit, wall, side * (mainW / 2 + 9), (mainH - 2) / 2, -14, wingX - mainW / 2, mainH - 2, 18);
      const fz = wingLen - 25;
      const wPeak = portico(x, fz + 5, wingW - 2, 4, 9.5);
      add(prism(wingW - 1, Math.max(2.2, wPeak - mainH + 2), wingLen - 2), roof, x, mainH - 2, fz - wingLen / 2, 1, 1, 1);
      // Rows of windows along the court-facing side.
      for (let z = fz - 4; z > fz - wingLen + 6; z -= 5) {
        add(unit, glass, x - side * (wingW / 2 + 0.02), 6, z, 0.1, 4, 2, false);
      }
    }

    o.mesh.position.set(...seg.pos);
    o.mesh.updateMatrixWorld(true);
    // Only the main block + portico act as a wall (wings are off the riding area).
    const [px, py, pz] = seg.pos;
    o.collider.set(new THREE.Vector3(px - mainW / 2 - 4, py - 1, pz - 25), new THREE.Vector3(px + mainW / 2 + 4, py + peak, pz + 3.5));
    return o;
  },
};

export const OBSTACLE_TYPES = Object.keys(BUILDERS);

export function createObstacle(segment, materials, roadStyle = null) {
  const builder = BUILDERS[segment.type];
  if (!builder) {
    console.warn(`ObstacleFactory: unknown segment type "${segment.type}"`);
    return null;
  }
  const obstacle = builder(segment, materials, roadStyle);
  obstacle.segment = segment;
  return obstacle;
}

/** Register an extra obstacle builder at runtime (for future phases/mods). */
export function registerObstacle(type, builder) {
  BUILDERS[type] = builder;
  if (!OBSTACLE_TYPES.includes(type)) OBSTACLE_TYPES.push(type);
}
