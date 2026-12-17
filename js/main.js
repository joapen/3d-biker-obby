import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { InputManager } from './core/InputManager.js';
import { TouchControls } from './core/TouchControls.js';
import { GameState, STATES } from './core/GameState.js';
import { CameraRig } from './core/CameraRig.js';
import { AudioManager } from './core/AudioManager.js';
import { Voice } from './core/Voice.js';
import { Hud } from './core/Hud.js';
import { Leaderboard } from './core/Leaderboard.js';
import { ScoreScreen } from './core/ScoreScreen.js';
import { Progress } from './core/Progress.js';
import { QuizManager } from './core/QuizManager.js';
import { questionBank } from './quiz/banks.js';
import { quizAnswerPoints, quizRunPoints } from './core/Scoring.js';
import { Biker } from './entities/Biker.js';
import { Champion } from './entities/Champion.js';
import { PhaseManager, PHASES } from './world/PhaseManager.js';
import { BIOMES } from './world/BiomeFactory.js';

// ---------------------------------------------------------------------------
// Renderer / scene setup
// ---------------------------------------------------------------------------

const container = document.getElementById('game-container');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.45, 0.4, 0.92);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------------------------------------------------------------------------
// Systems
// ---------------------------------------------------------------------------

const input = new InputManager();
const gameState = new GameState();
// On-screen buttons on phones and tablets only; turning a phone upright pauses the ride.
const touch = new TouchControls(input, {
  onPortrait: () => {
    if (gameState.is(STATES.PLAYING)) gameState.setState(STATES.PAUSED);
  },
});
const hud = new Hud();
const audio = new AudioManager();
const voice = new Voice(); // spoken Spanish wipeout lines (browser speech)
const phases = new PhaseManager(scene);
const biker = new Biker(scene);
const champion = new Champion(scene); // the rider on foot, for finish celebrations
const cameraRig = new CameraRig(camera, { maxSpeed: biker.cfg.maxSpeed });
const leaderboard = new Leaderboard();
// Progress + WordPress plugin bridge (reportRun / saveData / loadData), localStorage fallback.
const progress = new Progress(PHASES);
// No name prompt: the WordPress player (when the host sends a profile) names the local leaderboard row.
const scoreScreen = new ScoreScreen(leaderboard, PHASES, { playerName: () => progress.playerName });

// Checkpoint quiz (phases with `checkpointQuiz: true`): a right answer puts the
// rider back on the bike at the checkpoint, a wrong one shows another question.
const fmtPts = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '');
const quiz = new QuizManager({
  // Scores the answer (Scoring.js: +20 correct, −10 wrong, max −40 a run, × difficulty)
  // and returns the label shown in the quiz feedback line.
  onAnswer: (correct) => {
    const pts = quizAnswerPoints(correct, gameState.quizWrong, phases.current?.difficulty);
    if (correct) gameState.quizCorrect += 1;
    else gameState.quizWrong += 1;
    return fmtPts(pts);
  },
  onCorrect: () => {
    const pts = quizAnswerPoints(true, 0, phases.current?.difficulty);
    hud.toast(`${fmtPts(pts)} Quiz bonus!`, 'cool', 1100);
    audio.checkpoint();
    respawn(); // restart from a standstill at the checkpoint just reached
    gameState.setState(STATES.PLAYING);
  },
  onWrong: () => audio.crash(),
});

// Finish celebration (phases with `finale: { celebration: true }`): the bike
// rolls to a stop, the rider hops off and jumps with arms raised while the
// camera circles and the victory fanfare plays, then the results appear.
const CELEBRATION = { maxRollOut: 2.5, dance: 5.5, skipAfter: 1.5 };
const IDLE_INPUT = { throttle: 0, steer: 0, hasBufferedJump: false, consumeJump() {} };
let celebration = null; // { t, dismountAt }

