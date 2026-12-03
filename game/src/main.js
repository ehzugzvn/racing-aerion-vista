// AERION VISTA GP — a golden-hour pseudo-3D hover racer above a sea of clouds.
// Single-file canvas game, no external assets. Deterministic: one seeded RNG
// builds the track, the decor and the rival field, and shot modes freeze a
// staged scene so screenshots are identical on every run.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = 1280, H = 800;
const statusEl = document.getElementById('status');

// ---------------------------------------------------------------- utilities
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeIn = (a, b, t) => a + (b - a) * t * t;
const easeInOut = (a, b, t) => a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);
const overlap = (x1, w1, x2, w2, pct = 1) => {
  const half = pct / 2;
  return !(x1 + w1 * half < x2 - w2 * half || x1 - w1 * half > x2 + w2 * half);
};
function fmtTime(t) {
  if (!isFinite(t) || t == null) return '--:--.--';
  const m = Math.floor(t / 60), s = t - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2);
}
function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(hexA, hexB, t) {
  const a = hexRgb(hexA), b = hexRgb(hexB);
  const c = a.map((v, i) => Math.round(lerp(v, b[i], clamp(t, 0, 1))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

// ---------------------------------------------------------------- track
const SEG = 200;               // segment length (world units)
const RUMBLE = 3;              // segments per colour band
const ROAD_W = 2050;           // road half-width
const CAM_H = 1240;            // camera height: high enough to see the vista
const DRAW = 118;              // segments drawn ahead
const FOG_DENSITY = 4.6;
const MAX_SPEED = 11800;
const TOTAL_LAPS = 3;

const segments = [];
const gates = [];

function lastY() { return segments.length === 0 ? 0 : segments[segments.length - 1].p2.world.y; }
function addSegment(curve, y) {
  const n = segments.length;
  segments.push({
    index: n,
    curve,
    p1: { world: { x: 0, y: lastY(), z: n * SEG }, camera: {}, screen: {} },
    p2: { world: { x: 0, y, z: (n + 1) * SEG }, camera: {}, screen: {} },
    sprites: [],
    fog: 0, clip: 0, looped: false, projected: false,
    band: Math.floor(n / RUMBLE) % 2,
  });
}
function addRoad(enter, hold, leave, curve, y) {
  const startY = lastY(), endY = startY + y * SEG;
  const total = enter + hold + leave;
  for (let n = 0; n < enter; n++) addSegment(easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
  for (let n = 0; n < hold; n++) addSegment(curve, easeInOut(startY, endY, (enter + n) / total));
  for (let n = 0; n < leave; n++) addSegment(easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
}

function buildTrack() {
  segments.length = 0; gates.length = 0;
  addRoad(22, 22, 22, 0, 6);        // opening straight, gentle rise
  addRoad(18, 20, 18, 2.2, 10);     // long right sweeper toward the sun
  addRoad(16, 18, 16, -3.4, -6);    // left over the island chain
  addRoad(14, 16, 14, 0, 14);       // climb to the sky-city ridge
  addRoad(16, 22, 16, 4.4, -10);    // fast right, waterfall country
  addRoad(18, 18, 18, -2.0, 4);
  addRoad(14, 20, 14, -5.0, 16);    // hard left hairpin climb
  addRoad(20, 24, 20, 1.6, -18);    // descent, vista opens up
  addRoad(16, 18, 16, 3.6, 2);
  addRoad(18, 20, 18, -4.2, 10);
  addRoad(24, 24, 24, 0.8, -14);    // home straight under the ring gates
  // Close the loop in height.
  const drop = lastY();
  const n = segments.length;
  for (let i = 0; i < n; i++) {
    const f = i / n;
    segments[i].p1.world.y -= drop * f;
    segments[i].p2.world.y -= drop * ((i + 1) / n);
  }
  // Decor: ring gates, floating islands, crystal spires, chevron boards, lanterns.
  const rng = mulberry32(20261202);
  for (let i = 0; i < n; i++) {
    const s = segments[i];
    if (i % 72 === 36) { s.sprites.push({ type: 'gate', offset: 0, variant: gates.length % 3 }); gates.push(i); }
    if (i % 17 === 6) s.sprites.push({ type: 'island', offset: (Math.floor(i / 17) % 2 ? 1 : -1) * (1.95 + rng() * 0.55), variant: Math.floor(rng() * 4), seed: rng() * 100 });
    if (i % 29 === 14) s.sprites.push({ type: 'island', offset: (Math.floor(i / 29) % 2 ? -1 : 1) * (3.1 + rng() * 0.8), variant: Math.floor(rng() * 4), seed: rng() * 100 });
    if (i % 23 === 11) s.sprites.push({ type: 'crystal', offset: (Math.floor(i / 23) % 2 ? -1 : 1) * (1.85 + rng() * 0.5), variant: Math.floor(rng() * 3), seed: rng() * 100 });
    if (Math.abs(s.curve) > 2.4 && i % 6 === 0) {
      s.sprites.push({ type: 'chevron', offset: -Math.sign(s.curve) * 1.32, dir: Math.sign(s.curve), variant: Math.floor(i / 4) % 3 });
    }
    if (i % 9 === 3) s.sprites.push({ type: 'lantern', offset: (Math.floor(i / 9) % 2 ? 1 : -1) * 1.16, variant: i % 2 });
    if (i % 13 === 8) s.sprites.push({ type: 'rock', offset: (rng() < 0.5 ? -1 : 1) * (1.7 + rng() * 1.4), seed: rng() * 100 });
  }
}
buildTrack();
const TRACK_LEN = segments.length * SEG;
const findSegment = (z) => segments[Math.floor(z / SEG) % segments.length];

// ---------------------------------------------------------------- field
const RIVAL_DEFS = [
  ['MIRA', '#ff5d73', '#ffd166'], ['VESK', '#7c5cff', '#4de3ff'], ['ORIN', '#ffb340', '#ff5d73'],
  ['TALO', '#2fd6a3', '#eafff5'], ['NYX', '#3a3f8f', '#ff4dd2'], ['JUNO', '#ff8a3d', '#fff3c4'],
  ['KAIRO', '#35b6ff', '#b8ff5e'], ['SOLA', '#ffd166', '#ff7a3d'], ['RHEA', '#c86bff', '#4de3ff'],
  ['DUNE', '#e0a458', '#7a4a21'], ['PIXL', '#4de3ff', '#ff4dd2'],
];

const G = {
  state: 'title',            // title | race | finished
  shot: null,
  time: 0, raceTime: 0, lapTime: 0, bestLap: null, lastLap: null,
  position: 0,            // distance within current lap
  total: 0,               // total race distance
  playerX: 0, speed: 0, steer: 0, tilt: 0,
  lap: 1, pos: 12,
  boost: 45, boosting: false, slipstream: false, fovKick: 0,
  skyShift: 0, hillShift: 0,
  rivals: [], particles: [], standings: null, finishTime: null, finishPos: null,
  message: '', messageT: 0,
};
window.__game = G;

function resetRace() {
  const rng = mulberry32(77003);
  G.state = 'race'; G.time = 0; G.raceTime = 0; G.lapTime = 0;
  G.bestLap = null; G.lastLap = null;
  G.position = 0; G.total = 0; G.playerX = 0; G.speed = 0; G.steer = 0; G.tilt = 0;
  G.lap = 1; G.pos = 12; G.boost = 45; G.boosting = false; G.slipstream = false; G.fovKick = 0;
  G.skyShift = 0; G.hillShift = 0; G.particles = []; G.standings = null;
  G.finishTime = null; G.finishPos = null; G.message = 'GO!'; G.messageT = 1.1;
  G.rivals = RIVAL_DEFS.map(([name, color, accent], i) => ({
    name, color, accent, number: i + 2,
    total: 900 + i * 780 + rng() * 300,        // grid ahead of the player
    offset: [-0.55, 0.5, -0.15, 0.68, -0.7, 0.25, -0.4, 0.6, -0.62, 0.1, 0.45][i],
    baseSpeed: 9050 + rng() * 1750,
    wobble: rng() * Math.PI * 2,
    laneTimer: rng() * 4,
  }));
  updateRank();
  if (statusEl) statusEl.textContent = 'Race started. Lap 1 of 3.';
}
function updateRank() {
  G.pos = 1 + G.rivals.filter((r) => r.total > G.total).length;
}

// ---------------------------------------------------------------- input
const keys = {};
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  keys[k] = true;
  if (k === 'enter' && G.state === 'title' && !G.shot) resetRace();
  if (k === 'r' && !G.shot && G.state !== 'title') resetRace();
  if (k === 'r' && !G.shot && G.state === 'title') resetRace();
});
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
canvas.addEventListener('pointerdown', () => {
  if (G.shot) return;
  if (G.state === 'title') resetRace();
});
const down = (...ks) => ks.some((k) => keys[k]);

// ---------------------------------------------------------------- update
function update(dt) {
  G.time += dt;
  if (G.messageT > 0) G.messageT -= dt;

  if (G.state === 'title') {
    // Slow scenic cruise behind the title card.
    G.speed = lerp(G.speed, 5200, dt * 0.6);
    G.total += G.speed * dt;
    G.position = G.total % TRACK_LEN;
    const seg = findSegment(G.position);
    G.playerX = lerp(G.playerX, clamp(-seg.curve * 0.08, -0.4, 0.4), dt);
    G.skyShift += seg.curve * (G.speed / MAX_SPEED) * dt * 14;
    return;
  }
  if (G.state !== 'race') { G.speed = Math.max(0, G.speed - 2600 * dt); return; }

  G.raceTime += dt; G.lapTime += dt;
  const playerSeg = findSegment(G.position);
  const speedPct = G.speed / MAX_SPEED;
  const dx = dt * 2.35 * Math.max(0.25, speedPct);

  G.steer = 0;
  if (down('a', 'arrowleft')) { G.playerX -= dx; G.steer = -1; }
  if (down('d', 'arrowright')) { G.playerX += dx; G.steer = 1; }
  G.playerX -= dx * speedPct * playerSeg.curve * 0.32;   // centrifugal drift
  G.tilt = lerp(G.tilt, G.steer * 0.16 + playerSeg.curve * speedPct * 0.012, dt * 7);
  G.playerX = clamp(G.playerX, -2.4, 2.4);

  // Slipstream: tuck in behind a rival to charge the boost.
  G.slipstream = false;
  for (const r of G.rivals) {
    const gap = r.total - G.total;
    if (gap > 700 && gap < 3300 && Math.abs(r.offset - G.playerX) < 0.5) { G.slipstream = true; break; }
  }
  if (G.slipstream && !G.boosting) G.boost = clamp(G.boost + 30 * dt, 0, 100);

  const wantBoost = down(' ') && G.boost > 1 && G.speed > 3000;
  G.boosting = wantBoost;
  if (G.boosting) G.boost = clamp(G.boost - 42 * dt, 0, 100);
  G.fovKick = lerp(G.fovKick, G.boosting ? 1 : 0, dt * (G.boosting ? 3.2 : 2.0));

  const offroad = Math.abs(G.playerX) > 1.02;
  const topSpeed = (G.boosting ? MAX_SPEED * 1.34 : MAX_SPEED) * (offroad ? 0.42 : 1);
  if (down('w', 'arrowup')) G.speed += 5400 * dt;
  else if (down('s', 'arrowdown')) G.speed -= 9800 * dt;
  else G.speed -= 1500 * dt;
  if (G.boosting) G.speed += 6200 * dt;
  G.speed = clamp(G.speed, 0, Math.max(topSpeed, G.speed - 7000 * dt));

  // Rival contact: a nudge, not a wall.
  for (const r of G.rivals) {
    const gap = r.total - G.total;
    if (Math.abs(gap) < 420 && overlap(G.playerX, 0.62, r.offset, 0.62, 0.85)) {
      G.speed = Math.min(G.speed, r.baseSpeed * 0.94);
      G.playerX += (G.playerX < r.offset ? -1 : 1) * dt * 1.4;
    }
  }

  const prevTotal = G.total;
  G.total += G.speed * dt;
  G.position = G.total % TRACK_LEN;
  G.skyShift += playerSeg.curve * speedPct * dt * 16;
  G.hillShift += playerSeg.curve * speedPct * dt * 5;

  // Lap crossing.
  const prevLap = Math.floor(prevTotal / TRACK_LEN), newLap = Math.floor(G.total / TRACK_LEN);
  if (newLap > prevLap) {
    G.lastLap = G.lapTime;
    if (G.bestLap == null || G.lapTime < G.bestLap) G.bestLap = G.lapTime;
    G.lapTime = 0;
    if (newLap >= TOTAL_LAPS) { finishRace(); return; }
    G.lap = newLap + 1;
    G.message = G.lap === TOTAL_LAPS ? 'FINAL LAP' : 'LAP ' + G.lap;
    G.messageT = 1.6;
    if (statusEl) statusEl.textContent = 'Lap ' + G.lap + ' of 3, position ' + G.pos + ' of 12.';
  }

  // Rivals: pace, lane wander, gentle rubber-banding.
  for (const r of G.rivals) {
    r.wobble += dt * 0.7;
    r.laneTimer -= dt;
    if (r.laneTimer < 0) {
      r.laneTimer = 2.5 + ((Math.sin(r.wobble * 7.3) * 0.5 + 0.5) * 3);
      r.target = clamp(Math.sin(r.wobble * 3.1) * 0.72, -0.78, 0.78);
    }
    r.offset = lerp(r.offset, r.target ?? r.offset, dt * 0.55);
    const gap = r.total - G.total;
    const band = clamp(-gap * 0.012, -420, 520);
    const pace = r.baseSpeed + Math.sin(r.wobble) * 260 + band;
    r.total += pace * dt;
  }
  updateRank();

  // Boost / slipstream particles streaming past the hull.
  if ((G.boosting || (G.slipstream && G.speed > 8000)) && G.particles.length < 90) {
    for (let i = 0; i < 3; i++) {
      G.particles.push({
        x: W / 2 + (Math.sin(G.time * 91 + i * 37) * 0.5) * 560,
        y: 470 + ((G.time * 733 + i * 211) % 300),
        v: 900 + (i % 3) * 260, life: 0.5,
      });
    }
  }
  for (const p of G.particles) { p.y += p.v * dt; p.life -= dt; }
  G.particles = G.particles.filter((p) => p.life > 0 && p.y < H + 40);
}

function finishRace() {
  G.state = 'finished';
  G.finishTime = G.raceTime;
  updateRank();
  G.finishPos = G.pos;
  const rows = G.rivals.map((r) => ({ name: r.name, total: r.total, you: false }));
  rows.push({ name: 'YOU', total: G.total, you: true });
  rows.sort((a, b) => b.total - a.total);
  const lead = rows[0].total;
  G.standings = rows.map((r, i) => ({
    pos: i + 1, name: r.name, you: r.you,
    gap: r.you ? fmtTime(G.finishTime) : (i === 0 ? 'WINNER' : '+' + ((lead - r.total) / 9800).toFixed(2)),
  }));
  if (statusEl) statusEl.textContent = 'Finished P' + G.finishPos + ' in ' + fmtTime(G.finishTime) + '. Press R to race again.';
}

// ---------------------------------------------------------------- backdrop
// Pre-generated scenery (seeded once): clouds, skyline, birds, far islands.
const scenery = (() => {
  const rng = mulberry32(48151623);
  const clouds = [];
  for (let i = 0; i < 46; i++) clouds.push({ x: rng() * 2200, y: 36 + rng() * 300, s: 0.5 + rng() * 1.5, layer: i % 3, a: 0.35 + rng() * 0.5 });
  const towers = [];
  let tx = 0;
  while (tx < 2400) {
    const w = 26 + rng() * 64, h = 60 + rng() * 190;
    const wins = [];
    for (let k = 0; k < h / 14; k++) if (rng() < 0.55) wins.push([rng(), rng()]);
    towers.push({ x: tx, w, h, spire: rng() < 0.4, wins });
    tx += w + 6 + rng() * 42;
  }
  const birds = [];
  for (let i = 0; i < 11; i++) birds.push({ x: rng() * 1600, y: 70 + rng() * 190, s: 0.6 + rng() * 0.9, ph: rng() * 9 });
  const farIslands = [];
  for (let i = 0; i < 9; i++) farIslands.push({ x: rng() * 2400, y: 268 + rng() * 74, s: 0.5 + rng() * 1.1, falls: rng() < 0.6 });
  const stars = [];
  for (let i = 0; i < 90; i++) stars.push({ x: rng() * W, y: rng() * 210, r: rng() * 1.4 + 0.4, a: 0.25 + rng() * 0.6 });
  return { clouds, towers, birds, farIslands, stars };
})();

const HORIZON = 356;

function drawSky(t) {
  const sky = ctx.createLinearGradient(0, 0, 0, HORIZON + 60);
  sky.addColorStop(0, '#2a1a52');
  sky.addColorStop(0.34, '#5b2a6e');
  sky.addColorStop(0.58, '#a03d63');
  sky.addColorStop(0.8, '#e86a4e');
  sky.addColorStop(1, '#ffb35c');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, HORIZON + 60);

  // Early stars in the violet zenith.
  for (const s of scenery.stars) {
    ctx.globalAlpha = s.a * clamp(1 - s.y / 220, 0, 1);
    ctx.fillStyle = '#ffe9f4';
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // The huge low sun, slightly right of centre, with a layered glow.
  const sunX = 812 - G.skyShift * 0.12, sunY = HORIZON - 84;
  const glow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 430);
  glow.addColorStop(0, 'rgba(255,214,140,0.85)');
  glow.addColorStop(0.35, 'rgba(255,160,90,0.38)');
  glow.addColorStop(1, 'rgba(255,120,80,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 440, sunY - 440, 880, 880);
  const disc = ctx.createLinearGradient(0, sunY - 150, 0, sunY + 150);
  disc.addColorStop(0, '#fff3c4');
  disc.addColorStop(0.55, '#ffd166');
  disc.addColorStop(1, '#ff8a3d');
  ctx.fillStyle = disc;
  ctx.beginPath(); ctx.arc(sunX, sunY, 134, 0, 7); ctx.fill();
  // Thin cloud bands slicing the disc.
  ctx.fillStyle = 'rgba(160,61,99,0.35)';
  for (const [dy, hh] of [[-38, 7], [6, 10], [52, 13], [96, 16]]) {
    ctx.beginPath(); ctx.ellipse(sunX, sunY + dy, 150, hh, 0, 0, 7); ctx.fill();
  }

  // Layered clouds: dark violet bellies, warm lit tops.
  for (let layer = 0; layer < 3; layer++) {
    const par = [0.05, 0.12, 0.22][layer];
    for (const c of scenery.clouds) {
      if (c.layer !== layer) continue;
      let x = (c.x - G.skyShift * par * 8 - t * (2 + layer * 2)) % 2200;
      if (x < -260) x += 2200;
      x -= 260;
      const s = c.s * (0.7 + layer * 0.35);
      ctx.globalAlpha = c.a * (0.34 + layer * 0.14);
      ctx.fillStyle = layer === 2 ? '#8a3d68' : '#6e3568';
      for (const [ox, oy, r] of [[0, 0, 40], [36, 5, 29], [-38, 7, 27], [12, -12, 25]]) {
        ctx.beginPath(); ctx.ellipse(x + ox * s, c.y + oy * s, r * s * 1.35, r * s * 0.46, 0, 0, 7); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,179,92,0.20)';
      ctx.beginPath(); ctx.ellipse(x, c.y - 14 * s, 48 * s, 8 * s, 0, 0, 7); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // Birds crossing the light.
  ctx.strokeStyle = 'rgba(38,18,54,0.85)';
  ctx.lineCap = 'round';
  for (const b of scenery.birds) {
    let x = (b.x + t * 26 * b.s - G.skyShift * 0.4) % 1700;
    if (x < -80) x += 1700;
    x -= 80;
    const y = b.y + Math.sin(t * 0.9 + b.ph) * 7;
    const flap = Math.sin(t * 7 + b.ph) * 5 * b.s;
    ctx.lineWidth = 2.2 * b.s;
    ctx.beginPath();
    ctx.moveTo(x - 13 * b.s, y - flap);
    ctx.quadraticCurveTo(x - 4 * b.s, y + 3 * b.s, x, y);
    ctx.quadraticCurveTo(x + 4 * b.s, y + 3 * b.s, x + 13 * b.s, y - flap);
    ctx.stroke();
  }
}

function drawSkyline() {
  // Far floating islands on the haze line.
  for (const isl of scenery.farIslands) {
    let x = (isl.x - G.skyShift * 1.6) % 2400;
    if (x < -300) x += 2400;
    x -= 300;
    const s = isl.s;
    ctx.fillStyle = 'rgba(90,44,96,0.55)';
    ctx.beginPath();
    ctx.moveTo(x - 90 * s, isl.y);
    ctx.lineTo(x + 90 * s, isl.y);
    ctx.lineTo(x + 26 * s, isl.y + 52 * s);
    ctx.lineTo(x, isl.y + 78 * s);
    ctx.lineTo(x - 30 * s, isl.y + 50 * s);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,179,92,0.5)';
    ctx.fillRect(x - 90 * s, isl.y - 4 * s, 180 * s, 4 * s);
    if (isl.falls) {
      const fg = ctx.createLinearGradient(0, isl.y, 0, isl.y + 120 * s);
      fg.addColorStop(0, 'rgba(190,240,255,0.5)');
      fg.addColorStop(1, 'rgba(190,240,255,0)');
      ctx.fillStyle = fg;
      ctx.fillRect(x + 34 * s, isl.y, 7 * s, 120 * s);
    }
  }
  // Distant sky-city spires with lit windows.
  for (const layer of [0, 1]) {
    const par = layer === 0 ? 0.7 : 1.7;
    const base = HORIZON + 8 + layer * 4;
    for (const tw of scenery.towers) {
      let x = (tw.x - G.skyShift * par * 2.2) % 2400;
      if (x < -200) x += 2400;
      x -= 200;
      const h = tw.h * (layer === 0 ? 0.46 : 0.66);
      ctx.fillStyle = layer === 0 ? 'rgba(107,52,110,0.45)' : 'rgba(58,30,82,0.78)';
      ctx.fillRect(x, base - h, tw.w, h);
      if (tw.spire) {
        ctx.beginPath();
        ctx.moveTo(x + tw.w * 0.18, base - h);
        ctx.lineTo(x + tw.w * 0.5, base - h - 42 - tw.w * 0.4);
        ctx.lineTo(x + tw.w * 0.82, base - h);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,209,102,0.9)';
        ctx.beginPath(); ctx.arc(x + tw.w * 0.5, base - h - 44 - tw.w * 0.4, 2.4, 0, 7); ctx.fill();
      }
      if (layer === 1) {
        ctx.fillStyle = 'rgba(255,209,102,0.85)';
        for (const [fx, fy] of tw.wins) ctx.fillRect(x + 4 + fx * (tw.w - 9), base - h + 8 + fy * (h - 18), 3.4, 4.6);
      }
    }
  }
  // Atmospheric haze swallowing the horizon.
  const haze = ctx.createLinearGradient(0, HORIZON - 90, 0, HORIZON + 46);
  haze.addColorStop(0, 'rgba(255,170,100,0)');
  haze.addColorStop(0.75, 'rgba(255,170,100,0.34)');
  haze.addColorStop(1, 'rgba(255,190,120,0.5)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, HORIZON - 90, W, 136);
}

function drawCloudSea() {
  const sea = ctx.createLinearGradient(0, HORIZON, 0, H);
  sea.addColorStop(0, '#f7a56b');
  sea.addColorStop(0.25, '#c65f74');
  sea.addColorStop(0.6, '#6e3568');
  sea.addColorStop(1, '#38204f');
  ctx.fillStyle = sea;
  ctx.fillRect(0, HORIZON, W, H - HORIZON);
  // Sun glitter path on the cloud tops.
  const gx = 812 - G.skyShift * 0.12;
  const glit = ctx.createLinearGradient(gx - 190, 0, gx + 190, 0);
  glit.addColorStop(0, 'rgba(255,200,110,0)');
  glit.addColorStop(0.5, 'rgba(255,205,120,0.30)');
  glit.addColorStop(1, 'rgba(255,200,110,0)');
  ctx.fillStyle = glit;
  ctx.beginPath();
  ctx.moveTo(gx - 60, HORIZON); ctx.lineTo(gx + 60, HORIZON);
  ctx.lineTo(gx + 300, H); ctx.lineTo(gx - 300, H);
  ctx.closePath(); ctx.fill();
}

// ---------------------------------------------------------------- road
const FOG_COLOR = '#f2a06e';
function poly(x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
  ctx.closePath(); ctx.fill();
}
function project(p, camX, camY, camZ, camDepth) {
  p.camera.x = (p.world.x || 0) - camX;
  p.camera.y = (p.world.y || 0) - camY;
  p.camera.z = (p.world.z || 0) - camZ;
  p.screen.scale = camDepth / p.camera.z;
  p.screen.x = Math.round(W / 2 + p.screen.scale * p.camera.x * W / 2);
  p.screen.y = Math.round(H * 0.452 - p.screen.scale * p.camera.y * H / 2);
  p.screen.w = Math.round(p.screen.scale * ROAD_W * W / 2);
}

function renderSegment(seg) {
  const p1 = seg.p1.screen, p2 = seg.p2.screen;
  const fog = seg.fog;
  const band = seg.band;
  // Cloud-sea shoulder either side of the glass ribbon.
  const seaA = mix(band ? '#b85772' : '#c2617a', FOG_COLOR, fog);
  ctx.fillStyle = seaA;
  ctx.fillRect(0, p2.y, W, p1.y - p2.y);
  // Soft cloud puffs drifting past at the edges (speed cue, seeded by index).
  if (seg.index % 3 === 0 && fog < 0.75) {
    const pr = ((seg.index * 2654435761) % 1000) / 1000;
    const side = seg.index % 6 === 0 ? -1 : 1;
    const cx = p1.x + side * p1.w * (1.55 + pr * 1.5);
    const cw = p1.w * (0.5 + pr * 0.5);
    ctx.globalAlpha = 0.16 * (1 - fog);
    ctx.fillStyle = '#ffd9b0';
    ctx.beginPath(); ctx.ellipse(cx, p1.y, cw, Math.max(2, cw * 0.16), 0, 0, 7); ctx.fill();
    ctx.globalAlpha = 1;
  }
  // Kerbs: coral and cream, with a gold outer lip.
  const k1 = p1.w * 0.085, k2 = p2.w * 0.085;
  const kerb = mix(band ? '#ff6a55' : '#ffe8cf', FOG_COLOR, fog);
  poly(p1.x - p1.w - k1, p1.y, p1.x - p1.w, p1.y, p2.x - p2.w, p2.y, p2.x - p2.w - k2, p2.y, kerb);
  poly(p1.x + p1.w + k1, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x + p2.w + k2, p2.y, kerb);
  // Reflective glass deck: deep violet-teal, alternating sheen bands.
  const deck = mix(band ? '#3d3770' : '#423b78', FOG_COLOR, fog * 0.92);
  poly(p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y, deck);
  // Sun reflection streak wandering across the deck.
  const shimmer = Math.sin(seg.index * 1.7) * 0.16 + 0.34;
  const sw1 = p1.w * 0.30, sw2 = p2.w * 0.30;
  ctx.globalAlpha = 0.08 * (1 - fog);
  poly(p1.x + p1.w * shimmer - sw1, p1.y, p1.x + p1.w * shimmer + sw1, p1.y,
       p2.x + p2.w * shimmer + sw2, p2.y, p2.x + p2.w * shimmer - sw2, p2.y, '#ffb35c');
  ctx.globalAlpha = 1;
  // Edge glow lines.
  const e1 = Math.max(1, p1.w * 0.016), e2 = Math.max(1, p2.w * 0.016);
  const edge = mix('#4de3ff', FOG_COLOR, fog * 0.7);
  poly(p1.x - p1.w, p1.y, p1.x - p1.w + e1, p1.y, p2.x - p2.w + e2, p2.y, p2.x - p2.w, p2.y, edge);
  poly(p1.x + p1.w - e1, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x + p2.w - e2, p2.y, edge);
  // Lane glow lines (dashed by band).
  if (band === 0) {
    const l1 = Math.max(1, p1.w * 0.014), l2 = Math.max(1, p2.w * 0.014);
    const lane = mix('#bfefff', FOG_COLOR, fog * 0.65);
    for (const f of [-1 / 3, 1 / 3]) {
      poly(p1.x + p1.w * f - l1, p1.y, p1.x + p1.w * f + l1, p1.y,
           p2.x + p2.w * f + l2, p2.y, p2.x + p2.w * f - l2, p2.y, lane);
    }
  }
  // Glass surface streaks: thin bright scratches, seeded per segment.
  if (fog < 0.6) {
    const r1 = ((seg.index * 40503) % 1000) / 1000;
    const off = (r1 - 0.5) * 1.5;
    const s1 = Math.max(1, p1.w * 0.008);
    ctx.globalAlpha = 0.11 * (1 - fog);
    poly(p1.x + p1.w * off, p1.y, p1.x + p1.w * off + s1, p1.y,
         p2.x + p2.w * off + s1, p2.y, p2.x + p2.w * off, p2.y, '#ffffff');
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- sprites
function drawIsland(x, y, w, variant, seed, fog, t) {
  // y = island top surface line; w = island width. Floating rock, grass cap,
  // trees, a cottage, and (often) a waterfall spilling into the cloud sea.
  const h = w * 0.62;
  ctx.globalAlpha = 1 - fog * 0.55;
  // Rock body with warm rim light on the sun side.
  const rock = ctx.createLinearGradient(x - w / 2, y, x + w / 2, y + h);
  rock.addColorStop(0, mix('#5a3a63', FOG_COLOR, fog));
  rock.addColorStop(0.6, mix('#7a4a5e', FOG_COLOR, fog));
  rock.addColorStop(1, mix('#3c2748', FOG_COLOR, fog));
  ctx.fillStyle = rock;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.5, y);
  ctx.lineTo(x + w * 0.5, y);
  ctx.lineTo(x + w * 0.30, y + h * 0.55);
  ctx.lineTo(x + w * 0.08, y + h);
  ctx.lineTo(x - w * 0.16, y + h * 0.72);
  ctx.lineTo(x - w * 0.36, y + h * 0.42);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = `rgba(255,179,92,${0.5 * (1 - fog)})`;
  ctx.lineWidth = Math.max(1, w * 0.012);
  ctx.beginPath();
  ctx.moveTo(x + w * 0.5, y);
  ctx.lineTo(x + w * 0.30, y + h * 0.55);
  ctx.lineTo(x + w * 0.08, y + h);
  ctx.stroke();
  // Grass cap.
  const grass = ctx.createLinearGradient(x, y - w * 0.09, x, y + w * 0.03);
  grass.addColorStop(0, mix('#3fae7a', FOG_COLOR, fog));
  grass.addColorStop(1, mix('#256b52', FOG_COLOR, fog));
  ctx.fillStyle = grass;
  ctx.beginPath(); ctx.ellipse(x, y, w * 0.52, w * 0.085, 0, 0, 7); ctx.fill();
  ctx.fillStyle = `rgba(255,209,102,${0.35 * (1 - fog)})`;
  ctx.beginPath(); ctx.ellipse(x + w * 0.14, y - w * 0.035, w * 0.34, w * 0.04, 0, 0, 7); ctx.fill();

  const rng = mulberry32(Math.floor(seed * 997) + variant * 131);
  // Trees: layered canopies with sunset rims.
  const trees = 2 + Math.floor(rng() * 3);
  for (let i = 0; i < trees; i++) {
    const txp = x + (rng() - 0.5) * w * 0.72;
    const th = w * (0.16 + rng() * 0.14);
    ctx.strokeStyle = mix('#4a2c33', FOG_COLOR, fog);
    ctx.lineWidth = Math.max(1, w * 0.016);
    ctx.beginPath(); ctx.moveTo(txp, y - w * 0.02); ctx.lineTo(txp, y - th * 0.55); ctx.stroke();
    for (const [ox, oy, r] of [[0, -th, th * 0.42], [-th * 0.3, -th * 0.78, th * 0.32], [th * 0.3, -th * 0.8, th * 0.3]]) {
      ctx.fillStyle = mix(i % 2 ? '#2e8f66' : '#37a06b', FOG_COLOR, fog);
      ctx.beginPath(); ctx.arc(txp + ox, y + oy, r, 0, 7); ctx.fill();
      ctx.fillStyle = `rgba(255,170,90,${0.4 * (1 - fog)})`;
      ctx.beginPath(); ctx.arc(txp + ox + r * 0.45, y + oy - r * 0.3, r * 0.55, 0, 7); ctx.fill();
    }
  }
  // Cottage with a lit window on most islands.
  if (variant !== 2) {
    const hx = x + (variant % 2 ? -1 : 1) * w * 0.24;
    const hw = w * 0.17, hh = w * 0.13;
    ctx.fillStyle = mix('#f4e3cf', FOG_COLOR, fog);
    ctx.fillRect(hx - hw / 2, y - hh, hw, hh);
    ctx.fillStyle = mix('#c6503f', FOG_COLOR, fog);
    ctx.beginPath();
    ctx.moveTo(hx - hw * 0.62, y - hh);
    ctx.lineTo(hx, y - hh - hw * 0.55);
    ctx.lineTo(hx + hw * 0.62, y - hh);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = `rgba(255,209,102,${0.95 - fog * 0.5})`;
    ctx.fillRect(hx - hw * 0.16, y - hh * 0.72, hw * 0.32, hh * 0.42);
  }
  // Waterfall spilling off the rim.
  if (variant % 2 === 0) {
    const fx = x + w * 0.40;
    const fl = h * (1.15 + 0.1 * Math.sin(t * 2 + seed));
    const fg = ctx.createLinearGradient(0, y, 0, y + fl);
    fg.addColorStop(0, `rgba(200,244,255,${0.75 - fog * 0.4})`);
    fg.addColorStop(1, 'rgba(200,244,255,0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(fx - w * 0.035, y);
    ctx.lineTo(fx + w * 0.035, y);
    ctx.lineTo(fx + w * 0.07, y + fl);
    ctx.lineTo(fx - w * 0.07, y + fl);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${0.5 - fog * 0.3})`;
    ctx.beginPath(); ctx.ellipse(fx, y + fl, w * 0.11, w * 0.03, 0, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawCrystal(x, y, w, variant, fog) {
  const cols = [['#4de3ff', '#2a7fff'], ['#ff4dd2', '#7c5cff'], ['#ffd166', '#ff8a3d']][variant % 3];
  ctx.globalAlpha = 1 - fog * 0.5;
  for (const [ox, s, lean] of [[0, 1, 0.08], [-0.34, 0.62, -0.22], [0.36, 0.5, 0.3]]) {
    const bx = x + ox * w, bh = w * 1.5 * s, bw = w * 0.30 * s;
    const g = ctx.createLinearGradient(bx - bw, y, bx + bw, y - bh);
    g.addColorStop(0, mix(cols[1], FOG_COLOR, fog));
    g.addColorStop(1, mix(cols[0], FOG_COLOR, fog));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(bx - bw, y);
    ctx.lineTo(bx + lean * w, y - bh);
    ctx.lineTo(bx + bw, y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${0.45 - fog * 0.25})`;
    ctx.beginPath();
    ctx.moveTo(bx, y);
    ctx.lineTo(bx + lean * w, y - bh);
    ctx.lineTo(bx + bw * 0.55, y);
    ctx.closePath(); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawChevron(x, y, w, dir, variant, fog) {
  // w = board width; y = ground line. Post + board, varied palettes.
  const palettes = [['#1d2b53', '#ffd166'], ['#5e1f3d', '#4de3ff'], ['#123c33', '#ffb35c']];
  const [bg, fg] = palettes[variant % 3];
  const bh = w * 0.62, postH = w * 0.85;
  ctx.globalAlpha = 1 - fog * 0.45;
  ctx.fillStyle = mix('#2c2138', FOG_COLOR, fog);
  ctx.fillRect(x - w * 0.045, y - postH, w * 0.09, postH);
  ctx.fillStyle = mix(bg, FOG_COLOR, fog);
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - postH - bh, w, bh, Math.max(2, w * 0.07));
  ctx.fill();
  ctx.strokeStyle = mix(fg, FOG_COLOR, fog);
  ctx.lineWidth = Math.max(1.5, w * 0.05);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (let i = 0; i < 2; i++) {
    const cx = x + dir * (i - 0.5) * w * 0.34;
    const cy = y - postH - bh / 2;
    ctx.beginPath();
    ctx.moveTo(cx - dir * w * 0.13, cy - bh * 0.30);
    ctx.lineTo(cx + dir * w * 0.13, cy);
    ctx.lineTo(cx - dir * w * 0.13, cy + bh * 0.30);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawGate(x, y, roadHalfW, variant, fog, t) {
  // Holographic ring gate spanning the deck; y = deck line at the gate.
  const rx = roadHalfW * 1.18, ry = rx * 0.86;
  const cy = y - ry * 0.92;
  const cols = [['#ffd166', '#ff8a3d'], ['#4de3ff', '#7c5cff'], ['#ff8ab0', '#ffd166']][variant % 3];
  ctx.globalAlpha = (1 - fog * 0.55);
  // Inner sheen.
  const sheen = ctx.createRadialGradient(x, cy, rx * 0.1, x, cy, rx);
  sheen.addColorStop(0, 'rgba(255,240,200,0.05)');
  sheen.addColorStop(0.85, 'rgba(255,200,120,0.10)');
  sheen.addColorStop(1, 'rgba(255,200,120,0)');
  ctx.fillStyle = sheen;
  ctx.beginPath(); ctx.ellipse(x, cy, rx, ry, 0, 0, 7); ctx.fill();
  // Ring: outer glow pass, then the bright core.
  for (const [lw, style, alpha] of [[0.075, cols[1], 0.35], [0.038, cols[0], 0.95], [0.014, '#ffffff', 0.9]]) {
    ctx.globalAlpha = alpha * (1 - fog * 0.5);
    ctx.strokeStyle = mix(style.startsWith('#') ? style : '#ffffff', FOG_COLOR, fog * 0.6);
    ctx.lineWidth = Math.max(1.2, rx * lw);
    ctx.beginPath(); ctx.ellipse(x, cy, rx, ry, 0, 0, 7); ctx.stroke();
  }
  // Orbiting light beads.
  ctx.globalAlpha = 1 - fog * 0.5;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + t * 0.7;
    const bx = x + Math.cos(a) * rx, by = cy + Math.sin(a) * ry;
    ctx.fillStyle = i % 2 ? '#ffffff' : cols[0];
    ctx.beginPath(); ctx.arc(bx, by, Math.max(1.4, rx * 0.022), 0, 7); ctx.fill();
  }
  // Pylons anchoring the ring to the kerbs.
  ctx.fillStyle = mix('#2c2138', FOG_COLOR, fog);
  for (const s of [-1, 1]) {
    const px = x + s * roadHalfW * 1.04;
    ctx.beginPath();
    ctx.moveTo(px - rx * 0.05, y);
    ctx.lineTo(px + rx * 0.05, y);
    ctx.lineTo(px + rx * 0.02, cy + ry * 0.55);
    ctx.lineTo(px - rx * 0.02, cy + ry * 0.55);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = cols[0];
    ctx.beginPath(); ctx.arc(px, cy + ry * 0.55, Math.max(1.6, rx * 0.03), 0, 7); ctx.fill();
    ctx.fillStyle = mix('#2c2138', FOG_COLOR, fog);
  }
  ctx.globalAlpha = 1;
}

function drawSprite(sp, seg, t) {
  const p = seg.p1.screen;
  if (!p || p.w <= 0) return;
  if ((sp.type === 'lantern' && p.w > 600) || (sp.type === 'chevron' && p.w > 720)) return;
  const x = p.x + sp.offset * p.w;
  const y = p.y;
  switch (sp.type) {
    case 'gate': drawGate(p.x, y, p.w, sp.variant, seg.fog, t); break;
    case 'island': drawIsland(x, y - p.w * 0.30, p.w * 1.12, sp.variant, sp.seed, seg.fog, t); break;
    case 'crystal': drawCrystal(x, y, p.w * 0.30, sp.variant, seg.fog); break;
    case 'chevron': drawChevron(x, y, p.w * 0.26, sp.dir, sp.variant, seg.fog); break;
    case 'lantern': {
      const lh = p.w * 0.22;
      ctx.globalAlpha = 1 - seg.fog * 0.5;
      ctx.strokeStyle = mix('#2c2138', FOG_COLOR, seg.fog);
      ctx.lineWidth = Math.max(1, p.w * 0.012);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - lh); ctx.stroke();
      const lg = ctx.createRadialGradient(x, y - lh, 0, x, y - lh, p.w * 0.09);
      lg.addColorStop(0, 'rgba(255,220,150,0.95)');
      lg.addColorStop(1, 'rgba(255,180,90,0)');
      ctx.fillStyle = lg;
      ctx.beginPath(); ctx.arc(x, y - lh, p.w * 0.09, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
      break;
    }
    case 'rock': {
      const rw = p.w * 0.30;
      ctx.globalAlpha = 1 - seg.fog * 0.55;
      ctx.fillStyle = mix('#6b4468', FOG_COLOR, seg.fog);
      ctx.beginPath();
      ctx.moveTo(x - rw / 2, y - rw * 0.18);
      ctx.lineTo(x + rw / 2, y - rw * 0.18);
      ctx.lineTo(x + rw * 0.1, y + rw * 0.42);
      ctx.lineTo(x - rw * 0.22, y + rw * 0.3);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = mix('#3fae7a', FOG_COLOR, seg.fog);
      ctx.beginPath(); ctx.ellipse(x, y - rw * 0.18, rw * 0.52, rw * 0.1, 0, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
      break;
    }
  }
}

// ---------------------------------------------------------------- craft
function drawCraft(x, y, w, opts) {
  // Rear three-quarter hover craft. y = hull centre line, w = hull width.
  const { color, accent, number, name, flame, tilt = 0, isPlayer = false, t = 0, fog = 0 } = opts;
  const h = w * 0.40;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.globalAlpha = 1 - fog * 0.45;

  // Soft shadow on the glass.
  ctx.fillStyle = 'rgba(16,8,32,0.42)';
  ctx.beginPath(); ctx.ellipse(0, h * 0.62, w * 0.46, h * 0.20, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(77,227,255,0.20)';
  ctx.beginPath(); ctx.ellipse(0, h * 0.60, w * 0.34, h * 0.12, 0, 0, 7); ctx.fill();

  // Thruster flames (behind the hull, licking downward-back).
  const flick = 0.82 + 0.30 * Math.sin(t * 31 + number * 2.7) + flame * 0.9;
  for (const fx of [-0.30, 0, 0.30]) {
    const fl = h * (fx === 0 ? 1.05 : 0.8) * flick;
    const fw = w * (fx === 0 ? 0.052 : 0.04);
    const fg = ctx.createLinearGradient(0, h * 0.28, 0, h * 0.28 + fl);
    fg.addColorStop(0, 'rgba(255,255,255,0.95)');
    fg.addColorStop(0.3, flame > 0.78 ? 'rgba(120,230,255,0.9)' : 'rgba(255,209,102,0.92)');
    fg.addColorStop(0.7, flame > 0.78 ? 'rgba(60,140,255,0.55)' : 'rgba(255,122,61,0.7)');
    fg.addColorStop(1, 'rgba(255,90,60,0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(fx * w - fw, h * 0.26);
    ctx.quadraticCurveTo(fx * w, h * 0.30 + fl, fx * w + fw, h * 0.26);
    ctx.quadraticCurveTo(fx * w, h * 0.36, fx * w - fw, h * 0.26);
    ctx.fill();
  }

  // Swept rear fins.
  for (const s of [-1, 1]) {
    const finG = ctx.createLinearGradient(s * w * 0.2, 0, s * w * 0.56, -h * 0.6);
    finG.addColorStop(0, mix(color, '#140a28', 0.35));
    finG.addColorStop(1, mix(accent, '#140a28', 0.1));
    ctx.fillStyle = finG;
    ctx.beginPath();
    ctx.moveTo(s * w * 0.20, h * 0.05);
    ctx.lineTo(s * w * 0.58, -h * 0.52);
    ctx.lineTo(s * w * 0.60, -h * 0.18);
    ctx.lineTo(s * w * 0.34, h * 0.22);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.arc(s * w * 0.575, -h * 0.46, Math.max(1.4, w * 0.016), 0, 7); ctx.fill();
  }

  // Side pods.
  for (const s of [-1, 1]) {
    const podG = ctx.createLinearGradient(0, -h * 0.2, 0, h * 0.42);
    podG.addColorStop(0, mix(color, '#ffffff', 0.35));
    podG.addColorStop(0.5, color);
    podG.addColorStop(1, mix(color, '#140a28', 0.55));
    ctx.fillStyle = podG;
    ctx.beginPath();
    ctx.ellipse(s * w * 0.34, h * 0.16, w * 0.17, h * 0.30, s * 0.18, 0, 7);
    ctx.fill();
    ctx.fillStyle = 'rgba(20,10,40,0.85)';
    ctx.beginPath(); ctx.ellipse(s * w * 0.30, h * 0.30, w * 0.075, h * 0.13, 0, 0, 7); ctx.fill();
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.ellipse(s * w * 0.30, h * 0.30, w * 0.04, h * 0.07, 0, 0, 7); ctx.fill();
  }

  // Main hull: shaded wedge with a bright spine.
  const hullG = ctx.createLinearGradient(0, -h * 0.55, 0, h * 0.5);
  hullG.addColorStop(0, mix(color, '#ffffff', 0.45));
  hullG.addColorStop(0.38, color);
  hullG.addColorStop(1, mix(color, '#140a28', 0.6));
  ctx.fillStyle = hullG;
  ctx.beginPath();
  ctx.moveTo(-w * 0.40, h * 0.34);
  ctx.quadraticCurveTo(-w * 0.44, -h * 0.10, -w * 0.24, -h * 0.34);
  ctx.quadraticCurveTo(0, -h * 0.52, w * 0.24, -h * 0.34);
  ctx.quadraticCurveTo(w * 0.44, -h * 0.10, w * 0.40, h * 0.34);
  ctx.quadraticCurveTo(0, h * 0.52, -w * 0.40, h * 0.34);
  ctx.fill();
  // Centre stripe.
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(-w * 0.055, -h * 0.46);
  ctx.lineTo(w * 0.055, -h * 0.46);
  ctx.lineTo(w * 0.085, h * 0.40);
  ctx.lineTo(-w * 0.085, h * 0.40);
  ctx.closePath(); ctx.fill();

  // Canopy with a sunset highlight.
  const canG = ctx.createLinearGradient(-w * 0.2, -h * 0.7, w * 0.2, -h * 0.1);
  canG.addColorStop(0, '#bfefff');
  canG.addColorStop(0.35, '#2a6f8f');
  canG.addColorStop(0.75, '#16324f');
  canG.addColorStop(1, '#0d1f36');
  ctx.fillStyle = canG;
  ctx.beginPath();
  ctx.moveTo(-w * 0.175, -h * 0.14);
  ctx.quadraticCurveTo(-w * 0.165, -h * 0.56, 0, -h * 0.62);
  ctx.quadraticCurveTo(w * 0.165, -h * 0.56, w * 0.175, -h * 0.14);
  ctx.quadraticCurveTo(0, -h * 0.01, -w * 0.175, -h * 0.14);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,214,140,0.85)';
  ctx.beginPath();
  ctx.ellipse(w * 0.085, -h * 0.52, w * 0.075, h * 0.10, 0.5, 0, 7);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.ellipse(-w * 0.07, -h * 0.55, w * 0.045, h * 0.07, -0.5, 0, 7);
  ctx.fill();

  // Number roundel.
  if (w > 54) {
    ctx.fillStyle = '#fff8ec';
    ctx.beginPath(); ctx.arc(-w * 0.26, h * 0.02, w * 0.085, 0, 7); ctx.fill();
    ctx.strokeStyle = mix(color, '#140a28', 0.3);
    ctx.lineWidth = Math.max(1, w * 0.012);
    ctx.stroke();
    ctx.fillStyle = '#241338';
    ctx.font = `800 ${Math.round(w * 0.105)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(number), -w * 0.26, h * 0.03);
  }
  // Rear light bar.
  ctx.fillStyle = isPlayer ? '#4de3ff' : '#ff5d73';
  ctx.shadowColor = ctx.fillStyle;
  ctx.shadowBlur = w * 0.05;
  ctx.beginPath();
  ctx.roundRect(-w * 0.30, h * 0.30, w * 0.60, Math.max(2, h * 0.075), h * 0.04);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.restore();

  // Name plate above rivals.
  if (name && w > 62) {
    ctx.save();
    ctx.globalAlpha = 1 - fog * 0.5;
    const fs = clamp(w * 0.11, 10, 17);
    ctx.font = `700 ${fs}px "Segoe UI", system-ui, sans-serif`;
    const tw = ctx.measureText(name).width + 16;
    const px = x - tw / 2, py = y - h * 1.02 - fs - 8;
    ctx.fillStyle = 'rgba(22,12,44,0.66)';
    ctx.beginPath(); ctx.roundRect(px, py, tw, fs + 9, (fs + 9) / 2); ctx.fill();
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.arc(px + 10, py + (fs + 9) / 2, 3, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff8ec';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(name, x + 5, py + (fs + 9) / 2 + 0.5);
    ctx.restore();
  }
}

// ---------------------------------------------------------------- render
function render(t) {
  drawSky(t);
  drawSkyline();
  drawCloudSea();

  const camDepth = 0.84 - G.fovKick * 0.13;
  const playerZ = CAM_H * 0.84;
  const baseSeg = findSegment(G.position);
  const basePct = (G.position % SEG) / SEG;
  const playerSeg = findSegment(G.position + playerZ);
  const playerPct = ((G.position + playerZ) % SEG) / SEG;
  const playerY = lerp(playerSeg.p1.world.y, playerSeg.p2.world.y, playerPct);
  const maxyStart = H;
  let maxy = maxyStart;
  let x = 0;
  let dx = -(baseSeg.curve * basePct);

  for (const s of segments) s.projected = false;
  for (let n = 0; n < DRAW; n++) {
    const seg = segments[(baseSeg.index + n) % segments.length];
    seg.looped = seg.index < baseSeg.index;
    seg.fog = Math.exp(-FOG_DENSITY * Math.pow(n / DRAW, 2)) ;
    seg.fog = 1 - seg.fog;
    seg.clip = maxy;
    const camZ = G.position - (seg.looped ? TRACK_LEN : 0);
    project(seg.p1, G.playerX * ROAD_W - x, playerY + CAM_H, camZ, camDepth);
    project(seg.p2, G.playerX * ROAD_W - x - dx, playerY + CAM_H, camZ, camDepth);
    x += dx;
    dx += seg.curve;
    if (seg.p1.camera.z <= camDepth || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxy) continue;
    renderSegment(seg);
    seg.projected = true;
    maxy = seg.p1.screen.y;
  }

  // Sprites far-to-near so near islands and gates overlap distant ones.
  const prio = { island: 0, rock: 1, crystal: 2, lantern: 3, chevron: 4, gate: 5 };
  for (let n = DRAW - 1; n >= 0; n--) {
    const seg = segments[(baseSeg.index + n) % segments.length];
    if (!seg.projected || seg.sprites.length === 0) continue;
    const sorted = [...seg.sprites].sort((a, b) => prio[a.type] - prio[b.type]);
    for (const sp of sorted) drawSprite(sp, seg, t);
  }

  // Rivals far-to-near.
  const visible = [];
  for (const r of G.rivals) {
    const gap = r.total - G.total;
    if (gap < -600 || gap > DRAW * SEG) continue;
    const seg = findSegment(((r.total % TRACK_LEN) + TRACK_LEN) % TRACK_LEN);
    const rel = (seg.index - baseSeg.index + segments.length) % segments.length;
    if (rel >= DRAW || !seg.projected) continue;
    visible.push({ r, seg, rel, gap });
  }
  visible.sort((a, b) => b.gap - a.gap);
  for (const { r, seg } of visible) {
    const pct = (((r.total % SEG) + SEG) % SEG) / SEG;
    const sx = lerp(seg.p1.screen.x, seg.p2.screen.x, pct);
    const sy = lerp(seg.p1.screen.y, seg.p2.screen.y, pct);
    const sw = lerp(seg.p1.screen.w, seg.p2.screen.w, pct);
    if (sy > seg.clip + sw * 0.3) continue;
    const craftW = sw * 0.44;
    if (craftW < 7) continue;
    drawCraft(sx + r.offset * sw, sy - craftW * 0.20, craftW, {
      color: r.color, accent: r.accent, number: r.number, name: r.name,
      flame: 0.25, tilt: Math.sin(t * 2 + r.number) * 0.02, t, fog: seg.fog,
    });
  }

  // Slipstream / boost wind streaks converging on the player.
  if (G.boosting || G.slipstream) {
    ctx.save();
    ctx.strokeStyle = G.boosting ? 'rgba(140,235,255,0.42)' : 'rgba(255,230,180,0.30)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + 0.12;
      if (Math.sin(a) < -0.55) continue;   // keep the sky clean
      const r0 = 340 + ((i * 137 + Math.floor(t * 900)) % 240);
      const r1 = r0 + 44 + (i % 4) * 18;
      const cx = W / 2, cy = 520;
      ctx.lineWidth = 2 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0 * 1.25, cy + Math.sin(a) * r0 * 0.72);
      ctx.lineTo(cx + Math.cos(a) * r1 * 1.25, cy + Math.sin(a) * r1 * 0.72);
      ctx.stroke();
    }
    ctx.restore();
  }
  // Particles.
  ctx.fillStyle = 'rgba(190,244,255,0.8)';
  for (const p of G.particles) {
    ctx.globalAlpha = clamp(p.life * 0.9, 0, 0.5);
    ctx.fillRect(p.x, p.y, 2, 9);
  }
  ctx.globalAlpha = 1;

  // Player craft: lower-centre, fully in frame, room to read the vista.
  const bob = Math.sin(t * 5.2) * 3 * clamp(G.speed / MAX_SPEED, 0, 1);
  drawCraft(W / 2 + G.tilt * 90, 648 + bob, 252, {
    color: '#ffcf4d', accent: '#e8483f', number: 7, name: null,
    flame: G.boosting ? 1 : clamp(G.speed / MAX_SPEED, 0, 1) * 0.55,
    tilt: G.tilt, isPlayer: true, t,
  });

  // Warm vignette to seat the composition.
  const vg = ctx.createRadialGradient(W / 2, H * 0.46, H * 0.42, W / 2, H * 0.52, H * 0.95);
  vg.addColorStop(0, 'rgba(20,8,36,0)');
  vg.addColorStop(1, 'rgba(20,8,36,0.38)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
}

// ---------------------------------------------------------------- HUD / UI
function pill(x, y, w, h, r = 14) {
  ctx.fillStyle = 'rgba(22,12,44,0.58)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
}
const FONT = '"Segoe UI", system-ui, sans-serif';

function drawHUD() {
  ctx.textBaseline = 'middle';
  // Position + lap, top-left.
  pill(24, 22, 196, 74);
  ctx.fillStyle = '#ffd166';
  ctx.font = `italic 800 40px ${FONT}`;
  ctx.textAlign = 'left';
  const posLabel = 'P' + G.pos;
  ctx.fillText(posLabel, 42, 52);
  const posW = ctx.measureText(posLabel).width;
  ctx.fillStyle = 'rgba(255,248,236,0.75)';
  ctx.font = `700 17px ${FONT}`;
  ctx.fillText('/ 12', 42 + posW + 8, 60);
  ctx.fillStyle = '#fff8ec';
  ctx.font = `700 16px ${FONT}`;
  ctx.fillText('LAP ' + Math.min(G.lap, TOTAL_LAPS) + ' / ' + TOTAL_LAPS, 42, 84);

  // Race progress, top-centre.
  const px = W / 2 - 190, pw = 380;
  pill(px - 14, 22, pw + 28, 44, 22);
  ctx.strokeStyle = 'rgba(255,248,236,0.35)';
  ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(px, 44); ctx.lineTo(px + pw, 44); ctx.stroke();
  for (let i = 1; i < TOTAL_LAPS; i++) {
    ctx.strokeStyle = 'rgba(255,209,102,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px + pw * i / TOTAL_LAPS, 36);
    ctx.lineTo(px + pw * i / TOTAL_LAPS, 52);
    ctx.stroke();
  }
  const raceFrac = clamp(G.total / (TOTAL_LAPS * TRACK_LEN), 0, 1);
  for (const r of G.rivals) {
    const f = clamp(r.total / (TOTAL_LAPS * TRACK_LEN), 0, 1);
    ctx.fillStyle = 'rgba(255,248,236,0.75)';
    ctx.beginPath(); ctx.arc(px + pw * f, 44, 3.4, 0, 7); ctx.fill();
  }
  ctx.fillStyle = '#ffd166';
  ctx.strokeStyle = '#241338'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(px + pw * raceFrac, 44, 6.5, 0, 7); ctx.fill(); ctx.stroke();

  // Time + best, top-right.
  pill(W - 244, 22, 220, 74);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fff8ec';
  ctx.font = `800 30px ${FONT}`;
  ctx.fillText(fmtTime(G.state === 'finished' ? G.finishTime : G.raceTime), W - 44, 50);
  ctx.fillStyle = 'rgba(255,248,236,0.75)';
  ctx.font = `700 15px ${FONT}`;
  ctx.fillText('BEST ' + fmtTime(G.bestLap), W - 44, 80);

  // Speed + boost, bottom-right.
  const kmh = Math.round(G.speed / MAX_SPEED * 342);
  pill(W - 264, H - 118, 240, 94);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fff8ec';
  ctx.font = `italic 800 46px ${FONT}`;
  ctx.fillText(String(kmh), W - 104, H - 82);
  ctx.fillStyle = 'rgba(255,248,236,0.75)';
  ctx.font = `700 16px ${FONT}`;
  ctx.fillText('km/h', W - 44, H - 72);
  // Boost meter.
  const bx = W - 240, bw = 192;
  ctx.fillStyle = 'rgba(255,248,236,0.18)';
  ctx.beginPath(); ctx.roundRect(bx, H - 48, bw, 11, 6); ctx.fill();
  const bg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
  bg.addColorStop(0, '#4de3ff'); bg.addColorStop(1, '#ffd166');
  ctx.fillStyle = bg;
  if (G.boost > 0.5) {
    ctx.beginPath(); ctx.roundRect(bx, H - 48, bw * G.boost / 100, 11, 6); ctx.fill();
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = G.slipstream ? '#ffe9a8' : 'rgba(255,248,236,0.8)';
  ctx.font = `800 13px ${FONT}`;
  ctx.fillText(G.boosting ? 'BOOST!' : G.slipstream ? 'SLIPSTREAM +' : 'BOOST', bx, H - 60);

  // Small controls hint early in a real race (never in shot modes).
  if (!G.shot && G.state === 'race' && G.raceTime < 8) {
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,248,236,0.72)';
    ctx.font = `600 15px ${FONT}`;
    ctx.fillText('W accelerate   A/D steer   S brake   SPACE boost', 28, H - 34);
  }

  // Centre message (GO / LAP / FINAL LAP).
  if (G.messageT > 0 && G.state === 'race') {
    ctx.textAlign = 'center';
    ctx.font = `italic 800 64px ${FONT}`;
    ctx.fillStyle = 'rgba(36,19,56,0.55)';
    ctx.fillText(G.message, W / 2 + 3, 238 + 3);
    ctx.fillStyle = '#ffd166';
    ctx.fillText(G.message, W / 2, 238);
  }
}

function drawTitle(t) {
  const shade = ctx.createLinearGradient(0, 0, 0, 340);
  shade.addColorStop(0, 'rgba(18,8,38,0.55)');
  shade.addColorStop(1, 'rgba(18,8,38,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, 340);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `italic 800 88px ${FONT}`;
  ctx.fillStyle = 'rgba(36,19,56,0.6)';
  ctx.fillText('AERION VISTA GP', W / 2 + 4, 116 + 4);
  const tg = ctx.createLinearGradient(0, 70, 0, 165);
  tg.addColorStop(0, '#fff3c4'); tg.addColorStop(0.6, '#ffd166'); tg.addColorStop(1, '#ff8a3d');
  ctx.fillStyle = tg;
  ctx.fillText('AERION VISTA GP', W / 2, 116);
  ctx.fillStyle = '#fff8ec';
  ctx.font = `700 19px ${FONT}`;
  ctx.fillText('G O L D E N - H O U R   H O V E R   R A C I N G   ·   3   L A P S   ·   1 2   C R A F T', W / 2, 176);

  // Controls panel, bottom-left, clear of the craft.
  pill(28, H - 196, 438, 168, 18);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd166';
  ctx.font = `800 17px ${FONT}`;
  ctx.fillText('CONTROLS', 54, H - 166);
  ctx.fillStyle = '#fff8ec';
  ctx.font = `600 19px ${FONT}`;
  const rows = [
    ['W / ↑', 'Accelerate'], ['S / ↓', 'Brake'], ['A D / ← →', 'Steer'],
    ['SPACE', 'Slipstream boost'], ['R', 'Restart'],
  ];
  rows.forEach(([k, v], i) => {
    ctx.fillStyle = '#4de3ff';
    ctx.font = `800 18px ${FONT}`;
    ctx.fillText(k, 54, H - 134 + i * 27);
    ctx.fillStyle = '#fff8ec';
    ctx.font = `600 18px ${FONT}`;
    ctx.fillText(v, 176, H - 134 + i * 27);
  });

  const pulse = 0.72 + 0.28 * Math.sin(t * 3.4);
  ctx.globalAlpha = pulse;
  ctx.textAlign = 'center';
  ctx.font = `italic 800 34px ${FONT}`;
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(255,170,80,0.9)';
  ctx.shadowBlur = 18;
  ctx.fillText('PRESS ENTER', W / 2, 548);
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
}

function drawFinish() {
  ctx.fillStyle = 'rgba(18,8,38,0.45)';
  ctx.fillRect(0, 0, W, H);
  const pw = 540, ph = 584, px = W / 2 - pw / 2, py = 118;
  ctx.fillStyle = 'rgba(26,15,52,0.92)';
  ctx.beginPath(); ctx.roundRect(px, py, pw, ph, 22); ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.55)';
  ctx.lineWidth = 1.5; ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd166';
  ctx.font = `italic 800 52px ${FONT}`;
  ctx.fillText('FINISH  P' + G.finishPos, W / 2, py + 52);
  ctx.fillStyle = '#fff8ec';
  ctx.font = `700 21px ${FONT}`;
  ctx.fillText('TIME  ' + fmtTime(G.finishTime) + '     BEST LAP  ' + fmtTime(G.bestLap), W / 2, py + 98);
  ctx.strokeStyle = 'rgba(255,209,102,0.4)';
  ctx.beginPath(); ctx.moveTo(px + 36, py + 124); ctx.lineTo(px + pw - 36, py + 124); ctx.stroke();

  const rows = G.standings || [];
  rows.forEach((r, i) => {
    const y = py + 152 + i * 33;
    if (r.you) {
      ctx.fillStyle = 'rgba(255,209,102,0.20)';
      ctx.beginPath(); ctx.roundRect(px + 24, y - 15, pw - 48, 30, 9); ctx.fill();
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = r.you ? '#ffd166' : 'rgba(255,248,236,0.65)';
    ctx.font = `800 19px ${FONT}`;
    ctx.fillText(String(r.pos), px + 48, y);
    ctx.fillStyle = r.you ? '#ffffff' : '#fff8ec';
    ctx.font = `${r.you ? 800 : 600} 20px ${FONT}`;
    ctx.fillText(r.name, px + 110, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = r.you ? '#ffd166' : 'rgba(255,248,236,0.8)';
    ctx.font = `700 19px ${FONT}`;
    ctx.fillText(r.gap, px + pw - 48, y);
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `italic 800 26px ${FONT}`;
  ctx.fillText('PRESS R TO RACE AGAIN', W / 2, py + ph - 34);
}

// ---------------------------------------------------------------- staging
function seedParticles(n, spread) {
  G.particles = [];
  const rng = mulberry32(99173);
  for (let i = 0; i < n; i++) {
    G.particles.push({ x: W / 2 + (rng() - 0.5) * spread, y: 440 + rng() * 320, v: 0, life: 0.4 + rng() * 0.4 });
  }
}
function placeRivals(deltas) {
  G.rivals.forEach((r, i) => {
    const [d, off] = deltas[i % deltas.length];
    r.total = G.total + d;
    r.offset = off;
    r.target = off;
  });
  updateRank();
}
const BEHIND = [[-4200, -0.6], [-7600, 0.55], [-11800, -0.3], [-16500, 0.7], [-21800, -0.65], [-27600, 0.2], [-34200, -0.45]];

function stageShot(mode) {
  resetRace();
  G.shot = mode;
  G.time = 12.34;
  G.messageT = 0;
  if (mode === 'cover') {
    G.lap = 2;
    G.total = TRACK_LEN + (gates[1] - 48) * SEG;
    G.position = G.total % TRACK_LEN;
    G.playerX = 0.10; G.speed = 10400; G.boost = 68;
    G.slipstream = true; G.boosting = false; G.fovKick = 0.18;
    G.raceTime = 26.40; G.lapTime = 12.9; G.bestLap = 13.85;
    placeRivals([[5200, 0.72], [9800, -0.52], [15200, 0.34], [21600, -0.28], ...BEHIND]);
    seedParticles(34, 980);
  } else if (mode === 'gate') {
    G.lap = 2;
    G.total = TRACK_LEN + (gates[2] - 30) * SEG;
    G.position = G.total % TRACK_LEN;
    G.playerX = -0.06; G.speed = 14100; G.boost = 54;
    G.boosting = true; G.slipstream = false; G.fovKick = 1;
    G.raceTime = 31.75; G.lapTime = 18.2; G.bestLap = 13.85;
    placeRivals([[7200, -0.58], [12400, 0.46], [18600, -0.2], [24800, 0.6], ...BEHIND]);
    seedParticles(52, 1150);
  } else if (mode === 'islands') {
    let at = 210;
    for (let i = 170; i < 430; i++) {
      const islandAhead = segments.slice(i + 24, i + 36).some((s) => s.sprites.some((sp) => sp.type === 'island' && sp.variant % 2 === 0));
      if (Math.abs(segments[i].curve) > 3.2 && islandAhead) { at = i; break; }
    }
    G.lap = 1;
    G.total = at * SEG;
    G.position = G.total % TRACK_LEN;
    G.playerX = 0.18; G.speed = 9800; G.boost = 47;
    G.slipstream = false; G.boosting = false; G.fovKick = 0;
    G.raceTime = 8.40; G.lapTime = 8.4; G.bestLap = null;
    placeRivals([[4600, -0.66], [8600, 0.5], [13200, -0.3], [19400, 0.42], [26200, -0.55], ...BEHIND.slice(0, 6)]);
    seedParticles(10, 800);
  } else if (mode === 'finish') {
    G.lap = 3;
    G.total = 3 * TRACK_LEN - 9800;
    G.position = G.total % TRACK_LEN;
    G.playerX = 0; G.speed = 8200; G.boost = 38;
    G.raceTime = 41.27; G.bestLap = 13.42;
    placeRivals([[15600, -0.5], [12200, 0.48], [9200, -0.28], [6400, 0.62], ...BEHIND]);
    G.state = 'finished';
    G.finishTime = 41.27;
    G.finishPos = 5;
    const order = ['MIRA', 'VESK', 'ORIN', 'TALO', 'YOU', 'NYX', 'JUNO', 'KAIRO', 'SOLA', 'RHEA', 'DUNE', 'PIXL'];
    const gaps = ['WINNER', '+0.84', '+1.37', '+1.92', fmtTime(41.27), '+2.61', '+3.08', '+3.74', '+4.29', '+4.96', '+5.58', '+6.31'];
    G.standings = order.map((name, i) => ({ pos: i + 1, name, you: name === 'YOU', gap: gaps[i] }));
    seedParticles(0, 0);
  }
  G.pos = mode === 'islands' ? 6 : 5;
  if (mode === 'finish') G.pos = 5;
}

function initTitle() {
  resetRace();
  G.state = 'title';
  G.messageT = 0;
  G.total = (gates[1] - 52) * SEG;
  G.position = G.total % TRACK_LEN;
  G.speed = 5200;
  placeRivals([[5600, 0.66], [10200, -0.5], [15800, 0.3], [22400, -0.3], ...BEHIND]);
}

// ---------------------------------------------------------------- boot
G.trackLength = TRACK_LEN;
G.segments = segments.length;
function applyHash() {
  const m = /#shot=(cover|gate|islands|finish)/.exec(location.hash || '');
  if (m) stageShot(m[1]);
  else { G.shot = null; initTitle(); }
}
addEventListener('hashchange', applyHash);
applyHash();

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!G.shot) update(dt);
  render(G.time);
  if (G.state === 'title') drawTitle(G.time);
  else {
    drawHUD();
    if (G.state === 'finished') drawFinish();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
