'use strict';
// Chapter 3's side-view art (docs/ch3/build-ch3.md M2; placeholder shapes until the art arrives): the Vise's two walls of
// packed dead, the ram and ox skulls riding them, the spit's open jaw and drop line, the horn's gold tell and the
// stamp's magenta floor zone; P3's sloped ledges, boulders (gold rim: parry; cyan: sent) and the pile (magenta rim:
// deadly). Reads sim state only.
const V3_IRON = '#24222b', V3_DEAD = '#3a3440', V3_BONE = '#d9d2c3';
// M10: the art (assets/out/arena3_*, vise_*, kite_back, built by assets/src/build_ch3.py; anchors in ARENA3_ART). Every
// signal colour (gold, magenta, cyan) stays drawn in code over it. Missing art falls back to the shapes below.
const A3 = window.ARENA3_ART || {}, ART3 = {};
for (const n of ['throat', 'road', 'landslide', 'crack', 'wall', 'floor', 'hall', 'vise_ram_side', 'vise_ox_side', 'vise_ram_front', 'vise_ox_front', 'kite_back', 'vise_fist', 'vise_fist_fly', 'vise_fist_open', 'vise_boulder', 'vise_boulder_split', 'vise_block']) {
  if (!n.startsWith('vise_') && n !== 'kite_back' && !A3[n]) continue;
  const i = new Image(); i.src = asset('assets/out/' + (n.startsWith('vise_') || n === 'kite_back' ? n : 'arena3_' + n) + '.webp'); ART3[n] = i;
}
const art3Ok = n => ART3[n] && ART3[n].complete && ART3[n].naturalWidth > 0;
// the art judge's set (2026-12-08, prompts 3.9-3.13): run3_* (the run's obstacles, edges, road tile), prop3_* (ledges, ramp,
// pillar, crusher faces), padma (Padma's ground). Built by build_ch3.py judge_set(); sizes in ARENA3_ART.judge.
for (const n of Object.keys(A3.judge || {})) { const i = new Image(); i.src = asset('assets/out/' + (n === 'padma' ? 'arena3_padma' : n) + '.webp'); ART3[n] = i; }
function slice3h(im, x, y, w, h, cap) { // a beam made w long, never stretched (user): its banded ends, the middle repeated at its own shape
  const iw = im.naturalWidth, ih = im.naturalHeight, k = h / ih, c = iw * cap, cw = c * k, mw = (iw - 2 * c) * k;
  if (w <= iw * k) { ctx.save(); ctx.beginPath(); ctx.rect(x, y, w / 2, h); ctx.clip(); ctx.drawImage(im, x, y, iw * k, h); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.rect(x + w / 2, y, w / 2, h); ctx.clip(); ctx.drawImage(im, x + w - iw * k, y, iw * k, h); ctx.restore(); return; }
  ctx.save(); ctx.beginPath(); ctx.rect(x + cw - 0.5, y, w - 2 * cw + 1, h); ctx.clip();
  for (let u = x + cw; u < x + w - cw; u += mw - 0.5) ctx.drawImage(im, c, 0, iw - 2 * c, ih, u, y, mw, h);
  ctx.restore();
  ctx.drawImage(im, 0, 0, c, ih, x, y, cw, h); ctx.drawImage(im, iw - c, 0, c, ih, x + w - cw, y, cw, h);
}
// the Fist and the boulders (3.5): the closed fist's sprite is 96 px wide, the boulder 128 across; draw them at world size
const FIST3_W = 34 / 96; // world px per sprite px for the gauntlet (knuckles to the right)
function boulder3Img(r) { const im = ART3.vise_boulder, d = r * 2.3; ctx.drawImage(im, -d / 2, -d / 2 * im.naturalHeight / im.naturalWidth, d, d * im.naturalHeight / im.naturalWidth); }
let split3 = []; // boulders breaking: the split sprite's halves fly apart (react pushes them)
function boulderSplit3(x, y) { if (art3Ok('vise_boulder_split')) split3.push({ x, y, at: rt, a: Math.random() * 0.6 - 0.3 }); }
function drawSplits3() {
  split3 = split3.filter(q => rt - q.at < 26); const im = ART3.vise_boulder_split; if (!split3.length) return;
  const r = KB.VISE.boulder.r, w = r * 2.7, h = w * im.naturalHeight / im.naturalWidth, iw = im.naturalWidth, ih = im.naturalHeight;
  for (const q of split3) { const t = rt - q.at, d = t * 1.6, fall = t * t * 0.06; ctx.save(); ctx.globalAlpha = Math.min(1, (26 - t) / 10);
    for (const sd of [-1, 1]) { ctx.save(); ctx.translate(q.x + sd * d, q.y + fall - t * 0.8); ctx.rotate(q.a + sd * t * 0.05);
      const sx = sd < 0 ? 0 : iw / 2; ctx.drawImage(im, sx, 0, iw / 2, ih, sd < 0 ? -w / 2 : 0, -h / 2, w / 2, h); ctx.restore(); }
    ctx.restore(); }
}
const WALL3 = 0.85; // the wall strip's world px per texture px (a strap every ~230 px; smaller read as a fence)
function wallFill3(x0, y0, w, h, ax, ay, dark = 0.4) { // the packed-dead wall strip, tiled from an anchor that moves with its face
  if (!art3Ok('wall')) return false;
  const im = ART3.wall, tw = im.naturalWidth * WALL3, th = im.naturalHeight * WALL3;
  ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip();
  const i0 = Math.floor((x0 - ax) / tw), j0 = Math.floor((y0 - ay) / th);
  for (let i = i0; ax + i * tw < x0 + w; i++) { const sh = (i & 1) * th * 0.25; // columns staggered a quarter (the tile has a strap at its middle too): no grid
    for (let j = j0 - 1; ay + sh + j * th < y0 + h; j++) ctx.drawImage(im, ax + i * tw, ay + sh + j * th, tw + 0.5, th + 0.5); }
  ctx.fillStyle = `rgba(10,9,14,${dark})`; ctx.fillRect(x0, y0, w, h);
  ctx.restore(); return true;
}
function drawBackdrop3() { // the Throat behind the Vise's rooms (its slot centred on the room); the hallway: its own art, else dark
  ctx.fillStyle = '#121117'; ctx.fillRect(-400, -1400, KB.W + 800, KB.H + 1800);
  const V = s.vise;
  if (V && art3Ok('throat')) {
    const T = A3.throat, k = 340 / (T.slot[1] - T.slot[0]), w = T.size[0] * k, h = T.size[1] * k, cx = (V.l + V.r) / 2;
    const x = cx - (T.slot[0] + T.slot[1]) / 2 * k, y = KB.FLOOR_Y + 40 - h;
    ctx.drawImage(ART3.throat, x, y, w, h);
    if (y > -1400) ctx.drawImage(ART3.throat, x, y - h + 1, w, h); // it goes on up
    ctx.fillStyle = 'rgba(12,11,16,0.4)'; ctx.fillRect(-400, -1400, KB.W * 4, KB.H + 1800); // dimmed: the fighters are the brightest things
  } else if (!V && art3Ok('hall')) {
    const H = A3.hall, k = (KB.FLOOR_Y - arena().hall.ceil) / (H.floor - H.ceil), w = H.size[0] * k, h = H.size[1] * k; // its ceiling and walk line on the room's
    ctx.drawImage(ART3.hall, -250 + cam.x * 0.85, KB.FLOOR_Y - H.floor * k, w, h); // far back: it slides 0.15 of the camera (covers the screen from the start to the far end)
    ctx.fillStyle = 'rgba(12,11,16,0.4)'; ctx.fillRect(-400, -1400, KB.W * 4, KB.H + 1800);
    if (typeof drawHallBack3 === 'function') drawHallBack3(); // the pillars walling off the left end (entry3.js)
  } else if (!V) { const H = arena().hall; if (H) wallFill3(-400, H.ceil - 40, arena().width + 800, KB.FLOOR_Y - H.ceil + 80, (cam.x - KB.W / 2) * 0.6, H.ceil, 0.72); } // until its art comes (prompts-done 3.6): the strata, far back and dim
}
function drawFloor3(p) { // the floor of packed dead, an iron band along it; the bone line is where you stand
  if (!art3Ok('floor')) return false;
  const im = ART3.floor, h = p.h + 14, w = im.naturalWidth * h / im.naturalHeight;
  ctx.save(); ctx.beginPath(); ctx.rect(p.x, p.y - 6, p.w, h); ctx.clip();
  for (let x = p.x - ((p.x % w) + w) % w; x < p.x + p.w; x += w - 1) ctx.drawImage(im, x, p.y - 6, w, h);
  ctx.fillStyle = 'rgba(16,14,20,0.45)'; ctx.fillRect(p.x, p.y - 6, p.w, h);
  ctx.restore();
  const en = s.vise ? 'floor3_edge_iron' : 'floor3_edge'; // 3.16: the bone edge where KITE stands, repeated end to end at its own shape (its ends are bone knuckles)
  if (art3Ok(en)) { const ei = ART3[en], eh = 20, ew = eh * ei.naturalWidth / ei.naturalHeight; ctx.save(); ctx.beginPath(); ctx.rect(p.x, p.y - 8, p.w, eh + 8); ctx.clip();
    for (let x = p.x - ((p.x % ew) + ew) % ew; x < p.x + p.w; x += ew - 2) ctx.drawImage(ei, x, p.y - 4, ew, eh); ctx.restore(); }
  else { ctx.save(); ctx.fillStyle = V3_BONE; ctx.globalAlpha = 0.6; ctx.fillRect(p.x, p.y, p.w, 2); ctx.restore(); }
  return true;
}
function drawVise(e, pulse) {
  const V = s.vise; if (!V || s.view !== 'side') return true; // true: drawn (no stand-in box)
  const A = V.at.cur;
  slamWatch3(); slamStep3(); // the walls slam in as the room starts (phase3.js)
  for (const sd of [-1, 1]) drawViseWall(sd, (sd < 0 ? V.l : V.r) + slamOff3(sd));
  if (A && A.atk === 'stamp') drawStampZone(A, s.skulls[A.k]);
  if (V.sp.sk) { // the spit's drop line: where it will fall
    const x = V.l + (V.r - V.l) * (1 + 2 * V.sp.sk.col) / 6, k = V.sp.sk.t <= KB.VISE.tell - KB.VISE.slide ? 1 : 0.4;
    ctx.save(); ctx.globalAlpha = 0.25 * k; ctx.strokeStyle = PAPER; ctx.setLineDash([6, 8]); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, KB.VISE.top + KB.VISE.skull); ctx.lineTo(x, KB.FLOOR_Y); ctx.stroke(); ctx.restore();
  }
  if (s.pile) drawPile3();
  for (const k of s.skulls) drawViseSkull(k, A && A.atk === 'horn' && s.skulls[A.k] === k ? A : null, e);
  if (s.boulders) for (const q of s.boulders) drawBoulder3(q);
  drawSplits3();
  return true;
}
function drawViseWall(sd, face) { // a mountain of packed dead from the face outward
  const far = face + sd * 900, x0 = Math.min(face, far), w = Math.abs(far - face);
  if (wallFill3(x0, -1400, w, KB.FLOOR_Y + 1440, face, KB.FLOOR_Y, 0.6)) {
    const g = ctx.createLinearGradient(face, 0, face + sd * 24, 0); g.addColorStop(0, 'rgba(0,0,0,0.6)'); g.addColorStop(1, 'rgba(0,0,0,0)'); // the face's edge in shadow
    ctx.fillStyle = g; ctx.fillRect(Math.min(face, face + sd * 24), -1400, 24, KB.FLOOR_Y + 1440);
    ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(face, -1400); ctx.lineTo(face, KB.FLOOR_Y + 40); ctx.stroke(); return;
  }
  ctx.beginPath(); ctx.rect(x0, -400, w, KB.FLOOR_Y + 440); ctx.fillStyle = V3_IRON; ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.rect(x0, -400, w, KB.FLOOR_Y + 440); ctx.clip(); // bodies packed into the face, fixed pattern, moving with it
  ctx.fillStyle = V3_DEAD; ctx.strokeStyle = INK; ctx.lineWidth = 2;
  for (let i = 0; i < 70; i++) { const u = (i * 37) % 11, v = (i * 53) % 23, x = face + sd * (8 + u * 26 + (v % 2) * 13), y = -60 + v * 26;
    ctx.beginPath(); ctx.ellipse(x, y, 13, 9, (i % 5) * 0.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(face, -400); ctx.lineTo(face, KB.FLOOR_Y + 40); ctx.stroke();
}
function drawViseSkull(k, horn, e) {
  const S = KB.VISE.skull, x = k.x + S / 2 + slamOff3(k.side), y = k.y + S / 2, r = S * 0.42, stag = e.state === 'stagger'; // riding its wall in
  ctx.save(); ctx.translate(x, y);
  if (horn && horn.t <= KB.VISE.horn.tele) { // the horn's tell: a gold tint (35% at most) and rim
    const c = Math.min(1, horn.t / KB.VISE.horn.tele); ctx.beginPath(); ctx.arc(0, 0, r * 1.5, 0, Math.PI * 2);
    ctx.globalAlpha = 0.35 * c; ctx.fillStyle = GOLD; ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = GOLD; ctx.lineWidth = 2 + 2 * c; ctx.stroke();
  }
  const sp = k.side < 0 ? 'vise_ram_side' : 'vise_ox_side';
  if (art3Ok(sp)) { // the mask and its slab of wall; the ram faces right off the left wall, the ox left off the right
    const im = ART3[sp], h = S * 1.55, w = h * im.naturalWidth / im.naturalHeight, x0 = k.side < 0 ? S * 0.62 - w : -S * 0.62;
    if (k.side > 0) { ctx.beginPath(); ctx.ellipse(-S * 0.05, 0, S * 0.7, S * 0.72, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(6,5,9,0.85)'; ctx.fill(); } // the ox's dark recess
    if (k.jaw) ctx.rotate(-k.side * 0.14); // the spit's tell: the head rears back, mouth up
    rim2(im, 0, 0, im.naturalWidth, im.naturalHeight, x0, -h / 2, w, h, k.side > 0 ? 2 : 1.4); // a paper rim: the ox would sink into its wall
    ctx.drawImage(im, x0, -h / 2, w, h);
    if (k.jaw) { ctx.beginPath(); ctx.ellipse(-k.side * -S * 0.3, S * 0.42, S * 0.2, S * 0.08, 0, 0, Math.PI * 2); ctx.fillStyle = INK; ctx.fill(); } // the open jaw
    if (stag) { ctx.globalAlpha = 0.6; ctx.strokeStyle = CRIMSON; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-r * 0.5, -r); ctx.lineTo(r * 0.1, r * 0.2); ctx.stroke(); ctx.globalAlpha = 1; }
    ctx.restore(); return;
  }
  ctx.beginPath(); ctx.ellipse(0, -4, r, r * 1.05, 0, 0, Math.PI * 2); inked(V3_BONE, 2.5);
  ctx.beginPath(); // horns: the ram's curl, the ox's spread
  if (k.side < 0) { ctx.arc(-r * 0.95, -r * 0.45, r * 0.5, 0, Math.PI * 2); ctx.moveTo(r * 1.45, -r * 0.45); ctx.arc(r * 0.95, -r * 0.45, r * 0.5, 0, Math.PI * 2); }
  else { ctx.moveTo(-r * 0.6, -r * 0.6); ctx.quadraticCurveTo(-r * 1.8, -r * 0.9, -r * 1.6, -r * 1.8); ctx.lineTo(-r * 1.3, -r * 0.7); ctx.moveTo(r * 0.6, -r * 0.6); ctx.quadraticCurveTo(r * 1.8, -r * 0.9, r * 1.6, -r * 1.8); ctx.lineTo(r * 1.3, -r * 0.7); }
  inked(V3_BONE, 2.5);
  ctx.fillStyle = INK; for (const ex of [-0.38, 0.38]) { ctx.beginPath(); ctx.ellipse(ex * r, -r * 0.15, r * 0.2, r * 0.26, 0, 0, Math.PI * 2); ctx.fill(); }
  const jaw = k.jaw ? 14 : 0; // the spit's tell: the jaw drops open
  if (jaw) { ctx.beginPath(); ctx.ellipse(0, r * 0.75, r * 0.45, r * 0.3, 0, 0, Math.PI * 2); ctx.fillStyle = INK; ctx.fill(); }
  ctx.beginPath(); ctx.rect(-r * 0.55, r * 0.55 + jaw, r * 1.1, r * 0.35); inked(V3_BONE, 2);
  if (stag) { ctx.globalAlpha = 0.6; ctx.strokeStyle = CRIMSON; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-r * 0.5, -r); ctx.lineTo(r * 0.1, r * 0.2); ctx.stroke(); ctx.globalAlpha = 1; }
  ctx.restore();
}
function drawStampZone(A, k) { // magenta: the floor in front of the wall, firming up through the tell, solid while live
  const T = KB.VISE.stamp, z = k.side < 0 ? { x: s.vise.l, w: T.w } : { x: s.vise.r - T.w, w: T.w }, live = A.t > T.tele, c = live ? 1 : A.t / T.tele;
  ctx.save(); ctx.globalAlpha = 0.35 * c; ctx.fillStyle = DANGER; ctx.fillRect(z.x, KB.FLOOR_Y - 26, z.w, 26);
  ctx.globalAlpha = live ? 1 : 0.5 + 0.5 * c; ctx.strokeStyle = DANGER; ctx.lineWidth = live ? 4 : 2; ctx.strokeRect(z.x, KB.FLOOR_Y - 26, z.w, 26); ctx.restore();
}
function drawSlope3(p) { // a sloped ledge of packed bone: the top line is where you stand
  if (art3Ok('prop3_ramp')) { const L = Math.hypot(p.w, p.dy), h = Math.max(p.h + 14, 26); // the ramp sprite tilted onto the slope; its bone top on the line
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(p.dy, p.w)); if (art3Ok('prop3_ramp_long')) slice3h(ART3.prop3_ramp_long, -4, -h * 0.1, L + 8, h, 0.1); else slice3h(ART3.prop3_ramp, -4, -h * 0.1, L + 8, h, 0.16); ctx.restore(); return; }
  ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.w, p.y + p.dy); ctx.lineTo(p.x + p.w, p.y + p.dy + p.h); ctx.lineTo(p.x, p.y + p.h); ctx.closePath();
  ctx.fillStyle = V3_DEAD; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.w, p.y + p.dy); ctx.strokeStyle = V3_BONE; ctx.lineWidth = 2; ctx.stroke();
}
function drawBoulder3(q) { // gold rim while it rolls at you (parry it), cyan once sent
  const r = KB.VISE.boulder.r, fly = q.st === 'fly', col = fly ? CYAN : GOLD;
  if (fly) { ctx.save(); ctx.globalAlpha = 0.4; ctx.strokeStyle = CYAN; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(q.x - q.vx * 2, q.y - q.vy * 2); ctx.lineTo(q.x, q.y); ctx.stroke(); ctx.restore(); }
  if (art3Ok('vise_boulder')) { ctx.beginPath(); ctx.arc(q.x, q.y, r * 1.15 + 1, 0, Math.PI * 2); ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.stroke(); // its rim: what to do with it
    ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.x / r); boulder3Img(r); ctx.restore(); return; }
  ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.x / r);
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fillStyle = '#6b6258'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-r * 0.5, -r * 0.2); ctx.lineTo(r * 0.3, r * 0.4); ctx.moveTo(0, -r * 0.6); ctx.lineTo(r * 0.2, -r * 0.1); ctx.stroke();
  ctx.restore();
}
function drawPile3() { // missed boulders packed into blocks: magenta rim, deadly to touch
  for (let c = 0; c < s.pile.length; c++) for (let n = 0; n < s.pile[c]; n++) {
    const L = KB.VISE.boulder.layer, w = KB.VISE.boulder.colW, b = KB.pileBox(s, c), y = KB.FLOOR_Y - (n + 1) * L;
    if (art3Ok('vise_block')) { // its own shape, on the layer's floor, with a magenta rim that follows it (a square box read as code: art judge 2026-12-08)
      const im = ART3.vise_block, a = im.naturalWidth / im.naturalHeight, bw = Math.min(w - 2, (L - 2) * a), bh = bw / a, x = b.x + (w - bw) / 2, yy = y + L - 1 - bh, c = sil3(im, DANGER), o = 2.5;
      for (const [dx, dy] of [[o, 0], [-o, 0], [0, o], [0, -o], [o, o], [-o, -o], [o, -o], [-o, o]]) ctx.drawImage(c, x + dx, yy + dy, bw, bh);
      ctx.drawImage(im, x, yy, bw, bh); continue; }
    ctx.fillStyle = '#5a5249'; ctx.fillRect(b.x + 1, y + 1, w - 2, L - 2);
    ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(b.x + w * 0.35, y + L * 0.45, 9, 0, Math.PI * 2); ctx.arc(b.x + w * 0.7, y + L * 0.6, 8, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = DANGER; ctx.lineWidth = 2.5; ctx.strokeRect(b.x + 1, y + 1, w - 2, L - 2);
  }
}
const SIL3 = new Map(); // a sprite's shape filled with one colour (cached): the Fist's gold outline in flight
function sil3(im, col) { const key = im.src + col; let c = SIL3.get(key); if (!c) { c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext('2d'); g.drawImage(im, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, c.width, c.height); SIL3.set(key, c); } return c; }
function drawGauntlet3(x, y, a, sc = 1, pose = 'fist', rim = null) { // a floating gauntlet of dark gunmetal, knuckles forward (pose: fist, fist_fly, fist_open); rim: an outline colour
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.scale(sc, sc);
  const im = ART3['vise_' + pose]; if (art3Ok('vise_' + pose)) { if (Math.cos(a) < 0) ctx.scale(1, -1); // never upside down
    const w = im.naturalWidth * FIST3_W, h = im.naturalHeight * FIST3_W;
    if (rim) { const c = sil3(im, rim), o = 2.2 / sc; for (const [dx, dy] of [[o, 0], [-o, 0], [0, o], [0, -o], [o, o], [-o, -o], [o, -o], [-o, o]]) ctx.drawImage(c, 13 - w + dx, -h / 2 + dy, w, h); }
    ctx.drawImage(im, 13 - w, -h / 2, w, h); ctx.restore(); return; } // the knuckles at +13
  ctx.beginPath(); ctx.roundRect(-16, -8, 12, 16, 3); ctx.fillStyle = '#2b2e35'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke(); // the cuff
  ctx.beginPath(); ctx.roundRect(-5, -10, 16, 20, 5); ctx.fillStyle = '#3d424b'; ctx.fill(); ctx.stroke(); // the fist
  ctx.strokeStyle = '#6d7480'; ctx.lineWidth = 1.5; ctx.beginPath(); for (const v of [-5, 0, 5]) { ctx.moveTo(7, v); ctx.lineTo(11, v); } ctx.stroke(); // knuckle plates
  ctx.restore();
}
function drawFist3(p) { // held: it floats ahead of the shoulder; fired: a supersonic streak, then a faint ring while it can parry
  const F = p.fist, held = p.guns[p.cur] && p.guns[p.cur].id === 'fist';
  if (!F) { if (held && s.view === 'side') drawGauntlet3(p.x + p.w / 2 + Math.cos(p.aim) * 20, p.y + KB.SHOULDER + Math.sin(p.aim) * 20 + Math.sin(rt / 9) * 1.5, p.aim); return; }
  if (F.st === 'fly') { ctx.save(); ctx.strokeStyle = PAPER; ctx.lineCap = 'round';
    for (const [o, w, al] of [[0, 5, 0.5], [-5, 2, 0.35], [5, 2, 0.35]]) { const nx = -Math.sin(F.a) * o, ny = Math.cos(F.a) * o; ctx.globalAlpha = al; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(F.x + nx - Math.cos(F.a) * 60, F.y + ny - Math.sin(F.a) * 60); ctx.lineTo(F.x + nx - Math.cos(F.a) * 10, F.y + ny - Math.sin(F.a) * 10); ctx.stroke(); }
    ctx.restore(); }
  if (F.st === 'zone') { const u = F.t / KB.WEAPONS.fist.window; ctx.save(); ctx.globalAlpha = 0.25 + 0.4 * u; ctx.strokeStyle = PAPER; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(F.x, F.y, KB.WEAPONS.fist.zone / 2, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
  drawGauntlet3(F.x, F.y, F.st === 'back' ? Math.atan2(p.y + KB.SHOULDER - F.y, p.x + p.w / 2 - F.x) + Math.PI : F.a, 1.15, F.st === 'fly' ? 'fist_fly' : F.st === 'zone' ? 'fist_open' : 'fist', F.st === 'fly' ? GOLD : null); // gold as it flies out (user)
}

// --- M6, the hallway (placeholder shapes until the art arrives): the low ceiling, the stone pillar, the far end that
// splits open into the Throat, the crusher's two faces, the four new mobs and the Fist as a pickup. Rock never wears a
// signal colour; the crusher's faces get a magenta rim and tint only while they close (no parry: move).
const V3_ROCK = '#2e2b33', V3_STONE = '#4a4550', V3_METAL = '#3d424b';
let hallOpenAt = -999; // rt when the far end split (react)
function drawHall3() {
  const H = arena().hall; if (!H || s.view !== 'side' || s.vise) return;
  if (!wallFill3(-40, H.ceil - 600, H.end + 40, 600, 0, H.ceil, 0.6)) { // the ceiling: packed rock and dead
    ctx.fillStyle = V3_ROCK; ctx.fillRect(-40, H.ceil - 600, H.end + 40, 600);
    ctx.fillStyle = V3_DEAD; ctx.strokeStyle = INK; ctx.lineWidth = 2;
    for (let x = 10; x < H.end; x += 64) { ctx.beginPath(); ctx.ellipse(x + (x * 7) % 23, H.ceil - 10, 13, 7, (x % 5) * 0.4, 0, 7); ctx.fill(); ctx.stroke(); }
  }
  ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-40, H.ceil); ctx.lineTo(H.end, H.ceil); ctx.stroke();
  // the far end: shut, a face of packed dead over the Throat; open, its halves part up and down
  const u = s.hallOpen ? Math.min(1, (rt - hallOpenAt) / 45) : 0, mid = (H.ceil + KB.FLOOR_Y) / 2, g = u * u * 700, w = arena().width - H.end + 40;
  for (const [y0, y1] of [[-900, mid - g], [mid + g, KB.FLOOR_Y + 600]]) if (y1 > y0) {
    if (wallFill3(H.end, y0, w, y1 - y0, H.end, y0 < mid ? mid - g : mid + g, 0.35)) { ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(H.end, y0); ctx.lineTo(H.end, y1); ctx.stroke(); continue; }
    ctx.fillStyle = V3_IRON; ctx.fillRect(H.end, y0, w, y1 - y0);
    ctx.save(); ctx.beginPath(); ctx.rect(H.end, y0, w, y1 - y0); ctx.clip(); ctx.fillStyle = V3_DEAD; ctx.strokeStyle = INK; ctx.lineWidth = 2;
    for (let i = 0; i < 160; i++) { const x = H.end + 10 + ((i * 37) % 17) * 22, y = -900 + ((i * 53) % 61) * 26; ctx.beginPath(); ctx.ellipse(x, y, 13, 9, (i % 5) * 0.6, 0, 7); ctx.fill(); ctx.stroke(); }
    ctx.restore(); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(H.end, y0); ctx.lineTo(H.end, y1); ctx.stroke();
  }
  if (s.crush) drawCrusher3(H);
}
function drawLedge3(p) { // chapter 3's ledges: a banded beam of packed dead, its bone top where you stand
  const long = art3Ok('prop3_ledge_long'), n = long ? 'prop3_ledge_long' : p.w > 130 ? 'prop3_ledge' : 'prop3_ledge_s'; if (!art3Ok(n)) return false; // 3.14: one long beam
  const h = Math.max(p.h + 12, 24); slice3h(ART3[n], p.x - 4, p.y - h * 0.08, p.w + 8, h, long ? 0.1 : 0.2); return true;
}
function drawPillar3(p) { // a stone pillar: you can stand on it, nothing passes it
  if (art3Ok('prop3_pillar')) { const im = ART3.prop3_pillar, iw = im.naturalWidth, ih = im.naturalHeight, w = p.w + 8, k = w / iw, top = ih * 0.1, bot = ih * 0.06, mid = ih - top - bot;
    ctx.save(); ctx.beginPath(); ctx.rect(p.x - 4, p.y - 4, w, p.h + 4); ctx.clip();
    ctx.drawImage(im, 0, 0, iw, top, p.x - 4, p.y - 4, w, top * k); // its cap, then the banded middle repeated down to the floor
    for (let y = p.y - 4 + top * k; y < p.y + p.h; y += mid * k - 1) ctx.drawImage(im, 0, top, iw, mid, p.x - 4, y, w, mid * k);
    ctx.restore(); return; }
  ctx.fillStyle = V3_STONE; ctx.fillRect(p.x, p.y, p.w, p.h); ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.strokeRect(p.x, p.y, p.w, p.h);
  ctx.strokeStyle = V3_BONE; ctx.globalAlpha = 0.35; ctx.lineWidth = 1.5; ctx.beginPath();
  for (let y = p.y + 14; y < p.y + p.h; y += 14) { ctx.moveTo(p.x + 2, y); ctx.lineTo(p.x + p.w - 2, y); } ctx.stroke(); ctx.globalAlpha = 1;
}
function crushClose(C, t) { // 0 open .. 1 shut
  const k = t % (C.open + C.close + C.shut + C.back);
  return k < C.open ? 0 : k < C.open + C.close ? (k - C.open) / C.close : k < C.open + C.close + C.shut ? 1 : 1 - (k - C.open - C.close - C.shut) / C.back;
}
function drawCrusher3(H) { // two rock faces, from the ceiling and the floor, meeting at mid height
  const C = H.crush, k = s.crush.t % (C.open + C.close + C.shut + C.back), c = crushClose(C, s.crush.t), mid = (H.ceil + KB.FLOOR_Y) / 2, tell = k >= C.open && k < C.open + C.close;
  const top = H.ceil + c * (mid - H.ceil), bot = KB.FLOOR_Y - c * (KB.FLOOR_Y - mid);
  for (const [y0, y1] of [[H.ceil - 30, top], [bot, KB.FLOOR_Y + 30]]) {
    const up = y0 < H.ceil, im = ART3[up ? 'prop3_crush_top' : 'prop3_crush_bot'];
    if (art3Ok(up ? 'prop3_crush_top' : 'prop3_crush_bot')) { // the block's flat face toward the gap; its banded body repeats back into the rock
      const iw = im.naturalWidth, ih = im.naturalHeight, w = C.w + 10, k = w / iw, fh = ih * 0.55 * k, x = C.x - 5;
      ctx.save(); ctx.beginPath(); ctx.rect(x, y0, w, y1 - y0); ctx.clip();
      if (up) { for (let y = y1 - ih * k; y > y0 - ih * k; y -= fh) ctx.drawImage(im, 0, ih * 0.3, iw, ih * 0.7, x, y, w, ih * 0.7 * k); ctx.drawImage(im, x, y1 - ih * k, w, ih * k); }
      else { for (let y = y0 + ih * k * 0.3; y < y1; y += fh) ctx.drawImage(im, 0, 0, iw, ih * 0.7, x, y, w, ih * 0.7 * k); ctx.drawImage(im, x, y0, w, ih * k); }
      ctx.restore();
    } else { ctx.fillStyle = V3_STONE; ctx.fillRect(C.x, y0, C.w, y1 - y0); }
    if (tell) { ctx.globalAlpha = 0.35 * (k - C.open) / C.close; ctx.fillStyle = DANGER; ctx.fillRect(C.x, y0, C.w, y1 - y0); ctx.globalAlpha = 1; }
    ctx.strokeStyle = tell || c >= 1 ? DANGER : INK; ctx.lineWidth = tell ? 3 : 2.5; ctx.strokeRect(C.x, y0, C.w, y1 - y0);
  }
  ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.setLineDash([5, 6]); ctx.beginPath(); // the slits they come from
  ctx.moveTo(C.x, H.ceil + 2); ctx.lineTo(C.x + C.w, H.ceil + 2); ctx.moveTo(C.x, KB.FLOOR_Y - 2); ctx.lineTo(C.x + C.w, KB.FLOOR_Y - 2); ctx.stroke(); ctx.setLineDash([]);
}
function drawMob3(e, pulse) { // true: drawn
  const T = e.type; if (T !== 'pitcher' && T !== 'slab' && T !== 'stamper' && T !== 'roller') return false;
  const spr = typeof MOB_IMG !== 'undefined' && MOB_IMG[T] && MOB_IMG[T].complete && MOB_IMG[T].naturalWidth > 0;
  if (spr && T !== 'roller') return false; // the sprite (art.js drawMob: rim, tells, ash death); the Roller spins, so it is drawn here
  const cx = e.x + e.w / 2, feet = e.y + e.h, P = s.players[0], face = T === 'pitcher' || T === 'roller' ? (P.x + P.w / 2 < cx ? -1 : 1) : e.face;
  ctx.save();
  if (T === 'roller') { // gold rim while it rolls at you (parry it), cyan once sent, magenta once it stops (deadly to touch)
    const r = KB.ROLLER.r, col = e.st === 'fly' ? CYAN : e.st === 'block' ? DANGER : GOLD, c = { x: cx, y: e.y + e.h / 2 };
    if (e.st === 'fly') { ctx.globalAlpha = 0.4; ctx.strokeStyle = CYAN; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(c.x - e.vx * 2, c.y - e.vy * 2); ctx.lineTo(c.x, c.y); ctx.stroke(); ctx.globalAlpha = 1; }
    ctx.translate(c.x, c.y); ctx.rotate(e.st === 'block' ? 0 : e.x / r);
    if (spr) { // the sprite, round, its rim in the signal colour on top
      const im = MOB_IMG.roller, d = r * 2.15, dh = d * im.naturalHeight / im.naturalWidth; rim2(im, 0, 0, im.naturalWidth, im.naturalHeight, -d / 2, -dh / 2, d, dh, 1.6); ctx.drawImage(im, -d / 2, -dh / 2, d, dh); // its own shape (user: never stretch)
      ctx.beginPath(); ctx.arc(0, 0, r + 1, 0, Math.PI * 2); ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.stroke(); ctx.restore(); return true;
    }
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fillStyle = '#6b6258'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(-4, -3, 4, 0, 7); ctx.moveTo(9, -3); ctx.arc(5, -3, 4, 0, 7); ctx.moveTo(-6, 7); ctx.lineTo(6, 7); ctx.stroke(); // a skull packed into it
  } else if (T === 'slab') { // a block of packed dead, an iron plate on the side it faces
    ctx.translate(cx, feet); ctx.scale(face, 1); const w = e.w, h = e.h, push = e.kb > 0 ? -3 : 0;
    ctx.beginPath(); ctx.roundRect(-w / 2, -h, w, h, 6); inked(V3_DEAD, 1.5);
    ctx.fillStyle = INK; for (const [x, y] of [[-14, -34], [-2, -22], [-18, -14], [6, -38]]) { ctx.beginPath(); ctx.ellipse(x, y, 5, 3.5, 0.3, 0, 7); ctx.fill(); }
    ctx.beginPath(); ctx.roundRect(w / 2 - 12 + push, -h - 4, 14, h + 2, 3); inked(V3_METAL, 1.5);
    ctx.fillStyle = '#6d7480'; for (const y of [-h + 6, -h / 2, -8]) { ctx.beginPath(); ctx.arc(w / 2 - 5 + push, y, 2, 0, 7); ctx.fill(); }
    ctx.fillStyle = CRIMSON; ctx.fillRect(w / 2 - 22, -h + 12, 5, 4); // its eye, behind the plate
  } else { // the Pitcher (a ram skull) and the Stamper (an ox skull, a duelist)
    const ox = T === 'stamper', bw = ox ? 30 : 20, bh = ox ? 26 : 18, sk = ox ? 13 : 10;
    const tele = ox && e.state === 'tele' ? (e.atk === 'sweep' ? DANGER : GOLD) : null, throwing = !ox && e.cd < 18;
    ctx.translate(cx, feet); ctx.scale(face, 1);
    if (ox && e.state === 'act' && e.atk === 'sweep') ctx.translate(0, 6);
    ctx.beginPath(); ctx.moveTo(-bw / 2, 0); ctx.lineTo(-bw / 2 + 3, -bh); ctx.lineTo(bw / 2 - 3, -bh); ctx.lineTo(bw / 2, 0); ctx.closePath(); inked(V3_DEAD, 1.5); // a robe of dead
    if (!ox) { ctx.beginPath(); ctx.moveTo(2, -bh + 4); ctx.lineTo(throwing ? -4 : 10, throwing ? -bh - 16 : -bh + 12); ctx.strokeStyle = V3_BONE; ctx.lineWidth = 3; ctx.stroke(); } // the throwing arm
    const hy = -bh - sk + 2; ctx.beginPath(); ctx.ellipse(2, hy, sk, sk * 1.05, 0, 0, Math.PI * 2); inked(V3_BONE, 1.5);
    ctx.beginPath();
    if (!ox) ctx.arc(-sk * 0.9, hy - 2, sk * 0.5, 0, Math.PI * 2); // the ram's curl
    else { ctx.moveTo(-sk * 0.4, hy - sk * 0.6); ctx.quadraticCurveTo(-sk * 1.8, hy - sk * 0.8, -sk * 1.6, hy - sk * 1.8); ctx.lineTo(-sk * 1.2, hy - sk * 0.6);
      ctx.moveTo(sk * 0.8, hy - sk * 0.6); ctx.quadraticCurveTo(sk * 2.6, hy - sk * 0.8, sk * 2.4, hy - sk * 1.8); ctx.lineTo(sk * 1.6, hy - sk * 0.6); }
    inked(V3_BONE, 1.5);
    ctx.fillStyle = INK; for (const ex of [-0.1, 0.6]) { ctx.beginPath(); ctx.ellipse(ex * sk + 2, hy - 1, sk * 0.2, sk * 0.26, 0, 0, 7); ctx.fill(); }
    if (tele && pulse) { ctx.globalAlpha = 0.35; ctx.beginPath(); ctx.ellipse(2, -bh / 2 - sk, bw * 0.8, bh / 2 + sk + 4, 0, 0, 7); ctx.fillStyle = tele; ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = tele; ctx.lineWidth = 2.5; ctx.stroke(); }
    if (ox && e.state === 'stagger') { ctx.strokeStyle = CRIMSON; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-sk * 0.3, hy - sk); ctx.lineTo(sk * 0.4, hy + sk * 0.3); ctx.stroke(); }
  }
  ctx.restore();
  return true;
}
function drawPickup3(k) { // the Fist as loot: the floating gauntlet in a crimson beam
  const cx = k.x + k.w / 2, feet = k.y + k.h, bob = k.ground ? Math.sin((rt + k.x * 3) / 14) * 2.5 - 10 : -6;
  ctx.save(); if (k.life < 180 && (k.life >> 3) % 2) ctx.globalAlpha = 0.3;
  if (k.ground) { const g = ctx.createLinearGradient(0, feet, 0, feet - 74); g.addColorStop(0, CRIMSON + '99'); g.addColorStop(1, CRIMSON + '00');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(cx - 13, feet); ctx.lineTo(cx - 8, feet - 74); ctx.lineTo(cx + 8, feet - 74); ctx.lineTo(cx + 13, feet); ctx.fill(); }
  ctx.restore(); drawGauntlet3(cx, feet + bob, -Math.PI / 2, 1.1);
}
