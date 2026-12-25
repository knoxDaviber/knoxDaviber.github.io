'use strict';
// The death page (user, 2026-11-29; docs/descent.md Decide 1): the story is told on the loss screen. When the run ends, the
// chapter's manga page pops in panel by panel, one per stage KITE reached (the one he died on included), then the
// game-over panel sits beside it. A Skip button, any key or a click jumps to the finished page. Render-only.
// The pages are one continuing story: from chapter 2 on, the previous chapter's finished page sits beside this one (a spread).
// The art: a 2x2 sheet per chapter (art/prompts-done.md §9.7), set in window.DEATH_PAGES = { <chapter index>: path } by its
// build. A chapter without one goes straight to the game-over panel; the dev hashes show placeholders instead.
const DP_ART = {};
for (const [ch, src] of Object.entries(window.DEATH_PAGES || {})) { const i = new Image(); i.src = asset(src); DP_ART[ch] = i; }
// the secret clear (user, 2026-11-29): a flawless fight that also beats the secret phase shows the whole page, then KITE steps in
// front of it (his face drawn: a special scene)
const DP_KITE = new Image(); if (window.DEATH_KITE) DP_KITE.src = asset(window.DEATH_KITE);
// the ending for now (user, 2026-11-30): beating the last chapter there is shows its whole page, then KITE walks away from it into
// the dark (his back: no face). It moves to the real last chapter as chapters are added.
// chapter 2's secret clear (user, 2026-11-30): after KITE rises, the bandage strips fall off his forearm and the picture turns
// to the same one with the bandage gone and the seam stitched (he was cut and recast). Only once that edit exists.
const DP_SEAM = new Image(); if (window.DEATH_SEAM) DP_SEAM.src = asset(window.DEATH_SEAM);
const DP_SEAM_T = { wait: 30, peel: 14, fall: 70 }, DP_SEAM_CH = 1, DP_WRAP = [0.66, 0.38, 0.77, 0.48]; // wrap box, fractions of the picture
const dpSeam = () => dpWin && s.ch === DP_SEAM_CH && dpOk(DP_SEAM);
const DP_EXIT = new Image(); DP_EXIT.src = asset('assets/out/kite_exit.webp');
const DP_EXIT_T = { fade: 40, walk: 170 };
// Each cell's usable part and where its subject sits (fractions of the cell): the panel is covered from the crop box, with the
// focus point as near its centre as the cover allows. Tuned by eye per chapter sheet. Chapter 2's boss crop stops above the
// floor, so the Surveyor's skirt never shows touching it (user: it floats; the player never sees what is cut).
const DP_CELL = {
  0: [{ f: [0.5, 0.3] }, { f: [0.45, 0.46] }, { f: [0.5, 0.5] }, { f: [0.5, 0.47] }],
  1: [{ f: [0.5, 0.5] }, { f: [0.5, 0.45] }, { f: [0.5, 0.5] }, { crop: [0, 0, 1, 0.84], f: [0.5, 0.5] }],
  2: [{ f: [0.55, 0.62] }, { f: [0.68, 0.35] }, { f: [0.45, 0.55] }, { f: [0.5, 0.62] }] // the chase, the Fist, the ox's ram, the walls closing
};
const DP_T = { first: 24, gap: 40, slam: 10, hold: 55, prev: 10 }; // ticks; prev: the gap between the previous page's panels
const DP_POSE = [['air', 2], ['parry', 0], ['parry', 1], ['hurt', 1]]; // placeholder poses until the art exists
const DP_PANELS = 4;
let dpT = -1, dpN = 0, dpShake = 0, dpSecretSeen = false, dpWin = false, dpExit = false, dpPages = []; // dpSecretSeen: this run opened a secret phase
const dpOn = () => dpT >= 0;
const dpPlaceholder = () => !!DEVHASH;
function dpClear() { dpT = -1; dpN = 0; dpShake = 0; dpSecretSeen = false; dpWin = false; dpExit = false; dpPages = []; }
const dpOk = im => im && im.complete && im.naturalWidth > 0;
const dpRnd = (a, b) => a + Math.random() * (b - a); // cosmetic only: a new page layout every time (user)

