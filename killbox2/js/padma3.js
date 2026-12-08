'use strict';
// Padma, the Vise's secret phase (M8, ch3/build-ch3.md §2.8; the rules: ch3/boss3.md "Padma"). Chapter 2's frozen page is reused
// (secret2.js: the ice, the shards, the kill's cracks); this file adds the ram and the ox on the rim, the boulder, and the
// crimson cracks that bloom from every hit (Padma: the skin cracks like a crimson lotus). Placeholder shapes until the art
// (prompts-todo.md 3.4: the front views). The death-page panel inside the cracks waits for 3.8. Renderer only.
// Colours: the boulder is gold while it comes at KITE (swing at it), cyan once he sends it; crimson is his alone (the cracks).
const PADMA_ART = { crack: 34, bone: '#d9d2c3', ox: '#5b6172', rust: '#7a3e2a', stone: '#4a4550' };
let padCracks = [];
function padmaClear() { padCracks = []; }
function padCrack(x, y, a, len, born, amp = 6) { // a jagged run out from (x, y), PADMA_ART.crack px a tick
  const pts = [], c = Math.cos(a), sn = Math.sin(a);
  for (let d = 0; d <= len; d += 14) { const o = d && d < len ? (Math.random() - 0.5) * 2 * amp : 0; pts.push([x + c * d - sn * o, y + sn * d + c * o, born + d / PADMA_ART.crack]); }
  padCracks.push(pts);
}
function padmaEvent(e) {
  if (!s.padma) return;
  const H = arena().hub;
  if (e.t === 'pswing') { // KITE's hit: the ice cracks out from it, more the faster it goes; he stops dead
    const n = 2 + Math.round(e.v / 8);
    for (let i = 0; i < n; i++) padCrack(e.x, e.y, Math.random() * 7, 20 + e.v * (2 + Math.random() * 2), rt);
    hitstop = Math.max(hitstop, 2 + Math.round(e.v / 12)); shake = Math.max(shake, 4 + e.v / 3);
    blip(160 + e.v * 34, 90 + e.v * 20, 0.16, '', 0.4); burst(e.x, e.y, 6, PAPER, 3 + e.v / 6);
  }
  if (e.t === 'pret' || e.t === 'prim') { // the rim sends it back: a crack runs in from the rim; the pitch is the speedometer
    padCrack(e.x, e.y, Math.atan2(H.y - e.y, H.x - e.x) + (Math.random() - 0.5) * 0.8, 30 + e.v * 2, rt, 4);
    blip(120 + e.v * 30, 60 + e.v * 16, 0.12, e.t === 'prim' ? 'sine' : '', 0.3); shake = Math.max(shake, 3);
  }
  if (e.t === 'pserve') blip(140, 70, 0.2, 'sine', 0.3);
  if (e.t === 'pkill') { // through: the rim breaks open
    for (let i = 0; i < 9; i++) padCrack(e.x, e.y, Math.atan2(H.y - e.y, H.x - e.x) + (i - 4) * 0.3, 120 + Math.random() * 160, rt, 8);
    shake = 30; hitstop = 18; flash = Math.max(flash, 10); SFX.impact(); burst(e.x, e.y, 40, PAPER, 8);
  }
}
// the crimson cracks, in the page transform (after the ice): a soft crimson bloom under a thin ink line
function drawPadmaPage(off, k) {
  if (!s.padma && !padCracks.length) return;
  ctx.save(); ctx.translate(0, off); ctx.scale(1, k); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const H = arena().hub, R = arena().ringR;
  if (s.padma && art3Ok('padma')) { // the ground (3.13): its plain ice disc is the field, the frozen dead round it are where the skulls stand
    const G = A3.judge.padma, q = R / G.ice; ctx.drawImage(ART3.padma, H.x - G.c[0] * q, H.y - G.c[1] * q, G.size[0] * q, G.size[1] * q);
    ctx.beginPath(); ctx.rect(-900, -900, 2760, 2600); ctx.arc(H.x, H.y, R + 8, 0, 7); ctx.fillStyle = 'rgba(42,43,51,0.25)'; ctx.fill('evenodd');
    ctx.beginPath(); ctx.arc(H.x, H.y, R, 0, 7); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
  } else if (s.padma) { // the rim the skulls ride: the walls beyond it go dark, so the field is the disc
    ctx.beginPath(); ctx.rect(-900, -900, 2760, 2600); ctx.arc(H.x, H.y, R, 0, 7); ctx.fillStyle = 'rgba(42,43,51,0.55)'; ctx.fill('evenodd');
    ctx.beginPath(); ctx.arc(H.x, H.y, R, 0, 7); ctx.strokeStyle = INK; ctx.lineWidth = 9; ctx.stroke();
    ctx.beginPath(); ctx.arc(H.x, H.y, R - 7, 0, 7); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
  }
  for (const pts of padCracks) {
    ctx.beginPath(); let started = false, tip = null;
    for (let i = 0; i < pts.length; i++) {
      const [x, y, at] = pts[i]; if (rt < at) { if (i) { const [x0, y0, a0] = pts[i - 1], f = (rt - a0) / (at - a0); tip = [x0 + (x - x0) * f, y0 + (y - y0) * f]; } break; }
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    if (!started) continue; if (tip) ctx.lineTo(tip[0], tip[1]);
    const age = Math.min(1, (rt - pts[0][2]) / 40); // the bloom opens as it ages
    ctx.globalAlpha = 0.35 + 0.25 * age; ctx.strokeStyle = CRIMSON; ctx.lineWidth = 3 + 5 * age; ctx.stroke();
    ctx.globalAlpha = 1; ctx.strokeStyle = '#5a0f1c'; ctx.lineWidth = 1.4; ctx.stroke();
  }
  ctx.restore();
}
// one skull mask standing on the rim, facing in. split: 0 whole .. 1 burst open into four petals
function drawPadmaSkull(kind, sx, sy, face, crack, split) {
  const ram = kind === 'ram', w = 30, hh = 34, cy = sy - 34;
  ctx.save(); ctx.translate(sx, sy); ctx.scale(1.5, 1.5); ctx.translate(0, cy - sy); if (face < 0) ctx.scale(-1, 1); // big enough to read with the whole ring in view
  ctx.globalAlpha = 0.3; ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(0, 34, 26, 8, 0, 0, 7); ctx.fill(); ctx.globalAlpha = 1; // it stands on the ice
  const petal = (qx, qy, f) => { ctx.save(); ctx.translate(qx * split * 12, qy * split * 12); ctx.rotate(qx * qy * split * 0.5); f(); ctx.restore(); };
  for (const [qx, qy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) petal(qx, qy, () => {
    ctx.save(); ctx.beginPath(); ctx.rect(qx < 0 ? -60 : 0, qy < 0 ? -60 : 0, 60, 60); ctx.clip();
    const sp = ram ? 'vise_ram_front' : 'vise_ox_front';
    if (art3Ok(sp)) { const im = ART3[sp], w = 70, h = w * im.naturalHeight / im.naturalWidth; // the mask and its slab (the run's front view), a paper rim off the ice
      rim2(im, 0, 0, im.naturalWidth, im.naturalHeight, -w / 2, -h / 2 + 4, w, h, 1.2); ctx.drawImage(im, -w / 2, -h / 2 + 4, w, h);
    } else {
    if (ram) { // the ram: bone-white, round, horns curled tight at the sides
      for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * 24, -10, 13, 0, 7); inked(PADMA_ART.bone, 1.4); ctx.beginPath(); ctx.arc(sd * 24, -10, 6, 0, 7); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke(); }
      ctx.beginPath(); ctx.ellipse(0, 0, w / 2 + 2, hh / 2, 0, 0, 7); inked(PADMA_ART.bone, 1.6);
      ctx.beginPath(); ctx.moveTo(-9, 10); ctx.lineTo(9, 10); ctx.lineTo(6, 22); ctx.lineTo(-6, 22); ctx.closePath(); inked(PADMA_ART.bone, 1.4); // the muzzle
    } else { // the ox: steel plates, a bright crescent of bone horn
      ctx.beginPath(); ctx.moveTo(-34, -22); ctx.quadraticCurveTo(-30, -2, -12, -8); ctx.lineTo(12, -8); ctx.quadraticCurveTo(30, -2, 34, -22); ctx.quadraticCurveTo(28, 2, 0, 0); ctx.quadraticCurveTo(-28, 2, -34, -22); inked(PADMA_ART.bone, 1.4);
      ctx.beginPath(); ctx.moveTo(-16, -10); ctx.lineTo(16, -10); ctx.lineTo(12, 22); ctx.lineTo(-12, 22); ctx.closePath(); inked(PADMA_ART.ox, 1.6);
      ctx.strokeStyle = PAPER; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-15, -9); ctx.lineTo(15, -9); ctx.stroke(); // the plates' lit edge
    }
    ctx.fillStyle = INK; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sd * 7, -2, 4.5, 5.5, 0, 0, 7); ctx.fill(); }
    ctx.fillStyle = PADMA_ART.rust; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * 7, -1, 1.8, 0, 7); ctx.fill(); }
    }
    if (crack > 0) { ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.beginPath(); // cracks across the brow, more as the boulder speeds up
      for (let i = 0; i < Math.ceil(crack * 4); i++) { const x0 = -10 + i * 7; ctx.moveTo(x0, -16); ctx.lineTo(x0 + 3, -9); ctx.lineTo(x0 - 1, -3); } ctx.stroke(); }
    ctx.restore();
  });
  ctx.restore();
}
// the skulls and the boulder, as bodies sorted far to near with KITE (P maps the page to the screen)
function padmaBodies(boss, P) {
  const Q = s.padma, H = arena().hub, R = KB.PADMA.r, out = []; if (!Q) return out;
  const v = Q.ball ? Q.ball.v : 0, crack = Math.min(1, v / KB.PADMA.kill), split = boss.state === 'stagger' ? Math.min(1, (KB.DUEL.stagger - boss.t) / 20) : 0;
  for (const k of Q.sk) { const x = H.x + Math.cos(k.a) * (R + 14), y = H.y + Math.sin(k.a) * (R + 14);
    out.push({ y, draw: () => { const [sx, sy] = P(x, y); drawPadmaSkull(k.k, sx, sy, Math.cos(k.a) > 0 ? -1 : 1, crack, split); } }); }
  const b = Q.ball;
  if (b) out.push({ y: b.y, draw: () => {
    const [sx, sy] = P(b.x, b.y), [tx, ty] = P(b.x - b.vx * 1.6, b.y - b.vy * 1.6), r = KB.PADMA.ball, lift = LIFT;
    ctx.globalAlpha = 0.35; ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(sx, sy, r, r * 0.45, 0, 0, 7); ctx.fill(); ctx.globalAlpha = 1; // its shadow, where it really is
    const col = b.by === 'vise' ? GOLD : CYAN;
    ctx.strokeStyle = col; ctx.globalAlpha = 0.5; ctx.lineWidth = r; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(tx, ty - lift); ctx.lineTo(sx, sy - lift); ctx.stroke(); ctx.globalAlpha = 1; // the speed streak
    ctx.beginPath(); ctx.arc(sx, sy - lift, r + 4, 0, 7); ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke();
    if (art3Ok('vise_boulder')) { ctx.save(); ctx.translate(sx, sy - lift); ctx.rotate((b.x + b.y) / r * 0.5); boulder3Img(r / 1.1); ctx.restore(); }
    else { ctx.beginPath(); ctx.arc(sx, sy - lift, r, 0, 7); inked(PADMA_ART.stone, 1.3);
    ctx.fillStyle = PADMA_ART.bone; ctx.beginPath(); ctx.arc(sx - 2, sy - lift - 2, 3, 0, 7); ctx.fill(); }
  } });
  return out;
}
// the camera over the whole ring: the gaps between the skulls are what KITE aims at
function padmaCam(off, k) {
  // 1.8x the whole-ring fit, following KITE inside the ring's box (user, 2026-12-08, art judge: KITE was ~25 px, the ring a map)
  const H = arena().hub, R = KB.PADMA.r + 50, HUD = 90, z = 1.8 * Math.min(KB.W / (2 * R + 40), (KB.H - HUD) / (2 * R * k + 110));
  const p = s.players[0], hw = KB.W / 2 / z, hh = KB.H / 2 / z, top = HUD / z, cx = H.x, cy = off + H.y * k;
  const fit = (v, lo, hi) => lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v));
  const kx = p ? p.x + p.w / 2 : cx, ky = p ? off + (p.y + p.h) * k - 30 : cy;
  return { x: fit(kx, cx - R - 20 + hw, cx + R + 20 - hw), y: fit(ky, cy - R * k - 110 + hh - top, cy + R * k + 20 - hh), z }; // the skulls' heads stand up to 110 above the ring
}
