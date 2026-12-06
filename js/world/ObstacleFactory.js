import * as THREE from 'three';

/**
 * ObstacleFactory
 * Builds obstacles from declarative phase segments. Every obstacle follows the
 * same contract so PhaseManager can update and collide them uniformly:
 *
 *   {
 *     kind:     segment type ('platform', 'ramp', ...)
 *     type:     'solid' | 'hazard' | 'checkpoint' | 'finish' | 'boost'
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
 * Position conventions in segment data:
 *   - platform, lava, moving_platform: `pos` is the box centre.
 *   - ramp, spikes, sweeper, checkpoint, finish, boost: `pos` is the centre of
 *     the footprint, sitting on the surface (y = surface height).
 *
 * Register new obstacle types by adding a builder to BUILDERS.
 */

const tmpVec = new THREE.Vector3();

/** Shared bookkeeping for geometries/materials an obstacle owns. */
function makeBase(kind, type) {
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

function shadow(mesh, cast = true, receive = true) {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

function addGround(obstacle, mesh) {
  mesh.userData.obstacle = obstacle;
  obstacle.groundMeshes.push(mesh);
}

/** Box with contrasting trim strips along its top side edges. */
function buildSlab(obstacle, size, materials) {
  const [w, h, d] = size;
  const body = shadow(new THREE.Mesh(obstacle.own(new THREE.BoxGeometry(w, h, d)), materials.platform));
  obstacle.mesh.add(body);
  addGround(obstacle, body);

  const trimGeo = obstacle.own(new THREE.BoxGeometry(0.25, 0.12, d));
  for (const side of [-1, 1]) {
    const trim = shadow(new THREE.Mesh(trimGeo, materials.trim), false, true);
    trim.position.set(side * (w / 2 - 0.125), h / 2 + 0.06, 0);
    obstacle.mesh.add(trim);
  }
  // Dashed centre line for a sense of speed.
  const dashGeo = obstacle.own(new THREE.BoxGeometry(0.18, 0.02, 1.2));
  for (let z = -d / 2 + 1.5; z < d / 2 - 1; z += 3) {
    const dash = new THREE.Mesh(dashGeo, materials.trim);
    dash.position.set(0, h / 2 + 0.01, z);
    obstacle.mesh.add(dash);
  }
  return body;
}

// ---------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------

const BUILDERS = {
  /** 1. Static box / road segment. */
  platform(seg, materials) {
    const o = makeBase('platform', 'solid');
    o.blocksSides = true;
    buildSlab(o, seg.size, materials);
    o.mesh.position.set(...seg.pos);
    if (seg.rotationY) o.mesh.rotation.y = seg.rotationY;
    o.mesh.updateMatrixWorld(true);
    o.collider.setFromObject(o.groundMeshes[0]);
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
    const body = shadow(new THREE.Mesh(geo, materials.trim));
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

    const prev = new THREE.Vector3();
    const place = (t) => {
      const k = (Math.sin(t * speed + phase) + 1) / 2;
      o.mesh.position.lerpVectors(start, end, k);
    };
    place(0);
    o.mesh.updateMatrixWorld(true);
    o.collider.setFromObject(body);

    o.update = (dt, t) => {
      prev.copy(o.mesh.position);
      place(t);
      o.delta.subVectors(o.mesh.position, prev);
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
    const capGeo = o.own(new THREE.SphereGeometry(0.3, 12, 8));
    for (const side of [-1, 1]) {
      const cap = shadow(new THREE.Mesh(capGeo, materials.trim));
      cap.position.x = side * length / 2;
      rotor.add(cap);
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
    const flagGeo = o.own(new THREE.BoxGeometry(0.9, 0.5, 0.05));
    const flag = new THREE.Mesh(flagGeo, mat);
    flag.position.set(0, width / 2 + 0.6, 0);
    o.mesh.add(flag);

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
      flag.rotation.y = t * 2;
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
};

export const OBSTACLE_TYPES = Object.keys(BUILDERS);

export function createObstacle(segment, materials) {
  const builder = BUILDERS[segment.type];
  if (!builder) {
    console.warn(`ObstacleFactory: unknown segment type "${segment.type}"`);
    return null;
  }
  const obstacle = builder(segment, materials);
  obstacle.segment = segment;
  return obstacle;
}

/** Register an extra obstacle builder at runtime (for future phases/mods). */
export function registerObstacle(type, builder) {
  BUILDERS[type] = builder;
  if (!OBSTACLE_TYPES.includes(type)) OBSTACLE_TYPES.push(type);
}
