'use strict';
// The game shell: canvas, input, camera, tutorial, event reactions, the fixed 60 Hz loop and draw().
// It drives KB.step with inputs and shell commands (ctl) and never writes sim state itself. Boot is at the end of index.html.
const cv = document.getElementById('c'), ctx = cv.getContext('2d');
let RS = 1; // render scale: draw at display resolution (max 2x = 1080p) so inked sprites stay sharp
function fit() { const k = Math.min(innerWidth / KB.W, innerHeight / KB.H); RS = Math.max(1, Math.min(cfg.quality === 'high' ? 2 : 1, k * (devicePixelRatio || 1))); cv.width = Math.round(KB.W * RS); cv.height = Math.round(KB.H * RS); cv.style.width = KB.W * k + 'px'; cv.style.height = KB.H * k + 'px'; cv.style.marginTop = (innerHeight - KB.H * k) / 2 + 'px'; uiFit(k, (innerHeight - KB.H * k) / 2, (innerWidth - KB.W * k) / 2); dirty = true; }
addEventListener('resize', fit); fit();

// --- input (sampled once per tick into a plain object: that object is what goes over the wire later)
const keys = {}, mouse = { x: 480, y: 270 };
addEventListener('keydown', e => { audio(); if (uiKey(e)) return; keys[e.code] = true; });
addEventListener('keyup', e => keys[e.code] = false);
const inside = (v, max) => Math.max(0, Math.min(max, v));
addEventListener('mousemove', e => {
  const r = cv.getBoundingClientRect(), k = KB.W / r.width, held = document.pointerLockElement === cv;
  mouse.x = inside(held ? mouse.x + e.movementX * k : (e.clientX - r.left) * k, KB.W);
  mouse.y = inside(held ? mouse.y + e.movementY * k : (e.clientY - r.top) * k, KB.H);
});
cv.addEventListener('mousedown', e => { audio(); if (mode === 'entry2') { grabMouse(); skipEntry(); } if (mode === 'drop') { grabMouse(); skipDrop(); } else if (mode === 'play') skipPage(); if (mode === 'play') { grabMouse(); keys['Mouse' + e.button] = true; } });
addEventListener('mouseup', e => { keys['Mouse' + e.button] = false; });
addEventListener('contextmenu', e => e.preventDefault()); // whole page, including the bars around the canvas
let wheel = false; cv.addEventListener('wheel', e => { if (mode === 'play') wheel = true; e.preventDefault(); }, { passive: false });
// --- camera: close follow (metroidvania framing), leans toward the aim, wider in the boss fight, clamped to the arena.
const ZOOM = 1.75, ZOOM_BOSS = 1.4, LOOK = 70;
const cam = { x: KB.W / 2, y: KB.H / 2, z: ZOOM };
const toWorldX = sx => cam.x + (sx - KB.W / 2) / cam.z, toWorldY = sy => cam.y + (sy - KB.H / 2) / cam.z;
const toScreen = (x, y) => [(x - cam.x) * cam.z + KB.W / 2, (y - cam.y) * cam.z + KB.H / 2];
function updateCam() {
  const p = s.players[0], boss = s.enemies.some(e => e.type === 'boss');
  cam.z += ((boss ? ZOOM_BOSS : ZOOM) - cam.z) * 0.05;
  const tx = s.vise && s.view === 'side' && boss ? (s.vise.l + s.vise.r) / 2 : p.x + p.w / 2 + Math.cos(p.aim) * LOOK, ty = p.y + p.h / 2 - 30 + Math.sin(p.aim) * LOOK * 0.6;
  cam.x += (tx - cam.x) * 0.12; cam.y += (ty - cam.y) * 0.12;
  const hw = KB.W / 2 / cam.z, hh = KB.H / 2 / cam.z;
  cam.x = Math.max(hw, Math.min((arena().width || KB.W) - hw, cam.x)); cam.y = Math.max(s.vise && s.view === 'side' ? -120 : hh, Math.min(KB.H - hh, cam.y)); // the Throat is tall: the camera climbs with KITE
}
// arrows use the colour language: an enemy winding up shows how to answer it
function arrowCol(e) { return e.type === 'gunner' && (e.beam > 0 || e.cd <= KB.LASER.aim) ? DANGER : e.state === 'tele' && e.atk !== 'bomb' && !svHidden(e) ? (TELL.gold.includes(e.atk) ? GOLD : DANGER) : PAPER; }
function offscreenArrows() { // threats outside the view get an arrow on the screen edge
  const M = 22, things = [...s.enemies.map(e => [e.x + e.w / 2, e.y + e.h / 2, arrowCol(e)]), ...s.bombs.map(k => [k.x + 10, k.y + 10, EMBER]), ...s.bullets.filter(b => b.team === 'e').map(b => [b.x, b.y, b.refl ? GOLD : DANGER, 0.55])];
  for (const [x, y, col, size = 1] of things) {
    const [sx, sy] = toScreen(x, y);
    if (sx > 0 && sx < KB.W && sy > 0 && sy < KB.H) continue;
    const ex = Math.max(M, Math.min(KB.W - M, sx)), ey = Math.max(M, Math.min(KB.H - M, sy)), a = Math.atan2(sy - ey, sx - ex);
    ctx.save(); ctx.translate(ex, ey); ctx.rotate(a); ctx.scale(size, size);
    ctx.beginPath(); for (const [u, v] of [[15, 0], [-9, -10], [-4, 0], [-9, 10]]) ctx.lineTo(u, v); ctx.closePath(); inked(col, 2); ctx.restore();
  }
}
function readInput(p) {
  const inp = { left: actionHeld('left'), right: actionHeld('right'), jump: actionHeld('jump'), down: actionHeld('down'),
    shoot: actionHeld('shoot'), parry: actionHeld('parry'), dodge: actionHeld('dodge'), swap: actionHeld('swap') || wheel, execute: actionHeld('execute'),
    aim: s.view === 'run' ? (mouse.x < KB.W / 2 ? Math.PI : 0) : s.view === 'angled' ? planeAim(p) : Math.atan2(toWorldY(mouse.y) - (p.y + KB.SHOULDER), toWorldX(mouse.x) - (p.x + p.w / 2)),
    aimD: Math.hypot(toWorldY(mouse.y) - (p.y + KB.SHOULDER), toWorldX(mouse.x) - (p.x + p.w / 2)) }; // the Fist flies to the cursor
  if (s.view === 'run') Object.assign(inp, runAimAt(mouse.x, mouse.y)); // the run: the Fist flies to the road point under the cursor
  wheel = false; return inp;
}

