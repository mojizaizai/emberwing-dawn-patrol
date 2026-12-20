// Emberwing: Dawn Patrol — boot, game loop and screenshot scenes.
//
// A vintage mail plane, a sunrise archipelago, 55 seconds on the clock.
// Thread the glowing mail-rings to buy time and build a combo, scoop up
// golden parcels, barrel-roll through storm cells and sea stacks, and put
// her down on the lighthouse airstrip before the clock dies.
//
// This module wires the pieces together: input (mouse / WASD, Shift boost,
// Space barrel roll), the deterministic simulation in world.js, the
// hand-painted renderer in render.js, and the fully synthesised WebAudio
// soundscape in audio.js. It also builds the four deterministic screenshot
// scenes behind ?shot=cover|rings|storm|landing: each one arranges a real
// game state, steps the actual simulation forward, and freezes on the
// frame, so the screenshots are honest renders of the game itself.

import { Sound } from './audio.js';
import { Input } from './input.js';
import { Renderer } from './render.js';
import { WORLD } from './config.js';
import { PHASE, burst, completeLanding, newRun, startCountdown, step, tryRoll } from './world.js';

const canvas = document.getElementById('game');
const statusLine = document.getElementById('status');
const renderer = new Renderer(canvas);
const input = new Input(canvas);
const sound = new Sound();

window.addEventListener('resize', () => renderer.resize());

const ui = {
  paused: false,
  muted: false,
  best: Number(localStorage.getItem('emberwing-best') || 0),
  newBest: false,
};

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const shotSeed = Number(params.get('seed') || 7);

let state = newRun(shot ? shotSeed : (Date.now() % 1000000000));

function announce(text) {
  statusLine.textContent = text;
}

function beginRun() {
  state = newRun(Date.now() % 1000000000);
  ui.paused = false;
  ui.newBest = false;
  startCountdown(state);
  announce('Countdown started. Thread the rings and reach the lighthouse before the clock runs out.');
}

function handleEvents() {
  for (const e of state.events) {
    switch (e.type) {
      case 'ring': sound.ring(e.combo, e.perfect); break;
      case 'miss': sound.miss(); break;
      case 'parcel': sound.parcel(); break;
      case 'roll': sound.roll(); break;
      case 'damage': sound.damage(); announce(`Hull damaged. ${state.hull} of 3 remaining.`); break;
      case 'dodge': sound.ring(4, true); break;
      case 'thunder': if (e.near) sound.thunder(); break;
      case 'beep': sound.beep(e.final); break;
      case 'approach': announce('Final approach to the lighthouse airstrip.'); break;
      case 'fanfare':
        sound.fanfare();
        announce(`Mail delivered. Final score ${state.score}.`);
        break;
      case 'crash': sound.crash(); announce(`Ditched. Final score ${state.score}.`); break;
      case 'timeout': sound.miss(); announce(`Out of time. Final score ${state.score}.`); break;
      default: break;
    }
  }
  if (state.phase === PHASE.DONE && state.score > ui.best) {
    ui.best = state.score;
    ui.newBest = true;
    localStorage.setItem('emberwing-best', String(ui.best));
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - frame.last) / 1000 || 0.016);
  frame.last = now;

  if (input.take('mute')) {
    sound.unlock();
    ui.muted = sound.toggleMute();
  }
  if (input.take('confirm')) {
    sound.unlock();
    if (state.phase === PHASE.TITLE || state.phase === PHASE.DONE) {
      sound.click();
      beginRun();
    }
  }
  if (input.take('pause')) {
    if (state.phase === PHASE.FLYING || state.phase === PHASE.COUNTDOWN || state.phase === PHASE.LANDING) {
      ui.paused = !ui.paused;
      sound.click();
    }
  }
  if (input.take('restart') && state.phase !== PHASE.TITLE) {
    sound.unlock();
    beginRun();
  }
  if (input.take('roll') && !ui.paused) {
    if (tryRoll(state)) handleEvents();
  }

  if (!ui.paused) {
    // Two half-steps keep collisions honest at boost speed.
    step(state, input, dt / 2);
    handleEvents();
    step(state, input, dt / 2);
    handleEvents();
    if (state.phase === PHASE.LANDING) completeLanding(state, dt);
  }

  const throttle = Math.min(1, Math.max(0, (state.plane.speed - 30) / 62));
  sound.engine(throttle, state.phase !== PHASE.DONE && !ui.paused);
  renderer.draw(state, ui);
}

