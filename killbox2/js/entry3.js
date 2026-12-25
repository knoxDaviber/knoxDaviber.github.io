'use strict';
// Chapter 3's way in (user, 2026-12-08): the held panel (the crack art, 3.7), then KITE walks in from the side of the
// screen, slow and struggling, out from behind the pillars that wall off the hallway's left end (user, 2026-12-08). Render-only, like the thread entry
// (entry2.js, which hands off here when s.ch === 2): the sim's KITE already stands at the hallway's left end and the walk
// ends there. No telegraph colours: crimson only on KITE.
// walk: `walk` ticks from `from` px left of his mark (off screen) to it, in `steps` lurches (`lurch`: how much the pace
// swings between a stall and a push), leaning `lean` rad into it.
const CRACK = { walk: 240, end: 250, short: 30, from: 170, steps: 6, lurch: 0.85, lean: 0.12 };
const SEEN3 = 'killbox2.entry3Seen';
let crackT = -1;
const crackX = () => s.players[0].x + s.players[0].w / 2;
const crackU = () => Math.min(1, Math.max(0, crackT) / CRACK.walk); // 0: off screen .. 1: on his mark
const crackLurch = u => u - CRACK.lurch * Math.sin(2 * Math.PI * CRACK.steps * u) / (2 * Math.PI * CRACK.steps); // the pace swings: a stall, then a push
const crackWalkX = () => crackX() - CRACK.from * (1 - crackLurch(crackU()));
// the held panel (user, 2026-12-08): on the full entry the crack art (3.7) holds a moment, then fades to the walk.
// Its top 20% is cut (the zigzag of light read as lightning: art judge); the sides are dark.
const PANEL3 = { hold: 100, in: 12, out: 22, crop: 0.2 };
let panel3T = -1;
function startCrack(full) {
  crackT = full ? 0 : CRACK.end - CRACK.short; mode = 'entry2'; reachChapter(2); // mode 'entry2' is every chapter's entry
  panel3T = full && art3Ok('crack') ? 0 : -1;
  if (full) SFX.fall();
}
function skipCrack() { if (!store(SEEN3)) return; if (panel3T >= 0) { panel3T = -1; return; } if (crackT > 10) crackT = Math.max(crackT, CRACK.end - CRACK.short); }
function drawCrackPanel() { // screen space, over everything
  if (panel3T < 0 || mode !== 'entry2') return;
  const t = panel3T, a = Math.min(1, t / PANEL3.in, (PANEL3.hold - t) / PANEL3.out), im = ART3.crack, iw = im.naturalWidth, ih = im.naturalHeight;
  const sy = ih * PANEL3.crop, sh = ih - sy, z = 1 + 0.06 * t / PANEL3.hold, h = KB.H * z, w = h * iw / sh, x = (KB.W - w) / 2, y = (KB.H - h) / 2 + 8 * t / PANEL3.hold;
  ctx.save(); ctx.setTransform(RS, 0, 0, RS, 0, 0); ctx.globalAlpha = Math.max(0, a);
  ctx.fillStyle = '#0b0a0f'; ctx.fillRect(0, 0, KB.W, KB.H);
  const jx = (Math.random() - 0.5) * (jolt3 + 1.2) * cfg.shake / 100, jy = (Math.random() - 0.5) * (jolt3 + 1.2) * cfg.shake / 100; // a constant tremor, jolts on each grind
  ctx.translate(jx, jy);
  ctx.drawImage(im, 0, sy, iw, sh, x, y, w, h);
  for (const sd of [0, 1]) { const x0 = sd ? x + w * 0.75 : x, g = ctx.createLinearGradient(x0, 0, x0 + w * 0.25, 0); // the walls' outer quarters fade into the dark
    g.addColorStop(sd ? 0 : 1, 'rgba(11,10,15,0)'); g.addColorStop(sd ? 1 : 0, 'rgba(11,10,15,0.8)'); ctx.fillStyle = g; ctx.fillRect(x0, 0, w * 0.25 + 1, KB.H); }
  ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.strokeRect(x, -4, w, KB.H + 8);
  for (const r of rocks3) { // falling rocks and grit, inked in the layer's colours (no signal colour)
    ctx.save(); ctx.translate(r.x, r.y); ctx.rotate(r.a); ctx.scale(1 + r.y / KB.H, 1 + r.y / KB.H); // falling toward the camera: they grow
    if (r.grit) { ctx.globalAlpha = Math.max(0, a) * 0.7; ctx.fillStyle = r.c; ctx.fillRect(-r.s / 2, -r.s * 2, r.s, r.s * 4); } // a streak
    else { ctx.beginPath(); /* a rough chip, never a neat polygon */ for (let i = 0; i < 7; i++) { const q = (i + r.j[i] * 0.6) / 7 * Math.PI * 2, k = r.s * (0.45 + 0.55 * r.j[(i + 3) % 7]); ctx.lineTo(Math.cos(q) * k, Math.sin(q) * k); } ctx.closePath(); inked(r.c, 1.5);
      ctx.strokeStyle = V3_BONE; ctx.globalAlpha = 0.5; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-r.s * 0.5, -r.s * 0.4); ctx.lineTo(r.s * 0.2, -r.s * 0.7); ctx.stroke(); } // a lit edge
    ctx.restore();
  }
  ctx.restore();
}
// the panel's rocks: render only (cosmetic random). A grind every 30 ticks jolts the panel and shakes loose a burst.
let rocks3 = [], jolt3 = 0;
function rock3(x, burst) {
  const grit = !burst && Math.random() < 0.6, s = grit ? 1 + Math.random() * 1.5 : 3 + Math.random() * (burst ? 11 : 5);
  rocks3.push({ x, y: -20 - Math.random() * 40, vx: (Math.random() - 0.5) * 1.5, vy: 2 + Math.random() * 3, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.2, s, grit,
    c: grit ? '#8a8178' : ['#4a423c', '#5b544c', '#2a2b33'][Math.random() * 3 | 0], j: Array.from({ length: 7 }, Math.random) });
}
function stepRocks3() {
  const t = panel3T;
  if (t % 30 === 0) { SFX.land(); jolt3 = 9; for (let i = 0; i < 10; i++) rock3(KB.W / 2 + (Math.random() - 0.5) * 220, true); } // the faces grind a step shut
  if (t % 3 === 0) rock3(KB.W / 2 + (Math.random() - 0.5) * 260, false);
  for (const r of rocks3) { r.vy += 0.35; r.x += r.vx; r.y += r.vy; r.a += r.va; }
  rocks3 = rocks3.filter(r => r.y < KB.H + 30); jolt3 *= 0.8;
}
function stepCrack() {
  if (panel3T >= 0) { stepRocks3(); if (++panel3T < PANEL3.hold) return; panel3T = -1; rocks3 = []; } // the faces grind while it holds
  if (crackT < CRACK.walk && crackT % Math.round(CRACK.walk / CRACK.steps) === 0) burst(crackWalkX(), KB.FLOOR_Y - 2, 2, DUST, 1.2); // dust off each push
  if (++crackT < CRACK.end) return;
  crackT = -1; mode = 'play'; wasGround = true; wasVy = 0; store(SEEN3, '1');
  hideMenu();
  if (cfg.autoPause && !document.hasFocus()) pauseGame();
}
function crackCam() { // the floor view on his mark: he walks into it
  cam.z = ZOOM; const hh = KB.H / 2 / cam.z, hw = KB.W / 2 / cam.z;
  cam.x = Math.max(hw, Math.min(KB.W - hw, crackX())); cam.y = KB.H - hh;
}
// the barrier at the hallway's left end (user, 2026-12-08), there in the entry and in play (3.10's pillar at its own shape):
// two pillars on the floor behind the walk, from the floor to the ceiling, and one near the camera, a dark blurred silhouette
// over the left edge: KITE can step slightly behind it and vanish, and still stops at the wall (x 0).
const HALL3 = { back: [0, 96], front: -20, frontPar: 0.2 };
function crackPillar(x, h, base, dim, blur) {
  const im = ART3.prop3_pillar, w = h * im.naturalWidth / im.naturalHeight;
  ctx.save(); ctx.filter = `brightness(${dim})` + (blur ? ` blur(${blur}px)` : ''); ctx.drawImage(im, x - w / 2, base - h, w, h); ctx.restore();
}
const hallEnd3 = () => s.ch === 2 && !s.vise && s.view === 'side' && art3Ok('prop3_pillar') && arena().hall;
function drawHallBack3() { // behind everything but the backdrop: floor to ceiling
  if (!hallEnd3()) return; const h = KB.FLOOR_Y - arena().hall.ceil + 8;
  for (const x of HALL3.back) crackPillar(x, h, KB.FLOOR_Y + 2, 0.45);
}
function drawHallFront3() { // over KITE: the near pillar, sliding a little faster than the room (it is nearer)
  if (!hallEnd3()) return; const hh = KB.H / 2 / cam.z, hw = KB.W / 2 / cam.z, top = cam.y - hh, bot = cam.y + hh;
  crackPillar(HALL3.front - HALL3.frontPar * (cam.x - hw), bot - top + 80, bot + 40, 0.16, 2.5);
}
function drawCrackKite() { // he drags himself in, leaning, the stride slowed to his pace
  const t = Math.max(0, crackT), u = crackU(), x = crackWalkX(), push = 0.5 - 0.5 * Math.cos(2 * Math.PI * CRACK.steps * u); // 1 at a push, 0 at a stall (the pace is 1 - lurch * cos)
  ctx.save(); ctx.translate(x, KB.FLOOR_Y); ctx.rotate(CRACK.lean * (0.6 + 0.4 * push)); ctx.translate(-x, -KB.FLOOR_Y);
  sprite('run', (t / 11 | 0) % 6, x, KB.FLOOR_Y - push * 2, false);
  ctx.restore();
}
