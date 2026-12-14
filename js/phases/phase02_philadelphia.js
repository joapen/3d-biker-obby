/**
 * Phase 2 - "Philadelphia" (difficulty: medium)
 * A one-way street through five blocks of red-brick rowhouses. Gaps between
 * blocks are cross streets to hop or ramp over. Road widths match Proving
 * Grounds (12.5 / 10 m); the 'philadelphia' biome adds a 2.5 m sidewalk on
 * each side of every road block, so hazards that must not be skirted span
 * road + sidewalks (see span()).
 *
 * New obstacle: traffic_light. Green -> yellow -> red; crossing the stop line
 * on red is a wipeout. Lights sit just before sweepers, so a rider who waits
 * out a red has to time the sweeper from a standing start.
 *
 *  1. Spike slalom, then the first traffic light (learn the cycle)
 *  2. Cross-street hop
 *  3. Sweeper, spike chicane, ramp over a wider cross street
 *  4. South St. checkpoint -> light + sweeper combo, long spike slalom
 *  5. Cross-street hop
 *  6. Broad St. checkpoint -> twin counter-rotating sweepers, light, ramp
 *  7. Latona St. checkpoint -> spikes, light + fast sweeper, finish
 */
const SIDEWALK = 2.5;
/** Full blocked width for a road of width `w`: road plus both sidewalks. */
const span = (w) => w + SIDEWALK * 2;

export const phase02 = {
  id: 2,
  name: 'Philadelphia',
  difficulty: 'medium',
  parTime: 32, // seconds; ~a good run (~26 s, a red light or two) + 20%
  biome: 'philadelphia',
  // Multiple-choice question at each checkpoint (js/quiz/questions.js); answer right to ride on.
  checkpointQuiz: true,
  spawnPoint: { x: 0, y: 0.6, z: 0 },
  spawnHeading: 0,
  fallThresholdY: -15,
  segments: [
    // Block 1 (z 5 .. -45, top 0.5, road 12.5)
    { type: 'platform', pos: [0, 0, -20], size: [12.5, 1, 50] },
    { type: 'spikes', pos: [-4.375, 0.5, -13], size: [8.75, 0.7, 2] },
    { type: 'spikes', pos: [4.375, 0.5, -23], size: [8.75, 0.7, 2] },
    { type: 'traffic_light', pos: [0, 0.5, -36], width: span(12.5), cycle: [3, 1, 2.5], offset: 0 },

    // Cross street: 6 m hop. Block 2 (z -51 .. -101, top 0.5, road 10)
    { type: 'platform', pos: [0, 0, -76], size: [10, 1, 50] },
    { type: 'sweeper', pos: [0, 0.5, -63], length: span(10), height: 0.7, speed: 1.5 },
    { type: 'spikes', pos: [3.75, 0.5, -76], size: [7.5, 0.7, 2] },
    { type: 'spikes', pos: [-3.75, 0.5, -85], size: [7.5, 0.7, 2] },
    { type: 'ramp', pos: [0, 0.5, -97], size: [7.5, 2, 6], angle: 0.35 },

    // Cross street: 7 m ramp jump. Block 3 (z -108 .. -170, top 1.5, road 12.5)
    { type: 'platform', pos: [0, 1, -139], size: [12.5, 1, 62] },
    { type: 'checkpoint', pos: [0, 1.5, -115], order: 1, width: 12.5, sign: 'South St.' },
    { type: 'traffic_light', pos: [0, 1.5, -128], width: span(12.5), cycle: [2.6, 1, 2.6], offset: 1.5 },
    { type: 'sweeper', pos: [0, 1.5, -139], length: span(12.5), height: 0.7, speed: 1.7 },
    { type: 'spikes', pos: [-4.375, 1.5, -152], size: [8.75, 0.7, 2] },
    { type: 'spikes', pos: [4.375, 1.5, -159], size: [8.75, 0.7, 2] },

    // Cross street: 6 m hop. Block 4 (z -176 .. -236, top 1.5, road 10)
    { type: 'platform', pos: [0, 1, -206], size: [10, 1, 60] },
    { type: 'checkpoint', pos: [0, 1.5, -182], order: 2, width: 10, sign: 'Broad St.' },
    { type: 'sweeper', pos: [0, 1.5, -195], length: span(10), height: 0.7, speed: 1.8 },
    { type: 'sweeper', pos: [0, 1.5, -209], length: span(10), height: 0.7, speed: -2.0, phase: 1 },
    { type: 'traffic_light', pos: [0, 1.5, -221], width: span(10), cycle: [2.4, 0.9, 2.8], offset: 3 },
    { type: 'ramp', pos: [0, 1.5, -233], size: [7.5, 2, 6], angle: 0.35 },

    // Cross street: 7 m ramp jump. Block 5 (z -243 .. -304, top 2.5, road 12.5)
    { type: 'platform', pos: [0, 2, -273.5], size: [12.5, 1, 61] },
    { type: 'checkpoint', pos: [0, 2.5, -250], order: 3, width: 12.5, sign: 'Latona St.' },
    { type: 'spikes', pos: [0, 2.5, -261], size: [7, 0.7, 2] },
    { type: 'traffic_light', pos: [0, 2.5, -274], width: span(12.5), cycle: [2.2, 0.9, 2.8], offset: 0.5 },
    { type: 'sweeper', pos: [0, 2.5, -284], length: span(12.5), height: 0.7, speed: 2.1 },
    { type: 'finish', pos: [0, 2.5, -297], width: 12.5 },
  ],
};