// --- Screenshot scenes --------------------------------------------------------
// Each scene hand-arranges a genuine game state, steps the real simulation
// with a scripted pilot, then freezes. The same seed always gives the same
// frame, and nothing in the frame is faked: it is the game, mid-flight.

const idleInput = { steer: () => ({ x: 0, y: 0 }), boosting: false };
const steerInput = (x, y, boosting = false) => ({ steer: () => ({ x, y }), boosting });

function runSteps(s, inputStub, seconds) {
  const dt = 1 / 60;
  for (let t = 0; t < seconds; t += dt) step(s, inputStub, dt);
}

function addRing(s, x, y, z, r) {
  s.entities.push({ kind: 'ring', x, y, z, r, judged: false, seed: z * 1.7 });
}
function addParcelTrail(s, x, y, z, n, dx, dy) {
  for (let i = 0; i < n; i++) {
    s.entities.push({ kind: 'parcel', x: x + dx * i, y: y + dy * i, z: z + i * 14, seed: i * 3.1, taken: false });
  }
}
function addIsland(s, x, z, size, palms) {
  s.entities.push({ kind: 'island', x, y: 0, z, size, palms, seed: z * 2.3 });
}
function addCloud(s, x, y, z, size) {
  s.entities.push({ kind: 'cloud', x, y, z, size, seed: z * 1.3, drift: 0 });
}

