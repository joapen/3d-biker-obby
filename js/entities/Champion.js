import * as THREE from 'three';

/**
 * Champion
 * The player's rider standing on their own two feet for a finish celebration:
 * same yellow helmet and blue jacket as on the bike, jumping on the spot with
 * both fists pumping above the head. Hidden until show() is called.
 *
 * The figure is built facing -Z (like the bike); show() takes the yaw it
 * should face, e.g. heading + PI to look back down the course.
 */
export class Champion {
  constructor(scene) {
    this.scene = scene;
    this._geos = [];
    this._mats = [];
    this.time = 0;
    this.active = false;
    this._build();
    this.root.visible = false;
    scene.add(this.root);
  }

  _build() {
    const geo = (g) => (this._geos.push(g), g);
    const mat = (p) => {
      const m = new THREE.MeshStandardMaterial(p);
      this._mats.push(m);
      return m;
    };
    const M = {
      jacket: mat({ color: 0x1e88e5, roughness: 0.6 }),
      pants: mat({ color: 0x263238, roughness: 0.8 }),
      helmet: mat({ color: 0xffcc00, roughness: 0.3, metalness: 0.2 }),
      visor: mat({ color: 0x111827, roughness: 0.1, metalness: 0.8 }),
      stripe: mat({ color: 0xe53935, roughness: 0.35, metalness: 0.3 }),
      glove: mat({ color: 0x222222, roughness: 0.7 }),
    };
    const cast = (m) => ((m.castShadow = true), (m.receiveShadow = true), m);
    const box = (w, h, d, material, x, y, z) => {
      const m = cast(new THREE.Mesh(geo(new THREE.BoxGeometry(w, h, d)), material));
      m.position.set(x, y, z);
      return m;
    };
    const limbGeo = (r, len) => geo(new THREE.CylinderGeometry(r, r * 0.9, len, 6).translate(0, -len / 2, 0));

    this.root = new THREE.Group();
    this.root.name = 'champion';
    this.body = new THREE.Group(); // bounces
    this.root.add(this.body);

    this.body.add(box(0.5, 0.66, 0.3, M.jacket, 0, 1.28, 0));
    const helmet = cast(new THREE.Mesh(geo(new THREE.SphereGeometry(0.22, 12, 10)), M.helmet));
    helmet.position.set(0, 1.86, 0);
    this.body.add(helmet);
    this.body.add(box(0.3, 0.12, 0.1, M.visor, 0, 1.86, -0.19));
    this.body.add(box(0.06, 0.05, 0.44, M.stripe, 0, 2.07, 0));

    // Arms pivot at the shoulders; legs pivot at the hips.
    this.arms = [];
    this.legs = [];
    const upperArm = limbGeo(0.07, 0.34);
    const foreArm = limbGeo(0.06, 0.32);
    const thigh = limbGeo(0.09, 0.44);
    const shin = limbGeo(0.08, 0.42);
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.3, 1.56, 0);
      shoulder.add(cast(new THREE.Mesh(upperArm, M.jacket)));
      const elbow = new THREE.Group();
      elbow.position.y = -0.34;
      elbow.add(cast(new THREE.Mesh(foreArm, M.jacket)));
      const fist = cast(new THREE.Mesh(geo(new THREE.SphereGeometry(0.08, 8, 6)), M.glove));
      fist.position.y = -0.34;
      elbow.add(fist);
      shoulder.add(elbow);
      this.body.add(shoulder);
      this.arms.push({ side, shoulder, elbow });

      const hip = new THREE.Group();
      hip.position.set(side * 0.14, 0.95, 0);
      hip.add(cast(new THREE.Mesh(thigh, M.pants)));
      const knee = new THREE.Group();
      knee.position.y = -0.44;
      knee.add(cast(new THREE.Mesh(shin, M.pants)));
      const boot = box(0.13, 0.1, 0.26, M.glove, 0, -0.44, -0.05);
      knee.add(boot);
      hip.add(knee);
      this.body.add(hip);
      this.legs.push({ side, hip, knee });
    }
  }

  /** Place the figure at `position` (feet on the ground) facing `yaw`. */
  show(position, yaw) {
    this.root.position.copy(position);
    this.root.rotation.set(0, yaw, 0);
    this.root.visible = true;
    this.active = true;
    this.time = 0;
    this.update(0);
  }

  hide() {
    this.root.visible = false;
    this.active = false;
  }

  /** World position of the figure's chest (camera target). */
  get focus() {
    return this.root.position.clone().add(new THREE.Vector3(0, 1.4, 0));
  }

  update(dt) {
    if (!this.active) return;
    this.time += dt;
    const t = this.time;
    const hop = 0.62; // seconds per jump
    const phase = (t % hop) / hop; // 0 = take-off, 1 = landing
    const air = Math.sin(phase * Math.PI);
    // Small crouch at each landing, then spring up.
    const crouch = Math.max(0, 1 - Math.min(phase, 1 - phase) * 8) * 0.12;
    this.body.position.y = air * 0.5 - crouch;

    // Fists punch the sky in a V, pumping in time with each jump.
    const pump = Math.sin(t * (Math.PI * 2) / hop);
    for (const a of this.arms) {
      a.shoulder.rotation.set(0, 0, a.side * (2.7 + pump * 0.18));
      a.elbow.rotation.set(0, 0, -a.side * (0.25 + Math.max(0, -pump) * 0.35));
    }
    // Knees tuck a little in the air.
    for (const l of this.legs) {
      l.hip.rotation.set(air * 0.5 + crouch * 2, 0, l.side * 0.06); // thighs forward
      l.knee.rotation.set(-(air * 0.9 + crouch * 4), 0, 0); // shins back
    }
  }

  dispose() {
    this.scene.remove(this.root);
    for (const g of this._geos) g.dispose();
    for (const m of this._mats) m.dispose();
  }
}
