'use strict';
// Chapter 2's angled view: the page lies down and is seen from about 51 degrees (user, 2026-11-29: steeper than M2's 37). The sim stays flat (y is depth); only
// this file tips it. Placeholders in code until the art arrives. Never writes sim state.
// ZOOM (user, 2026-11-29): close on KITE so the ring runs off the screen and feels vast; the boss stays at least on the edge
const TILT = 0.78, PAGE_Y = 70, LIFT = 18, LIE_TICKS = 150, PLANE_ZOOM = 1.75, BOSS_EDGE = 36; // depth shows at 0.78; bullets fly `LIFT` above their point
const toPlane = (sx, sy) => [sx, (sy - PAGE_Y) / TILT];
// The crosshair sits at bullet height, so aim at the point on the page under it. Pointing anywhere at a standing body
// aims at its feet, which is where it can be hit: its head is far behind it on the page.
function planeAim(p) {
  const mx = toWorldX(mouse.x), my = toWorldY(mouse.y); // the camera zooms on the page
  let [x, y] = toPlane(mx, my + LIFT);
  for (const e of s.enemies) {
    const ex = e.x + e.w / 2, feet = PAGE_Y + (e.y + e.h) * TILT;
    if (Math.abs(mx - ex) <= e.w / 2 && my <= feet && my >= feet - e.h) { x = ex; y = e.y + e.h; }
  }
  return Math.atan2(y - p.y - p.h, x - p.x - p.w / 2);
}

// --- the page lies down: for LIE_TICKS the sim waits while the side view tips over and the wires turn to light
let lieAt = -1e9, lieCam = { x: 480, y: 270, z: 1 };
// the wires' part of the tip, in fractions of LIE_TICKS: the first swings at `from`, the last `span` later; each takes
// `swing` to land and `cool` to become floor
const LIE_WIRE = { from: 0.22, span: 0.5, swing: 0.16, cool: 0.12, hit: new Set() };
function startLie() { lieAt = rt; lieCam = { x: cam.x, y: cam.y, z: cam.z }; LIE_WIRE.hit.clear(); }
const lying = () => s.view === 'angled' && rt - lieAt < LIE_TICKS;

function strokeWalks(segs, width, color, blur = 0, g = ctx) {
  g.lineWidth = width; g.strokeStyle = color; g.lineCap = 'round'; g.shadowColor = color; g.shadowBlur = blur;
  g.beginPath(); for (const [x1, y1, x2, y2] of segs) { g.moveTo(x1, y1); g.lineTo(x2, y2); } g.stroke(); g.shadowBlur = 0;
}
function paintWalks(segs, grow, g) { // pale cold light, exactly as wide as the sim's walkway test (grow 0..1 while tipping)
  const w = 2 + (2 * KB.PLANE.walk - 2) * grow;
  strokeWalks(segs, w + 12, 'rgba(160,156,168,0.11)', 18, g); // halo (grey-lilac: blue would read as cyan, 'sent back')
  strokeWalks(segs, w, '#9994a1', 0, g);                      // its pale edge (30% quieter, art judge 2026-11-30: it outshone the fight)
  strokeWalks(segs, Math.max(1, w - 4), '#4c4854', 0, g);     // the floor, dim enough that bullets and bodies read on it
  strokeWalks(segs, 1.6, '#babcc4', 6, g);                    // the wire itself
}
const LIGHT = { c: null, key: '' };
function lightMap(segs) { // the walkway light, painted once: wires never move
  const key = [segs.map(g => g.join(',')).join(';'), s.ch, cv.width, cv.height].join('|'); // paths come and go
  if (LIGHT.key !== key) {
    const B = arena().plane || { x1: KB.W, y1: KB.H }, Z = RS * PLANE_ZOOM, c = LIGHT.c || (LIGHT.c = document.createElement('canvas')); // the whole laid-down page, sharp at the zoom
    c.width = Math.ceil(B.x1 * Z); c.height = Math.ceil((PAGE_Y + B.y1 * TILT) * Z);
    const g = c.getContext('2d'); g.setTransform(Z, 0, 0, Z * TILT, 0, Z * PAGE_Y); paintWalks(segs, 1, g); LIGHT.key = key;
  }
  return LIGHT.c;
}
function drawWires(alpha, segs = Object.values(arena().wires || {}), pins = true) { // taut wires: magenta, still
  ctx.save(); ctx.globalAlpha = alpha;
  if (wireArt()) { // the razor thread, pinned at both ends by the bone-pin art
    drawRazor(segs); // user (2026-11-29): the braid read as harmless rope; a hair-thin cutting thread with barbs reads as lethal
    if (pins) for (const g of segs) { drawPin(g[0], g[1], g[1] < g[3]); drawPin(g[2], g[3], g[3] < g[1]); }
  } else { strokeWalks(segs, 4.5, INK); strokeWalks(segs, 2.5, DANGER); }
  ctx.restore();
}

