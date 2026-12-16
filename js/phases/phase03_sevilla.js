/**
 * Phase 3 - "Sevilla" (difficulty: medium)
 * Westward along Avenida Eduardo Dato, from the football stadium to the top
 * of the Puente de San Bernardo, with the Giralda on the skyline ahead.
 * Road widths match the other phases (12.5 m); the 'sevilla' biome adds a
 * 3 m sidewalk on each side. Street-spanning Sevilla obstacles take the ROAD
 * width and add the sidewalks themselves (see js/world/obstacles/sevilla.js).
 *
 * The biome themes each stretch by the checkpoints it lies between:
 *   start .. checkpoint 1   Sevilla FC (red-and-white bunting, flags, stadium)
 *   checkpoint 1 .. 2       Semana Santa decoration (decoration only, never an obstacle)
 *   checkpoint 2 .. finish  Feria (lantern strings, Feria gate, mantones)
 *
 *  1. Stadium: rolling footballs, turnstile, fan barriers, more footballs
 *  2. Cross-street hop -> Av. Luis de Morales checkpoint
 *  3. Candle-wax slide, chair-row chicane, rising bollards, traffic light, ramp
 *  4. Cross-street jump -> Av. de la Buhaira checkpoint (Feria gate)
 *  5. Horse carriage, fair ride sweeper, albero sand before the ramp
 *  6. Cross-street jump -> Calle Porta Coeli checkpoint, fair ride, carriage
 *  7. Fairground swing over the gap to the bridge
 *  8. Up the Puente de San Bernardo, past a carriage, ramp over the bridge
 *     works and the finish gate on top, with the Giralda behind it.
 */
const ROAD = 12.5;

export const phase03 = {
  id: 3,
  name: 'Sevilla',
  difficulty: 'medium',
  parTime: 42, // seconds; ~a good run (~35 s with a wait or two) + 20%
  biome: 'sevilla',
  checkpointQuiz: true,
  quizBank: 'sevilla', // questions about Sevilla city (js/quiz/questions_sevilla.js)
  spawnPoint: { x: 0, y: 0.6, z: 0 },
  spawnHeading: 0,
  fallThresholdY: -15,
  // No music file: the built-in, original sevillana-style piece plays.
  finale: { celebration: true, message: '¡Olé! Top of San Bernardo!', fanfare: 'sevillana' },
  segments: [
    // 1. Sevilla FC stretch (z 5 .. -60, top 0.5)
    { type: 'platform', pos: [0, 0, -27.5], size: [ROAD, 1, 65] },
    { type: 'rolling_balls', pos: [0, 0.5, -15], width: ROAD, count: 3, radius: 0.8, speed: 5 },
    { type: 'sweeper', look: 'turnstile', pos: [0, 0.5, -28], length: ROAD + 6, height: 0.7, speed: 1.5 },
    { type: 'fan_barriers', pos: [0, 0.5, -40], width: ROAD, gap: 5, speed: 0.9 },
    { type: 'rolling_balls', pos: [0, 0.5, -52], width: ROAD, count: 3, radius: 0.8, speed: -6, offset: 3 },

    // 2. Cross street: 6 m hop. Semana Santa stretch (z -66 .. -128, top 1.5)
    { type: 'platform', pos: [0, 1, -97], size: [ROAD, 1, 62] },
    { type: 'checkpoint', pos: [0, 1.5, -72], order: 1, width: ROAD, sign: 'Av. Luis de Morales', signStyle: { width: 5.6, height: 0.9 } },
    { type: 'wax', pos: [0, 1.5, -81], size: [ROAD, 0, 7] },
    // Chair-row chicane: a gap on the right, then on the left.
    { type: 'chairs', pos: [-3.625, 1.5, -90], length: 11.25, rows: 2 },
    { type: 'chairs', pos: [3.625, 1.5, -98], length: 11.25, rows: 2 },
    { type: 'bollards', pos: [0, 1.5, -106], width: ROAD, cycle: [2.2, 0.5, 2, 0.5], offset: 0 },
    { type: 'traffic_light', pos: [0, 1.5, -114], width: ROAD + 6, cycle: [2.6, 1, 2.4], offset: 1 },
    { type: 'ramp', pos: [0, 1.5, -124], size: [7.5, 2, 6], angle: 0.35 },

    // 3. Cross street: 7 m ramp jump. Feria stretch (z -135 .. -199, top 2.5)
    { type: 'platform', pos: [0, 2, -167], size: [ROAD, 1, 64] },
    { type: 'checkpoint', pos: [0, 2.5, -141], order: 2, width: ROAD, sign: 'Av. de la Buhaira', signStyle: { width: 5.4, height: 0.9 } },
    { type: 'carriage', pos: [0, 2.5, -154], width: ROAD, speed: 0.75 },
    { type: 'sweeper', look: 'ride', pos: [0, 2.5, -167], length: ROAD + 6, height: 0.7, speed: 1.9 },
    { type: 'sand', pos: [0, 2.5, -178], size: [ROAD, 0, 6], maxSpeed: 10 },
    { type: 'ramp', pos: [0, 2.5, -193], size: [7.5, 2, 6], angle: 0.35 },

    // 4. Cross street: 7 m ramp jump (z -206 .. -250, top 3.5)
    { type: 'platform', pos: [0, 3, -228], size: [ROAD, 1, 44] },
    { type: 'checkpoint', pos: [0, 3.5, -212], order: 3, width: ROAD, sign: 'Calle Porta Coeli', signStyle: { width: 5.4, height: 0.9 } },
    { type: 'sweeper', look: 'ride', pos: [0, 3.5, -224], length: ROAD + 6, height: 0.7, speed: -2.0, phase: 1 },
    { type: 'carriage', pos: [0, 3.5, -238], width: ROAD, speed: 0.9, phase: 2 },

    // 5. Fairground swing shuttles over the gap (z -250 .. -272) to the bridge.
    { type: 'moving_platform', look: 'swing', start: [0, 3, -254], end: [0, 3, -266], size: [7.5, 1, 7], speed: 0.8, phase: -Math.PI / 2, frameWidth: 20 },

    // 6. Puente de San Bernardo: deck rises 6 m over 40 m (z -272 .. -312), then
    //    a level top with a carriage and a ramp over the bridge works gap
    //    (z -332 .. -339) to the last span and the finish.
    { type: 'bridge', pos: [0, 3.5, -272], width: ROAD, length: 40, rise: 6, flat: 20, works: 'end' },
    { type: 'carriage', pos: [0, 9.5, -318], width: ROAD, range: ROAD / 2 + 2, speed: 0.85, phase: 0.5 },
    { type: 'ramp', pos: [0, 9.5, -329], size: [7.5, 2, 6], angle: 0.33 },
    { type: 'bridge', pos: [0, 9.5, -339], width: ROAD, flat: 28, works: 'start' },
    { type: 'finish', pos: [0, 9.5, -352], width: 10 },
  ],
};
