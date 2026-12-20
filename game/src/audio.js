// All sound is synthesised with WebAudio — no audio files, no network.
//
// A puttering radial engine (sawtooth + filtered noise whose pitch follows
// the throttle), wind that rises with airspeed, a ring chime that climbs a
// pentatonic ladder as the combo grows, thunder for the storm cells, and
// small UI and fanfare cues. The context is created on the first user
// gesture, as browsers require, and M mutes everything.

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineNodes = null;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);
    this.startEngine();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }

  noiseBuffer() {
    if (this._noise) return this._noise;
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this._noise = buf;
    return buf;
  }

  startEngine() {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 58;
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 29;
    const putter = ctx.createOscillator(); // amplitude wobble = piston putter
    putter.type = 'sine';
    putter.frequency.value = 13;
    const putterGain = ctx.createGain();
    putterGain.gain.value = 0.35;
    const engineGain = ctx.createGain();
    engineGain.gain.value = 0.5;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    osc.connect(filter);
    sub.connect(filter);
    putter.connect(putterGain);
    putterGain.connect(engineGain.gain);
    filter.connect(engineGain);
    engineGain.connect(this.master);
    osc.start();
    sub.start();
    putter.start();

    const wind = ctx.createBufferSource();
    wind.buffer = this.noiseBuffer();
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 900;
    windFilter.Q.value = 0.6;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.0;
    wind.connect(windFilter).connect(windGain).connect(this.master);
    wind.start();

    this.engineNodes = { osc, sub, putter, filter, engineGain, windGain, windFilter };
  }

  /** Called every frame with 0..1 throttle and whether the engine is on. */
  engine(throttle, on) {
    if (!this.ctx || !this.engineNodes) return;
    const t = this.ctx.currentTime;
    const n = this.engineNodes;
    const base = on ? 52 + throttle * 46 : 0;
    n.osc.frequency.setTargetAtTime(Math.max(base, 1), t, 0.08);
    n.sub.frequency.setTargetAtTime(Math.max(base / 2, 1), t, 0.08);
    n.putter.frequency.setTargetAtTime(11 + throttle * 9, t, 0.1);
    n.filter.frequency.setTargetAtTime(360 + throttle * 700, t, 0.1);
    n.engineGain.gain.setTargetAtTime(on ? 0.16 + throttle * 0.1 : 0, t, 0.12);
    n.windGain.gain.setTargetAtTime(on ? 0.015 + throttle * 0.075 : 0, t, 0.15);
    n.windFilter.frequency.setTargetAtTime(700 + throttle * 900, t, 0.15);
  }

  tone(freq, dur, { type = 'sine', gain = 0.18, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noiseBurst(dur, { gain = 0.2, freq = 800, q = 0.8, type = 'bandpass', delay = 0 } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  // --- Game cues -----------------------------------------------------------

  /** Ring threaded; pitch climbs a pentatonic ladder with the combo. */
  ring(combo, perfect) {
    const ladder = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760];
    const base = ladder[Math.min(combo, ladder.length - 1)];
    this.tone(base, 0.34, { gain: 0.16 });
    this.tone(base * 1.5, 0.4, { gain: 0.1, delay: 0.05 });
    if (perfect) {
      this.tone(base * 2, 0.5, { gain: 0.12, delay: 0.1 });
      this.tone(base * 3, 0.45, { gain: 0.05, delay: 0.16 });
    }
  }

  miss() {
    this.tone(196, 0.28, { type: 'triangle', gain: 0.12, slideTo: 147 });
  }

  parcel() {
    this.tone(1318.51, 0.16, { gain: 0.1 });
    this.tone(1760, 0.22, { gain: 0.09, delay: 0.06 });
  }

  roll() {
    this.noiseBurst(0.55, { gain: 0.1, freq: 1200, q: 1.4 });
    this.tone(392, 0.5, { type: 'sine', gain: 0.05, slideTo: 784 });
  }

  damage() {
    this.noiseBurst(0.4, { gain: 0.3, freq: 240, q: 0.5, type: 'lowpass' });
    this.tone(98, 0.45, { type: 'sawtooth', gain: 0.14, slideTo: 55 });
  }

  thunder() {
    this.noiseBurst(1.4, { gain: 0.16, freq: 110, q: 0.4, type: 'lowpass' });
    this.noiseBurst(0.25, { gain: 0.1, freq: 2600, q: 0.7, type: 'highpass' });
  }

  beep(final) {
    this.tone(final ? 1046.5 : 659.25, final ? 0.5 : 0.18, { type: 'square', gain: 0.07 });
  }

  click() {
    this.tone(880, 0.08, { type: 'triangle', gain: 0.08 });
  }

  fanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    notes.forEach((f, i) => this.tone(f, 0.42, { type: 'triangle', gain: 0.14, delay: i * 0.13 }));
    this.tone(1318.51, 0.9, { gain: 0.12, delay: notes.length * 0.13 });
  }

  crash() {
    this.noiseBurst(1.1, { gain: 0.34, freq: 180, q: 0.4, type: 'lowpass' });
    this.tone(73.4, 1.2, { type: 'sawtooth', gain: 0.16, slideTo: 36 });
  }
}