// --- sprites painted once and reused: 600 bullets a frame, no shadowBlur per bullet
const SPRITES = new Map();
function cached(key, w, h, paint) {
  const R = RS * PLANE_ZOOM, k = key + '|' + R; // painted at the zoomed scale, so they stay sharp
  let c = SPRITES.get(k);
  if (!c) { c = document.createElement('canvas'); c.width = Math.ceil(w * R); c.height = Math.ceil(h * R); const g = c.getContext('2d'); g.scale(R, R); paint(g); SPRITES.set(k, c); }
  return c;
}
const boltSprite = (col, r) => cached(col + r, r * 5, r * 5, g => { // a soft glow round a sharp bright core
  const m = r * 2.5, glow = g.createRadialGradient(m, m, r * 0.5, m, m, m); glow.addColorStop(0, col + 'aa'); glow.addColorStop(1, col + '00');
  g.fillStyle = glow; g.fillRect(0, 0, 2 * m, 2 * m);
  g.beginPath(); g.arc(m, m, r, 0, 7); g.fillStyle = col; g.fill(); g.lineWidth = 1; g.strokeStyle = INK; g.stroke();
  g.beginPath(); g.arc(m, m, r * 0.45, 0, 7); g.fillStyle = '#ffffff'; g.fill();
});
const shadowSprite = floor => cached('shadow' + floor, 14, 9, g => { // dark on a walkway; over the dark, a faint pale ring
  g.beginPath(); g.ellipse(7, 4.5, 5.5, 3.3, 0, 0, 7);
  if (floor) { g.fillStyle = 'rgba(0,0,0,.65)'; g.fill(); } else { g.strokeStyle = 'rgba(205,214,230,.45)'; g.lineWidth = 1; g.stroke(); }
});

// a boss without art (M4 replaces it): a dark spool with a bone mask. Its feet at (x, y), in either view.
function drawStandIn(e, x, y, pulse) {
  const tell = e.state === 'tele' && pulse ? (svHidden(e) ? PAPER : TELL.gold.includes(e.atk) ? GOLD : DANGER) : null;
  ctx.save(); ctx.translate(x, y);
  ctx.beginPath(); for (const [a, b] of [[-24, 0], [24, 0], [13, -56], [24, -76], [11, -90], [-11, -90], [-24, -76], [-13, -56]]) ctx.lineTo(a, b); ctx.closePath();
  ctx.fillStyle = e.state === 'stagger' ? '#3a3548' : '#121019'; ctx.fill();
  if (tell) { ctx.globalAlpha = 0.35; ctx.fillStyle = tell; ctx.fill(); ctx.globalAlpha = 1; } // at most 35%, plus the rim
  ctx.lineWidth = tell ? 2.5 : 1.4; ctx.strokeStyle = tell || RIM; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(0, -96, 9, 12, 0, 0, 7); ctx.fillStyle = BONE; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = INK; ctx.fillRect(-6, -99, 4, 2); ctx.fillRect(2, -99, 4, 2);
  ctx.restore();
  return true;
}
function planeKite(p, fx, fy) { // upright on the projected feet: the same side sprites, aimed and animated for the page
  // the gun swings on the page's ellipse, not a circle: aimed into depth the barrel shortens by the tilt (user, 2026-11-29)
  const view = Object.assign({}, p, { aim: Math.atan2(Math.sin(p.aim) * TILT, Math.cos(p.aim)), gunLen: Math.hypot(Math.cos(p.aim), Math.sin(p.aim) * TILT), vx: (p.vx < 0 ? -1 : 1) * Math.hypot(p.vx, p.vy), vy: 0, ground: true,
    depth: Math.abs(p.vy) > Math.abs(p.vx) && Math.abs(p.vy) > 0.6 ? (p.vy > 0 ? 'toward' : 'away') : null }); // mostly in depth: the three-quarter runs
  ctx.save(); ctx.translate(0, fy - p.y - p.h);
  if (p.inv > 0 && (p.inv >> 2) % 2) ctx.globalAlpha = 0.35; // respawn blink
  KITE_RIM = 2.4; // he is ~30 px here: a thicker rim, not a bigger body (a bigger body would lie about his hitbox)
  if (!drawPlayer(view)) { ctx.fillStyle = '#4d9fff'; ctx.fillRect(p.x, p.y, p.w, p.h); }
  KITE_RIM = 1.4; ctx.restore();
}