function startCelebration() {
  celebration = { t: 0, dismountAt: -1 };
  audio.victory(phases.current.finale?.music, phases.current.finale?.fanfare);
  hud.toast(phases.current.finale?.message ?? 'Champion!', 'cool', 3200);
  gameState.setState(STATES.CELEBRATING);
}

function dismount() {
  biker.speed = 0;
  biker.rider.visible = false;
  // Stand beside the bike, facing back down the course (toward the city).
  const right = new THREE.Vector3(Math.cos(biker.heading), 0, -Math.sin(biker.heading));
  champion.show(biker.position.clone().addScaledVector(right, 1.1), biker.heading + Math.PI);
  cameraRig.startOrbit(champion.focus);
  celebration.dismountAt = celebration.t;
}

function updateCelebrating(dt) {
  phases.update(dt);
  const c = celebration;
  c.t += dt;
  if (c.dismountAt < 0) {
    // Brake hard and roll to a stop, still riding (walls and ground still apply).
    biker.speed = Math.max(0, biker.speed - 24 * dt);
    biker.update(dt, IDLE_INPUT, phases);
    if ((biker.speed < 0.3 && biker.isGrounded) || c.t > CELEBRATION.maxRollOut) dismount();
  } else {
    champion.update(dt);
  }
  const done = c.dismountAt >= 0 && c.t - c.dismountAt > CELEBRATION.dance;
  if (done || (c.t > CELEBRATION.skipAfter && input.wasPressed('confirm'))) {
    gameState.setState(STATES.LEVEL_COMPLETE);
  }
}

const RESPAWN_DELAY = { hazard: 1.0, lava: 1.0, fall: 0.6 };
let respawnTimer = -1;
let airTime = 0;
let lastSurface = null; // surface effect under the bike last frame (wax, sand)
let runDistance = 0; // metres ridden this run, reported to the plugin as distanceKm

function startPhase(index) {
  const phase = phases.load(index);
  audio.preloadTrack(phase.finale?.music); // optional victory music file
  quiz.setQuestions(questionBank(phase.quizBank)); // e.g. Sevilla asks only Sevilla questions
  hud.setPhase(phase);
  hud.setSelectedWorld(index);
  resetRun();
}

function resetRun() {
  quiz.resetRun();
  audio.stopFanfare();
  phases.restart();
  const spawn = phases.spawn;
  gameState.resetRun(spawn.position, spawn.heading);
  runDistance = 0;
  respawn();
}

function respawn() {
  const cp = gameState.activeCheckpoint;
  biker.reset(cp.position, cp.heading);
  champion.hide();
  celebration = null;
  input.reset();
  cameraRig.snapTo(biker);
  respawnTimer = -1;
  airTime = 0;
}

function wipeout(cause) {
  biker.crash(cause);
  gameState.registerDeath(cause);
  respawnTimer = RESPAWN_DELAY[cause] ?? 1.0;
  voice.wipeout(cause);
  if (cause !== 'fall') {
    audio.crash();
    cameraRig.addShake(0.8);
  }
  const msg = {
    fall: 'Fell off!', lava: 'Toasted!', spikes: 'Spiked!', sweeper: 'Swept!', red_light: 'Ran the red!',
    football: 'Own goal!', barrier: 'Fenced in!', bollard: 'Bollard!', carriage: 'Watch the horse!',
  }[cause] ?? 'Wipeout!';
  hud.toast(msg, 'danger', 900);
}

function play() {
  audio.unlock();
  if (touch.isPortrait) return; // the rotate screen is up; ride once the phone is sideways
  if (gameState.is(STATES.MENU) || gameState.is(STATES.LEVEL_COMPLETE) || gameState.is(STATES.GAME_OVER)) {
    if (!gameState.is(STATES.MENU)) resetRun();
  }
  gameState.setState(STATES.PLAYING);
}

// ---------------------------------------------------------------------------
// UI wiring
// ---------------------------------------------------------------------------

