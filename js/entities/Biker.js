import * as THREE from 'three';

/**
 * Biker
 * Procedural low-poly motorcycle + rider with snappy arcade physics:
 *  - scalar forward `speed` + `heading` (yaw), full 3D `velocity`
 *  - three downward rays (front wheel, chassis, rear wheel) for ground,
 *    slopes and ramp launches
 *  - coyote time + jump buffering (buffer lives in InputManager)
 *  - carried by moving platforms while grounded on them
 *  - circle-vs-box wall pushback against solid colliders
 *
 * Heading 0 faces -Z. Positive heading turns left.
 */

export const BIKER_CONFIG = {
  maxSpeed: 22,
  maxReverse: 7,
  accel: 15,
  brake: 36,
  reverseAccel: 10,
  coastDrag: 5,
  overSpeedDecay: 14, // how fast a boost bleeds back down to maxSpeed
  turnRate: 2.8,
  airTurnRate: 1.2,
  airControl: 2.5, // how quickly air velocity follows the heading
  gravity: 34,
  jumpVelocity: 11.5,
  coyoteTime: 0.12,
  maxFallSpeed: 45,
  stepUp: 0.55, // ledges lower than this are driven onto, not collided with
  snapDown: 0.4, // stick to the ground over small drops / down slopes
  wheelRadius: 0.36,
  wheelBase: 1.5,
  bodyRadius: 0.42,
  bodyHeight: 1.5,
  airPitchRate: 2.4,
  maxAirPitch: 0.6,
};

const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);

export class Biker {
  constructor(scene, config = {}) {
    this.cfg = { ...BIKER_CONFIG, ...config };
    this.scene = scene;

    // Physics state
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.speed = 0;
    this.heading = 0;
    this.isGrounded = false;
    this.groundNormal = UP.clone();
    this.groundObstacle = null;
    this.timeSinceGrounded = 0;
    this.jumpedSinceGrounded = false;
    this.boostTimer = 0;
    this.boostSpeed = 0;
    this.crashed = false;
    this.crashTimer = 0;

    // Visual state
    this.lean = 0;
    this.pitch = 0;
    this.airPitch = 0;
    this.wheelSpin = 0;

    // One-frame event flags for audio/HUD
    this.justJumped = false;
    this.justLanded = false;
    this.landingImpact = 0;

    this.raycaster = new THREE.Raycaster();
    this._fwd = new THREE.Vector3();
    this._origin = new THREE.Vector3();
    this._normal = new THREE.Vector3();
    this.hitBox = new THREE.Box3();

    this._buildModel();
    scene.add(this.root);
  }

  // -------------------------------------------------------------------------
  // Model
  // -------------------------------------------------------------------------

