'use strict';
// Chapter 3's boss entry and phase changes (user, 2026-12-08). Render only: never writes sim state.
// - The slam: whenever the Vise's room starts (KITE walks into the Throat, a side phase after a run, a restart), the two
//   walls grind in from off screen, the skulls riding them, and slam to the room's width (the sim's walls are already
//   there: this only draws them arriving).
// - A phase change: a manga panel holds (`vise_phase1..4`, 3.19's art, when it exists; the fight is held with the shell's
//   hit-stop, so the sim waits), then the camera moves into the new view: into a run it dives at KITE, out of one the road
//   falls away and the walls slam in.
const SLAM3 = { dur: 72, from: 460, settle: 10 };
// the frame as it was just before its HUD went on, kept every frame of the Vise fight so a camera move never carries a HUD
let snapC3 = null;
function snap3() {
  if (s.ch !== 2 || s.phase !== 'boss' || (typeof runTurn !== 'undefined' && runTurn)) return;
  if (!snapC3 || snapC3.width !== cv.width || snapC3.height !== cv.height) { snapC3 = document.createElement('canvas'); snapC3.width = cv.width; snapC3.height = cv.height; }
  const g = snapC3.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height); g.drawImage(cv, 0, 0);
}
const PHASE3 = { hold: 64, in: 8, out: 12, move: 56 };
let slam3 = null, slamV3 = null, phase3 = null;
function slamOff3(sd) { // how far out of place a wall (and its skull) is drawn now
  if (!slam3) return 0;
  const u = (rt - slam3.at) / SLAM3.dur; if (u <= 0) return sd * SLAM3.from;
  if (u >= 1) { const b = (rt - slam3.at - SLAM3.dur) / SLAM3.settle; if (b >= 1) { slam3 = null; return 0; } return -sd * 6 * Math.sin(b * Math.PI) * (1 - b); } // a recoil off the slam
  return sd * SLAM3.from * (1 - u * u * u); // a grind that speeds into the slam
}
function slamWatch3() { // called while the room is drawn: a new room in its opening hold starts the slam
  const V = s.vise, b = s.enemies.find(e => e.def === 'vise');
  if (!V || V === slamV3) return; slamV3 = V;
  if (!b || b.state !== 'trans') return;
  slam3 = { at: rt + (phase3 ? phase3.end - rt : 0), hit: false };
}
function slamStep3() { // the slam's shake and dust, once
  if (!slam3 || slam3.hit || rt - slam3.at < SLAM3.dur || !s.vise) return;
  slam3.hit = true; shake = Math.max(shake, 22); SFX.impact(); SFX.land();
  for (const x of [s.vise.l, s.vise.r]) for (const y of [KB.FLOOR_Y - 10, KB.FLOOR_Y - 120, KB.FLOOR_Y - 240]) burst(x, y, 10, DUST, 5);
}
// a phase change: the panel (if its art is in), then the camera move. The 'view' event (same tick, first) has kept the old frame.
function phaseStart3(n) {
  const i = n - 2, art = typeof art3Ok === 'function' && art3Ok('vise_phase' + (i + 1));
  const hold = art ? PHASE3.hold : 0;
  phase3 = { i, at: rt, art, end: rt + hold };
  if (art) hitstop = Math.max(hitstop, hold); // the fight waits under the panel
  if (runTurn) runTurn.at = rt + hold; // the camera move after it
}
function drawPhasePanel3() { // screen space, over everything
  if (!phase3) return;
  if (rt >= phase3.end) { if (rt >= phase3.end + PHASE3.move) phase3 = null; return; }
  if (!phase3.art) return;
  const t = rt - phase3.at, a = Math.min(1, t / PHASE3.in, (phase3.end - rt) / PHASE3.out), im = ART3['vise_phase' + (phase3.i + 1)];
  const z = 1.02 + 0.04 * t / PHASE3.hold, h = KB.H * 0.86 * z, w = h * im.naturalWidth / im.naturalHeight, ww = Math.min(w, KB.W * 0.92 * z), hh = ww * im.naturalHeight / im.naturalWidth; // the whole panel at its own shape
  ctx.save(); ctx.setTransform(RS, 0, 0, RS, 0, 0); ctx.globalAlpha = Math.max(0, a);
  ctx.fillStyle = 'rgba(11,10,15,0.85)'; ctx.fillRect(0, 0, KB.W, KB.H);
  const x = (KB.W - ww) / 2, y = (KB.H - hh) / 2;
  ctx.drawImage(im, x, y, ww, hh); ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.strokeRect(x, y, ww, hh);
  ctx.restore();
}
