// The simulation: one dawn mail run across the archipelago.
//
// You take off into the sunrise with 55 seconds on the clock and 4.7 km of
// island chain ahead. Glowing mail-rings hang over the water — thread one
// and it pays points, adds time, and grows your combo; thread it dead
// centre for a PERFECT. Golden parcels are worth a quick detour. Storm
// cells and sea stacks cost hull (three hits and you ditch), unless you
// barrel-roll through them. Reach the lighthouse airstrip before the clock
// dies and the remaining seconds and hull convert to bonus points.
//
// Everything is deterministic for a given seed (a small mulberry32 PRNG),
// which is what makes the screenshot scenes reproducible, and the update
// step is pure simulation: rendering and sound only read the state and the
// event list it emits.

import { PLANE, SCORE, WORLD } from './config.js';
import { clamp, lerp } from './input.js';

export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const PHASE = {
  TITLE: 'title',
  COUNTDOWN: 'countdown',
  FLYING: 'flying',
  LANDING: 'landing',
  DONE: 'done',
};

export function newRun(seed) {
  const rng = makeRng(seed);
  const state = {
    rng,
    phase: PHASE.TITLE,
    time: 0, // seconds since the run object was made (drives animation)
    countdown: 3.2,
    clock: WORLD.startTime,
    distance: 0,
    score: 0,
    combo: 0,
    bestCombo: 0,
    ringsHit: 0,
    ringsPerfect: 0,
    ringsMissed: 0,
    parcels: 0,
    hull: PLANE.hull,
    plane: {
      x: 0,
      y: 15,
      vx: 0,
      vy: 0,
      roll: 0, // bank angle, radians
      pitch: 0,
      rollAnim: 0, // 0..1 progress through a barrel roll, 0 when not rolling
      rollDir: 1,
      rollCooldown: 0,
      invuln: 0,
      boost: 1, // 0..1 meter
      boosting: false,
      speed: PLANE.baseSpeed,
      heading: 90, // degrees, compass
    },
    camX: 0,
    camY: 15,
    shake: 0,
    flash: 0, // red damage vignette, 0..1
    entities: [],
    particles: [],
    popups: [],
    events: [],
    spawnCursor: 90, // distance at which the next course feature appears
    decorCursor: 0,
    finishBonus: null,
    outcome: null, // 'landed' | 'ditched' | 'timeout'
    message: null, // { text, sub, t, ttl, colour }
  };
  // Pre-fill the visible stretch so the title screen already flies over a
  // living archipelago.
  while (state.decorCursor < WORLD.viewDistance) spawnDecor(state, state.decorCursor);
  return state;
}

/** 0 at takeoff, 1 at the lighthouse: drives speed and difficulty. */
export function progress(state) {
  return clamp(state.distance / WORLD.courseLength, 0, 1);
}

function emit(state, type, data = {}) {
  state.events.push({ type, ...data });
}

export function say(state, text, sub = '', colour = '#fff6e0', ttl = 1.5) {
  state.message = { text, sub, colour, t: 0, ttl };
}

// --- Spawning ---------------------------------------------------------------

function spawnDecor(state, atDistance) {
  const rng = state.rng;
  const z = atDistance - state.distance;
  const roll = rng();
  if (roll < 0.34) {
    // Island off to one side, never blocking the corridor centre.
    const side = rng() < 0.5 ? -1 : 1;
    state.entities.push({
      kind: 'island',
      x: side * (30 + rng() * 46),
      y: 0,
      z,
      size: 14 + rng() * 22,
      palms: 3 + Math.floor(rng() * 6),
      seed: rng() * 1000,
    });
  } else if (roll < 0.72) {
    state.entities.push({
      kind: 'cloud',
      x: (rng() * 2 - 1) * 70,
      y: 26 + rng() * 30,
      z,
      size: 10 + rng() * 20,
      seed: rng() * 1000,
      drift: (rng() - 0.5) * 1.6,
    });
  } else if (roll < 0.84) {
    state.entities.push({
      kind: 'birds',
      x: (rng() * 2 - 1) * 44,
      y: 24 + rng() * 14,
      z,
      count: 5 + Math.floor(rng() * 5),
      seed: rng() * 1000,
      drift: (rng() < 0.5 ? -1 : 1) * (2.5 + rng() * 2),
    });
  } else {
    // A low wisp of sea mist hugging the water.
    state.entities.push({
      kind: 'mist',
      x: (rng() * 2 - 1) * 40,
      y: 1.5 + rng() * 2.5,
      z,
      size: 16 + rng() * 26,
      seed: rng() * 1000,
      drift: (rng() - 0.5) * 1.2,
    });
  }
  state.decorCursor = atDistance + 26 + rng() * 44;
}

