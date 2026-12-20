// Emberwing: Dawn Patrol — tuning constants and the dawn palette.
//
// The whole game is a hand-rolled pseudo-3D chase view on a 2D canvas: the
// plane flies forward through a world measured in "units", every entity
// carries an (x, y, z) position ahead of the camera, and the renderer
// projects with scale = FOCAL / z. One unit is roughly one metre of
// wingspan, so the HUD can honestly report knots and feet derived from the
// same numbers the physics uses.

export const WORLD = {
  // Playable corridor: x is lateral, y is altitude above the sea.
  minX: -27,
  maxX: 27,
  minY: 3.2,
  maxY: 36,
  viewDistance: 460, // entities spawn this far ahead and are culled behind
  courseLength: 4700, // units from takeoff to the lighthouse airstrip
  startTime: 55, // seconds on the clock at the start
  ringTimeBonus: 1.4, // seconds a threaded ring adds back
  maxTime: 80,
};

export const PLANE = {
  steerSpeedX: 34, // lateral units per second at full deflection
  steerSpeedY: 24,
  baseSpeed: 47, // forward units per second at the start of a run
  topSpeed: 74, // ...and by the final approach
  boostBonus: 17, // extra forward speed while boosting
  boostDrain: 0.34, // boost meter per second
  boostRegen: 0.16,
  rollTime: 0.72, // seconds a barrel roll takes (invulnerable throughout)
  rollCooldown: 1.5,
  hull: 3,
};

export const SCORE = {
  ringGood: 100,
  ringPerfect: 250,
  parcel: 60,
  styleRoll: 150, // barrel-rolling through a ring
  timeBonusPerSecond: 20,
  hullBonus: 300,
};

// Golden-hour palette: indigo zenith melting through rose to a gold horizon,
// teal sea below, cream-and-ember aircraft. Every colour in the game is
// picked from here so the frame always reads as one sunrise.
export const PALETTE = {
  zenith: '#241243',
  skyHigh: '#4b2566',
  skyMid: '#9c3d63',
  skyLow: '#e56b4e',
  horizon: '#ffb347',
  sunCore: '#fff3c4',
  sunGlow: 'rgba(255, 176, 84, 0.55)',
  seaFar: '#7a4a6b',
  seaMid: '#2e5f74',
  seaNear: '#123c52',
  glitter: 'rgba(255, 205, 120, 0.85)',
  mountainFar: 'rgba(90, 52, 96, 0.55)',
  mountainNear: 'rgba(52, 34, 74, 0.78)',
  islandSand: '#e8b07d',
  islandGreen: '#2f6b4f',
  islandDark: '#1d4a38',
  rock: '#4a3a52',
  rockLit: '#8a5f63',
  cloudWarm: '#ffd9b0',
  cloudShade: '#b97a8c',
  stormDark: '#2c2a44',
  stormLit: '#565073',
  ringGold: '#ffc94d',
  ringCyan: '#54f0e0',
  parcel: '#ffe9a3',
  planeRed: '#c63a2e',
  planeRedDark: '#93271e',
  planeCream: '#f6e3c2',
  planeCreamShade: '#dfc49c',
  canopy: '#9fd8e8',
  hudInk: '#fff6e0',
  hudDim: 'rgba(255, 240, 210, 0.62)',
  hudPanel: 'rgba(24, 14, 40, 0.46)',
  hudLine: 'rgba(255, 214, 150, 0.55)',
  danger: '#ff5a4d',
  good: '#7dffb0',
};

export const FONT = {
  display: 'Georgia, "Times New Roman", serif',
  ui: '"Segoe UI", system-ui, -apple-system, sans-serif',
  mono: '"SF Mono", Consolas, "Liberation Mono", monospace',
};
