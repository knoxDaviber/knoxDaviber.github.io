'use strict';
// The run view (chapter 3, docs/ch3/build-ch3.md §2.3; M1 prototype art). The camera sits behind and above KITE; the road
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
  // the walls: the art (the road, or after the landslide), its vanishing point on the road's; else the Vise's two faces in code
  if (!runBackdrop(P, far)) for (const sd of [-1, 1]) quad([[runX(sd, near), runY(near)], [runX(sd, far), runY(far)], [runX(sd * 1.15, far), runY(far) - 260 * runK(far)], [runX(sd * 1.15, near), runY(near) - 260 * runK(near)], [sd < 0 ? -200 : KB.W + 200, -200], [sd < 0 ? -200 : KB.W + 200, KB.H + 200]], RUN_IRON);
  // the road, its moving bands (the clock of the run) and lane lines
  quad([[runX(-1, near), runY(near)], [runX(-1, far), runY(far)], [runX(1, far), runY(far)], [runX(1, near), runY(near)]], '#2f2b33');
  const band = 120, off = (s.tick * KB.RUN.speed) % (band * 2), tiled = runRoad(quad, near, far);
  if (!tiled) for (let z = -off; z < 2400; z += band * 2) quad([[runX(-1, z), runY(z)], [runX(-1, z + band), runY(z + band)], [runX(1, z + band), runY(z + band)], [runX(1, z), runY(z)]], '#38333c');
  ctx.strokeStyle = tiled ? 'rgba(239,233,221,0.1)' : 'rgba(239,233,221,0.18)'; ctx.lineWidth = 2;
  const L = P.lanes, seams = L.slice(1).map((l, i) => (l + L[i]) / 2);
  for (const x of seams) for (let z = -off; z < 2400; z += 80) { ctx.beginPath(); ctx.moveTo(runX(x, z), runY(z)); ctx.lineTo(runX(x, z + 36), runY(z + 36)); ctx.stroke(); }
  if (P.flank) runSlopes(); // over the floor, at the walls' feet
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
  drawPhasePanel3(); // a phase change's panel over the run too (phase3.js)
}
// the run's aim (shell input): the road point under the cursor, for the Fist (aimX across, aimZ ahead)
function runAimAt(mx, my) {
  const k = Math.max(0.05, Math.min(1, (my - RUN_HY) / (KB.FLOOR_Y - RUN_HY))), z = RUN_Z * (1 / k - 1);
  return { aimZ: z, aimX: Math.max(-1, Math.min(1, (mx - KB.W / 2) / (KB.RUN.px * runK(z)))) };
}
// the side view and the run swap with one camera move (user, 2026-12-08: smoother): the last frame of the old view is kept.
// Into the run the camera dives at KITE (the old frame grows about him and fades); out of it the road drops away and shrinks
// into the dark while the room's walls slam in (phase3.js). It may wait under a phase panel (`at` ahead). Render only.
let runTurn = null;
function runTurnStart(to) {
  try { const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; c.getContext('2d').drawImage(s.ch === 2 && typeof snapC3 !== 'undefined' && snapC3 ? snapC3 : cv, 0, 0); // chapter 3: the frame without its HUD
    const p = s.players[0], [kx, ky] = to === 'run' ? toScreen(p.x + p.w / 2, p.y + p.h / 2) : [KB.W / 2, KB.H * 0.75];
    runTurn = { c, at: rt, dir: to === 'run' ? 1 : -1, kx: kx * RS, ky: ky * RS }; } catch (e) { runTurn = null; }
}
function runTurnDraw() {
  if (!runTurn) return;
  const u = Math.max(0, (rt - runTurn.at) / 56); if (u >= 1) { runTurn = null; return; } // before `at`: the old frame holds
  const e = u * u * (3 - 2 * u), T = runTurn;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (T.dir > 0) { // dive: the old frame grows about KITE and fades, the road behind it
    ctx.globalAlpha = 1 - e; const k = 1 + e * e * 2.4; ctx.translate(T.kx, T.ky); ctx.scale(k, k); ctx.translate(-T.kx, -T.ky);
  } else { // the road drops away: it shrinks toward its far end and sinks into the dark
    ctx.globalAlpha = 1 - e; const k = 1 - e * 0.55; ctx.translate(T.kx, T.ky + e * cv.height * 0.25); ctx.scale(k, k); ctx.translate(-T.kx, -T.ky);
  }
  ctx.drawImage(T.c, 0, 0); ctx.restore();
}
function runBackdrop(P, far) { // the road's art (assets/out/arena3_road / _landslide); dimmed, darkest round the skulls
  const n = P.landslide ? 'landslide' : 'road'; if (!art3Ok(n)) return false;
  const A = A3[n], k = n === 'road' ? 1 : 1.1, vx = KB.W / 2, vy = runY(far), x = vx - A.vp[0] * k, y = vy - A.vp[1] * k, h = A.size[1] * k;
  ctx.fillStyle = '#15141a'; ctx.fillRect(-200, -200, KB.W + 400, KB.H + 400);
  if (n === 'landslide' && art3Ok('road')) { const R = A3.road; ctx.drawImage(ART3.road, vx - R.vp[0], vy - R.vp[1], R.size[0], R.size[1]); } // the road's own ground under the landslide's short image
  ctx.drawImage(ART3[n], x, y, A.size[0] * k, h);
  if (n === 'road') { const fade = ctx.createLinearGradient(0, y + h - 50, 0, y + h); fade.addColorStop(0, 'rgba(21,20,26,0)'); fade.addColorStop(1, 'rgba(21,20,26,1)'); // its cut bottom
    ctx.fillStyle = fade; ctx.fillRect(-200, y + h - 50, KB.W + 400, 51); }
  ctx.fillStyle = 'rgba(12,11,16,0.55)'; ctx.fillRect(-200, -200, KB.W + 400, KB.H + 400);
  const g = ctx.createRadialGradient(vx, vy, 10, vx, vy, 170); g.addColorStop(0, 'rgba(8,7,11,0.7)'); g.addColorStop(1, 'rgba(8,7,11,0)'); // the skulls ride here: no bright haze behind them
  ctx.fillStyle = g; ctx.fillRect(vx - 170, vy - 170, 340, 340);
  return true;
}
// the road tile (3.12), seen from above, laid along the road a screen row at a time (the racer trick): 1.5 tiles across,
// so its two grooves fall on the lane seams (±1/3) and the road's edges; it scrolls with the run's clock
const RUN_FLOOR = 3, RUN_TILE_Z = 2 * RUN_FLOOR * 150 / (RUN_FLOOR * 1.5); // a tile as deep as it is wide (200 px; it was 420: stretched 2.1x along the road)
let runStrip = null; // the floor runs out to x ±3 (art judge: the road floated in a dark void)
const runHash = n => { const v = Math.sin(n * 12.9898 + 4.1) * 43758.5453; return v - Math.floor(v); }; // cosmetic scatter, the same every run
function runRoad(quad, near, far) {
  if (!art3Ok('run3_road')) return false;
  const im = ART3.run3_road, T = 512, N = RUN_FLOOR * 1.5; // tiles across the floor: 1.5 per road width, the grooves on the seams
  if (!runStrip) { runStrip = document.createElement('canvas'); runStrip.width = T * N; runStrip.height = T; const g = runStrip.getContext('2d');
    const u0 = ((0.5 - 0.75 * RUN_FLOOR) % 1 + 1) % 1; for (let i = -1; i <= N + 1; i++) g.drawImage(im, (i - u0) * T, 0, T, T); }
  const off = s.tick * KB.RUN.speed, y0 = Math.ceil(runY(2600)), y1 = Math.min(KB.H + 2, runY(near));
  for (let y = y0; y < y1; y++) { const k = (y - RUN_HY) / (KB.FLOOR_Y - RUN_HY), z = RUN_Z * (1 / k - 1), v = (((z + off) / RUN_TILE_Z) % 1 + 1) % 1;
    const x0 = runX(-RUN_FLOOR, z); ctx.drawImage(runStrip, 0, Math.floor(v * T), runStrip.width, 1, x0, y, runX(RUN_FLOOR, z) - x0, 1.15); }
  ctx.save(); ctx.globalAlpha = 0.58; quad([[runX(-1, near), runY(near)], [runX(-1, far), runY(far)], [runX(1, far), runY(far)], [runX(1, near), runY(near)]], '#141218'); // dimmed: the signals and KITE stay the loudest
  for (const sd of [-1, 1]) { // past the edges the floor is in the walls' shadow, darkest at their feet
    ctx.globalAlpha = 0.72; quad([[runX(sd, near), runY(near)], [runX(sd, far), runY(far)], [runX(sd * 1.6, far), runY(far)], [runX(sd * 1.6, near), runY(near)]], '#141218');
    ctx.globalAlpha = 0.86; quad([[runX(sd * 1.6, near), runY(near)], [runX(sd * 1.6, far), runY(far)], [runX(sd * RUN_FLOOR, far), runY(far)], [runX(sd * RUN_FLOOR, near), runY(near)]], '#100e14');
    ctx.globalAlpha = 0.5; quad([[runX(sd * 0.94, near), runY(near)], [runX(sd * 0.94, far), runY(far)], [runX(sd, far), runY(far)], [runX(sd, near), runY(near)]], '#08070b'); } // the road's edge sinks a little
  ctx.restore();
  const g = ctx.createLinearGradient(0, runY(2600), 0, runY(300)); g.addColorStop(0, 'rgba(18,17,23,1)'); g.addColorStop(1, 'rgba(18,17,23,0)'); // far rows fade into the dark (no shimmer)
  quad([[runX(-RUN_FLOOR, 300), runY(300)], [runX(-RUN_FLOOR, far), runY(far)], [runX(RUN_FLOOR, far), runY(far)], [runX(RUN_FLOOR, 300), runY(300)]], g);
  runEdgeRubble();
  return true;
}
function runEdgeRubble(dense) { // heaps along the road's edges: they overlap it, so it sits in the rubble
  if (!art3Ok('run3_rubble1')) return;
  const go = s.tick * KB.RUN.speed, gap = dense ? 70 : 190, n0 = Math.floor((go - 200) / gap), n1 = Math.ceil((go + 2600) / gap), list = [];
  for (let n = n0; n <= n1; n++) for (const sd of [-1, 1]) { const h = runHash(n * 2 + (sd > 0 ? 1 : 0)), z = n * gap + h * gap * 0.8 - go;
    if (z < -200 || z > 2600 || (!dense && h < 0.3)) continue; list.push({ z, sd, h }); }
  list.sort((a, b) => b.z - a.z);
  for (const q of list) { const k = runK(q.z), sc = (dense ? 105 : 80) * (0.7 + 0.6 * runHash(q.h * 97)), edge = dense ? 1.02 : 1.08; // clear of the outer lanes (±0.66)
    ctx.save(); ctx.globalAlpha = runHaze(q.z) * (dense ? 1 : 0.8); runSprite('run3_rubble' + (1 + Math.floor(q.h * 3)), runX(q.sd * (edge + 0.12 * runHash(q.h * 31)), q.z), runY(q.z) + 3 * k, sc * k, 0, runHash(q.h * 53) < 0.5); ctx.restore(); }
}
function runRow(n, x, y, w, h) { // a low thing across w, never stretched (user): copies at height h, side by side, alternate ones mirrored
  const im = ART3[n], pw = h * im.naturalWidth / im.naturalHeight, c = Math.max(1, Math.round(w / (pw * 0.85))), step = c > 1 ? (w - pw) / (c - 1) : 0;
  for (let i = 0; i < c; i++) runSprite(n, c > 1 ? x - w / 2 + pw / 2 + i * step : x, y, pw, h, i % 2 === 1);
}
function runSprite(n, x, y, w, h, flip) { const im = ART3[n]; if (!h) h = w * im.naturalHeight / im.naturalWidth; ctx.save(); ctx.translate(x, y); if (flip) ctx.scale(-1, 1); ctx.drawImage(im, -w / 2, -h, w, h); ctx.restore(); } // bottom-centre at (x, y)
function runSlopes() { // P4's flanks: steep slopes up from the road's edges, scored with fall lines
  if (art3Ok('run3_scree_l')) { const off = (s.tick * KB.RUN.speed) % 260; // scree pouring down each flank onto the road's edge
    for (const sd of [-1, 1]) for (let z = 2600 - off; z > -260; z -= 260) { const k = runK(z); ctx.save(); ctx.globalAlpha = 0.85 * runHaze(z); runSprite(sd < 0 ? 'run3_scree_l' : 'run3_scree_r', runX(sd * 1.28, z), runY(z) + 4 * k, 150 * k); ctx.restore(); }
    return; }
  ctx.save(); ctx.strokeStyle = 'rgba(239,233,221,0.12)'; ctx.lineWidth = 2;
  const off = (s.tick * KB.RUN.speed) % 160;
  for (const sd of [-1, 1]) for (let z = -off; z < 3000; z += 160) { ctx.beginPath(); ctx.moveTo(runX(sd, z), runY(z)); ctx.lineTo(runX(sd * 1.15, z + 120), runY(z + 120) - 260 * runK(z + 120)); ctx.stroke(); }
  ctx.restore();
}
function runRubble(quad) { // P5: the slopes fell in over the road's edges; two lanes are left
  if (art3Ok('run3_rubble1')) { for (const sd of [-1, 1]) quad([[runX(sd, -80), runY(-80)], [runX(sd, 4000), runY(4000)], [runX(sd * 0.84, 4000), runY(4000)], [runX(sd * 0.84, -80), runY(-80)]], '#221f27');
    runEdgeRubble(true); return; }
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
  if (art3Ok('run3_heap_tall1') && art3Ok('run3_heap_tall2')) { // the wall: tall heaps of stopped boulders from its front to the road's end, far to near (3.15)
    const step = 110, zf = Math.min(2600, z0 + 1800);
    for (let i = Math.floor((zf - w.z) / step); i >= 0; i--) { const z = w.z + i * step; if (z < -80) break; const W = runX(x + h, z) - runX(x - h, z); ctx.save(); ctx.globalAlpha *= i > 0 ? 0.85 : 1; // rows fixed to the wall: they scroll with the road
      runSprite(i % 2 ? 'run3_heap_tall1' : 'run3_heap_tall2', runX(x, z), runY(z) + 2 * runK(z), W * 1.1, 0, i % 4 > 1); ctx.restore(); }
    return; }
  if (art3Ok('run3_walloff')) { // the wall: rows of stopped boulders from its front to the road's end, far to near
    const step = 110, zf = Math.min(2600, z0 + 1800);
    for (let z = zf - ((zf - z0) % step); z >= z0; z -= step) { const k = runK(z), W = runX(x + h, z) - runX(x - h, z), y = runY(z); ctx.save(); ctx.globalAlpha *= z > z0 ? 0.85 : 1;
      const rh = W * 1.06 * ART3.run3_walloff.naturalHeight / ART3.run3_walloff.naturalWidth, fl = (z / step | 0) % 2 === 0; // three stopped boulders, one more jammed on top
      runSprite('run3_walloff', runX(x, z), y, W * 1.06, 0, fl); if (art3Ok('vise_boulder')) { ctx.save(); ctx.translate(runX(x, z) + (fl ? -1 : 1) * W * 0.08, y - rh * 0.78 - W * 0.2); boulder3Img(W * 0.2); ctx.restore(); }
      ctx.restore(); }
    return; }
  quad([[runX(x - h, z0), runY(z0) - H * runK(z0)], [runX(x - h, 4000), runY(4000) - H * runK(4000)], [runX(x + h, 4000), runY(4000) - H * runK(4000)], [runX(x + h, z0), runY(z0) - H * runK(z0)]], '#5b5560');
  const k = runK(z0); ctx.beginPath(); ctx.rect(runX(x - h, z0), runY(z0) - H * k, (runX(x + h, z0) - runX(x - h, z0)), H * k); inked(RUN_ROCK, 2 * k);
  ctx.strokeStyle = INK; ctx.lineWidth = 2 * k; for (let i = 1; i < 3; i++) { ctx.beginPath(); ctx.arc(runX(x - h + i * h * 0.66, z0), runY(z0) - H * k * 0.5, H * k * 0.3, 0, Math.PI * 2); ctx.stroke(); }
}
function runRoll(r) { // a flank boulder rolling down onto the road (gold), or flying back up it (cyan)
  const k = runK(r.z), x = runX(r.x, r.z), rad = Math.max(3, 22 * k), y = r.back ? runY(r.z) - (40 + 60 * Math.min(1, r.t / r.tb)) * k : runY(r.z) - rad;
  ctx.beginPath(); ctx.ellipse(x, runY(r.z), rad * 1.1, rad * 0.35, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fill();
  ctx.save(); ctx.translate(x, y); ctx.rotate((r.back ? -1 : 1) * r.t * 0.3);
  if (art3Ok('vise_boulder')) { ctx.strokeStyle = r.back ? CYAN : GOLD; ctx.lineWidth = Math.max(1.5, 3 * k); ctx.beginPath(); ctx.arc(0, 0, rad * 1.12, 0, Math.PI * 2); ctx.stroke(); // its rim: what to do with it
    boulder3Img(rad); ctx.restore(); return; }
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
  if (art3Ok('vise_fist')) drawGauntlet3(x, y, -Math.PI / 2, 2 * Math.max(0.15, k), F.st === 'fly' ? 'fist_fly' : F.st === 'zone' ? 'fist_open' : 'fist', F.st === 'fly' ? GOLD : null); // knuckles up the road, as wide as a ball at its depth (user); gold as it flies out
  else { ctx.beginPath(); ctx.roundRect(x - r, y - r * 0.8, r * 2, r * 1.6, 4 * k); inked('#3a3d45', 2 * k); }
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
    if (runPadTop(g, z0, z1, quad)) continue;
    quad([[runX(g.x - g.w, z0), runY(z0)], [runX(g.x - g.w, z1), runY(z1)], [runX(g.x + g.w, z1), runY(z1)], [runX(g.x + g.w, z0), runY(z0)]], RUN_BONE);
    ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
  }
}
// a pad: a raised slice of the road itself (its texture, rows in perspective, so it scrolls with the road and is never
// stretched), lit, with a dark front lip under its near edge and an ink rim (user, 2026-12-08: the stacked slabs looked silly)
function runPadTop(g, z0, z1, quad) {
  if (!runStrip) return false;
  const lift = z => 7 * runK(z), T = runStrip.height, SW = runStrip.width, off = s.tick * KB.RUN.speed;
  const ya = Math.ceil(runY(z1) - lift(z1)), yb = Math.floor(runY(z0) - lift(z0));
  for (let y = ya; y <= yb; y++) { // each screen row of the top: the road's texture under it, raised by the lift
    let z = z1; for (let i = 0; i < 3; i++) { const k = (y + lift(z) - RUN_HY) / (KB.FLOOR_Y - RUN_HY); z = RUN_Z * (1 / k - 1); }
    const v = (((z + off) / RUN_TILE_Z) % 1 + 1) % 1, xl = g.x - g.w, xr = g.x + g.w, sx = x => (x + RUN_FLOOR) / (2 * RUN_FLOOR) * SW;
    ctx.drawImage(runStrip, sx(xl), Math.floor(v * T), sx(xr) - sx(xl), 1, runX(xl, z), y, runX(xr, z) - runX(xl, z), 1.15);
  }
  const P = (x, z, up) => [runX(x, z), runY(z) - (up ? lift(z) : 0)];
  ctx.save(); ctx.globalAlpha = 0.22; quad([P(g.x - g.w, z0, 1), P(g.x - g.w, z1, 1), P(g.x + g.w, z1, 1), P(g.x + g.w, z0, 1)], RUN_BONE); ctx.restore(); // lit: safe ground
  quad([P(g.x - g.w, z0, 1), P(g.x + g.w, z0, 1), P(g.x + g.w, z0, 0), P(g.x - g.w, z0, 0)], '#1a171d'); // the front lip
  ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1, 2 * runK(z0)); ctx.beginPath();
  for (const p of [P(g.x - g.w, z0, 0), P(g.x - g.w, z0, 1), P(g.x - g.w, z1, 1), P(g.x + g.w, z1, 1), P(g.x + g.w, z0, 1), P(g.x + g.w, z0, 0)]) ctx.lineTo(...p);
  ctx.closePath(); ctx.stroke();
  return true;
}
function runObj(o) { // rock / wall / slider: tall, steer round; body / log: low, jump
  const k = runK(o.z), x = runX(o.x, o.z), y = runY(o.z), w = o.w * KB.RUN.px * k * 2, h = (o.kind === 'wall' ? 120 : o.tall ? 92 : o.kind === 'log' ? 30 : 34) * k;
  ctx.beginPath();
  if (o.kind === 'block' && art3Ok('vise_boulder')) { const r = Math.min(w / 2, 46 * k); ctx.save(); ctx.translate(x, y - r); boulder3Img(r / 1.15); ctx.restore(); return; } // a stopped boulder
  if (o.kind === 'block') { const r = Math.min(w / 2, 46 * k); ctx.arc(x, y - r, r, 0, Math.PI * 2); inked(RUN_ROCK, 2 * k); ctx.strokeStyle = INK; ctx.lineWidth = 1.5 * k; ctx.beginPath(); ctx.moveTo(x - r * 0.5, y - r); ctx.lineTo(x + r * 0.3, y - r * 1.4); ctx.stroke(); return; } // a stopped boulder
  const sp = { rock: 'run3_rock', slider: 'run3_slider', wall: 'run3_wall', log: 'run3_log', body: 'run3_heap' }[o.kind];
  if (sp && art3Ok(sp)) { // the art (3.9): tall ones at their own shape, low ones squat (what to jump reads from far)
    ctx.save(); ctx.globalAlpha *= 0.55; ctx.beginPath(); ctx.ellipse(x, y + 2 * k, w * 0.6, 9 * k, 0, 0, Math.PI * 2); ctx.fillStyle = '#000'; ctx.fill(); ctx.restore(); // it stands on the road
    if (o.kind === 'rock' || o.kind === 'slider') runSprite(sp, x, y + 2 * k, w * 1.2, 0, o.kind === 'slider' && o.vx < 0);
    else if (o.kind === 'wall') runSprite(sp, x, y + 2 * k, w * 1.04);
    else if (o.kind === 'log' && art3Ok('run3_log_long')) runSprite('run3_log_long', x, y + 3 * k, w * 1.06);
    else runRow(sp, x, y + 3 * k, w * 1.06, (o.kind === 'log' ? 40 : 46) * k);
    return; }
  if (o.kind === 'rock' || o.kind === 'slider') { ctx.moveTo(x - w / 2, y); ctx.lineTo(x - w * 0.4, y - h * 0.7); ctx.lineTo(x - w * 0.1, y - h); ctx.lineTo(x + w * 0.35, y - h * 0.85); ctx.lineTo(x + w / 2, y); ctx.closePath(); }
  else if (o.kind === 'log') { ctx.ellipse(x, y - h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); }
  else ctx.rect(x - w / 2, y - h, w, h);
  inked(o.tall ? RUN_ROCK : '#8a7a6c', 2 * k); // low things lighter: what to jump reads from far
  if (o.kind === 'slider') { ctx.strokeStyle = 'rgba(239,233,221,0.35)'; ctx.lineWidth = 2 * k; for (const dy of [0.3, 0.55, 0.8]) { ctx.beginPath(); ctx.moveTo(x - Math.sign(o.vx) * w * 0.6, y - h * dy); ctx.lineTo(x - Math.sign(o.vx) * w * 1.3, y - h * dy); ctx.stroke(); } }
  if (o.kind === 'wall') { ctx.strokeStyle = INK; ctx.lineWidth = 2 * k; for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(x - w / 2, y - h * i / 4); ctx.lineTo(x + w / 2, y - h * i / 4); ctx.stroke(); } }
}
const RUN_SWING = { '-1': -99, '1': -99 }; // when each skull last hit a return back (rt), for its swing
function runHitBack(side) { RUN_SWING[side] = rt; }
const RUN_THROW = { '-1': -99, '1': -99 }; // when each skull last threw (its jaws open)
function runThrew(from) { for (const sd of from ? [from] : [-1, 1]) RUN_THROW[sd] = rt; }
function runSkull(sd, boss, R) { // the ram (left) and the ox (right), riding the walls; it lunges in to hit a return back
  // it braces before the lean (it shakes, pressing its wall) and before a flank kick (it shakes, a gold rim: parry what comes)
  const lean = R && R.lean && R.lean.st && R.lean.side === sd, kick = R && R.fk && R.fk.st === 'tell' && R.fk.side === sd, brace = lean || kick;
  const z = KB.RUN.skullZ, k = runK(z), sw = Math.max(0, 1 - (rt - RUN_SWING[sd]) / 14), x = runX(sd * (KB.RUN.wall - 0.25 * sw + (brace ? 0.06 : 0)), z) + (brace ? Math.sin(rt * 1.7) * 3 : 0), y = runY(z) - 150 * k + (kick ? 40 * k : 0), r = 46 * k * (1 + 0.25 * sw);
  if (kick) { ctx.save(); ctx.strokeStyle = GOLD; ctx.lineWidth = 4 * k; ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.ellipse(x, y, r * 1.25, r * 1.35, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
  ctx.save(); ctx.translate(x, y); ctx.rotate(-sd * 0.35 * sw + (lean && R.lean.st === 'live' ? sd * 0.25 : 0));
  const loom = art3Ok('vise_ram_loom') && art3Ok('vise_ox_loom') && art3Ok('vise_ram_loom_open') && art3Ok('vise_ox_loom_open');
  const jaw = rt - Math.max(RUN_SWING[sd], RUN_THROW[sd]) < 18; // 3.15: jaws open on the throw and the hit-back
  const sp = loom ? (sd < 0 ? 'vise_ram_loom' : 'vise_ox_loom') + (jaw ? '_open' : '') : sd < 0 ? 'vise_ram_front' : 'vise_ox_front';
  if (art3Ok(sp)) { // the mask and its slab, looming (user: much larger, menacing): 40% of the screen's height, set into its wall at the road's end
    const im = ART3[sp], h = KB.H * 0.38 * (1 + 0.12 * sw), w = h * im.naturalWidth / im.naturalHeight;
    ctx.globalAlpha = 1; ctx.translate(sd * w * 0.47, -h * 0.16); ctx.filter = 'brightness(0.8)'; // outward into its wall, its jaw over the point it hits from
    rim2(im, 0, 0, im.naturalWidth, im.naturalHeight, -w / 2, -h / 2, w, h, 2); ctx.drawImage(im, -w / 2, -h / 2, w, h); ctx.filter = 'none';
    ctx.restore(); return;
  }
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
  const col = b.back ? CYAN : b.mag ? DANGER : GOLD;
  if (art3Ok('vise_boulder')) { // the boulder the skull throws (3.5's art), its rim the signal: gold parry, cyan sent, magenta heavy
    ctx.beginPath(); ctx.arc(x, y, r * 1.12, 0, Math.PI * 2); ctx.strokeStyle = col; ctx.lineWidth = Math.max(2, 4 * k); ctx.stroke();
    ctx.save(); ctx.translate(x, y); ctx.rotate((b.back ? -1 : 1) * (b.t || 0) * 0.25); boulder3Img(r * 0.95); ctx.restore(); return; }
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); inked(col, 2.5 * k);
}
function runRing(b) { // the parry cue: a ring on the hit line in the throw's lane, closing to the boulder's size as it arrives
  const P = KB.RUN, u = Math.max(0, Math.min(1, b.t / b.T)), k = runK(P.hitZ), x = runX(b.lane, P.hitZ), y = runY(P.hitZ), r = (20 + 90 * (1 - u)) * k;
  ctx.save(); ctx.globalAlpha = 0.35 + 0.65 * u; ctx.strokeStyle = b.mag ? DANGER : GOLD; ctx.lineWidth = 2 + 2 * u;
  ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.32, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
}
function runKite(p) { // placeholder: KITE from behind, a black silhouette with red eyes over his shoulder
  const x = p.x + p.w / 2, y = KB.FLOOR_Y - p.hy;
  const sh = 1 - Math.min(0.6, p.hy / 120); // his shadow on the road, smaller as he jumps
  ctx.beginPath(); ctx.ellipse(x, KB.FLOOR_Y + 2, 40 * sh, 12 * sh, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fill();
  ctx.beginPath(); ctx.ellipse(x, KB.FLOOR_Y + 1, 24 * sh, 7 * sh, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fill();
  const lean = p.vx || 0, bob = p.hy ? 0 : Math.sin(s.tick * 0.5) * 1.5;
  if (art3Ok('kite_back')) { // frames: run A, run B (drawn mirrored: its bandage swaps back to the right arm), jump, parry, punch (the hit frame is unused: respawn and hurt share p.inv)
    const K = A3.kite, F = p.fist && p.fist.run, f = p.parry > 0 ? 3 : F && F.st === 'fly' ? 4 : p.hy > 0 ? 2 : (s.tick >> 3) % 2;
    const flip = f === 1 || (f === 4 && F.to < 0) || (f === 3 && p.aim != null && Math.cos(p.aim) < 0), S = 1 / K.scale, c = K.cell * S;
    ctx.save(); ctx.translate(x, y + (f < 2 ? bob : 0)); if (flip) ctx.scale(-1, 1); ctx.rotate(lean * 0.02);
    ctx.drawImage(ART3.kite_back, f * K.cell, 0, K.cell, K.cell, -c / 2, -K.foot * S, c, c); ctx.restore();
    if (p.parry > 0) { ctx.save(); ctx.strokeStyle = GOLD; ctx.globalAlpha = p.parry / KB.PARRY.window; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, y - 30, 30, 34, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); ctx.restore(); }
    return;
  }
  ctx.beginPath(); ctx.moveTo(x - 9, y); ctx.lineTo(x - 12, y - 30 + bob); ctx.lineTo(x - 10, y - 46 + bob); ctx.lineTo(x + 10, y - 46 + bob); ctx.lineTo(x + 12, y - 30 + bob); ctx.lineTo(x + 9, y); ctx.closePath(); inked(INK, 1.5);
  ctx.beginPath(); ctx.arc(x + lean, y - 54 + bob, 9, 0, Math.PI * 2); inked(INK, 1.5);
  ctx.fillStyle = CRIMSON; ctx.fillRect(x + lean - 6, y - 56 + bob, 3, 2); ctx.fillRect(x + lean + 3, y - 56 + bob, 3, 2);
  if (p.parry > 0) { ctx.save(); ctx.strokeStyle = GOLD; ctx.globalAlpha = p.parry / KB.PARRY.window; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, y - 30, 30, 34, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); ctx.restore(); }
}