// --- colour language (docs/art/README.md): gold = parry, magenta = danger, cyan = sent back. Nothing else uses them.
const GOLD = '#ffd23f', DANGER = '#ff2bd6', CYAN = '#3ff2ff', CRIMSON = '#d81b3c', PAPER = '#efe9dd', AMBER = '#ffb02e', EMBER = '#ff6a1a';
// how each attack warns: gold = parry it, magenta = move; `zone` attacks light the floor or the ledges
const TELL = { gold: ['lunge', 'burst', 'guideG', 'drops', 'horn'], magenta: ['sweep', 'nova', 'guideM', 'beam', 'mark', 'crescent', 'stamp'], zone: ['floor', 'shock', 'storm'] };
const BOSS_DRAW = { vulkarn: (e, pulse) => drawBoss(e, pulse), surveyor: (e, pulse) => drawSurveyor(e, pulse), vise: (e, pulse) => drawVise(e, pulse) }; // each boss's art (art.js, art2.js)
const isDuel = e => e.type === 'boss' || !!KB.DUELISTS[e.type];
const arena = () => KB.CHAPTERS[s.ch];

// --- visual feedback (render-only, never touches sim state)
let deaths = null; // quip.js: one per run, it words the line under the restart banner
let pops = [], trail = [], parts = [], shake = 0, flash = 0, wflash = 0, banner = { text: '', t: 0 }, hitstop = 0;
function burst(x, y, n, col, sp) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = Math.random() * sp; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, life: 20 + Math.random() * 20, col }); } }
// --- tutorial: instructions stuck to the floor. Basics gate wave 1; each new enemy's sign stays until one of that type dies.
let tut = 0; const learned = new Set();
const signKey = a => `[${codeName(cfg.binds[a].find(Boolean))}]`; // the main binding only, drawn as a keycap
const LESSONS = { // one short line each, so the sign never resizes mid-fight
  grunt: () => ['CINDERLING', `${signKey('shoot')} before it touches you`],
  gunner: () => ['SPITTER', `Sidestep the line or dash ${signKey('dodge')}`],
  orber: () => ['LANTERN', `Parry the orb back ${signKey('parry')}`],
  bomber: () => ['KILN', `Shoot the bomb ${signKey('shoot')}`],
  brute: e => ['ANVIL', e.state === 'stagger' ? `Get close ${signKey('execute')}` : `Parry gold ${signKey('parry')}`],
  reaver: e => ['BRAND', e.state === 'stagger' ? `Get close ${signKey('execute')}` : `Parry gold ${signKey('parry')}  Jump magenta`]
};
function basicsLesson() {
  if (tut === 0) return ['MOVE', `${signKey('left')} ${signKey('right')}`];
  if (tut === 1) return ['DOUBLE JUMP', `${signKey('jump')} twice`];
  return ['SHOOT', signKey('shoot')];
}
function lesson() {
  if (!cfg.tutorial || !s || s.ch) return null; // the tutorial belongs to chapter 1
  if (s.wave === 0 && tut < 3) return basicsLesson();
  const e = s.enemies.find(x => LESSONS[x.type] && !learned.has(x.type));
  return e ? LESSONS[e.type](e) : null;
}
let hurry = false; // the tutorial let go: tell the sim once
// Dev shortcuts (play-testing; the list is in docs/todo.md). '#w2', '#p3', '#end' ... are chapter 1; '#ch2w2', '#ch2p4' ...
// are chapter 2. Old names still work: #boss, #ashen, #ch2, #boss2, #angled, #secret2. '#leave' plays chapter 1's ending
// into chapter 2; '#entry2' the thread entry; '#leave2' chapter 2's ending into chapter 3; '#entry3' the crack entry.
const DEVHASH = (() => {
  const h = location.hash.slice(1), old = { ch3: [2, null], ch3run: [2, 'run'], boss: [0, 'boss'], ashen: [0, 'ashen'], ch2: [1, null], boss2: [1, 'boss'], angled: [1, 'angled'], secret2: [1, 'secret2'], leave: [0, null], entry2: [1, null], leave2: [1, null], entry3: [2, null] };
  if (old[h]) return { ch: old[h][0], dev: old[h][1], name: h };
  const m = /^(ch2|ch3)?(w[1-3]|p[1-5]|boss|end|ashen|fin)(dead)?$/.exec(h); // a 'dead' suffix: no spare lives (the death page, fast)
  return m ? { ch: m[1] === 'ch3' ? 2 : m[1] ? 1 : 0, dev: m[2] + (m[3] ? ':dead' : ''), name: h } : null;
})();
const DEV = DEVHASH ? DEVHASH.dev : null;
const bossName = () => { const b = s.enemies.find(e => e.type === 'boss'); return b ? KB.BOSSES[b.def].name : ''; };
function stepTutorial() { // advances the tutorial and returns this tick's shell commands for KB.step (the renderer never writes sim state)
  if (tut === 0 && Math.abs(s.players[0].vx) > 2) tut = 1;
  const ctl = { hold: cfg.tutorial && s.ch === 0 && s.wave === 0 && tut < 3, hurry, dev: DEV, devGuns: !!DEV }; // dev jumps start with the chapter's guns (user: test the Fist)
  hurry = false;
  return ctl;
}
function drawFloorSign() { // sticks to the floor, and stays on screen if the camera climbs above it
  const L = lesson();
  if (!L) return;
  const [title, text] = L, bits = text.split(/(\[[^\]]+\])/).filter(Boolean);
  ctx.font = FONT_D(14); const nw = ctx.measureText(title).width;
  ctx.font = FONT_B(13); const widths = bits.map(q => q[0] === '[' ? ctx.measureText(q.slice(1, -1)).width + 14 : ctx.measureText(q).width);
  const w = nw + widths.reduce((m, n) => m + n, 0) + 50, ht = 28, y = Math.min(KB.H - ht - 6, toScreen(0, KB.FLOOR_Y)[1] + 26);
  let x = (KB.W - w) / 2;
  plate(x, y, w, ht);
  ctx.font = FONT_D(14); ctx.fillStyle = PAPER; ctx.fillText(title, x + 16, y + 19); x += nw + 34;
  ctx.font = FONT_B(13);
  bits.forEach((q, i) => {
    if (q[0] === '[') { chamfer(x, y + 5, widths[i], 18, 3); ctx.fillStyle = PAPER; ctx.fill(); ctx.fillStyle = INK; ctx.fillText(q.slice(1, -1), x + 7, y + 18.5); }
    else { ctx.fillStyle = '#cfc6b8'; ctx.fillText(q, x, y + 18.5); }
    x += widths[i];
  });
}
// one-shot body animations (frame lengths in ticks), started from sim events
const ONE = { parry_hit: [6, 12], perfect: [10], execute: [6, 6, 8, 10], hurt: [6, 20], respawn: [10, 10], flip: [4, 4, 5], land: [6] };
let one = null, rt = 0, lastShot = -99, winAt = 0, wasGround = true, wasVy = 0;
const play = name => { one = { name, at: rt }; };
function animEvent(e) {
  if (e.t === 'swing') { lastSwing = rt; shake = Math.max(shake, e.hits ? 5 : 1); }
  if (e.t === 'shot') { lastShot = rt; one = null; if (tut === 2) { tut = 3; hurry = true; } }
  if (e.t === 'hit') { const m = s.enemies.find(x => x.x + x.w / 2 === e.x && x.y + x.h / 2 === e.y); if (m) mobHit.set(m, rt); }
  if (e.t === 'die') learned.add(e.kind);
  if (e.t === 'die' && e.kind === 'boss' && s.ch === 1) startBand(3, 70, true); // the band is the Surveyor's art
  if (e.t === 'die' && e.kind === 'boss') bossDeath = { x: e.x, feet: e.y + 45, at: rt + (cutin && cutin.ash ? cutin.end - cutin.shot : 0), ...bossLast };
  if (e.t === 'dodge' || e.t === 'parrytry') one = null;
  if (e.t === 'parry') play('parry_hit');
  if (e.t === 'perfect') play('perfect');
  if (e.t === 'execute') { play(ashOn() ? 'parry_hit' : 'execute'); if (cutin && !ashOn()) one.at -= ONE.execute[0]; } // the cut-in was the wind-up
  if (e.t === 'hurt') play('hurt');
  if (e.t === 'jump' && s.players[0].jumps === 0) { play('flip'); if (tut === 1) tut = 2; }
  if (e.t === 'win') winAt = rt;
}
function react(e) {
  animEvent(e);
  wireEvent(e); surveyorEvent(e); secretEvent(e); padmaEvent(e);
  fxEvent(e);
  (SFX[e.t] || (() => {}))(e);
  if (e.t === 'shot') shake = Math.max(shake, e.gun === 'shotgun' || (e.gun === 'bolt' && e.full) ? 6 : 2);
  if (e.t === 'die') { if (e.kind === 'boss') { burst(e.x, e.y, 60, INK, 9); burst(e.x, e.y, 60, EMBER, 9); } shake = e.kind === 'boss' ? 25 : 8; hitstop = Math.max(hitstop, e.kind === 'boss' ? 30 : 3); }
  if (e.t === 'hurt') { flash = 14; shake = 14; hitstop = 20; burst(e.x, e.y, 18, INK, 6); burst(e.x, e.y, 12, CRIMSON, 6); }
  if (e.t === 'lifelost') banner = { text: (e.boss ? 'PHASE RESTART' : 'WAVE RESTART') + ' · ' + e.left + ' left', t: 120, quip: true };
  if (e.t === 'parry') { shake = 12; hitstop = e.run ? 0 : 10; burst(e.x, e.y, 14, GOLD, 7); burst(e.x, e.y, 8, PAPER, 5); }
  if (e.t === 'rthrow') runThrew(e.from);
  if (e.t === 'rhit' || e.t === 'rsmack') { runHitBack(e.side); shake = Math.max(shake, e.t === 'rsmack' ? 9 : 5); } // a skull hits it back, or the other one smacks it
  // the run: no freeze on its hits (user, 2026-12-08: a little freeze every time); the speed shows in the balls
  if (e.t === 'rhitskull' || e.t === 'rsmashhit') { runHitBack(e.side); shake = Math.max(shake, e.t === 'rsmashhit' ? 16 : 10); }
  if (e.t === 'rsmash' || e.t === 'walloff' || e.t === 'unwall') shake = Math.max(shake, 12);
  if (e.t === 'kick' || e.t === 'knock') shake = Math.max(shake, 6);
  if (e.t === 'landslide') { shake = 30; wflash = 8; }
  if (e.t === 'view' && (e.view === 'run' || s.run)) runTurnStart(e.view); // into or out of the run: the room swings round 90°
  if (e.t === 'rscore') { shake = 18; wflash = 6; } // too fast for the skull: it gets through (no freeze: user)
  if (e.t === 'crush') shake = 20;
  if (e.t === 'smash' || e.t === 'skullhit') { shake = Math.max(shake, e.t === 'smash' ? 14 : 9); burst(e.x, e.y, 14, CYAN, 4); }
  if (e.t === 'punch') { shake = Math.max(shake, 8); burst(e.x, e.y, 10, PAPER, 3); }
  if (e.t === 'pile' || e.t === 'shatter') burst(e.x, e.y, 8, '#6b6258', 3);
  if (s.boulders && s.view === 'side' && (e.t === 'shatter' || e.t === 'smash' || e.t === 'skullhit')) boulderSplit3(e.x, e.y); // P3: a boulder breaks in two
  if (e.t === 'stagger') { banner = { text: 'STAGGER', t: 70 }; shake = 18; hitstop = 14; burst(e.x, e.y, 20, PAPER, 6); if (!s.ch && s.enemies.some(b => b.type === 'boss' && b.state === 'stagger')) startBand(3, 34); }
  if (e.t === 'phase' && s.ch === 2) { phaseStart3(e.n); shake = 14; burst(e.x, e.y, 40, PAPER, 7); } // chapter 3: a panel, then the camera move (phase3.js)
  else if (e.t === 'phase') { banner = { text: 'PHASE ' + e.n, t: 120 }; shake = 25; hitstop = 30; wflash = 10; burst(e.x, e.y, 80, EMBER, 9); if (!s.ch) startBand(e.n - 1, 56); else if (s.ch === 1 && e.n >= 2) startBand(e.n - 2, 56, true); }
  if (e.t === 'ashen' || e.t === 'secret') dpSecretSeen = true; // the death page's secret clear (deathpage.js)
  if (e.t === 'ashen') { ashLives = e.lives; startPage(); shake = 25; }
  if (e.t === 'boom') { shake = 14; wflash = 3; [EMBER, GOLD, AMBER, PAPER].forEach(c => burst(e.x, e.y, 9, c, 8)); }
  if (e.t === 'perfect') { hitstop = 12; wflash = 4; burst(e.x, e.y, 25, GOLD, 5); pops.push({ x: e.x, y: e.y - 30, t: 45, text: 'PERFECT', col: GOLD }); }
  if (e.t === 'execute') { hitstop = Math.max(hitstop, cutin ? cutin.end - cutin.shot : 28); shake = 30; burst(e.x, e.y, 40, PAPER, 10); burst(e.x, e.y, 30, CRIMSON, 8); if (!ashOn()) pops.push({ x: e.x, y: e.y - 60, t: 60, text: 'EXECUTED', col: CRIMSON }); }
  if (e.t === 'riposte') { shake = 8; burst(e.x, e.y, 15, CYAN, 4); }
  if (e.t === 'defuse') burst(e.x, e.y, 25, CYAN, 5);
  if (e.t === 'bombhit') burst(e.x, e.y, 3, AMBER, 2);
  if (e.t === 'hazard') shake = 10;
  if (e.t === 'pickup') { burst(e.x + 9, e.y + 9, 8, CRIMSON, 3); burst(e.x + 9, e.y + 9, 6, PAPER, 3); }
  if (e.t === 'battack' && e.atk === 'spray') shake = 8;
  if (e.t === 'battack' && e.atk === 'nova') { shake = 22; wflash = 8; }
  if (e.t === 'wave') banner = { text: 'WAVE ' + e.n, t: 90 };
  if (e.t === 'cleared' && !arena().hall) banner = { text: 'WAVE CLEAR', t: 90 };
  if (e.t === 'hallopen') { hallOpenAt = rt; shake = 16; } // the hallway's far end splits open
  if (e.t === 'crushshut') { shake = Math.max(shake, 12); burst(e.x, e.y, 12, '#6b6258', 4); }
  if (e.t === 'bank') burst(e.x, e.y, 6, CYAN, 3);
  if (e.t === 'boss' && arena().hall) { /* the Vise wakes as KITE walks in: no banner (ch3/build-ch3.md §2.7) */ } else if (e.t === 'boss') { banner = { text: bossName(), t: 120 }; shake = 15; if (!s.ch) startBand(0, 60); } // the cut-in bands are VULKARN's art
  if (e.t === 'view' && e.view === 'angled') startLie();
  if (e.t === 'win') { banner = { text: secretOn() ? '' : ashAt >= 0 ? 'ASH TO ASH' : 'ARENA CLEAR', t: secretOn() ? 0 : 80 }; endAt = rt; }
  if (e.t === 'lose') { banner = { text: 'DEAD', t: 80, quip: true }; endAt = rt; }
}

