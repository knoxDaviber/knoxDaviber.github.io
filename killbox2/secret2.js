// The Surveyor's secret phase (M6, build-ch2.md; docs/boss2.md "5 Secret"): the void freezes into paper-white ice. Each
// cut (a magenta guide's line, a beam) slits the ice open onto one panel of the death page beneath, in low-contrast grey
// ink so gold and magenta still read. On the kill the panel stands whole, then the bandage beat: the strips fall from the
// forearm and black stitches show. Renderer only: it reads the sim and never writes it.
// The panel is a placeholder drawn in code until the death page art (deathpage_2) is built.
const SECRET = { slit: 14, whole: 30, beat: 120, end: 230, scale: 2, ice: '#e8ecf1', void: '#cfd5de', ink: '#a3a9b4' };
const ARM = { x0: 230, y0: 640, x1: 690, y1: 300, w: 92 }; // the placeholder forearm across the page, wrist to fist
let secretAt = -1, secretKill = -1, secretLives = 0, secretMask = null, secretView = null, secretDirty = true, secretPanel = null;
const secretOn = () => secretAt >= 0;
function secretClear() { secretAt = secretKill = -1; secretMask = secretView = null; secretDirty = true; }
const plane2 = () => arena().plane || { x1: KB.W, y1: KB.H };
// the real panel: once build_ch2.py makes it, assets/out/ch2.js sets DEATHPAGE_2 to its path (no request till then)
const SECRET_IMG = new Image(); if (window.DEATHPAGE_2) SECRET_IMG.src = asset(window.DEATHPAGE_2);
function canvas2(w, h) { return Object.assign(document.createElement('canvas'), { width: w, height: h }); }

function startSecret2(e) {
  secretAt = rt; secretKill = -1; secretLives = e.lives || 0; secretDirty = true;
  const B = plane2(), S = SECRET.scale; secretMask = canvas2(B.x1 * S, B.y1 * S); secretView = canvas2(B.x1 * S, B.y1 * S);
  shake = Math.max(shake, 18); flash = Math.max(flash, 10);
}
function secretEvent(e) {
  if (e.t === 'secret') startSecret2(e);
  if (!secretOn()) return;
  const b = s.enemies.find(q => q.type === 'boss');
  if ((e.t === 'guide' || e.t === 'beam') && b && b.line) secretCut(b.line); // the cut opens the ice along its whole line
  if (e.t === 'die' && e.kind === 'boss') secretKill = rt;
}
function secretCut(g) {
  const S = SECRET.scale, x = secretMask.getContext('2d');
  x.save(); x.scale(S, S); x.lineCap = 'round'; x.strokeStyle = '#fff'; x.lineWidth = SECRET.slit;
  x.beginPath(); x.moveTo(g.x, g.y); x.lineTo(g.x + Math.cos(g.a) * g.len, g.y + Math.sin(g.a) * g.len); x.stroke(); x.restore();
  secretDirty = true;
}

// the placeholder panel: KITE's bandaged forearm and fist in grey ink, hatched, on the paper under the ice
function armAt(t) { return [ARM.x0 + (ARM.x1 - ARM.x0) * t, ARM.y0 + (ARM.y1 - ARM.y0) * t]; }
function panel2() {
  if (SECRET_IMG.complete && SECRET_IMG.naturalWidth) return SECRET_IMG;
  if (secretPanel) return secretPanel;
  const B = plane2(), S = SECRET.scale, c = canvas2(B.x1 * S, B.y1 * S), x = c.getContext('2d');
  x.scale(S, S); x.fillStyle = '#dde1e7'; x.fillRect(0, 0, B.x1, B.y1);
  x.strokeStyle = SECRET.ink; x.lineCap = 'round'; x.lineJoin = 'round';
  x.lineWidth = 1; x.globalAlpha = 0.55; // loose hatching over the whole panel
  for (let i = -B.y1; i < B.x1; i += 11) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + B.y1 * 0.6, B.y1); x.stroke(); }
  x.globalAlpha = 1;
  const a = Math.atan2(ARM.y1 - ARM.y0, ARM.x1 - ARM.x0), L = Math.hypot(ARM.x1 - ARM.x0, ARM.y1 - ARM.y0);
  x.save(); x.translate(ARM.x0, ARM.y0); x.rotate(a);
  x.fillStyle = '#d2d7de'; x.lineWidth = 4; // the forearm
  x.beginPath(); x.moveTo(-40, -ARM.w * 0.42); x.lineTo(L * 0.92, -ARM.w * 0.5); x.lineTo(L * 0.92, ARM.w * 0.5); x.lineTo(-40, ARM.w * 0.42); x.closePath(); x.fill(); x.stroke();
  x.beginPath(); x.ellipse(L, 0, ARM.w * 0.72, ARM.w * 0.62, 0, 0, 7); x.fill(); x.stroke(); // the fist
  for (let i = -1; i <= 1; i++) { x.beginPath(); x.moveTo(L + 10, i * 22); x.lineTo(L + ARM.w * 0.66, i * 26); x.stroke(); } // knuckles
  x.lineWidth = 2.5; // the bandage wraps
  for (let i = 0; i < 9; i++) { const u = 0.3 + i * 0.065; x.beginPath(); x.moveTo(L * u - 14, -ARM.w * 0.48); x.lineTo(L * u + 14, ARM.w * 0.48); x.stroke(); }
  x.restore();
  return secretPanel = c;
}
function composeSecret() { // the panel through the slits, cached until a new cut lands
  if (!secretDirty) return secretView;
  const x = secretView.getContext('2d'); x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, secretView.width, secretView.height);
  x.drawImage(panel2(), 0, 0, secretView.width, secretView.height); x.globalCompositeOperation = 'destination-in'; x.drawImage(secretMask, 0, 0);
  x.globalCompositeOperation = 'source-over'; secretDirty = false; return secretView;
}

