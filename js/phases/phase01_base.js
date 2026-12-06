/**
 * Phase 1 - "Proving Grounds"
 * A 10-section starter course that teaches every base mechanic. The course
 * runs along -Z. See ObstacleFactory.js for each type's parameters and
 * position conventions (box centre vs. surface footprint).
 *
 *  1. Warm-up straight with a spike slalom
 *  2. First gap jump over lava
 *  3. Sweeper bar, then a launch ramp
 *  4. Big air landing  -> Checkpoint 1
 *  5. Two sideways moving platforms
 *  6. Spike slalom on a long straight
 *  7. Boost pad into a long drop jump -> Checkpoint 2
 *  8. Narrow corridor with two sweepers
 *  9. Rising staircase hops -> Checkpoint 3
 * 10. Ride the shuttle platform to the finish gate
 */
export const phase01 = {
  id: 1,
  name: 'Proving Grounds',
  biome: 'default',
  spawnPoint: { x: 0, y: 0.6, z: 0 },
  spawnHeading: 0,
  fallThresholdY: -15,
  segments: [
    // 1. Warm-up straight (z 5 .. -25, top 0.5)
    { type: 'platform', pos: [0, 0, -10], size: [10, 1, 30] },
    { type: 'spikes', pos: [-2.5, 0.5, -9], size: [5, 0.7, 2] },
    { type: 'spikes', pos: [2.5, 0.5, -20], size: [5, 0.7, 2] },

    // 2. Gap jump over lava (gap z -25 .. -30)
    { type: 'lava', pos: [0, -4, -27.5], size: [14, 0.5, 8] },
    { type: 'platform', pos: [0, 0, -42], size: [8, 1, 24] }, // z -30 .. -54

    // 3. Sweeper, then launch ramp (top edge at z -54, y ~3.0)
    { type: 'sweeper', pos: [0, 0.5, -37], length: 7, height: 0.7, speed: 1.8 },
    { type: 'ramp', pos: [0, 0.5, -51], size: [6, 2.5, 6], angle: 0.4 },

    // 4. Big air over a lava pit onto a raised deck (z -62 .. -86, top 2.5)
    { type: 'lava', pos: [0, -3, -58], size: [16, 0.5, 10] },
    { type: 'platform', pos: [0, 2, -74], size: [10, 1, 24] },
    { type: 'checkpoint', pos: [0, 2.5, -72], order: 1, width: 7 },

    // 5. Two sideways moving platforms over lava
    { type: 'lava', pos: [0, -3, -96], size: [22, 0.5, 24] },
    { type: 'moving_platform', start: [-4, 2, -92], end: [4, 2, -92], size: [6, 1, 6], speed: 1.1 },
    { type: 'moving_platform', start: [4, 2, -101], end: [-4, 2, -101], size: [6, 1, 6], speed: 1.1 },

    // 6. Long straight with a spike slalom (z -107 .. -133, top 2.5)
    { type: 'platform', pos: [0, 2, -120], size: [8, 1, 26] },
    { type: 'spikes', pos: [-2, 2.5, -112], size: [4, 0.7, 1.5] },
    { type: 'spikes', pos: [2, 2.5, -121], size: [4, 0.7, 1.5] },

    // 7. Boost pad into a long drop jump (gap z -133 .. -144)
    { type: 'boost', pos: [0, 2.5, -129.5], size: [3, 0.1, 3], boostSpeed: 32 },
    { type: 'lava', pos: [0, -3, -138.5], size: [16, 0.5, 14] },
    { type: 'platform', pos: [0, 0, -154], size: [10, 1, 20] }, // z -144 .. -164, top 0.5
    { type: 'checkpoint', pos: [0, 0.5, -157], order: 2, width: 7 },

    // 8. Narrow corridor with two counter-rotating sweepers (z -167 .. -192)
    { type: 'lava', pos: [0, -4, -165.5], size: [12, 0.5, 6] },
    { type: 'platform', pos: [0, 0, -179.5], size: [6, 1, 25] },
    { type: 'sweeper', pos: [0, 0.5, -174], length: 6, height: 0.7, speed: 1.6 },
    { type: 'sweeper', pos: [0, 0.5, -185], length: 6, height: 0.7, speed: -1.9, phase: 1 },

    // 9. Rising staircase: hop up each block (tops 1.7, 2.9, 4.1)
    { type: 'lava', pos: [0, -3.5, -212], size: [20, 0.5, 44] },
    { type: 'platform', pos: [0, 1.2, -197], size: [6, 1, 6] },
    { type: 'platform', pos: [0, 2.4, -205], size: [6, 1, 6] },
    { type: 'platform', pos: [0, 3.6, -213], size: [6, 1, 6] },
    { type: 'checkpoint', pos: [0, 4.1, -213], order: 3, width: 5 },

    // 10. Shuttle platform to the finish deck (z -236 .. -254, top 4.1)
    { type: 'moving_platform', start: [0, 3.6, -220], end: [0, 3.6, -230], size: [6, 1, 6], speed: 0.9, phase: -Math.PI / 2 },
    { type: 'platform', pos: [0, 3.6, -245], size: [10, 1, 18] },
    { type: 'finish', pos: [0, 4.1, -248], width: 8 },
  ],
};
