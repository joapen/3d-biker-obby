import * as THREE from 'three';
import { makeBase, shadow, addGround } from '../ObstacleFactory.js';

/**
 * Sevilla obstacles (phase 3, Av. Eduardo Dato).
 * Same contract as every builder in ObstacleFactory.js; they are spread into
 * its BUILDERS table, so phases use them by `type` like any other piece.
 *
 * Builders that span the street (rolling_balls, fan_barriers, wax, sand,
 * bollards, carriage) take the ROAD width and add the biome's sidewalks
 * (roadStyle.sidewalk) on both sides, so nothing can be skirted on the pavement.
 *
 *  rolling_balls  hazard   giant red-and-white footballs rolling across the road
 *  fan_barriers   hazard   crowd barriers closing in from both kerbs, leaving one moving gap
 *  wax            zone     slippery candle wax: loose steering, the bike slides, weak brakes
 *  sand           zone     albero sand: speed capped and dragged down
 *  chairs         solid    a row of folding chairs (a wall, not a wipeout)
 *  bollards       hazard   street bollards that rise and drop on a timer (deadly while up)
 *  carriage       hazard   horse and carriage crossing the street back and forth
 *  bridge         solid    rideable bridge deck: a rising ramp and/or a level stretch
 *
 * Plus two looks for existing pieces: sweeper `look: 'turnstile' | 'ride'`
 * and moving_platform `look: 'swing'`.
 */

const tmpBox = new THREE.Box3();
const tmpVec = new THREE.Vector3();

/** Road width + the biome's sidewalks on both sides. */
const fullWidth = (road, style) => road + 2 * (style?.sidewalk ?? 0);

