'use strict';
// World art: KITE, the arena, mobs, VULKARN and pickups, drawn from the sim state. Never writes sim state.

// --- KITE sprites (assets/out/kite_*.png, built by assets/src/old/slice_kite_sheets.py). 384 px cells, feet at row 344.
const SPR = 0.1875, CELL = 384, FOOT_ROW = 344, IMG = {};
let KITE_RIM = 1.4; // the pale rim round KITE in chapter 2 (thicker in the angled view)
for (const n of ['idle', 'run', 'air', 'dodge', 'perfect', 'parry', 'parry_hit', 'execute', 'hurt', 'respawn', 'victory', 'gun', 'run_toward', 'run_away']) { const i = new Image(); i.src = asset('assets/out/kite_' + n + '.png'); IMG[n] = i; } // run_toward/away: the angled view's depth runs (two frames)
const ready = n => IMG[n].complete && IMG[n].naturalWidth > 0;
const AIR = { flip: [3, 4, 5], land: [7] }; // frames of the shared air strip
function sprite(name, f, x, feetY, flip) { // draw frame f of a strip, feet at (x, feetY)
  if (!ready(name)) return;
  const d = CELL * SPR;
  ctx.save(); ctx.translate(x, feetY); if (flip) ctx.scale(-1, 1);
  rim2(IMG[name], f * CELL, 0, CELL, CELL, -d / 2, -FOOT_ROW * SPR, d, d, KITE_RIM);
  ctx.drawImage(IMG[name], f * CELL, 0, CELL, CELL, -d / 2, -FOOT_ROW * SPR, d, d); ctx.restore();
}
const TINT = {};
function tintedDodge(col) { // the dodge strip as a flat-colour silhouette, cached per colour
  if (TINT[col] || !ready('dodge')) return TINT[col];
  const c = document.createElement('canvas'); c.width = IMG.dodge.naturalWidth; c.height = IMG.dodge.naturalHeight;
  const x = c.getContext('2d'); x.drawImage(IMG.dodge, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height);
  return TINT[col] = c;
}
function oneShotFrame() { // current frame of the playing one-shot, or null when it has finished
  if (!one) return null;
  let t = rt - one.at, f = 0;
  const ticks = ONE[one.name];
  while (f < ticks.length && t >= ticks[f]) t -= ticks[f++];
  if (f < ticks.length) return f;
  if (one.name === 'hurt' && s.phase !== 'dead') { one = { name: 'respawn', at: rt }; return 0; }
  if (one.name === 'hurt') return 1; // dead: stay down
  one = null; return null;
}
function drawPlayer(p) {
  if (!ready('idle') || !ready('run') || !ready('air')) return false;
  const x = p.x + p.w / 2, feet = p.y + p.h, aimLeft = Math.cos(p.aim) < 0;
  let flip = aimLeft, gun = false;
  const f = oneShotFrame();
  if (s.phase === 'clear') sprite('victory', ashOn() || rt - winAt < 40 ? 0 : 1, x, feet, flip);
  else if (s.phase === 'dead') sprite('hurt', 1, x, feet, flip);
  else if (one && (one.name === 'flip' || one.name === 'land')) sprite('air', AIR[one.name][f], x, feet, flip);
  else if (one) sprite(one.name, f, x, feet, one.name === 'perfect' ? p.dodgeDir < 0 : flip);
  else if (p.dodge > 0) sprite('dodge', p.dodge > 8 ? 0 : p.dodge > 2 ? 1 : 2, x, feet, p.dodgeDir < 0);
  else if (p.parry > 0) sprite('parry', 0, x, feet, flip);
  else if (p.parryCd > 0 && rt - lastShot > 10) sprite('parry', 1, x, feet, flip); // whiff recovery; shooting cancels it
  else {
    gun = true;
    if (!p.ground) sprite('air', p.vy < -5 ? 1 : p.vy < 1 ? 2 : 6, x, feet, flip);
    else if (p.depth && ready('run_' + p.depth)) sprite('run_' + p.depth, (rt / 8 | 0) % 2, x, feet, false); // the angled view: running into or out of the page
    else if (Math.abs(p.vx) > 0.6) { // run on 2s; plays backward when moving away from the aim
      const i = (rt / 5 | 0) % 6, back = (p.vx < 0) !== aimLeft;
      sprite('run', back ? 5 - i : i, x, feet, flip);
    } else sprite('idle', (rt / 10 | 0) % 4, x, feet, flip);
  }
  if (gun) { // the body frames already show both fists
    const H = ashOn() ? null : heldGun(p); // the guns are dead
    if (H) {
      const kick = Math.max(0, 5 - (rt - lastShot)) * H.kick, gh = H.w * H.im.naturalHeight / H.im.naturalWidth;
      const sw = H.melee ? swingTurn() : 0; // the hatchet: no wind-up, it snaps down through the swing and eases back
      ctx.save(); ctx.translate(x, p.y + KB.SHOULDER); ctx.rotate(p.aim + (aimLeft ? -sw : sw)); if (aimLeft) ctx.scale(1, -1); if (p.gunLen) ctx.scale(p.gunLen, 1); // the tipped view: the barrel's circle lies on the page
      ctx.drawImage(H.im, H.tip - H.w - kick, -gh * H.bore, H.w, gh);
      if (p.charge > 0) drawChargeGlint(H.tip, p.charge / KB.WEAPONS.bolt.charge);
      ctx.restore();
    }
  }
  return true;
}
// --- arena art (assets/out/arena_*, built by assets/src/build_arena.py)
const ART = {};
for (const n of ['far', 'mid', 'near', 'fg', 'floor', 'lava', 'glow', 'plat', 'wall']) { const i = new Image(); i.src = asset('assets/out/arena_' + n + '.webp'); ART[n] = i; }
const artOk = n => ART[n].complete && ART[n].naturalWidth > 0;
function parallax(n, f, x, y, w, h) { // f = scroll speed relative to the world (1 = moves with the floor)
  if (artOk(n)) ctx.drawImage(ART[n], x + (cam.x - KB.W / 2) * (1 - f), y + (cam.y - KB.H / 2) * (1 - f), w, h);
}
function tileX(n, x0, x1, y, h, scroll = 0) { // repeat a texture across x0..x1, clipped
  if (!artOk(n)) return;
  const w = ART[n].naturalWidth * h / ART[n].naturalHeight;
  ctx.save(); ctx.beginPath(); ctx.rect(x0, y, x1 - x0, h); ctx.clip();
  for (let x = x0 - w - ((scroll % w) + w) % w + w; x < x1; x += w) ctx.drawImage(ART[n], x, y, w + 0.5, h);
  ctx.restore();
}
function drawBackdrop() {
  parallax('far', 0.2, -60, -40, 1080, 603);
  parallax('mid', 0.5, -50, 42, 1060, 592);
  tileX('near', -40, KB.W + 40, 366, 134);
  if (artOk('wall')) for (const cx of [0, KB.W]) {
    const w = 52, h = ART.wall.naturalHeight * w / ART.wall.naturalWidth;
    for (let y = -30; y < KB.FLOOR_Y; y += h) ctx.drawImage(ART.wall, cx - w / 2, y, w, h + 0.5);
  }
  if (artOk('glow')) { // lava light rising behind the floor
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.34 + Math.sin(rt / 40) * 0.06;
    ctx.drawImage(ART.glow, -40, KB.FLOOR_Y - 130, KB.W + 80, 140); ctx.restore();
  }
}
function drawLedge(p, hot) { // left cap, repeating truss, right cap; the art's standable line sits on p.y
  const A = ARENA.plat, S = 1 / A.scale;
  if (!artOk('plat')) return false;
  const y = p.y - A.top * S, h = A.h * S, sy = hot ? A.h : 0, cap = A.cap * S, capR = A.capR * S, span = p.w - cap - capR;
  const n = Math.max(1, Math.round(span / (A.mid * S))), mw = span / n;
  for (let i = 0; i < n; i++) ctx.drawImage(ART.plat, A.cap, sy, A.mid, A.h, p.x + cap + i * mw, y, mw + 0.4, h);
  ctx.drawImage(ART.plat, 0, sy, A.cap, A.h, p.x, y, cap, h);
  ctx.drawImage(ART.plat, A.cap + A.mid, sy, A.capR, A.h, p.x + p.w - capR, y, capR, h);
  ctx.fillStyle = hot ? AMBER : PAPER; ctx.globalAlpha = hot ? 0.9 : 0.55; ctx.fillRect(p.x + 2, p.y, p.w - 4, 1); ctx.globalAlpha = 1; // the standable line
  return true;
}
function drawForeground() { // screen-space silhouettes, kept faint so they never hide a fight
  if (!artOk('fg')) return;
  const w = KB.W * 1.3, h = KB.H * 1.3 * 0.56, sh = ART.fg.naturalHeight * 0.56; // top of the image only: the corner rocks would hide the floor
  ctx.save(); ctx.globalAlpha = 0.32;
  ctx.drawImage(ART.fg, 0, 0, ART.fg.naturalWidth, sh, (KB.W - w) / 2 - (cam.x - KB.W / 2) * 0.12, -50 - (cam.y - KB.H / 2) * 0.08, w, h);
  ctx.restore();
}
// --- enemy sprites (assets/out/mob_*, built by assets/src/build_mobs.py). Pose comes from the sim state; motion is code.
const MOB_IMG = {}, MOB_TINT = {};
Object.assign(MOBS, window.MOBS2 || {}, window.MOBS3 || {}); // layers 2 and 3's mobs (assets/src/build_ch2.py, build_ch3.py)
for (const n of Object.keys(MOBS)) { const i = new Image(); i.src = asset('assets/out/mob_' + n + '.webp'); MOB_IMG[n] = i; }
function mobTint(n, col, alpha = 0.72) { // the strip washed with a telegraph colour, keeping its ink detail visible
  const k = n + col + alpha, im = MOB_IMG[n];
  if (MOB_TINT[k]) return MOB_TINT[k];
  const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
  const x = c.getContext('2d'); x.drawImage(im, 0, 0); x.globalCompositeOperation = 'source-atop'; x.globalAlpha = alpha; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height);
  return MOB_TINT[k] = c;
}
const mobHit = new WeakMap(), BARREL_IMG = new Image(); BARREL_IMG.src = asset('assets/out/mob_gunner_barrel.webp');
function mobPose(e, near) { // duelists: 0 idle, 1 wind-up, 2 strike, (reaver) 3 low sweep, last = staggered. Small mobs: 0 rest, 1 acting
  const M = MOBS[e.type];
  if (M.n === 1) return 0; // chapter 3's mobs: one frame, the motion is code
  if (e.type === 'grunt') return near ? (rt / 6 | 0) % 2 : 0;
  if (e.type === 'gunner') return 0;
  if (e.type === 'orber') return e.cd < 28 ? 1 : 0;
  if (e.type === 'bomber') return e.cd < 26 || e.cd > 395 ? 1 : 0;
  if (e.type === 'spindle') return near || Math.abs(e.vx) > 0.2 ? (rt / 4 | 0) % 2 : 0; // scuttle; the jaw opens
  if (e.type === 'marker' || e.type === 'slinger') return e.marks || (e.cd ?? 99) < 30 ? 1 : 0; // marking / about to throw
  if (e.state === 'stagger') return M.n - 1;
  if (e.atk === 'sweep' && (e.state === 'tele' || e.state === 'act')) return 3;
  if (e.state === 'tele') return 1;
  if (e.state === 'act') return 2;
  return 0;
}
function drawMob(e, pulse) {
  const M = MOBS[e.type], im = MOB_IMG[e.type];
  if (!M || !im || !im.complete || !im.naturalWidth) return false;
  const P = s.players[0], duel = !!KB.DUELISTS[e.type], dx = P.x + P.w / 2 - e.x - e.w / 2, dy = P.y + P.h / 2 - e.y - e.h / 2;
  const f = mobPose(e, Math.hypot(dx, dy) < 90), S = 1 / M.scale, phase = rt / 9 + e.id * 1.7, face = duel || e.type === 'slab' ? e.face : (dx < 0 ? -1 : 1); // the Slab turns its plate, not its eye
  mobLast.set(e.id, { f, face });
  let sx = 1, sy = 1 + Math.sin(phase) * 0.025, tilt = 0, ox = 0, oy = 0;
  if (duel) {
    if (e.state === 'idle' && Math.abs(e.vx) > 0.4) { tilt = Math.sin(rt / (e.type === 'brute' ? 7 : 3)) * (e.type === 'brute' ? 0.07 : 0.05); sy = 1 + Math.abs(Math.sin(rt / 7)) * 0.04; }
    if (e.state === 'tele') { ox = e.t < 22 ? (rt % 4 < 2 ? -1 : 1) : 0; sx = 0.96; sy = 1.04; }
    if (e.state === 'act') { sx = 1.1; sy = 0.93; }
    if (e.state === 'recover') { sx = 1.05; sy = 0.9; tilt = 0.05; }
    if (e.state === 'stagger') { tilt = Math.sin(rt / 16) * 0.06; sy = 0.98; }
  } else if (e.type === 'grunt') { // hops
    const hop = Math.abs(Math.sin(phase * 1.5)); if (e.ground) { oy = -hop * 7; sy = 0.84 + hop * 0.24; sx = 1.12 - hop * 0.16; }
  } else if (e.type === 'orber') { oy = -7 + Math.sin(phase) * 3; tilt = Math.sin(phase * 0.7) * 0.07; sy = 1; if (e.cd < 28) ox = rt % 4 < 2 ? -0.6 : 0.6; }
  else if (Math.abs(e.vx) > 0.2) tilt = Math.sin(rt / 5) * (e.type === 'bomber' ? 0.11 : 0.05); // waddle / scuttle
  if (!e.ground && e.type !== 'orber') { sx = 0.94; sy = 1.06; }
  const tele = duel && e.state === 'tele' && pulse ? (TELL.magenta.includes(e.atk) ? DANGER : TELL.gold.includes(e.atk) ? GOLD : null) : null;
  const hurt = rt - (mobHit.has(e) ? mobHit.get(e) : -99) < 5, wash = tele || (hurt ? PAPER : null), rimCol = cfg.outlines && (tele || (e.type === 'grunt' ? DANGER : null));
  if (e.type === 'gunner' && BARREL_IMG.complete && BARREL_IMG.naturalWidth) { // cannon rotates from its socket, behind the shell
    const B = M.barrel, a = e.aim ?? Math.atan2(dy, dx), kick = Math.max(0, e.cd - KB.LASER.cd + 12) * 0.7;
    ctx.save(); ctx.translate(e.x + e.w / 2, e.y + KB.GUNNER.pivot); ctx.rotate(a); if (Math.cos(a) < 0) ctx.scale(1, -1);
    ctx.drawImage(BARREL_IMG, -B.px * S - kick, -B.py * S, B.w * S, B.h * S); ctx.restore();
  }
  if (s.ch && e.ground) { ctx.fillStyle = 'rgba(8,7,11,0.55)'; ctx.beginPath(); ctx.ellipse(e.x + e.w / 2, e.y + e.h, e.w * 0.62, 4, 0, 0, 7); ctx.fill(); } // a dark foot shadow: legs read on the pale stitched floor
  ctx.save(); ctx.translate(e.x + e.w / 2 + ox, e.y + e.h + oy); if (face < 0) ctx.scale(-1, 1); ctx.rotate(tilt); ctx.scale(sx, sy);
  if (rimCol) { // Cinderling: magenta rim = touching it hurts, brighter as you get close. Duelists: telegraph rim
    const rim = mobTint(e.type, rimCol, 1), r = 1.8 + 0.5 * Math.sin(rt / 6); ctx.globalAlpha = duel || Math.hypot(dx, dy) < 110 ? 1 : 0.6;
    for (const [a, b] of [[r, 0], [-r, 0], [0, r], [0, -r]]) ctx.drawImage(rim, f * M.w, 0, M.w, M.h, -M.w * S / 2 + a, -M.foot * S + b, M.w * S, M.h * S);
    ctx.globalAlpha = 1;
  }
  if (!rimCol) rim2(im, f * M.w, 0, M.w, M.h, -M.w * S / 2, -M.foot * S, M.w * S, M.h * S, 2.8); // art judge 2026-11-30: 2.2 merged with chapter 2's pale floor
  ctx.drawImage(wash ? mobTint(e.type, wash, tele && cfg.outlines ? 0.22 : 0.72) : im, f * M.w, 0, M.w, M.h, -M.w * S / 2, -M.foot * S, M.w * S, M.h * S);
  if (e.type === 'cutter' && f === 2) { // the strike's saw runs off its art: a pale smear out to the reach covers the cut end
    const R = (KB.DUELISTS.cutter.reach || {}).lunge || 60, y = -M.foot * S * 0.55, x0 = M.w * S * 0.22, g = ctx.createLinearGradient(x0, 0, R, 0);
    g.addColorStop(0, 'rgba(239,233,221,0)'); g.addColorStop(0.35, 'rgba(239,233,221,0.85)'); g.addColorStop(1, 'rgba(239,233,221,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x0, y - 7); ctx.quadraticCurveTo((x0 + R) / 2, y - 12, R, y - 1); ctx.quadraticCurveTo((x0 + R) / 2, y + 5, x0, y + 6); ctx.fill();
  }
  ctx.restore();
  return true;
}
// --- VULKARN (assets/out/boss_p*.webp, built by assets/src/build_boss.py): 16 poses per phase in a 4x4 grid (bump ?v when the grid changes: a cached old sheet draws an invisible boss)
const BOSS_IMG = [1, 2, 3].map(n => { const i = new Image(); i.src = asset(`assets/out/boss_p${n}.webp`); return i; });
const bossWash = document.createElement('canvas'); let bossLast = { face: 1, ph: 0 };
const B_TELE = { lunge: 1, sweep: 4, floor: 6, shock: 6, storm: 6, burst: 1, spray: 10, bomb: 8, nova: 10 };
const B_ACT = { lunge: 2, sweep: 5, floor: 7, storm: 7, shock: 6 };
const B_RECOVER = { burst: 2, spray: 10, bomb: 8, nova: 7 };
function bossPose(e) { // 0 idle, 1 thrust wind-up, 2 thrust, 3 recover, 4 sweep wind-up, 5 sweep, 6 overhead, 7 slam, 8 tear core, 9 stagger, 10 roar, 11 death, 12 stride, 13 passing step, 14 jump, 15 landing
  if (e.state === 'stagger') return 9;
  if (e.state === 'trans') return 10;
  if (e.state === 'tele') return B_TELE[e.atk] ?? 1;
  if (e.state === 'act') return B_ACT[e.atk] ?? 2;
  if (e.state === 'recover') return B_RECOVER[e.atk] ?? 3;
  return 0;
}
function blitBoss(ph, f, x, feet, face, wash, sx = 1, sy = 1, tilt = 0) {
  const A = BOSS_ART, S = 1 / A.scale;
  let im = BOSS_IMG[ph], fx = (f % 4) * A.w, fy = (f / 4 | 0) * A.h;
  if (ashOn()) { im = ashFrame(im, A, f, fx, fy); fx = fy = 0; if (cutin && cfg.flashes) wash = INK; } // solid, so he reads on the reversed cut-in
  let src = im, ox = fx, oy = fy;
  const tele = wash === DANGER || wash === GOLD, rim = tele && cfg.outlines;
  const tint = alpha => { // tint just this frame: gold = parry, magenta = danger, paper = hit
    bossWash.width = A.w; bossWash.height = A.h;
    const c = bossWash.getContext('2d'); c.drawImage(im, fx, fy, A.w, A.h, 0, 0, A.w, A.h);
    c.globalCompositeOperation = 'source-atop'; c.globalAlpha = alpha; c.fillStyle = wash; c.fillRect(0, 0, A.w, A.h);
  };
  ctx.save(); ctx.translate(x, feet); if (face < 0) ctx.scale(-1, 1); ctx.rotate(tilt); ctx.scale(sx, sy);
  if (rim) { tint(1); for (const [a, b] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) ctx.drawImage(bossWash, 0, 0, A.w, A.h, -A.w * S / 2 + a, -A.foot * S + b, A.w * S, A.h * S); } // the signal sits in the rim, the ink stays black
  if (!rim) rim2(im, fx, fy, A.w, A.h, -A.w * S / 2, -A.foot * S, A.w * S, A.h * S);
  if (wash) { tint(rim ? 0.2 : wash === INK ? 1 : 0.6); src = bossWash; ox = 0; oy = 0; }
  ctx.drawImage(src, ox, oy, A.w, A.h, -A.w * S / 2, -A.foot * S, A.w * S, A.h * S); ctx.restore();
}
function drawBoss(e, pulse) { // weight comes from code: stomping stride, eased poses, wind-up pull-back, landing impact, lunge afterimages
  const ph = ashOn() ? 0 : Math.min(2, e.ph), im = BOSS_IMG[ph]; // Ashen reuses the Phase 1 rock
  if (!im.complete || !im.naturalWidth) return false;
  bossLast = { face: e.face, ph };
  const A = bossAnim || (bossAnim = { f: 0, prev: 0, prevAt: -99, sx: 1, sy: 1, tilt: 0, ox: 0, oy: 0, step: 0, rt, ground: e.ground, land: -99, trail: [] });
  const dt = Math.min(4, rt - A.rt); A.rt = rt;
  const feet = e.y + e.h, cx = e.x + e.w / 2;
  let f = bossPose(e);
  if (!e.ground && e.state === 'idle') f = 14;
  const walking = e.state === 'idle' && e.ground && Math.abs(e.vx) > 0.4;
  if (walking) f = Math.abs(Math.sin(A.step)) < 0.6 ? 12 : 13; // planted at each stomp, passing between them
  if (e.state === 'idle' && e.ground && A.ground && rt - A.land < 14) f = 15;
  if (f !== A.f) { A.prev = A.f; A.prevAt = rt; A.f = f; }
  if (e.ground && !A.ground) { A.land = rt; if (e.state === 'idle') A.f = f = 15; shake = Math.max(shake, 8); for (const d of [-34, 34]) burst(cx + d, feet - 2, 9, '#7a6a5c', 3); }
  A.ground = e.ground;
  let sx = 1, sy = 1 + Math.sin(rt / 16) * 0.012, tilt = 0, ox = 0, oy = 0;
  if (walking) { // heavy stride: lift, lean into it, stomp
    const before = Math.sin(A.step); A.step += Math.abs(e.vx) * 0.075 * dt;
    const c = Math.sin(A.step), lift = Math.abs(c);
    oy = -lift * 4.5; tilt = 0.035 + c * 0.035; sy = 1 - (1 - lift) * 0.035; sx = 1 + (1 - lift) * 0.028;
    if (dt && before * c < 0) { shake = Math.max(shake, 2.5); burst(cx + e.face * (c > 0 ? 26 : -18), feet - 2, 5, '#7a6a5c', 2); }
  }
  if (e.state === 'tele') { // draws back as the attack charges, trembles just before release
    const charge = 1 - Math.min(1, e.t / 30);
    ox = -e.face * 7 * charge + (e.t < 14 ? (rt % 4 < 2 ? -1.4 : 1.4) : 0); sx = 0.97; sy = 1.03; tilt = -0.035 * charge;
  }
  if (e.state === 'act' && e.atk === 'lunge') { sx = 1.08; sy = 0.94; tilt = 0.05; }
  if (e.state === 'act' && e.atk === 'sweep') { if (ph < 2) { sx = 1.12; sy = 0.8; tilt = 0.09; } else { sx = 1.04; sy = 0.86; tilt = 0.02; } } // scythes low along the floor, unlike the thrust; phase 3 has its own low art
  if (e.state === 'act' && e.atk !== 'lunge' && e.atk !== 'sweep') { sy = 0.97 + Math.sin(rt / 3) * 0.008; }
  if (e.state === 'recover') { sx = 1.02; sy = 0.96; tilt = ph < 2 ? 0.04 : 0; }
  if (e.state === 'stagger') { tilt = Math.sin(rt / 18) * 0.03; sy = 0.98; }
  if (e.state === 'trans') { sy = 1.02 + Math.sin(rt / 3) * 0.015; ox = rt % 6 < 3 ? -1 : 1; }
  if (!e.ground) { sx = 0.96; sy = 1.05; tilt = Math.max(-0.1, Math.min(0.1, e.vy * 0.008)); }
  const sinceLand = rt - A.land;
  if (sinceLand < 12) { const k = 1 - sinceLand / 12; sy -= 0.13 * k; sx += 0.09 * k; }
  const ease = 1 - Math.pow(0.68, dt); // poses settle instead of snapping
  A.sx += (sx - A.sx) * ease; A.sy += (sy - A.sy) * ease; A.tilt += (tilt - A.tilt) * ease; A.ox += (ox - A.ox) * ease; A.oy += (oy - A.oy) * ease;
  if (cfg.motionBlur && e.state === 'act' && (e.atk === 'lunge' || e.atk === 'sweep') && dt && rt % 3 === 0) { A.trail.push({ x: cx + A.ox, feet: feet + A.oy, face: e.face, f, ph, at: rt }); if (A.trail.length > 4) A.trail.shift(); }
  A.trail = A.trail.filter(g => rt - g.at < 14);
  for (const g of A.trail) { ctx.save(); ctx.globalAlpha *= 0.34 * (1 - (rt - g.at) / 14); blitBoss(g.ph, g.f, g.x, g.feet, g.face, ashOn() ? INK : EMBER, A.sx, A.sy, A.tilt); ctx.restore(); }
  const age = rt - A.prevAt;
  if (cfg.motionBlur && age < 6) { ctx.save(); ctx.globalAlpha *= 0.42 * (1 - age / 6); blitBoss(ph, A.prev, cx + A.ox, feet + A.oy, e.face, null, A.sx, A.sy, A.tilt); ctx.restore(); }
  const danger = TELL.magenta.includes(e.atk) || TELL.zone.includes(e.atk), parry = TELL.gold.includes(e.atk);
  const tele = e.state === 'tele' && pulse ? (danger ? DANGER : parry ? GOLD : null) : null;
  const hurt = rt - (mobHit.has(e) ? mobHit.get(e) : -99) < 4;
  blitBoss(ph, f, cx + A.ox, feet + A.oy, e.face, tele || (hurt ? PAPER : null), A.sx, A.sy, A.tilt);
  if (ashOn()) drawAshFlakes(cx, feet);
  return true;
}
function drawBossDeath() { // the final collapse stays on the floor after the boss object is gone
  if (!bossDeath) return;
  const t = rt - bossDeath.at;
  if (s.ch) { // the Surveyor slumps and sinks, fading into the dark
    if (typeof svOk === 'function' && svOk() && t < 150) { ctx.save(); ctx.globalAlpha = Math.max(0, 1 - t / 150); ctx.translate(bossDeath.x, bossDeath.feet + 7 + t * 0.15); if (bossDeath.face < 0) ctx.scale(-1, 1); svBody({ state: 'dead' }, 'death', t < 8 ? PAPER : null); ctx.restore(); }
    return;
  }
  if (ashOn()) drawAshFlakes(bossDeath.x, bossDeath.feet);
  blitBoss(bossDeath.ph, 11, bossDeath.x + (t < 30 ? (rt % 4 < 2 ? -2 : 2) : 0), bossDeath.feet, bossDeath.face, t < 8 ? PAPER : null);
  if (t < 70 && t % 5 === 0) burst(bossDeath.x + (Math.random() - 0.5) * 70, bossDeath.feet - Math.random() * 90, 7, t % 10 ? EMBER : AMBER, 4);
}
// --- pickups and KITE's other guns (assets/out/pick_*.webp, built by assets/src/build_pickups.py)
const PICK_IMG = {}, PICK_W = { smg: 36, shotgun: 40, ammo: 24, life: 22, hatchet: 34, bolt: 36 };
for (const n of Object.keys(PICK_W)) { const i = new Image(); i.src = asset('assets/out/pick_' + n + '.webp'); PICK_IMG[n] = i; }
// w = drawn length, tip = muzzle distance from the shoulder, bore = barrel height as a share of the art. Bullets still start at KB.BARREL for every gun, so point-blank shots can't skip a target.
const HELD = { pistol: { w: 21.4, tip: 26, bore: 0.32, kick: 0.6 }, smg: { w: 36, tip: 41, bore: 0.23, kick: 0.6 }, shotgun: { w: 42, tip: 45, bore: 0.24, kick: 1.8 },
  hatchet: { w: 30, tip: 34, bore: 0.5, kick: 0, melee: true }, bolt: { w: 38, tip: 42, bore: 0.3, kick: 2.2 } }; // chapter 2's: the hatchet swings, the bolt caster charges
let lastSwing = -99;
const swingTurn = () => { const t = (rt - lastSwing) / 16; return t < 1 ? (1 - t) * (1 - t) * 1.5 : 0; };
function drawChargeGlint(tip, k) { // a crimson glint at the bolt's tip that grows as it charges; full, it pulses paper-hot
  const full = k >= 1, r = 3 + 9 * k + (full ? Math.sin(rt / 2) * 2 : 0);
  ctx.save(); ctx.translate(tip, 0); flareAt(0, 0, r * 3, r * 3, CRIMSON, 0.35 + 0.3 * k);
  starPath(4, r, r * 0.3, 7); inked(full ? PAPER : CRIMSON, 1); ctx.restore();
}
function heldGun(p) {
  const id = p.guns[p.cur].id, im = id === 'pistol' ? IMG.gun : PICK_IMG[id];
  if (!im) return null; // the Fist floats on its own (art3.js)
  return im.complete && im.naturalWidth ? { ...HELD[id], im } : null;
}
function drawPickup(k) {
  if (!PICK_IMG[k.kind]) { drawPickup3(k); return; } // the Fist (art3.js)
  const im = PICK_IMG[k.kind], w = PICK_W[k.kind], cx = k.x + k.w / 2, feet = k.y + k.h;
  if (!im.complete || !im.naturalWidth) { ctx.fillStyle = PAPER; ctx.fillRect(k.x, k.y, k.w, k.h); return; }
  const h = w * im.naturalHeight / im.naturalWidth, bob = k.ground ? Math.sin((rt + k.x * 3) / 14) * 2.5 - 4 : 0, y = feet - h + bob;
  ctx.save();
  if (k.life < 180 && (k.life >> 3) % 2) ctx.globalAlpha = 0.3; // about to vanish
  if (k.ground) { // light beam and floor shadow: loot, not scenery
    const g = ctx.createLinearGradient(0, feet, 0, feet - 74); g.addColorStop(0, CRIMSON + '99'); g.addColorStop(1, CRIMSON + '00');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(cx - 13, feet); ctx.lineTo(cx - 8, feet - 74); ctx.lineTo(cx + 8, feet - 74); ctx.lineTo(cx + 13, feet); ctx.fill();
    ctx.fillStyle = INK; ctx.globalAlpha *= 0.55; ctx.beginPath(); ctx.ellipse(cx, feet, w * 0.4, 2.5, 0, 0, 7); ctx.fill(); ctx.globalAlpha /= 0.55;
  }
  ctx.drawImage(im, cx - w / 2, y, w, h);
  const t = ((rt + k.x * 7) % 90) / 14; // glint every 1.5 s
  if (t < 1) { ctx.translate(cx + w * 0.3, y + h * 0.2); const L = 7 * Math.sin(t * Math.PI); dartPath(-L, L, 1.8); inked(PAPER, 0.5); ctx.rotate(Math.PI / 2); dartPath(-L, L, 1.8); inked(PAPER, 0.5); }
  ctx.restore();
}