/** Course features: the rings, parcels and hazards the run is scored on. */
function spawnFeature(state, atDistance) {
  const rng = state.rng;
  const p = progress(state);
  const z = atDistance - state.distance;
  const lastRing = [...state.entities].reverse().find((e) => e.kind === 'ring');
  const anchorX = lastRing ? lastRing.x : 0;
  const anchorY = lastRing ? lastRing.y : 15;

  // The next ring is always reachable from the previous one: its centre
  // wanders, but by less than the plane can cover in the gap.
  const reach = 15 + p * 6;
  const ringX = clamp(anchorX + (rng() * 2 - 1) * reach, WORLD.minX + 5, WORLD.maxX - 5);
  const ringY = clamp(anchorY + (rng() * 2 - 1) * 11, 8, 30);
  const ringR = lerp(6.6, 4.9, p) + (rng() - 0.5) * 0.7;
  state.entities.push({ kind: 'ring', x: ringX, y: ringY, z, r: ringR, judged: false, seed: rng() * 1000 });

  // A short trail of parcels often leads into or out of a ring.
  if (rng() < 0.55) {
    const n = 3 + Math.floor(rng() * 3);
    const dirX = (rng() - 0.5) * 1.6;
    const dirY = (rng() - 0.5) * 1.1;
    for (let i = 0; i < n; i++) {
      state.entities.push({
        kind: 'parcel',
        x: clamp(ringX + dirX * (i - n / 2) * 3.4, WORLD.minX + 2, WORLD.maxX - 2),
        y: clamp(ringY + dirY * (i - n / 2) * 3.4, 5, 33),
        z: z - 26 + i * 13,
        seed: rng() * 1000,
        taken: false,
      });
    }
  }

  // Hazards scale with progress: none in the gentle opening, then storm
  // cells, then sea stacks tall enough to matter.
  const hazardRoll = rng();
  if (p > 0.08 && hazardRoll < 0.16 + p * 0.3) {
    // Keep the storm off the ring's exact centre so a clean line exists.
    let sx = (rng() * 2 - 1) * 20;
    if (Math.abs(sx - ringX) < 11) sx = ringX + (sx < ringX ? -13 : 13);
    state.entities.push({
      kind: 'storm',
      x: clamp(sx, WORLD.minX, WORLD.maxX),
      y: 12 + rng() * 15,
      z: z - 34 - rng() * 26,
      r: 7.5 + rng() * 3.5,
      size: 19 + rng() * 8,
      seed: rng() * 1000,
      bolt: 0,
      judged: false,
    });
  } else if (p > 0.3 && hazardRoll < 0.62) {
    let sx = (rng() * 2 - 1) * 22;
    if (Math.abs(sx - ringX) < 9) sx = ringX + (sx < ringX ? -11 : 11);
    state.entities.push({
      kind: 'spire',
      x: clamp(sx, WORLD.minX - 4, WORLD.maxX + 4),
      y: 0,
      z: z - 30 - rng() * 30,
      h: 13 + rng() * 13,
      seed: rng() * 1000,
      judged: false,
    });
  }

  const gap = lerp(152, 118, p) + rng() * 34;
  state.spawnCursor = atDistance + gap;
}

// --- Particles and popups ---------------------------------------------------

export function burst(state, x, y, z, colour, count = 22, speed = 9) {
  for (let i = 0; i < count; i++) {
    const a = state.rng() * Math.PI * 2;
    const v = speed * (0.35 + state.rng() * 0.85);
    state.particles.push({
      x, y, z,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      vz: (state.rng() - 0.5) * 6,
      life: 0,
      ttl: 0.55 + state.rng() * 0.6,
      colour,
      size: 0.2 + state.rng() * 0.38,
    });
  }
}

function popup(state, x, y, text, colour) {
  state.popups.push({ x, y, text, colour, t: 0, ttl: 1.25 });
}

// --- The step -----------------------------------------------------------------

export function startCountdown(state) {
  state.phase = PHASE.COUNTDOWN;
  state.countdown = 3.2;
  state.lastBeep = 4;
}