function stripeTexture(owned, colors, { w = 256, h = 128, stripes = 8, vertical = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = colors[i % colors.length];
    if (vertical) ctx.fillRect((i * w) / stripes, 0, w / stripes + 1, h);
    else ctx.fillRect(0, (i * h) / stripes, w, h / stripes + 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  owned.push(tex);
  return tex;
}

/** Does `box` overlap the axis-aligned box centred at (x, y, z) with half sizes (hx, hy, hz)? */
function overlaps(box, x, y, z, hx, hy, hz) {
  tmpBox.min.set(x - hx, y - hy, z - hz);
  tmpBox.max.set(x + hx, y + hy, z + hz);
  return tmpBox.intersectsBox(box);
}

/** Thin road-surface overlay for a zone: road at the road level, sidewalks on the kerb. */
function zoneSurface(o, road, depth, style, mat, lift = 0.014) {
  const sw = style?.sidewalk ?? 0;
  const kerb = style?.kerb ?? 0.18;
  const roadGeo = o.own(new THREE.BoxGeometry(road, 0.02, depth));
  const m = new THREE.Mesh(roadGeo, mat);
  m.position.y = lift;
  m.receiveShadow = true;
  o.mesh.add(m);
  if (sw > 0) {
    const walkGeo = o.own(new THREE.BoxGeometry(sw, 0.02, depth));
    for (const side of [-1, 1]) {
      const w = new THREE.Mesh(walkGeo, mat);
      w.position.set(side * (road / 2 + sw / 2), kerb + lift, 0);
      w.receiveShadow = true;
      o.mesh.add(w);
    }
  }
}

export const SEVILLA_BUILDERS = {
  /**
   * Giant footballs rolling across the road (along X), in a steady stream.
   * pos: centre of the lane on the road surface. width: road width.
   * count, radius, speed (m/s; negative rolls toward -X), offset (m, shifts the stream).
   */
  rolling_balls(seg, materials, style) {
    const o = makeBase('rolling_balls', 'hazard');
    const width = fullWidth(seg.width ?? 12.5, style);
    const r = seg.radius ?? 0.8;
    const count = seg.count ?? 3;
    const speed = seg.speed ?? 5;
    const loop = width + 4 * r; // each ball rolls fully off both sides before wrapping
    const owned = [];
    const tex = stripeTexture(owned, ['#ffffff', '#d71920'], { stripes: 10 });
    owned.forEach((t) => o.own(t));
    const mat = o.own(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 }));
    const geo = o.own(new THREE.SphereGeometry(r, 20, 14));
    const balls = [];
    for (let i = 0; i < count; i++) {
      const b = shadow(new THREE.Mesh(geo, mat));
      b.position.y = r;
      b.rotation.x = Math.PI / 2; // stripes run around the rolling direction
      const pivot = new THREE.Group();
      pivot.add(b);
      o.mesh.add(pivot);
      balls.push({ pivot, ball: b, base: (i * loop) / count + (seg.offset ?? 0) });
    }
    const place = (t) => {
      for (const b of balls) {
        const u = (((b.base + speed * t) % loop) + loop) % loop;
        b.pivot.position.x = u - loop / 2;
        b.pivot.rotation.z = -b.pivot.position.x / r;
      }
    };
    place(0);
    o.mesh.position.set(...seg.pos);
    o.mesh.updateMatrixWorld(true);
    const [px, py, pz] = seg.pos;
    o.collider.set(new THREE.Vector3(px - loop / 2, py, pz - r), new THREE.Vector3(px + loop / 2, py + 2 * r, pz + r));
    o.update = (dt, t) => place(t);
    o.reset = () => place(0);
    o.hitTest = (box) => {
      if (!o.collider.intersectsBox(box)) return false;
      for (const b of balls) {
        const cx = px + b.pivot.position.x;
        tmpVec.set(cx, py + r, pz);
        // Closest point of the rider box to the ball centre.
        const qx = Math.max(box.min.x, Math.min(tmpVec.x, box.max.x));
        const qy = Math.max(box.min.y, Math.min(tmpVec.y, box.max.y));
        const qz = Math.max(box.min.z, Math.min(tmpVec.z, box.max.z));
        if ((qx - tmpVec.x) ** 2 + (qy - tmpVec.y) ** 2 + (qz - tmpVec.z) ** 2 < (r * 0.92) ** 2) return true;
      }
      return false;
    };
    return o;
  },

  /**
   * Crowd barriers that slide in from both kerbs, leaving one gap that drifts
   * from side to side. pos: centre on the road surface. width: road width.
   * gap (m), speed (rad/s of the drift), phase, height.
   */
  fan_barriers(seg, materials, style) {
    const o = makeBase('fan_barriers', 'hazard');
    const width = fullWidth(seg.width ?? 12.5, style);
    const gap = seg.gap ?? 5;
    const speed = seg.speed ?? 0.9;
    const height = seg.height ?? 1.1;
    const thick = 0.45;
    const amp = seg.amplitude ?? (width - gap) / 2 - 1;
    const red = o.own(new THREE.MeshStandardMaterial({ color: 0xd71920, roughness: 0.5, metalness: 0.2 }));
    const white = o.own(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.2 }));
    const unit = o.own(new THREE.BoxGeometry(1, 1, 1));
    const panels = [-1, 1].map(() => {
      const g = new THREE.Group();
      const body = shadow(new THREE.Mesh(unit, red));
      body.position.y = height / 2;
      body.scale.set(1, height - 0.15, thick * 0.4);
      const rail = shadow(new THREE.Mesh(unit, white));
      rail.position.y = height - 0.07;
      rail.scale.set(1, 0.14, thick * 0.55);
      const band = new THREE.Mesh(unit, white);
      band.position.y = height * 0.45;
      band.scale.set(1, 0.16, thick * 0.42);
      const foot = shadow(new THREE.Mesh(unit, white));
      foot.position.y = 0.04;
      foot.scale.set(1, 0.08, thick);
      g.add(body, rail, band, foot);
      o.mesh.add(g);
      return g;
    });
    let gx = 0;
    const segs = () => [
      [-width / 2, gx - gap / 2],
      [gx + gap / 2, width / 2],
    ];
    const place = (t) => {
      gx = Math.sin(t * speed + (seg.phase ?? 0)) * amp;
      segs().forEach(([a, b], i) => {
        const len = Math.max(0.01, b - a);
        panels[i].position.x = (a + b) / 2;
        panels[i].scale.x = len;
      });
    };
    place(0);
    o.mesh.position.set(...seg.pos);
    o.mesh.updateMatrixWorld(true);
    const [px, py, pz] = seg.pos;
    o.collider.set(new THREE.Vector3(px - width / 2, py, pz - thick / 2), new THREE.Vector3(px + width / 2, py + height, pz + thick / 2));
    o.update = (dt, t) => place(t);
    o.reset = () => place(0);
    o.hitTest = (box) => {
      if (!o.collider.intersectsBox(box)) return false;
      return segs().some(([a, b]) => b - a > 0.05 && overlaps(box, px + (a + b) / 2, py + height / 2, pz, (b - a) / 2, height / 2, thick / 2));
    };
    return o;
  },

  /**
   * Slippery candle wax on the road. size: [roadWidth, _, depth]; pos: centre on the surface.
   * While grounded on it the bike slides: steering grip drops and the brakes are weak.
   */
  wax(seg, materials, style) {
    const o = makeBase('wax', 'zone');
    const [road, , depth] = seg.size;
    const width = fullWidth(road, style);
    const mat = o.own(new THREE.MeshStandardMaterial({ color: 0xf6ecd0, roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.9 }));
    zoneSurface(o, road, depth, style, mat);
    // Drips and splashes so it reads as wax, not paint.
    const dropGeo = o.own(new THREE.CylinderGeometry(0.25, 0.3, 0.035, 10));
    const rand = seededLocal(Math.round(seg.pos[2] * 7));
    for (let i = 0; i < 26; i++) {
      const d = new THREE.Mesh(dropGeo, mat);
      const s = 0.5 + rand() * 1.6;
      d.scale.set(s, 1, s * (0.6 + rand() * 0.8));
      d.position.set((rand() - 0.5) * road * 0.95, 0.03, (rand() - 0.5) * (depth + 1.5));
      o.mesh.add(d);
    }
    o.mesh.position.set(...seg.pos);
    o.mesh.updateMatrixWorld(true);
    const [px, py, pz] = seg.pos;
    o.collider.set(new THREE.Vector3(px - width / 2, py - 0.3, pz - depth / 2), new THREE.Vector3(px + width / 2, py + 0.6, pz + depth / 2));
    o.effect = { kind: 'wax', grip: 0.3, slide: 2.0, brake: 0.3, ...(seg.effect ?? {}) };
    return o;
  },

  /**
   * Albero (yellow Feria sand) across the road. size: [roadWidth, _, depth].
   * While grounded on it the bike is capped at `maxSpeed` and loses speed fast.
   */
  sand(seg, materials, style) {
    const o = makeBase('sand', 'zone');
    const [road, , depth] = seg.size;
    const width = fullWidth(road, style);
    const mat = o.own(new THREE.MeshStandardMaterial({ color: 0xe0b354, roughness: 1 }));
    zoneSurface(o, road, depth, style, mat, 0.02);
    const moundGeo = o.own(new THREE.SphereGeometry(0.6, 10, 6));
    const rand = seededLocal(Math.round(seg.pos[2] * 13));
    for (let i = 0; i < 30; i++) {
      const m = new THREE.Mesh(moundGeo, mat);
      m.scale.set(0.6 + rand() * 1.4, 0.08 + rand() * 0.08, 0.5 + rand() * 1.2);
      m.position.set((rand() - 0.5) * road * 0.95, 0.03, (rand() - 0.5) * depth * 0.95);
      m.receiveShadow = true;
      o.mesh.add(m);
    }
    o.mesh.position.set(...seg.pos);
    o.mesh.updateMatrixWorld(true);
    const [px, py, pz] = seg.pos;
    o.collider.set(new THREE.Vector3(px - width / 2, py - 0.3, pz - depth / 2), new THREE.Vector3(px + width / 2, py + 0.6, pz + depth / 2));
    o.effect = { kind: 'sand', maxSpeed: seg.maxSpeed ?? 10, drag: 26, accel: 0.55, ...(seg.effect ?? {}) };
    return o;
  },

  /**
   * A block of folding chairs along X (procession-route seating). It is a wall:
   * riding into it stops the bike but is not a wipeout.
   * pos: centre on the surface; length (X), rows (deep), color.
   */
  chairs(seg, materials) {
    const o = makeBase('chairs', 'solid');
    o.blocksSides = true;
    const length = seg.length ?? 8;
    const rows = seg.rows ?? 2;
    const pitch = 0.55;
    const rowDepth = 0.62;
    const n = Math.max(1, Math.floor(length / pitch));
    const wood = o.own(new THREE.MeshStandardMaterial({ color: seg.color ?? 0x7a2a1c, roughness: 0.7 }));
    const iron = materials.metal;
    const unit = o.own(new THREE.BoxGeometry(1, 1, 1));
    const seats = new THREE.InstancedMesh(unit, wood, n * rows * 2);
    const legs = new THREE.InstancedMesh(unit, iron, n * rows * 2);
    const dummy = new THREE.Object3D();
    let si = 0;
    let li = 0;
    const put = (inst, i, x, y, z, sx, sy, sz, rx = 0) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(rx, 0, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    };
    const depth = rows * rowDepth;
    for (let r = 0; r < rows; r++) {
      const z = -depth / 2 + (r + 0.5) * rowDepth;
      for (let k = 0; k < n; k++) {
        const x = -length / 2 + (k + 0.5) * (length / n);
        put(seats, si++, x, 0.46, z, 0.44, 0.05, 0.42); // seat
        put(seats, si++, x, 0.75, z - 0.21, 0.44, 0.5, 0.04, -0.12); // back (faces the road ahead)
        put(legs, li++, x, 0.23, z + 0.12, 0.42, 0.46, 0.03, 0.35); // crossed legs
        put(legs, li++, x, 0.23, z - 0.12, 0.42, 0.46, 0.03, -0.35);
      }
    }
    for (const inst of [seats, legs]) {
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = true;
      inst.receiveShadow = true;
      o.mesh.add(inst);
    }
    // Invisible top so a rider who lands on the chairs doesn't sink into them.
    const top = new THREE.Mesh(unit, wood);
    top.visible = false;
    top.scale.set(length, 0.1, depth);
    top.position.y = 0.95;
    o.mesh.add(top);
    addGround(o, top);

    o.mesh.position.set(...seg.pos);
    o.mesh.updateMatrixWorld(true);
    const [px, py, pz] = seg.pos;
    o.collider.set(new THREE.Vector3(px - length / 2, py, pz - depth / 2), new THREE.Vector3(px + length / 2, py + 1.0, pz + depth / 2));
    o.dispose = ((base) => () => {
      seats.dispose();
      legs.dispose();
      base();
    })(o.dispose);
    return o;
  },

  /**
   * A row of street bollards across the road that rise and sink on a timer.
   * Only deadly while they are (mostly) up. pos: centre on the surface.
   * width: road width. cycle: [down, rising, up, sinking] seconds. offset: seconds.
   */
  bollards(seg, materials, style) {
    const o = makeBase('bollards', 'hazard');
    const width = fullWidth(seg.width ?? 12.5, style);
    const [down, rising, up, sinking] = seg.cycle ?? [2.2, 0.5, 2, 0.5];
    const period = down + rising + up + sinking;
    const H = seg.height ?? 0.95;
    const spacing = 1.0;
    const n = Math.floor(width / spacing);
    const bodyMat = o.own(new THREE.MeshStandardMaterial({ color: 0x24262b, roughness: 0.45, metalness: 0.6 }));
    const bandMat = o.own(new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xffb000, emissiveIntensity: 0.4, roughness: 0.3 }));
    const ringMat = o.own(new THREE.MeshStandardMaterial({ color: 0x555a63, roughness: 0.6, metalness: 0.5 }));
    const bodyGeo = o.own(new THREE.CylinderGeometry(0.13, 0.13, H, 12));
    const bandGeo = o.own(new THREE.CylinderGeometry(0.135, 0.135, 0.1, 12));
    const ringGeo = o.own(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 14));
    const posts = [];
    for (let i = 0; i < n; i++) {
      const x = -width / 2 + (i + 0.5) * (width / n);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(x, 0.015, 0);
      o.mesh.add(ring);
      const post = new THREE.Group();
      const body = shadow(new THREE.Mesh(bodyGeo, bodyMat));
      body.position.y = -H / 2;
      const band = new THREE.Mesh(bandGeo, bandMat);
      band.position.y = -0.18;
      post.add(body, band);
      post.position.x = x;
      o.mesh.add(post);
      posts.push(post);
    }
    let h = 0;
    const heightAt = (t) => {
      const u = (((t + (seg.offset ?? 0)) % period) + period) % period;
      if (u < down) return 0;
      if (u < down + rising) return (u - down) / rising;
      if (u < down + rising + up) return 1;
      return 1 - (u - down - rising - up) / sinking;
    };
    const place = (t) => {
      const k = heightAt(t);
      h = k * H;
      for (const p of posts) p.position.y = h;
      // Warning glow: brightens just before and while rising.
      const u = (((t + (seg.offset ?? 0)) % period) + period) % period;
      const warn = u > down - 0.8 && u < down + rising;
      bandMat.emissiveIntensity = warn ? 1.2 + Math.sin(t * 20) * 0.8 : k > 0 ? 1.0 : 0.2;
    };
    place(0);
    o.mesh.position.set(...seg.pos);
    o.mesh.updateMatrixWorld(true);
    const [px, py, pz] = seg.pos;
    o.collider.set(new THREE.Vector3(px - width / 2, py, pz - 0.2), new THREE.Vector3(px + width / 2, py + H, pz + 0.2));
    o.update = (dt, t) => place(t);
    o.reset = () => place(0);
    o.hitTest = (box) => h > 0.3 && overlaps(box, px, py + h / 2, pz, width / 2, h / 2, 0.16);
    return o;
  },

  /**
   * Horse and carriage crossing the road back and forth (along X).
   * pos: centre of its path on the surface. range: half-length of the path (m,
   * defaults to just past the facades). speed: rad/s, phase.
   */
  carriage(seg, materials, style) {
    const o = makeBase('carriage', 'hazard');
    const width = fullWidth(seg.width ?? 12.5, style);
    const range = seg.range ?? width / 2 + 1;
    const speed = seg.speed ?? 0.7;
    const phase = seg.phase ?? 0;
    const own = (m) => o.own(m);
    const coat = own(new THREE.MeshStandardMaterial({ color: seg.horseColor ?? 0xf1ece2, roughness: 0.7 }));
    const mane = own(new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.8 }));
    const body = own(new THREE.MeshStandardMaterial({ color: 0x1b1b1f, roughness: 0.35, metalness: 0.3 }));
    const trim = own(new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.4, metalness: 0.4 }));
    const seat = own(new THREE.MeshStandardMaterial({ color: 0x8c1c2c, roughness: 0.7 }));
    const plume = own(new THREE.MeshStandardMaterial({ color: 0xd71920, roughness: 0.6 }));
    const unit = o.own(new THREE.BoxGeometry(1, 1, 1));
    const wheelGeo = o.own(new THREE.TorusGeometry(0.5, 0.06, 6, 18));
    const spokeGeo = o.own(new THREE.CylinderGeometry(0.025, 0.025, 1, 5));
    const legGeo = o.own(new THREE.CylinderGeometry(0.08, 0.06, 1, 6));

    const rig = new THREE.Group(); // faces +X (direction of travel)
    const box = (mat, x, y, z, sx, sy, sz, parent = rig, rz = 0) => {
      const m = shadow(new THREE.Mesh(unit, mat));
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.rotation.z = rz;
      parent.add(m);
      return m;
    };
    // Horse (front, +X).
    const hx = 1.6;
    box(coat, hx, 1.35, 0, 1.5, 0.62, 0.55); // barrel
    box(coat, hx + 0.85, 1.75, 0, 0.35, 0.75, 0.3, rig, -0.55); // neck
    box(coat, hx + 1.15, 2.05, 0, 0.6, 0.26, 0.26, rig, 0.35); // head
    box(mane, hx + 0.72, 1.95, 0, 0.3, 0.6, 0.12, rig, -0.55);
    box(plume, hx + 1.0, 2.35, 0, 0.1, 0.3, 0.1); // red plume on the bridle
    box(mane, hx - 0.82, 1.2, 0, 0.12, 0.6, 0.1, rig, 0.4); // tail
    const legs = [];
    for (const [lx, lz, ph] of [[0.55, 0.18, 0], [0.55, -0.18, Math.PI], [-0.55, 0.18, Math.PI], [-0.55, -0.18, 0]]) {
      const hip = new THREE.Group();
      hip.position.set(hx + lx, 1.1, lz);
      const leg = shadow(new THREE.Mesh(legGeo, coat));
      leg.scale.y = 1.05;
      leg.position.y = -0.52;
      hip.add(leg);
      rig.add(hip);
      legs.push({ hip, ph });
    }
    // Shafts from carriage to horse.
    for (const z of [-0.42, 0.42]) box(body, 0.6, 1.05, z, 1.9, 0.05, 0.05);
    // Carriage (rear, -X).
    const cx = -0.9;
    box(body, cx, 1.05, 0, 2.1, 0.55, 1.3); // body tub
    box(trim, cx, 1.35, 0.66, 2.1, 0.05, 0.02);
    box(trim, cx, 1.35, -0.66, 2.1, 0.05, 0.02);
    box(seat, cx - 0.3, 1.45, 0, 0.9, 0.35, 1.15); // rear seat
    box(seat, cx + 0.75, 1.55, 0, 0.45, 0.3, 1.0); // driver's box
    box(body, cx - 0.55, 2.05, 0, 0.9, 0.06, 1.35, rig, 0.2); // folded hood
    const wheels = [];
    for (const [wx, r] of [[cx - 0.6, 0.55], [cx + 0.6, 0.42]]) {
      for (const z of [-0.72, 0.72]) {
        const w = new THREE.Group();
        w.position.set(wx, r, z);
        const tyre = shadow(new THREE.Mesh(wheelGeo, trim));
        tyre.scale.setScalar(r / 0.5);
        w.add(tyre);
        for (let k = 0; k < 4; k++) {
          const sp = new THREE.Mesh(spokeGeo, trim);
          sp.scale.y = r * 2;
          sp.rotation.z = (k * Math.PI) / 4;
          w.add(sp);
        }
        rig.add(w);
        wheels.push({ w, r });
      }
    }
    // Driver: a simple seated figure with a wide-brimmed hat.
    box(body, cx + 0.75, 1.95, 0, 0.32, 0.5, 0.36);
    const head = shadow(new THREE.Mesh(o.own(new THREE.SphereGeometry(0.14, 10, 8)), own(new THREE.MeshStandardMaterial({ color: 0xd9a37a, roughness: 0.7 }))));
    head.position.set(cx + 0.75, 2.33, 0);
    rig.add(head);
    const hat = shadow(new THREE.Mesh(o.own(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 14)), body));
    hat.position.set(cx + 0.75, 2.45, 0);
    rig.add(hat);
    const crown = shadow(new THREE.Mesh(o.own(new THREE.CylinderGeometry(0.13, 0.15, 0.14, 12)), body));
    crown.position.set(cx + 0.75, 2.53, 0);
    rig.add(crown);
    o.mesh.add(rig);

    const HALF = { x: 2.55, y: 1.25, z: 0.75 }; // hit box half sizes around the rig centre
    const centreX = 0.45; // rig-local centre of the horse + carriage
    let x = 0;
    let dir = 1;
    const place = (t) => {
      x = Math.sin(t * speed + phase) * range;
      dir = Math.cos(t * speed + phase) >= 0 ? 1 : -1;
      rig.position.x = x - dir * centreX;
      rig.rotation.y = dir > 0 ? 0 : Math.PI;
      const gait = t * 9;
      for (const l of legs) l.hip.rotation.z = Math.sin(gait + l.ph) * 0.45;
      for (const wl of wheels) wl.w.rotation.z = -(x / wl.r) * dir * dir;
    };
    place(0);
    o.mesh.position.set(...seg.pos);
    o.mesh.updateMatrixWorld(true);
    const [px, py, pz] = seg.pos;
    o.collider.set(new THREE.Vector3(px - range - HALF.x, py, pz - HALF.z), new THREE.Vector3(px + range + HALF.x, py + 2.5, pz + HALF.z));
    o.update = (dt, t) => place(t);
    o.reset = () => place(0);
    o.hitTest = (b) => overlaps(b, px + x, py + HALF.y, pz, HALF.x, HALF.y, HALF.z);
    return o;
  },

  /**
   * Rideable bridge deck (stylised Puente de San Bernardo): stone piers, iron
   * girders, balustrades and lamp posts. pos: start of the deck at road level
   * on the centre line. It runs toward -Z: `length` m rising `rise` m, then
   * `flat` m level. width: deck width. works: 'end' | 'start' puts red-and-white
   * roadworks barriers on that edge (for a jump gap).
   */
  bridge(seg, materials) {
    const o = makeBase('bridge', 'solid');
    const width = seg.width ?? 12;
    const length = seg.length ?? 0;
    const rise = seg.rise ?? 0;
    const flat = seg.flat ?? 0;
    const total = length + flat;
    const thick = 0.9;
    const foundation = seg.foundation ?? 34;
    const deckMat = materials.platform;
    const stone = materials.stone ?? materials.trim;
    const iron = materials.metal;

    // Deck profile in (u = distance along the course, v = height), extruded across X.
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(length, rise);
    s.lineTo(total, rise);
    s.lineTo(total, rise - thick);
    s.lineTo(length, rise - thick);
    s.lineTo(0, -thick);
    s.closePath();
    const deckGeo = o.own(new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: false }));
    deckGeo.rotateY(Math.PI / 2); // u -> -Z, extrusion -> +X
    deckGeo.translate(-width / 2, 0, 0);
    const deck = shadow(new THREE.Mesh(deckGeo, deckMat));
    o.mesh.add(deck);
    addGround(o, deck);
    const yAt = (u) => (u <= length && length > 0 ? (u / length) * rise : rise);
    o.surfaceY = (worldZ) => seg.pos[1] + yAt(Math.min(total, Math.max(0, seg.pos[2] - worldZ)));

    const unit = o.own(new THREE.BoxGeometry(1, 1, 1));
    const dummy = new THREE.Object3D();
    const lists = { stone: [], iron: [] };
    const put = (key, x, y, z, sx, sy, sz, rx = 0) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(rx, 0, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      lists[key].push(dummy.matrix.clone());
    };
    // Kerb + balustrade along both edges: posts every 1.2 m and a top rail per stretch.
    const slope = Math.atan2(rise, Math.max(length, 0.001));
    const stretches = [];
    if (length > 0) stretches.push([0, length, slope]);
    if (flat > 0) stretches.push([length, total, 0]);
    for (const side of [-1, 1]) {
      const ex = side * (width / 2 - 0.25);
      for (const [u0, u1, a] of stretches) {
        const len = (u1 - u0) / Math.cos(a);
        const um = (u0 + u1) / 2;
        put('stone', ex, yAt(um) + 0.15, -um, 0.5, 0.3, len, a); // kerb
        put('iron', ex, yAt(um) + 1.15, -um, 0.12, 0.1, len, a); // top rail
        put('iron', ex, yAt(um) + 0.65, -um, 0.06, 0.06, len, a); // mid rail
      }
      for (let u = 0.6; u < total; u += 1.2) put('iron', ex, yAt(u) + 0.7, -u, 0.06, 1.0, 0.06);
      // Iron girder along the outside face.
      for (const [u0, u1, a] of stretches) {
        const len = (u1 - u0) / Math.cos(a);
        const um = (u0 + u1) / 2;
        put('iron', side * (width / 2 + 0.1), yAt(um) - thick / 2 - 0.4, -um, 0.2, 1.4, len, a);
      }
    }
    // Stone piers down to the ground below.
    const pierEvery = seg.pierEvery ?? 14;
    for (let u = pierEvery / 2; u < total; u += pierEvery) {
      const top = yAt(u) - thick;
      const h = top + foundation;
      for (const side of [-1, 1]) put('stone', side * (width / 2 - 1.2), top - h / 2, -u, 2.0, h, 2.4);
      put('stone', 0, top - 0.6, -u, width - 1, 1.2, 2.4); // cross beam
    }
    // Lamp posts with lanterns on alternate sides.
    const lampMat = materials.lantern ?? materials.accent;
    const lampGeo = o.own(new THREE.SphereGeometry(0.28, 10, 8));
    let k = 0;
    for (let u = 4; u < total - 1; u += 10, k++) {
      const side = k % 2 ? 1 : -1;
      const x = side * (width / 2 - 0.25);
      put('iron', x, yAt(u) + 2.1, -u, 0.12, 4.2, 0.12);
      put('iron', x - side * 0.45, yAt(u) + 4.15, -u, 0.9, 0.08, 0.08);
      const lamp = new THREE.Mesh(lampGeo, lampMat);
      lamp.position.set(x - side * 0.85, yAt(u) + 3.95, -u);
      o.mesh.add(lamp);
    }
    // Roadworks barriers at a gap edge (outside the riding line).
    if (seg.works) {
      const u = seg.works === 'end' ? total - 0.4 : 0.4;
      const tex = stripeTexture([], ['#d71920', '#ffffff'], { stripes: 8 });
      o.own(tex);
      const bMat = o.own(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
      for (const side of [-1, 1]) {
        const b = shadow(new THREE.Mesh(unit, bMat));
        b.scale.set(2.2, 0.35, 0.12);
        b.position.set(side * (width / 2 - 1.6), yAt(u) + 0.9, -u);
        o.mesh.add(b);
        put('iron', side * (width / 2 - 0.7), yAt(u) + 0.5, -u, 0.08, 1.0, 0.08);
        put('iron', side * (width / 2 - 2.5), yAt(u) + 0.5, -u, 0.08, 1.0, 0.08);
      }
    }
    const insts = [];
    for (const [key, mat] of [['stone', stone], ['iron', iron]]) {
      if (!lists[key].length) continue;
      const inst = new THREE.InstancedMesh(unit, mat, lists[key].length);
      lists[key].forEach((m, i) => inst.setMatrixAt(i, m));
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = true;
      inst.receiveShadow = true;
      o.mesh.add(inst);
      insts.push(inst);
    }

    o.mesh.position.set(...seg.pos);
    o.mesh.updateMatrixWorld(true);
    o.collider.setFromObject(deck);
    o.topY = seg.pos[1] + rise;
    o.dispose = ((base) => () => {
      insts.forEach((i) => i.dispose());
      base();
    })(o.dispose);
    return o;
  },
};

