// Rendering: a hand-painted golden hour, projected from the simulation.
//
// Layers, back to front: dawn sky with sun and fading stars, two parallax
// mountain ridges, the sea with a glitter path under the sun, then every
// world entity (islands, mist, clouds, birds, sea stacks, storm cells,
// parcels, mail-rings, the lighthouse airstrip) sorted far-to-near and
// projected with scale = focal / z, then particles, the plane itself — a
// cream-and-ember vintage monoplane seen from chase view, banking, pitching
// and barrel-rolling with the flight model — and finally the instrument
// HUD: compass tape with heading, airspeed and altimeter dials, artificial
// horizon, score, combo, clock, hull and boost. Title, pause and results
// cards are drawn over the live scene.

import { FONT, PALETTE, PLANE, WORLD } from './config.js';
import { PHASE, progress, rankFor } from './world.js';
import { clamp, lerp } from './input.js';

function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.W = 1280;
    this.H = 720;
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.W = window.innerWidth;
    this.H = window.innerHeight;
    this.canvas.width = Math.round(this.W * dpr);
    this.canvas.height = Math.round(this.H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  draw(state, ui) {
    const { ctx, W, H } = this;
    this.state = state;
    this.focal = H * 1.08;
    this.horizonY = H * 0.455 + (state.camY - 17) * H * 0.0035;

    ctx.save();
    if (state.shake > 0) {
      const m = state.shake * 9;
      ctx.translate((hash(state.time * 91) - 0.5) * 2 * m, (hash(state.time * 57 + 9) - 0.5) * 2 * m);
    }
    this.drawSky();
    this.drawMountains();
    this.drawSea();
    this.drawEntities();
    this.drawParticles();
    this.drawPlane();
    this.drawPopups();
    ctx.restore();

    // Vignette and damage flash sit above the world, below the HUD.
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
    vg.addColorStop(0, 'rgba(20,8,32,0)');
    vg.addColorStop(1, 'rgba(20,8,32,0.42)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
    if (state.flash > 0) {
      const fg = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.85);
      fg.addColorStop(0, 'rgba(255,60,40,0)');
      fg.addColorStop(1, `rgba(255,60,40,${0.45 * state.flash})`);
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, W, H);
    }
    if (state.phase === PHASE.FLYING && state.clock < 10) {
      const pulse = 0.16 + 0.13 * Math.sin(state.time * 6);
      const lg = ctx.createRadialGradient(W / 2, H / 2, H * 0.34, W / 2, H / 2, H * 0.9);
      lg.addColorStop(0, 'rgba(255,40,30,0)');
      lg.addColorStop(1, `rgba(255,40,30,${pulse})`);
      ctx.fillStyle = lg;
      ctx.fillRect(0, 0, W, H);
    }
    if (state.plane.boosting) this.drawSpeedLines();

    if (state.phase === PHASE.TITLE) this.drawTitle(ui);
    else {
      this.drawHud(ui);
      if (state.phase === PHASE.COUNTDOWN) this.drawCountdown();
      if (ui.paused) this.drawPause();
      if (state.phase === PHASE.DONE) this.drawResults(ui);
    }
  }

  /** Project a world point to screen space. Returns {x, y, s} (s = px per unit). */
  project(x, y, z) {
    const zz = Math.max(z, 0.6);
    const s = this.focal / zz;
    return {
      x: this.W / 2 + (x - this.state.camX) * s,
      y: this.horizonY - (y - this.state.camY) * s,
      s,
    };
  }

  sunPos() {
    return {
      x: this.W * 0.5 - this.state.camX * this.W * 0.004,
      y: this.horizonY - this.H * 0.055,
    };
  }

  // --- Backdrop -------------------------------------------------------------

  drawSky() {
    const { ctx, W, H } = this;
    const g = ctx.createLinearGradient(0, 0, 0, this.horizonY * 1.02);
    g.addColorStop(0, PALETTE.zenith);
    g.addColorStop(0.34, PALETTE.skyHigh);
    g.addColorStop(0.58, PALETTE.skyMid);
    g.addColorStop(0.82, PALETTE.skyLow);
    g.addColorStop(1, PALETTE.horizon);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, this.horizonY + 2);

    // Last stars of the night, fading toward the horizon.
    for (let i = 0; i < 90; i++) {
      const x = hash(i * 3.1) * W;
      const y = hash(i * 7.7) * this.horizonY * 0.52;
      const a = (1 - y / (this.horizonY * 0.55)) * (0.35 + 0.65 * hash(i * 13.3));
      ctx.fillStyle = `rgba(255, 244, 220, ${a * 0.8})`;
      const r = hash(i * 5.9) < 0.12 ? 1.8 : 1.1;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // The sun: halo, glow, core.
    const sun = this.sunPos();
    const halo = ctx.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, H * 0.62);
    halo.addColorStop(0, 'rgba(255, 214, 140, 0.75)');
    halo.addColorStop(0.25, PALETTE.sunGlow);
    halo.addColorStop(1, 'rgba(255, 150, 80, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, W, this.horizonY + 2);
    ctx.fillStyle = PALETTE.sunCore;
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, H * 0.052, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 240, 200, 0.35)';
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, H * 0.075, 0, Math.PI * 2);
    ctx.fill();

    // High dawn cirrus bands.
    for (let i = 0; i < 7; i++) {
      const y = this.horizonY * (0.16 + i * 0.1) + Math.sin(i * 2.4) * 6;
      const drift = ((this.state.distance * (0.14 + i * 0.05) + i * 340) % (W + 700)) - 350;
      ctx.fillStyle = `rgba(255, ${170 + i * 9}, ${150 + i * 6}, ${0.1 + i * 0.022})`;
      ctx.beginPath();
      ctx.ellipse(W - drift, y, 300 + i * 46, 5 + i * 1.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ridgeHeight(x, seed) {
    return (
      Math.sin(x * 0.011 + seed) * 0.5 +
      Math.sin(x * 0.027 + seed * 2.7) * 0.3 +
      Math.sin(x * 0.063 + seed * 5.1) * 0.2
    );
  }

  drawMountains() {
    const { ctx, W, H, state } = this;
    const layers = [
      { colour: PALETTE.mountainFar, amp: H * 0.085, base: this.horizonY + 1, scroll: 0.16, seed: 3.7, pan: 6 },
      { colour: PALETTE.mountainNear, amp: H * 0.055, base: this.horizonY + 2, scroll: 0.34, seed: 9.2, pan: 14 },
    ];
    for (const L of layers) {
      ctx.fillStyle = L.colour;
      ctx.beginPath();
      ctx.moveTo(-4, L.base);
      for (let x = -4; x <= W + 8; x += 8) {
        const wx = x + state.distance * L.scroll - state.camX * L.pan;
        const y = L.base - Math.max(0, this.ridgeHeight(wx, L.seed) + 0.55) * L.amp;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W + 4, L.base);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawSea() {
    const { ctx, W, H, state } = this;
    const g = ctx.createLinearGradient(0, this.horizonY, 0, H);
    g.addColorStop(0, PALETTE.seaFar);
    g.addColorStop(0.24, PALETTE.seaMid);
    g.addColorStop(1, PALETTE.seaNear);
    ctx.fillStyle = g;
    ctx.fillRect(0, this.horizonY, W, H - this.horizonY);

    // Moving wave bands, projected so they rush toward the camera.
    ctx.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const z = 14 + Math.pow(i / 26, 1.7) * 400 + ((state.distance * 1.0) % 17);
      const p = this.project(0, 0, z);
      if (p.y > H + 6 || p.y < this.horizonY) continue;
      const alpha = clamp(0.34 - z / 1500, 0.04, 0.3);
      ctx.strokeStyle = `rgba(190, 230, 240, ${alpha})`;
      ctx.lineWidth = clamp(p.s * 0.14, 0.6, 3.2);
      const segW = W * (0.05 + hash(i * 3.3) * 0.09);
      for (let k = 0; k < 5; k++) {
        const x = hash(i * 17.7 + k * 31.1 + Math.floor(state.distance / 17) * 0.37) * (W + segW) - segW / 2;
        ctx.beginPath();
        ctx.moveTo(x, p.y);
        ctx.lineTo(x + segW, p.y);
        ctx.stroke();
      }
    }

    // Sun glitter path: a shimmering lane of light on the water.
    const sun = this.sunPos();
    for (let i = 0; i < 130; i++) {
      const t = hash(i * 9.13 + Math.floor(state.time * 7) * 0.61);
      const y = this.horizonY + Math.pow(hash(i * 4.7), 1.6) * (H - this.horizonY);
      const spread = 14 + (y - this.horizonY) * 0.34;
      const x = sun.x + (t - 0.5) * 2 * spread;
      const w = 4 + (y - this.horizonY) * 0.09 * (0.5 + hash(i * 6.1));
      ctx.fillStyle = `rgba(255, ${196 + Math.floor(hash(i * 2.9) * 40)}, 110, ${0.25 + hash(i * 8.3) * 0.55})`;
      ctx.fillRect(x - w / 2, y, w, Math.max(1.2, (y - this.horizonY) * 0.012));
    }
  }

  // --- World entities ---------------------------------------------------------

  drawEntities() {
    const { state } = this;
    const sorted = [...state.entities].sort((a, b) => b.z - a.z);
    // The airstrip is scenery too: draw it in depth order by hand.
    const remaining = WORLD.courseLength - state.distance;
    let stripDrawn = false;
    for (const e of sorted) {
      if (!stripDrawn && remaining < 680 && e.z < remaining) {
        this.drawAirstrip(remaining);
        stripDrawn = true;
      }
      if (e.z < 2.2 && e.kind !== 'cloud' && e.kind !== 'mist') continue;
      switch (e.kind) {
        case 'island': this.drawIsland(e); break;
        case 'cloud': this.drawCloud(e, false); break;
        case 'mist': this.drawMist(e); break;
        case 'birds': this.drawBirds(e); break;
        case 'spire': this.drawSpire(e); break;
        case 'storm': this.drawCloud(e, true); break;
        case 'parcel': this.drawParcel(e); break;
        case 'ring': this.drawRing(e); break;
        default: break;
      }
    }
    if (!stripDrawn && remaining < 680) this.drawAirstrip(remaining);
  }

  drawIsland(e) {
    const { ctx } = this;
    const p = this.project(e.x, 0, e.z);
    const w = e.size * p.s;
    if (p.x < -w || p.x > this.W + w) return;
    // Sand shelf and its shadow on the water.
    ctx.fillStyle = 'rgba(16, 40, 56, 0.35)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + w * 0.05, w * 0.62, w * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.islandSand;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, w * 0.58, w * 0.115, 0, 0, Math.PI * 2);
    ctx.fill();
    // Green mound with a sunlit shoulder.
    const moundH = w * 0.21;
    const g = ctx.createLinearGradient(p.x - w / 2, p.y, p.x + w / 2, p.y - moundH);
    g.addColorStop(0, PALETTE.islandDark);
    g.addColorStop(0.55, PALETTE.islandGreen);
    g.addColorStop(1, '#4d8a5a');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, w * 0.46, moundH, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    // Palms: curved trunks, drooping fronds, all silhouette-warm.
    ctx.strokeStyle = '#173d2c';
    ctx.lineCap = 'round';
    for (let i = 0; i < e.palms; i++) {
      const fx = (hash(e.seed + i * 7.1) - 0.5) * w * 0.66;
      const fy = p.y - moundH * (0.55 + hash(e.seed + i * 3.7) * 0.4) * (1 - Math.abs(fx) / (w * 0.6));
      const ph = w * (0.16 + hash(e.seed + i * 5.3) * 0.1);
      const lean = (hash(e.seed + i * 9.9) - 0.5) * ph * 0.7;
      ctx.lineWidth = Math.max(1, w * 0.012);
      ctx.beginPath();
      ctx.moveTo(p.x + fx, fy);
      ctx.quadraticCurveTo(p.x + fx + lean * 0.4, fy - ph * 0.6, p.x + fx + lean, fy - ph);
      ctx.stroke();
      const tx = p.x + fx + lean;
      const ty = fy - ph;
      ctx.lineWidth = Math.max(0.8, w * 0.009);
      for (let f = 0; f < 6; f++) {
        const a = (f / 6) * Math.PI * 1.5 - Math.PI * 0.85;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.quadraticCurveTo(
          tx + Math.cos(a) * ph * 0.42, ty + Math.sin(a) * ph * 0.3 - ph * 0.12,
          tx + Math.cos(a) * ph * 0.62, ty + Math.sin(a) * ph * 0.42 + ph * 0.16,
        );
        ctx.stroke();
      }
    }
  }

  cloudPuffs(e, dark) {
    const { ctx, state } = this;
    const p = this.project(e.x, e.y, e.z);
    const w = (e.size ?? e.r * 2.3) * p.s;
    if (p.x < -w * 1.4 || p.x > this.W + w * 1.4) return null;
    const puffs = 9;
    for (let i = 0; i < puffs; i++) {
      const fx = (hash(e.seed + i * 11.3) - 0.5) * w * 1.5;
      const fy = (hash(e.seed + i * 5.7) - 0.5) * w * 0.42;
      const r = w * (0.24 + hash(e.seed + i * 3.9) * 0.3);
      const g = ctx.createRadialGradient(p.x + fx, p.y + fy - r * 0.45, r * 0.1, p.x + fx, p.y + fy, r);
      if (dark) {
        g.addColorStop(0, PALETTE.stormLit);
        g.addColorStop(0.6, PALETTE.stormDark);
        g.addColorStop(1, 'rgba(36, 34, 58, 0)');
      } else {
        g.addColorStop(0, PALETTE.cloudWarm);
        g.addColorStop(0.62, PALETTE.cloudShade);
        g.addColorStop(1, 'rgba(185, 122, 140, 0)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x + fx, p.y + fy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    return { p, w };
  }

  drawCloud(e, isStorm) {
    const drawn = this.cloudPuffs(e, isStorm);
    if (!drawn || !isStorm) return;
    const { ctx, state } = this;
    const { p, w } = drawn;
    // Rain veil under the cell.
    ctx.strokeStyle = 'rgba(170, 190, 230, 0.28)';
    ctx.lineWidth = Math.max(0.7, w * 0.006);
    ctx.beginPath();
    for (let i = 0; i < 26; i++) {
      const x = p.x + (hash(e.seed + i * 13.7 + Math.floor(state.time * 9) * 0.43) - 0.5) * w * 1.5;
      const y = p.y + w * 0.16 + hash(e.seed + i * 7.9) * w * 0.75;
      ctx.moveTo(x, y);
      ctx.lineTo(x - w * 0.03, y + w * 0.11);
    }
    ctx.stroke();
    // Lightning bolt, jagged and glowing, while the cell is flashing.
    if (e.bolt > 0.05) {
      const bx = p.x + (hash(e.seed + Math.floor(state.time * 3)) - 0.5) * w * 0.8;
      ctx.save();
      ctx.globalAlpha = clamp(e.bolt, 0, 1);
      ctx.strokeStyle = '#fff6c8';
      ctx.shadowColor = '#ffe27a';
      ctx.shadowBlur = 18;
      ctx.lineWidth = Math.max(1.4, w * 0.014);
      ctx.beginPath();
      let x = bx;
      let y = p.y + w * 0.12;
      ctx.moveTo(x, y);
      const segs = 6;
      for (let i = 1; i <= segs; i++) {
        x += (hash(e.seed + i * 3.3 + Math.floor(state.time * 3) * 7.1) - 0.5) * w * 0.24;
        y = p.y + w * 0.12 + (i / segs) * w * 0.95;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
      // Flash light inside the cloud.
      const fg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, w * 0.9);
      fg.addColorStop(0, `rgba(255, 244, 190, ${0.4 * e.bolt})`);
      fg.addColorStop(1, 'rgba(255, 244, 190, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(p.x, p.y, w * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawMist(e) {
    const { ctx } = this;
    if (e.z < 46) return;
    const p = this.project(e.x, e.y, e.z);
    const w = e.size * p.s;
    if (p.x < -w || p.x > this.W + w) return;
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, w * 0.6);
    g.addColorStop(0, `rgba(255, 214, 196, ${0.3 * clamp((e.z - 40) / 90, 0, 1)})`);
    g.addColorStop(1, 'rgba(255, 214, 196, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, w * 0.6, w * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  drawBirds(e) {
    const { ctx, state } = this;
    const p = this.project(e.x, e.y, e.z);
    const s = p.s;
    if (s < 0.35) return;
    ctx.strokeStyle = 'rgba(43, 26, 54, 0.85)';
    ctx.lineWidth = Math.max(1, s * 0.09);
    ctx.lineCap = 'round';
    for (let i = 0; i < e.count; i++) {
      const rank = Math.ceil(i / 2);
      const side = i === 0 ? 0 : i % 2 === 1 ? -1 : 1;
      const bx = p.x + side * rank * 2.1 * s;
      const by = p.y + rank * 0.85 * s + Math.sin(state.time * 2 + i) * 0.2 * s;
      const flap = Math.sin(state.time * 9 + e.seed + i * 1.3) * 0.55;
      const wing = 1.05 * s;
      ctx.beginPath();
      ctx.moveTo(bx - wing, by - flap * wing * 0.6);
      ctx.quadraticCurveTo(bx - wing * 0.4, by + wing * 0.22, bx, by);
      ctx.quadraticCurveTo(bx + wing * 0.4, by + wing * 0.22, bx + wing, by - flap * wing * 0.6);
      ctx.stroke();
    }
  }

  drawSpire(e) {
    const { ctx } = this;
    const base = this.project(e.x, 0, e.z);
    const top = this.project(e.x, e.h, e.z);
    const w = 3.4 * base.s;
    if (base.x < -w * 2 || base.x > this.W + w * 2) return;
    // Foam collar where the rock meets the sea.
    ctx.fillStyle = 'rgba(220, 240, 245, 0.5)';
    ctx.beginPath();
    ctx.ellipse(base.x, base.y, w * 0.85, w * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    // Two faces: shadowed west, sunlit east, jagged silhouette.
    const jag = (t) => (hash(e.seed + t * 17.3) - 0.5) * w * 0.34;
    ctx.fillStyle = PALETTE.rock;
    ctx.beginPath();
    ctx.moveTo(base.x - w * 0.62, base.y);
    for (let i = 1; i <= 4; i++) {
      const t = i / 4;
      ctx.lineTo(base.x - w * 0.62 * (1 - t * 0.82) + jag(i), lerp(base.y, top.y, t));
    }
    ctx.lineTo(top.x, top.y - w * 0.1);
    ctx.lineTo(base.x + w * 0.1, base.y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.rockLit;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y - w * 0.1);
    for (let i = 3; i >= 1; i--) {
      const t = i / 4;
      ctx.lineTo(base.x + w * 0.58 * (1 - t * 0.8) + jag(i + 9), lerp(base.y, top.y, t));
    }
    ctx.lineTo(base.x + w * 0.62, base.y);
    ctx.lineTo(base.x + w * 0.1, base.y);
    ctx.closePath();
    ctx.fill();
  }

  drawParcel(e) {
    const { ctx, state } = this;
    const bob = Math.sin(state.time * 2.6 + e.seed) * 0.5;
    const p = this.project(e.x, e.y + bob, e.z);
    const r = 1.15 * p.s;
    if (r < 1.2 || p.x < -40 || p.x > this.W + 40) return;
    const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.2);
    glow.addColorStop(0, 'rgba(255, 226, 140, 0.75)');
    glow.addColorStop(1, 'rgba(255, 226, 140, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 3.2, 0, Math.PI * 2);
    ctx.fill();
    // A little golden mail parcel, tumbling slowly.
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.sin(state.time * 1.8 + e.seed) * 0.35);
    ctx.fillStyle = '#f2c14e';
    ctx.strokeStyle = '#a86f1d';
    ctx.lineWidth = Math.max(0.8, r * 0.09);
    ctx.beginPath();
    ctx.roundRect(-r, -r * 0.72, r * 2, r * 1.44, r * 0.16);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#c63a2e';
    ctx.lineWidth = Math.max(0.8, r * 0.14);
    ctx.beginPath();
    ctx.moveTo(-r, 0);
    ctx.lineTo(r, 0);
    ctx.moveTo(0, -r * 0.72);
    ctx.lineTo(0, r * 0.72);
    ctx.stroke();
    ctx.restore();
  }

  nextRing() {
    let best = null;
    for (const e of this.state.entities) {
      if (e.kind === 'ring' && !e.judged && e.z > 0 && (!best || e.z < best.z)) best = e;
    }
    return best;
  }

  drawRing(e) {
    const { ctx, state } = this;
    const p = this.project(e.x, e.y, e.z);
    const r = e.r * p.s;
    if (r < 2) return;
    const isNext = e === this.nextRing();
    const fade = clamp((e.z - 3) / 14, 0, 1);
    let colour = state.combo >= 5 ? PALETTE.ringCyan : PALETTE.ringGold;
    if (e.judged) colour = e.result === 'hit' ? '#7dffb0' : 'rgba(255, 120, 100, 0.8)';
    ctx.save();
    ctx.globalAlpha = (e.judged ? 0.55 : 1) * fade;
    // Soft beacon pillar so the ring reads from far off.
    if (!e.judged && e.z > 60) {
      const bg = ctx.createLinearGradient(0, p.y - r * 2.6, 0, p.y + r * 2.6);
      bg.addColorStop(0, 'rgba(255, 201, 77, 0)');
      bg.addColorStop(0.5, 'rgba(255, 201, 77, 0.14)');
      bg.addColorStop(1, 'rgba(255, 201, 77, 0)');
      ctx.fillStyle = bg;
      ctx.fillRect(p.x - r * 0.16, p.y - r * 2.6, r * 0.32, r * 5.2);
    }
    // Halo, main torus, rotating dash inlay, glassy centre.
    ctx.shadowColor = colour;
    ctx.shadowBlur = isNext ? 34 : 18;
    ctx.strokeStyle = colour;
    ctx.lineWidth = Math.max(2, r * 0.13);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 250, 235, 0.9)';
    ctx.lineWidth = Math.max(1, r * 0.035);
    ctx.setLineDash([r * 0.34, r * 0.22]);
    ctx.lineDashOffset = -state.time * r * 0.9;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.93, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const cg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    cg.addColorStop(0, 'rgba(255, 240, 200, 0.05)');
    cg.addColorStop(0.8, 'rgba(255, 220, 160, 0.1)');
    cg.addColorStop(1, 'rgba(255, 220, 160, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    // Perfect-centre marker on the next ring.
    if (isNext) {
      const pulse = 1 + Math.sin(state.time * 5) * 0.16;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = Math.max(1, r * 0.03);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.42 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      // Chevrons pointing into the ring.
      ctx.fillStyle = colour;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const cx = p.x + Math.cos(a) * r * 1.22;
        const cy = p.y + Math.sin(a) * r * 1.22;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(a + Math.PI / 2);
        const s = r * 0.16;
        ctx.beginPath();
        ctx.moveTo(0, s);
        ctx.lineTo(-s * 0.8, -s * 0.6);
        ctx.lineTo(s * 0.8, -s * 0.6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  drawAirstrip(remaining) {
    const { ctx, state } = this;
    const z = clamp(remaining, 30, 680);
    const base = this.project(0, 0, z);
    const s = base.s;
    const islandW = 64 * s;
    // The destination island, broad and welcoming.
    ctx.fillStyle = 'rgba(16, 40, 56, 0.35)';
    ctx.beginPath();
    ctx.ellipse(base.x, base.y + islandW * 0.03, islandW * 0.6, islandW * 0.085, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.islandSand;
    ctx.beginPath();
    ctx.ellipse(base.x, base.y, islandW * 0.56, islandW * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.islandGreen;
    ctx.beginPath();
    ctx.ellipse(base.x, base.y, islandW * 0.47, islandW * 0.085, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    // Runway strip running toward the camera, threshold lights lit.
    const near = this.project(0, 0, Math.max(z - 46, 12));
    const rwFar = 4.6 * s;
    const rwNear = 4.6 * near.s;
    ctx.fillStyle = '#3d3a4a';
    ctx.beginPath();
    ctx.moveTo(base.x - rwFar, base.y - islandW * 0.012);
    ctx.lineTo(base.x + rwFar, base.y - islandW * 0.012);
    ctx.lineTo(near.x + rwNear, near.y);
    ctx.lineTo(near.x - rwNear, near.y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 246, 224, 0.85)';
    ctx.lineWidth = Math.max(1, s * 0.22);
    ctx.setLineDash([s * 2.2, s * 1.8]);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y - islandW * 0.012);
    ctx.lineTo(near.x, near.y);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      const lx = lerp(base.x, near.x, t);
      const ly = lerp(base.y - islandW * 0.012, near.y, t);
      const off = lerp(rwFar, rwNear, t) * 1.12;
      const blink = Math.sin(state.time * 4 - i * 0.9) > -0.2;
      ctx.fillStyle = blink ? '#ffd76a' : 'rgba(255, 215, 106, 0.35)';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(lx + side * off, ly, Math.max(1.2, s * 0.34 * (1 + t)), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // The lighthouse: striped tower, lamp room, rotating beam.
    const lx = base.x + islandW * 0.34;
    const lh = 21 * s;
    const lw = 2.6 * s;
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? '#f6e3c2' : PALETTE.planeRed;
      const y0 = base.y - (lh * i) / 5;
      const y1 = base.y - (lh * (i + 1)) / 5;
      const w0 = lw * (1 - i * 0.09);
      const w1 = lw * (1 - (i + 1) * 0.09);
      ctx.beginPath();
      ctx.moveTo(lx - w0, y0);
      ctx.lineTo(lx + w0, y0);
      ctx.lineTo(lx + w1, y1);
      ctx.lineTo(lx - w1, y1);
      ctx.closePath();
      ctx.fill();
    }
    const lampY = base.y - lh - 1.4 * s;
    ctx.fillStyle = '#2c2440';
    ctx.fillRect(lx - lw * 0.72, lampY - 1.1 * s, lw * 1.44, 2.2 * s);
    ctx.fillStyle = '#ffe9a3';
    ctx.beginPath();
    ctx.arc(lx, lampY, Math.max(1.6, 1.05 * s), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.planeRedDark;
    ctx.beginPath();
    ctx.moveTo(lx - lw * 0.95, lampY - 1.1 * s);
    ctx.lineTo(lx + lw * 0.95, lampY - 1.1 * s);
    ctx.lineTo(lx, lampY - 2.7 * s);
    ctx.closePath();
    ctx.fill();
    const beamA = state.time * 0.7;
    for (const dir of [0, Math.PI]) {
      const a = beamA + dir;
      const bx = lx + Math.cos(a) * islandW * 0.85;
      const by = lampY + Math.sin(a) * islandW * 0.1;
      const bg = ctx.createLinearGradient(lx, lampY, bx, by);
      bg.addColorStop(0, 'rgba(255, 233, 163, 0.5)');
      bg.addColorStop(1, 'rgba(255, 233, 163, 0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(lx, lampY);
      ctx.lineTo(bx, by - islandW * 0.035);
      ctx.lineTo(bx, by + islandW * 0.035);
      ctx.closePath();
      ctx.fill();
    }
    // A couple of palms and a windsock for charm.
    ctx.strokeStyle = '#173d2c';
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1, s * 0.3);
    ctx.beginPath();
    ctx.moveTo(base.x - islandW * 0.36, base.y);
    ctx.lineTo(base.x - islandW * 0.36, base.y - 6.4 * s);
    ctx.stroke();
    const sockWave = Math.sin(state.time * 3.2) * 0.5 * s;
    ctx.fillStyle = '#ff8a3c';
    ctx.beginPath();
    ctx.moveTo(base.x - islandW * 0.36, base.y - 6.4 * s);
    ctx.lineTo(base.x - islandW * 0.36 + 3.4 * s, base.y - 6.1 * s + sockWave);
    ctx.lineTo(base.x - islandW * 0.36, base.y - 5.5 * s);
    ctx.closePath();
    ctx.fill();
  }

  drawParticles() {
    const { ctx } = this;
    for (const pt of this.state.particles) {
      if (pt.z < -4) continue;
      const p = this.project(pt.x, pt.y, Math.max(pt.z, 13));
      const lifeT = pt.life / pt.ttl;
      const r = Math.min(pt.size * p.s * (pt.puff ? 0.6 + lifeT * 1.5 : 1 - lifeT * 0.5), 19 * (this.H / 720));
      if (r < 0.4) continue;
      ctx.save();
      ctx.globalAlpha = (1 - lifeT) * (pt.puff ? 0.5 : 0.95);
      ctx.fillStyle = pt.colour;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawPopups() {
    const { ctx, H } = this;
    ctx.textAlign = 'center';
    for (const pop of this.state.popups) {
      const p = this.project(pop.x, pop.y, 27);
      const t = pop.t / pop.ttl;
      const y = p.y - t * H * 0.07;
      ctx.save();
      ctx.globalAlpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      ctx.font = `800 ${Math.round(H * 0.03)}px ${FONT.ui}`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(24, 12, 36, 0.75)';
      ctx.strokeText(pop.text, p.x, y);
      ctx.fillStyle = pop.colour;
      ctx.fillText(pop.text, p.x, y);
      ctx.restore();
    }
  }

  // --- The plane --------------------------------------------------------------

  planeScreenPos() {
    const { state, W, H } = this;
    const s = this.focal / 17;
    return {
      x: W / 2 + (state.plane.x - state.camX) * s,
      y: H * 0.655 - (state.plane.y - state.camY) * s + Math.sin(state.time * 2.1) * H * 0.004,
      s,
    };
  }

  drawPlane() {
    const { ctx, H, state } = this;
    const plane = state.plane;
    const pos = this.planeScreenPos();
    const u = H / 720; // design units: the plane is drawn ~430px wide at 720p
    const invulnBlink = plane.invuln > 0 && Math.sin(state.time * 26) > 0.3;

    ctx.save();
    ctx.translate(pos.x, pos.y);
    let barrel = 0;
    let squash = 1;
    if (plane.rollAnim > 0) {
      const t = plane.rollAnim;
      const ease = t * t * (3 - 2 * t);
      barrel = plane.rollDir * ease * Math.PI * 2;
      squash = 1 - Math.sin(t * Math.PI) * 0.34;
    }
    ctx.rotate(plane.roll * 0.92 + barrel);
    ctx.scale(u, u * squash * (1 + plane.pitch * 0.14));
    if (invulnBlink) ctx.globalAlpha = 0.45;

    const red = PALETTE.planeRed;
    const redDark = PALETTE.planeRedDark;
    const cream = PALETTE.planeCream;
    const creamShade = PALETTE.planeCreamShade;

    // Soft shadow glow on the sea far below is skipped; instead a warm rim
    // of dawn light wraps the airframe via the gradients below.

    // Tailplane (horizontal stabiliser) with red tips.
    ctx.fillStyle = creamShade;
    ctx.beginPath();
    ctx.moveTo(-88, 34);
    ctx.quadraticCurveTo(-92, 22, -70, 20);
    ctx.lineTo(70, 20);
    ctx.quadraticCurveTo(92, 22, 88, 34);
    ctx.quadraticCurveTo(40, 44, 0, 44);
    ctx.quadraticCurveTo(-40, 44, -88, 34);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = red;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 88, 34);
      ctx.quadraticCurveTo(side * 92, 22, side * 70, 20);
      ctx.lineTo(side * 58, 21);
      ctx.quadraticCurveTo(side * 66, 34, side * 62, 40);
      ctx.quadraticCurveTo(side * 78, 39, side * 88, 34);
      ctx.closePath();
      ctx.fill();
    }

    // Main wing: cream with ember-red tips, roundels, aileron lines.
    const wingGrad = ctx.createLinearGradient(0, -16, 0, 30);
    wingGrad.addColorStop(0, '#fff2d8');
    wingGrad.addColorStop(0.55, cream);
    wingGrad.addColorStop(1, creamShade);
    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(-216, 8);
    ctx.quadraticCurveTo(-222, -8, -196, -12);
    ctx.lineTo(-34, -20);
    ctx.lineTo(34, -20);
    ctx.lineTo(196, -12);
    ctx.quadraticCurveTo(222, -8, 216, 8);
    ctx.quadraticCurveTo(120, 26, 0, 27);
    ctx.quadraticCurveTo(-120, 26, -216, 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(120, 74, 44, 0.35)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    for (const side of [-1, 1]) {
      // Red tip cap.
      ctx.fillStyle = red;
      ctx.beginPath();
      ctx.moveTo(side * 216, 8);
      ctx.quadraticCurveTo(side * 222, -8, side * 196, -12);
      ctx.lineTo(side * 168, -13.4);
      ctx.quadraticCurveTo(side * 176, 10, side * 168, 17);
      ctx.quadraticCurveTo(side * 196, 14, side * 216, 8);
      ctx.closePath();
      ctx.fill();
      // Roundel: ember ring, cream ring, gold core.
      const rx = side * 128;
      const ry = 2;
      for (const [r, c] of [[17, red], [11.5, cream], [6, '#f2a93b']]) {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.ellipse(rx, ry, r, r * 0.62, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Aileron hinge line.
      ctx.strokeStyle = 'rgba(120, 74, 44, 0.4)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(side * 74, 17);
      ctx.quadraticCurveTo(side * 130, 13, side * 186, 7);
      ctx.stroke();
    }

    // Fuselage: tapered body, red top deck, cream flanks, cheatline.
    const bodyGrad = ctx.createLinearGradient(-34, 0, 34, 0);
    bodyGrad.addColorStop(0, creamShade);
    bodyGrad.addColorStop(0.32, cream);
    bodyGrad.addColorStop(0.5, '#fff6e2');
    bodyGrad.addColorStop(0.68, cream);
    bodyGrad.addColorStop(1, creamShade);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(0, -64);
    ctx.quadraticCurveTo(30, -58, 34, -18);
    ctx.quadraticCurveTo(33, 26, 17, 52);
    ctx.quadraticCurveTo(8, 62, 0, 62);
    ctx.quadraticCurveTo(-8, 62, -17, 52);
    ctx.quadraticCurveTo(-33, 26, -34, -18);
    ctx.quadraticCurveTo(-30, -58, 0, -64);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(120, 74, 44, 0.35)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // Red spine from cowling to tail.
    ctx.fillStyle = red;
    ctx.beginPath();
    ctx.moveTo(0, -64);
    ctx.quadraticCurveTo(17, -60, 19, -34);
    ctx.quadraticCurveTo(15, 8, 9, 44);
    ctx.quadraticCurveTo(4, 56, 0, 58);
    ctx.quadraticCurveTo(-4, 56, -9, 44);
    ctx.quadraticCurveTo(-15, 8, -19, -34);
    ctx.quadraticCurveTo(-17, -60, 0, -64);
    ctx.closePath();
    ctx.fill();
    // Cheatlines.
    ctx.strokeStyle = red;
    ctx.lineWidth = 3.4;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 27, -30);
      ctx.quadraticCurveTo(side * 29, 8, side * 16, 46);
      ctx.stroke();
    }

    // Vertical fin with a rising-sun emblem.
    ctx.fillStyle = red;
    ctx.beginPath();
    ctx.moveTo(0, 58);
    ctx.quadraticCurveTo(-4, 22, -3, 2);
    ctx.quadraticCurveTo(0, -6, 5, 0);
    ctx.quadraticCurveTo(8, 26, 7, 56);
    ctx.quadraticCurveTo(3, 61, 0, 58);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath();
    ctx.arc(1.5, 26, 5.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffd76a';
    ctx.lineWidth = 1.7;
    for (let i = 0; i < 7; i++) {
      const a = (i / 6) * Math.PI - Math.PI;
      ctx.beginPath();
      ctx.moveTo(1.5 + Math.cos(a) * 7.4, 26 + Math.sin(a) * 7.4);
      ctx.lineTo(1.5 + Math.cos(a) * 10.4, 26 + Math.sin(a) * 10.4);
      ctx.stroke();
    }

    // Canopy: glass bubble, frame, pilot silhouette, dawn glint.
    const canopyGrad = ctx.createLinearGradient(-14, -44, 14, -8);
    canopyGrad.addColorStop(0, '#cdeef7');
    canopyGrad.addColorStop(0.45, PALETTE.canopy);
    canopyGrad.addColorStop(1, '#4d7d99');
    ctx.fillStyle = canopyGrad;
    ctx.beginPath();
    ctx.ellipse(0, -26, 14.5, 21, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(52, 36, 48, 0.85)';
    ctx.beginPath();
    ctx.arc(0, -18, 6.4, 0, Math.PI * 2); // helmet
    ctx.fill();
    ctx.fillRect(-6.4, -20.5, 12.8, 3); // goggle strap
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.beginPath();
    ctx.ellipse(-5.5, -36, 4.2, 8.5, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = redDark;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, -26, 14.5, 21, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-13.5, -26);
    ctx.lineTo(13.5, -26);
    ctx.stroke();

    // Engine cowling and the blurred propeller disc ahead of the nose.
    ctx.fillStyle = redDark;
    ctx.beginPath();
    ctx.ellipse(0, -60, 17, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    const propA = state.time * 46;
    ctx.save();
    ctx.translate(0, -66);
    ctx.fillStyle = 'rgba(240, 226, 205, 0.16)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 58, 13.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(240, 226, 205, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 58, 13.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 2; i++) {
      const a = propA + i * Math.PI;
      ctx.strokeStyle = 'rgba(70, 44, 36, 0.55)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * -54, Math.sin(a) * -12.4);
      ctx.lineTo(Math.cos(a) * 54, Math.sin(a) * 12.4);
      ctx.stroke();
    }
    ctx.fillStyle = '#f2a93b';
    ctx.beginPath();
    ctx.ellipse(0, 0, 6.5, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Landing gear, down for the final approach.
    if (state.phase === PHASE.LANDING || state.gearDown) {
      ctx.strokeStyle = '#3a3040';
      ctx.lineWidth = 4.4;
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 20, 16);
        ctx.lineTo(side * 34, 44);
        ctx.stroke();
        ctx.fillStyle = '#241c2c';
        ctx.beginPath();
        ctx.ellipse(side * 36, 50, 8.5, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#8a7f96';
        ctx.beginPath();
        ctx.ellipse(side * 36, 50, 3.6, 5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Navigation lights: red port, green starboard, white tail strobe.
    const blink = Math.sin(state.time * 5.2) > 0.55;
    const lights = [
      [-214, 4, '#ff4d4d', true],
      [214, 4, '#4dff88', true],
      [0, 60, '#ffffff', blink],
    ];
    for (const [lx, ly, colour, on] of lights) {
      if (!on) continue;
      ctx.save();
      ctx.shadowColor = colour;
      ctx.shadowBlur = 16;
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.arc(lx, ly, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  drawSpeedLines() {
    const { ctx, W, H, state } = this;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 240, 214, 0.4)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 22; i++) {
      const a = hash(i * 7.31 + Math.floor(state.time * 14) * 0.77) * Math.PI * 2;
      const r0 = H * (0.52 + hash(i * 3.17) * 0.3);
      const len = H * (0.05 + hash(i * 5.53) * 0.09);
      const cx = W / 2 + Math.cos(a) * r0 * 1.5;
      const cy = H / 2 + Math.sin(a) * r0;
      ctx.lineWidth = 1.6 + hash(i * 9.1) * 1.8;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * len * 1.5, cy + Math.sin(a) * len);
      ctx.stroke();
    }
    ctx.restore();
  }

  // --- HUD ----------------------------------------------------------------------

  panel(x, y, w, h, r = 12) {
    const { ctx } = this;
    ctx.fillStyle = PALETTE.hudPanel;
    ctx.strokeStyle = PALETTE.hudLine;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
    ctx.stroke();
  }

  drawHud(ui) {
    const { ctx, W, H, state } = this;
    const plane = state.plane;
    const u = H / 720;
    ctx.textBaseline = 'middle';

    // Compass tape with heading, top centre.
    const tapeW = 340 * u;
    const tapeX = W / 2 - tapeW / 2;
    const tapeY = 16 * u;
    this.panel(tapeX, tapeY, tapeW, 44 * u, 10 * u);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(tapeX + 4, tapeY + 3, tapeW - 8, 38 * u, 8 * u);
    ctx.clip();
    const pxPerDeg = tapeW / 96;
    const heading = ((plane.heading % 360) + 360) % 360;
    ctx.textAlign = 'center';
    for (let d = -75; d <= 75; d += 5) {
      const deg = Math.round(heading / 5) * 5 + d;
      const x = W / 2 + (deg - heading) * pxPerDeg;
      const norm = ((deg % 360) + 360) % 360;
      const major = norm % 45 === 0;
      ctx.strokeStyle = major ? PALETTE.hudInk : PALETTE.hudDim;
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(x, tapeY + 30 * u);
      ctx.lineTo(x, tapeY + (major ? 18 : 24) * u);
      ctx.stroke();
      if (norm % 45 === 0) {
        const label = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[norm];
        ctx.fillStyle = norm === 90 ? '#ffd76a' : PALETTE.hudInk;
        ctx.font = `700 ${Math.round(15 * u)}px ${FONT.ui}`;
        ctx.fillText(label, x, tapeY + 11 * u);
      }
    }
    ctx.restore();
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath();
    ctx.moveTo(W / 2 - 7 * u, tapeY + 44 * u);
    ctx.lineTo(W / 2 + 7 * u, tapeY + 44 * u);
    ctx.lineTo(W / 2, tapeY + 54 * u);
    ctx.closePath();
    ctx.fill();
    ctx.font = `700 ${Math.round(16 * u)}px ${FONT.mono}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudInk;
    ctx.fillText(`${String(Math.round(heading)).padStart(3, '0')}°`, W / 2, tapeY + 68 * u);

    // Score and combo, top left.
    this.panel(18 * u, 16 * u, 212 * u, 86 * u);
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = `700 ${Math.round(12 * u)}px ${FONT.ui}`;
    ctx.fillText('S C O R E', 34 * u, 36 * u);
    ctx.fillStyle = PALETTE.hudInk;
    ctx.font = `800 ${Math.round(32 * u)}px ${FONT.mono}`;
    ctx.fillText(String(state.score).padStart(6, '0'), 34 * u, 64 * u);
    if (state.combo >= 2) {
      const flame = 1 + Math.sin(state.time * 9) * 0.08;
      ctx.save();
      ctx.translate(34 * u, 90 * u);
      ctx.scale(flame, flame);
      ctx.fillStyle = state.combo >= 5 ? PALETTE.ringCyan : PALETTE.ringGold;
      ctx.font = `800 ${Math.round(16 * u)}px ${FONT.ui}`;
      ctx.fillText(`COMBO x${state.combo}`, 0, 0);
      ctx.restore();
    } else {
      ctx.fillStyle = PALETTE.hudDim;
      ctx.font = `600 ${Math.round(13 * u)}px ${FONT.ui}`;
      ctx.fillText(`Rings ${state.ringsHit} · Parcels ${state.parcels}`, 34 * u, 90 * u);
    }

    // Clock and distance to the lighthouse, top right.
    this.panel(W - 230 * u, 16 * u, 212 * u, 86 * u);
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = `700 ${Math.round(12 * u)}px ${FONT.ui}`;
    ctx.fillText('T I M E', W - 34 * u, 36 * u);
    const lowTime = state.clock < 10 && state.phase === PHASE.FLYING;
    ctx.fillStyle = lowTime && Math.sin(state.time * 8) > 0 ? PALETTE.danger : PALETTE.hudInk;
    ctx.font = `800 ${Math.round(32 * u)}px ${FONT.mono}`;
    ctx.fillText(`${Math.ceil(state.clock)}s`, W - 34 * u, 64 * u);
    const remaining = Math.max(0, WORLD.courseLength - state.distance);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = `600 ${Math.round(13 * u)}px ${FONT.ui}`;
    ctx.fillText(remaining > 0 ? `Lighthouse ${(remaining / 1000).toFixed(2)} km` : 'Lighthouse — final approach', W - 34 * u, 90 * u);
    // Course progress bar under the clock panel.
    const barX = W - 230 * u;
    const barY = 112 * u;
    ctx.fillStyle = 'rgba(24, 14, 40, 0.5)';
    ctx.beginPath();
    ctx.roundRect(barX, barY, 212 * u, 7 * u, 3.5 * u);
    ctx.fill();
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath();
    ctx.roundRect(barX, barY, Math.max(7 * u, 212 * u * progress(state)), 7 * u, 3.5 * u);
    ctx.fill();

    // Airspeed dial, left; altimeter, right. Instruments lit.
    this.drawDial(78 * u, H - 96 * u, 56 * u, {
      label: 'AIRSPEED',
      value: Math.round(plane.speed * 1.72),
      unit: 'kt',
      frac: clamp(plane.speed / 96, 0, 1),
      ticks: ['0', '40', '80', '120', '160'],
    });
    this.drawDial(W - 78 * u, H - 96 * u, 56 * u, {
      label: 'ALTITUDE',
      value: Math.round(plane.y * 28),
      unit: 'ft',
      frac: clamp(plane.y / 40, 0, 1),
      ticks: ['0', '280', '560', '840', '1.1k'],
    });

    // Artificial horizon, hull and boost, bottom centre.
    this.drawHorizon(W / 2, H - 84 * u, 44 * u);
    ctx.textAlign = 'center';
    for (let i = 0; i < PLANE.hull; i++) {
      const hx = W / 2 + (i - 1) * 34 * u;
      const hy = H - 24 * u;
      this.drawHeart(hx, hy, 11 * u, i < state.hull);
    }
    const boostW = 150 * u;
    ctx.fillStyle = 'rgba(24, 14, 40, 0.55)';
    ctx.beginPath();
    ctx.roundRect(W / 2 - boostW / 2, H - 152 * u, boostW, 9 * u, 4.5 * u);
    ctx.fill();
    ctx.fillStyle = plane.boosting ? '#ffb347' : '#ffd76a';
    ctx.beginPath();
    ctx.roundRect(W / 2 - boostW / 2, H - 152 * u, Math.max(9 * u, boostW * plane.boost), 9 * u, 4.5 * u);
    ctx.fill();
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = `700 ${Math.round(10.5 * u)}px ${FONT.ui}`;
    ctx.fillText('B O O S T   (SHIFT)', W / 2, H - 164 * u);

    // Next-ring guide arrow when the ring sits off the nose.
    const ring = this.nextRing();
    if (ring && state.phase === PHASE.FLYING) {
      const p = this.project(ring.x, ring.y, ring.z);
      const dx = p.x - W / 2;
      const dy = p.y - H * 0.46;
      const dist = Math.hypot(dx, dy);
      if (dist > H * 0.2) {
        const a = Math.atan2(dy, dx);
        const ax = W / 2 + Math.cos(a) * H * 0.2;
        const ay = H * 0.46 + Math.sin(a) * H * 0.2;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(a);
        ctx.fillStyle = state.combo >= 5 ? PALETTE.ringCyan : PALETTE.ringGold;
        ctx.shadowColor = ctx.fillStyle;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.moveTo(16 * u, 0);
        ctx.lineTo(-8 * u, -10 * u);
        ctx.lineTo(-3 * u, 0);
        ctx.lineTo(-8 * u, 10 * u);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = PALETTE.hudDim;
      ctx.font = `600 ${Math.round(12.5 * u)}px ${FONT.mono}`;
      ctx.fillText(`ring ${Math.round(ring.z)} m`, W / 2, H * 0.46 + 34 * u);
    }

    // Centre reticle.
    ctx.strokeStyle = 'rgba(255, 246, 224, 0.5)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(W / 2, H * 0.46, 13 * u, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(W / 2 - 22 * u, H * 0.46);
    ctx.lineTo(W / 2 - 16 * u, H * 0.46);
    ctx.moveTo(W / 2 + 16 * u, H * 0.46);
    ctx.lineTo(W / 2 + 22 * u, H * 0.46);
    ctx.stroke();

    // Banner message.
    if (state.message) {
      const m = state.message;
      const t = m.t / m.ttl;
      const alpha = t < 0.12 ? t / 0.12 : t > 0.78 ? 1 - (t - 0.78) / 0.22 : 1;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.font = `800 ${Math.round(44 * u)}px ${FONT.display}`;
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(24, 12, 36, 0.7)';
      ctx.strokeText(m.text, W / 2, H * 0.24);
      ctx.fillStyle = m.colour;
      ctx.fillText(m.text, W / 2, H * 0.24);
      if (m.sub) {
        ctx.font = `600 ${Math.round(16.5 * u)}px ${FONT.ui}`;
        ctx.lineWidth = 4;
        ctx.strokeText(m.sub, W / 2, H * 0.24 + 36 * u);
        ctx.fillStyle = PALETTE.hudInk;
        ctx.fillText(m.sub, W / 2, H * 0.24 + 36 * u);
      }
      ctx.restore();
    }

    // Controls reminder, faint, bottom left; mute state bottom right.
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255, 240, 210, 0.55)';
    ctx.font = `600 ${Math.round(12.5 * u)}px ${FONT.ui}`;
    ctx.fillText('Mouse / WASD steer · Shift boost · Space barrel roll · P pause', 20 * u, H - 20 * u);
    ctx.textAlign = 'right';
    ctx.fillText(ui.muted ? 'Sound off (M)' : 'Sound on (M)', W - 20 * u, H - 20 * u);
  }

  drawDial(cx, cy, r, { label, value, unit, frac, ticks }) {
    const { ctx } = this;
    const u = this.H / 720;
    ctx.save();
    ctx.fillStyle = 'rgba(22, 14, 38, 0.72)';
    ctx.strokeStyle = PALETTE.hudLine;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    const a0 = Math.PI * 0.75;
    const a1 = Math.PI * 2.25;
    // Lit arc up to the needle.
    ctx.strokeStyle = '#ffd76a';
    ctx.lineWidth = 3.4 * u;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.84, a0, a0 + (a1 - a0) * frac);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 240, 210, 0.3)';
    ctx.lineWidth = 1.6 * u;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.84, a0 + (a1 - a0) * frac, a1);
    ctx.stroke();
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = `600 ${Math.round(9 * u)}px ${FONT.mono}`;
    ctx.textAlign = 'center';
    ticks.forEach((label2, i) => {
      const a = a0 + ((a1 - a0) * i) / (ticks.length - 1);
      ctx.fillText(label2, cx + Math.cos(a) * r * 0.62, cy + Math.sin(a) * r * 0.62);
    });
    // Needle.
    const na = a0 + (a1 - a0) * frac;
    ctx.strokeStyle = '#fff6e0';
    ctx.lineWidth = 2.6 * u;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(na) * r * 0.16, cy - Math.sin(na) * r * 0.16);
    ctx.lineTo(cx + Math.cos(na) * r * 0.76, cy + Math.sin(na) * r * 0.76);
    ctx.stroke();
    ctx.fillStyle = '#f2a93b';
    ctx.beginPath();
    ctx.arc(cx, cy, 4.4 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.hudInk;
    ctx.font = `800 ${Math.round(17 * u)}px ${FONT.mono}`;
    ctx.fillText(`${value}`, cx, cy + r * 0.44);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = `700 ${Math.round(10 * u)}px ${FONT.ui}`;
    ctx.fillText(`${label} ${unit}`, cx, cy + r * 0.66);
    ctx.restore();
  }

  drawHorizon(cx, cy, r) {
    const { ctx, state } = this;
    const plane = state.plane;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-plane.roll * 0.92);
    const pitchOff = plane.pitch * r * 0.9;
    const sky = ctx.createLinearGradient(0, -r, 0, pitchOff);
    sky.addColorStop(0, '#7a4a8c');
    sky.addColorStop(1, '#ffb347');
    ctx.fillStyle = sky;
    ctx.fillRect(-r * 1.5, -r * 1.5, r * 3, r * 1.5 + pitchOff);
    ctx.fillStyle = '#1d4a5e';
    ctx.fillRect(-r * 1.5, pitchOff, r * 3, r * 1.5);
    ctx.strokeStyle = 'rgba(255, 246, 224, 0.9)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-r * 1.5, pitchOff);
    ctx.lineTo(r * 1.5, pitchOff);
    ctx.stroke();
    ctx.restore();
    // Fixed aircraft symbol and bezel.
    ctx.save();
    ctx.strokeStyle = PALETTE.hudLine;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffd76a';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.55, cy);
    ctx.lineTo(cx - r * 0.18, cy);
    ctx.lineTo(cx - r * 0.18, cy + r * 0.14);
    ctx.moveTo(cx + r * 0.55, cy);
    ctx.lineTo(cx + r * 0.18, cy);
    ctx.lineTo(cx + r * 0.18, cy + r * 0.14);
    ctx.stroke();
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath();
    ctx.arc(cx, cy, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawHeart(cx, cy, r, filled) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.moveTo(0, r * 0.85);
    ctx.bezierCurveTo(-r * 1.25, -r * 0.05, -r * 0.72, -r * 0.95, 0, -r * 0.38);
    ctx.bezierCurveTo(r * 0.72, -r * 0.95, r * 1.25, -r * 0.05, 0, r * 0.85);
    ctx.closePath();
    if (filled) {
      ctx.fillStyle = '#ff5a6e';
      ctx.shadowColor = '#ff5a6e';
      ctx.shadowBlur = 9;
      ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(255, 240, 210, 0.4)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.restore();
  }

  // --- Screens ------------------------------------------------------------------

  drawTitle(ui) {
    const { ctx, W, H, state } = this;
    const u = H / 720;
    // Scrim so the logo reads over the sunrise.
    const g = ctx.createLinearGradient(0, H * 0.3, 0, H);
    g.addColorStop(0, 'rgba(24, 10, 38, 0)');
    g.addColorStop(0.55, 'rgba(24, 10, 38, 0.38)');
    g.addColorStop(1, 'rgba(24, 10, 38, 0.72)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Eyebrow.
    ctx.fillStyle = 'rgba(255, 230, 190, 0.85)';
    ctx.font = `700 ${Math.round(15 * u)}px ${FONT.ui}`;
    ctx.fillText('T H E   D A W N   M A I L   R U N', W / 2, H * 0.13);
    // Logo with a gold gradient and soft shadow.
    const logoGrad = ctx.createLinearGradient(0, H * 0.16, 0, H * 0.3);
    logoGrad.addColorStop(0, '#fff3c4');
    logoGrad.addColorStop(0.55, '#ffb347');
    logoGrad.addColorStop(1, '#e56b4e');
    ctx.save();
    ctx.shadowColor = 'rgba(20, 6, 30, 0.65)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = logoGrad;
    ctx.font = `800 ${Math.round(92 * u)}px ${FONT.display}`;
    ctx.fillText('EMBERWING', W / 2, H * 0.225);
    ctx.restore();
    ctx.fillStyle = PALETTE.hudInk;
    ctx.font = `700 ${Math.round(30 * u)}px ${FONT.display}`;
    ctx.fillText('—  D A W N   P A T R O L  —', W / 2, H * 0.315);
    ctx.font = `italic 600 ${Math.round(17.5 * u)}px ${FONT.display}`;
    ctx.fillStyle = 'rgba(255, 240, 214, 0.92)';
    ctx.fillText('Thread the mail-rings, dodge the storms, beat the clock to the lighthouse.', W / 2, H * 0.365);

    // Controls card.
    const cardW = 560 * u;
    const cardX = W / 2 - cardW / 2;
    const cardY = H * 0.735;
    this.panel(cardX, cardY, cardW, 118 * u, 14 * u);
    ctx.font = `600 ${Math.round(15.5 * u)}px ${FONT.ui}`;
    ctx.fillStyle = PALETTE.hudInk;
    const lines = [
      'Steer — mouse or WASD / arrow keys',
      'Boost — SHIFT      Barrel roll — SPACE (slip through danger)',
      'Rings add time · centre hits are PERFECT · 3 hull hearts',
    ];
    lines.forEach((line, i) => ctx.fillText(line, W / 2, cardY + (28 + i * 30) * u));

    const pulse = 0.72 + 0.28 * Math.sin(state.time * 3.4);
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ffd76a';
    ctx.font = `800 ${Math.round(24 * u)}px ${FONT.ui}`;
    ctx.fillText('Press ENTER or click to fly', W / 2, H * 0.695);
    ctx.restore();

    if (ui.best > 0) {
      ctx.fillStyle = 'rgba(255, 240, 210, 0.8)';
      ctx.font = `700 ${Math.round(15 * u)}px ${FONT.mono}`;
      ctx.fillText(`Best score ${ui.best}`, W / 2, H * 0.925);
    }
  }

  drawCountdown() {
    const { ctx, W, H, state } = this;
    const u = H / 720;
    const n = Math.ceil(state.countdown);
    const frac = state.countdown - Math.floor(state.countdown);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = clamp(frac * 1.6, 0, 1);
    const scale = 1 + (1 - frac) * 0.25;
    ctx.translate(W / 2, H * 0.34);
    ctx.scale(scale, scale);
    ctx.font = `800 ${Math.round(120 * u)}px ${FONT.display}`;
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(24, 12, 36, 0.7)';
    const label = n > 0 ? String(n) : 'GO!';
    ctx.strokeText(label, 0, 0);
    ctx.fillStyle = n > 0 ? '#ffd76a' : '#7dffb0';
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }

  drawPause() {
    const { ctx, W, H } = this;
    const u = H / 720;
    ctx.fillStyle = 'rgba(18, 8, 32, 0.55)';
    ctx.fillRect(0, 0, W, H);
    this.panel(W / 2 - 210 * u, H / 2 - 95 * u, 420 * u, 190 * u, 16 * u);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.hudInk;
    ctx.font = `800 ${Math.round(40 * u)}px ${FONT.display}`;
    ctx.fillText('Paused', W / 2, H / 2 - 42 * u);
    ctx.font = `600 ${Math.round(16 * u)}px ${FONT.ui}`;
    ctx.fillStyle = PALETTE.hudDim;
    ctx.fillText('P or ESC to resume · R to restart the run', W / 2, H / 2 + 8 * u);
    ctx.fillText('Mouse / WASD steer · Shift boost · Space roll', W / 2, H / 2 + 40 * u);
  }

  drawResults(ui) {
    const { ctx, W, H, state } = this;
    const u = H / 720;
    ctx.fillStyle = 'rgba(18, 8, 32, 0.45)';
    ctx.fillRect(0, 0, W, H);
    const cardW = 520 * u;
    const cardH = 468 * u;
    const cardX = W / 2 - cardW / 2;
    const cardY = H / 2 - cardH / 2;
    this.panel(cardX, cardY, cardW, cardH, 18 * u);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const titles = {
      landed: ['MAIL DELIVERED!', '#7dffb0'],
      ditched: ['DITCHED IN THE BAY', '#ff8a7a'],
      timeout: ['OUT OF TIME', '#ffb347'],
    };
    const [title, colour] = titles[state.outcome] || titles.timeout;
    ctx.fillStyle = colour;
    ctx.font = `800 ${Math.round(42 * u)}px ${FONT.display}`;
    ctx.fillText(title, W / 2, cardY + 52 * u);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = `italic 600 ${Math.round(17 * u)}px ${FONT.display}`;
    ctx.fillText(`Rank — ${rankFor(state.score, state.outcome)}`, W / 2, cardY + 92 * u);

    ctx.fillStyle = PALETTE.hudInk;
    ctx.font = `800 ${Math.round(56 * u)}px ${FONT.mono}`;
    ctx.fillText(String(state.score), W / 2, cardY + 146 * u);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = `700 ${Math.round(12 * u)}px ${FONT.ui}`;
    ctx.fillText('F I N A L   S C O R E', W / 2, cardY + 184 * u);

    const rows = [
      ['Rings threaded', `${state.ringsHit}  (${state.ringsPerfect} perfect, ${state.ringsMissed} missed)`],
      ['Parcels collected', `${state.parcels}`],
      ['Best combo', `x${state.bestCombo}`],
      ['Hull remaining', `${state.hull} of ${PLANE.hull}`],
    ];
    if (state.finishBonus) {
      rows.push(['Time bonus', `+${state.finishBonus.timeBonus}`]);
      rows.push(['Hull bonus', `+${state.finishBonus.hullBonus}`]);
    }
    ctx.font = `600 ${Math.round(16 * u)}px ${FONT.ui}`;
    rows.forEach(([label, value], i) => {
      const y = cardY + (224 + i * 32) * u;
      ctx.textAlign = 'left';
      ctx.fillStyle = PALETTE.hudDim;
      ctx.fillText(label, cardX + 52 * u, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = PALETTE.hudInk;
      ctx.fillText(value, cardX + cardW - 52 * u, y);
    });

    ctx.textAlign = 'center';
    if (ui.best > 0) {
      ctx.fillStyle = 'rgba(255, 240, 210, 0.8)';
      ctx.font = `700 ${Math.round(14.5 * u)}px ${FONT.mono}`;
      ctx.fillText(ui.newBest ? `New best score!` : `Best score ${ui.best}`, W / 2, cardY + cardH - 66 * u);
    }
    const pulse = 0.72 + 0.28 * Math.sin(state.time * 3.4);
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ffd76a';
    ctx.font = `800 ${Math.round(20 * u)}px ${FONT.ui}`;
    ctx.fillText('Press ENTER to fly again', W / 2, cardY + cardH - 32 * u);
    ctx.restore();
  }
}
