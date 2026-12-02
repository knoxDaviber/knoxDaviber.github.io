'use strict';
// Chapter 3's way in (M8, docs/build-ch3.md §1): KITE squeezes down a crack in the hallway's ceiling while the two rock
// faces grind shut behind him, then drops to the floor. Render-only, like the thread entry (entry2.js, which hands off
// here when s.ch === 2): the sim's KITE already stands at the hallway's left end. Placeholder shapes until the crack art
// (prompts-todo.md 3.7). No telegraph colours: crimson only on KITE.
// squeeze: feet from `top` above the ceiling down to it, scraping (a stall every `jerk` ticks); then the drop to the floor
const CRACK = { top: 470, squeeze: 150, end: 178, short: 30, gap: 30, jerk: 38 };
const SEEN3 = 'killbox2.entry3Seen';
let crackT = -1;
const crackX = () => s.players[0].x + s.players[0].w / 2;
function crackFeet(t) {
  const ceil = arena().hall.ceil;
  if (t <= CRACK.squeeze) { // slow and fitful: he works his way down, stalling as the coat snags
    const u = t / CRACK.squeeze, snag = Math.sin(u * Math.PI * CRACK.squeeze / CRACK.jerk) * 0.018;
    return ceil - CRACK.top * (1 - u - snag * (1 - u));
  }
  const d = t - CRACK.squeeze, g = 2 * 240 / (CRACK.end - CRACK.squeeze) ** 2; // free fall from the ceiling to the floor
  return Math.min(KB.FLOOR_Y, ceil + 0.5 * g * d * d);
}
function startCrack(full) {
  crackT = full ? 0 : CRACK.end - CRACK.short; mode = 'entry2'; reachChapter(2); // mode 'entry2' is every chapter's entry
  if (full) SFX.fall();
}
function skipCrack() { if (store(SEEN3) && crackT > 10) crackT = Math.max(crackT, CRACK.end - CRACK.short); }
function stepCrack() {
  const x = crackX(), feet = crackFeet(Math.max(0, crackT));
  if (crackT < CRACK.squeeze) {
    if (crackT % 4 === 0) burst(x + (crackT % 8 ? -1 : 1) * CRACK.gap / 2, feet - 20, 1, DUST, 1.5); // grit off the faces
    if (crackT % CRACK.jerk === 0) { SFX.land(); shake = Math.max(shake, 4); } // the faces grind a step shut
  }
  if (crackT === CRACK.squeeze) { SFX.impact(); burst(x, arena().hall.ceil, 14, DUST, 4); shake = 8; } // out of the ceiling
  if (++crackT < CRACK.end) return;
  crackT = -1; mode = 'play'; wasGround = true; wasVy = 0; shake = 18; hitstop = 4; store(SEEN3, '1');
  play('land'); SFX.land(); SFX.impact();
  for (const dir of [-1, 1]) fxAdd('puff', x, KB.FLOOR_Y, { r: 36, dir });
  fxAdd('ring', x, KB.FLOOR_Y - 4, { r: 90, col: PAPER });
  burst(x, KB.FLOOR_Y - 4, 18, DUST, 5);
  hideMenu();
  if (cfg.autoPause && !document.hasFocus()) pauseGame();
}
function crackCam() {
  const feet = crackFeet(Math.max(0, crackT)); cam.z = ZOOM;
  const hh = KB.H / 2 / cam.z, hw = KB.W / 2 / cam.z;
  cam.x = Math.max(hw, Math.min(KB.W - hw, crackX())); cam.y = Math.min(feet - 40, KB.H - hh);
}
// the crack: a dark slit up through the ceiling's rock; above KITE's head the faces have ground shut (a seam of dust)
function drawCrackKite() {
  const t = Math.max(0, crackT), x = crackX(), feet = crackFeet(t), ceil = arena().hall.ceil, top = ceil - 700, g = CRACK.gap / 2;
  const head = Math.min(ceil, feet - 40), shut = Math.max(top, head - 30); // shut above `shut`, open from there down
  ctx.save(); ctx.lineJoin = 'round';
  ctx.fillStyle = V3_ROCK; ctx.fillRect(x - 900, ceil - 1600, 1800, 1001); // the rock goes on up past the hallway ceiling's own fill
  const edge = (side, y0, y1, w) => { ctx.beginPath(); for (let y = y0; y <= y1; y += 14) ctx.lineTo(x + side * (w + 4 * fxRnd(61 + side, Math.floor(y / 14) & 63)), y); return ctx; };
  ctx.fillStyle = INK; ctx.beginPath(); // the open slit, jagged
  edge(-1, shut, ceil, g); for (let y = ceil; y >= shut; y -= 14) ctx.lineTo(x + (g + 4 * fxRnd(62, Math.floor(y / 14) & 63)), y); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = V3_STONE; ctx.lineWidth = 2.5; edge(-1, shut, ceil, g).stroke(); edge(1, shut, ceil, g).stroke(); // the faces' lit lips
  ctx.strokeStyle = DUST; ctx.globalAlpha = 0.6; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, shut); ctx.stroke(); // shut: a seam
  ctx.globalAlpha = 0.18; ctx.fillStyle = '#efe9dd'; ctx.beginPath(); ctx.moveTo(x - 3, top); ctx.lineTo(x + 3, top); ctx.lineTo(x + g * 0.8, shut); ctx.lineTo(x - g * 0.8, shut); ctx.closePath(); ctx.fill(); // the last of the light, from far above
  ctx.restore();
  sprite('air', 2, x, feet, false);
}
