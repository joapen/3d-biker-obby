import * as THREE from 'three';

/**
 * CameraRig
 * Third-person spring-arm camera. The desired position sits behind and above
 * the biker along its heading; the camera eases toward it with frame-rate
 * independent damping. FOV widens with speed (60 at rest -> 75 at max) and a
 * small shake plays on hard landings and wipeouts.
 */
export class CameraRig {
  constructor(camera, options = {}) {
    this.camera = camera;
    this.opts = {
      distance: 7.5,
      height: 3.2,
      lookAhead: 4,
      lookHeight: 1.2,
      positionDamping: 6,
      lookDamping: 10,
      baseFov: 60,
      maxFov: 75,
      maxSpeed: 22,
      ...options,
    };
    this.desired = new THREE.Vector3();
    this.lookTarget = new THREE.Vector3();
    this.currentLook = new THREE.Vector3();
    this.shake = 0;
    this._tmp = new THREE.Vector3();
    this._yaw = 0;
  }

  /** Jump straight to the follow position (used on spawn/respawn). */
  snapTo(biker) {
    this._yaw = biker.heading;
    this._computeTargets(biker);
    this.camera.position.copy(this.desired);
    this.currentLook.copy(this.lookTarget);
    this.camera.lookAt(this.currentLook);
  }

  addShake(amount) {
    this.shake = Math.min(1, this.shake + amount);
  }

  _computeTargets(biker) {
    const o = this.opts;
    const back = this._tmp.set(Math.sin(this._yaw), 0, Math.cos(this._yaw));
    this.desired.copy(biker.position).addScaledVector(back, o.distance);
    this.desired.y += o.height;
    this.lookTarget.copy(biker.position).addScaledVector(back, -o.lookAhead);
    this.lookTarget.y += o.lookHeight;
  }

  update(dt, biker) {
    const o = this.opts;
    const damp = (k) => 1 - Math.exp(-k * dt);

    // Smooth the yaw separately so sharp turns swing the camera gracefully.
    if (!biker.crashed) {
      let diff = biker.heading - this._yaw;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this._yaw += diff * damp(4);
    }
    this._computeTargets(biker);

    // While airborne, let the camera lag a bit more vertically for drama.
    const posK = biker.isGrounded ? o.positionDamping : o.positionDamping * 0.7;
    this.camera.position.lerp(this.desired, damp(posK));
    // Never dip below the biker (keeps the view readable over drops).
    this.camera.position.y = Math.max(this.camera.position.y, biker.position.y + 1.2);
    this.currentLook.lerp(this.lookTarget, damp(o.lookDamping));

    if (this.shake > 0) {
      const s = this.shake * this.shake * 0.35;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
    this.camera.lookAt(this.currentLook);

    // Dynamic FOV.
    const speedRatio = THREE.MathUtils.clamp(Math.abs(biker.speed) / o.maxSpeed, 0, 1.3);
    const targetFov = o.baseFov + (o.maxFov - o.baseFov) * Math.min(speedRatio, 1) + Math.max(0, speedRatio - 1) * 15;
    this.camera.fov += (targetFov - this.camera.fov) * damp(4);
    this.camera.updateProjectionMatrix();
    return speedRatio;
  }
}
