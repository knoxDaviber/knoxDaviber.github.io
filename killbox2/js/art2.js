'use strict';
// Chapter 2 world art: the dark arena, its iron ledges and the pale rim that lets black sprites read on black.
// Placeholders drawn in code until the art arrives. Never writes sim state, and uses no signal colour.
const NIGHT = '#1a1824', ABYSS = '#07060b', IRON = '#262431', BONE = '#cfc6b8', RIM = '#cdd6e6';

// The Black Thread room (assets/out/arena2_*, built by assets/src/build_ch2.py): a pale void drawn lit, which the game
// darkens; the taut wires and the lifting fog reveal it.
const ART2 = {};
for (const n of ['far', 'mid', 'near', 'fg', 'floor', 'ledge', 'abyss', 'shaft']) { const i = new Image(); i.src = asset('assets/out/arena2_' + n + '.webp'); ART2[n] = i; }
const art2Ok = n => ART2[n].complete && ART2[n].naturalWidth > 0;
const par2 = (n, f, x, y, w, h) => { if (art2Ok(n)) ctx.drawImage(ART2[n], x + (cam.x - KB.W / 2) * (1 - f), y + (cam.y - KB.H / 2) * (1 - f), w, h); };
function drawBackdrop2() {
  if (s.view === 'angled' && art2Ok('abyss')) { // looking down past the page: cover the camera's view, drifting a little with it
    const vw = KB.W / cam.z, vh = KB.H / cam.z, w = Math.max(vw, vh * 1376 / 713) * 1.15, h = w * 713 / 1376;
    ctx.drawImage(ART2.abyss, cam.x - w / 2 - (cam.x - KB.W / 2) * 0.25, cam.y - h / 2 - (cam.y - KB.H / 2) * 0.25, w, h); return; }
  if (art2Ok('far')) {
    if (art2Ok('shaft') && cam.y - KB.H / 2 / cam.z < -50) { // the thread entry: the pale void above the room, stacked up from the far layer's top
      const w = 1100, h = w * 1376 / 768, x = -70 + (cam.x - KB.W / 2) * 0.85, base = -50 + (cam.y - KB.H / 2) * 0.85, top = cam.y - KB.H / 2 / cam.z;
      for (let y = base - h + 60; y + h > top; y -= h - 1) ctx.drawImage(ART2.shaft, x, y, w, h);
    }
    par2('far', 0.15, -70, -50, 1100, 614);
    ctx.fillStyle = 'rgba(26,24,36,0.3)'; ctx.fillRect(-400, -400, KB.W + 800, KB.H + 800); // quiets the far wall: its pale X read as a second wire
    par2('mid', 0.4, -60, -30, 1080, 603);
    par2('near', 0.75, -50, 190, 1060, 592);
    return;
  }
  const g = ctx.createLinearGradient(0, -40, 0, KB.H + 40); g.addColorStop(0, NIGHT); g.addColorStop(1, ABYSS);
  ctx.fillStyle = g; ctx.fillRect(-60, -60, KB.W + 120, KB.H + 120);
  ctx.save(); ctx.strokeStyle = '#2d2a3b'; ctx.lineCap = 'round';
  for (let i = 0; i < 14; i++) { // far cords move less with the camera
    const f = 0.15 + 0.35 * fxRnd(131, i), dx = (cam.x - KB.W / 2) * f, dy = (cam.y - KB.H / 2) * f;
    const x0 = -80 + fxRnd(132, i) * 900 + dx, x1 = x0 + 150 + fxRnd(133, i) * 420, y0 = -50 + fxRnd(134, i) * 300 + dy, y1 = -50 + fxRnd(135, i) * 300 + dy;
    ctx.globalAlpha = 0.35 + 0.4 * f; ctx.lineWidth = 1 + 2.5 * f;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo((x0 + x1) / 2, Math.max(y0, y1) + 60 + fxRnd(136, i) * 120, x1, y1); ctx.stroke();
  }
  ctx.restore();
}
function drawDark2(amount = 0.4) { // the darkness over the arena, which the lit wires cut through
  ctx.fillStyle = `rgba(4,3,8,${amount})`; ctx.fillRect(-400, 0, KB.W + 800, KB.H + 500);
  feather(4, 3, 8, amount); // above the room it fades out into the pale void (the thread entry looks down through it)
}
function feather(r, g, b, a, h = 320) { // a dark layer's top edge, faded upward so the room has no hard ceiling
  const gr = ctx.createLinearGradient(0, -h, 0, 0); gr.addColorStop(0, `rgba(${r},${g},${b},0)`); gr.addColorStop(1, `rgba(${r},${g},${b},${a})`);
  ctx.fillStyle = gr; ctx.fillRect(-400, -h, KB.W + 800, h);
}
function drawForeground2() { // screen space: slack thread loops hanging from the top corners, faint (the fingertip would hide the floor)
  if (!art2Ok('fg')) return;
  const im = ART2.fg, sh = im.naturalHeight * 0.42, w = KB.W * 1.12, h = w * sh / im.naturalWidth;
  ctx.save(); ctx.setTransform(RS, 0, 0, RS, 0, 0); ctx.globalAlpha = 0.45;
  ctx.drawImage(im, 0, 0, im.naturalWidth, sh, (KB.W - w) / 2 - (cam.x - KB.W / 2) * 0.12, -10 - (cam.y - KB.H / 2) * 0.08, w, h); ctx.restore();
}
function drawLedge2(p, a = 1) { // stitched hide on the floor, a thread-wrapped bone batten for a ledge; the bone line is where you stand
  if (art2Ok('floor') && art2Ok('ledge')) {
    ctx.save(); ctx.globalAlpha = a;
    if (p.solid) { // the floor tile repeats along x
      const h = p.h + 10, w = ART2.floor.naturalWidth * h / ART2.floor.naturalHeight;
      ctx.beginPath(); ctx.rect(p.x, p.y - 4, p.w, h); ctx.clip();
      for (let x = p.x; x < p.x + p.w; x += w - 1) ctx.drawImage(ART2.floor, x, p.y - 4, w, h);
      ctx.fillStyle = 'rgba(40,37,50,0.6)'; ctx.fillRect(p.x, p.y - 4, p.w, h); // flattens the patchwork's values: it outshone the fighters (0.4 still did, art judge 2026-11-30)
    } else { // three slices: wrapped ends, plain bone between
      const im = ART2.ledge, iw = im.naturalWidth, ih = im.naturalHeight, cap = iw * 0.24, h = Math.max(p.h + 6, 14), cw = cap * h / ih;
      ctx.drawImage(im, 0, 0, cap, ih, p.x - 3, p.y - 3, cw, h);
      ctx.drawImage(im, cap, 0, iw - 2 * cap, ih, p.x - 3 + cw, p.y - 3, Math.max(0, p.w + 6 - 2 * cw), h);
      ctx.drawImage(im, iw - cap, 0, cap, ih, p.x + p.w + 3 - cw, p.y - 3, cw, h);
    }
    ctx.restore();
    ctx.save(); ctx.fillStyle = BONE; ctx.globalAlpha = 0.75 * a; ctx.fillRect(p.x, p.y, p.w, 2); ctx.restore();
    return;
  }
  ctx.save(); ctx.globalAlpha = a;
  ctx.fillStyle = IRON; ctx.fillRect(p.x, p.y, p.w, p.h);
  ctx.fillStyle = ABYSS; for (let x = p.x + 18; x < p.x + p.w - 8; x += 28) ctx.fillRect(x, p.y + 5, 10, Math.max(2, p.h - 9));
  ctx.fillStyle = BONE; ctx.globalAlpha = 0.75 * a; ctx.fillRect(p.x, p.y, p.w, 2); ctx.globalAlpha = a;
  for (const x of p.solid ? [] : [p.x, p.x + p.w - 6]) ctx.fillRect(x, p.y, 6, p.h);
  ctx.restore();
}
const SILHOUETTE = new WeakMap(); // one flat pale copy per sprite sheet
function silhouette(im) {
  let c = SILHOUETTE.get(im);
  if (c) return c;
  c = document.createElement('canvas'); c.width = im.naturalWidth || im.width; c.height = im.naturalHeight || im.height;
  const x = c.getContext('2d'); x.drawImage(im, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = RIM; x.fillRect(0, 0, c.width, c.height);
  SILHOUETTE.set(im, c);
  return c;
}
// call just before drawing a sprite frame: in chapter 2 it gets a thin pale rim (mobs pass a wider r: dark ones sank into the grey wall)
function rim2(im, sx, sy, sw, sh, dx, dy, dw, dh, r = 1.4) {
  if (!s.ch) return;
  const c = silhouette(im);
  for (const [a, b] of [[r, 0], [-r, 0], [0, r], [0, -r]]) ctx.drawImage(c, sx, sy, sw, sh, dx + a, dy + b, dw, dh);
}

// --- wires in the side view (build-ch2 M3). A forming wire draws in pale and gives no light; a taut one is magenta,
// perfectly still, and lights the dark along it.
const taut = () => (s.wires || []).filter(w => !w.form);
// the wires' art (assets/out/wire_*.webp, build_ch2.py wires): the bone pin and the frayed end. The sheet's braid and ghost
// strands are built but unused (user: rope read as harmless); the thread itself is drawn in code (drawRazor)
const WIRE_IMG = {};
for (const n of ['pin', 'fray']) { const i = new Image(); i.src = asset('assets/out/wire_' + n + '.webp'); WIRE_IMG[n] = i; }
const wireArt = () => window.WIRE_ART && Object.values(WIRE_IMG).every(i => i.complete && i.naturalWidth > 0);
// the Surveyor's thrown things (assets/out/thrown_*.webp, build_ch2.py thrown; user art, neutral ink and bone). drawThrown
// tints one like the boss's own tells: a rim of the signal colour and a 35% wash, never more (colour language)
const THROWN_IMG = {};
for (const n of ['saw', 'crescent', 'bolas', 'drop', 'needle', 'spark']) { const i = new Image(); i.src = asset('assets/out/thrown_' + n + '.webp'); THROWN_IMG[n] = i; }
const thrownOk = n => window.THROWN_ART && THROWN_IMG[n].complete && THROWN_IMG[n].naturalWidth > 0;
const FLAT = new Map();
function flat(n, col) { // the image as one flat colour, cached
  const k = n + col; if (FLAT.has(k)) return FLAT.get(k);
  const im = THROWN_IMG[n], c = Object.assign(document.createElement('canvas'), { width: im.naturalWidth, height: im.naturalHeight }), x = c.getContext('2d');
  x.drawImage(im, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); FLAT.set(k, c); return c;
}
function drawThrown(n, x, y, w, h, rot = 0, col = null, rim = 1.5) { // centred on (x, y), w x h world px
  const im = THROWN_IMG[n];
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  if (col) { const f = flat(n, col); for (const [a, b] of [[rim, 0], [-rim, 0], [0, rim], [0, -rim]]) ctx.drawImage(f, -w / 2 + a, -h / 2 + b, w, h); }
  ctx.drawImage(im, -w / 2, -h / 2, w, h);
  if (col) { ctx.globalAlpha *= 0.35; ctx.drawImage(flat(n, col), -w / 2, -h / 2, w, h); }
  ctx.restore();
}
if (typeof FX_DRAW !== 'undefined') { // a hit burst of ink splinters (the art's sixth cell)
  FX_LIFE.shard = 14;
  FX_DRAW.shard = (f, t) => { if (!thrownOk('spark')) return; const r = (f.r || 18) * (0.6 + 0.8 * (1 - (1 - t) ** 2)); ctx.globalAlpha = 1 - t * t; drawThrown('spark', 0, 0, r * 2, r * 2, f.seed); };
}
// the wire as a razor thread: a hot magenta edge round a hair-thin black core, small back-raked barbs every RAZOR.gap px
// (alternating sides, like thorns on a garrote) and a white glint that runs along it, so it reads sharp and taut
const RAZOR = { gap: 15, barb: 5.5, glint: 70 };
function drawRazor(segs) {
  strokeWalks(segs, 6, 'rgba(232,58,160,0.18)'); strokeWalks(segs, 2.6, DANGER); strokeWalks(segs, 1.1, '#0b0a10');
  ctx.save(); ctx.lineCap = 'round';
  for (const [x1, y1, x2, y2] of segs) {
    const L = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / L, uy = (y2 - y1) / L;
    ctx.beginPath(); // the barbs: short ink thorns raked back along the thread
    for (let d = RAZOR.gap * 0.7, i = 0; d < L - 6; d += RAZOR.gap, i++) {
      const px = x1 + ux * d, py = y1 + uy * d, sd = i % 2 ? 1 : -1, nx = -uy * sd, ny = ux * sd;
      ctx.moveTo(px, py); ctx.lineTo(px + nx * RAZOR.barb - ux * RAZOR.barb * 0.8, py + ny * RAZOR.barb - uy * RAZOR.barb * 0.8);
    }
    ctx.strokeStyle = '#0b0a10'; ctx.lineWidth = 1.6; ctx.stroke(); ctx.strokeStyle = DANGER; ctx.lineWidth = 0.7; ctx.stroke();
    const g = ((rt * 2.2 + x1 * 0.7) % (L + RAZOR.glint)) - RAZOR.glint / 2; // the glint runs along the thread
    if (g > 0 && g < L) { const gr = ctx.createLinearGradient(x1 + ux * (g - 18), y1 + uy * (g - 18), x1 + ux * (g + 18), y1 + uy * (g + 18));
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,240,250,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = gr; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x1 + ux * Math.max(0, g - 18), y1 + uy * Math.max(0, g - 18)); ctx.lineTo(x1 + ux * Math.min(L, g + 18), y1 + uy * Math.min(L, g + 18)); ctx.stroke(); }
  }
  ctx.restore();
}
function drawPin(x, y, top) { // the crossed bones and knot on a wire's end; under a ledge they point up into it
  const im = WIRE_IMG.pin, [kx, ky] = WIRE_ART.knot, s = 20 / im.naturalHeight;
  ctx.save(); ctx.translate(x, y); if (top) ctx.scale(1, -1); ctx.drawImage(im, -kx * s, -ky * s, im.naturalWidth * s, im.naturalHeight * s); ctx.restore();
}
function drawFray(ax, ay, x, y) { // a cut end at (x, y), its braid running back toward the anchor (ax, ay), the brush beyond
  const im = WIRE_IMG.fray, k = 2.4 / 43, r = WIRE_ART.root; // sized to the thin thread: a small burst of fibres
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(y - ay, x - ax)); ctx.scale(k, k);
  ctx.drawImage(im, -r, -im.naturalHeight / 2); ctx.restore();
}
// telegraph lines (user, 2026-11-29: never dotted): thin like a lit filament, the path already built. A faint glow in the
// signal colour (the two layers together stay under 35%), a 1 px solid ink keyline so it holds on the lit wall, and a core of
// the colour lifted toward paper so it holds in the dark (measured: core or keyline at least 3:1 against what is behind).
// `hot` lays a paper-white thread inside the core: the hit tick's flash, and the live cut marks.
const LIFTED = new Map();
function lifted(col) { // the colour lifted toward paper: gold a quarter (it stays gold), others halfway
  if (LIFTED.has(col)) return LIFTED.get(col);
  const h = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), a = h(col), p = h(PAPER);
  const v = '#' + a.map((x, i) => Math.round(x + (p[i] - x) * (col === GOLD ? 0.25 : 0.5)).toString(16).padStart(2, '0')).join('');
  LIFTED.set(col, v); return v;
}
function glowStroke(col, a, w, hot = 0) {
  if (s.view === 'angled') w *= 1.4; // the page's tilt thins every line drawn on it
  ctx.setLineDash([]); ctx.strokeStyle = col;
  ctx.globalAlpha = a * 0.1; ctx.lineWidth = w * 6; ctx.stroke();
  ctx.globalAlpha = a * 0.27; ctx.lineWidth = w * 2.5; ctx.stroke();
  ctx.strokeStyle = INK; ctx.globalAlpha = 1; ctx.lineWidth = w + 2; ctx.stroke(); // ink is lost in the dark, so it only shows where the wall is lit
  ctx.strokeStyle = col === PAPER ? PAPER : lifted(col); ctx.globalAlpha = a; ctx.lineWidth = w; ctx.stroke();
  if (hot > 0) { ctx.strokeStyle = PAPER; ctx.globalAlpha = 0.7 * Math.min(1, hot); ctx.lineWidth = Math.max(0.8, w * 0.5); ctx.stroke(); }
  ctx.globalAlpha = 1;
}
// a tell's look over its life: `svAge` counts ticks since the line's state last changed (render-only), `flash` is the
// hit tick's white thread, gone over 6 ticks
const SV_AGE = new WeakMap();
function svAge(e, st) { let r = SV_AGE.get(e); if (!r || r.st !== st) SV_AGE.set(e, r = { st, at: rt }); return rt - r.at; }
const hitFlash = age => Math.max(0, 1 - age / 6);
const ramp = (x, a, b) => a + (b - a) * Math.max(0, Math.min(1, x));
function drawFormingWires() { // a thin pale thread draws in from its first end (safe until it snaps taut)
  ctx.save(); ctx.lineCap = 'round';
  for (const w of s.wires || []) if (w.form > 0) {
    const k = 1 - w.form / KB.WIRE.form; // a thin pale thread (safe until it snaps taut)
    ctx.beginPath(); ctx.moveTo(w.x1, w.y1); ctx.lineTo(w.x1 + (w.x2 - w.x1) * k, w.y1 + (w.y2 - w.y1) * k); glowStroke(PAPER, 0.5, 0.8);
  }
  ctx.restore();
}
function drawTautWires() { const segs = taut().map(w => [w.x1, w.y1, w.x2, w.y2]); if (segs.length) drawWires(1, segs); }
const WLIGHT = { c: null, key: null };
function wireLight() { // white where the taut wires light the room, at half size; rebuilt only when a wire changes
  const segs = taut(), key = segs.map(w => w.n).join('');
  if (WLIGHT.key !== key) {
    const c = WLIGHT.c || (WLIGHT.c = Object.assign(document.createElement('canvas'), { width: KB.W / 2, height: KB.H / 2 })), g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.setTransform(0.5, 0, 0, 0.5, 0, 0); g.lineCap = 'round';
    for (const [w, a] of [[90, 0.1], [50, 0.22], [22, 0.5]]) { // dimmer since wires carry across waves (user, 2026-11-29)
      g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = w; g.beginPath();
      for (const x of segs) { g.moveTo(x.x1, x.y1); g.lineTo(x.x2, x.y2); } g.stroke();
    }
    WLIGHT.key = key;
  }
  return WLIGHT.c;
}
// Fog of war (waves and P1): it hides the room, never a threat. Each taut wire lifts it a little; even all twelve leave some.
const FOG = { c: null, a: -1, rt: 0, snap: -99, pool: null };
function fogTarget() { return s.ch && s.view === 'side' && !ashOn() ? 0.92 * (1 - 0.6 * Math.min(taut().length, 12) / 12) : 0; }
function drawFog() {
  const want = fogTarget(), step = 0.92 / 30 * Math.min(30, Math.max(0, rt - FOG.rt)); FOG.rt = rt;
  FOG.a = FOG.a < 0 ? want : FOG.a + Math.max(-step, Math.min(step, want - FOG.a));
  const a = FOG.a * (1 - 0.45 * Math.max(0, 1 - (rt - FOG.snap) / 20)); // a snap lights the dark for a moment
  if (a < 0.01) return 0;
  const c = FOG.c || (FOG.c = Object.assign(document.createElement('canvas'), { width: KB.W / 2, height: KB.H / 2 })), g = c.getContext('2d');
  if (!FOG.pool) { // KITE's light pool, radius 180
    const p = FOG.pool = Object.assign(document.createElement('canvas'), { width: 180, height: 180 }), q = p.getContext('2d'), r = q.createRadialGradient(90, 90, 0, 90, 90, 90);
    r.addColorStop(0, '#fff'); r.addColorStop(0.45, 'rgba(255,255,255,.9)'); r.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = r; q.fillRect(0, 0, 180, 180);
  }
  g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, c.width, c.height); g.fillStyle = `rgba(3,2,7,${a})`; g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'destination-out'; g.drawImage(wireLight(), 0, 0);
  for (const p of s.players) g.drawImage(FOG.pool, (p.x + p.w / 2) / 2 - 90, (p.y + p.h / 2) / 2 - 90);
  ctx.drawImage(c, -2, -2, KB.W + 4, KB.H + 4); feather(3, 2, 7, a);
  ctx.save(); ctx.fillStyle = BONE; ctx.globalAlpha = 0.45 * a; // ledge caps keep a faint glow
  const V = s.vise; if (V && typeof slamOff3 === 'function') { const l = V.l + slamOff3(-1), r = V.r + slamOff3(1); ctx.beginPath(); ctx.rect(l, -1400, r - l, KB.FLOOR_Y + 1440); ctx.clip(); } // the Vise's room: the caps end at its walls (they showed through as lines, art judge 2026-12-08)
  for (const p of KB.platsOf(s)) if (p.dy) { ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.w, p.y + p.dy); ctx.lineTo(p.x + p.w, p.y + p.dy + 2); ctx.lineTo(p.x, p.y + 2); ctx.fill(); } else ctx.fillRect(p.x, p.y, p.w, 2); // a Vise phase's own ledges
  ctx.restore();
  return a;
}
// The wave cameo: as a wire snaps in a wave, a dim mask and raised reel show for a moment at its far end, behind the
// arena. Background only, no hitbox.
let cameos = [];
function wireEvent(e) {
  if (e.t !== 'wiretaut' || !s.ch) return;
  FOG.snap = rt;
  for (const [x, y] of [[e.x, e.y], [e.x2, e.y2]]) burst(x, y, 7, RIM, 4);
  if (s.phase !== 'wave') return;
  const p = s.players[0], fx = p.x + p.w / 2, fy = p.y + p.h / 2, far = Math.hypot(e.x - fx, e.y - fy) > Math.hypot(e.x2 - fx, e.y2 - fy);
  cameos.push({ x: far ? e.x : e.x2, y: far ? e.y : e.y2, at: rt });
}
function drawCameos() {
  cameos = cameos.filter(c => rt - c.at < 20);
  for (const c of cameos) {
    const t = (rt - c.at) / 20, y = Math.min(c.y, KB.FLOOR_Y - 40) - 70;
    ctx.save(); ctx.globalAlpha = 0.28 * Math.sin(Math.PI * t); ctx.translate(c.x, y);
    ctx.beginPath(); ctx.arc(0, -34, 16, 0, 7); ctx.strokeStyle = RIM; ctx.lineWidth = 3; ctx.stroke(); // the reel, raised
    ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(0, -6); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 6, 10, 13, 0, 0, 7); ctx.fillStyle = BONE; ctx.fill(); // the mask
    ctx.fillStyle = ABYSS; ctx.fillRect(-6, 2, 4, 2); ctx.fillRect(2, 2, 4, 2);
    ctx.restore();
  }
}

