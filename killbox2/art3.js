'use strict';
// Chapter 3's side-view art (docs/build-ch3.md M2; placeholder shapes until the art arrives): the Vise's two walls of
// packed dead, the ram and ox skulls riding them, the spit's open jaw and drop line, the horn's gold tell and the
// stamp's magenta floor zone; P3's sloped ledges, boulders (gold rim: parry; cyan: sent) and the pile (magenta rim:
// deadly). Reads sim state only.
const V3_IRON = '#24222b', V3_DEAD = '#3a3440', V3_BONE = '#d9d2c3';
function drawVise(e, pulse) {
  const V = s.vise; if (!V || s.view !== 'side') return true; // true: drawn (no stand-in box)
  const A = V.at.cur;
  for (const sd of [-1, 1]) drawViseWall(sd, sd < 0 ? V.l : V.r);
  if (A && A.atk === 'stamp') drawStampZone(A, s.skulls[A.k]);
  if (V.sp.sk) { // the spit's drop line: where it will fall
    const x = V.l + (V.r - V.l) * (1 + 2 * V.sp.sk.col) / 6, k = V.sp.sk.t <= KB.VISE.tell - KB.VISE.slide ? 1 : 0.4;
    ctx.save(); ctx.globalAlpha = 0.25 * k; ctx.strokeStyle = PAPER; ctx.setLineDash([6, 8]); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, KB.VISE.top + KB.VISE.skull); ctx.lineTo(x, KB.FLOOR_Y); ctx.stroke(); ctx.restore();
  }
  if (s.pile) drawPile3();
  for (const k of s.skulls) drawViseSkull(k, A && A.atk === 'horn' && s.skulls[A.k] === k ? A : null, e);
  if (s.boulders) for (const q of s.boulders) drawBoulder3(q);
  return true;
}
function drawViseWall(sd, face) { // a mountain of packed dead from the face outward
  const far = face + sd * 900, x0 = Math.min(face, far), w = Math.abs(far - face);
  ctx.beginPath(); ctx.rect(x0, -400, w, KB.FLOOR_Y + 440); ctx.fillStyle = V3_IRON; ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.rect(x0, -400, w, KB.FLOOR_Y + 440); ctx.clip(); // bodies packed into the face, fixed pattern, moving with it
  ctx.fillStyle = V3_DEAD; ctx.strokeStyle = INK; ctx.lineWidth = 2;
  for (let i = 0; i < 70; i++) { const u = (i * 37) % 11, v = (i * 53) % 23, x = face + sd * (8 + u * 26 + (v % 2) * 13), y = -60 + v * 26;
    ctx.beginPath(); ctx.ellipse(x, y, 13, 9, (i % 5) * 0.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(face, -400); ctx.lineTo(face, KB.FLOOR_Y + 40); ctx.stroke();
}
function drawViseSkull(k, horn, e) {
  const S = KB.VISE.skull, x = k.x + S / 2, y = k.y + S / 2, r = S * 0.42, stag = e.state === 'stagger';
  ctx.save(); ctx.translate(x, y);
  if (horn && horn.t <= KB.VISE.horn.tele) { // the horn's tell: a gold tint (35% at most) and rim
    const c = Math.min(1, horn.t / KB.VISE.horn.tele); ctx.beginPath(); ctx.arc(0, 0, r * 1.5, 0, Math.PI * 2);
    ctx.globalAlpha = 0.35 * c; ctx.fillStyle = GOLD; ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = GOLD; ctx.lineWidth = 2 + 2 * c; ctx.stroke();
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
  ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.w, p.y + p.dy); ctx.lineTo(p.x + p.w, p.y + p.dy + p.h); ctx.lineTo(p.x, p.y + p.h); ctx.closePath();
  ctx.fillStyle = V3_DEAD; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.w, p.y + p.dy); ctx.strokeStyle = V3_BONE; ctx.lineWidth = 2; ctx.stroke();
}
function drawBoulder3(q) { // gold rim while it rolls at you (parry it), cyan once sent
  const r = KB.VISE.boulder.r, fly = q.st === 'fly', col = fly ? CYAN : GOLD;
  if (fly) { ctx.save(); ctx.globalAlpha = 0.4; ctx.strokeStyle = CYAN; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(q.x - q.vx * 2, q.y - q.vy * 2); ctx.lineTo(q.x, q.y); ctx.stroke(); ctx.restore(); }
  ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.x / r);
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fillStyle = '#6b6258'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-r * 0.5, -r * 0.2); ctx.lineTo(r * 0.3, r * 0.4); ctx.moveTo(0, -r * 0.6); ctx.lineTo(r * 0.2, -r * 0.1); ctx.stroke();
  ctx.restore();
}
function drawPile3() { // missed boulders packed into blocks: magenta rim, deadly to touch
  for (let c = 0; c < s.pile.length; c++) for (let n = 0; n < s.pile[c]; n++) {
    const L = KB.VISE.boulder.layer, w = KB.VISE.boulder.colW, b = KB.pileBox(s, c), y = KB.FLOOR_Y - (n + 1) * L;
    ctx.fillStyle = '#5a5249'; ctx.fillRect(b.x + 1, y + 1, w - 2, L - 2);
    ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(b.x + w * 0.35, y + L * 0.45, 9, 0, Math.PI * 2); ctx.arc(b.x + w * 0.7, y + L * 0.6, 8, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = DANGER; ctx.lineWidth = 2.5; ctx.strokeRect(b.x + 1, y + 1, w - 2, L - 2);
  }
}
function drawGauntlet3(x, y, a, sc = 1) { // a floating gauntlet of dark gunmetal, knuckles forward
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.scale(sc, sc);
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
  drawGauntlet3(F.x, F.y, F.st === 'back' ? Math.atan2(p.y + KB.SHOULDER - F.y, p.x + p.w / 2 - F.x) + Math.PI : F.a, 1.15);
}

// --- M6, the hallway (placeholder shapes until the art arrives): the low ceiling, the stone pillar, the far end that
// splits open into the Throat, the crusher's two faces, the four new mobs and the Fist as a pickup. Rock never wears a
// signal colour; the crusher's faces get a magenta rim and tint only while they close (no parry: move).
const V3_ROCK = '#2e2b33', V3_STONE = '#4a4550', V3_METAL = '#3d424b';
let hallOpenAt = -999; // rt when the far end split (react)
function drawHall3() {
  const H = arena().hall; if (!H || s.view !== 'side' || s.vise) return;
  ctx.fillStyle = V3_ROCK; ctx.fillRect(-40, H.ceil - 600, H.end + 40, 600); // the ceiling: packed rock and dead
  ctx.fillStyle = V3_DEAD; ctx.strokeStyle = INK; ctx.lineWidth = 2;
  for (let x = 10; x < H.end; x += 64) { ctx.beginPath(); ctx.ellipse(x + (x * 7) % 23, H.ceil - 10, 13, 7, (x % 5) * 0.4, 0, 7); ctx.fill(); ctx.stroke(); }
  ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-40, H.ceil); ctx.lineTo(H.end, H.ceil); ctx.stroke();
  // the far end: shut, a face of packed dead over the Throat; open, its halves part up and down
  const u = s.hallOpen ? Math.min(1, (rt - hallOpenAt) / 45) : 0, mid = (H.ceil + KB.FLOOR_Y) / 2, g = u * u * 700, w = arena().width - H.end + 40;
  for (const [y0, y1] of [[-900, mid - g], [mid + g, KB.FLOOR_Y + 600]]) if (y1 > y0) {
    ctx.fillStyle = V3_IRON; ctx.fillRect(H.end, y0, w, y1 - y0);
    ctx.save(); ctx.beginPath(); ctx.rect(H.end, y0, w, y1 - y0); ctx.clip(); ctx.fillStyle = V3_DEAD; ctx.strokeStyle = INK; ctx.lineWidth = 2;
    for (let i = 0; i < 160; i++) { const x = H.end + 10 + ((i * 37) % 17) * 22, y = -900 + ((i * 53) % 61) * 26; ctx.beginPath(); ctx.ellipse(x, y, 13, 9, (i % 5) * 0.6, 0, 7); ctx.fill(); ctx.stroke(); }
    ctx.restore(); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(H.end, y0); ctx.lineTo(H.end, y1); ctx.stroke();
  }
  if (s.crush) drawCrusher3(H);
}
function drawPillar3(p) { // a stone pillar: you can stand on it, nothing passes it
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
    ctx.fillStyle = V3_STONE; ctx.fillRect(C.x, y0, C.w, y1 - y0);
    if (tell) { ctx.globalAlpha = 0.35 * (k - C.open) / C.close; ctx.fillStyle = DANGER; ctx.fillRect(C.x, y0, C.w, y1 - y0); ctx.globalAlpha = 1; }
    ctx.strokeStyle = tell || c >= 1 ? DANGER : INK; ctx.lineWidth = tell ? 3 : 2.5; ctx.strokeRect(C.x, y0, C.w, y1 - y0);
  }
  ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.setLineDash([5, 6]); ctx.beginPath(); // the slits they come from
  ctx.moveTo(C.x, H.ceil + 2); ctx.lineTo(C.x + C.w, H.ceil + 2); ctx.moveTo(C.x, KB.FLOOR_Y - 2); ctx.lineTo(C.x + C.w, KB.FLOOR_Y - 2); ctx.stroke(); ctx.setLineDash([]);
}
function drawMob3(e, pulse) { // true: drawn
  const T = e.type; if (T !== 'pitcher' && T !== 'slab' && T !== 'stamper' && T !== 'roller') return false;
  const cx = e.x + e.w / 2, feet = e.y + e.h, P = s.players[0], face = T === 'pitcher' || T === 'roller' ? (P.x + P.w / 2 < cx ? -1 : 1) : e.face;
  ctx.save();
  if (T === 'roller') { // gold rim while it rolls at you (parry it), cyan once sent, magenta once it stops (deadly to touch)
    const r = KB.ROLLER.r, col = e.st === 'fly' ? CYAN : e.st === 'block' ? DANGER : GOLD, c = { x: cx, y: e.y + e.h / 2 };
    if (e.st === 'fly') { ctx.globalAlpha = 0.4; ctx.strokeStyle = CYAN; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(c.x - e.vx * 2, c.y - e.vy * 2); ctx.lineTo(c.x, c.y); ctx.stroke(); ctx.globalAlpha = 1; }
    ctx.translate(c.x, c.y); ctx.rotate(e.st === 'block' ? 0 : e.x / r);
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