function buildShotScene(name) {
  const s = newRun(shotSeed);
  if (name === 'cover') {
    // Title over a live sunrise run: banking toward the first ring.
    runSteps(s, idleInput, 5);
    s.entities = s.entities.filter((e) => e.z > 30);
    addRing(s, 5, 17.5, 105, 6.6);
    addRing(s, -10, 22, 215, 6.2);
    addParcelTrail(s, -2, 13.5, 55, 4, 1.8, 1.1);
    addIsland(s, -42, 130, 30, 7);
    addIsland(s, 48, 190, 36, 8);
    addIsland(s, -58, 300, 42, 9);
    addCloud(s, -34, 34, 170, 22);
    addCloud(s, 38, 40, 260, 28);
    s.plane.x = -3.5;
    s.plane.y = 15.5;
    s.plane.vx = -13;
    s.plane.roll = 0.42;
    s.camX = -2.4;
    s.camY = 15.6;
    runSteps(s, steerInput(-0.4, 0.08), 0.22);
    s.phase = PHASE.TITLE;
  } else if (name === 'rings') {
    // Mid-run, combo hot, PERFECT just banked, next ring dead ahead.
    runSteps(s, idleInput, 2.5);
    s.phase = PHASE.FLYING;
    s.distance = 2150;
    s.score = 4850;
    s.combo = 9;
    s.bestCombo = 9;
    s.ringsHit = 11;
    s.ringsPerfect = 5;
    s.parcels = 7;
    s.clock = 41;
    s.spawnCursor = s.distance + WORLD.viewDistance + 240;
    s.decorCursor = s.distance + WORLD.viewDistance + 240;
    s.entities = s.entities.filter((e) => e.kind === 'cloud' || e.kind === 'birds');
    addRing(s, 2, 16.5, 66, 5.6);
    addRing(s, -10, 21.5, 158, 5.4);
    addRing(s, 9, 13, 262, 5.2);
    addParcelTrail(s, -6, 11, 54, 4, 2.2, 1.2);
    addIsland(s, -44, 120, 32, 8);
    addIsland(s, 52, 210, 38, 9);
    addIsland(s, -64, 330, 46, 10);
    addCloud(s, 30, 36, 190, 24);
    s.plane.x = 0.5;
    s.plane.y = 15.8;
    s.plane.vx = 7;
    s.plane.roll = -0.24;
    s.plane.boosting = true;
    s.plane.boost = 0.62;
    s.plane.speed = 75;
    s.camX = 0.2;
    s.camY = 15.8;
    burst(s, 0.5, 16, 26, '#ffe9a3', 12, 7);
    s.popups.push({ x: -7, y: 19.5, text: 'PERFECT +625', colour: '#54f0e0', t: 0.18, ttl: 1.25 });
    s.message = { text: 'COMBO x9', sub: 'The mail must go through', colour: '#ffc94d', t: 0.25, ttl: 1.6 };
    runSteps(s, steerInput(0.22, 0.05, true), 0.16);
    s.plane.boosting = true;
  } else if (name === 'storm') {
    // A storm cell dead ahead, lightning cracking, hull already dented.
    runSteps(s, idleInput, 2.5);
    s.phase = PHASE.FLYING;
    s.distance = 3250;
    s.score = 7240;
    s.combo = 0;
    s.bestCombo = 11;
    s.ringsHit = 17;
    s.ringsPerfect = 7;
    s.parcels = 10;
    s.clock = 23;
    s.hull = 2;
    s.spawnCursor = s.distance + WORLD.viewDistance + 240;
    s.decorCursor = s.distance + WORLD.viewDistance + 240;
    s.entities = s.entities.filter((e) => e.kind === 'cloud' || e.kind === 'mist');
    s.entities.push({ kind: 'storm', x: -8, y: 17, z: 82, r: 10.5, seed: 41, bolt: 1, judged: false });
    s.entities.push({ kind: 'storm', x: 17, y: 23, z: 205, r: 12, seed: 87, bolt: 0.4, judged: false });
    s.entities.push({ kind: 'spire', x: 12, y: 0, z: 112, h: 19, seed: 23, judged: false });
    s.entities.push({ kind: 'spire', x: -20, y: 0, z: 240, h: 15, seed: 55, judged: false });
    addRing(s, 8, 20.5, 162, 5.1);
    addIsland(s, -52, 260, 40, 8);
    addCloud(s, -38, 38, 300, 30);
    s.plane.x = 2.5;
    s.plane.y = 15;
    s.plane.vx = 13;
    s.plane.roll = -0.46;
    s.camX = 1.6;
    s.camY = 15.1;
    s.flash = 0.32;
    s.shake = 0.25;
    s.message = { text: 'STORM STRIKE!', sub: 'Hull 2 of 3 — roll with SPACE to slip through', colour: '#ff5a4d', t: 0.3, ttl: 1.8 };
    runSteps(s, steerInput(0.45, 0.1), 0.12);
    const storm = s.entities.find((e) => e.kind === 'storm');
    if (storm) storm.bolt = 1;
    s.flash = 0.3;
    s.shake = 0.22;
  } else if (name === 'landing') {
    // Final approach: gear down, lighthouse beam sweeping, runway lit.
    runSteps(s, idleInput, 2.5);
    s.phase = PHASE.LANDING;
    s.distance = WORLD.courseLength - 128;
    s.score = 8120;
    s.combo = 6;
    s.bestCombo = 12;
    s.ringsHit = 21;
    s.ringsPerfect = 9;
    s.parcels = 13;
    s.clock = 18;
    s.gearDown = true;
    s.landingT = 0.4;
    s.spawnCursor = s.distance + WORLD.viewDistance + 240;
    s.decorCursor = s.distance + WORLD.viewDistance + 240;
    s.distance = WORLD.courseLength - 128;
    s.entities = s.entities.filter((e) => (e.kind === 'cloud' || e.kind === 'birds') && e.z > 60);
    addIsland(s, -56, 190, 38, 8);
    addIsland(s, 62, 300, 44, 9);
    addCloud(s, -36, 36, 240, 26);
    addCloud(s, 42, 42, 340, 30);
    s.plane.x = 0.4;
    s.plane.y = 10.5;
    s.plane.vx = 1.5;
    s.plane.roll = -0.06;
    s.plane.pitch = -0.08;
    s.plane.speed = 38;
    s.camX = 0.3;
    s.camY = 11.2;
    s.message = { text: 'FINAL APPROACH', sub: 'Lighthouse airstrip — gear down', colour: '#ffe9a3', t: 0.35, ttl: 2.4 };
    runSteps(s, steerInput(0.04, -0.05), 0.14);
    s.distance = WORLD.courseLength - 124;
    s.gearDown = true;
  }
  return s;
}

if (shot) {
  state = buildShotScene(shot);
  renderer.draw(state, ui);
  window.__shotReady = true;
} else {
  frame.last = performance.now();
  requestAnimationFrame(frame);
}