/** Sweeper looks. `post` and `bar` are already built; this restyles and adds parts. */
export function dressSweeper(o, look, rotor, bar, post, length, barY, materials) {
  const unit = o.own(new THREE.BoxGeometry(1, 1, 1));
  if (look === 'turnstile') {
    // Stadium turnstile: red-and-white striped arm on a white gate cabinet.
    const tex = stripeTexture([], ['#d71920', '#ffffff'], { stripes: Math.max(6, Math.round(length * 1.2)) });
    o.own(tex);
    bar.material = o.own(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, emissive: 0x330000, emissiveIntensity: 0.4 }));
    const white = o.own(new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.5 }));
    post.material = white;
    const cab = shadow(new THREE.Mesh(unit, white));
    cab.scale.set(0.9, barY + 0.7, 0.9);
    cab.position.y = (barY + 0.7) / 2;
    o.mesh.add(cab);
    const lamp = new THREE.Mesh(o.own(new THREE.SphereGeometry(0.16, 10, 8)), o.own(new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xff2010, emissiveIntensity: 2 })));
    lamp.position.y = barY + 0.85;
    o.mesh.add(lamp);
    for (const side of [-1, 1]) {
      const tip = shadow(new THREE.Mesh(unit, white));
      tip.scale.set(0.3, 0.45, 0.45);
      tip.position.x = side * (length / 2);
      rotor.add(tip);
    }
  } else if (look === 'ride') {
    // Fairground ride: candy-striped arm with a little gondola car at each end.
    const tex = stripeTexture([], ['#ff4fa3', '#ffd23f', '#2fbf63', '#ffffff'], { stripes: Math.max(8, Math.round(length * 1.5)) });
    o.own(tex);
    bar.material = o.own(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, emissive: 0x221100, emissiveIntensity: 0.4 }));
    const colors = [0xff4fa3, 0x2f9bff];
    const bulbs = o.own(new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffd166, emissiveIntensity: 2 }));
    const bulbGeo = o.own(new THREE.SphereGeometry(0.08, 6, 5));
    [-1, 1].forEach((side, i) => {
      const car = shadow(new THREE.Mesh(unit, o.own(new THREE.MeshStandardMaterial({ color: colors[i], roughness: 0.4, metalness: 0.2 }))));
      car.scale.set(0.8, 0.55, 0.7);
      car.position.set(side * (length / 2), 0, 0);
      rotor.add(car);
    });
    for (let x = -length / 2 + 0.5; x < length / 2; x += 0.7) {
      const b = new THREE.Mesh(bulbGeo, bulbs);
      b.position.set(x, 0.22, 0);
      rotor.add(b);
    }
    const hub = shadow(new THREE.Mesh(o.own(new THREE.CylinderGeometry(0.6, 0.7, 0.4, 12)), bulbs));
    hub.position.y = barY + 0.35;
    o.mesh.add(hub);
  }
}