  _buildModel() {
    this._geos = [];
    this._mats = [];
    const geo = (g) => (this._geos.push(g), g);
    const mat = (p) => {
      const m = new THREE.MeshStandardMaterial(p);
      this._mats.push(m);
      return m;
    };
    const M = {
      paint: mat({ color: 0xe53935, roughness: 0.35, metalness: 0.3 }),
      frame: mat({ color: 0x1f2329, roughness: 0.5, metalness: 0.6 }),
      chrome: mat({ color: 0xd0d6e0, roughness: 0.2, metalness: 0.9 }),
      tire: mat({ color: 0x15161a, roughness: 0.9 }),
      seat: mat({ color: 0x2b2b2b, roughness: 0.8 }),
      light: mat({ color: 0xffffee, emissive: 0xfff3b0, emissiveIntensity: 2 }),
      tail: mat({ color: 0xff2222, emissive: 0xff0000, emissiveIntensity: 1.5 }),
      jacket: mat({ color: 0x1e88e5, roughness: 0.6 }),
      pants: mat({ color: 0x263238, roughness: 0.8 }),
      helmet: mat({ color: 0xffcc00, roughness: 0.3, metalness: 0.2 }),
      visor: mat({ color: 0x111827, roughness: 0.1, metalness: 0.8 }),
      skin: mat({ color: 0x222222, roughness: 0.7 }), // gloves/boots
    };
    const cast = (m) => ((m.castShadow = true), (m.receiveShadow = true), m);
    const box = (w, h, d, material, x, y, z) => {
      const m = cast(new THREE.Mesh(geo(new THREE.BoxGeometry(w, h, d)), material));
      m.position.set(x, y, z);
      return m;
    };
    const limb = (a, b, r, material) => {
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = dir.length();
      const m = cast(new THREE.Mesh(geo(new THREE.CylinderGeometry(r, r * 0.9, len, 6)), material));
      m.position.copy(a).addScaledVector(dir, 0.5);
      m.quaternion.setFromUnitVectors(UP, dir.normalize());
      return m;
    };

    const { wheelRadius: R, wheelBase } = this.cfg;
    this.root = new THREE.Group();
    this.root.name = 'biker';
    this.pitchGroup = new THREE.Group(); // pitch to slope / airtime
    this.leanGroup = new THREE.Group(); // lean into turns
    this.root.add(this.pitchGroup);
    this.pitchGroup.add(this.leanGroup);
    const body = this.leanGroup;

    // Wheels
    const tireGeo = geo(new THREE.TorusGeometry(R - 0.1, 0.11, 8, 18).rotateY(Math.PI / 2));
    const hubGeo = geo(new THREE.CylinderGeometry(0.1, 0.1, 0.18, 10).rotateZ(Math.PI / 2));
    const spokeGeo = geo(new THREE.BoxGeometry(0.04, (R - 0.12) * 2, 0.04));
    const makeWheel = (z) => {
      const w = new THREE.Group();
      w.position.set(0, R, z);
      w.add(cast(new THREE.Mesh(tireGeo, M.tire)));
      w.add(cast(new THREE.Mesh(hubGeo, M.chrome)));
      for (let i = 0; i < 3; i++) {
        const s = new THREE.Mesh(spokeGeo, M.chrome);
        s.rotation.x = (i * Math.PI) / 3;
        w.add(s);
      }
      body.add(w);
      return w;
    };
    this.frontWheel = makeWheel(-wheelBase / 2);
    this.rearWheel = makeWheel(wheelBase / 2);

    // Chassis
    body.add(box(0.14, 0.14, 1.3, M.frame, 0, 0.62, 0.05)); // spine
    body.add(box(0.46, 0.32, 0.62, M.paint, 0, 0.88, -0.22)); // tank
    body.add(box(0.36, 0.38, 0.5, M.frame, 0, 0.55, 0.0)); // engine block
    body.add(box(0.38, 0.12, 0.62, M.seat, 0, 0.86, 0.36)); // seat
    body.add(box(0.3, 0.1, 0.5, M.paint, 0, 0.82, 0.72)); // tail cowl
    body.add(box(0.2, 0.08, 0.05, M.tail, 0, 0.82, 0.98)); // tail light
    body.add(box(0.5, 0.36, 0.2, M.paint, 0, 1.02, -0.66)); // front cowl
    body.add(box(0.36, 0.14, 0.04, M.visor, 0, 1.2, -0.66)); // windscreen
    const headlight = cast(new THREE.Mesh(geo(new THREE.SphereGeometry(0.11, 10, 8)), M.light));
    headlight.position.set(0, 0.98, -0.78);
    body.add(headlight);
    body.add(box(0.36, 0.06, 0.5, M.paint, 0, R + 0.24, -wheelBase / 2)); // front fender
    // Fork
    for (const side of [-1, 1]) {
      body.add(limb(new THREE.Vector3(side * 0.12, R, -wheelBase / 2), new THREE.Vector3(side * 0.12, 1.12, -0.6), 0.035, M.chrome));
      body.add(limb(new THREE.Vector3(side * 0.12, R, wheelBase / 2), new THREE.Vector3(side * 0.12, 0.62, 0.2), 0.035, M.frame)); // swingarm
    }
    const bars = cast(new THREE.Mesh(geo(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 6).rotateZ(Math.PI / 2)), M.chrome));
    bars.position.set(0, 1.15, -0.56);
    body.add(bars);
    // Exhaust
    const pipe = cast(new THREE.Mesh(geo(new THREE.CylinderGeometry(0.07, 0.09, 0.8, 8).rotateX(Math.PI / 2)), M.chrome));
    pipe.position.set(0.24, 0.5, 0.55);
    pipe.rotation.x = -0.15;
    body.add(pipe);