export function step(state, input, dt) {
  state.time += dt;
  state.events.length = 0;
  const plane = state.plane;
  const p = progress(state);

  // Forward speed follows the difficulty curve plus boost.
  const cruise = lerp(PLANE.baseSpeed, PLANE.topSpeed, p);
  const wantBoost = input.boosting && plane.boost > 0.02 && state.phase === PHASE.FLYING;
  plane.boosting = wantBoost;
  if (wantBoost) plane.boost = clamp(plane.boost - PLANE.boostDrain * dt, 0, 1);
  else plane.boost = clamp(plane.boost + PLANE.boostRegen * dt, 0, 1);
  const targetSpeed = state.phase === PHASE.LANDING
    ? lerp(plane.speed, 30, dt * 0.7)
    : cruise + (wantBoost ? PLANE.boostBonus : 0);
  plane.speed = lerp(plane.speed, targetSpeed, clamp(dt * 1.6, 0, 1));

  // Steering: velocity toward the input deflection, bank and pitch follow.
  const steer = state.phase === PHASE.FLYING || state.phase === PHASE.TITLE
    ? input.steer()
    : { x: 0, y: 0 };
  if (state.phase === PHASE.TITLE) {
    // Gentle autopilot sway behind the title card.
    steer.x = Math.sin(state.time * 0.35) * 0.55;
    steer.y = Math.sin(state.time * 0.23 + 1.2) * 0.3;
  }
  if (state.phase === PHASE.LANDING) {
    steer.x = clamp(-plane.x * 0.08, -0.7, 0.7);
    steer.y = clamp((9 - plane.y) * 0.1, -0.7, 0.7);
  }
  plane.vx = lerp(plane.vx, steer.x * PLANE.steerSpeedX, clamp(dt * 3.4, 0, 1));
  plane.vy = lerp(plane.vy, steer.y * PLANE.steerSpeedY, clamp(dt * 3.0, 0, 1));
  plane.x = clamp(plane.x + plane.vx * dt, WORLD.minX, WORLD.maxX);
  plane.y = clamp(plane.y + plane.vy * dt, WORLD.minY, WORLD.maxY);
  const targetRoll = clamp(-plane.vx / PLANE.steerSpeedX, -1, 1) * 0.85;
  plane.roll = lerp(plane.roll, targetRoll, clamp(dt * 4.2, 0, 1));
  plane.pitch = lerp(plane.pitch, clamp(plane.vy / PLANE.steerSpeedY, -1, 1) * 0.32, clamp(dt * 3.6, 0, 1));
  plane.heading = 90 + clamp(plane.vx * 1.15, -42, 42);

  // Barrel roll.
  plane.rollCooldown = Math.max(0, plane.rollCooldown - dt);
  if (plane.rollAnim > 0) {
    plane.rollAnim += dt / PLANE.rollTime;
    if (plane.rollAnim >= 1) plane.rollAnim = 0;
  }
  plane.invuln = Math.max(0, plane.invuln - dt);

  // Camera trails the plane with lag, which is what sells the banking.
  state.camX = lerp(state.camX, plane.x * 0.82, clamp(dt * 2.6, 0, 1));
  state.camY = lerp(state.camY, plane.y * 0.86 + 2.2, clamp(dt * 2.6, 0, 1));
  state.shake = Math.max(0, state.shake - dt * 2.4);
  state.flash = Math.max(0, state.flash - dt * 1.8);
  if (state.message) {
    state.message.t += dt;
    if (state.message.t > state.message.ttl) state.message = null;
  }

  // The world streams past.
  const dz = plane.speed * dt;
  if (state.phase !== PHASE.DONE) state.distance += dz;
  for (const e of state.entities) {
    e.z -= dz;
    if (e.drift) e.x += e.drift * dt;
    if (e.kind === 'storm') {
      // Lightning: brief bolts on a random cadence, thunder when close.
      e.bolt = Math.max(0, (e.bolt || 0) - dt * 6);
      if (state.rng() < dt * 0.55) {
        e.bolt = 1;
        if (e.z > 0 && e.z < 190) emit(state, 'thunder', { near: e.z < 90 });
      }
    }
  }
  state.entities = state.entities.filter((e) => e.z > -26 && !e.taken);

  while (state.decorCursor < state.distance + WORLD.viewDistance) {
    spawnDecor(state, state.decorCursor);
  }
  if (state.phase === PHASE.FLYING || state.phase === PHASE.COUNTDOWN) {
    while (state.spawnCursor < state.distance + WORLD.viewDistance &&
           state.spawnCursor < WORLD.courseLength - 160) {
      spawnFeature(state, state.spawnCursor);
    }
  }

  // Particles and popups age in world space.
  for (const pt of state.particles) {
    pt.life += dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt - dt * 2.2;
    pt.z += (pt.vz - plane.speed * 0.55) * dt;
  }
  state.particles = state.particles.filter((pt) => pt.life < pt.ttl);
  for (const pop of state.popups) pop.t += dt;
  state.popups = state.popups.filter((pop) => pop.t < pop.ttl);

  // Exhaust puffs and wingtip vapour.
  if (state.phase !== PHASE.DONE && state.rng() < dt * 26) {
    state.particles.push({
      x: plane.x + (state.rng() - 0.5) * 0.7,
      y: plane.y - 0.5,
      z: -2.5,
      vx: -plane.vx * 0.12,
      vy: -1.4,
      vz: -4,
      life: 0,
      ttl: 0.7 + state.rng() * 0.5,
      colour: 'rgba(255, 226, 196, 0.5)',
      size: 0.5 + state.rng() * 0.6,
      puff: true,
    });
  }
  const vapour = Math.abs(plane.roll) > 0.5 || plane.boosting || plane.rollAnim > 0;
  if (vapour && state.phase === PHASE.FLYING) {
    for (const side of [-1, 1]) {
      state.particles.push({
        x: plane.x + side * 5.4,
        y: plane.y + Math.sin(plane.roll) * side * -1.6,
        z: -1.5,
        vx: 0, vy: 0.4, vz: -2,
        life: 0, ttl: 0.85,
        colour: 'rgba(255, 244, 224, 0.65)',
        size: 0.42,
        puff: true,
      });
    }
  }

  if (state.phase === PHASE.COUNTDOWN) {
    state.countdown -= dt;
    const beep = Math.ceil(state.countdown);
    if (beep !== state.lastBeep && beep >= 0) {
      state.lastBeep = beep;
      emit(state, 'beep', { final: beep === 0 });
    }
    if (state.countdown <= 0) {
      state.phase = PHASE.FLYING;
      say(state, 'GO!', 'Thread the rings — beat the clock to the lighthouse', '#7dffb0', 1.4);
    }
    return;
  }

  if (state.phase !== PHASE.FLYING) return;

  // The clock.
  state.clock -= dt;
  if (state.clock <= 0) {
    state.clock = 0;
    finish(state, 'timeout');
    return;
  }

  // Judging: anything crossing the plane's z is scored exactly once.
  for (const e of state.entities) {
    if (e.judged || e.z > 0) continue;
    if (e.kind === 'ring') judgeRing(state, e);
    else if (e.kind === 'storm') judgeStorm(state, e);
    else if (e.kind === 'spire') judgeSpire(state, e);
    else if (e.kind === 'parcel' && !e.taken) judgeParcel(state, e);
  }

  if (state.distance >= WORLD.courseLength) {
    state.phase = PHASE.LANDING;
    state.landingT = 0;
    say(state, 'FINAL APPROACH', 'Lighthouse airstrip — gear down', '#ffe9a3', 2.2);
    emit(state, 'approach');
  }
}