/**
 * Swing-ride look for a moving_platform: the deck hangs by four ropes from a
 * trolley running along a fixed overhead beam on two A-frames (static).
 */
export function buildSwingLook(o, mover, seg, start, end, materials) {
  const [w, h, d] = seg.size;
  const H = seg.swingHeight ?? 7;
  const unit = o.own(new THREE.BoxGeometry(1, 1, 1));
  const frameMat = o.own(new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.45, metalness: 0.3 }));
  const ropeMat = o.own(new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.8 }));
  const pink = o.own(new THREE.MeshStandardMaterial({ color: 0xff4fa3, roughness: 0.45 }));
  // Deck edging in fairground colours.
  for (const side of [-1, 1]) {
    const rail = shadow(new THREE.Mesh(unit, pink));
    rail.scale.set(0.15, 0.25, d);
    rail.position.set(side * (w / 2 - 0.08), h / 2 + 0.12, 0);
    mover.add(rail);
  }
  // Ropes + trolley move with the deck.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const rope = new THREE.Mesh(unit, ropeMat);
      rope.scale.set(0.05, H - h / 2, 0.05);
      rope.position.set(sx * (w / 2 - 0.2), h / 2 + (H - h / 2) / 2, sz * (d / 2 - 0.3));
      mover.add(rope);
    }
  }
  const trolley = shadow(new THREE.Mesh(unit, pink));
  trolley.scale.set(w - 0.2, 0.3, d - 0.4);
  trolley.position.y = H;
  mover.add(trolley);
  // Static overhead beam along the travel direction, held up by two A-frames.
  const a = start.clone();
  const b = end.clone();
  const dir = b.clone().sub(a);
  const len = dir.length() + d + 3;
  const mid = a.clone().add(b).multiplyScalar(0.5);
  const along = Math.abs(dir.z) >= Math.abs(dir.x);
  const beam = shadow(new THREE.Mesh(unit, frameMat));
  beam.scale.set(along ? 0.35 : len, 0.35, along ? len : 0.35);
  beam.position.set(mid.x, mid.y + H + 0.35, mid.z);
  o.mesh.add(beam);
  // Legs stand outside the riding width (frameWidth), joined to the beam by crossbars.
  const fw = seg.frameWidth ?? w + 1.6;
  for (const end of [-1, 1]) {
    const off = end * (len / 2 - 0.2);
    const cross = shadow(new THREE.Mesh(unit, frameMat));
    cross.scale.set(along ? fw : 0.3, 0.3, along ? 0.3 : fw);
    if (along) cross.position.set(mid.x, mid.y + H + 0.35, mid.z + off);
    else cross.position.set(mid.x + off, mid.y + H + 0.35, mid.z);
    o.mesh.add(cross);
    for (const leg of [-1, 1]) {
      const post = shadow(new THREE.Mesh(unit, frameMat));
      const legLen = H + 0.4 + 30; // reaches down into the gap below
      post.scale.set(0.25, legLen, 0.25);
      const lateral = leg * (fw / 2);
      if (along) post.position.set(mid.x + lateral, mid.y + H + 0.35 - legLen / 2, mid.z + off);
      else post.position.set(mid.x + off, mid.y + H + 0.35 - legLen / 2, mid.z + lateral);
      o.mesh.add(post);
    }
  }
}

/** Tiny deterministic RNG for scatter details (same layout on every load). */
function seededLocal(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
}