// A random page layout of 4 panels in reading order (user: not the same shapes every time). Rows of 1–2 panels with slanted
// cuts and gutters; sometimes one later panel is enlarged and tilted so it breaks over its neighbours.
function dpLayout() {
  const rows = [[1, 2, 1], [2, 2], [1, 1, 2], [2, 1, 1], [1, 2, 1], [2, 1, 1]][Math.random() * 6 | 0], g = 0.022, m = 0.035;
  const wts = rows.map(() => dpRnd(0.75, 1.3)), tot = wts.reduce((a, b) => a + b, 0);
  const lines = [[m, m]]; let yy = m; // each row boundary: its y at the left and at the right edge
  for (let r = 0; r < rows.length - 1; r++) { yy += (1 - 2 * m) * wts[r] / tot; const sl = dpRnd(-0.07, 0.07); lines.push([yy - sl, yy + sl]); }
  lines.push([1 - m, 1 - m]);
  const yAt = (L, x) => L[0] + (L[1] - L[0]) * x, polys = [];
  rows.forEach((k, r) => {
    const T = lines[r], B = lines[r + 1], top = x => yAt(T, x) + (r ? g / 2 : 0), bot = x => yAt(B, x) - (r < rows.length - 1 ? g / 2 : 0);
    if (k === 1) { polys.push([[m, top(m)], [1 - m, top(1 - m)], [1 - m, bot(1 - m)], [m, bot(m)]]); return; }
    const c = dpRnd(0.38, 0.62), lean = dpRnd(-0.16, 0.16), xt = c + lean, xb = c - lean; // one slanted cut through the row
    polys.push([[m, top(m)], [xt - g / 2, top(xt)], [xb - g / 2, bot(xb)], [m, bot(m)]]);
    polys.push([[xt + g / 2, top(xt)], [1 - m, top(1 - m)], [1 - m, bot(1 - m)], [xb + g / 2, bot(xb)]]);
  });
  const pop = Math.random() < 0.55 ? 1 + (Math.random() * 3 | 0) : -1; // the panel that breaks out, if any (never the first)
  return polys.map((p, i) => ({ p, pop: i === pop ? { s: dpRnd(1.06, 1.12), a: dpRnd(-0.05, 0.05) } : null }));
}

// how many panels: the chapter's waves come last before the boss, so earlier panels (chapter 2's arrival) are always shown
function dpReached() {
  const n = arena().waves.length, off = DP_PANELS - 1 - n;
  return s.enemies.some(e => e.type === 'boss') ? DP_PANELS : off + Math.min(n, Math.max(1, s.wave));
}
function dpStart(win) { // true when the page plays; false: straight to the game-over panel. A win plays it after a secret clear or the last chapter
  const art = DP_ART[s.ch], secret = !!win && dpSecretSeen && dpOk(art) && dpOk(DP_KITE), exit = !!win && s.ch === KB.CHAPTERS.length - 1 && dpOk(DP_EXIT);
  if (win && !secret && !exit) return false;
  if (!dpOk(art) && !dpPlaceholder()) return false;
  dpT = 0; dpWin = secret; dpExit = exit; dpN = win ? DP_PANELS : dpReached();
  dpPages = []; // the story so far: the previous chapter's page, finished, then this one
  if (s.ch > 0 && (dpOk(DP_ART[s.ch - 1]) || dpPlaceholder())) dpPages.push({ ch: s.ch - 1, n: DP_PANELS, prev: true, lay: dpLayout() });
  dpPages.push({ ch: s.ch, n: dpN, lay: dpLayout() });
  mode = 'deathpage'; acc = 0; releaseInput(); freeMouse();
  uiEl.replaceChildren(button('Skip', dpSkip)); uiEl.className = 'dpskip'; uiEl.hidden = false;
  return true;
}
const dpLead = () => dpPages.length > 1 ? DP_T.prev * DP_PANELS + 16 : 0; // the previous page fills in quickly first
const dpAt = (pg, i) => pg.prev ? 8 + DP_T.prev * i : dpLead() + DP_T.first + DP_T.gap * i; // when a panel slams in
const DP_KITE_T = { after: 26, rise: 24, hold: 80 }; // KITE steps in after the last panel
const dpKiteAt = () => dpLead() + DP_T.first + DP_T.gap * (dpN - 1) + DP_T.slam + DP_KITE_T.after;
const dpSeamAt = () => dpKiteAt() + DP_KITE_T.rise + DP_SEAM_T.wait;
const dpPageEnd = () => dpWin ? dpKiteAt() + DP_KITE_T.rise + DP_KITE_T.hold + (dpSeam() ? DP_SEAM_T.wait + DP_SEAM_T.fall : 0) : dpLead() + DP_T.first + DP_T.gap * (dpN - 1) + DP_T.slam + DP_T.hold;
const dpEnd = () => dpPageEnd() + (dpExit ? DP_EXIT_T.fade + DP_EXIT_T.walk : 0);
function dpSkip() { if (mode === 'deathpage') { dpT = dpEnd(); dpFinish(); } }
function dpFinish() { uiEl.className = ''; gameOver(); uiEl.classList.add('side'); uiEl.classList.remove('dim'); }
function dpStep() { // one 60 Hz tick
  for (const pg of dpPages) for (let i = 0; i < pg.n; i++) if (dpT === dpAt(pg, i)) { if (pg.prev) SFX.land(); else { SFX.cutin(); dpShake = 12; } }
  if (dpWin && dpT === dpKiteAt()) { SFX.impact(); dpShake = 8; }
  if (dpSeam() && dpT === dpSeamAt()) SFX.land(); // the strips let go
  if (++dpT >= dpEnd()) dpFinish();
}