function judgeRing(state, ring) {
  ring.judged = true;
  const plane = state.plane;
  const d = Math.hypot(plane.x - ring.x, plane.y - ring.y);
  ring.result = d <= ring.r ? 'hit' : 'missed';
  if (d <= ring.r) {
    const perfect = d <= ring.r * 0.42;
    state.combo += 1;
    state.bestCombo = Math.max(state.bestCombo, state.combo);
    state.ringsHit += 1;
    if (perfect) state.ringsPerfect += 1;
    const mult = 1 + Math.min(state.combo - 1, 10) * 0.15;
    let points = Math.round((perfect ? SCORE.ringPerfect : SCORE.ringGood) * mult);
    let style = false;
    if (plane.rollAnim > 0) {
      points += SCORE.styleRoll;
      style = true;
    }
    state.score += points;
    state.clock = Math.min(WORLD.maxTime, state.clock + WORLD.ringTimeBonus);
    burst(state, ring.x, ring.y, 2, perfect ? '#54f0e0' : '#ffc94d', perfect ? 34 : 22, perfect ? 12 : 9);
    popup(state, ring.x, ring.y + ring.r + 1.5,
      `${perfect ? 'PERFECT' : 'THREADED'} +${points}`, perfect ? '#54f0e0' : '#ffc94d');
    if (style) popup(state, plane.x, plane.y + 4.5, `STYLE +${SCORE.styleRoll}`, '#ffb0e8');
    if (state.combo > 0 && state.combo % 5 === 0) {
      say(state, `COMBO x${state.combo}`, 'The mail must go through', '#ffc94d', 1.3);
    }
    emit(state, 'ring', { combo: state.combo, perfect });
  } else {
    state.ringsMissed += 1;
    if (state.combo >= 3) say(state, 'RING MISSED', `Combo x${state.combo} lost`, '#ff9a8a', 1.2);
    state.combo = 0;
    popup(state, ring.x, ring.y + ring.r + 1.5, 'MISSED', '#ff9a8a');
    emit(state, 'miss');
  }
}

