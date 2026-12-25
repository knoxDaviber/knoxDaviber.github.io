// The Surveyor's secret phase (M6, ch2/build-ch2.md; docs/ch2/boss2.md "5 Secret"): the arena freezes over (user, 2026-11-30: the story is
// the environment). Shards of ice push up everywhere as it freezes; every cut (a magenta guide's line, a beam) cracks the ice
// along its line and throws up more. On the kill they all shatter and the ice cracks out from where the Surveyor fell.
// Shards stand only off the walkways, so nothing looks like an obstacle that isn't one. White and grey only: blue would read
// as cyan ('sent back'). Renderer only: it reads the sim and never writes it.
const SECRET = { end: 230, freeze: 40, seed: 46, max: 240, speed: 40, shatter: 42, ice: '#e8ecf1', void: '#cfd5de', ink: '#a3a9b4', lit: '#f7f9fb', shade: '#8e97a4' };
let secretAt = -1, secretKill = -1, secretLives = 0, shards = [], cracks = [], secretFall = null;
const secretOn = () => secretAt >= 0;
function secretClear() { secretAt = secretKill = -1; shards = []; cracks = []; secretFall = null; }
const plane2 = () => arena().plane || { x1: KB.W, y1: KB.H };
const rnd2 = (a, b) => a + Math.random() * (b - a); // cosmetic only

function startSecret2(e) {
  secretAt = rt; secretKill = -1; secretLives = e.lives || 0; shards = []; cracks = []; secretFall = null;
  const B = plane2();
  for (let i = 0, n = 0; i < 400 && n < SECRET.seed; i++) { // the freeze: shards push up all over the ice as it spreads
    const x = rnd2(20, B.x1 - 20), y = rnd2(20, B.y1 - 20);
    if (addShard(x, y, rt + rnd2(4, SECRET.freeze + 20), rnd2(0.7, 1.15))) n++;
  }
  shake = Math.max(shake, 18); flash = Math.max(flash, 10);
}
function secretEvent(e) {
  if (e.t === 'secret') startSecret2(e);
  if (!secretOn()) return;
  const b = s.enemies.find(q => q.type === 'boss');
  if ((e.t === 'guide' || e.t === 'beam') && b && b.line) secretCut(b.line);
  if (e.t === 'die' && e.kind === 'boss') { secretKill = rt; secretFall = { x: e.x, y: e.y }; radialCracks(e.x, e.y); }
}
function addShard(x, y, born, size = 1) { // a cluster of 2-3 crystals from one base; false where it would stand on a walkway
  if (shards.length >= SECRET.max || KB.onWalk(KB.walkways(s), x, y)) return false;
  if (s.padma && Math.hypot(x - arena().hub.x, y - arena().hub.y) < arena().ringR + 30) return false; // Padma: the ring is all play, so shards stand only outside it
  const n = Math.random() < 0.6 ? 3 : 2, lean = rnd2(-0.25, 0.25);
  for (let j = 0; j < n; j++) { // the tallest in the middle, smaller ones leaning out to each side
    const side = j === 0 ? 0 : j === 1 ? -1 : 1, sz = size * (j ? rnd2(0.45, 0.7) : 1);
    const sh = { x: x + side * rnd2(4, 7) * size, y: y + side * 0.5, born: born + j * 2, h: rnd2(16, 38) * sz, w: rnd2(8, 14) * sz, lean: lean + side * rnd2(0.35, 0.6), glint: Math.random() * 150 | 0, base: !j };
    let i = shards.length; while (i > 0 && shards[i - 1].y > sh.y) i--; shards.splice(i, 0, sh); // far to near: nearer ones draw over
  }
  return true;
}
function jagged(x, y, a, len, born, step = 16, amp = 5) { // a crack that runs out along a line at SECRET.speed px a tick
  const pts = [], c = Math.cos(a), sn = Math.sin(a);
  for (let d = 0; d <= len; d += step) { const o = d && d < len ? rnd2(-amp, amp) : 0; pts.push([x + c * d - sn * o, y + sn * d + c * o, born + d / SECRET.speed]); }
  cracks.push(pts); return pts;
}
function secretCut(g) {
  const B = plane2(), c = Math.cos(g.a), sn = Math.sin(g.a);
  let len = g.len; // stop at the page edge
  for (let d = 0; d < len; d += 8) { const x = g.x + c * d, y = g.y + sn * d; if (x < 0 || y < 0 || x > B.x1 || y > B.y1) { len = d; break; } }
  jagged(g.x, g.y, g.a, len, rt);
  for (let d = 30; d < len; d += rnd2(60, 110)) jagged(g.x + c * d, g.y + sn * d, g.a + rnd2(0.6, 1.2) * (Math.random() < 0.5 ? -1 : 1), rnd2(18, 42), rt + d / SECRET.speed, 10, 3); // branches
  for (let d = 12; d < len; d += rnd2(22, 34)) { const o = rnd2(-14, 14); addShard(g.x + c * d - sn * o, g.y + sn * d + c * o, rt + d / SECRET.speed); }
}
function radialCracks(x, y) { for (let i = 0; i < 11; i++) jagged(x, y, i / 11 * Math.PI * 2 + rnd2(-0.2, 0.2), rnd2(110, 280), rt, 18, 7); }