// --- the Surveyor (build-ch2 M4): a code placeholder until its art arrives. An ink body on a bone mask, a dark saw bar
// with pale teeth and six cutter arms on the spool's back (thick bent limbs, bone claws), open by phase and always
// twitching. Telegraph tint at most 35%, plus a rim. Its lines (guides, marks, crescents) are drawn above the fog.
const SV_OPEN = [0, 2, 4, 6, 6]; // arms open per phase; the rest lie folded flat
// six sockets on the back plate (the away pose shows it: two columns of three), even = back column. Facing right,
// origin at the skirt tips. Each pose moves the plate: SV_BACK, measured from surveyor.webp ((px-387)/2.75, (py-414)/2.75).
const SV_SOCKET = [[-7, -9], [7, -9], [-8, 0], [8, 0], [-7, 9], [7, 9]];
const SV_BACK = { hover: [-1.5, -94], reel: [8.5, -93], windup: [-9.5, -92], cut: [-0.5, -76], mark: [-6, -92], crosshatch: [3, -98],
  stagger: [-4, -94], tear: [4.5, -87], death: [-6, -85], toward: [4.5, -92], away: [3, -93] };
let svReveal = -1; // rt when the boss came: the wave wires run back into its reel and it lowers into the light
function surveyorEvent(e) {
  if (!s.ch) return;
  if (e.t === 'boss') svReveal = rt;
  if (e.t === 'wirecut') svCut = { t0: rt, fired: 0, lines: e.lines.slice().sort((p, q) => Math.abs((p[0] + p[2]) / 2 - 700) - Math.abs((q[0] + q[2]) / 2 - 700)) }; // nearest the boss first
  if (e.t === 'parry' && !e.deflect) burst(e.x, e.y, 16, CYAN, 6); // the saw sent back, or the arm knocked back
  if (e.t === 'guide') burst(e.x, e.y, 6, BONE, 3);
  if (e.t === 'cut') fxAdd('shard', e.x, e.y, { r: e.touch ? 12 : 18 }); // a wire cut something
  if (e.t === 'beam') { burst(e.x, e.y, 18, DANGER, 7); shake = Math.max(shake, 8); }
}
const svTele = e => { const P = KB.phaseOf(e); return e.atk === 'mark' ? e.marks && e.marks.T : P && P.tele[e.atk]; };
const svSince = e => (svTele(e) || 0) - e.t; // ticks since the telegraph started
// the Surveyor's saw (user, 2026-11-29: harder to read): its gold or magenta shows only in the wind-up's last SV_GUIDE_SHOW
// ticks, on the line and the body alike; until then both stay pale. The Cutter, which teaches it, shows its colour early.
const SV_GUIDE_SHOW = 14;
const svGuideShown = e => e.state !== 'tele' || e.t <= SV_GUIDE_SHOW;
const svHidden = e => e.def === 'surveyor' && (e.atk === 'guideG' || e.atk === 'guideM') && !svGuideShown(e); // for the '!' and the edge arrow too
// --- its art (assets/out/surveyor.webp, sv_limb/sv_claw.webp, built by assets/src/build_ch2.py)
const SV_IMG = {};
for (const n of ['surveyor', 'sv_limb', 'sv_claw']) { const i = new Image(); i.src = asset('assets/out/' + n + '.webp'); SV_IMG[n] = i; }
const svOk = () => Object.values(SV_IMG).every(i => i.complete && i.naturalWidth > 0) && window.SURVEYOR_ART;
// build the Surveyor's rim and tell copies once its art is in, between frames, and draw each once off-screen so the GPU
// has them before the boss arrives (built on first use they hitched its entrance and its first tell)
function svWarm() {
  if (!svOk()) { setTimeout(svWarm, 500); return; }
  const jobs = [];
  for (const n of ['surveyor', 'sv_limb', 'sv_claw']) { jobs.push(() => silhouette(SV_IMG[n])); for (const c of [GOLD, DANGER, PAPER]) jobs.push(() => svTinted(n, c)); }
  const next = () => { const j = jobs.shift(); if (!j) return; const c = j(); ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 0.01; ctx.drawImage(c, 0, 0, 1, 1); ctx.restore(); (self.requestIdleCallback || setTimeout)(next); };
  next();
}
setTimeout(svWarm, 1000);
const SV_TINT = {};
function svTinted(n, col) { // the image as a flat colour (rim) or washed at 35% (body), cached
  const k = n + col; if (SV_TINT[k]) return SV_TINT[k];
  const im = SV_IMG[n], c = Object.assign(document.createElement('canvas'), { width: im.naturalWidth, height: im.naturalHeight }), x = c.getContext('2d');
  x.drawImage(im, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height);
  return SV_TINT[k] = c;
}
function svPose(e) { // which painted pose the body holds
  const tele = e.state === 'tele', act = e.state === 'act';
  if (s.view === 'angled') { // each attack holds its own pose (user: one pose and a glow was too hard to read)
    if (e.state === 'stagger') return 'stagger';
    if (e.state === 'trans') return 'tear';
    if (tele || act) {
      const A = { lunge: ['windup', 'cut'], bolas: ['reel', 'cut'], rush: ['crosshatch', 'cut'], guideG: ['mark', 'mark'], guideM: ['mark', 'mark'], beam: ['mark', 'cut'],
        drops: ['reel', 'reel'], spiral: ['crosshatch', 'crosshatch'], spray: ['hover', 'hover'], bloom: ['hover', 'hover'] }[e.atk];
      if (A) return A[tele ? 0 : 1];
    }
    return e.vy < -0.2 ? 'away' : 'toward';
  }
  if (e.state === 'stagger') return 'stagger';
  if (e.state === 'trans') return 'tear';
  if ((e.atk === 'lunge' || e.atk === 'combo') && (tele || act)) return tele ? 'windup' : 'cut';
  if (e.atk === 'crescent' && (tele || act)) return tele ? 'reel' : 'cut';
  if (e.atk === 'mark' && (tele || act)) return tele ? 'crosshatch' : 'reel';
  if (e.line && (tele || act)) return 'mark';
  if (tele || act) return 'reel';
  return 'hover';
}
function svBody(e, pose, tell) { // in the arm rig's frame: origin at the skirt tips, facing right
  const A = SURVEYOR_ART, f = A.poses.indexOf(pose), S = 1 / A.scale, dw = A.w * S, dh = A.h * S, dx = -dw / 2, dy = -A.foot * S;
  if (tell) for (const [a, b] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) ctx.drawImage(svTinted('surveyor', tell), f * A.w, 0, A.w, A.h, dx + a, dy + b, dw, dh);
  else rim2(SV_IMG.surveyor, f * A.w, 0, A.w, A.h, dx, dy, dw, dh);
  ctx.drawImage(SV_IMG.surveyor, f * A.w, 0, A.w, A.h, dx, dy, dw, dh);
  if (tell) { ctx.globalAlpha = 0.35; ctx.drawImage(svTinted('surveyor', tell), f * A.w, 0, A.w, A.h, dx, dy, dw, dh); ctx.globalAlpha = 1; } // at most 35%, plus the rim
  if (e.state === 'stagger' || (e.state === 'trans' && (rt >> 3) % 2)) { ctx.globalAlpha = 0.3; ctx.drawImage(svTinted('surveyor', PAPER), f * A.w, 0, A.w, A.h, dx, dy, dw, dh); ctx.globalAlpha = 1; }
}
function svPiece(n, x, y, a, len, tint) { // draw the limb or claw from its pivot at (x, y), along angle a, pivot-to-end length len
  const M = SURVEYOR_ART[n === 'sv_limb' ? 'limb' : 'claw'], im = SV_IMG[n];
  const span = Math.hypot(M.ex - M.px, M.ey - M.py), k = len / span, off = Math.atan2(M.ey - M.py, M.ex - M.px);
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); if (Math.cos(a) < 0) ctx.scale(1, -1); ctx.rotate(-off); // the bend always hangs down
  const dx = -M.px * k, dy = -M.py * k, dw = M.w * k, dh = M.h * k;
  if (tint) for (const [p, q] of [[1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]]) ctx.drawImage(svTinted(n, tint), dx + p, dy + q, dw, dh);
  else rim2(im, 0, 0, M.w, M.h, dx, dy, dw, dh);
  ctx.drawImage(im, dx, dy, dw, dh);
  ctx.restore();
}
function svArm(x, y, a, len, bend, tint, w = 6) { // a bent limb from its socket, a claw at the tip
  if (svOk()) {
    const L = len * 0.62, ex = x + Math.cos(a) * L, ey = y + Math.sin(a) * L;
    svPiece('sv_limb', x, y, a, L, tint);
    svPiece('sv_claw', ex, ey, a + bend, len * 0.5, tint);
    return;
  }
  const ex = x + Math.cos(a) * len * 0.55, ey = y + Math.sin(a) * len * 0.55, b = a + bend;
  const tx = ex + Math.cos(b) * len * 0.45, ty = ey + Math.sin(b) * len * 0.45;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.lineTo(tx, ty);
  ctx.strokeStyle = tint || RIM; ctx.lineWidth = w + 2.5; ctx.stroke();
  ctx.strokeStyle = '#121019'; ctx.lineWidth = w; ctx.stroke();
  ctx.save(); ctx.translate(tx, ty); ctx.rotate(b); // the claw: two bone hooks
  ctx.beginPath(); ctx.moveTo(-2, -4); ctx.quadraticCurveTo(10, -7, 13, 1); ctx.lineTo(6, -1); ctx.moveTo(-2, 4); ctx.quadraticCurveTo(9, 7, 11, 2);
  ctx.strokeStyle = BONE; ctx.lineWidth = 2.5; ctx.stroke(); ctx.restore();
}
function drawSurveyor(e, pulse, fx, fy) {
  bossLast = { face: e.face || 1, ph: 0 }; // its death pose faces the same way
  const T = KB.BOSSES.surveyor, x = fx ?? e.x + e.w / 2, tele = e.state === 'tele', act = e.state === 'act';
  const hide = svHidden(e); // the saw keeps its colour back
  const tell = tele && pulse ? (hide ? PAPER : TELL.gold.includes(e.atk) ? GOLD : DANGER) : null;
  const lower = svReveal >= 0 && rt - svReveal < 90 && e.state === 'trans' && e.ph === 0 ? (1 - (rt - svReveal) / 90) ** 2 * 120 : 0;
  const y = (fy ?? e.y + e.h) - lower, open = SV_OPEN[e.ph] ?? 6, f = e.face || 1, lead = 1; // the front column's top arm does the reach (odd sockets face forward)
  ctx.save(); ctx.translate(x, y);
  if (e.state === 'stagger') ctx.rotate(Math.sin(rt * 0.5) * 0.04);
  const pose = svPose(e), [bx, by] = svOk() ? SV_BACK[pose] : [0, -62], front = pose === 'away' && svOk(); // seen from behind, the plate and arms are in front
  const body = () => { ctx.save(); if (f < 0) ctx.scale(-1, 1); svBody(e, pose, tell); ctx.restore(); }; // the painted body; it faces with e.face
  if (front) body();
  SV_SOCKET.forEach(([gx, gy], i) => { // arms behind the body, from the back plate (mirrored with the body)
    const sx = f * (bx + gx), sy = by + gy, side = (i & 1 ? 1 : -1) * f, twitch = Math.sin(rt * 0.31 + i * 1.7) * 0.07 + Math.sin(rt * 0.83 + i) * 0.03;
    let a = Math.PI / 2 + side * 0.22, len = 34, bend = -side * 0.5; // folded flat down the back
    if (i < (e.atk === 'rush' && (tele || act) ? (act ? 0 : Math.ceil(open * e.t / (svTele(e) || 1))) : open)) { a = (side > 0 ? -0.5 : Math.PI + 0.5) + (i >> 1) * side * 0.45; len = 44; } // the rush folds them in, one per beat
    if (i === lead && e.atk === 'lunge' && (tele || act) && s.view === 'angled' && e.grab) { // the grab: straight at the point on the page
      const hx = e.x + e.w / 2, hy = e.y + e.h, tx = (e.grab.x - hx) - sx, ty = (e.grab.y - hy) * TILT - sy, ga = Math.atan2(ty, tx);
      const L = Math.hypot(e.grab.x - hx, e.grab.y - hy) + KB.GRAB.over;
      if (tele) svArm(sx, sy, ga + Math.PI, 46, 0.4, tell, 7); // cocked back, away from him
      else svArm(sx, sy, ga, Math.hypot(tx, ty) * Math.min(1, (e.reach || 0) / L) * (L / (L - KB.GRAB.over)), 0, GOLD, 7);
      return;
    }
    if (i === lead && e.atk === 'lunge' && (tele || act)) {
      if (tele) svArm(sx, sy, f > 0 ? Math.PI + 0.15 : -0.15, 46, 0.4 * f, tell, 7); // cocked straight back, aimed
      else svArm(sx, sy, f > 0 ? 0 : Math.PI, Math.abs(f * T.reach.lunge - sx) * Math.min(1, (26 - e.t) / 4 + 0.3), 0, GOLD, 7); // out to the tip
      return;
    }
    if (i === lead && e.atk === 'crescent' && (tele || act)) { svArm(sx, sy, -Math.PI / 2 - f * 0.5 + (act ? f * 1.2 : 0), 50, -f * 0.6, tele ? tell : DANGER); return; } // swung overhead
    if (i === lead && e.line && (tele || act)) { // it points along the guide line as the line crawls out
      const k = Math.min(1, svSince(e) / 20); a += Math.atan2(Math.sin(e.line.a - a), Math.cos(e.line.a - a)) * k; len = 48; bend = 0.1;
    }
    svArm(sx, sy, a + twitch, len, bend, null);
  });
  if (svOk()) { // the painted body over its arms
    if (!front) body();
    ctx.restore();
    return true;
  }
  // body: a tall spool, ink with a pale rim
  ctx.beginPath(); for (const [a, b] of [[-24, 0], [24, 0], [14, -54], [24, -78], [12, -92], [-12, -92], [-24, -78], [-14, -54]]) ctx.lineTo(a, b); ctx.closePath();
  ctx.fillStyle = e.state === 'stagger' ? '#3a3548' : e.state === 'trans' && pulse ? '#24212f' : '#121019'; ctx.fill();
  if (tell) { ctx.globalAlpha = 0.35; ctx.fillStyle = tell; ctx.fill(); ctx.globalAlpha = 1; } // at most 35%, plus the rim
  ctx.lineWidth = tell ? 2.5 : 1.4; ctx.strokeStyle = tell || RIM; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, -70, 9, 0, 7); ctx.strokeStyle = BONE; ctx.globalAlpha = 0.5; ctx.lineWidth = 2; ctx.stroke(); ctx.globalAlpha = 1; // the reel
  ctx.fillStyle = '#1d1b26'; ctx.fillRect(-30, -40, 60, 7); ctx.fillStyle = BONE; // the saw bar, pale teeth
  for (let i = 0; i < 8; i++) { const tx = -28 + i * 7 + (act ? (rt >> 1) % 7 : 0); ctx.beginPath(); ctx.moveTo(tx, -40); ctx.lineTo(tx + 3, -44); ctx.lineTo(tx + 6, -40); ctx.fill(); }
  ctx.beginPath(); ctx.ellipse(f * 2, -100, 10, 13, 0, 0, 7); ctx.fillStyle = BONE; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke(); // the mask
  ctx.fillStyle = e.state === 'stagger' ? '#555' : INK; ctx.fillRect(f * 2 - 7, -103, 5, 2); ctx.fillRect(f * 2 + 2, -103, 5, 2);
  ctx.restore();
  return true;
}
// its lines, above the fog. A guide crawls pale for 20 ticks, then takes its colour; the saw races out, and runs back
// cyan when parried. Marks crawl magenta, then cut solid. Crescents are magenta curves.
// the cut marks draw back out: once the lines stop cutting they withdraw downward, thin and pale (no longer lethal)
const MARK_OUT = new Map(), MARK_GONE = [], MARK_OUT_T = 18;
function drawMarkOut() {
  for (const [lines, e] of MARK_OUT) if (!e.marks || !KB.markLive(e.marks, lines) || !s.enemies.includes(e)) { MARK_GONE.push({ lines, t0: rt }); MARK_OUT.delete(lines); } // keyed by set
  for (let i = MARK_GONE.length - 1; i >= 0; i--) {
    const g = MARK_GONE[i], k = (rt - g.t0) / MARK_OUT_T; if (k >= 1 || k < 0) { MARK_GONE.splice(i, 1); continue; }
    ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = PAPER; ctx.globalAlpha = 0.7 * (1 - k); ctx.lineWidth = 2 * (1 - k) + 0.5;
    for (const [x1, y1, x2, y2] of g.lines) { ctx.beginPath(); ctx.moveTo(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k); ctx.lineTo(x2, y2); ctx.stroke(); }
    ctx.restore();
  }
}
function drawSurveyorLines(e) { // also the Cutter's guides and the Marker's marks (chapter 2 mobs teach the boss's lines)
  if (!e || !(e.def === 'surveyor' || e.line || e.marks)) return;
  ctx.save(); ctx.lineCap = 'round';
  if (e.line && (e.atk === 'guideG' || e.atk === 'guideM') && (e.state === 'tele' || e.state === 'act')) {
    const g = e.line, pale = e.state === 'tele' && (e.def === 'surveyor' ? !svGuideShown(e) : svSince(e) < 20), col = pale ? PAPER : e.atk === 'guideG' ? GOLD : DANGER;
    // pale while it aims; once its colour shows it firms up to the hit; the hit tick flashes white (render only)
    const age = svAge(e, e.state + (pale ? 'p' : '')), c = e.state === 'act' ? 1 : pale ? 0 : ramp(age / Math.max(1, e.def === 'surveyor' ? SV_GUIDE_SHOW : 24), 0, 1), f = e.state === 'act' ? hitFlash(age) : 0;
    ctx.beginPath(); ctx.moveTo(g.x, g.y); ctx.lineTo(g.x + Math.cos(g.a) * g.len, g.y + Math.sin(g.a) * g.len);
    glowStroke(col, pale ? 0.55 : ramp(c, 0.9, 1), (pale ? 0.9 : ramp(c, 1.2, 1.5)) * (1 + 0.3 * f), f);
    if (e.saw && e.saw.d < 1e8) {
      if (thrownOk('saw')) { const d = 2 * (KB.GUIDE.r + 5); ctx.globalAlpha = 1; drawThrown('saw', e.saw.x, e.saw.y, d, d, rt * 0.6, e.saw.back ? CYAN : col, 2); }
      else { ctx.save(); ctx.translate(e.saw.x, e.saw.y); ctx.rotate(rt * 0.6);
      ctx.beginPath(); for (let i = 0; i < 16; i++) { const r = KB.GUIDE.r + (i % 2 ? 0 : 4), a = i / 16 * Math.PI * 2; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath();
      ctx.fillStyle = e.saw.back ? CYAN : col; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore(); }
    }
  }
  if (e.marks && (e.state === 'tele' || e.state === 'act' || e.type === 'marker')) {
    // two sets, each on its own clock (KB.MARK): set a winds up from 0 and cuts at T; set b is laid at t0b and cuts at Tb
    const m = e.marks;
    [[m.a, 0, m.T, m.ya], [m.b, m.t0b, m.Tb, m.yb]].forEach(([set, t0, t1, ym], j) => {
      if (!set || m.k >= t1 + KB.MARK.live) return;
      const live = KB.markLive(m, set), since = m.k - t0, T = t1 - t0;
      // live: a slit, not a bar (art judge): the glow covers the cut's width, a hot paper core runs inside it
      // the tell firms up over its last 12 ticks; the cut flashes as it goes live
      const c = live ? 1 : ramp((since - (T - 12)) / 12, 0, 1), f = live ? hitFlash(svAge(set, 'live')) : (svAge(set, 'tele'), 0);
      // each set is drawn by two pens, one from the top and one from the bottom, over its whole windup: they meet at KITE's
      // height (where the set holds) on the cut's tick, so the closing gap is the clock (user, 2026-11-30)
      const k = live ? 1 : Math.max(0, Math.min(1, since / T)), top = toWorldY(56), bot = toWorldY(KB.H); ctx.beginPath(); // the pens start on screen, below the HUD
      for (const [x1, y1, x2, y2] of set) {
        const at = y => Math.max(0, Math.min(1, (y - y1) / (y2 - y1))), P = q => [x1 + (x2 - x1) * q, y1 + (y2 - y1) * q];
        if (live) { ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); continue; }
        const mm = at(ym), p0 = Math.min(at(top), mm), p1 = Math.max(at(bot), mm);
        ctx.moveTo(...P(p0)); ctx.lineTo(...P(p0 + (mm - p0) * k));
        ctx.moveTo(...P(p1)); ctx.lineTo(...P(p1 - (p1 - mm) * k));
      }
      if (live) glowStroke(DANGER, 1, KB.MARK.half * 0.75 * (1 + 0.4 * f), 0.8 + 0.2 * f); else glowStroke(DANGER, ramp(c, 0.8, 1), ramp(c, 1, 1.7));
      if (live) MARK_OUT.set(set, e);
    });
  }
  ctx.restore();
}
// the angled phases' lines, on the page (drawn in its transform): guides and saws, the rush path and its cut, bolas
function drawPageLines(e) {
  drawSurveyorLines(e);
  drawPageTell(e);
  ctx.save(); ctx.lineCap = 'round';
  if (e && e.def === 'surveyor' && e.atk === 'beam' && e.line && (e.state === 'tele' || e.state === 'act')) drawBeam(e);
  if (e && e.def === 'surveyor' && e.atk === 'lunge' && e.grab && s.view === 'angled') { // the grab's hit: its aim line flashes white and fades as the arm goes
    const f = e.state === 'act' ? hitFlash(svAge(e, 'grab-act')) : (svAge(e, 'grab-' + e.state), 0);
    if (f > 0) { ctx.globalAlpha = 1; ctx.beginPath(); ctx.moveTo(e.x + e.w / 2, e.y + e.h); ctx.lineTo(e.grab.x, e.grab.y); glowStroke(GOLD, f, 2 * (1 + 0.3 * f), f); }
  }
  if (e && e.def === 'surveyor' && e.path && e.atk === 'rush' && (e.state === 'tele' || e.state === 'act')) {
    const act = e.state === 'act', pts = e.path; // a pale crawl while it measures, firmer once it holds, magenta when the cut is sent
    const T = svTele(e) || 1, hold = !act && T - e.t > KB.GUIDE.crawl, c = hold ? ramp((T - e.t - KB.GUIDE.crawl) / Math.max(1, T - KB.GUIDE.crawl), 0, 1) : 0, f = act ? hitFlash(svAge(e, 'act')) : (svAge(e, 'tele'), 0);
    ctx.lineJoin = 'round'; ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    glowStroke(act ? DANGER : PAPER, act ? 1 : ramp(c, 0.55, 0.85), (act ? 1.5 * (1 + 0.3 * f) : ramp(c, 0.9, 1.3)), f);
    if (act && e.cut) { // the sent cut: a magenta crescent running the path
      ctx.save(); ctx.translate(e.cut.x, e.cut.y); ctx.rotate(rt * 0.5);
      ctx.beginPath(); ctx.arc(0, 0, KB.RUSH.r, 0.3, Math.PI * 1.7); ctx.arc(-6, 0, KB.RUSH.r - 6, Math.PI * 1.7, 0.3, true); ctx.closePath();
      ctx.fillStyle = DANGER; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
    }
  }
  drawBolas();
  ctx.restore();
}
function drawBolas() { // two magenta orbs on an ink cord with a magenta rim (the Surveyor's in P4, the Slinger's in the side view)
  ctx.save();
  for (const o of s.bolas || []) {
    const c = KB.BOLAS.cord / 2, ax = Math.cos(o.a) * c, ay = Math.sin(o.a) * c;
    if (o.orbs[0] && o.orbs[1]) { ctx.beginPath(); ctx.moveTo(o.x + ax, o.y + ay); ctx.lineTo(o.x - ax, o.y - ay); ctx.strokeStyle = DANGER; ctx.lineWidth = 4.5; ctx.stroke(); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke(); }
    for (const [i, sg] of [[0, 1], [1, -1]]) if (o.orbs[i] && thrownOk('bolas')) { const d = KB.BOLAS.r * 2.6; drawThrown('bolas', o.x + sg * ax, o.y + sg * ay, d, d * 173 / 150, o.a + (sg > 0 ? Math.PI : 0) + rt * 0.15, DANGER); }
    else if (o.orbs[i]) { ctx.beginPath(); ctx.arc(o.x + sg * ax, o.y + sg * ay, KB.BOLAS.r, 0, 7); ctx.fillStyle = DANGER; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke(); }
  }
  ctx.restore();
}
// the beam: two KITE heights wide, hub to page edge. In the tell its edges crawl pale while it follows KITE, then turn
// magenta with a faint fill (under 35%) once it holds; it fires as a solid magenta band with a paper-hot core.
function drawBeam(e) {
  const g = e.line, B = KB.BEAM, act = e.state === 'act', hold = !act && e.t <= B.hold, L = g.len;
  ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(g.a);
  if (act) {
    const w = B.half * (1.03 + 0.05 * Math.sin(rt * 1.3)); // never narrower than what it hits
    ctx.fillStyle = DANGER; ctx.globalAlpha = 0.9; ctx.fillRect(0, -w, L, 2 * w);
    ctx.fillStyle = PAPER; ctx.globalAlpha = 0.85; ctx.fillRect(0, -w * 0.3, L, w * 0.6);
    ctx.globalAlpha = 1; ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -w); ctx.lineTo(L, -w); ctx.moveTo(0, w); ctx.lineTo(L, w); ctx.stroke();
  } else {
    const col = hold ? DANGER : PAPER;
    if (hold) { ctx.fillStyle = DANGER; ctx.globalAlpha = ramp(1 - e.t / B.hold, 0.15, 0.3); ctx.fillRect(0, -B.half, L, 2 * B.half); } // rises to the hit (under 35%)
    const c = hold ? ramp(1 - e.t / B.hold, 0, 1) : 0; // the edges firm up as the hold runs out
    ctx.beginPath(); ctx.moveTo(0, -B.half); ctx.lineTo(L, -B.half); ctx.moveTo(0, B.half); ctx.lineTo(L, B.half); glowStroke(col, hold ? ramp(c, 0.9, 1) : 0.65, hold ? ramp(c, 1.2, 1.6) : 0.9);
  }
  ctx.restore();
}
// each special's own tell on the page, readable with the boss at the screen's edge; it tightens toward the hit tick.
// Gold = parry it, magenta = move.
function drawPageTell(e) {
  if (!e || e.def !== 'surveyor' || e.state !== 'tele' || s.view !== 'angled') return;
  const T = svTele(e) || 1, k = Math.max(0, Math.min(1, 1 - e.t / T)), hx = e.x + e.w / 2, hy = e.y + e.h, beat = (rt >> 2) % 2;
  ctx.save(); ctx.lineCap = 'round';
  if (e.atk === 'lunge' && e.grab) { // the grab: a gold aim line that firms up as it commits
    const a = 0.6 + 0.4 * k, w = 0.9 + 1.1 * k;
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(e.grab.x, e.grab.y); glowStroke(GOLD, a, w);
    ctx.beginPath(); ctx.arc(e.grab.x, e.grab.y, 26 - 16 * k, 0, 7); glowStroke(GOLD, a, w, k > 0.85 ? (k - 0.85) / 0.15 : 0); // a white thread in the ring as it commits
  } else if (e.atk === 'drops' || e.atk === 'spray') { // a ring of beads gathering round the hub, gold or magenta
    const n = e.atk === 'drops' ? 10 : 16, r = 90 - 50 * k; ctx.fillStyle = e.atk === 'drops' ? GOLD : DANGER; ctx.globalAlpha = 0.5 + 0.4 * k;
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + rt * 0.02; ctx.beginPath(); ctx.arc(hx + Math.cos(a) * r, hy + Math.sin(a) * r, 4 + beat, 0, 7); ctx.fill(); }
  } else if (e.atk === 'spiral') { // three magenta arms winding up
    ctx.strokeStyle = DANGER; ctx.lineWidth = 3; ctx.globalAlpha = 0.5 + 0.4 * k;
    for (let j = 0; j < 3; j++) { ctx.beginPath(); for (let i = 0; i <= 12; i++) { const a = j / 3 * Math.PI * 2 + i * 0.18 + rt * 0.08 * (1 + k), r = 30 + i * 6; ctx.lineTo(hx + Math.cos(a) * r, hy + Math.sin(a) * r); } ctx.stroke(); }
  } else if (e.atk === 'bloom') { // magenta petals opening round the hub
    ctx.strokeStyle = DANGER; ctx.lineWidth = 2.5; ctx.globalAlpha = 0.45 + 0.45 * k;
    for (let i = 0; i < KB.BLOOM.seeds; i++) { const a = i / KB.BLOOM.seeds * Math.PI * 2, r = 40 + 50 * k;
      ctx.save(); ctx.translate(hx, hy); ctx.rotate(a); ctx.beginPath(); ctx.ellipse(r * 0.6, 0, r * 0.5, 10 + 6 * k, 0, 0, 7); ctx.stroke(); ctx.restore(); }
  } else if (e.atk === 'bolas') { // the two orbs spun up on their cord at the hub, faster as it nears the throw
    const a = rt * (0.1 + 0.3 * k), c = KB.BOLAS.cord / 2, ax = Math.cos(a) * c, ay = Math.sin(a) * c;
    ctx.globalAlpha = 0.6 + 0.4 * k; ctx.beginPath(); ctx.moveTo(hx + ax, hy + ay); ctx.lineTo(hx - ax, hy - ay); ctx.strokeStyle = DANGER; ctx.lineWidth = 4; ctx.stroke();
    for (const sg of [1, -1]) { ctx.beginPath(); ctx.arc(hx + sg * ax, hy + sg * ay, KB.BOLAS.r, 0, 7); ctx.fillStyle = DANGER; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke(); }
  }
  ctx.restore();
}
function drawBlades() {
  ctx.save();
  for (const k of s.blades || []) {
    const cx = k.x + k.w / 2, f = Math.sign(k.vx) || 1;
    if (thrownOk('crescent')) { // the bone sickle, flying flat, its speed lines trailing; a little taller than its box so the edge reads
      ctx.save(); ctx.translate(cx, k.y + k.h / 2); ctx.scale(f, 1); drawThrown('crescent', 0, 0, k.w, k.h * 1.5, 0, DANGER); ctx.restore(); continue; }
    ctx.beginPath(); ctx.moveTo(cx - f * k.w / 2, k.y); ctx.quadraticCurveTo(cx + f * k.w / 2, k.y + k.h / 2, cx - f * k.w / 2, k.y + k.h);
    ctx.quadraticCurveTo(cx + f * k.w / 4, k.y + k.h / 2, cx - f * k.w / 2, k.y); ctx.closePath();
    ctx.fillStyle = DANGER; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke();
  }
  ctx.restore();
}
// the boss's arrival (user, 2026-11-29): the waves' wires stay taut until it cuts them one by one, nearest first; each
// one flashes where it is cut and its halves whip back to their anchors, pale, and fade. Render-only: the sim has
// already cleared them, so none of this can hurt.
let svCut = null;
const SV_CUT = { first: 24, gap: 7, whip: 22 };
function drawWireCut() {
  if (!svCut) return;
  const d0 = rt - svCut.t0; let live = false;
  svCut.lines.forEach(([x1, y1, x2, y2], i) => {
    const d = d0 - SV_CUT.first - i * SV_CUT.gap;
    if (d < 0) { live = true; drawWires(1, [[x1, y1, x2, y2]]); return; }
    if (i >= svCut.fired) { svCut.fired = i + 1; const mx = (x1 + x2) / 2, my = (y1 + y2) / 2; burst(mx, my, 10, PAPER, 5); fxAdd('shard', mx, my, { r: 20 }); SFX.cut(); shake = Math.max(shake, 5); }
    if (d >= SV_CUT.whip) return; live = true;
    const k = 1 - (1 - d / SV_CUT.whip) ** 3, mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = PAPER; ctx.globalAlpha = 0.85 * (1 - d / SV_CUT.whip); ctx.lineWidth = 2;
    const ex1 = mx + (x1 - mx) * k, ey1 = my + (y1 - my) * k, ex2 = mx + (x2 - mx) * k, ey2 = my + (y2 - my) * k; // the two cut ends
    if (wireArt()) { ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(ex1, ey1); ctx.moveTo(x2, y2); ctx.lineTo(ex2, ey2); ctx.stroke(); drawFray(x1, y1, ex1, ey1); drawFray(x2, y2, ex2, ey2); }
    else { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(ex1, ey1); ctx.moveTo(x2, y2); ctx.lineTo(ex2, ey2); ctx.stroke(); }
    if (d < 6) { const a = Math.atan2(y2 - y1, x2 - x1) + Math.PI / 2, r = 22 * (1 - d / 6); ctx.globalAlpha = 1 - d / 6; ctx.lineWidth = 3; // the slash across it
      ctx.beginPath(); ctx.moveTo(mx - Math.cos(a) * r, my - Math.sin(a) * r); ctx.lineTo(mx + Math.cos(a) * r, my + Math.sin(a) * r); ctx.stroke(); }
    ctx.restore();
  });
  if (!live) svCut = null;
}
function drawReveal2(e) { // pale traces of the wave wires run back into its reel as it arrives (after a boss retry: no wires to cut)
  drawWireCut();
  if (!e || e.def !== 'surveyor' || svReveal < 0 || rt - svReveal > 70 || svCut) return;
  const k = (rt - svReveal) / 70, rx = e.x + e.w / 2, ry = e.y + e.h - 70 - (1 - Math.min(1, (rt - svReveal) / 90)) ** 2 * 120;
  ctx.save(); ctx.strokeStyle = PAPER; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.5 * (1 - k);
  for (const [x1, y1, x2, y2] of Object.values(KB.CHAPTERS[1].wires)) {
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, k2 = Math.min(1, k * 1.6);
    ctx.beginPath(); ctx.moveTo(mx + (rx - mx) * k, my + (ry - my) * k); ctx.lineTo(mx + (rx - mx) * k2, my + (ry - my) * k2); ctx.stroke();
  }
  ctx.restore();
}