let s, endAt = 0, bossDeath = null, bossAnim = null;
function restart(ch = 0, at) { dpClear(); MARK_OUT.clear(); MARK_GONE.length = 0; svCut = null; s = KB.init((Date.now() & 0x7fffffff), 1, { x: KB.CHAPTERS[ch].hall ? undefined : DROP.x, ch, at }); deaths = QUIP.create(KB); cameos = []; FOG.a = -1; hurry = false; parts = []; fxClear(); secretClear(); padmaClear(); pops = []; trail = []; banner = { text: '', t: 0 }; one = null; hitstop = 0; shake = 0; flash = 0; wflash = 0; endAt = 0; bossDeath = null; bossAnim = null; tut = 0; learned.clear(); lieAt = -1e9; lieCam = { x: KB.W / 2, y: KB.H / 2, z: 1 }; }

// --- fixed 60 Hz sim, render every frame
let acc = 0, last = performance.now();
function frame(now) {
  let dt = Math.max(0, Math.min(100, now - last)); last = now; // never negative (a clock that ran ahead)
  if (Math.abs(dt - 1000 / 60) < 1.5) dt = 1000 / 60; // a 60 Hz frame is exactly one tick: rAF jitter made 0- and 2-tick frames (stutter)
  stepMusic();
  const cine = mode === 'drop' || mode === 'entry2' || mode === 'leave'; // the openings and the chapter change run on their own clocks
  if (mode === 'deathpage') { acc += dt; while (mode === 'deathpage' && acc >= 1000 / 60) { acc -= 1000 / 60; rt++; dpStep(); } draw(); dpDraw(); requestAnimationFrame(frame); return; }
  if (mode !== 'play' && !cine) { acc = 0; if (mode === 'menu') drawMenu(); else if (dirty) { draw(); dpDraw(); dirty = false; } requestAnimationFrame(frame); return; }
  acc += dt;
  while (mode === 'drop' && acc >= 1000 / 60) { acc -= 1000 / 60; rt++; stepDrop(); }
  while (mode === 'leave' && acc >= 1000 / 60) { acc -= 1000 / 60; rt++; stepLeave(); }
  while (mode === 'entry2' && acc >= 1000 / 60) { acc -= 1000 / 60; rt++; stepEntry(); }
  if (mode === 'drop' || mode === 'entry2' || mode === 'leave') { draw(); drawLeave(); requestAnimationFrame(frame); return; }
  if (mode !== 'play') { requestAnimationFrame(frame); return; }
  while (acc >= 1000 / 60) {
    acc -= 1000 / 60; rt++; // rt keeps counting through hit-stop so one-shots play during it
    deaths.tick({ parry: actionHeld('parry'), dodge: actionHeld('dodge'), jump: actionHeld('jump') });
    pageCue(); ashPanelCue();
    if (hitstop > 0) { hitstop--; continue; }
    if (lying()) continue; // the page is tipping over: control returns when it settles
    let inp;
    if (cutin && cutin.inp) { if (cutinHold()) continue; inp = cutin.inp; cutin.inp = null; }
    else { inp = readInput(s.players[0]); if (startCutin(inp)) continue; }
    KB.step(s, [inp], stepTutorial());
    deaths.step(s, inp);
    s.events.forEach(react);
    cueStep();
    const q = s.players[0];
    if (q.ground && !wasGround && wasVy > 5) { fxAdd('puff', q.x + q.w / 2, q.y + q.h, { r: 14 + wasVy }); SFX.land(); }
    if (q.ground && !wasGround && wasVy > 5 && !one && !q.dodge) play('land');
    wasGround = q.ground; wasVy = q.vy;
  }
  if (endAt && rt - endAt > 75 + secretHold()) { draw(); if (!dpStart(s.phase === 'clear')) gameOver(); requestAnimationFrame(frame); return; } // a loss plays the death page first
  draw(); requestAnimationFrame(frame);
}