// the frozen page, drawn in the page transform over the dark world (it replaces the walkway light)
function drawSecretPage(off, k) {
  if (!secretOn() || !secretMask) return;
  const B = plane2(), m = Math.min(1, (rt - secretAt) / 40); // it freezes over in under a second
  ctx.save(); ctx.globalAlpha = m; ctx.fillStyle = SECRET.void; ctx.fillRect(-600, -600, B.x1 + 1200, B.y1 * k + off + 1200);
  ctx.translate(0, off); ctx.scale(1, k);
  ctx.fillStyle = SECRET.ice; ctx.fillRect(0, 0, B.x1, B.y1);
  ctx.strokeStyle = '#f7f9fb'; ctx.lineWidth = 1; ctx.globalAlpha = m * 0.7; // frost scratches
  for (let i = 0; i < 26; i++) { const x0 = (i * 211) % B.x1, y0 = (i * 137) % B.y1; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + 60 + (i % 5) * 18, y0 + 14 - (i % 3) * 12); ctx.stroke(); }
  ctx.globalAlpha = m;
  const whole = secretKill >= 0 ? Math.min(1, (rt - secretKill) / SECRET.whole) : 0;
  ctx.drawImage(composeSecret(), 0, 0, B.x1, B.y1);
  if (whole > 0) { ctx.globalAlpha = whole; ctx.drawImage(panel2(), 0, 0, B.x1, B.y1); ctx.globalAlpha = 1; drawBandageBeat(); }
  ctx.restore();
}
// after the panel stands whole: the bandage strips fall from the forearm and the stitches show, one by one
function drawBandageBeat() {
  const t = rt - secretKill - SECRET.beat; if (t < 0) return;
  const a = Math.atan2(ARM.y1 - ARM.y0, ARM.x1 - ARM.x0);
  ctx.save(); ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) { // the strips: paper, falling and turning as they go
    const d = Math.max(0, t - i * 4), [x, y] = armAt(0.3 + i * 0.065), fall = d * d * 0.05;
    ctx.save(); ctx.translate(x + d * 0.6, y + fall); ctx.rotate(a + Math.PI / 2 + d * 0.05 * (i % 2 ? 1 : -1)); ctx.globalAlpha = Math.max(0, 1 - d / 70);
    ctx.fillStyle = PAPER; ctx.strokeStyle = SECRET.ink; ctx.lineWidth = 1.5; ctx.fillRect(-ARM.w / 2, -6, ARM.w, 12); ctx.strokeRect(-ARM.w / 2, -6, ARM.w, 12); ctx.restore();
  }
  ctx.globalAlpha = 1; ctx.strokeStyle = INK; ctx.lineWidth = 3; // black stitches down the arm
  const n = Math.min(10, Math.floor((t - 20) / 5));
  for (let i = 0; i < n; i++) { const [x, y] = armAt(0.28 + i * 0.06), c = Math.cos(a), s2 = Math.sin(a), h = 16;
    ctx.beginPath(); ctx.moveTo(x - s2 * h, y + c * h); ctx.lineTo(x + s2 * h, y - c * h); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - c * 6 - s2 * 6, y - s2 * 6 + c * 6); ctx.lineTo(x + c * 6 + s2 * 6, y + s2 * 6 - c * 6); ctx.stroke(); }
  ctx.restore();
}
// the paper-white tint over the world in screen space: the chapter runs dark, then lit, then white
function drawSecretTint() {
  if (!secretOn()) return;
  const m = Math.min(1, (rt - secretAt) / 40) * 0.12;
  ctx.save(); ctx.setTransform(RS, 0, 0, RS, 0, 0); ctx.fillStyle = `rgba(240,244,248,${m})`; ctx.fillRect(0, 0, KB.W, KB.H); ctx.restore();
}
const secretHold = () => secretKill >= 0 ? SECRET.end : 0; // extra ticks before the win screen
