'use strict';
// HUD: lives panel, weapons, wave tag, boss and posture bars. Never writes sim state.

// --- HUD and text style: forged iron plates, ink outlines, display lettering
const FONT_D = n => `italic 900 ${n}px Impact, "Arial Black", sans-serif`, FONT_B = n => `700 ${n}px "Segoe UI", Arial, sans-serif`;
function label(text, x, y, font, col, line = 4) { ctx.font = font; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0b0a0f'; ctx.lineWidth = line; ctx.strokeText(text, x, y); ctx.fillStyle = col; ctx.fillText(text, x, y); }
const FONT_H = n => `700 ${n}px "Segoe Print", "Ink Free", "Bradley Hand", "Comic Sans MS", cursive`;
function drawQuip(text, x, y) { // hand-lettered: every letter sits and leans a little differently (expects textAlign 'center')
  ctx.font = FONT_H(23);
  const chars = [...text], w = chars.map(c => ctx.measureText(c).width);
  let left = x - w.reduce((a, b) => a + b, 0) / 2;
  chars.forEach((c, i) => {
    ctx.save(); ctx.translate(left + w[i] / 2, y + (fxRnd(i, 3) - 0.5) * 3); ctx.rotate((fxRnd(i, 5) - 0.5) * 0.14);
    label(c, 0, 0, FONT_H(23), PAPER, 5); ctx.restore(); left += w[i];
  });
}
function chamfer(x, y, w, h, c) { ctx.beginPath(); ctx.moveTo(x + c, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h - c); ctx.lineTo(x + w - c, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + c); ctx.closePath(); }
function plate(x, y, w, h) { chamfer(x, y, w, h, 6); ctx.fillStyle = '#0f0e13e8'; ctx.fill(); ctx.strokeStyle = '#4a3a36'; ctx.lineWidth = 2; ctx.stroke(); }
function ironBar(x, y, w, h, v, a, b) { // framed bar with a two-tone fill
  chamfer(x, y, w, h, Math.min(4, h / 2)); ctx.fillStyle = '#0b0a0f'; ctx.fill();
  if (v > 0) { ctx.save(); chamfer(x + 2, y + 2, w - 4, h - 4, Math.min(3, h / 3)); ctx.clip(); const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, b); g.addColorStop(1, a); ctx.fillStyle = g; ctx.fillRect(x + 2, y + 2, (w - 4) * Math.min(1, v), h - 4); ctx.restore(); }
  chamfer(x, y, w, h, Math.min(4, h / 2)); ctx.strokeStyle = '#6b5a50'; ctx.lineWidth = 1.5; ctx.stroke();
}
function miniBar(x, y, w, v, col) { ctx.fillStyle = '#0b0a0f'; ctx.fillRect(x - 1, y - 1, w + 2, 6); ctx.fillStyle = '#3a2f2c'; ctx.fillRect(x, y, w, 4); ctx.fillStyle = col; ctx.fillRect(x, y, w * Math.max(0, Math.min(1, v)), 4); }
function lifeIcon(x, y, on) { // crimson cross pendant
  ctx.beginPath(); for (const [a, b] of [[6, 0], [12, 0], [12, 6], [18, 6], [18, 12], [12, 12], [12, 24], [6, 24], [6, 12], [0, 12], [0, 6], [6, 6]]) ctx.lineTo(x + a, y + b); ctx.closePath();
  ctx.fillStyle = on ? CRIMSON : '#2b2326'; ctx.fill(); ctx.strokeStyle = on ? PAPER : '#4a3a36'; ctx.lineWidth = 1.5; ctx.stroke();
}
function drawLivesPanel(lit, total) { // total keeps the slots in place while the finale puts the hearts out
  const p = s.players[0], slots = Math.max(KB.LIVES, total), w = Math.max(slots * 25 + 18, 158);
  plate(10, 10, w, 40 + p.guns.length * 20);
  for (let i = 0; i < slots; i++) lifeIcon(20 + i * 25, 18, i < lit);
  p.guns.forEach((g, i) => {
    const y = 62 + i * 20, on = i === p.cur;
    if (on) { ctx.fillStyle = CRIMSON; ctx.fillRect(18, y - 11, 4, 14); }
    ctx.font = FONT_B(13); ctx.fillStyle = on ? PAPER : '#8d8378'; ctx.textAlign = 'left'; ctx.fillText(g.id.toUpperCase(), 28, y);
    ctx.textAlign = 'right'; ctx.fillText(g.ammo < 0 ? '∞' : g.ammo, 10 + w - 10, y); ctx.textAlign = 'left';
  });
  return { w, h: 40 + p.guns.length * 20 };
}
// each boss's HUD bar: [fill, light, lit phase diamond]. VULKARN burns; the Surveyor is iron and bone, no orange
const BOSS_BAR = { vulkarn: ['#c2410c', AMBER, EMBER], surveyor: ['#5a5e6c', '#cfc6b8', '#9aa0ad'], vise: ['#4d4852', '#d9d2c3', '#8a7a6c'] };
function drawHud(boss, pulse) {
  if (typeof snap3 === 'function') snap3(); // chapter 3: keep this frame without its HUD, for the camera moves (phase3.js)
  if (ashAt >= 0) drawAshPanel(); else if (secretOn()) drawLivesPanel(0, secretLives); else drawLivesPanel(s.lives, s.lives); // the secret phase: the lives just go dark
  if (ashOn()) { if (boss) drawAshPosture(boss); return; }
  const tag = s.phase === 'boss' ? 'FINAL WAVE' : 'WAVE ' + s.wave + ' / ' + arena().waves.length;
  ctx.font = FONT_D(20); const tw = ctx.measureText(tag).width + 26;
  plate(KB.W - 10 - tw, 10, tw, 32); ctx.textAlign = 'center'; ctx.fillStyle = PAPER; ctx.fillText(tag, KB.W - 10 - tw / 2, 33); ctx.textAlign = 'left';
  if (boss) {
    const noHp = boss.def === 'vise'; // the Vise has no HP bar (user, 2026-12-01): a run of challenges; only the posture shows
    const bw = noHp ? 220 : 520, x = (KB.W - bw) / 2, y = 20; // top of the screen, so it never covers the fight; the Vise's is narrow: its masks ride the walls either side (user)
    const noPost = noHp && !boss.finale; // the Vise has no stagger either (user, 2026-12-08): just its name; Padma keeps the bar its kill fills
    plate(x - 12, y - 10, bw + 24, noPost ? 32 : noHp ? 46 : 62);
    label(KB.BOSSES[boss.def].name, x, y + 12, FONT_D(21), PAPER, 3);
    const n = KB.BOSSES[boss.def].phases.length, bar = BOSS_BAR[boss.def] || BOSS_BAR.vulkarn;
    const one = KB.BOSSES[boss.def].bar; // the Vise: one long bar, no pips (each phase is a slice of it)
    for (let i = 0; i < (one ? 0 : n); i++) { // one diamond per phase left
      const cxp = x + bw + 16 - (n - i) * 20, cyp = y + 5, lit = i < n - boss.ph;
      ctx.beginPath(); ctx.moveTo(cxp, cyp - 7); ctx.lineTo(cxp + 7, cyp); ctx.lineTo(cxp, cyp + 7); ctx.lineTo(cxp - 7, cyp); ctx.closePath();
      ctx.fillStyle = lit ? bar[2] : '#2b2326'; ctx.fill(); ctx.strokeStyle = lit ? bar[1] : '#4a3a36'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    if (!noHp) ironBar(x, y + 18, bw, 15, one && !boss.finale ? (one - KB.BOSSES[boss.def].phases.slice(0, boss.ph).reduce((a, q) => a + q.hp, 0) - (boss.max - boss.hp)) / one : boss.hp / boss.max, bar[0], bar[1]);
    if (noPost) return;
    const pm = noHp ? 20 : 60, pw = (bw - 2 * pm) * Math.min(1, boss.posture / KB.DUEL.postureMax), py = y + (noHp ? 22 : 36);
    ctx.fillStyle = '#0b0a0f'; ctx.fillRect(x + pm, py, bw - 2 * pm, 7);
    ctx.fillStyle = boss.state === 'stagger' && pulse ? PAPER : CRIMSON; ctx.fillRect(x + bw / 2 - pw / 2, py + 1, pw, 5);
    ctx.fillStyle = PAPER; ctx.fillRect(x + bw / 2 - 1, py - 1, 2, 9);
  }
}