const COL = { grunt: '#e05a47', gunner: '#e0a347', orber: '#3fb7c9', bomber: '#9a9a3a', brute: '#7b8794', reaver: '#b0343c', boss: '#ff6a1a',
  spindle: '#8a8f9c', cutter: '#a39e8e', marker: '#6f7a8c', slinger: '#857a6a' }; // rectangles for enemies without art
// screen-space layers shared by both views
function drawFlashes() {
  if (flash > 0) { ctx.fillStyle = `rgba(255,0,0,${(cfg.flashes ? 1 : 0.18) * flash / 30})`; ctx.fillRect(0, 0, KB.W, KB.H); flash--; }
  if (wflash > 0) { ctx.fillStyle = `rgba(255,255,255,${(cfg.flashes ? 1 : 0.12) * wflash / 14})`; ctx.fillRect(0, 0, KB.W, KB.H); wflash--; }
}
function drawBanner() {
  if (banner.t <= 0) return;
  banner.t--; ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, banner.t / 12); const bx = bandOn() ? 225 : KB.W / 2, by = bandOn() ? 268 : 146; label(banner.text, bx, by, FONT_D(52), PAPER, 7); ctx.fillStyle = CRIMSON; ctx.fillRect(bx - 90, by + 10, 180, 4); if (banner.quip) drawQuip(deaths.line(), bx, by + 46); ctx.globalAlpha = 1; ctx.textAlign = 'left';
}
function draw() {
  if (s.view === 'run') { drawRun(s.enemies.find(e => e.type === 'boss'), (s.tick >> 3) % 2); return; }
  if (s.view === 'angled') { drawAngled(s.enemies.find(e => e.type === 'boss'), (s.tick >> 3) % 2); return; }
  ctx.setTransform(RS, 0, 0, RS, 0, 0);
  if (mode === 'drop') dropCam(); else if (mode === 'entry2') entryCam(); else if (mode !== 'leave') updateCam();
  ctx.fillStyle = '#1b1d24'; ctx.fillRect(0, 0, KB.W, KB.H);
  ctx.save();
  if (shake > 0) { const sh = shake * cfg.shake / 100; ctx.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh); shake *= 0.85; if (shake < 0.5) shake = 0; }
  ctx.translate(KB.W / 2, KB.H / 2); ctx.scale(cam.z, cam.z); ctx.translate(-cam.x, -cam.y);
  ctx.fillStyle = '#1b1d24'; ctx.fillRect(-30, -30, KB.W + 60, KB.H + 60);
  if (ashOn()) drawAshWorld(); else if (s.ch === 1) { drawBackdrop2(); drawCameos(); drawDark2(); } else if (s.ch === 2) drawBackdrop3(); else drawBackdrop();
  drawDropUnder();
  const boss = s.enemies.find(e => e.type === 'boss');
  const pulse = (s.tick >> 3) % 2;
  const haz = boss && (boss.state === 'tele' || boss.state === 'act') && TELL.zone.includes(boss.atk) ? boss : null;
  for (const p of KB.platsOf(s)) { // a Vise phase may bring its own ledges (P3's slopes)
    if (ashOn()) break;
    if (p.dy) { drawSlope3(p); continue; }
    if (p.wall) { drawPillar3(p); continue; } // chapter 3's hallway pillar
    const target = haz && (haz.atk === 'shock' ? !p.solid : p.solid), live = target && haz.state === 'act';
    if (s.ch === 2 && p.solid && drawFloor3(p)) { /* chapter 3's floor of packed dead */ } else if (s.ch === 2 && !p.solid && drawLedge3(p)) { /* chapter 3's ledges */ } else if (s.ch) drawLedge2(p);
    else if (p.solid) {
      tileX('floor', p.x, p.x + p.w, p.y, p.h);
      if (live) tileX('lava', p.x, p.x + p.w, p.y - 5, p.h + 5, -rt * 0.8);
    } else drawLedge(p, live);
    if (target && haz.state === 'tele' && pulse) { // magenta = danger, drawn in code so the signal colour stays exact
      ctx.fillStyle = DANGER; ctx.globalAlpha = 0.6; ctx.fillRect(p.x, p.y, p.w, p.solid ? 12 : p.h); ctx.globalAlpha = 1;
    }
    if (live) { // flames / sparks over the live surface
      ctx.fillStyle = AMBER;
      for (let x = p.x; x < p.x + p.w; x += 12) ctx.fillRect(x + Math.random() * 6, p.y - 4 - Math.random() * 16, 4, 6);
    }
  }
  drawHall3(); // chapter 3's hallway: its ceiling, shut end and crusher
  if (!s.ch) drawBand(); drawCutin(); drawAshFlip(); // chapter 2's band goes over the fog, below
  drawNovaDark(boss); drawFx(true);
  for (const k of s.bombs) drawBomb(k, pulse);

  for (const k of s.pickups) drawPickup(k);
  const later = [], defer = f => s.ch ? later.push(f) : f(); // chapter 2: telegraphs go over the fog
  for (const e of s.enemies) defer(() => { if (e.type === 'gunner') drawLaserAim(e); if (e.state === 'tele' && e.atk === 'sweep') drawSweepArc(e); if (novaTele(e)) drawNovaPulse(e); });
  for (const e of s.enemies) {
    let col = COL[e.type];
    const duel = isDuel(e);
    if (duel) {
      if (e.state === 'tele' && TELL.gold.includes(e.atk)) col = pulse ? GOLD : col; // gold = parry it
      else if (e.state === 'tele' && (TELL.magenta.includes(e.atk) || TELL.zone.includes(e.atk))) col = pulse ? DANGER : '#7a1f6c'; // magenta = move
      else if (e.state === 'stagger') col = '#6b5a7a';
      else if (e.state === 'trans') col = pulse ? COL[e.type] : '#555';
    }
    const art = e.type !== 'boss' ? drawMob3(e, pulse) || drawMob(e, pulse) : BOSS_DRAW[e.def] ? BOSS_DRAW[e.def](e, pulse) : drawStandIn(e, e.x + e.w / 2, e.y + e.h, pulse);
    if (!art) { ctx.fillStyle = col; ctx.fillRect(e.x, e.y, e.w, e.h); }
    if (s.ch && e.def === 'surveyor' && (e.state === 'tele' || e.state === 'act')) defer(() => drawSurveyor(e, pulse)); // its tells show through the fog
    if (!duel && e.hp < e.max) miniBar(e.x - 2, e.y - 10, e.w + 4, e.hp / e.max, EMBER);
    if (duel) {
      if (!art) {
        ctx.fillStyle = e.state === 'stagger' ? '#888' : '#fff';
        const ex = e.face * e.w * 0.12, ew = e.w * 0.18;
        ctx.fillRect(e.x + e.w * 0.18 + ex, e.y + e.h * 0.22, ew, ew * 0.7); ctx.fillRect(e.x + e.w * 0.64 + ex, e.y + e.h * 0.22, ew, ew * 0.7);
      }
      const low = e.type === 'reaver' && e.atk === 'sweep' && (e.state === 'tele' || e.state === 'act') ? 20 : 0; // its crouch is shorter
      const barY = e.y - (art ? 20 : 8) + low;
      if (e.type !== 'boss' && e.posture > 0) { // duelists show posture over their head (boss uses the HUD bar)
        miniBar(e.x - 6, barY, e.w + 12, e.posture / KB.DUEL.postureMax, e.state === 'stagger' && pulse ? PAPER : CRIMSON);
      }
      if (e.state === 'stagger' && !cutin && !bandOn()) {
        const pl = s.players[0], near = Math.hypot(e.x + e.w / 2 - pl.x - pl.w / 2, e.y + e.h / 2 - pl.y - pl.h / 2) <= KB.DUEL.executeRange;
        if (e.type !== 'boss' && near) { ctx.textAlign = 'center'; label(`[${keyLabel('execute')}]`, e.x + e.w / 2, barY - 6, FONT_D(18), pulse ? CRIMSON : PAPER, 4); ctx.textAlign = 'left'; }
        defer(() => drawExecuteCircle(e, near, pulse));
      }
      if (e.state === 'tele' && (TELL.gold.includes(e.atk) || TELL.magenta.includes(e.atk))) defer(() => drawAlert(e.x + e.w / 2, e.y - (e.type === 'boss' && art ? 34 : 30) + low, svHidden(e) ? PAPER : TELL.gold.includes(e.atk) ? GOLD : DANGER));
      if (e.state === 'act' && e.atk === 'sweep') { ctx.fillStyle = DANGER + (art ? 'cc' : '88'); const th = art ? 3 : 26; ctx.fillRect(e.face > 0 ? e.x - 60 : e.x + e.w, e.y + e.h - th, 60, th); }
      if (!art && e.state === 'act' && e.atk === 'lunge') { ctx.fillStyle = '#ffffff55'; ctx.fillRect(e.x - e.face * 40, e.y + 10, 40, e.h - 20); }
    }
  }
  drawBossDeath();
  const shown = mode === 'drop' ? [{ ...s.players[0], y: dropY(dropT) - 17, vy: 12, ground: false }] : s.players; // the drop draws a falling copy; the sim's KITE already stands at the landing
  if (mode === 'entry2') { /* KITE is on the thread: drawn over the fog below */ } else if (mode === 'drop' && dropT < DROP.swap) drawFallingKite(); else for (const p of shown) {
    if (p.parry > 0) parryGlow(p.x + p.w / 2, p.y + p.h / 2); // behind KITE; a landed parry ends the window, so the glow cuts at once
    if (p.inv > 0 && (p.inv >> 2) % 2) ctx.globalAlpha = 0.35; // respawn blink
    if (!drawPlayer(p)) { ctx.fillStyle = '#4d9fff'; ctx.fillRect(p.x, p.y, p.w, p.h); }
    drawFist3(p);
    ctx.globalAlpha = 1;
    if (!cfg.motionBlur && p.dodge >= KB.DODGE.dash - KB.DODGE.just) { ctx.save(); ctx.translate(p.x + p.w / 2, p.y + p.h / 2); inkRing(26, 3, GOLD); ctx.restore(); } // just window, when afterimages are off
    if (cfg.motionBlur && p.dodge > 0) trail.push({ x: p.x + p.w / 2, feet: p.y + p.h, f: p.dodge > 8 ? 0 : p.dodge > 2 ? 1 : 2, flip: p.dodgeDir < 0, t: 12, just: p.dodge >= KB.DODGE.dash - KB.DODGE.just });
    if (p.riposte > 0) {
      ctx.save(); ctx.translate(p.x + p.w / 2, p.y + p.h / 2); ctx.rotate(rt * 0.1);
      for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); dartPath(24, 36, 3.5); inked(pulse ? CYAN : CRIMSON, 1.5); } // armed: four darts
      ctx.restore();
    }
  }
  if (s.ch) { drawFog(); drawTautWires(); drawFormingWires(); drawReveal2(boss); for (const e of s.enemies) drawSurveyorLines(e); drawMarkOut(); drawBolas(); drawBlades(); later.forEach(f => f()); drawBand(); if (mode === 'entry2') drawEntryKite(); if (typeof drawHallFront3 === 'function') drawHallFront3(); } // the fog, then what it never hides
  for (const b of s.bullets) drawShot(b);
  for (const g of trail) { // tinted afterimages of the dodge pose (gold = just-frame window)
    const im = tintedDodge(g.just ? GOLD : CRIMSON), d = CELL * SPR;
    if (im) { ctx.save(); ctx.globalAlpha = g.t / 30; ctx.translate(g.x, g.feet); if (g.flip) ctx.scale(-1, 1); ctx.drawImage(im, g.f * CELL, 0, CELL, CELL, -d / 2, -FOOT_ROW * SPR, d, d); ctx.restore(); }
    g.t--;
  }
  ctx.globalAlpha = 1; trail = trail.filter(g => g.t > 0);
  ctx.textAlign = 'center';
  for (const o of pops) { ctx.globalAlpha = Math.min(1, o.t / 15); label(o.text, o.x, o.y - (45 - o.t) * 0.6, FONT_D(17), o.col || PAPER, 3); o.t--; }
  ctx.globalAlpha = 1; ctx.textAlign = 'left'; pops = pops.filter(o => o.t > 0);
  drawImpactFrame(); drawParts(); drawFx(); drawDropOver();
  ctx.restore();
  if (!ashOn() && !s.ch && (mode !== 'drop' || cam.y > -150)) drawForeground();
  if (s.ch === 1) drawForeground2();
  if (mode === 'drop') return;
  offscreenArrows();
  drawNovaWarning(boss);

  drawFlashes();
  drawAshCover();
  drawHud(boss, pulse);
  drawBanner();
  drawFloorSign(); drawAshDeath(); drawPage();
  if (mode === 'play' && !ashOn() && !pageOn()) drawCrosshair();
  runTurnDraw(); // out of the run: the road swings back into the room
  drawCrackPanel(); // chapter 3's entry: the held panel (entry3.js)
  drawPhasePanel3(); // chapter 3's phase changes: their panel (phase3.js)
}
