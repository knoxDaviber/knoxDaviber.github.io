'use strict';
// The run view (chapter 3, docs/build-ch3.md §2.3; M1 prototype art). The camera sits behind and above KITE; the road
// is drawn in pseudo-3D, flat 2D shapes scaled by 1 / (1 + z / RUN_Z) toward the horizon, like old racers. Screen y at
// z 0 is the sim's FLOOR_Y and x matches p.x, so the shared hit sparks and particles land on KITE. Render only.
const RUN_Z = 300, RUN_HY = 205; // the scale's depth and the horizon's screen y
const runK = z => 1 / (1 + Math.max(-0.9 * RUN_Z, z) / RUN_Z);
const runY = z => RUN_HY + (KB.FLOOR_Y - RUN_HY) * runK(z); // the road's screen y at depth z
const runX = (x, z) => KB.W / 2 + x * KB.RUN.px * runK(z);
const RUN_ROCK = '#4d4852', RUN_IRON = '#24222b', RUN_BONE = '#d9d2c3'; // placeholder colours: never gold, magenta or cyan

let runLeanA = 0; // the road's roll (the lean), eased
function drawRun(boss, pulse) {
  const R = s.run, P = KB.runCfg(s), p = s.players[0];
  ctx.setTransform(RS, 0, 0, RS, 0, 0);
  ctx.fillStyle = '#121117'; ctx.fillRect(0, 0, KB.W, KB.H);
  ctx.save();
  if (shake > 0) { const sh = shake * cfg.shake / 100; ctx.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh); shake *= 0.85; if (shake < 0.5) shake = 0; }
  // the lean (P4): the road rolls toward the skull pressing its wall, about KITE's feet; the horizon tips with it
  runLeanA += ((R.lean && R.lean.st === 'live' ? R.lean.side * 0.1 : 0) - runLeanA) * 0.06;
  if (Math.abs(runLeanA) > 1e-3) { ctx.translate(KB.W / 2, KB.FLOOR_Y); ctx.rotate(runLeanA); ctx.translate(-KB.W / 2, -KB.FLOOR_Y); }
  const far = 4000, near = -80, quad = (pts, fill) => { ctx.beginPath(); for (const [x, y] of pts) ctx.lineTo(x, y); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); };
  // the walls: the Vise's two faces, from the road's edge out and up; in P4 they are slopes, scored down toward the road
  for (const sd of [-1, 1]) quad([[runX(sd, near), runY(near)], [runX(sd, far), runY(far)], [runX(sd * 1.15, far), runY(far) - 260 * runK(far)], [runX(sd * 1.15, near), runY(near) - 260 * runK(near)], [sd < 0 ? -200 : KB.W + 200, -200], [sd < 0 ? -200 : KB.W + 200, KB.H + 200]], RUN_IRON);
  if (P.flank) runSlopes();
  // the road, its moving bands (the clock of the run) and lane lines
  quad([[runX(-1, near), runY(near)], [runX(-1, far), runY(far)], [runX(1, far), runY(far)], [runX(1, near), runY(near)]], '#2f2b33');
  const band = 120, off = (s.tick * KB.RUN.speed) % (band * 2);
  for (let z = -off; z < 2400; z += band * 2) quad([[runX(-1, z), runY(z)], [runX(-1, z + band), runY(z + band)], [runX(1, z + band), runY(z + band)], [runX(1, z), runY(z)]], '#38333c');
  ctx.strokeStyle = 'rgba(239,233,221,0.18)'; ctx.lineWidth = 2;
  const L = P.lanes, seams = L.slice(1).map((l, i) => (l + L[i]) / 2);
  for (const x of seams) for (let z = -off; z < 2400; z += 80) { ctx.beginPath(); ctx.moveTo(runX(x, z), runY(z)); ctx.lineTo(runX(x, z + 36), runY(z + 36)); ctx.stroke(); }
  if (P.landslide) runRubble(quad); // P5: the landslide buried the road's edges
  // the hit line: a faint seam across the road where every throw arrives
  ctx.strokeStyle = 'rgba(239,233,221,0.28)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(runX(-1, P.hitZ), runY(P.hitZ)); ctx.lineTo(runX(1, P.hitZ), runY(P.hitZ)); ctx.stroke();
  if (R.crush) runCrushDraw(R.crush, quad);
  if (R.fl && R.fl.st) runFlash(R.fl, P, quad);
  // things, far to near
  const items = [];
  for (const o of R.objs) items.push({ z: o.z, f: () => runObj(o) });
  for (const w of R.walls) items.push({ z: Math.max(near, w.z), f: () => runWallOff(w, P, quad) });
  for (const b of R.balls) items.push({ z: b.z, f: () => runBall(b) });
  for (const r of R.rolls) items.push({ z: r.z, f: () => runRoll(r) });
  for (const sh of R.shots) items.push({ z: sh.z, f: () => runShot(sh) });
  for (const sd of [-1, 1]) items.push({ z: P.skullZ, f: () => runSkull(sd, boss, R) });
  if (p.fist && p.fist.run) items.push({ z: p.fist.z, f: () => runFistDraw(p.fist) });
  items.push({ z: 0, f: () => runKite(p) });
  // depth gauges (user: read every object's distance): a faint line across the road at each thing's z, brighter as it
  // nears; balls in their colour (gold coming, cyan going back, magenta heavy), obstacles in paper
  for (const o of R.objs) runGauge(o.z, PAPER, 0.5);
  for (const b of R.balls) runGauge(b.z, b.back ? CYAN : b.mag ? DANGER : GOLD, 0.8);
  for (const r of R.rolls) runGauge(r.z, r.back ? CYAN : GOLD, 0.8);
  for (const b of R.balls) if (!b.back && !b.blind) runRing(b); // on the road, under everything; a smacked ball has none (read its path)
  for (const r of R.rolls) if (!r.back && r.t < r.T) runRing({ lane: r.lane, t: r.t, T: r.T });
  items.sort((a, b) => b.z - a.z).forEach(i => { ctx.globalAlpha = runHaze(i.z); i.f(); ctx.globalAlpha = 1; });
  drawParts(); drawFx();
  ctx.restore();
  drawFlashes();
  drawHud(boss, pulse);
  drawBanner();
  if (mode === 'play') drawCrosshair();
  runTurnDraw();
}
// the run's aim (shell input): the road point under the cursor, for the Fist (aimX across, aimZ ahead)
function runAimAt(mx, my) {
  const k = Math.max(0.05, Math.min(1, (my - RUN_HY) / (KB.FLOOR_Y - RUN_HY))), z = RUN_Z * (1 / k - 1);
  return { aimZ: z, aimX: Math.max(-1, Math.min(1, (mx - KB.W / 2) / (KB.RUN.px * runK(z)))) };
}
// the side view and the run swap with one camera move (build-ch3.md M7): the last frame of the old view is kept and
// swung 90° about the screen's centre, cracking, as it fades into the new one. Render only.
let runTurn = null;
function runTurnStart(to) {
  try { const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; c.getContext('2d').drawImage(cv, 0, 0); runTurn = { c, at: rt, dir: to === 'run' ? 1 : -1 }; } catch (e) { runTurn = null; }
}
function runTurnDraw() {
  if (!runTurn) return;
  const u = (rt - runTurn.at) / 70; if (u >= 1 || u < 0) { runTurn = null; return; }
  const e = u * u * (3 - 2 * u);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1 - e;
  ctx.translate(cv.width / 2, cv.height / 2); ctx.rotate(runTurn.dir * e * Math.PI / 2); ctx.scale(1 + e * 0.6, 1 + e * 0.6);
  ctx.drawImage(runTurn.c, -cv.width / 2, -cv.height / 2);
  ctx.strokeStyle = INK; ctx.lineWidth = 3 * RS; ctx.beginPath(); // the ceiling cracks as it swings
  for (let i = 0; i < 5; i++) { let x = (i - 2) * cv.width * 0.12, y = -cv.height / 2; ctx.moveTo(x, y); for (let j = 0; j < 6; j++) { x += ((i * 7 + j * 13) % 9 - 4) * 6 * RS; y += cv.height * e * 0.16; ctx.lineTo(x, y); } }
  ctx.stroke(); ctx.restore();
}
function runSlopes() { // P4's flanks: steep slopes up from the road's edges, scored with fall lines
  ctx.save(); ctx.strokeStyle = 'rgba(239,233,221,0.12)'; ctx.lineWidth = 2;
  const off = (s.tick * KB.RUN.speed) % 160;
  for (const sd of [-1, 1]) for (let z = -off; z < 3000; z += 160) { ctx.beginPath(); ctx.moveTo(runX(sd, z), runY(z)); ctx.lineTo(runX(sd * 1.15, z + 120), runY(z + 120) - 260 * runK(z + 120)); ctx.stroke(); }
  ctx.restore();
}
function runRubble(quad) { // P5: the slopes fell in over the road's edges; two lanes are left
  for (const sd of [-1, 1]) quad([[runX(sd, -80), runY(-80)], [runX(sd, 4000), runY(4000)], [runX(sd * 0.82, 4000), runY(4000)], [runX(sd * 0.82, -80), runY(-80)]], RUN_ROCK);
  ctx.save(); ctx.fillStyle = '#5b5560';
  const off = (s.tick * KB.RUN.speed) % 70;
  for (const sd of [-1, 1]) for (let z = -off; z < 2400; z += 70) { const k = runK(z); ctx.beginPath(); ctx.ellipse(runX(sd * (0.86 + 0.05 * ((z / 70 | 0) % 3)), z), runY(z) - 6 * k, 22 * k, 12 * k, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}
function runFlash(F, P, quad) { // a lane warns (a magenta pulse), then is deadly (35% at most, and a rim)
  const x = P.lanes[F.lane], h = (P.lanes[1] - P.lanes[0]) / 2 * 0.9, live = F.st === 'live', t = rt;
  ctx.save(); ctx.globalAlpha = live ? 0.35 : 0.3 * (0.5 + 0.5 * Math.sin(t * 0.5));
  quad([[runX(x - h, -80), runY(-80)], [runX(x - h, 4000), runY(4000)], [runX(x + h, 4000), runY(4000)], [runX(x + h, -80), runY(-80)]], DANGER);
  ctx.restore();
  if (live) { ctx.strokeStyle = DANGER; ctx.lineWidth = 3; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.moveTo(runX(x + sd * h, -80), runY(-80)); ctx.lineTo(runX(x + sd * h, 4000), runY(4000)); ctx.stroke(); } }
}
function runWallOff(w, P, quad) { // a lane walled off by its own stopped boulders, from its front to the road's end
  const x = P.lanes[w.lane], h = (P.lanes[1] - P.lanes[0]) / 2 * 0.95, z0 = Math.max(-80, w.z), H = 110;
  quad([[runX(x - h, z0), runY(z0) - H * runK(z0)], [runX(x - h, 4000), runY(4000) - H * runK(4000)], [runX(x + h, 4000), runY(4000) - H * runK(4000)], [runX(x + h, z0), runY(z0) - H * runK(z0)]], '#5b5560');
  const k = runK(z0); ctx.beginPath(); ctx.rect(runX(x - h, z0), runY(z0) - H * k, (runX(x + h, z0) - runX(x - h, z0)), H * k); inked(RUN_ROCK, 2 * k);
  ctx.strokeStyle = INK; ctx.lineWidth = 2 * k; for (let i = 1; i < 3; i++) { ctx.beginPath(); ctx.arc(runX(x - h + i * h * 0.66, z0), runY(z0) - H * k * 0.5, H * k * 0.3, 0, Math.PI * 2); ctx.stroke(); }
}
function runRoll(r) { // a flank boulder rolling down onto the road (gold), or flying back up it (cyan)
  const k = runK(r.z), x = runX(r.x, r.z), rad = Math.max(3, 22 * k), y = r.back ? runY(r.z) - (40 + 60 * Math.min(1, r.t / r.tb)) * k : runY(r.z) - rad;
  ctx.beginPath(); ctx.ellipse(x, runY(r.z), rad * 1.1, rad * 0.35, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fill();
  ctx.save(); ctx.translate(x, y); ctx.rotate((r.back ? -1 : 1) * r.t * 0.3);
  ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); inked(RUN_ROCK, 2.5 * k);
  ctx.strokeStyle = r.back ? CYAN : GOLD; ctx.lineWidth = 3 * k; ctx.beginPath(); ctx.arc(0, 0, rad * 0.8, 0, Math.PI * 2); ctx.stroke(); // its rim: what to do with it
  ctx.strokeStyle = INK; ctx.lineWidth = 1.5 * k; ctx.beginPath(); ctx.moveTo(-rad * 0.5, 0); ctx.lineTo(rad * 0.4, -rad * 0.3); ctx.stroke();
  ctx.restore();
}
function runShot(sh) { // a shot up the road: a short paper streak
  const k = runK(sh.z), x = runX(sh.x, sh.z), y = runY(sh.z) - 60 * k;
  ctx.strokeStyle = PAPER; ctx.lineWidth = Math.max(1, 3 * k); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(runX(sh.x, sh.z - 40), runY(sh.z - 40) - 60 * runK(sh.z - 40)); ctx.stroke();
}
function runFistDraw(F) { // the Fist up the road: the gauntlet in flight, a paper ring while it can parry
  const k = runK(F.z), x = runX(F.x, F.z), y = runY(F.z) - 40 * k, r = 14 * k;
  ctx.beginPath(); ctx.roundRect(x - r, y - r * 0.8, r * 2, r * 1.6, 4 * k); inked('#3a3d45', 2 * k);
  if (F.st === 'zone') { ctx.save(); ctx.strokeStyle = PAPER; ctx.globalAlpha = 0.5 * F.t / KB.WEAPONS.fist.window; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x, runY(F.z), KB.WEAPONS.fist.zone * k * 1.4, KB.WEAPONS.fist.zone * k * 0.45, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
}
const runHaze = z => 1 - 0.55 * Math.max(0, Math.min(1, (z - 150) / 900)); // far things fade into the dark
function runGauge(z, col, a) {
  if (z < -20 || z > 1200) return;
  const k = 1 - Math.max(0, Math.min(1, z / 1000)); ctx.save(); ctx.globalAlpha = a * (0.15 + 0.6 * k * k); ctx.strokeStyle = col; ctx.lineWidth = 1 + 2 * k;
  ctx.beginPath(); ctx.moveTo(runX(-1, z), runY(z)); ctx.lineTo(runX(1, z), runY(z)); ctx.stroke(); ctx.restore();
}
// the crush: the road warns (a magenta pulse), then is deadly (magenta, 35% at most, and a rim) but for the bone pads
function runCrushDraw(C, quad) {
  const W = KB.RUN.crush.warn, live = C.t > W, a = live ? 0.35 : 0.35 * (0.5 + 0.5 * Math.sin(C.t * 0.5)) * (C.t / W);
  ctx.save(); ctx.globalAlpha = a;
  quad([[runX(-1, -80), runY(-80)], [runX(-1, 4000), runY(4000)], [runX(1, 4000), runY(4000)], [runX(1, -80), runY(-80)]], DANGER);
  ctx.restore();
  if (live) { ctx.strokeStyle = DANGER; ctx.lineWidth = 3; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.moveTo(runX(sd, -80), runY(-80)); ctx.lineTo(runX(sd, 4000), runY(4000)); ctx.stroke(); } }
  for (const g of [...C.pads].reverse()) {
    const z0 = Math.max(-80, g.z), z1 = g.z + g.d; if (z1 < -80 || z0 > 4000) continue;
    quad([[runX(g.x - g.w, z0), runY(z0)], [runX(g.x - g.w, z1), runY(z1)], [runX(g.x + g.w, z1), runY(z1)], [runX(g.x + g.w, z0), runY(z0)]], RUN_BONE);
    ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
  }
}
function runObj(o) { // rock / wall / slider: tall, steer round; body / log: low, jump
  const k = runK(o.z), x = runX(o.x, o.z), y = runY(o.z), w = o.w * KB.RUN.px * k * 2, h = (o.kind === 'wall' ? 120 : o.tall ? 92 : o.kind === 'log' ? 30 : 34) * k;
  ctx.beginPath();
  if (o.kind === 'block') { const r = Math.min(w / 2, 46 * k); ctx.arc(x, y - r, r, 0, Math.PI * 2); inked(RUN_ROCK, 2 * k); ctx.strokeStyle = INK; ctx.lineWidth = 1.5 * k; ctx.beginPath(); ctx.moveTo(x - r * 0.5, y - r); ctx.lineTo(x + r * 0.3, y - r * 1.4); ctx.stroke(); return; } // a stopped boulder
  if (o.kind === 'rock' || o.kind === 'slider') { ctx.moveTo(x - w / 2, y); ctx.lineTo(x - w * 0.4, y - h * 0.7); ctx.lineTo(x - w * 0.1, y - h); ctx.lineTo(x + w * 0.35, y - h * 0.85); ctx.lineTo(x + w / 2, y); ctx.closePath(); }
  else if (o.kind === 'log') { ctx.ellipse(x, y - h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); }
  else ctx.rect(x - w / 2, y - h, w, h);
  inked(o.tall ? RUN_ROCK : '#8a7a6c', 2 * k); // low things lighter: what to jump reads from far
  if (o.kind === 'slider') { ctx.strokeStyle = 'rgba(239,233,221,0.35)'; ctx.lineWidth = 2 * k; for (const dy of [0.3, 0.55, 0.8]) { ctx.beginPath(); ctx.moveTo(x - Math.sign(o.vx) * w * 0.6, y - h * dy); ctx.lineTo(x - Math.sign(o.vx) * w * 1.3, y - h * dy); ctx.stroke(); } }
  if (o.kind === 'wall') { ctx.strokeStyle = INK; ctx.lineWidth = 2 * k; for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(x - w / 2, y - h * i / 4); ctx.lineTo(x + w / 2, y - h * i / 4); ctx.stroke(); } }
}
const RUN_SWING = { '-1': -99, '1': -99 }; // when each skull last hit a return back (rt), for its swing
function runHitBack(side) { RUN_SWING[side] = rt; }
function runSkull(sd, boss, R) { // the ram (left) and the ox (right), riding the walls; it lunges in to hit a return back
  // it braces before the lean (it shakes, pressing its wall) and before a flank kick (it shakes, a gold rim: parry what comes)
  const lean = R && R.lean && R.lean.st && R.lean.side === sd, kick = R && R.fk && R.fk.st === 'tell' && R.fk.side === sd, brace = lean || kick;
  const z = KB.RUN.skullZ, k = runK(z), sw = Math.max(0, 1 - (rt - RUN_SWING[sd]) / 14), x = runX(sd * (KB.RUN.wall - 0.25 * sw + (brace ? 0.06 : 0)), z) + (brace ? Math.sin(rt * 1.7) * 3 : 0), y = runY(z) - 150 * k + (kick ? 40 * k : 0), r = 46 * k * (1 + 0.25 * sw);
  if (kick) { ctx.save(); ctx.strokeStyle = GOLD; ctx.lineWidth = 4 * k; ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.ellipse(x, y, r * 1.25, r * 1.35, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
  ctx.save(); ctx.translate(x, y); ctx.rotate(-sd * 0.35 * sw + (lean && R.lean.st === 'live' ? sd * 0.25 : 0));
  ctx.beginPath(); ctx.ellipse(0, 0, r, r * 1.1, 0, 0, Math.PI * 2); inked(RUN_BONE, 3 * k);
  ctx.beginPath(); // horns: the ram's curl, the ox's spread
  if (sd < 0) { ctx.arc(-r * 0.9, -r * 0.4, r * 0.55, 0, Math.PI * 2); ctx.moveTo(r * 1.45, -r * 0.4); ctx.arc(r * 0.9, -r * 0.4, r * 0.55, 0, Math.PI * 2); }
  else { ctx.moveTo(-r * 0.6, -r * 0.6); ctx.quadraticCurveTo(-r * 1.8, -r * 0.9, -r * 1.6, -r * 1.8); ctx.lineTo(-r * 1.3, -r * 0.7); ctx.moveTo(r * 0.6, -r * 0.6); ctx.quadraticCurveTo(r * 1.8, -r * 0.9, r * 1.6, -r * 1.8); ctx.lineTo(r * 1.3, -r * 0.7); }
  inked(RUN_BONE, 3 * k);
  ctx.fillStyle = INK; for (const ex of [-0.38, 0.38]) { ctx.beginPath(); ctx.ellipse(ex * r, -r * 0.1, r * 0.2, r * 0.26, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}
// a throw's arc: it leaves the skull high and comes down to KITE's chest height at the hit line
const runArc = b => { const u = Math.max(0, Math.min(1, b.t / (b.back ? b.tb : b.T))); return b.back ? 40 + 110 * u : 40 + 130 * Math.sin(Math.PI * u * 0.5 + Math.PI * 0.5) * (1 - u * 0.3); };
function runBall(b) {
  const k = runK(b.z), x = runX(b.x, b.z), y = runY(b.z) - runArc(b) * k, r = Math.max(3, 20 * k);
  ctx.beginPath(); ctx.ellipse(x, runY(b.z), r * 1.1, r * 0.35, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fill(); // its shadow on the road
  ctx.save(); ctx.strokeStyle = 'rgba(239,233,221,0.35)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(x, runY(b.z)); ctx.lineTo(x, y + r); ctx.stroke(); ctx.restore(); // a drop line to it
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); inked(b.back ? CYAN : b.mag ? DANGER : GOLD, 2.5 * k);
}
function runRing(b) { // the parry cue: a ring on the hit line in the throw's lane, closing to the boulder's size as it arrives
  const P = KB.RUN, u = Math.max(0, Math.min(1, b.t / b.T)), k = runK(P.hitZ), x = runX(b.lane, P.hitZ), y = runY(P.hitZ), r = (20 + 90 * (1 - u)) * k;
  ctx.save(); ctx.globalAlpha = 0.35 + 0.65 * u; ctx.strokeStyle = b.mag ? DANGER : GOLD; ctx.lineWidth = 2 + 2 * u;
  ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.32, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
}
function runKite(p) { // placeholder: KITE from behind, a black silhouette with red eyes over his shoulder
  const x = p.x + p.w / 2, y = KB.FLOOR_Y - p.hy;
  ctx.beginPath(); ctx.ellipse(x, KB.FLOOR_Y + 2, 18, 5, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fill();
  const lean = p.vx || 0, bob = p.hy ? 0 : Math.sin(s.tick * 0.5) * 1.5;
  ctx.beginPath(); ctx.moveTo(x - 9, y); ctx.lineTo(x - 12, y - 30 + bob); ctx.lineTo(x - 10, y - 46 + bob); ctx.lineTo(x + 10, y - 46 + bob); ctx.lineTo(x + 12, y - 30 + bob); ctx.lineTo(x + 9, y); ctx.closePath(); inked(INK, 1.5);
  ctx.beginPath(); ctx.arc(x + lean, y - 54 + bob, 9, 0, Math.PI * 2); inked(INK, 1.5);
  ctx.fillStyle = CRIMSON; ctx.fillRect(x + lean - 6, y - 56 + bob, 3, 2); ctx.fillRect(x + lean + 3, y - 56 + bob, 3, 2);
  if (p.parry > 0) { ctx.save(); ctx.strokeStyle = GOLD; ctx.globalAlpha = p.parry / KB.PARRY.window; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, y - 30, 30, 34, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); ctx.restore(); }
}