function dpDraw() {
  if (!dpOn()) return;
  const two = dpPages.length > 1, H = KB.H * (two ? 0.8 : 0.9), W = H * 0.72, gap = 14, side = mode !== 'deathpage';
  const spread = W * dpPages.length + gap * (dpPages.length - 1), cx = side ? KB.W * (two ? 0.36 : 0.3) : KB.W / 2, y0 = (KB.H - H) / 2;
  const sh = dpShake * cfg.shake / 100; dpShake *= 0.82;
  ctx.save(); ctx.setTransform(RS, 0, 0, RS, 0, 0);
  ctx.fillStyle = 'rgba(8,7,11,0.78)'; ctx.fillRect(0, 0, KB.W, KB.H);
  ctx.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);
  dpPages.forEach((pg, j) => dpDrawPage(pg, cx - spread / 2 + j * (W + gap), y0, W, H));
  if (dpWin && dpOk(DP_KITE)) { // KITE rises in front of this chapter's page, standing on its lower edge
    const x0 = cx - spread / 2 + (dpPages.length - 1) * (W + gap);
    const k = Math.max(0, Math.min(1, (dpT - dpKiteAt()) / DP_KITE_T.rise)), e = 1 - (1 - k) ** 3, kh = H * 0.92, kw = kh * DP_KITE.naturalWidth / DP_KITE.naturalHeight;
    const kx = x0 + W / 2 - kw / 2 + W * 0.12, ky = y0 + H + 8 - kh + (1 - e) * 60, st = dpSeam() ? dpT - dpSeamAt() : -1;
    if (k > 0) { ctx.globalAlpha = e; ctx.drawImage(DP_KITE, kx, ky, kw, kh); ctx.globalAlpha = 1; }
    if (st >= 0) { // the bandage peels away: the stitched picture fades in under the falling strips
      ctx.globalAlpha = Math.min(1, st / DP_SEAM_T.peel); ctx.drawImage(DP_SEAM, kx, ky, kw, kh); ctx.globalAlpha = 1;
      const [u0, v0, u1, v1] = DP_WRAP, sw = (u1 - u0) * kw * 1.1, sh = (v1 - v0) * kh / 7;
      for (let i = 0; i < 7; i++) { const d = Math.max(0, st - i * 3), fall = d * d * 0.045, x = kx + (u0 + u1) / 2 * kw + d * (i % 2 ? 0.5 : -0.4), y = ky + (v0 + (v1 - v0) * (i + 0.5) / 7) * kh + fall;
        ctx.save(); ctx.translate(x, y); ctx.rotate(d * 0.045 * (i % 2 ? 1 : -1)); ctx.globalAlpha = Math.max(0, 1 - d / 55);
        ctx.fillStyle = '#d8ccb4'; ctx.fillRect(-sw / 2, -sh / 2, sw, sh); ctx.strokeStyle = 'rgba(60,48,40,0.8)'; ctx.lineWidth = 1; ctx.strokeRect(-sw / 2, -sh / 2, sw, sh); ctx.restore(); }
      ctx.globalAlpha = 1;
    }
  }
  if (dpExit) { // the ending: the pages sink into the dark and KITE walks away, smaller and higher as he goes
    const t = dpT - dpPageEnd(), k = Math.max(0, Math.min(1, t / DP_EXIT_T.fade)), w = Math.max(0, Math.min(1, (t - DP_EXIT_T.fade * 0.5) / DP_EXIT_T.walk));
    if (k > 0) {
      ctx.fillStyle = `rgba(8,7,11,${0.9 * k})`; ctx.fillRect(-20, -20, KB.W + 40, KB.H + 40);
      const e = w * (2 - w), kh = KB.H * 0.86 * (1 - 0.22 * e), kw = kh * DP_EXIT.naturalWidth / DP_EXIT.naturalHeight;
      ctx.globalAlpha = k * (1 - 0.35 * e); ctx.drawImage(DP_EXIT, cx - kw / 2, KB.H * 0.96 - kh - KB.H * 0.06 * e, kw, kh); ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
}
function dpDrawPage(pg, x0, y0, W, H) {
  ctx.fillStyle = PAPER; ctx.fillRect(x0, y0, W, H);
  const art = DP_ART[pg.ch], ok = dpOk(art), order = [...pg.lay.keys()].sort((a, b) => !!pg.lay[a].pop - !!pg.lay[b].pop); // a breaking panel draws last
  for (const i of order) {
    if (i >= pg.n) continue;
    const k = Math.min(1, (dpT - dpAt(pg, i)) / DP_T.slam);
    if (k < 0) continue;
    const { p, pop } = pg.lay[i], pts = p.map(([u, v]) => [x0 + u * W, y0 + v * H]), xs = pts.map(q => q[0]), ys = pts.map(q => q[1]);
    const bx = Math.min(...xs), by = Math.min(...ys), bw = Math.max(...xs) - bx, bh = Math.max(...ys) - by, mx = bx + bw / 2, my = by + bh / 2;
    const sc = (1 + 0.4 * (1 - k) ** 2) * (pop ? pop.s : 1);
    ctx.save(); ctx.globalAlpha = k; ctx.translate(mx, my); if (pop) ctx.rotate(pop.a); ctx.scale(sc, sc); ctx.translate(-mx, -my);
    const outline = () => { ctx.beginPath(); pts.forEach(([x, y], j) => j ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); };
    if (pop) { ctx.save(); ctx.translate(5, 6); outline(); ctx.fillStyle = 'rgba(11,10,15,0.55)'; ctx.fill(); ctx.restore(); } // it sits above the page
    outline(); ctx.save(); ctx.clip();
    if (ok) {
      const C = (DP_CELL[pg.ch] || [])[i] || {}, [c0, c1, c2, c3] = C.crop || [0, 0, 1, 1], [fx, fy] = C.f || [0.5, 0.5];
      const cell = art.naturalWidth / 2, sx = (i % 2) * cell + c0 * cell, sy = (i >> 1) * cell + c1 * cell, sw = (c2 - c0) * cell, shh = (c3 - c1) * cell;
      const f = Math.max(bw / sw, bh / shh), fxp = (fx - c0) / (c2 - c0), fyp = (fy - c1) / (c3 - c1);
      const dx = Math.min(bx, Math.max(bx + bw - sw * f, mx - fxp * sw * f)), dy = Math.min(by, Math.max(by + bh - shh * f, my - fyp * shh * f)); // focus centred, panel covered
      ctx.drawImage(art, sx, sy, sw, shh, dx, dy, sw * f, shh * f);
    } else dpPlaceholderPanel(i, bx, by, bw, bh, mx, my);
    if (k < 1 && cfg.flashes) { ctx.fillStyle = `rgba(255,255,255,${0.7 * (1 - k)})`; ctx.fillRect(bx, by, bw, bh); }
    ctx.restore();
    outline(); ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = pop ? 5 : 4; ctx.stroke();
    ctx.restore();
  }
}
function dpPlaceholderPanel(i, bx, by, bw, bh, mx, my) { // ink hatch and KITE, big, until the chapter's sheet exists
  ctx.fillStyle = '#2a2730'; ctx.fillRect(bx, by, bw, bh);
  ctx.strokeStyle = 'rgba(239,233,221,0.12)'; ctx.lineWidth = 1;
  for (let x = bx - bh; x < bx + bw; x += 7) { ctx.beginPath(); ctx.moveTo(x, by + bh); ctx.lineTo(x + bh, by); ctx.stroke(); }
  const [pose, f] = DP_POSE[i], z = Math.min(2.6, bh / 70);
  ctx.save(); ctx.translate(mx, my + 34 * z); ctx.scale(z, z); sprite(pose, f, 0, 0, i % 2 === 1); ctx.restore();
}
uiEl.addEventListener('mousedown', e => { if (mode === 'deathpage' && e.target === uiEl) dpSkip(); }); // a click anywhere but the button skips too