function damage(state, source) {
  const plane = state.plane;
  if (plane.rollAnim > 0 || plane.invuln > 0) {
    popup(state, plane.x, plane.y + 4.5, 'ROLLED THROUGH!', '#ffb0e8');
    state.score += 75;
    emit(state, 'dodge');
    return;
  }
  state.hull -= 1;
  state.combo = 0;
  plane.invuln = 1.6;
  state.shake = 1;
  state.flash = 1;
  burst(state, plane.x, plane.y, 1, '#ff8a5c', 30, 11);
  burst(state, plane.x, plane.y, 1, 'rgba(60,50,70,0.8)', 16, 6);
  emit(state, 'damage', { source });
  if (state.hull <= 0) {
    finish(state, 'ditched');
  } else {
    say(state, source === 'storm' ? 'STORM STRIKE!' : 'CLIPPED A SEA STACK!',
      `Hull ${state.hull} of ${PLANE.hull} — roll with SPACE to slip through`, '#ff5a4d', 1.6);
  }
}

function judgeStorm(state, storm) {
  storm.judged = true;
  const plane = state.plane;
  if (Math.hypot(plane.x - storm.x, plane.y - storm.y) < storm.r * 0.82) {
    damage(state, 'storm');
  }
}

function judgeSpire(state, spire) {
  spire.judged = true;
  const plane = state.plane;
  if (Math.abs(plane.x - spire.x) < 2.6 && plane.y < spire.h + 0.6) {
    damage(state, 'spire');
  }
}

function judgeParcel(state, parcel) {
  const plane = state.plane;
  if (Math.hypot(plane.x - parcel.x, plane.y - parcel.y) < 3.6) {
    parcel.taken = true;
    state.parcels += 1;
    state.score += SCORE.parcel;
    burst(state, parcel.x, parcel.y, 1.5, '#ffe9a3', 14, 7);
    popup(state, parcel.x, parcel.y + 2.4, `+${SCORE.parcel}`, '#ffe9a3');
    emit(state, 'parcel');
  }
}

export function tryRoll(state) {
  const plane = state.plane;
  if (state.phase !== PHASE.FLYING) return false;
  if (plane.rollAnim > 0 || plane.rollCooldown > 0) return false;
  plane.rollAnim = 0.0001;
  plane.rollDir = plane.vx < -2 ? -1 : 1;
  plane.rollCooldown = PLANE.rollCooldown;
  emit(state, 'roll');
  return true;
}

function finish(state, outcome) {
  state.outcome = outcome;
  state.phase = PHASE.DONE;
  if (outcome === 'landed') {
    const timeBonus = Math.round(state.clock) * SCORE.timeBonusPerSecond;
    const hullBonus = state.hull * SCORE.hullBonus;
    state.finishBonus = { timeBonus, hullBonus };
    state.score += timeBonus + hullBonus;
    emit(state, 'fanfare');
  } else if (outcome === 'ditched') {
    state.shake = 1.4;
    state.flash = 1;
    emit(state, 'crash');
  } else {
    emit(state, 'timeout');
  }
}

export function completeLanding(state, dt) {
  state.landingT = (state.landingT || 0) + dt;
  if (state.landingT > 3.4 && state.phase === PHASE.LANDING) finish(state, 'landed');
}

/** Pilot rank from the final score, shown on the results card. */
export function rankFor(score, outcome) {
  if (outcome !== 'landed') return score > 6000 ? 'Storm-Chaser' : 'Cadet of the Dawn';
  if (score >= 14000) return 'Dawn Ace';
  if (score >= 10500) return 'Mail Captain';
  if (score >= 7500) return 'Route Pilot';
  if (score >= 4500) return 'Island Hopper';
  return 'Cadet of the Dawn';
}