// one shard in screen space, standing up from its point on the page (P maps page to screen)
function drawShard(sh, P, kill) {
  const t = rt - sh.born; if (t < 0) return;
  const grow = Math.min(1, t / 7), pop = grow < 1 ? grow * (1.15 - 0.15 * grow) : 1; // a quick push with a little overshoot
  let h = sh.h * pop, lift = 0, a = 1;
  if (kill >= 0) { const q = Math.min(1, kill / SECRET.shatter); h *= 1 - q; lift = kill * 1.4; a = 1 - q; if (a <= 0) return; } // shattered: it breaks upward
  const [sx, sy0] = P(sh.x, sh.y), near = 0.9 + 0.3 * Math.min(1, sh.y / plane2().y1), w = sh.w * near, sy = sy0 - lift;
  h *= near; const tx = sx + Math.sin(sh.lean) * h, ty = sy - Math.cos(sh.lean) * h;
  if (sh.base) { ctx.globalAlpha = 0.25 * a * pop; ctx.fillStyle = '#5d6470'; ctx.beginPath(); ctx.ellipse(sx, sy + 1, w * 1.3, w * 0.35, 0, 0, 7); ctx.fill(); } // it stands on the ice
  ctx.globalAlpha = a;
  ctx.beginPath(); ctx.moveTo(sx - w / 2, sy); ctx.lineTo(tx, ty); ctx.lineTo(sx, sy + 1.5); ctx.closePath(); ctx.fillStyle = SECRET.lit; ctx.fill(); // the lit face
  ctx.beginPath(); ctx.moveTo(sx, sy + 1.5); ctx.lineTo(tx, ty); ctx.lineTo(sx + w / 2, sy); ctx.closePath(); ctx.fillStyle = SECRET.shade; ctx.fill(); // the shaded face
  ctx.beginPath(); ctx.moveTo(sx - w / 2, sy); ctx.lineTo(tx, ty); ctx.lineTo(sx + w / 2, sy); ctx.strokeStyle = 'rgba(70,76,88,0.7)'; ctx.lineWidth = 1; ctx.stroke();
  const chips = t < 22 ? t : kill >= 0 && kill < 30 ? kill : -1; // chips fly off as it pushes up, and again as it shatters
  if (chips >= 0) for (let i = 0; i < 3; i++) {
    const vx = (i - 1) * 1.6 + Math.sin(sh.glint + i) * 0.5, vy = -2.6 - i * 0.4, cx = sx + vx * chips, cy = sy - h * 0.5 + vy * chips + 0.16 * chips * chips;
    ctx.globalAlpha = a * Math.max(0, 1 - chips / 24); ctx.fillStyle = i % 2 ? SECRET.lit : SECRET.shade;
    ctx.beginPath(); ctx.moveTo(cx, cy - 2.5); ctx.lineTo(cx + 2, cy + 1.5); ctx.lineTo(cx - 2, cy + 1.5); ctx.fill();
  }
  const g = (rt + sh.glint) % 150, flash = kill >= 0 && kill < 8 ? 1 - kill / 8 : g < 7 ? 1 - Math.abs(g - 3.5) / 3.5 : 0; // the shards catch the light
  if (flash > 0) { ctx.globalAlpha = a * flash; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2; const r = 3 + 3 * flash;
    ctx.beginPath(); ctx.moveTo(tx - r, ty); ctx.lineTo(tx + r, ty); ctx.moveTo(tx, ty - r); ctx.lineTo(tx, ty + r); ctx.stroke(); }
  ctx.globalAlpha = 1;
}

// the frozen page, drawn in the page transform over the dark world (it replaces the walkway light), then the shards on it
function drawSecretPage(off, k) {
  if (!secretOn()) return;
  const B = plane2(), m = Math.min(1, (rt - secretAt) / SECRET.freeze); // it freezes over in under a second
  ctx.save(); ctx.globalAlpha = m; ctx.fillStyle = SECRET.void; ctx.fillRect(-600, -600, B.x1 + 1200, B.y1 * k + off + 1200);
  ctx.translate(0, off); ctx.scale(1, k);
  ctx.fillStyle = SECRET.ice; ctx.fillRect(0, 0, B.x1, B.y1);
  ctx.strokeStyle = '#f7f9fb'; ctx.lineWidth = 1; ctx.globalAlpha = m * 0.7; // frost scratches
  for (let i = 0; i < 26; i++) { const x0 = (i * 211) % B.x1, y0 = (i * 137) % B.y1; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + 60 + (i % 5) * 18, y0 + 14 - (i % 3) * 12); ctx.stroke(); }
  ctx.globalAlpha = 1; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const pts of cracks) { // each crack runs out from its start; a pale edge beside the dark line reads as depth
    ctx.beginPath(); let started = false, tip = null;
    for (let i = 0; i < pts.length; i++) {
      const [x, y, at] = pts[i]; if (rt < at) { if (i) { const [x0, y0, a0] = pts[i - 1], f = (rt - a0) / (at - a0); tip = [x0 + (x - x0) * f, y0 + (y - y0) * f]; } break; }
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    if (!started) continue; if (tip) ctx.lineTo(tip[0], tip[1]);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.2; ctx.stroke(); ctx.strokeStyle = SECRET.ink; ctx.lineWidth = 1.4; ctx.stroke();
  }
  ctx.restore();
  const kill = secretKill >= 0 ? rt - secretKill : -1, P = (x, y) => [x, off + y * k];
  for (const sh of shards) drawShard(sh, P, kill);
}
// the paper-white tint over the world in screen space: the chapter runs dark, then lit, then white
function drawSecretTint() {
  if (!secretOn()) return;
  const m = Math.min(1, (rt - secretAt) / SECRET.freeze) * 0.12;
  ctx.save(); ctx.setTransform(RS, 0, 0, RS, 0, 0); ctx.fillStyle = `rgba(240,244,248,${m})`; ctx.fillRect(0, 0, KB.W, KB.H); ctx.restore();
}
const secretHold = () => secretKill >= 0 ? SECRET.end : 0; // extra ticks before the win screen