    // Rider
    const rider = new THREE.Group();
    this.rider = rider;
    body.add(rider);
    const torso = box(0.5, 0.62, 0.3, M.jacket, 0, 1.32, 0.12);
    torso.rotation.x = -0.55;
    rider.add(torso);
    const helmet = cast(new THREE.Mesh(geo(new THREE.SphereGeometry(0.22, 12, 10)), M.helmet));
    helmet.position.set(0, 1.72, -0.12);
    rider.add(helmet);
    const visor = box(0.3, 0.12, 0.1, M.visor, 0, 1.72, -0.31);
    rider.add(visor);
    const stripe = box(0.06, 0.05, 0.44, M.paint, 0, 1.93, -0.12);
    rider.add(stripe);
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Vector3(side * 0.26, 1.52, -0.02);
      const elbow = new THREE.Vector3(side * 0.34, 1.3, -0.3);
      const hand = new THREE.Vector3(side * 0.36, 1.17, -0.55);
      rider.add(limb(shoulder, elbow, 0.07, M.jacket));
      rider.add(limb(elbow, hand, 0.06, M.jacket));
      const glove = cast(new THREE.Mesh(geo(new THREE.SphereGeometry(0.07, 8, 6)), M.skin));
      glove.position.copy(hand);
      rider.add(glove);