gameState.on('change', ({ next }) => {
  hud.showScreen(next);
  touch.setState(next);
});
gameState.on('checkpoint', () => {
  audio.checkpoint();
  hud.toast('Checkpoint!', 'cool');
});

document.getElementById('btn-start').addEventListener('click', play);

// World picker on the start screen: one card per phase in PHASES. Picking a
// world loads it behind the menu as a live preview; Ride starts it.
hud.buildWorldPicker(
  PHASES.map((p) => ({ name: p.name, difficulty: p.difficulty, biome: BIOMES[p.biome]?.name ?? p.biome })),
  (index) => {
    if (index !== phases.index) startPhase(index);
  },
);

function toMenu() {
  resetRun();
  gameState.setState(STATES.MENU);
}
document.getElementById('btn-menu-pause').addEventListener('click', toMenu);
document.getElementById('btn-menu-complete').addEventListener('click', toMenu);
document.getElementById('btn-resume').addEventListener('click', () => gameState.setState(STATES.PLAYING));
document.getElementById('btn-restart').addEventListener('click', () => {
  resetRun();
  gameState.setState(STATES.PLAYING);
});
document.getElementById('btn-replay').addEventListener('click', play);
document.getElementById('btn-leaderboard-menu').addEventListener('click', () => scoreScreen.openLeaderboard());
document.getElementById('btn-leaderboard-complete').addEventListener('click', () => scoreScreen.openLeaderboard());
document.getElementById('btn-retry').addEventListener('click', play);
document.getElementById('btn-next').addEventListener('click', () => {
  if (!phases.hasNext()) return;
  startPhase(phases.index + 1);
  gameState.setState(STATES.PLAYING);
});
// Buttons shouldn't keep keyboard focus (Space would re-click them).
for (const b of document.querySelectorAll('button')) b.addEventListener('mouseup', () => b.blur());

