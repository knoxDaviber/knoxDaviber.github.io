'use strict';
// Chapter 2's way in (M9, docs/ch2/build-ch2.md). Leaving chapter 1: the floor cracks under KITE, glowing, and gives way.
// Then the entry: he slides down a black thread from far above into the Black Thread room, smoke off his bandaged fist,
// lets go just above the floor and lands. Render-only, like the opening drop: the sim's KITE already stands at the
// landing (restart passes DROP.x). The first entry plays through; after that a key or a click skips to the landing.
const THREAD_IMG = new Image(); THREAD_IMG.src = asset('assets/out/kite_thread.png');
const ENTRY = { top: -900, let: 300, end: 330, short: 40, hang: 46, fist: [186, 30] }; // feet y at the start, let go at `let`, land at `end`; fist in the cell
const LEAVE = { crack: 46, end: 76 }; // the floor cracks, then gives way
let entryT = -1, leaveT = -1;
// progress (localStorage, safe when storage is off)
const PROG = 'killbox2.chapter', SEEN = 'killbox2.entry2Seen';
function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (_) { /* no storage: play on */ } return null; }
const chapterReached = () => +(store(PROG) || 0);
function reachChapter(n) { if (chapterReached() < n) store(PROG, String(n)); }

const easeIO = u => u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
function entryFeet(t) { // the slide eases in and brakes just above the floor; then a short drop
  const hang = KB.FLOOR_Y - ENTRY.hang;
  if (t <= ENTRY.let) return ENTRY.top + (hang - ENTRY.top) * easeIO(t / ENTRY.let);
  const g = 2 * ENTRY.hang / (ENTRY.end - ENTRY.let) ** 2, d = t - ENTRY.let; return Math.min(KB.FLOOR_Y, hang + 0.5 * g * d * d);
}
const fistAt = (x, feet) => [x + (ENTRY.fist[0] - CELL / 2) * SPR, feet + (ENTRY.fist[1] - FOOT_ROW) * SPR];

