/**
 * Phase 1 - "Proving Grounds" (difficulty: easy)
 * A 10-section starter course that teaches every base mechanic. The course
 * runs along -Z. See ObstacleFactory.js for each type's parameters and
 * position conventions (box centre vs. surface footprint).
 *
 * Easy tuning (after playtest feedback):
 *  - Roads are 25% wider than the original layout (12.5 / 10 / 7.5 m), and
 *    hazards that span the road (spikes, sweepers, lava) scale with them.
 *  - Long run-ups between obstacles (roughly 1.5x the original spacing) so
 *    each one can be read and lined up. Gap jumps keep their original length.
 *  - Slower sweepers and moving platforms, bigger hop blocks.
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
  difficulty: 'easy', // 'easy' | 'medium' | 'hard' (HUD badge + score multiplier)
  parTime: 36, // seconds; ~a good run (~30 s) + 20%. Each second under par = 2 points.
  biome: 'default',
  // Multiple-choice question at each checkpoint (js/quiz/questions.js); answer right to ride on.
  checkpointQuiz: true,
  spawnPoint: { x: 0, y: 0.6, z: 0 },
  spawnHeading: 0,
  fallThresholdY: -15,
  segments: [
    // 1. Warm-up straight (z 5 .. -40, top 0.5)
    { type: 'platform', pos: [0, 0, -17.5], size: [12.5, 1, 45] },
    { type: 'spikes', pos: [-3.125, 0.5, -14], size: [6.25, 0.7, 2] },
    { type: 'spikes', pos: [3.125, 0.5, -30], size: [6.25, 0.7, 2] },

    // 2. Gap jump over lava (gap z -40 .. -45)
    { type: 'lava', pos: [0, -4, -42.5], size: [17.5, 0.5, 8] },
    { type: 'platform', pos: [0, 0, -64], size: [10, 1, 38] }, // z -45 .. -83

    // 3. Sweeper, then launch ramp (top edge at z -83, y ~3.0)
    { type: 'sweeper', pos: [0, 0.5, -55], length: 8.75, height: 0.7, speed: 1.4 },
    { type: 'ramp', pos: [0, 0.5, -80], size: [7.5, 2.5, 6], angle: 0.4 },

    // 4. Big air over a lava pit onto a raised deck (z -91 .. -121, top 2.5)
    { type: 'lava', pos: [0, -3, -87], size: [20, 0.5, 10] },
    { type: 'platform', pos: [0, 2, -106], size: [12.5, 1, 30] },
    { type: 'checkpoint', pos: [0, 2.5, -101], order: 1, width: 8.75 },

    // 5. Two sideways moving platforms over lava (gaps of 3 m)
    { type: 'lava', pos: [0, -3, -132.5], size: [27.5, 0.5, 26] },
    { type: 'moving_platform', start: [-5, 2, -127.5], end: [5, 2, -127.5], size: [7.5, 1, 7], speed: 0.9 },
    { type: 'moving_platform', start: [5, 2, -137.5], end: [-5, 2, -137.5], size: [7.5, 1, 7], speed: 0.9 },

    // 6. Long straight with a spike slalom (z -144 .. -186, top 2.5)
    { type: 'platform', pos: [0, 2, -165], size: [10, 1, 42] },
    { type: 'spikes', pos: [-2.5, 2.5, -152], size: [5, 0.7, 1.5] },
    { type: 'spikes', pos: [2.5, 2.5, -166], size: [5, 0.7, 1.5] },

    // 7. Boost pad into a long drop jump (gap z -186 .. -197)
    { type: 'boost', pos: [0, 2.5, -182.5], size: [3.75, 0.1, 3], boostSpeed: 32 },
    { type: 'lava', pos: [0, -3, -191.5], size: [20, 0.5, 14] },
    { type: 'platform', pos: [0, 0, -212], size: [12.5, 1, 30] }, // z -197 .. -227, top 0.5
    { type: 'checkpoint', pos: [0, 0.5, -212], order: 2, width: 8.75 },

    // 8. Narrow corridor with two counter-rotating sweepers (z -230 .. -268)
    { type: 'lava', pos: [0, -4, -228.5], size: [15, 0.5, 6] },
    { type: 'platform', pos: [0, 0, -249], size: [7.5, 1, 38] },
    { type: 'sweeper', pos: [0, 0.5, -239], length: 7.5, height: 0.7, speed: 1.3 },
    { type: 'sweeper', pos: [0, 0.5, -258], length: 7.5, height: 0.7, speed: -1.5, phase: 1 },

    // 9. Rising staircase: hop up each block (tops 1.7, 2.9, 4.1; 2 m gaps)
    { type: 'lava', pos: [0, -3.5, -295], size: [25, 0.5, 58] },
    { type: 'platform', pos: [0, 1.2, -274], size: [7.5, 1, 8] },
    { type: 'platform', pos: [0, 2.4, -284], size: [7.5, 1, 8] },
    { type: 'platform', pos: [0, 3.6, -295], size: [7.5, 1, 10] },
    { type: 'checkpoint', pos: [0, 4.1, -295], order: 3, width: 6.25 },

    // 10. Shuttle platform to the finish deck (z -322 .. -344, top 4.1)
    { type: 'moving_platform', start: [0, 3.6, -304], end: [0, 3.6, -316], size: [7.5, 1, 7], speed: 0.8, phase: -Math.PI / 2 },
    { type: 'platform', pos: [0, 3.6, -333], size: [12.5, 1, 22] },
    { type: 'finish', pos: [0, 4.1, -337], width: 10 },
  ],
};