function planeCam(boss, off, k) { // close on KITE, zoomed out just enough that the boss's feet and chest show below the HUD
  if (s.padma && secretKill < 0) return padmaCam(off, k); // Padma: the whole ring
  if (secretOn() && secretKill >= 0 && secretFall) return { x: secretFall.x, y: off + secretFall.y * k, z: 1.05 }; // the secret's end: pulled back over where it fell, the ice cracking out from it
  const p = s.players[0], kx = p ? p.x + p.w / 2 : KB.W / 2, ky = p ? off + (p.y + p.h) * k : KB.H / 2, HUD = 90; // screen px the bars cover
  let x0 = kx - 60, x1 = kx + 60, y0 = ky - 100, y1 = ky + 50; // what must show: KITE with room round him ...
  if (boss) { const bx = boss.x + boss.w / 2, by = off + (boss.y + boss.h) * k; // ... and the boss, feet to the top of its arms (play-test: its head sat by the lives panel)
    x0 = Math.min(x0, bx - 90); x1 = Math.max(x1, bx + 90); y0 = Math.min(y0, by - 165); y1 = Math.max(y1, by + BOSS_EDGE); }
  // 25% closer than the fit (user, 2026-12-08, art judge: KITE was ~45 px among the orbs): the boss may be cut off a little, KITE never
  const z = Math.min(PLANE_ZOOM, 1.25 * Math.min(KB.W / (x1 - x0), (KB.H - HUD) / (y1 - y0))), hw = KB.W / 2 / z, hh = KB.H / 2 / z, top = HUD / z;
  const clamp = (v, lo, hi, a, b) => lo > hi ? Math.max(a, Math.min(b, (lo + hi) / 2)) : Math.max(lo, Math.min(hi, v)); // too big to show: the middle, kept on KITE's box [a, b]
  return { x: clamp(kx, x1 - hw, x0 + hw, kx + 60 - hw, kx - 60 + hw), y: clamp(ky - 40, y1 - hh, y0 + hh - top, ky + 50 - hh, ky - 100 + hh - top), z };
}
let GLOW = null;
function abyssGlow() { // the faint pale glow far below the page, as a small canvas
  if (GLOW) return GLOW;
  GLOW = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }); const g = GLOW.getContext('2d'), r = g.createRadialGradient(128, 128, 3.5, 128, 128, 128);
  r.addColorStop(0, 'rgba(170,165,180,0.16)'); r.addColorStop(1, 'rgba(170,165,180,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256);
  return GLOW;
}
function drawAngled(boss, pulse) {
  // the page lies down first (u), then the wires swing onto it
  const t = Math.min(1, (rt - lieAt) / LIE_TICKS), u = ramp01(t, 0, 0.45), k = 1 - u * (1 - TILT), off = u * PAGE_Y;
  const P = (x, y) => [x, off + y * k], segs = KB.walkways(s);
  const v = ramp01(rt - lieAt, 0, LIE_TICKS), mix = (a, b) => a + (b - a) * v, want = planeCam(boss, off, k); // eases from the side camera onto KITE
  if (v < 1) { cam.x = mix(lieCam.x, want.x); cam.y = mix(lieCam.y, want.y); cam.z = mix(lieCam.z, want.z); }
  else { cam.x += (want.x - cam.x) * 0.12; cam.y += (want.y - cam.y) * 0.12; cam.z += (want.z - cam.z) * 0.08; }
  ctx.setTransform(RS, 0, 0, RS, 0, 0); ctx.fillStyle = ABYSS; ctx.fillRect(0, 0, KB.W, KB.H);
  ctx.save();
  if (shake > 0) { const sh = shake * cfg.shake / 100; ctx.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh); shake *= 0.85; if (shake < 0.5) shake = 0; }
  ctx.translate(KB.W / 2, KB.H / 2); ctx.scale(cam.z, cam.z); ctx.translate(-cam.x, -cam.y);
  // 1. the world: the abyss, its cords, and a faint pale glow far below
  drawBackdrop2();
  ctx.drawImage(abyssGlow(), KB.W / 2 - 720, KB.H + 160 - 720, 1440, 1440); // painted once: a soft gradient scales cleanly
  // 2. the darkness over the world, then the light along the walkways
  drawDark2(0.4 + 0.39 * u); // laid down, the stitched world shows 30% less (art judge): KITE and the shots stay the loudest
  if (t < 1 && arena().wires) { // tipping (user, 2026-11-29: show the wires becoming the floor): the ledges fade as the page lies down; then
    // one by one, round the ring, each magenta wire swings onto its side of it, flashes as it lands and cools into pale floor
    const A = arena(), order = [...A.ringOrder];
    ctx.save(); ctx.translate(0, off); ctx.scale(1, k);
    for (const p of A.platforms) drawLedge2(p, 1 - u);
    order.forEach((n, i) => {
      const a0 = LIE_WIRE.from + LIE_WIRE.span * i / order.length, m = ramp01(t, a0, a0 + LIE_WIRE.swing), land = a0 + LIE_WIRE.swing;
      const seg = A.wires[n].map((v, j) => v + (A.ring[n][j] - v) * m);
      if (t < land) { drawWires(1, [seg]); return; }
      const c = ramp01(t, land, land + LIE_WIRE.cool); paintWalks([seg], c, ctx); // the floor grows out of it
      if (c < 1) { drawWires(1 - c, [seg]); ctx.save(); ctx.globalAlpha = (1 - c) * 0.9; strokeWalks([seg], 10 * (1 - c) + 2, PAPER, 14); ctx.restore(); } // the landing flash
      if (!LIE_WIRE.hit.has(n)) { LIE_WIRE.hit.add(n); const [x1, y1, x2, y2] = seg; burst((x1 + x2) / 2, (y1 + y2) / 2, 6, PAPER, 3); SFX.wiretaut(); }
    });
    ctx.restore();
  } else if (t >= 1) { const L = lightMap(segs); ctx.drawImage(L, 0, 0, L.width / (RS * PLANE_ZOOM), L.height / (RS * PLANE_ZOOM)); }
  drawSecretPage(off, k); // the secret phase: the page frozen to ice, cracked, shards everywhere
  drawPadmaPage(off, k); // chapter 3's secret: its crimson cracks
  // 3. shadows: a body's shadow is where it really is
  const dot = (x, y, w, h) => { const [sx, sy] = P(x, y); ctx.drawImage(shadowSprite(KB.onWalk(segs, x, y)), sx - w / 2, sy - h / 2, w, h); };
  if (secretKill < 0) for (const b of s.bullets) dot(b.x, b.y, b.team === 'e' ? 12 : 8, b.team === 'e' ? 8 : 5);
  for (const p of s.players) dot(p.x + p.w / 2, p.y + p.h, 34, 20);
  if (boss && !s.padma) dot(boss.x + boss.w / 2, boss.y + boss.h, 66, 36);
  ctx.save(); ctx.translate(0, off); ctx.scale(1, k); drawFx(true); if (u >= 1) drawPageLines(boss); ctx.restore();
  // 4. bodies and bullets, far to near
  const bodies = s.players.map(p => ({ y: p.y + p.h, draw: () => planeKite(p, ...P(p.x + p.w / 2, p.y + p.h)) }));
  if (boss && s.padma) bodies.push(...padmaBodies(boss, P)); // the Vise in Padma: two skulls on the rim and the boulder
  else if (boss) bodies.push({ y: boss.y + boss.h, draw: () => (boss.def === 'surveyor' ? drawSurveyor : drawStandIn)(boss, ...(boss.def === 'surveyor' ? [pulse, ...P(boss.x + boss.w / 2, boss.y + boss.h)] : [...P(boss.x + boss.w / 2, boss.y + boss.h), pulse])) });
  bodies.sort((a, b) => a.y - b.y);
  let next = 0;
  for (const b of s.bullets.slice().sort((a, b) => a.y - b.y)) {
    if (secretKill >= 0) continue; // the secret's end: the field goes quiet
    while (next < bodies.length && bodies[next].y <= b.y) bodies[next++].draw();
    const foe = b.team === 'e', [sx, sy] = P(b.x, b.y);
    if (b.leaf) { // a leaf: a blade along its drift, so the sway reads; gold (parry it), cyan once sent back
      if (thrownOk('drop')) { drawThrown('drop', sx, sy - LIFT * u, 8, 20, Math.atan2(b.vy * k, b.vx) + Math.PI / 2, foe ? GOLD : CYAN, 1.4); continue; } // the ink blade, point first
      ctx.save(); ctx.translate(sx, sy - LIFT * u); ctx.rotate(Math.atan2(b.vy * k, b.vx)); ctx.beginPath(); ctx.ellipse(0, 0, 8, 3.2, 0, 0, 7); inked(foe ? GOLD : CYAN, 1.4); ctx.restore(); continue;
    }
    const spr = boltSprite(foe ? (b.refl ? GOLD : DANGER) : b.ctr ? CYAN : PAPER, b.seed ? 6.5 : foe || b.ctr ? 4 : 2.5);
    const near = 0.9 + 0.3 * Math.max(0, Math.min(1, b.y / KB.H)); // nearer the camera (lower on the page) draws a little larger
    const d = spr.width / (RS * PLANE_ZOOM) * near; ctx.drawImage(spr, sx - d / 2, sy - LIFT * u - d / 2, d, d);
  }
  while (next < bodies.length) bodies[next++].draw();
  for (const p of s.players) { // KITE's hit core, the paper dot at his feet, and the parry ring
    const [fx, fy] = P(p.x + p.w / 2, p.y + p.h);
    ctx.beginPath(); ctx.ellipse(fx, fy, KB.PLANE.core, KB.PLANE.core * k, 0, 0, 7); inked(PAPER, 1.2);
    if (p.parry > 0) parryGlow(fx, fy - 18);
    if (p.riposte > 0) {
      ctx.save(); ctx.translate(fx, fy - 18); ctx.rotate(rt * 0.1);
      for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); dartPath(24, 36, 3.5); inked(pulse ? CYAN : CRIMSON, 1.5); }
      ctx.restore();
    }
  }
  if (boss && boss.state === 'tele') { // the '!' over the boss, held inside the screen when the boss is at or past its edge
    const [bx, by] = P(boss.x + boss.w / 2, boss.y + boss.h), hw = KB.W / 2 / cam.z, hh = KB.H / 2 / cam.z, m = 34 / cam.z;
    const ax = Math.max(cam.x - hw + m, Math.min(cam.x + hw - m, bx)), ay = Math.max(cam.y - hh + 100 / cam.z, Math.min(cam.y + hh - m, by - 132));
    const col = svHidden(boss) ? PAPER : TELL.gold.includes(boss.atk) ? GOLD : DANGER; drawAlert(ax, ay, col);
    if (Math.hypot(ax - bx, ay - by + 132) > 4) { const a = Math.atan2(by - 70 - ay, bx - ax); ctx.save(); ctx.translate(ax + Math.cos(a) * 20, ay - 14 + Math.sin(a) * 20); ctx.rotate(a);
      ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-4, -7); ctx.lineTo(-4, 7); ctx.closePath(); inked(col, 2); ctx.restore(); } }
  ctx.save(); ctx.translate(0, off); ctx.scale(1, k); drawImpactFrame(); drawParts(); drawFx(); ctx.restore();
  ctx.textAlign = 'center';
  for (const o of pops) { const [x, y] = P(o.x, o.y); ctx.globalAlpha = Math.min(1, o.t / 15); label(o.text, x, y - (45 - o.t) * 0.6, FONT_D(17), o.col || PAPER, 3); o.t--; }
  ctx.globalAlpha = 1; ctx.textAlign = 'left'; pops = pops.filter(o => o.t > 0);
  ctx.restore();
  drawSecretTint(); drawBand(); drawFlashes(); drawHud(boss, pulse); drawBanner();
  if (mode === 'play' && secretKill < 0) drawCrosshair();
}