      const hip = new THREE.Vector3(side * 0.16, 1.02, 0.32);
      const knee = new THREE.Vector3(side * 0.3, 0.98, -0.12);
      const foot = new THREE.Vector3(side * 0.28, 0.5, 0.08);
      rider.add(limb(hip, knee, 0.09, M.pants));
      rider.add(limb(knee, foot, 0.08, M.pants));
      rider.add(box(0.12, 0.1, 0.24, M.skin, foot.x, foot.y - 0.02, foot.z - 0.06));
    }
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  reset(position, heading = 0) {
    this.position.set(position.x, position.y, position.z);
    this.velocity.set(0, 0, 0);
    this.speed = 0;
    this.heading = heading;
    this.isGrounded = false;
    this.groundObstacle = null;
    this.groundNormal.copy(UP);
    this.timeSinceGrounded = 0;
    this.jumpedSinceGrounded = true; // no coyote jump out of a spawn drop
    this.boostTimer = 0;
    this.crashed = false;
    this.crashTimer = 0;
    this.lean = 0;
    this.pitch = 0;
    this.airPitch = 0;
    this.root.rotation.set(0, heading, 0);
    this.rider.visible = true; // back on the bike after a finish celebration
    this.pitchGroup.rotation.set(0, 0, 0);
    this.leanGroup.rotation.set(0, 0, 0);
    this.root.position.copy(this.position);
  }

  /** Begin a wipeout. PhaseManager/main decide when to respawn. */
  crash(cause = 'hazard') {
    if (this.crashed) return;
    this.crashed = true;
    this.crashTimer = 0;
    this.crashCause = cause;
    this.isGrounded = false;
    this.groundObstacle = null;
    if (cause !== 'fall') {
      this.velocity.multiplyScalar(0.35);
      this.velocity.y = cause === 'lava' ? 9 : 6;
    }
    this._crashSpin = new THREE.Vector3((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 12);
  }

  applyBoost(speed, duration = 1.2) {
    this.boostSpeed = Math.max(speed, this.cfg.maxSpeed);
    this.boostTimer = duration;
    if (this.speed < this.boostSpeed) this.speed = this.boostSpeed;
  }

  get forward() {
    return this._fwd.set(-Math.sin(this.heading), 0, -Math.cos(this.heading));
  }

  /** Forgiving body hitbox used for hazards/triggers. */
  getHitBox() {
    const r = this.cfg.bodyRadius;
    const p = this.position;
    return this.hitBox.set(
      this._origin.set(p.x - r, p.y + 0.05, p.z - r),
      this._normal.set(p.x + r, p.y + this.cfg.bodyHeight, p.z + r),
    );
  }

  // -------------------------------------------------------------------------
  // Physics
  // -------------------------------------------------------------------------

  /**
   * @param {number} dt
   * @param {import('../core/InputManager.js').InputManager} input
   * @param {{ groundMeshes: THREE.Object3D[], solids: object[] }} world
   */
  update(dt, input, world) {
    this.justJumped = false;
    this.justLanded = false;
    const c = this.cfg;

    if (this.crashed) {
      this._updateCrash(dt);
      return;
    }

    // 1. Ride along with a moving platform we are standing on.
    if (this.isGrounded && this.groundObstacle) this.position.add(this.groundObstacle.delta);

    // Surface under the wheels (wax, sand...): { grip, slide, brake, accel, maxSpeed, drag }.
    const surf = this.isGrounded && world.surfaceAt ? world.surfaceAt(this.position) : null;
    this.surface = surf;

    // 2. Throttle / brake.
    const throttle = input.throttle;
    if (this.isGrounded) {
      const accel = c.accel * (surf?.accel ?? 1);
      const brake = c.brake * (surf?.brake ?? 1);
      if (throttle > 0) this.speed += (this.speed < 0 ? brake : accel) * dt;
      else if (throttle < 0) this.speed -= (this.speed > 0 ? brake : c.reverseAccel) * dt;
      else this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), c.coastDrag * dt);
    }
    if (this.boostTimer > 0) this.boostTimer -= dt;
    const cap = this.boostTimer > 0 ? this.boostSpeed : c.maxSpeed;
    if (this.speed > cap) this.speed = Math.max(cap, this.speed - c.overSpeedDecay * dt);
    if (surf?.maxSpeed != null && this.speed > surf.maxSpeed) {
      this.speed = Math.max(surf.maxSpeed, this.speed - (surf.drag ?? c.overSpeedDecay) * dt);
    }
    this.speed = Math.max(this.speed, -c.maxReverse);

    // 3. Steering (on the ground it scales with speed; in the air it's a gentle tilt).
    const steer = input.steer;
    if (this.isGrounded) {
      const grip = Math.min(Math.abs(this.speed) / 5, 1) * (surf?.grip ?? 1);
      const highSpeedDamp = 1 - 0.35 * Math.min(Math.abs(this.speed) / c.maxSpeed, 1);
      this.heading += steer * c.turnRate * grip * highSpeedDamp * Math.sign(this.speed || 1) * dt;
    } else {
      this.heading += steer * c.airTurnRate * dt;
    }

    // 4. Jump (coyote time + buffered press).
    if (this.isGrounded) this.timeSinceGrounded = 0;
    else this.timeSinceGrounded += dt;
    const canJump = !this.jumpedSinceGrounded && (this.isGrounded || this.timeSinceGrounded <= c.coyoteTime);
    let jumpedNow = false;
    if (canJump && input.hasBufferedJump) {
      input.consumeJump();
      this.velocity.y = Math.max(this.velocity.y, 0) + c.jumpVelocity;
      this.isGrounded = false;
      this.groundObstacle = null;
      this.jumpedSinceGrounded = true;
      this.justJumped = true;
      jumpedNow = true;
    }

    // 5. Horizontal velocity follows the heading (instantly on ground, eased in air).
    const fwd = this.forward;
    if (this.isGrounded && surf?.slide) {
      // Slippery: the bike keeps sliding the way it was going and only slowly follows the heading.
      const k = Math.min(1, surf.slide * dt);
      this.velocity.x += (fwd.x * this.speed - this.velocity.x) * k;
      this.velocity.z += (fwd.z * this.speed - this.velocity.z) * k;
    } else if (this.isGrounded) {
      this.velocity.x = fwd.x * this.speed;
      this.velocity.z = fwd.z * this.speed;
    } else {
      const k = Math.min(1, c.airControl * dt);
      this.velocity.x += (fwd.x * this.speed - this.velocity.x) * k;
      this.velocity.z += (fwd.z * this.speed - this.velocity.z) * k;
      this.velocity.y = Math.max(this.velocity.y - c.gravity * dt, -c.maxFallSpeed);
    }

    // 6. Integrate.
    const prevY = this.position.y;
    this.position.addScaledVector(this.velocity, dt);

    // 7. Walls.
    this._resolveWalls(world.solids);

    // 8. Ground.
    this._probeGround(world.groundMeshes, prevY, jumpedNow);

    this._updateVisuals(dt, throttle, steer);
  }

  _castDown(meshes, along, topY, bottomY) {
    const fwd = this._fwd;
    this._origin.set(this.position.x + fwd.x * along, topY, this.position.z + fwd.z * along);
    this.raycaster.set(this._origin, DOWN);
    this.raycaster.far = topY - bottomY;
    const hit = this.raycaster.intersectObjects(meshes, false)[0];
    if (!hit) return null;
    const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    return { y: hit.point.y, normal, obstacle: hit.object.userData.obstacle ?? null };
  }

  _probeGround(meshes, prevY, jumpedNow) {
    const c = this.cfg;
    const wasGrounded = this.isGrounded;
    const topY = Math.max(prevY, this.position.y) + c.stepUp;
    const snap = wasGrounded ? c.snapDown : 0.05;
    const bottomY = this.position.y - snap;
    this.forward; // refresh _fwd for current heading

    const half = c.wheelBase / 2;
    const front = this._castDown(meshes, half, topY, bottomY);
    const center = this._castDown(meshes, 0, topY, bottomY);
    const rear = this._castDown(meshes, -half, topY, bottomY);

    let best = null;
    for (const h of [center, front, rear]) if (h && (!best || h.y > best.y + 0.01)) best = h;
    // Prefer the chassis normal when it hit (more stable on ramp edges).
    if (best && center && Math.abs(center.y - best.y) < 0.05) best = center;

    const rising = this.velocity.y > 0.5 && !wasGrounded;
    const canLand = best && !jumpedNow && (!rising || best.y >= this.position.y);

    if (canLand) {
      if (!wasGrounded) {
        this.justLanded = true;
        this.landingImpact = Math.min(1, Math.max(0, -this.velocity.y) / 25);
        // Carry air momentum into ground speed along the new heading.
        const hs = this.velocity.x * this._fwd.x + this.velocity.z * this._fwd.z;
        if (Math.abs(hs) > Math.abs(this.speed)) this.speed = hs;
      }
      this.position.y = best.y;
      this.isGrounded = true;
      this.jumpedSinceGrounded = false;
      this.groundObstacle = best.obstacle && best.obstacle.kind === 'moving_platform' ? best.obstacle : null;
      this.groundNormal.copy(best.normal);
      // Vertical velocity that keeps us glued to the slope; this is what
      // launches the bike when it rides off the top of a ramp.
      const n = best.normal;
      this.velocity.y = n.y > 0.2 ? -(n.x * this.velocity.x + n.z * this.velocity.z) / n.y : 0;
      if (this.groundObstacle) this.velocity.y = Math.max(this.velocity.y, 0);

      // Pitch to match the surface using front/rear contact heights.
      if (front && rear) this.surfacePitch = Math.atan2(front.y - rear.y, c.wheelBase);
      else this.surfacePitch = Math.atan2(-(n.x * this._fwd.x + n.z * this._fwd.z), n.y);
    } else {
      if (wasGrounded && !jumpedNow) this.timeSinceGrounded = 0; // start coyote window
      this.isGrounded = false;
      this.groundObstacle = null;
    }
  }

  _resolveWalls(solids) {
    const c = this.cfg;
    const p = this.position;
    const r = c.bodyRadius;
    for (const o of solids) {
      if (!o.blocksSides) continue;
      const b = o.collider;
      if (p.y + c.stepUp >= b.max.y) continue; // low enough to drive onto
      if (p.y + c.bodyHeight <= b.min.y) continue; // passes underneath
      const cx = Math.max(b.min.x, Math.min(p.x, b.max.x));
      const cz = Math.max(b.min.z, Math.min(p.z, b.max.z));
      let nx = p.x - cx;
      let nz = p.z - cz;
      let dist = Math.hypot(nx, nz);
      if (dist >= r) continue;
      let push;
      if (dist < 1e-5) {
        // Centre is inside the box footprint: exit via the shallowest side.
        const exits = [
          [p.x - b.min.x, -1, 0],
          [b.max.x - p.x, 1, 0],
          [p.z - b.min.z, 0, -1],
          [b.max.z - p.z, 0, 1],
        ].sort((a, b2) => a[0] - b2[0]);
        [push, nx, nz] = [exits[0][0] + r, exits[0][1], exits[0][2]];
      } else {
        nx /= dist;
        nz /= dist;
        push = r - dist;
      }
      p.x += nx * push;
      p.z += nz * push;
      const into = this.velocity.x * nx + this.velocity.z * nz;
      if (into < 0) {
        this.velocity.x -= into * nx;
        this.velocity.z -= into * nz;
      }
      const facing = this._fwd.x * nx + this._fwd.z * nz;
      this.speed *= facing * Math.sign(this.speed) < -0.6 ? -0.15 : 0.92;
    }
  }

  _updateCrash(dt) {
    this.crashTimer += dt;
    this.velocity.y = Math.max(this.velocity.y - this.cfg.gravity * dt, -this.cfg.maxFallSpeed);
    this.position.addScaledVector(this.velocity, dt);
    this.root.position.copy(this.position);
    this.pitchGroup.rotation.x += this._crashSpin.x * dt;
    this.root.rotation.y += this._crashSpin.y * dt;
    this.leanGroup.rotation.z += this._crashSpin.z * dt;
  }

  // -------------------------------------------------------------------------
  // Visual juice
  // -------------------------------------------------------------------------

  _updateVisuals(dt, throttle, steer) {
    const c = this.cfg;
    const damp = (k) => 1 - Math.exp(-k * dt);
    const speedRatio = Math.min(Math.abs(this.speed) / c.maxSpeed, 1);

    // Wheel spin proportional to speed.
    this.wheelSpin -= (this.speed / c.wheelRadius) * dt;
    this.frontWheel.rotation.x = this.wheelSpin;
    this.rearWheel.rotation.x = this.wheelSpin;

    // Lean into turns.
    const targetLean = this.isGrounded ? steer * (0.15 + 0.4 * speedRatio) : steer * 0.3;
    this.lean += (targetLean - this.lean) * damp(8);

    // Pitch: surface slope + throttle/brake squat, or air tilt.
    let targetPitch;
    if (this.isGrounded) {
      this.airPitch = 0;
      let squat = 0;
      if (throttle > 0 && this.speed < c.maxSpeed - 0.5) squat = 0.06;
      if (throttle < 0 && this.speed > 1) squat = -0.08;
      targetPitch = (this.surfacePitch ?? 0) + squat;
      this.pitch += (targetPitch - this.pitch) * damp(this.justLanded ? 30 : 12);
    } else {
      // W tips the nose down, S pulls it up; otherwise follow the arc a bit.
      const arc = Math.atan2(this.velocity.y, Math.max(4, Math.hypot(this.velocity.x, this.velocity.z))) * 0.5;
      this.airPitch = THREE.MathUtils.clamp(this.airPitch - throttle * c.airPitchRate * dt, -c.maxAirPitch, c.maxAirPitch);
      if (this.justJumped) this.pitch += 0.12; // little wheelie kick
      targetPitch = arc + this.airPitch;
      this.pitch += (targetPitch - this.pitch) * damp(5);
    }

    this.root.position.copy(this.position);
    this.root.rotation.set(0, this.heading, 0);
    this.pitchGroup.rotation.x = this.pitch;
    this.leanGroup.rotation.z = this.lean;
    // Rider tucks a little at speed.
    this.rider.position.z = -0.04 * speedRatio;
  }

  dispose() {
    this.scene.remove(this.root);
    for (const g of this._geos) g.dispose();
    for (const m of this._mats) m.dispose();
  }
}