function startEntry(full) { // full: the whole slide; otherwise only the landing (Try again). Chapter 3: the crack (entry3.js)
  if (s.ch === 2) return startCrack(full);
  entryT = full ? 0 : ENTRY.end - ENTRY.short; mode = 'entry2'; reachChapter(1);
  if (full) SFX.fall();
}
function skipEntry() { if (s.ch === 2) return skipCrack(); if (store(SEEN) && entryT > 10) entryT = Math.max(entryT, ENTRY.end - ENTRY.short); }
function stepEntry() { // one 60 Hz tick
  if (s.ch === 2) return stepCrack();
  const x = DROP.x;
  if (entryT < ENTRY.let && entryT % 3 === 0) { const [fx, fy] = fistAt(x, entryFeet(entryT)); burst(fx, fy - 4, 1, '#9a9ca6', 1.2); if (entryT % 9 === 0) burst(fx, fy, 1, CRIMSON, 2); } // the bandage smokes as it burns on the thread
  if (entryT === ENTRY.let) SFX.land();
  if (++entryT < ENTRY.end) return;
  entryT = -1; mode = 'play'; wasGround = true; wasVy = 0; shake = 18; hitstop = 4; store(SEEN, '1');
  play('land'); SFX.land(); SFX.impact();
  for (const dir of [-1, 1]) fxAdd('puff', x, KB.FLOOR_Y, { r: 36, dir });
  fxAdd('ring', x, KB.FLOOR_Y - 4, { r: 90, col: PAPER });
  burst(x, KB.FLOOR_Y - 4, 18, DUST, 5);
  hideMenu();
  if (cfg.autoPause && !document.hasFocus()) pauseGame();
}
function entryCam() {
  if (s.ch === 2) return crackCam();
  const feet = entryFeet(Math.max(0, entryT)); cam.z = ZOOM;
  const hh = KB.H / 2 / cam.z, hw = KB.W / 2 / cam.z;
  cam.x = Math.max(hw, Math.min(KB.W - hw, DROP.x)); cam.y = Math.min(feet - 50, KB.H - hh);
}
// KITE on the thread (after the fog, so the dark never hides him): the cord runs from far above to his fist
function drawEntryKite() {
  if (s.ch === 2) return drawCrackKite();
  const t = Math.max(0, entryT), x = DROP.x, feet = entryFeet(t), [fx, fy] = fistAt(x, feet), let_ = t >= ENTRY.let;
  const top = cam.y - KB.H / cam.z, end = let_ ? fy - (t - ENTRY.let) * 40 : fy; // let go: the cord whips back up
  if (end > top) { ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = '#cfd4de'; ctx.globalAlpha = 0.5; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.moveTo(fx, top); ctx.lineTo(fx, end); ctx.stroke(); // a pale cold rim
    ctx.globalAlpha = 1; ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.stroke(); ctx.restore(); }
  if (!let_ && THREAD_IMG.complete && THREAD_IMG.naturalWidth) {
    const d = CELL * SPR, sway = Math.sin(t / 14) * 0.03;
    ctx.save(); ctx.translate(fx, fy); ctx.rotate(sway); ctx.translate(x - fx, feet - fy);
    rim2(THREAD_IMG, 0, 0, CELL, CELL, -d / 2, -FOOT_ROW * SPR, d, d); ctx.drawImage(THREAD_IMG, 0, 0, CELL, CELL, -d / 2, -FOOT_ROW * SPR, d, d); ctx.restore();
  } else sprite('air', 2, x, feet, false);
}
// leaving a chapter (1 or 2): crimson cracks run out from his feet, the floor gives way, the view falls into the dark
function startLeave() { leaveT = 0; mode = 'leave'; SFX.impact(); shake = 10; }
function stepLeave() {
  leaveT++; shake = Math.max(shake, leaveT < LEAVE.crack ? 3 + leaveT / 8 : 14);
  if (leaveT === LEAVE.crack) { SFX.impact(); burst(s.players[0].x + 11, KB.FLOOR_Y, 30, DUST, 7); }
  if (leaveT >= LEAVE.end) { leaveT = -1; restart(s.ch + 1); startEntry(true); }
}
function drawLeave() {
  if (leaveT < 0) return;
  if (s.ch === 0 || s.view === 'side') { // the cracks run along a side-view floor; chapter 2 may end on the page, where only the dark rises
  const p = s.players[0], x0 = p.x + p.w / 2, k = Math.min(1, leaveT / LEAVE.crack);
  ctx.save(); ctx.setTransform(RS, 0, 0, RS, 0, 0); ctx.translate(KB.W / 2, KB.H / 2); ctx.scale(cam.z, cam.z); ctx.translate(-cam.x, -cam.y);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (let i = 0; i < 7; i++) { // seven cracks, each a jagged run out from his feet that grows with k
    const dir = i % 2 ? 1 : -1, len = (60 + 220 * fxRnd(41, i)) * k; let x = x0, y = KB.FLOOR_Y;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let j = 1; j <= 8; j++) { x = x0 + dir * len * j / 8; y = KB.FLOOR_Y + (fxRnd(43 + i, j) - 0.3) * 14 * k; ctx.lineTo(x, y); }
    ctx.strokeStyle = CRIMSON; ctx.globalAlpha = 0.7; ctx.lineWidth = 6; ctx.stroke(); ctx.globalAlpha = 1; ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.stroke();
  }
  ctx.restore(); }
  const f = Math.max(0, (leaveT - LEAVE.crack) / (LEAVE.end - LEAVE.crack)); // the floor gives way: the dark rises over everything
  if (f > 0) { ctx.save(); ctx.setTransform(RS, 0, 0, RS, 0, 0); ctx.fillStyle = INK; ctx.globalAlpha = Math.min(1, f * 1.3); ctx.fillRect(0, KB.H * (1 - f * 1.2), KB.W, KB.H * 1.2); ctx.restore(); }
}
