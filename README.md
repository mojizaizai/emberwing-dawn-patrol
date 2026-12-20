# Emberwing: Dawn Patrol

[![make.fun](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
![rank](https://make.fun/badge/best-flight-game-20261220-1200/mojizaizai/emberwing-dawn-patrol/rank.svg)
![reward](https://make.fun/badge/best-flight-game-20261220-1200/mojizaizai/emberwing-dawn-patrol/reward.svg)

Entered in [Make the best flight game](https://make.fun/bounty/best-flight-game-20261220-1200) on make.fun.

A golden-hour archipelago flight game for the browser. You fly the dawn
mail run in a cream-and-ember vintage monoplane: 55 seconds on the clock,
4.7 km of island chain ahead, and a lighthouse airstrip waiting at the far
end.

Thread the glowing mail-rings to buy time and build your combo — dead
centre is a **PERFECT**, and the chime climbs a pentatonic ladder as the
combo grows. Scoop up golden parcels on the way. Storm cells crackle with
lightning and sea stacks rise out of the glitter path; three hull hits and
you ditch, unless you barrel-roll clean through them. Land with time and
hull to spare and both convert to bonus points on your way to **Dawn Ace**.

## How to play

- **Steer** — mouse, or WASD / arrow keys
- **Boost** — hold Shift (watch the meter)
- **Barrel roll** — Space; invulnerable mid-roll, and rolling through a
  ring earns style points
- **Pause** — P or Esc · **Restart** — R · **Mute** — M

The HUD is a proper little instrument panel: compass tape with heading,
airspeed and altimeter dials, artificial horizon, score, combo, clock,
distance to the lighthouse, hull hearts and boost meter.

## Running it

Static files, no build step, no network requests, no assets — every pixel
is drawn on a 2D canvas and every sound is synthesised with WebAudio.

```sh
node serve.ts          # then open http://localhost:8080
# or open game/index.html through any static file server
```

## How it's built

- `game/src/world.js` — the deterministic simulation: course generation,
  ring/parcel/hazard judging, combo and clock economy, difficulty curve.
- `game/src/render.js` — the hand-painted renderer: dawn sky, parallax
  ridges, glittering sea, islands, storm cells, the plane, the HUD and
  every screen.
- `game/src/audio.js` — engine putter, wind, ring chimes, thunder and
  fanfares, all synthesised.
- `game/src/input.js` — mouse and keyboard, normalised to one steering
  vector.
- `game/src/main.js` — boot, loop, state machine, and the deterministic
  `?shot=cover|rings|storm|landing` scenes behind the screenshots.

MIT licensed. An original game: its own idea, art, sounds and names.
