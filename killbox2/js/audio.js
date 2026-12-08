'use strict';
// Sound: synth blips per action and the step-sequencer music. Render-side only (reads sim state, never writes it).

// --- audio: tiny synth blips so every action has a sound
let ac = null;
let masterGain = null, musicGain = null;
function audio() { if (!ac) { ac = new AudioContext(); masterGain = ac.createGain(); masterGain.connect(ac.createDynamicsCompressor()).connect(ac.destination); musicGain = ac.createGain(); musicGain.connect(masterGain); applyVolume(); } if (ac.state === 'suspended') ac.resume(); }
function applyVolume() { if (!masterGain) return; masterGain.gain.value = cfg.muted ? 0 : (cfg.volume / 100) ** 1.6; musicGain.gain.value = (cfg.music / 100) ** 1.6; }
function blip(f0, f1, dur, type, vol, noise, delay = 0, out = masterGain) {
  if (!ac) return;
  const t = ac.currentTime + delay, g = ac.createGain();
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); g.connect(out);
  let src;
  if (noise) {
    const b = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    src = ac.createBufferSource(); src.buffer = b;
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    src.connect(f); f.connect(g);
  } else {
    src = ac.createOscillator(); src.type = type; src.frequency.setValueAtTime(f0, t); src.frequency.exponentialRampToValueAtTime(f1, t + dur); src.connect(g);
  }
  src.start(t); src.stop(t + dur);
}
// telegraph and release sounds per attack. Family = colour: clean bells are gold (parry), harsh low tones are magenta (move).
const bells = (...f) => f.forEach((x, i) => { blip(x, x, 0.22, 'sine', 0.28, false, i * 0.07); blip(x * 1.5, x * 1.5, 0.25, 'sine', 0.12, false, i * 0.07); });
const horn = (f, d) => { blip(f, f * 0.92, d, 'sawtooth', 0.26); blip(f * 1.06, f, d, 'sawtooth', 0.18); };
const TELE_SFX = {
  lunge: () => bells(2200),
  burst: () => bells(1400, 1760, 2100),
  sweep: () => { horn(150, 0.4); [0, 0.12, 0.24].forEach(d => blip(1600, 300, 0.11, '', 0.4, true, d)); },
  floor: () => { horn(65, 0.9); blip(250, 900, 0.9, '', 0.45, true); },
  shock: () => { for (let i = 0; i < 8; i++) blip(i % 2 ? 180 : 240, 180, 0.07, 'square', 0.16, false, i * 0.08); },
  storm: () => { horn(110, 0.7); blip(900, 300, 0.7, 'sawtooth', 0.12); },
  spray: () => { for (let i = 0; i < 5; i++) blip(700 + i * 60, 500, 0.05, 'sawtooth', 0.16, false, i * 0.06); },
  spiral: () => { for (let i = 0; i < 6; i++) blip(500 + i * 130, 900 + i * 130, 0.08, 'sawtooth', 0.12, false, i * 0.06); },
  bomb: () => blip(250, 750, 0.35, 'triangle', 0.3),
  nova: () => { horn(55, 1.4); blip(220, 233, 1.4, 'sawtooth', 0.14); }
};
const ACT_SFX = {
  lunge: () => blip(400, 120, 0.25, '', 0.4, true),
  sweep: () => { blip(1400, 200, 0.5, '', 0.5, true); blip(90, 60, 0.4, 'sawtooth', 0.2); },
  burst: () => bells(1760, 1760),
  spray: () => blip(2400, 300, 0.35, '', 0.4, true),
  bomb: () => blip(200, 500, 0.2, 'triangle', 0.2),
  nova: () => { blip(6000, 80, 1, '', 0.7, true); blip(140, 35, 1.1, 'sawtooth', 0.45); },
  floor: () => blip(800, 100, 1.2, '', 0.45, true),
  shock: () => { blip(60, 60, 1.2, 'sawtooth', 0.25); for (let i = 0; i < 6; i++) blip(5000, 2000, 0.05, '', 0.25, true, i * 0.15); },
  storm: () => { blip(800, 100, 1.2, '', 0.4, true); blip(2400, 300, 0.4, '', 0.35, true); }
};
// wind-up and danger cues the sim has no event for; runs once per sim step
let sizzleAt = -99;
function cueStep() {
  const p = s.players[0];
  if (ashOn() && rt % 130 === 0) blip(250, 700, 0.8, '', 0.12, true); // breath in, breath out; there is no music here
  if (ashOn() && rt % 130 === 65) blip(600, 180, 0.9, '', 0.1, true);
  for (const e of s.enemies) {
    if (e.state === 'tele' && e.atk === 'nova' && (e.t === 45 || e.t === 30 || e.t === 15)) blip(440 + (45 - e.t) * 15, 440, 0.1, 'square', 0.28); // count-in: the hit is the fourth beat
    if (e.type === 'gunner' && e.cd === KB.LASER.aim) blip(180, 1400, KB.LASER.aim / 60, 'sawtooth', 0.14); // whine climbs to the shot
    if (e.type === 'gunner' && e.cd === KB.LASER.lock) blip(1800, 1800, 0.06, 'square', 0.22);
    if (e.type === 'orber' && e.cd === 24) bells(1100, 1400);
    if (e.type === 'bomber' && e.cd === 24) blip(200, 500, 0.35, 'triangle', 0.2);
    if (e.type === 'grunt' && rt - sizzleAt > 22 && Math.hypot(e.x + e.w / 2 - p.x - p.w / 2, e.y + e.h / 2 - p.y - p.h / 2) < 80) { sizzleAt = rt; blip(3500, 1800, 0.12, '', 0.16, true); }
  }
}
// --- music: a small step sequencer that follows the fight (0 calm, 1 wave, 2+ boss phase 1, 2, ...), one score per chapter
// shortcut: synthesized placeholder scores, replace with recorded tracks once they are picked
const hz = n => 41.2 * 2 ** (n / 12); // semitones above low E
const note = (n, dur, type, vol, d, M) => blip(hz(n), hz(n), dur, type, vol, false, d, M);
// a plucked string (Karplus-Strong): a noise burst fed through a delay line one period long, averaged each pass so it
// darkens as it rings. One buffer per note and damping, built once; `bright` 0-1 is how hard it is picked.
const PLUCKS = new Map();
function pluckBuf(n, damp, bright) {
  const key = n + '|' + damp + '|' + bright + '|' + ac.sampleRate;
  if (PLUCKS.has(key)) return PLUCKS.get(key);
  const sr = ac.sampleRate, N = Math.max(2, Math.round(sr / hz(n) - 0.5)), b = ac.createBuffer(1, Math.ceil(sr * 2.5), sr), y = b.getChannelData(0);
  let lp = 0, seed = n * 7919 + 13; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 1073741824 - 1; // seeded: the same pluck every time
  for (let i = 0; i < N; i++) { lp += (rnd() - lp) * (0.25 + 0.75 * bright); y[i] = lp; } // a softer pick is a darker burst
  for (let i = N; i < y.length; i++) y[i] = damp * 0.5 * (y[i - N] + y[i - N - 1 < 0 ? 0 : i - N - 1]);
  let peak = 0; for (let i = 0; i < N * 4; i++) peak = Math.max(peak, Math.abs(y[i]));
  if (peak > 0) for (let i = 0; i < y.length; i++) y[i] /= peak;
  b.rate = hz(n) / (sr / (N + 0.5)); // the delay line rounds to whole samples: playback rate puts it back in tune
  PLUCKS.set(key, b); return b;
}
function pluck(n, dur, vol, d, M, damp = 0.996, bright = 0.6) {
  if (!ac) return;
  const t = ac.currentTime + d, g = ac.createGain(), src = ac.createBufferSource(), f = ac.createBiquadFilter();
  src.buffer = pluckBuf(n, damp, bright); src.playbackRate.value = src.buffer.rate; g.gain.setValueAtTime(vol, t); g.gain.setTargetAtTime(0, t + dur, 0.03); // let it ring, then mute
  f.type = 'lowpass'; f.frequency.value = Math.min(2400, hz(n) * (1.5 + 4 * bright)); f.Q.value = 0.5; // keep the strings under the telegraph bells (1.2-4 kHz)
  src.connect(f); f.connect(g); g.connect(M); src.start(t); src.stop(t + dur + 0.2);
}
const SCORES = [
  { // chapter 1, the forge: driving sawtooth riff in E minor, kicks on the beat, a square lead in the boss
    riff: [0, -1, 0, 12, 0, -1, 3, -1, 0, -1, 0, 10, 0, 7, 3, 2], roots: [0, 0, -4, -2], lead: [0, 7, 12, 15, 14, 12, 7, 3], // -1 = rest
    bpm: level => level > 1 ? 138 + level * 5 : 124,
    play(i, bar, root, level, len, d, M) {
      if (i === 0) { note(root + 24, len * 15, 'triangle', 0.1, d, M); note(root + 31, len * 15, 'triangle', 0.07, d, M); }
      if (level === 0) { if (i === 0 || i === 10) note(root, len * 6, 'triangle', 0.3, d, M); return; }
      if (this.riff[i] >= 0) note(root + this.riff[i], len * 1.6, 'sawtooth', 0.2, d, M);
      if (i % 4 === 0 || (level > 2 && i % 4 === 2)) blip(130, 40, 0.14, 'sine', 0.6, false, d, M);
      if (i === 4 || i === 12) blip(4500, 900, 0.14, '', 0.3, true, d, M);
      if (i % 2 === 0 || level > 3) blip(9000, 6000, 0.03, '', 0.1, true, d, M);
      if (level > 1 && i % 2 === 0) note(root + 36 + this.lead[(i / 2 + bar * 3) % 8], len * 1.8, 'square', level > 2 ? 0.07 : 0.045, d, M);
    } },
  { // chapter 2, the Black Thread: slower and colder, everything plucked like the thread. E Phrygian (the flat second).
    // The hook: E E F E, B C B, A G F E (the thread measured, then the fall home by a half step). Bass and drone follow
    // the roots; the hook stays in E so it rubs against the F bar. The boss adds a half-time pulse, then the hook's echo
    // an octave up (the thread still ringing), then ticks on every step.
    hook: [[0, -1, 0, -1, 1, -1, 0, -1, -1, -1, 7, -1, 8, -1, 7, -1], [5, -1, 3, -1, 1, -1, -1, -1, 0, -1, -1, -1, -1, -1, -1, -1],
           [0, -1, 0, -1, 1, -1, 0, -1, -1, -1, 7, -1, 8, -1, 10, -1], [8, -1, 7, -1, 5, -1, 3, -1, 1, -1, -1, -1, 0, -1, -1, -1]],
    roots: [0, 1, 0, -2],
    bpm: level => level > 1 ? 112 + level * 4 : 104,
    play(i, bar, root, level, len, d, M) {
      if (i === 0) { note(root + 12, len * 15, 'sine', 0.1, d, M); note(root + 19, len * 15, 'sine', 0.045, d, M); } // a cold drone
      if (i === 0 && level > 3) note(root + 25, len * 15, 'sine', 0.03, d, M); // flat ninth on top, late in the fight
      if (i === 6 && bar === 3) pluck(55, 1.6, 0.07, d, M, 0.999, 1); // the wire sings, once every four bars
      if (i % 8 === 4 && (level === 0 || level > 1)) blip(5200, 5200, 0.015, 'sine', level ? 0.07 : 0.06, false, d, M); // the clock
      if (level === 0) { if (i === 0) pluck(root + 12, len * 12, 0.45, d, M, 0.994, 0.3); return; }
      if (i === 0 || i === 6 || i === 8) pluck(root + 12, len * 3, 0.5, d, M, 0.99, 0.35); // bass, dotted
      const h = this.hook[bar][i];
      if (h >= 0) pluck(28 + h, len * 3.5, 0.38 + 0.04 * Math.min(4, Math.max(0, level - 2)), d, M, 0.996, 0.45); // the hook, mid register
      if (level > 2) { const e = this.hook[bar][(i + 13) % 16]; if (e >= 0) pluck(40 + e, len * 2, 0.1 + 0.05 * Math.min(3, level - 3), d, M, 0.997, 0.55); } // echo, 3 steps late, an octave up
      if (level > 4 || (level > 1 && i % 2 === 0)) blip(5200, 5200, 0.012, 'sine', 0.045, false, d, M); // ticks
      if (level > 1 && (i === 0 || i === 8 || (level > 3 && i === 14))) blip(110, 45, 0.25, 'sine', 0.38, false, d, M); // half-time pulse
      if (level > 1 && i === 12) blip(1500, 500, 0.1, '', 0.2, true, d, M);
    } }
];
let mStep = 0, mNext = 0;
function stepMusic() {
  if (!ac || ac.state !== 'running' || ashAt >= 0 || secretOn()) return; // the finales have no music
  const boss = s.enemies.find(e => e.type === 'boss'), level = mode !== 'play' || s.phase === 'break' || s.phase === 'clear' || s.phase === 'dead' ? 0 : boss ? 2 + boss.ph : 1;
  const sc = SCORES[Math.min(s.ch || 0, SCORES.length - 1)], len = 60 / sc.bpm(level) / 4;
  if (mNext < ac.currentTime) mNext = ac.currentTime + 0.05; // first note, or back from a hidden tab
  while (mNext < ac.currentTime + 0.15) {
    const i = mStep % 16, bar = (mStep >> 4) % 4;
    sc.play(i, bar, sc.roots[bar], level, len, mNext - ac.currentTime, musicGain);
    mStep++; mNext += len;
  }
}
const SFX = {
  swing: e => { blip(900, 200, 0.12, '', 0.3, true); if (e.hits) blip(160, 70, 0.12, 'square', 0.25); }, // a whoosh; a chop when it lands
  charge: () => blip(110, 330, 0.75, 'sawtooth', 0.06), // the bolt caster spins up
  shot: e => e.gun === 'bolt' ? (e.full ? (blip(4000, 300, 0.3, '', 0.45, true), blip(220, 60, 0.3, 'square', 0.22)) : blip(2600, 900, 0.08, '', 0.3, true)) : e.gun === 'shotgun' ? blip(3000, 200, 0.25, '', 0.5, true) : e.gun === 'smg' ? blip(2500, 400, 0.06, '', 0.25, true) : blip(1800, 300, 0.1, '', 0.35, true),
  eshot: () => blip(1300, 1000, 0.18, 'sine', 0.2),
  laser: () => { blip(2400, 180, 0.28, 'sawtooth', 0.28); blip(6000, 500, 0.22, '', 0.4, true); },
  hit: e => blip(e.kind === 'boss' ? 180 : 400, 80, 0.06, 'square', 0.12),
  die: e => blip(1200, 60, e.kind === 'boss' ? 1.2 : 0.3, '', 0.5, true),
  hurt: () => blip(200, 50, 0.2, 'sawtooth', 0.3),
  land: () => blip(220, 60, 0.12, '', 0.35, true),
  spawn: () => { blip(160, 900, 0.22, 'sawtooth', 0.12); blip(700, 4000, 0.3, '', 0.25, true); }, // tears open
  jump: () => blip(300, 600, 0.08, 'triangle', 0.15),
  pickup: e => e.kind === 'life' ? [660, 880, 1320].forEach((f, i) => blip(f, f, 0.3, 'triangle', 0.22, false, i * 0.09)) // chime
    : e.kind === 'ammo' ? [0, 0.05, 0.11].forEach(d => blip(3800, 2600, 0.04, 'square', 0.09, false, d)) // rattle
    : [0, 0.13].forEach(d => { blip(2600, 500, 0.07, '', 0.4, true, d); blip(320, 180, 0.07, 'square', 0.14, false, d); }), // rack
  swap: () => blip(800, 800, 0.03, 'square', 0.1),
  empty: () => blip(150, 150, 0.05, 'square', 0.15),
  wave: () => blip(220, 440, 0.4, 'sawtooth', 0.2),
  cleared: () => blip(440, 880, 0.3, 'triangle', 0.25),
  boss: () => blip(80, 40, 1.5, 'sawtooth', 0.35),
  battack: e => (ACT_SFX[e.atk] || (() => {}))(),
  tele: e => (TELE_SFX[e.atk] || TELE_SFX.spray)(), // a new attack without its own sound must not stop the game
  lunge: e => ACT_SFX[e.atk](), // lunge and sweep
  hazard: e => ACT_SFX[e.atk](),
  cutin: () => { blip(400, 5000, 0.16, '', 0.5, true); blip(70, 50, 0.4, 'sawtooth', 0.35); },
  glint: () => { blip(3600, 3600, 0.25, 'sine', 0.25); blip(5400, 5400, 0.3, 'sine', 0.15); },
  execute: () => { if (ashOn()) return SFX.stab(); blip(5000, 100, 0.6, '', 0.7, true); blip(90, 40, 0.9, 'sawtooth', 0.5); blip(180, 60, 0.9, 'square', 0.3); },
  clink: () => blip(2600, 2400, 0.04, 'square', 0.06),
  dodge: () => blip(900, 300, 0.1, '', 0.2, true),
  perfect: () => { blip(400, 1600, 0.25, 'sine', 0.3); blip(1200, 2400, 0.3, 'triangle', 0.2); },
  riposte: () => { blip(2000, 200, 0.3, '', 0.5, true); blip(220, 110, 0.3, 'square', 0.25); },
  parrytry: () => blip(1500, 600, 0.06, '', 0.15, true),
  parry: () => { blip(3000, 2500, 0.25, 'square', 0.3); blip(4500, 4000, 0.35, 'sine', 0.25); blip(6000, 1000, 0.15, '', 0.4, true); },
  stagger: () => { blip(150, 140, 1.4, 'triangle', 0.5); blip(301, 280, 1.4, 'sine', 0.3); },
  phase: () => { blip(60, 200, 1.5, 'sawtooth', 0.4); blip(1500, 50, 1.5, '', 0.4, true); },
  bombhit: e => blip(500 + (8 - e.left) * 120, 500 + (8 - e.left) * 120, 0.05, 'square', 0.12),
  defuse: () => [880, 1320].forEach((f, i) => setTimeout(() => blip(f, f, 0.12, 'triangle', 0.25), i * 60)),
  boom: () => { blip(3000, 200, 0.5, '', 0.5, true); blip(150, 60, 0.6, 'sine', 0.4);
    for (let i = 0; i < 6; i++) setTimeout(() => blip(4000 + Math.random() * 3000, 800, 0.06, '', 0.15, true), 120 + i * 70); }, // crackle
  ashen: () => { blip(60, 900, 1.4, 'sawtooth', 0.18); blip(200, 6000, 1.5, '', 0.4, true); blip(45, 30, 2.5, 'sine', 0.5, false, 1.5); },
  fall: () => { blip(300, 2400, 2.4, '', 0.22, true); blip(1800, 200, 0.5, '', 0.3, true, 0.75); },
  impact: () => { blip(90, 28, 0.7, 'sine', 0.6); blip(900, 60, 0.4, '', 0.4, true); },
  roar: () => { blip(140, 45, 1.3, 'sawtooth', 0.45); blip(700, 90, 1.2, '', 0.4, true); },
  melt: () => { blip(4000, 500, 1.2, '', 0.25, true); blip(160, 40, 1.2, 'triangle', 0.3); },
  clench: () => { blip(240, 60, 0.25, 'square', 0.25); blip(70, 35, 0.6, 'sine', 0.6); },
  burn: () => { blip(700, 3000, 0.8, '', 0.35, true); blip(60, 40, 1, 'sawtooth', 0.15); },
  stab: () => { blip(6000, 900, 0.3, 'triangle', 0.25); blip(1400, 60, 0.5, '', 0.5, true); blip(60, 30, 1.2, 'sine', 0.6); },
  heart: () => { blip(2600, 900, 0.12, 'triangle', 0.25); blip(90, 50, 0.18, 'sine', 0.4); },
  shatter: () => { blip(5000, 300, 0.5, '', 0.5, true); blip(3400, 700, 0.3, 'triangle', 0.25); blip(80, 30, 0.7, 'sawtooth', 0.4); },
  wireform: () => blip(700, 2600, 0.75, 'sine', 0.05), // a thin rising whine as it draws in
  wiretaut: () => { blip(190, 120, 0.5, 'triangle', 0.3); blip(2600, 2200, 0.18, 'square', 0.05); }, // the twang as it snaps
  cut: () => blip(3200, 700, 0.18, '', 0.35, true),
  beam: () => { blip(90, 40, 0.6, 'sawtooth', 0.22); blip(3000, 600, 0.45, '', 0.25, true); }, // a low roar as the band burns
  guide: () => { blip(260, 1900, 0.4, 'sawtooth', 0.1); blip(5000, 2000, 0.3, '', 0.2, true); }, // the saw spins up and races the line
  crescent: () => blip(1400, 260, 0.28, '', 0.3, true), // a whoosh
  lifelost: () => blip(500, 60, 0.8, 'sawtooth', 0.35),
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => blip(f, f, 0.2, 'square', 0.15), i * 120)),
  lose: () => blip(300, 40, 1.2, 'sawtooth', 0.3)
};