function handleGlobalKeys() {
  if (scoreScreen.isLeaderboardOpen) {
    if (input.wasPressed('pause')) scoreScreen.closeLeaderboard();
    return;
  }
  if (input.wasPressed('confirm')) {
    if (gameState.is(STATES.MENU) || gameState.is(STATES.LEVEL_COMPLETE) || gameState.is(STATES.GAME_OVER)) play();
  }
  if (input.wasPressed('pause')) {
    if (gameState.is(STATES.PLAYING)) gameState.setState(STATES.PAUSED);
    else if (gameState.is(STATES.PAUSED)) gameState.setState(STATES.PLAYING);
  }
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------

const clock = new THREE.Clock();

function updatePlaying(dt) {
  gameState.tick(dt);
  phases.update(dt);
  biker.update(dt, input, phases);
  if (!biker.crashed) runDistance += Math.abs(biker.speed) * dt;

  if (input.wasPressed('respawn')) {
    if (!biker.crashed) gameState.registerDeath('reset');
    voice.wipeout('reset');
    respawn();
    return;
  }

  // Name a slippery or slow surface the first time the rider rolls onto it.
  const surfaceKind = biker.surface?.kind ?? null;
  if (surfaceKind && surfaceKind !== lastSurface) {
    const tip = { wax: 'Slippery wax!', sand: 'Deep sand!' }[surfaceKind];
    if (tip) hud.toast(tip, 'cool', 800);
  }
  lastSurface = surfaceKind;

  // Audio / juice from biker events.
  if (biker.justJumped) audio.jump();
  if (!biker.isGrounded && !biker.crashed) airTime += dt;
  if (biker.justLanded) {
    audio.land(biker.landingImpact);
    if (biker.landingImpact > 0.45) cameraRig.addShake(biker.landingImpact * 0.5);
    if (airTime > 1.1) hud.toast(airTime > 1.6 ? 'Huge Air!' : 'Big Air!', 'cool', 900);
    airTime = 0;
  }

  for (const ev of phases.checkInteractions(biker)) {
    switch (ev.type) {
      case 'fall':
        wipeout('fall');
        break;
      case 'hazard':
        wipeout({
          lava: 'lava', spikes: 'spikes', sweeper: 'sweeper', traffic_light: 'red_light',
          rolling_balls: 'football', fan_barriers: 'barrier', bollards: 'bollard', carriage: 'carriage',
        }[ev.obstacle.kind] ?? 'hazard');
        break;
      case 'checkpoint':
        ev.obstacle.activate();
        if (gameState.setCheckpoint(ev.obstacle.order, ev.obstacle.respawnPoint, ev.obstacle.heading)
            && phases.current.checkpointQuiz) {
          gameState.setState(STATES.QUIZ);
          quiz.open();
          return; // world stays frozen until the question is answered
        }
        break;
      case 'boost':
        if (biker.boostTimer <= 0.9) {
          biker.applyBoost(ev.obstacle.boostSpeed);
          audio.boost();
          hud.toast('Boost!', 'cool', 700);
        }
        break;
      case 'finish':
        {
          const run = {
            phase: phases.current,
            time: gameState.runTime,
            deaths: gameState.deaths,
            quizCorrect: gameState.quizCorrect,
            quizWrong: gameState.quizWrong,
          };
          const result = scoreScreen.showResult(run);
          progress.recordFinish({
            ...run, score: result.score, distanceKm: runDistance / 1000, controls: touch.enabled ? 'touch' : 'keyboard',
          });
        }
        hud.showComplete({
          phase: phases.current,
          time: gameState.runTime,
          deaths: gameState.deaths,
          hasNext: phases.hasNext(),
        });
        if (phases.current.finale?.celebration) {
          startCelebration();
          return;
        }
        audio.finish();
        gameState.setState(STATES.LEVEL_COMPLETE);
        break;
    }
  }

  if (respawnTimer >= 0) {
    respawnTimer -= dt;
    if (respawnTimer < 0) respawn();
  }
}

function frame() {
  requestAnimationFrame(frame);
  // Clamp so a background tab never causes physics tunnelling.
  const dt = Math.min(clock.getDelta(), 0.05);
  input.update(dt);
  handleGlobalKeys();

  if (gameState.is(STATES.PLAYING)) {
    updatePlaying(dt);
  } else if (gameState.is(STATES.CELEBRATING)) {
    updateCelebrating(dt);
  } else if (gameState.is(STATES.MENU)) {
    phases.update(dt); // keep the course alive behind the start screen
  }

  const speedRatio = cameraRig.update(dt, biker);
  phases.biome?.followTarget(biker.position);
  hud.update({
    speed: biker.speed,
    speedRatio: gameState.is(STATES.PLAYING) ? speedRatio : 0,
    runTime: gameState.runTime,
    deaths: gameState.deaths,
    checkpoint: gameState.checkpointIndex,
    checkpointTotal: phases.checkpointCount,
    nextTarget: phases.nextTarget(biker.position, gameState.checkpointIndex),
    boosting: biker.boostTimer > 0,
    quizPoints: phases.current?.checkpointQuiz
      ? quizRunPoints(gameState.quizCorrect, gameState.quizWrong, phases.current.difficulty)
      : null,
  });
  audio.setEngine(speedRatio, input.throttle, gameState.is(STATES.PLAYING) && !biker.crashed);

  composer.render(dt);
  input.endFrame();
}

startPhase(0);
hud.showScreen(gameState.state);
touch.setState(gameState.state);
hud.setWorldBests(PHASES, progress);
progress.onChange(() => hud.setWorldBests(PHASES, progress));
progress.load(); // async; never rejects, falls back to local progress
frame();

// Handy for debugging from the console.
window.__game = { scene, champion, audio, voice, quiz, leaderboard, scoreScreen, progress, touch, biker, phases, gameState, input, cameraRig, startPhase, respawn };
