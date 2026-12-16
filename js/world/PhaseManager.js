import * as THREE from 'three';
import { applyBiome } from './BiomeFactory.js';
import { createObstacle } from './ObstacleFactory.js';
import { phase01 } from '../phases/phase01_base.js';
import { phase02 } from '../phases/phase02_philadelphia.js';
import { phase03 } from '../phases/phase03_sevilla.js';

/**
 * PhaseManager
 * Loads declarative phase blueprints into the scene, owns their obstacles,
 * updates them each frame, and reports interactions with the biker
 * (hazards, checkpoints, finish, boosts, falling off the world).
 *
 * To add a phase: create js/phases/phaseNN_xxx.js exporting the data object
 * and append it to PHASES below.
 */
export const PHASES = [phase01, phase02, phase03];

export class PhaseManager {
  constructor(scene) {
    this.scene = scene;
    this.current = null;
    this.index = -1;
    this.biome = null;
    this.obstacles = [];
    this.root = null;
    this.elapsed = 0;
    this.groundMeshes = [];
    this.solids = [];
    this.zones = [];
    this.checkpointCount = 0;
    this.checkpoints = [];
    this.finishLine = null;
    this._finished = false;
  }

  get phaseCount() {
    return PHASES.length;
  }

  hasNext() {
    return this.index + 1 < PHASES.length;
  }

  /** Load phase by index into PHASES, disposing whatever was loaded before. */
  load(index) {
    const data = PHASES[index];
    if (!data) throw new Error(`PhaseManager: no phase at index ${index}`);
    this.unload();

    this.index = index;
    this.current = data;
    this.elapsed = 0;
    this._finished = false;
    this.root = new THREE.Group();
    this.root.name = `phase:${data.id}`;
    this.scene.add(this.root);

    this.biome = applyBiome(this.scene, data.biome);

    for (const seg of data.segments) {
      const o = createObstacle(seg, this.biome.materials, this.biome.def.road ?? null);
      if (!o) continue;
      this.root.add(o.mesh);
      this.obstacles.push(o);
    }
    this.groundMeshes = this.obstacles.flatMap((o) => o.groundMeshes);
    this.solids = this.obstacles.filter((o) => o.type === 'solid');
    this.zones = this.obstacles.filter((o) => o.type === 'zone');
    this.checkpoints = this.obstacles.filter((o) => o.type === 'checkpoint').sort((a, b) => a.order - b.order);
    this.checkpointCount = this.checkpoints.length;
    this.finishLine = this.obstacles.find((o) => o.type === 'finish') ?? null;

    this.biome.decorate(this.computeBounds(), this.obstacles);
    return data;
  }

  /** Remove all meshes and free GPU resources for the current phase. */
  unload() {
    for (const o of this.obstacles) o.dispose();
    this.obstacles = [];
    this.groundMeshes = [];
    this.solids = [];
    this.zones = [];
    this.checkpoints = [];
    this.finishLine = null;
    if (this.root) this.scene.remove(this.root);
    this.root = null;
    if (this.biome) this.biome.dispose();
    this.biome = null;
    this.current = null;
  }

  /** Restart the current phase in place (no rebuild). */
  restart() {
    this.elapsed = 0;
    this._finished = false;
    for (const o of this.obstacles) o.reset?.();
  }

  computeBounds() {
    const box = new THREE.Box3();
    for (const o of this.obstacles) box.union(o.collider);
    const center = box.getCenter(new THREE.Vector3());
    return { min: box.min, max: box.max, center, halfWidth: Math.max(8, (box.max.x - box.min.x) / 2) };
  }

  get spawn() {
    const s = this.current.spawnPoint;
    return { position: { x: s.x, y: s.y, z: s.z }, heading: this.current.spawnHeading ?? 0 };
  }

  /**
   * Where the rider should head next: the first checkpoint with an order above
   * `reachedOrder`, or the finish once every checkpoint is reached.
   * Distance is measured on the ground plane (x/z), in metres.
   * @returns {{kind: 'checkpoint' | 'finish', order?: number, distance: number} | null}
   */
  nextTarget(position, reachedOrder) {
    const cp = this.checkpoints.find((o) => o.order > reachedOrder);
    const target = cp ?? this.finishLine;
    if (!target) return null;
    const c = target.collider.getCenter(new THREE.Vector3());
    const distance = Math.hypot(c.x - position.x, c.z - position.z);
    return cp ? { kind: 'checkpoint', order: cp.order, distance } : { kind: 'finish', distance };
  }

  /**
   * Surface effect under a grounded rider (type 'zone' obstacles such as wax or
   * sand), or null. Biker.update() reads it through the world it is given.
   */
  surfaceAt(position) {
    for (const z of this.zones) {
      const c = z.collider;
      if (position.x >= c.min.x && position.x <= c.max.x && position.z >= c.min.z && position.z <= c.max.z
          && position.y >= c.min.y && position.y <= c.max.y) return z.effect;
    }
    return null;
  }

  update(dt) {
    this.elapsed += dt;
    for (const o of this.obstacles) o.update(dt, this.elapsed);
  }

  /**
   * Test the biker against hazards/triggers.
   * @returns {Array<{type: string, obstacle?: object}>}
   */
  checkInteractions(biker) {
    const events = [];
    if (biker.crashed) return events;
    const box = biker.getHitBox();

    if (biker.position.y < this.current.fallThresholdY) {
      events.push({ type: 'fall' });
      return events;
    }

    for (const o of this.obstacles) {
      if (o.type === 'solid' || o.type === 'zone') continue;
      const hit = o.hitTest ? o.hitTest(box) : o.collider.intersectsBox(box);
      if (!hit) continue;
      switch (o.type) {
        case 'hazard':
          events.push({ type: 'hazard', obstacle: o });
          return events; // one wipeout is enough
        case 'checkpoint':
          if (!o.activated) events.push({ type: 'checkpoint', obstacle: o });
          break;
        case 'boost':
          events.push({ type: 'boost', obstacle: o });
          break;
        case 'finish':
          if (!this._finished) {
            this._finished = true;
            events.push({ type: 'finish', obstacle: o });
          }
          break;
      }
    }
    return events;
  }
}
