/* KILLBOX 2 simulation. Deterministic: step(state, inputs) with a seeded RNG in state.
   No DOM, no Math.random, no wall clock — so it can later run lockstep/host-authoritative online.
   State is plain JSON (snapshot = JSON.stringify).
   No HP: any hit costs a life and restarts the current wave / boss phase from its checkpoint. */
(function (root) {
  'use strict';

  const W = 960, H = 540, G = 0.6, MAX_FALL = 14, FLOOR_Y = 500;
  const PLATFORMS = [
    { x: 0, y: FLOOR_Y, w: 960, h: 40, solid: true },
    { x: 120, y: 380, w: 220, h: 14 }, { x: 620, y: 380, w: 220, h: 14 },
    { x: 370, y: 270, w: 220, h: 14 },
    { x: 0, y: 170, w: 170, h: 14 }, { x: 790, y: 170, w: 170, h: 14 }
  ];
  const SPAWNS = [{ x: 40, y: 120 }, { x: 900, y: 120 }, { x: 20, y: 440 }, { x: 920, y: 440 }]; // top left, top right, floor left, floor right

  // ammo -1 = infinite (JSON-safe, unlike Infinity)
  const WEAPONS = {
    pistol:  { rate: 14, speed: 14, dmg: 10, spread: 0.03, pellets: 1, ammo: -1 },
    smg:     { rate: 5,  speed: 15, dmg: 7,  spread: 0.09, pellets: 1, ammo: 120 },
    shotgun: { rate: 38, speed: 13, dmg: 9,  spread: 0.28, pellets: 6, ammo: 24 },
    // chapter 2 drops (docs/build-ch2.md §2.7). The hatchet: press to swing, the hit lands on the press tick, every enemy
    // whose body is within `reach` and ±arc/2 of the aim. The bolt caster: hold to charge (up to `charge` ticks), it
    // fires on release; a tap is weak, a full charge (`full`) pierces, kills small mobs outright and breaks posture.
    hatchet: { melee: true, rate: 26, reach: 48, arc: 1.6, dmg: 24, posture: 5, ammo: 30 },
    bolt:    { charge: 45, rate: 18, speed: 16, dmg: 10, ammo: 14, pellets: 1, spread: 0.01, full: { dmg: 60, speed: 20, pierce: true, posture: 25, bossPosture: 12 } }
  };
  const ENEMIES = {
    grunt:  { w: 24, h: 32, hp: 30, speed: 1.6 },
    gunner: { w: 24, h: 34, hp: 25, speed: 1.2 },
    orber:  { w: 24, h: 34, hp: 25, speed: 1.1 },   // fires gold orbs: deflect them back (one-shots it)
    bomber: { w: 28, h: 30, hp: 25, speed: 1.0 },   // lobs a bomb: shoot it down
    brute:  { w: 34, h: 44, hp: 1, speed: 1.0 },    // armored duelist: only parry → stagger → execute kills it
    reaver: { w: 34, h: 44, hp: 1, speed: 1.0 },    // brute + combos + magenta sweep (jump/dodge)
    // chapter 2 (docs/build-ch2.md §2.5): spindle rushes and burns on touch; cutter is a duelist that runs guide saws;
    // marker cuts crosshatch lines through KITE; slinger throws a bolas. Every branch is keyed on these types.
    spindle: { w: 22, h: 26, hp: 30, speed: 1.9 },
    cutter:  { w: 34, h: 44, hp: 1, speed: 1.0 },
    marker:  { w: 24, h: 30, hp: 25, speed: 1.1 },
    slinger: { w: 26, h: 30, hp: 30, speed: 1.1 }
  };
  const ARENA = { boss: 'vulkarn' }; // waves 1-3, then this boss
  // Fights are scripted so they can be learned. A wave lists who comes, in order: [type, SPAWNS index, what it drops].
  // Wave 1 is the tutorial: `one` at a time, each teaching one boss rule. No Cinderling comes from spawn 2: that corner is
  // beside the respawn spot and where a retreating player ends up, so one appearing there kills by touch, unread.
  const WAVES = [
    { one: true, list: [['grunt', 3], ['grunt', 1], ['brute', 3, 'smg'], ['gunner', 1], ['orber', 0, 'ammo'], ['bomber', 2], ['reaver', 3, 'shotgun']] },
    { pace: { max: 3, alone: true }, list: [['grunt', 3], ['gunner', 1, 'ammo'], ['grunt', 0], ['orber', 0, 'ammo'], ['grunt', 0], ['brute', 3, 'life']] },
    { pace: { max: 3, gap: 70, alone: true }, list: [['grunt', 3], ['gunner', 0, 'shotgun'], ['grunt', 1], ['orber', 1, 'ammo'], ['grunt', 0], ['bomber', 3, 'smg'], ['grunt', 1, 'ammo'], ['reaver', 3]] }
  ];
  // pace (user, 2026-11-29: wave 3 was too much, and every death restarts the wave): at most `max` alive at once, `gap`
  // ticks between spawns (else SPAWN_GAP), and with `alone` a duelist waits for an empty field and nothing joins it
  // until it dies, so no parry duel overlaps gunfire. Order and drops are unchanged, so the fight stays scripted.
  // A chapter is its arena: ledges, spawn points, waves, boss and respawn spot. Chapter 1 is the default.
  const CHAPTERS = [
    { platforms: PLATFORMS, spawns: SPAWNS, waves: WAVES, boss: ARENA.boss, respawn: { x: 100 } },
    { platforms: [
        { x: 0, y: FLOOR_Y, w: 960, h: 40, solid: true },
        { x: 80, y: 390, w: 220, h: 14 }, { x: 660, y: 390, w: 220, h: 14 },
        { x: 340, y: 280, w: 280, h: 14 },
        { x: 120, y: 170, w: 180, h: 14 }, { x: 660, y: 170, w: 180, h: 14 }
      ],
      spawns: [{ x: 0, y: 440 }, { x: 926, y: 440 }, { x: 200, y: 100 }, { x: 740, y: 100 }],
      // waves (§2.6, no hint text). Wave 1 teaches one rule at a time: a wire, the lure (a wire snaps through a spindle),
      // then each new mob. Spawns: 0 floor left (never a spindle: it's by the respawn), 1 floor right, 2 top left, 3 top
      // right.
      waves: [
        { one: true, list: [{ wire: 'e', pause: 120 }, { mob: 'spindle', at: 1, lure: true }, ['spindle', 3, 'ammo'], { wire: 'f' },
          ['cutter', 1, 'smg'], ['orber', 2, 'ammo'], { wire: 'a' }, { wire: 'b', pause: 60 }, ['marker', 3], ['slinger', 2, 'bolt'], ['brute', 1]] },
        // wave 2 (user, 2026-11-29: from chapter 2 on, two waves, then the boss): the drops and a slight challenge, paced
        // like chapter 1's (at most 3 alive, a duelist onto an empty field). The fight is the boss; the waves teach and arm.
        { pace: { max: 3, alone: true }, list: [['spindle', 1], ['marker', 3, 'ammo'], ['spindle', 2], ['cutter', 1, 'smg'], ['slinger', 3, 'bolt'],
          ['orber', 2, 'ammo'], ['spindle', 1], ['brute', 1, 'life']],
          wires: { list: 'efabcd', every: 240 } }
      ],
      boss: 'surveyor',
      respawn: { x: 100 },
      // the final wire shape (docs/build-ch2.md §2.2), [x1, y1, x2, y2]; in the angled view the wires are floor
      // the top end hangs from the underside of the ledge above (ledge y + 14), so a ledge top never touches a wire tip
      wires: { a: [180, 500, 150, 404], b: [780, 500, 810, 404], c: [300, 390, 350, 294], d: [660, 390, 610, 294],
        e: [420, 500, 520, 294], f: [540, 500, 440, 294], g: [140, 390, 130, 184], h: [820, 390, 830, 184],
        i: [355, 280, 300, 184], j: [605, 280, 660, 184], k: [40, 500, 130, 184], l: [920, 500, 830, 184] },
      // the angled view (user, 2026-11-29): when the page lies down each wire swings into one twelfth of a vast ring
      // round the hub, where the boss holds still. The ring is the only floor there (user: radius 320, band 110, round).
      // `plane`: the page laid down is bigger than the screen page; the camera follows KITE across it.
      hub: { x: 480, y: 400 }, ringR: 320, ringN: 48, plane: { x0: 0, y0: 0, x1: 960, y1: 800 },
      ringOrder: 'eackgijhldbf' } // the wire each twelfth comes from, from the bottom of the ring clockwise on screen
  ];
  // The angled view (chapter 2): x and y stay, y is depth and only the renderer tips the page. `walk` is half a walkway's
  // width, `core` the hit radius at the feet, `depth` scales speed along y (1 = true to the page).
  const PLANE = { max: 4.2, accel: 1.2, friction: 0.7, dash: 8, depth: 1, walk: 55, core: 4 };
  const CH = s => CHAPTERS[s.ch];
  // the ring, built from its data: `ring` = one chord per wire (the tipping animation swings each wire onto its chord),
  // `ringSegs` = the round walkway, ringN short sides
  for (const C of CHAPTERS) if (C.ringR) {
    const at = a => [C.hub.x + Math.cos(a) * C.ringR, C.hub.y + Math.sin(a) * C.ringR], d = Math.PI / 6;
    C.ring = {}; [...C.ringOrder].forEach((n, i) => { C.ring[n] = [...at(Math.PI / 2 + i * d), ...at(Math.PI / 2 + (i + 1) * d)]; });
    C.ringSegs = []; for (let i = 0; i < C.ringN; i++) C.ringSegs.push([...at(Math.PI / 2 + i * 2 * Math.PI / C.ringN), ...at(Math.PI / 2 + (i + 1) * 2 * Math.PI / C.ringN)]);
  }
  const PB = s => CH(s).plane || { x0: 0, y0: 0, x1: W, y1: H }; // the angled view's bounds
  // Wires (chapter 2, docs/build-ch2.md §2.2): a wire draws in for `form` ticks (safe), then snaps taut and stays until
  // cleared. Taut, it cuts whatever it snaps through and, in the side view, costs a life on contact (`half` px each side);
  // any dodge passes through. A clock forms a list of wires in order, one every `every` ticks.
  // touch: an enemy walking into a taut wire takes dmg (mobs) or that share of full posture (duelists), then is safe for cd ticks
  // boss: the share of full posture a snapping wire gives the boss (user, 2026-11-29: stagger less)
  // user (2026-11-29): tell (form) 45 -> 55 ticks, hitbox half 3 -> 1.5 (a near miss was a death)
  const WIRE = { form: 55, half: 1.5, boss: 0.25, touch: { dmg: 10, posture: 0.2, cd: 40 } };
  const BREAK = 300, SPAWN_GAP = 40, RESPAWN_INV = 90, LIVES = 3, MAX_LIVES = 5;
  // Parry: live for `window` ticks from the press (the press tick included). After a whiff the next press is taken `cd`
  // ticks after the last one, so mashing covers window/cd of the time (half): better than nothing, far worse than timing.
  const PARRY = { window: 12, cd: 22 }; // user, 2026-11-29: eased from 10/20 for the "just made it" feel (mash coverage 55%)
  // Just-frame dodge: a dash that is invulnerable ONLY for its first JUST ticks. Dodging a hit in that window
  // = perfect: the next shot is a riposte (counter damage + posture, split across pellets).
  // Perfect-dodge chain (user, 2026-11-29): a perfect dodge gives `chain` instant dodges (no cooldown; one may cancel the
  // dash) for `chainT` ticks, and `safe` ticks in which nothing hits, short enough that the next dodge must still be timed.
  // No stacking: a perfect dodge refills the chain only once the last chain's time has run out.
  // A chain dodge pressed inside those safe ticks keeps its just window open until they end (`held`; user 2026-11-30: the
  // second dodge is pressed right after the first, not timed to a hidden tick).
  const DODGE = { dash: 14, just: 5, speed: 11, cd: 40, riposte: 60, dmg: 30, posture: 20, safe: 6, chain: 2, chainT: 60, buf: 8 };

  // Duel rules shared by every boss and duelist (Furi/Sekiro-style): only telegraphed attacks hurt, the body doesn't.
  // Parry/deflect = posture only, no damage. Full posture = stagger: guns do `staggerMul`x and EXECUTE (flat, close range) ends it.
  const DUEL = { gunMul: 0.2, staggerMul: 3, postureMax: 100, posturePerParry: 34, posturePerDeflect: 12, stagger: 150,
    execute: 150, executeRange: 90,
    posturePerDmg: 0.04, // duelists only: gunfire dents posture (pistol alone ~1 min to stagger)
    postureDrain: 0.05, postureGrace: 240 }; // drain per tick, after `grace` ticks without a posture gain

  // Attack library (stepBoss). lunge/combo: gold, parry it. sweep: magenta, unparryable, jump it. floor/shock/storm: magenta zone, move.
  // burst: gold orbs, parry to deflect back. spray: magenta embers, dodge. bomb: shoot it down or it erupts into homing gold orbs.
  // nova: hits everywhere on one tick; only a just-frame dodge survives it.
  // A boss is data: body, spear reach and one entry per phase (`react` = what it answers with, see `answer`;
  // telegraph ticks per attack, rest ticks, bombs and their firework). Its `near` list stays at least half parryable, so
  // posture is always there for the taking. `finale` is an optional secret last phase for a flawless fight: e.finale = true, e.ph stays on the last phase.
  const BOSSES = {
    vulkarn: { name: 'VULKARN', w: 80, h: 90, hp: 500, spawn: { x: 700, y: -100 },
      reach: { lunge: 165, sweep: 130 }, // spear tip, measured from the body centre in the thrust and sweep art
      phases: [
        { react: { whiffed: ['floor'], high: ['burst', 'lunge'], far: ['burst', 'bomb'], near: ['lunge', 'lunge', 'floor'] }, rest: 60,
          tele: { lunge: 45, burst: 25, floor: 70, bomb: 30 },
          bombs: { n: 1, hits: 8, time: 360 }, firework: { n: 8, speed: 4, home: 150 } },
        { react: { whiffed: ['sweep'], high: ['shock', 'spray', 'burst'], far: ['burst', 'floor', 'bomb'], near: ['combo', 'lunge', 'sweep'] }, rest: 45,
          tele: { lunge: 36, sweep: 40, floor: 55, shock: 55, burst: 20, spray: 24, bomb: 26 },
          bombs: { n: 2, hits: 8, time: 330 }, firework: { n: 12, speed: 4.5, home: 170 } },
        { react: { staggered: ['nova'], whiffed: ['sweep', 'nova'], high: ['shock', 'spray', 'burst'], far: ['storm', 'burst', 'bomb'], near: ['combo', 'combo', 'sweep'] }, rest: 30,
          tele: { lunge: 28, sweep: 32, shock: 45, storm: 45, burst: 16, spray: 18, bomb: 22, nova: 90 },
          bombs: { n: 3, hits: 9, time: 300 }, firework: { n: 16, speed: 5, home: 190 } }
      ],
      // Ashen VULKARN: no guns, posture only, one execute kills. He takes every spare life, so a hit ends the run.
      // parry/dodge = posture per parry and per perfect dodge; keep = posture left when a stagger runs out.
      finale: { guns: false, oneExecute: true, react: { whiffed: ['nova'], high: ['nova', 'lunge'], far: ['nova', 'lunge'], near: ['combo', 'lunge', 'sweep'] }, rest: 30, tele: { lunge: 26, sweep: 30, nova: 90 }, parry: 12, dodge: 15, keep: 60 } },
    // The Surveyor (chapter 2, docs/build-ch2.md §2.4): it hovers, measures KITE with guide lines (gold saws to parry,
    // magenta to step off), marks him with crosshatch sets and throws crescents. Each phase has its own hp and gun cut.
    // `mark`: line count and telegraph of each pick in turn (9, 7, then 5: odd, so each set is even on both sides of KITE).
    surveyor: { name: 'SURVEYOR', w: 48, h: 104, hp: 300, fly: true, reach: { lunge: 120 }, spawn: { x: 700, y: 260 }, lifePerBreak: true,
      over: { won: 'The Surveyor falls.', lost: 'Fell to the Surveyor.' }, // the game-over line
      phases: [
        { view: 'side', hp: 300, gunMul: 0.5, rest: 50, tele: { lunge: 40, guideG: 44, guideM: 44 },
          react: { whiffed: ['guideM'], high: ['guideG', 'guideM'], far: ['guideG', 'guideM', 'guideG'], near: ['lunge', 'combo'] },
          wires: { list: 'efabcd', every: 150 } },
        { view: 'side', hp: 300, gunMul: 0.5, rest: 40, tele: { lunge: 34, guideG: 36, guideM: 36, mark: 50, crescent: 30 },
          mark: { lines: [9, 7, 5], tele: [62, 52, 44] },
          react: { whiffed: ['mark'], high: ['mark', 'guideG'], far: ['guideG', 'mark', 'guideM'], near: ['combo', 'crescent'] },
          wires: { list: 'klghij', every: 105 } },
        // angled (M5, user 2026-11-29): the ring is always far; a parried grab lays a path in, and on a path KITE is near
        // the standard attack (user, 2026-11-29: bullet hell): between specials it sends `waves` of magenta bullets, one
        // aimed at KITE's feet; they stop `lull` ticks before each special so its tell reads. Tells are 10 ticks longer
        // than at first (user: too short with the boss at the screen's edge).
        // user (2026-11-29, play-test): the gold guide becomes a magenta `beam` here; the waves keep going (no lull) through
        // the small, short specials listed in `through`.
        { view: 'angled', hp: 600, gunMul: 0.6, rest: 240, waves: { every: 36, n: 24, speed: 2.6, lull: 40, through: ['drops', 'spray', 'bolas'] },
          tele: { lunge: 46, drops: 40, spray: 40, beam: 46, spiral: 50, rush: 50, bloom: 50 },
          react: { whiffed: ['spray'], far: ['beam', 'lunge', 'bloom', 'drops'], near: ['lunge', 'drops', 'rush'] } },
        { view: 'angled', hp: 600, gunMul: 0.6, rest: 200, waves: { every: 34, n: 24, speed: 2.6, lull: 40, slow: 1.8, through: ['drops', 'spray', 'bolas'] },
          tele: { bolas: 40, lunge: 42, rush: 44, drops: 36, spray: 36, beam: 42, spiral: 46, bloom: 46 },
          react: { whiffed: ['spiral'], far: ['bolas', 'lunge', 'beam', 'bloom'], near: ['drops', 'rush', 'lunge'] } }
      ],
      // The secret phase (its cold hell, build-ch2.md M6): only after a flawless fight. The void freezes into paper-white
      // ice (`ice`): KITE can stand anywhere on the page, but he slides. Guns work, and it takes every spare life, so one
      // hit ends the run. Denser waves than P4, tells 6 shorter. Near = within ICE.near of the hub.
      finale: { secret: true, guns: true, ice: true, hp: 400, gunMul: 0.6, rest: 160,
        waves: { every: 30, n: 24, speed: 2.8, lull: 36, slow: 1.8, through: ['drops', 'spray', 'bolas'] },
        tele: { bolas: 34, lunge: 36, rush: 38, drops: 30, spray: 30, beam: 36, guideM: 36, spiral: 40 },
        react: { whiffed: ['spiral'], far: ['bolas', 'guideM', 'spiral', 'beam'], near: ['lunge', 'drops', 'rush', 'beam'] } } },
  };
  // The Surveyor's lines (§2.4). guide: the line follows KITE for `crawl` ticks, then holds; the saw (radius r) runs it at
  // `speed`; a parried gold saw comes back cyan at `back` and gives posture + `counter` damage. mark: lines `gap` apart at
  // ±`tilt` from vertical, one through KITE; the second set `late` ticks before the cut, through KITE again; lethal for
  // `live` ticks.
  // crescent: a `w`×`h` blade at `speed`, two per throw `gap` ticks apart, low (jump it) then `high` px up (stay down).
  const GUIDE = { crawl: 20, speed: 14, back: 16, r: 10, counter: 20 };
  // The beam (angled phases, user 2026-11-29): the guide's line as a magenta band two KITE heights wide (half 34), from
  // the hub to the page edge. Its band follows KITE through the tell and holds for the last `hold` ticks, then burns `live`.
  const BEAM = { half: 34, hold: 16, live: 18 };
  // Ice (the Surveyor's secret phase): slow to start and slow to stop; a dash keeps its speed as it ends. `near`: from the hub.
  const ICE = { accel: 0.2, friction: 0.985, near: 180 };
  // The Surveyor's mark (user 2026-11-30): the best answer is two perfect dodges back to back (it cuts `live` > DODGE.safe
  // ticks). Its lines are `gap` apart, too close for KITE to stand between. The second set lands `late` ticks before the cut,
  // through KITE where he is then, so outrunning it is hard (the small last sets only).
  const MARK = { gap: 34, tilt: 15 * Math.PI / 180, late: 20, live: 8, half: 4 };
  const CRESCENT = { w: 64, h: 16, speed: 6, gap: 45, high: 40 };
  const BOMBER_FIREWORK = { n: 8, speed: 4, home: 150 }; // a Bomber's unshot bomb

  // Duelists use the boss's posture/attack machine with one phase of their own.
  const DUELISTS = {
    brute:  { ...DUEL, posturePerParry: 50, phases: [{ react: { near: ['lunge'] }, rest: 80, tele: { lunge: 60 } }] },
    reaver: { ...DUEL, phases: [{ react: { far: ['combo'], near: ['lunge', 'sweep'] }, rest: 60, tele: { lunge: 42, sweep: 48 } }] },
    // the Cutter (chapter 2): teaches the Surveyor's guide lines. A parried gold saw runs back cyan and staggers it.
    cutter: { ...DUEL, posturePerParry: 50, reach: { lunge: 60 },
      phases: [{ react: { whiffed: ['guideM'], far: ['guideG', 'guideM'], near: ['lunge', 'guideG'] }, rest: 70, tele: { guideG: 44, guideM: 44, lunge: 50 } }] }
  };
  // chapter 2 mobs: the Marker's crosshatch (5 lines, then 5 more the other way, through KITE), the Slinger's bolas,
  // the lure (wave 1: a one-off wire forms where a spindle will be 45 ticks on, so the snap cuts it)
  const MARKER = { every: 300, n: 5, tele: 70 }; // the boss's hatch (MARK), its smallest set: it teaches the double dodge
  const SLINGER = { every: 240 };
  const LURE = { at: 90, len: 110, lean: 20 }; // fires at 90 ticks of travel from KITE; a steep wire 110 tall
  const BOSS_RULES = Object.fromEntries(Object.entries(BOSSES).map(([id, b]) => [id, { ...DUEL, ...b }]));
  const CFG = e => e.type === 'boss' ? BOSS_RULES[e.def] : DUELISTS[e.type];
  const phaseOf = e => { const C = CFG(e); return e.finale ? C.finale : C.phases[e.ph]; }; // this phase's reactions, tells and rest

  function rand(s) {
    s.seed = (s.seed + 0x6D2B79F5) | 0;
    let t = s.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function newPlayer(x) {
    return { x, y: 400, w: 22, h: 34, vx: 0, vy: 0, ground: false, jumps: 2, prevJump: false,
      prevSwap: false, drop: 0, inv: 0, face: 1, aim: 0, cd: 0,
      parry: 0, parryCd: 0, prevParry: false, high: false, // high: the last footing was a ledge
      dodge: 0, dodgeCd: 0, prevDodge: false, prevExec: false, dodgeDir: 1, justed: false, riposte: 0, safe: 0, held: 0, dbuf: 0, chain: 0, chainT: 0,
      guns: [{ id: 'pistol', ammo: -1 }], cur: 0 };
  }

  // start = { x, ch }: x stands the players on the floor there (the opening drop lands KITE at its own x; default: drop
  // in at x 460); ch is the chapter (default 0, chapter 1); at: 'boss' skips the waves (the boss comes in after the break,
  // and the run can't reach the secret phase)
  function init(seed, nPlayers, start) {
    const players = [];
    for (let i = 0; i < (nPlayers || 1); i++) {
      const p = newPlayer(460 + i * 40);
      if (start && start.x !== undefined) Object.assign(p, { x: start.x - p.w / 2 + i * 40, y: FLOOR_Y - p.h, ground: true });
      players.push(p);
    }
    const ch = (start && start.ch) || 0, wave = start && start.at === 'boss' ? CHAPTERS[ch].waves.length : 0;
    return { seed: seed | 0, ch, view: 'side', tick: 0, phase: 'break', timer: 120, wave, queue: [],
      players, enemies: [], bullets: [], pickups: [], bombs: [], lives: LIVES, cp: null, events: [], nextId: 1, ...(wave ? { flaw: true } : {}), // started at the boss: no secret phase
      ...(CHAPTERS[ch].wires ? { wires: [], wclock: null, spokes: [], bolas: [] } : {}) };
  }

  const foot = b => ({ x: b.x + b.w / 2, y: b.y + b.h }); // where a body stands on the page
  const away = (b, e) => Math.hypot(b.x - e.x - e.w / 2, b.y - e.y - e.h); // a point's distance from a body's foot
  // the angled view's floor: the wire ring, every side of it (by the angled phases every wire has formed), and the paths
  // that parried grabs lay in toward the hub
  const ringSegs = s => CH(s).ringSegs || [];
  function walkways(s) { return [...ringSegs(s), ...(s.spokes || [])]; }
  // a break clears the paths, but one KITE stands on goes only once he steps off it (else the ring would yank him back)
  function dropSpokes(s, now) {
    if (now) s.spokeDrop = true;
    if (!s.spokeDrop) return;
    s.spokes = s.spokes.filter(g => s.players.some(p => onWalk([g], foot(p).x, foot(p).y)));
    if (!s.spokes.length) s.spokeDrop = false;
  }
  // near in the angled view: on a path and off the ring (user, 2026-11-29)
  const onSpoke = (s, p) => !!(s.spokes && s.spokes.length) && onWalk(s.spokes, foot(p).x, foot(p).y) && !onWalk(ringSegs(s), foot(p).x, foot(p).y);
  function closest([x1, y1, x2, y2], x, y) { // the point of a segment nearest to (x, y), and how far it is
    const dx = x2 - x1, dy = y2 - y1, t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)));
    const qx = x1 + dx * t, qy = y1 + dy * t;
    return { x: qx, y: qy, d: Math.hypot(x - qx, y - qy) };
  }
  const onWalk = (segs, x, y) => segs.some(g => closest(g, x, y).d <= PLANE.walk + 0.01);
  const nearest = (segs, x, y) => segs.map(g => closest(g, x, y)).reduce((a, b) => b.d < a.d ? b : a);
  function standNear(s, p, x, y) { // put a player on the walkway point nearest to (x, y)
    const q = nearest(walkways(s), x, y);
    Object.assign(p, { x: q.x - p.w / 2, y: q.y - p.h, vx: 0, vy: 0, dodge: 0, ground: true, high: false });
  }
  // a phase names its view; when the page lies down, everyone is set onto the walkway under them
  function setView(s, view) {
    if (s.view === view) return;
    s.view = view;
    if (view === 'angled') {
      for (const p of s.players) { const f = foot(p); standNear(s, p, f.x, f.y); }
      for (const e of s.enemies) if (e.type === 'boss') toHub(s, e);
    }
    s.events.push({ t: 'view', view });
  }
  function toHub(s, e) { const h = CH(s).hub; if (h) Object.assign(e, { x: h.x - e.w / 2, y: h.y - e.h, vx: 0, vy: 0 }); }
  // --- wires
  function segBox([x1, y1, x2, y2], b, pad) { // does a segment come within `pad` of a box (clipped against the grown box)
    const dx = x2 - x1, dy = y2 - y1; let t0 = 0, t1 = 1;
    for (const [p, q] of [[-dx, x1 - b.x + pad], [dx, b.x + b.w + pad - x1], [-dy, y1 - b.y + pad], [dy, b.y + b.h + pad - y1]]) {
      if (p === 0) { if (q < 0) return false; continue; }
      const r = q / p;
      if (p < 0) { if (r > t1) return false; t0 = Math.max(t0, r); } else { if (r < t0) return false; t1 = Math.min(t1, r); }
    }
    return true;
  }
  const seg = w => [w.x1, w.y1, w.x2, w.y2];
  function formWire(s, n, now) { // now: taut at once, cutting nothing (the angled phases, which need the whole ring)
    const g = CH(s).wires[n];
    if (!g || s.wires.some(w => w.n === n)) return;
    const w = { n, x1: g[0], y1: g[1], x2: g[2], y2: g[3], form: now ? 0 : WIRE.form };
    s.wires.push(w);
    if (!now) s.events.push({ t: 'wireform', n, x: g[0], y: g[1], x2: g[2], y2: g[3] });
  }
  function snapWire(s, w) { // the hell cuts its warden too: small mobs die, duelists take full posture, the boss WIRE.boss of it
    s.events.push({ t: 'wiretaut', n: w.n, x: w.x1, y: w.y1, x2: w.x2, y2: w.y2 });
    for (const e of s.enemies) if (e.hp > 0 && segBox(seg(w), e, WIRE.half)) {
      const C = CFG(e);
      if (C) { if (e.state === 'trans' || e.state === 'stagger') continue; addPosture(s, e, C.postureMax * (e.def ? WIRE.boss : 1)); } else e.hp = 0;
      s.events.push({ t: 'cut', kind: e.type, x: e.x + e.w / 2, y: e.y + e.h / 2 });
    }
  }
  function setClock(s, spec) { s.wclock = spec ? { list: spec.list, every: spec.every, t: spec.every, i: 0 } : null; }
  function stepWires(s) {
    if (!s.wires) return;
    const k = s.wclock;
    if (k && k.i < k.list.length && --k.t <= 0) { // wires kept from the last wave are skipped: the next missing one forms
      while (k.i < k.list.length && s.wires.some(w => w.n === k.list[k.i])) k.i++;
      if (k.i < k.list.length) formWire(s, k.list[k.i++]);
      k.t = k.every;
    }
    for (const w of s.wires) if (w.form > 0 && --w.form === 0) { snapWire(s, w); if (w.once) w.gone = true; }
    if (s.wires.some(w => w.gone)) s.wires = s.wires.filter(w => !w.gone); // the lure's wire is a one-off: it goes once it has cut
    if (s.view !== 'side') return;
    for (const w of s.wires) if (!w.form) for (const p of s.players) if (p.dodge === 0 && segBox(seg(w), p, WIRE.half)) hit(s, p, 'wire');
    for (const e of s.enemies) { // any enemy that walks into a taut wire is cut too (user, 2026-11-29); the boss only by a snap
      if (e.wcd > 0) { e.wcd--; continue; }
      if (e.type === 'boss' || e.hp <= 0 || !s.wires.some(w => !w.form && segBox(seg(w), e, WIRE.half))) continue;
      const C = CFG(e); e.wcd = WIRE.touch.cd;
      if (C) { if (e.state === 'trans' || e.state === 'stagger') continue; addPosture(s, e, C.postureMax * WIRE.touch.posture); } else e.hp -= WIRE.touch.dmg;
      s.events.push({ t: 'cut', kind: e.type, x: e.x + e.w / 2, y: e.y + e.h / 2, touch: true });
    }
  }
  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const center = e => ({ x: e.x + e.w / 2, y: e.y + e.h / 2 });

  function moveBody(b, dropping, platforms) {
    const prevBottom = b.y + b.h;
    b.x = Math.max(0, Math.min(W - b.w, b.x + b.vx));
    b.vy = Math.min(MAX_FALL, b.vy + G);
    b.y += b.vy;
    b.ground = false;
    if (b.vy >= 0) for (const p of platforms) {
      if (dropping && !p.solid) continue;
      if (b.x + b.w > p.x && b.x < p.x + p.w && prevBottom <= p.y + 0.01 && b.y + b.h >= p.y) {
        b.y = p.y - b.h; b.vy = 0; b.ground = true; break;
      }
    }
    if (b.y < -200) b.y = -200;
  }

  // Players shoot from the sprite's gun muzzle (shoulder + barrel); enemies from their chest.
  const GUNNER = { pivot: 3, len: 40 }; // Spitter's cannon socket (below its top) and barrel length
  const LASER = { aim: 55, lock: 15, on: 4, cd: 150 }; // Spitter: tracks you for `aim` ticks, holds still for the last `lock`, then the beam hurts for `on` (short enough for a just dodge)
  const SHOULDER = 12, BARREL = 30; // art: KITE's front fist height; pistol muzzle tip
  // A volley (several pellets) leaves as a fixed fan at fixed speeds, so it can be learned. Only a single shot with a
  // `spread` scatters (the player's pistol and SMG): the one place the sim still rolls dice.
  const FAN_SPEED = [1, 0.9, 1.1, 0.95, 1.05, 0.85];
  function fire(s, from, angle, wp, team) {
    const muzzle = team === 'p' && !from.id, angled = s.view === 'angled'; // angled: shots start at the feet, on the page
    const ox = from.x + from.w / 2 + (muzzle ? Math.cos(angle) * (angled ? 14 : BARREL) : 0);
    const oy = angled ? from.y + from.h + (muzzle ? Math.sin(angle) * 14 : 0)
      : muzzle ? from.y + SHOULDER + Math.sin(angle) * BARREL : from.y + from.h * 0.4;
    for (let i = 0; i < wp.pellets; i++) {
      const volley = wp.pellets > 1;
      const a = angle + (volley ? (i + 0.5) / wp.pellets * 2 - 1 : wp.spread ? rand(s) * 2 - 1 : 0) * wp.spread;
      const sp = wp.speed * (volley ? FAN_SPEED[i % FAN_SPEED.length] : 1);
      s.bullets.push({ x: ox, y: oy,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, dmg: wp.dmg, team, life: angled ? 600 : 90, src: from.id || 0, pel: wp.pellets > 1 });
    }
  }

  // --- lives + checkpoints
  function checkpoint(s) { s.cp = s.players.map(p => ({ guns: p.guns.map(g => ({ ...g })), cur: p.cur })); }

  // Any hit on a player. shortcut: in co-op one player's hit restarts everyone; revisit when co-op lands.
  function hit(s, q, cause) {
    if (q.inv > 0 || q.safe > 0 || s.restart) return;
    if (q.dodge >= DODGE.dash - DODGE.just - q.held) { // inside the just window (the press tick already counted one down)
      if (!q.justed) {
        q.justed = true; q.riposte = DODGE.riposte; q.dodgeCd = 0; q.safe = DODGE.safe;
        if (!q.chainT) { q.chain = DODGE.chain; q.chainT = DODGE.chainT; }
        s.events.push({ t: 'perfect', x: q.x + q.w / 2, y: q.y + q.h / 2, cause });
        const b = finaleOf(s);
        if (b && CFG(b).finale.dodge) { q.riposte = 0; addPosture(s, b, CFG(b).finale.dodge); }
      }
      return;
    }
    s.restart = cause;
    s.events.push({ t: 'hurt', x: q.x + q.w / 2, y: q.y + q.h / 2, cause });
  }

  const finaleOf = s => s.enemies.find(e => e.finale); // a boss in its secret last phase
  const gunsDead = s => { const b = finaleOf(s); return !!b && CFG(b).finale.guns === false; }; // Ashen VULKARN's dead guns

  function restart(s) {
    const cause = s.restart; s.restart = null;
    const boss = s.enemies.find(e => e.type === 'boss');
    s.lives--; s.flaw = true; // a life lost anywhere in the chapter: no secret phase this run
    if (s.lives < 0) { s.lives = 0; s.phase = 'dead'; s.events.push({ t: 'lose' }); return; }
    s.bullets = []; s.bombs = []; s.pickups = [];
    if (s.blades) s.blades = [];
    if (s.spokes) { s.spokes = []; s.spokeDrop = false; }
    if (s.bolas) s.bolas = [];
    if (s.wires) { // a wave's wires all go; a boss phase loses only its own half and starts its clock again
      const k = s.wclock;
      s.wires = boss && k ? s.wires.filter(w => !k.list.includes(w.n)) : [];
      if (k) { k.i = 0; k.t = k.every; }
    }
    s.players.forEach((p, i) => {
      Object.assign(p, { x: CH(s).respawn.x + i * 40, y: FLOOR_Y - p.h, vx: 0, vy: 0, inv: RESPAWN_INV, parry: 0, parryCd: 0, cd: 0, dodge: 0, dodgeCd: 0, riposte: 0, safe: 0, held: 0, dbuf: 0, chain: 0, chainT: 0, high: false });
      if (s.cp) { p.guns = s.cp[i].guns.map(g => ({ ...g })); p.cur = s.cp[i].cur; }
      if (s.view === 'angled') standNear(s, p, CH(s).respawn.x + 11 + i * 40, FLOOR_Y);
    });
    if (boss) {
      if (CFG(boss).fly) boss.y = CFG(boss).spawn.y;
      Object.assign(boss, { hp: boss.max, posture: 0, state: 'trans', t: 90, x: CFG(boss).spawn.x, vx: 0, clean: false });
      if (s.view === 'angled') toHub(s, boss);
      forget(boss);
    } else if (s.phase === 'wave') {
      s.enemies = []; s.wave--; s.phase = 'break'; s.timer = 90; // director rebuilds the same wave
    }
    s.events.push({ t: 'lifelost', left: s.lives, cause, boss: !!boss });
  }

  function sideMove(s, p, inp) {
    const accel = p.ground ? 1.2 : 0.7, max = 4.2;
    if (p.dodge > 0) { p.dodge--; p.vx = p.dodgeDir * DODGE.speed; p.vy = Math.min(p.vy, 0); if (p.dodge === 0) p.vx = p.dodgeDir * max; }
    else if (inp.left) p.vx = Math.max(-max, p.vx - accel);
    else if (inp.right) p.vx = Math.min(max, p.vx + accel);
    else p.vx *= p.ground ? 0.7 : 0.95;
    if (p.ground) p.jumps = 2;
    if (inp.jump && !p.prevJump && p.jumps > 0) {
      p.vy = p.jumps === 2 ? -11.5 : -9.5; p.jumps--; p.ground = false;
      s.events.push({ t: 'jump', x: p.x + p.w / 2, y: p.y + p.h });
    }
    p.prevJump = !!inp.jump;
    if (inp.down && p.ground) p.drop = 10;
    if (p.drop > 0) p.drop--;
    moveBody(p, p.drop > 0, CH(s).platforms);
    if (p.ground) p.high = p.y + p.h < FLOOR_Y - 1;
  }

  // Angled view: eight ways on the page, no gravity and no jump (jump moves up the page). A dash stops dead where it
  // ends. Nothing leaves the ring (user, 2026-11-29: walking off was far too hard): a step or a dash that would leave it
  // slides along its edge instead, so the ring is a track round the boss.
  function movePlane(s, p, inp) {
    const x = (inp.right ? 1 : 0) - (inp.left ? 1 : 0), y = (inp.down ? 1 : 0) - (inp.jump ? 1 : 0), n = Math.hypot(x, y);
    let stop = false; const ice = s.ice, acc = ice ? ICE.accel : PLANE.accel;
    if (p.dodge > 0) { p.dodge--; p.vx = p.dashX * PLANE.dash; p.vy = p.dashY * PLANE.dash; stop = p.dodge === 0; }
    else if (n) {
      const dx = x / n * PLANE.max - p.vx, dy = y / n * PLANE.max - p.vy, far = Math.hypot(dx, dy), k = far > acc ? acc / far : 1;
      p.vx += dx * k; p.vy += dy * k;
    } else { const f = ice ? ICE.friction : PLANE.friction; p.vx *= f; p.vy *= f; }
    p.prevJump = !!inp.jump;
    const B = PB(s);
    p.x = Math.max(B.x0 - p.w / 2, Math.min(B.x1 - p.w / 2, p.x + p.vx));
    p.y = Math.max(B.y0 - p.h, Math.min(B.y1 - p.h, p.y + p.vy * PLANE.depth));
    if (stop) { p.vx = ice ? p.dashX * PLANE.max : 0; p.vy = ice ? p.dashY * PLANE.max : 0; } // on ice a dash slides on
    p.ground = true; p.jumps = 2; p.high = false;
    if (ice) return; // the frozen page: stand anywhere on it
    const f = foot(p), q = nearest(walkways(s), f.x, f.y);
    if (q.d > PLANE.walk) { const k = PLANE.walk / q.d; p.x = q.x + (f.x - q.x) * k - p.w / 2; p.y = q.y + (f.y - q.y) * k - p.h; }
  }

  function stepPlayer(s, p, inp, idx) {
    // Sekiro parry: short window; whiffing costs a cooldown, a successful parry refunds it (chain parries).
    if (p.parry > 0 && --p.parry === 0 && p.parryCd > 0) { // the window closed on nothing: duelists see a whiff
      for (const e of s.enemies) if (CFG(e) && e.state !== 'trans' && e.state !== 'stagger') e.whiffed = true;
    }
    if (p.parryCd > 0) p.parryCd--;
    if (inp.parry && !p.prevParry && p.parryCd === 0) {
      p.parry = PARRY.window; p.parryCd = PARRY.cd;
      s.events.push({ t: 'parrytry', x: p.x + p.w / 2, y: p.y + p.h / 2 });
    }
    p.prevParry = !!inp.parry;

    p.aim = inp.aim || 0; // angle from the shoulder (x center, y + SHOULDER)
    p.face = Math.cos(p.aim) >= 0 ? 1 : -1;
    if (p.dodgeCd > 0) p.dodgeCd--;
    if (p.riposte > 0) p.riposte--;
    if (p.chainT > 0 && --p.chainT === 0) p.chain = 0; // unused chain dodges run out
    const tap = inp.dodge && !p.prevDodge; // a tap refused mid-dash waits `buf` ticks for a chain (a double-tap before a perfect dodge)
    if (tap && p.dodge > 0 && p.chain === 0) p.dbuf = DODGE.buf; else if (p.dbuf > 0) p.dbuf--;
    if ((tap || (p.dbuf > 0 && p.chain > 0)) && ((p.dodgeCd === 0 && p.dodge === 0) || p.chain > 0)) {
      p.dbuf = 0; if (p.chain > 0) p.chain--; // a chain dodge: instant, may cancel the dash; the last one sets the usual cooldown
      p.dodge = DODGE.dash; p.dodgeCd = p.chain > 0 ? 0 : DODGE.cd; p.justed = false; p.held = p.safe;
      p.dodgeDir = inp.left ? -1 : inp.right ? 1 : p.face;
      if (s.view === 'angled') { // any direction on the page; with no key held, toward the side being aimed at
        const x = (inp.right ? 1 : 0) - (inp.left ? 1 : 0), y = (inp.down ? 1 : 0) - (inp.jump ? 1 : 0), n = Math.hypot(x, y);
        p.dashX = n ? x / n : p.face; p.dashY = n ? y / n : 0;
      }
      s.events.push({ t: 'dodge', x: p.x + p.w / 2, y: p.y + p.h / 2 });
    }
    p.prevDodge = !!inp.dodge;

    if (s.view === 'angled') movePlane(s, p, inp);
    else sideMove(s, p, inp);

    if (inp.swap && !p.prevSwap && p.guns.length > 1) {
      p.cur = (p.cur + 1) % p.guns.length;
      s.events.push({ t: 'swap', p: idx });
    }
    p.prevSwap = !!inp.swap;

    if (p.cd > 0) p.cd--;
    const g = p.guns[p.cur], wp = WEAPONS[g.id];
    if (wp.charge) stepBolt(s, p, inp, g, wp, idx); // the bolt caster fires on release
    else if (inp.shoot && p.cd === 0 && p.parry === 0 && p.dodge === 0) { // no firing during parry/dodge: those poses hide the gun arm
      if (gunsDead(s)) { p.cd = 20; s.events.push({ t: 'empty', p: idx }); } // the guns are dead
      else if (g.ammo === 0) {
        p.cur = 0; // out of ammo: fall back to pistol
        s.events.push({ t: 'empty', p: idx });
      } else if (wp.melee) swing(s, p, g, wp);
      else {
        const n0 = s.bullets.length;
        fire(s, p, p.aim, wp, 'p');
        if (p.riposte > 0) { // riposte shot: counter damage split across pellets
          for (let i = n0; i < s.bullets.length; i++) Object.assign(s.bullets[i], { ctr: true, cdmg: DODGE.dmg / wp.pellets, cpost: DODGE.posture / wp.pellets, dmg: s.bullets[i].dmg * 3 });
          p.riposte = 0;
          s.events.push({ t: 'riposte', x: p.x + p.w / 2, y: p.y + p.h * 0.4 });
        }
        if (g.ammo > 0) g.ammo--;
        p.cd = wp.rate;
        s.events.push({ t: 'shot', gun: g.id, x: p.x + p.w / 2, y: p.y + SHOULDER, a: p.aim });
      }
    }
    if (p.inv > 0) p.inv--;
    if (p.safe > 0) p.safe--;
  }

  // the hatchet: one swing hits every enemy in front within reach, on the press tick. Mobs take hp, duelists posture,
  // the boss gun damage (gunMul, x3 staggered) and posture outside a stagger. A riposte swing is a counter.
  function swing(s, p, g, wp) {
    const angled = s.view === 'angled', o = angled ? foot(p) : center(p), hits = [];
    for (const e of s.enemies) {
      if (e.hp <= 0) continue;
      // the nearest point of its body (side view; a tall boss is hit at its skirt), or its foot circle on the page
      const c = angled ? foot(e) : { x: Math.max(e.x, Math.min(e.x + e.w, o.x)), y: Math.max(e.y, Math.min(e.y + e.h, o.y)) };
      const d = Math.hypot(c.x - o.x, c.y - o.y) - (angled ? e.w / 2 : 0), a = d > 1 ? Math.atan2(c.y - o.y, c.x - o.x) : p.aim;
      if (d > wp.reach || Math.abs(Math.atan2(Math.sin(a - p.aim), Math.cos(a - p.aim))) > wp.arc / 2) continue;
      hits.push(e.id);
      const C = CFG(e), ctr = p.riposte > 0;
      if (e.type === 'boss') { damageBoss(s, e, ctr ? DODGE.dmg : wp.dmg, ctr ? 'counter' : 'gun'); if (e.state !== 'stagger') addPosture(s, e, ctr ? DODGE.posture : wp.posture); }
      else if (C) { s.events.push({ t: 'clink', x: c.x, y: c.y }); addPosture(s, e, ctr ? DODGE.posture : wp.posture); }
      else { e.hp -= wp.dmg; s.events.push({ t: 'hit', ...center(e), kind: e.type }); }
    }
    if (p.riposte > 0 && hits.length) { p.riposte = 0; s.events.push({ t: 'riposte', x: p.x + p.w / 2, y: p.y + p.h * 0.4 }); }
    if (g.ammo > 0) g.ammo--;
    p.cd = wp.rate;
    s.events.push({ t: 'swing', x: o.x, y: o.y, a: p.aim, hits: hits.length });
  }
  // the bolt caster: hold shoot to charge (KITE still moves); release fires. Full charge: a piercing bolt.
  function stepBolt(s, p, inp, g, wp, idx) {
    const busy = p.parry > 0 || p.dodge > 0;
    if (inp.shoot && p.cd === 0 && !busy) {
      if (gunsDead(s)) { p.cd = 20; p.charge = 0; s.events.push({ t: 'empty', p: idx }); }
      else if (g.ammo === 0) { p.cur = 0; p.charge = 0; s.events.push({ t: 'empty', p: idx }); }
      else { if (!p.charge) s.events.push({ t: 'charge', x: p.x + p.w / 2, y: p.y + SHOULDER }); p.charge = Math.min(wp.charge, (p.charge || 0) + 1); }
    } else if (p.charge > 0 && !inp.shoot) {
      if (!busy && p.cd === 0) {
        const full = p.charge >= wp.charge, spec = full ? { ...wp, ...wp.full, pellets: 1, spread: 0 } : wp, n0 = s.bullets.length;
        fire(s, p, p.aim, spec, 'p');
        for (let i = n0; i < s.bullets.length; i++) { const b = s.bullets[i]; b.bolt = true;
          if (full) Object.assign(b, { full: true, pierce: true, hits: [], post: wp.full.posture, bpost: wp.full.bossPosture }); }
        if (p.riposte > 0) { for (let i = n0; i < s.bullets.length; i++) Object.assign(s.bullets[i], { ctr: true, cdmg: DODGE.dmg, cpost: DODGE.posture, dmg: s.bullets[i].dmg * 3 }); p.riposte = 0; s.events.push({ t: 'riposte', x: p.x + p.w / 2, y: p.y + p.h * 0.4 }); }
        if (g.ammo > 0) g.ammo--;
        p.cd = wp.rate;
        s.events.push({ t: 'shot', gun: 'bolt', full, x: p.x + p.w / 2, y: p.y + SHOULDER, a: p.aim });
      }
      p.charge = 0;
    }
  }

  function nearestPlayer(s, e) {
    let best = null, bd = 1e9;
    for (const p of s.players) {
      const d = Math.abs(p.x - e.x) + Math.abs(p.y - e.y);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  function spawnEnemy(s, type, def, at, loot) { // def: which boss (type 'boss' only); at: SPAWNS index; loot: what it drops
    const d = def ? BOSSES[def] : ENEMIES[type];
    const sp = def ? d.spawn : CH(s).spawns[at], hp = (def && d.phases[0].hp) || d.hp; // a phase may have its own hp
    s.enemies.push({ id: s.nextId++, type, def, x: sp.x, y: sp.y, w: d.w, h: d.h, vx: 0, vy: 0,
      ground: false, hp, max: hp, cd: 90, drop: 0, atk: '', loot: loot || '',
      ph: 0, state: 'trans', t: 90, posture: 0, face: 1, combo: 0, turns: {}, staggered: false, whiffed: false, last: '', hitDone: false });
    s.events.push({ t: type === 'boss' ? 'boss' : 'spawn', x: sp.x, y: sp.y });
  }

  function spawnBoss(s, def) {
    s.phase = 'boss'; s.wave = CH(s).waves.length;
    if (s.wires && s.wires.length) { // the boss cuts the waves' wires as it arrives (its phases build their own)
      s.events.push({ t: 'wirecut', lines: s.wires.filter(w => !w.form).map(seg) }); s.wires = []; }
    spawnEnemy(s, 'boss', def || CH(s).boss);
    checkpoint(s);
    const b = s.enemies[s.enemies.length - 1];
    b.clean = !s.flaw; // the secret phase needs the whole chapter without a life lost, from wave 1
    if (s.wires) setClock(s, CFG(b).phases[0].wires);
    setView(s, CFG(b).phases[0].view || 'side');
    return b;
  }

  // kind: 'gun' (20%, x3 staggered) | 'counter' (full, x3 staggered) | 'flat' (execute: exact amount)
  function damageBoss(s, e, dmg, kind) {
    const C = CFG(e), P = phaseOf(e), last = e.ph === C.phases.length - 1, one = e.finale && P.oneExecute;
    if (e.state === 'trans' || (one && kind !== 'flat')) return;
    const mul = kind === 'flat' ? 1 : (kind === 'gun' ? P.gunMul ?? C.gunMul : 1) * (e.state === 'stagger' ? C.staggerMul : 1);
    e.hp -= one ? e.hp : dmg * mul; // Ashen ends on one execute
    s.events.push({ t: 'hit', x: e.x + e.w / 2, y: e.y + e.h / 2, kind: 'boss', big: kind !== 'gun' });
    if (e.hp <= 0 && !last && !e.finale) { // phase break: new checkpoint + a life back
      e.ph++; e.max = C.phases[e.ph].hp || C.hp; e.hp = e.max; e.state = 'trans'; e.t = 120; e.posture = 0; e.vx = 0; forget(e);
      s.bullets = s.bullets.filter(b => b.team === 'p'); s.bombs = []; if (s.blades) s.blades = []; if (s.spokes) dropSpokes(s, true); if (s.bolas) s.bolas = [];
      if (C.lifePerBreak !== false) s.lives = Math.min(MAX_LIVES, s.lives + 1);
      checkpoint(s);
      if (s.wires) { // into the angled phases every missing wire forms at once: the ring needs them all
        if (C.phases[e.ph].view === 'angled') for (const n of Object.keys(CH(s).wires)) formWire(s, n, true);
        setClock(s, C.phases[e.ph].wires);
      }
      setView(s, C.phases[e.ph].view || 'side');
      s.events.push({ t: 'phase', n: e.ph + 1, x: e.x + e.w / 2, y: e.y + e.h / 2 });
    } else if (e.hp <= 0 && last && e.clean && C.finale && !e.finale) { // flawless fight: the secret finale
      const F = C.finale;
      Object.assign(e, { finale: true, max: F.hp || e.max, hp: F.hp || e.max, state: 'trans', t: 180, posture: 0, vx: 0 });
      forget(e);
      s.bullets = []; s.bombs = []; s.pickups = [];
      for (const p of s.players) { p.riposte = 0; p.inv = Math.max(p.inv, 60); }
      if (F.secret) { // the Surveyor's cold hell: the paths go, the page freezes to ice
        if (s.spokes) { s.spokes = []; s.spokeDrop = false; } if (s.bolas) s.bolas = [];
        s.ice = !!F.ice;
        s.events.push({ t: 'secret', def: e.def, x: e.x + e.w / 2, y: e.y + e.h / 2, lives: s.lives });
      } else s.events.push({ t: 'ashen', x: e.x + e.w / 2, y: e.y + e.h / 2, lives: s.lives });
      s.lives = 0; // he takes every spare life: the next hit ends the run
    }
  }

  function addPosture(s, e, n) {
    if (e.state === 'stagger' || e.state === 'trans') return; // no gaining (or re-staggering) mid-stagger
    const C = CFG(e); if (!C) return;
    e.posture += n; e.postT = s.tick;
    if (e.posture >= C.postureMax && e.state !== 'trans') {
      e.state = 'stagger'; e.t = C.stagger; e.posture = C.postureMax; e.vx = 0; e.staggered = true;
      s.events.push({ t: 'stagger', x: e.x + e.w / 2, y: e.y });
    }
  }

  // Bosses and duelists answer what KITE does, by fixed rules: the same play always gets the same fight, so it can be
  // learned and steered. When the rest ends, the first rule that applies and that this phase has picks the attack:
  //   staggered: it was just staggered. whiffed: a parry hit nothing since its last move, and none has landed since.
  //   high: KITE last stood on a ledge. far: KITE is NEAR px or more away. near: otherwise.
  // Each rule runs its own list in order; a retry or a new phase starts the lists again. A whiff is never answered twice
  // running, so whiffing on purpose can't lock a boss into the one attack that misses you.
  const NEAR = 250;
  function answer(s, e, P, p, dx) {
    const far = s.ice ? !(p && Math.hypot(foot(p).x - foot(e).x, foot(p).y - foot(e).y) < ICE.near) // ice: near is close to the hub
      : s.view === 'angled' ? !(p && onSpoke(s, p)) : Math.abs(dx) >= NEAR; // angled: the ring is far, a path is near
    const now = { staggered: e.staggered, whiffed: e.whiffed && e.last !== 'whiffed', high: p && p.high, far, near: true };
    const rule = Object.keys(now).find(k => now[k] && P.react[k]), list = P.react[rule];
    const turns = e.turns || (e.turns = {}), n = turns[rule] || 0;
    turns[rule] = n + 1; e.staggered = e.whiffed = false; e.last = rule;
    return list[n % list.length];
  }
  function forget(e) { Object.assign(e, { turns: {}, staggered: false, whiffed: false, last: '', sets: 0, next: null }); }
  // a parry that lands forgives an earlier miss, so a second press that connects isn't answered like a miss
  function forgive(s) { for (const e of s.enemies) if (CFG(e)) e.whiffed = false; }

  function bossTele(s, e, atk, ticks) {
    e.state = 'tele'; e.atk = atk; e.t = ticks;
    s.events.push({ t: 'tele', atk, x: e.x + e.w / 2, y: e.y });
  }

  const bolt = (s, e, angle, speed) => fire(s, e, angle, { pellets: 1, spread: 0, speed, dmg: 0 }, 'e'); // one magenta ember

  function stepBoss(s, e, p, dx, dir, dy) {
    const ph = e.ph, C = CFG(e), P = phaseOf(e);
    e.t--;
    const V = P.waves, waves = !!(V && p && s.view === 'angled'), through = (V && V.through) || [];
    if (waves) e.wv = (e.wv || 0) + 1; // ticks since the last wave
    if (e.state !== 'stagger' && e.posture > 0 && s.tick - (e.postT || 0) > C.postureGrace) e.posture = Math.max(0, e.posture - C.postureDrain);
    if (e.state !== 'tele' && e.state !== 'act' && (e.line || e.marks || e.path)) { e.line = e.saw = e.marks = null; if (e.path) e.path = e.cut = null; } // a broken attack's lines go
    if (e.state === 'trans' || e.state === 'stagger' || e.state === 'recover') {
      e.vx *= 0.85;
      if (waves && through.includes(e.atk) && e.state === 'recover' && e.wv >= V.every) { fireWave(s, e, p, V, e.wn = (e.wn || 0) + 1); e.wv = 0; }
      if (e.t <= 0) {
        if (e.state === 'stagger') e.posture = P.keep ?? 0;
        if (!(e.state === 'recover' && through.includes(e.atk))) e.wv = 0; // after a quiet special the waves start a full gap later
        e.state = 'idle'; e.t = P.rest;
      }
    } else if (e.state === 'idle') {
      if (C.fly) { if (p) e.face = dir; e.vx = 0; } // a flyer hovers (moveFly)
      // the standard attack: waves of magenta between the specials. The special is chosen as the lull starts: before a
      // big one the waves go quiet so its tell reads; a small one in `through` lets them run on through it.
      if (waves && e.t === V.lull && !e.next) e.next = answer(s, e, P, p, dx);
      const quiet = waves && e.t <= V.lull && !through.includes(e.next);
      if (waves && !quiet && e.wv >= V.every) { fireWave(s, e, p, V, e.wn = (e.wn || 0) + 1); e.wv = 0; }
      else {
        if (p) { e.face = dir; e.vx = Math.abs(dx) > 160 ? dir * 1.3 : e.vx * 0.8; }
        // follow the player between levels so lunges can reach: drop through or hop up
        if (e.ground && dy > 60) e.drop = 12;
        if (waited(e, 'climb', e.ground && dy < -70, 25)) e.vy = -13.5;
      }
      if (e.t <= 0) {
        let pick = e.next || answer(s, e, P, p, dx); e.next = null;
        if (pick === 'combo') { e.combo = ph >= 2 ? 3 : 2; pick = 'lunge'; } else e.combo = 1;
        if (pick === 'mark') { // each mark in a phase is smaller and quicker: 8 lines, then 6, then 4
          const k = Math.min(e.sets || 0, P.mark.tele.length - 1); e.sets = (e.sets || 0) + 1;
          bossTele(s, e, pick, P.mark.tele[k]); e.marks = { n: P.mark.lines[k], T: P.mark.tele[k], a: markSet(center(p), P.mark.lines[k], 1), b: null, ya: center(p).y, yb: 0 };
        } else bossTele(s, e, pick, P.tele[pick]);
      }
    } else if (e.state === 'tele') {
      e.vx *= 0.7;
      if (p && e.t > 10) e.face = dir; // tracks you, then commits
      if (e.atk === 'rush' && p && P.tele.rush - e.t <= GUIDE.crawl) e.path = rushPath(foot(e), foot(p), PB(s)); // follows KITE while pale, then holds
      if (s.view === 'angled' && e.atk === 'lunge' && p && e.t > 10) { e.grab = foot(p); e.reach = 0; } // the grab aims at KITE's feet, then holds
      if (GUIDES.includes(e.atk) && p && P.tele[e.atk] - e.t <= GUIDE.crawl) e.line = guideLine(s, e, p); // follows KITE while pale, then holds
      if (e.atk === 'beam' && p && e.t > BEAM.hold) e.line = guideLine(s, e, p); // the beam's band follows KITE, then holds
      if (waves && through.includes(e.atk) && e.wv >= V.every) { fireWave(s, e, p, V, e.wn = (e.wn || 0) + 1); e.wv = 0; }
      if (e.atk === 'mark' && p && e.t === MARK.late) { e.marks.b = markSet(center(p), e.marks.n, -1); e.marks.yb = center(p).y; s.events.push({ t: 'markset', ...center(p) }); }
      if (e.t <= 0) {
        const aim = p ? Math.atan2((p.y + p.h / 2) - (e.y + e.h / 2), dx) : 0;
        if (e.atk === 'beam') { e.state = 'act'; e.t = BEAM.live; e.hitDone = false; e.line = e.line || (p && guideLine(s, e, p)); s.events.push({ t: 'beam', x: e.line.x, y: e.line.y, a: e.line.a }); }
        else if (GUIDES.includes(e.atk)) { e.state = 'act'; e.t = 999; e.saw = { d: 0, back: false, x: e.line.x, y: e.line.y }; s.events.push({ t: 'guide', atk: e.atk, x: e.line.x, y: e.line.y, a: e.line.a }); }
        else if (e.atk === 'rush') { e.state = 'act'; e.t = 999; e.path = e.path || rushPath(foot(e), p ? foot(p) : foot(e), PB(s)); e.cut = { d: 0, done: false, len: pathLen(e.path), ...pathAt(e.path, 0) }; s.events.push({ t: 'rush', x: e.cut.x, y: e.cut.y }); }
        else if (e.atk === 'mark') { e.state = 'act'; e.t = MARK.live; s.events.push({ t: 'battack', atk: 'mark', ...center(e) }); }
        else if (e.atk === 'crescent') { e.state = 'act'; e.t = CRESCENT.gap + 1; throwCrescent(s, e, p, false); }
        else if (e.atk === 'lunge' || e.atk === 'sweep') { e.state = 'act'; e.t = e.atk === 'sweep' ? 60 : 26; e.hitDone = false; s.events.push({ t: 'lunge', atk: e.atk, x: e.x + e.w / 2, y: e.y + e.h / 2 }); }
        else if (e.atk === 'spiral') { e.state = 'act'; e.t = 60; }
        else if (e.atk === 'floor' || e.atk === 'shock' || e.atk === 'storm') {
          e.state = 'act'; e.t = 80; s.events.push({ t: 'hazard', atk: e.atk });
          if (e.atk === 'storm') for (let i = 0; i < 16; i++) fire(s, e, (i / 16) * Math.PI * 2, { pellets: 1, spread: 0, speed: 4, dmg: 0 }, 'e');
        }
        else {
          if (e.atk === 'burst') {
            const n0 = s.bullets.length;
            fire(s, e, aim, { pellets: ph === 0 ? 3 : 5, spread: 0.2, speed: 8, dmg: 0 }, 'e');
            for (let i = n0; i < s.bullets.length; i++) s.bullets[i].refl = true; // gold orbs: parry to deflect
          }
          if (e.atk === 'drops' && p) { // a ring of gold drops from the hub, the first one aimed at KITE's feet: parry one back
            const f = foot(p), h = foot(e), a0 = Math.atan2(f.y - h.y, f.x - h.x), n0 = s.bullets.length;
            for (let i = 0; i < DROPS.n; i++) fire(s, e, a0 + i / DROPS.n * Math.PI * 2, { pellets: 1, spread: 0, speed: DROPS.speed, dmg: 0 }, 'e');
            for (let i = n0; i < s.bullets.length; i++) s.bullets[i].refl = true;
          }
          if (e.atk === 'bloom' && p) { // seeds that burst into leaves swaying side to side
            const h = foot(e), f = foot(p), a0 = Math.atan2(f.y - h.y, f.x - h.x);
            for (let i = 0; i < BLOOM.seeds; i++) { const a = a0 + i / BLOOM.seeds * Math.PI * 2;
              s.bullets.push({ x: h.x, y: h.y, vx: Math.cos(a) * BLOOM.seedSpeed, vy: Math.sin(a) * BLOOM.seedSpeed, dmg: 0, team: 'e', life: 600, src: e.id, seed: BLOOM.split }); }
          }
          if (e.atk === 'bolas' && p) { // two magenta orbs on a cord, spinning, thrown at where KITE stands
            const h = at(s, e), f = at(s, p), a = Math.atan2(f.y - h.y, f.x - h.x);
            (s.bolas || (s.bolas = [])).push({ x: h.x, y: h.y, a, vx: Math.cos(a) * BOLAS.speed, vy: Math.sin(a) * BOLAS.speed, life: BOLAS.life, orbs: [1, 1] });
          }
          if (e.atk === 'spray') {
            const n = 14 + ph * 4;
            for (let i = 0; i < n; i++) fire(s, e, (i / n) * Math.PI * 2 + 0.15, { pellets: 1, spread: 0, speed: 5, dmg: 0 }, 'e');
          }
          if (e.atk === 'bomb') {
            const B = P.bombs;
            for (let i = 0; i < B.n; i++) s.bombs.push({ src: e.id, x: e.x + e.w / 2 - 10, y: e.y, w: 20, h: 20,
              vx: B.n === 1 ? e.face * 3 : (i / (B.n - 1) - 0.5) * 10, vy: -10 - i, ground: false, hits: B.hits, need: B.hits, timer: B.time, max: B.time });
          }
          if (e.atk === 'nova') for (const q of s.players) hit(s, q, 'nova');
          s.events.push({ t: 'battack', atk: e.atk, x: e.x + e.w / 2, y: e.y + e.h / 2 });
          if (e.state === 'stagger') return; // a perfect dodge broke him
          e.state = 'recover'; e.t = 30;
        }
      }
    } else if (e.state === 'act') {
      if (e.atk === 'beam') { // magenta, no parry: the whole band burns for BEAM.live ticks; step out of it or dodge through
        const g = e.line, ux = Math.cos(g.a), uy = Math.sin(g.a);
        for (const q of s.players) if (!e.hitDone && q.inv === 0) { const f = foot(q), along = (f.x - g.x) * ux + (f.y - g.y) * uy;
          if (along >= 0 && along <= g.len && Math.abs((f.y - g.y) * ux - (f.x - g.x) * uy) <= BEAM.half + PLANE.core) { e.hitDone = true; hit(s, q, 'beam'); if (e.state === 'stagger') return; } }
        if (e.t <= 0) { e.state = 'recover'; e.t = 30; }
      } else if (e.atk === 'lunge' && s.view === 'angled') stepGrab(s, e, C, P);
      else if (e.atk === 'lunge') {
        e.vx = e.face * 13;
        const box = reachBox(e, 'lunge', { x: e.x - 6, y: e.y, w: e.w + 12, h: e.h });
        for (const q of s.players) if (!e.hitDone && overlap(box, q)) {
          if (q.parry > 0) {
            e.hitDone = true; q.parry = 0; q.parryCd = 0; q.vx = e.face * 4; forgive(s);
            e.vx = -e.face * 6;
            s.events.push({ t: 'parry', x: (e.x + e.w / 2 + q.x + q.w / 2) / 2, y: q.y + q.h / 2 });
            addPosture(s, e, P.parry ?? C.posturePerParry);
            if (e.state === 'stagger') return;
            e.t = 0; // parry ends this swing
          } else if (q.inv === 0) { e.hitDone = true; hit(s, q, 'lunge'); if (e.state === 'stagger') return; }
        }
        if (e.t <= 0 || (e.face < 0 && e.x <= 0) || (e.face > 0 && e.x >= W - e.w)) {
          e.vx = 0;
          if (--e.combo > 0) bossTele(s, e, 'lunge', 20 - Math.min(ph, 2) * 2);
          else { e.state = 'recover'; e.t = 45; } // punish window
        }
      } else if (e.atk === 'sweep') { // perilous: low dash along the floor, parry does nothing — jump it
        e.vx = e.face * 15;
        const feet = e.y + e.h; // low along whatever it stands on: a sweep on a platform misses the floor below
        for (const q of s.players) if (!e.hitDone && q.y + q.h >= feet - 26 && q.y + q.h <= feet + 4 && overlap(reachBox(e, 'sweep', { x: e.x, y: feet - 40, w: e.w, h: 40 }), q)) { e.hitDone = true; hit(s, q, 'sweep'); }
        if (e.state === 'stagger') return;
        if (e.t <= 0 || (e.face < 0 && e.x <= 0) || (e.face > 0 && e.x >= W - e.w)) { e.vx = 0; e.state = 'recover'; e.t = 40; }
      } else if (GUIDES.includes(e.atk)) { // the saw runs the line; a parried gold saw runs back cyan into the boss
        const g = e.line, w = e.saw;
        if (!w.back) {
          w.d += GUIDE.speed; w.x = g.x + Math.cos(g.a) * w.d; w.y = g.y + Math.sin(g.a) * w.d;
          for (const q of s.players) if (!w.back && w.d < g.len + GUIDE.r && sawTouches(w, q, s)) {
            if (e.atk === 'guideG' && q.parry > 0) {
              w.back = true; q.parry = 0; q.parryCd = 0; forgive(s);
              s.events.push({ t: 'parry', x: w.x, y: w.y, saw: true });
            } else if (q.inv === 0) { hit(s, q, e.atk); if (s.restart) w.d = 1e9; } // a perfect dodge lets it fly on
          }
          if (!w.back && w.d >= g.len) { e.state = 'recover'; e.t = 30; }
        } else {
          const c = at(s, e), a = Math.atan2(c.y - w.y, c.x - w.x);
          w.x += Math.cos(a) * GUIDE.back; w.y += Math.sin(a) * GUIDE.back;
          if (Math.hypot(c.x - w.x, c.y - w.y) <= GUIDE.back || sawTouches(w, e, s)) {
            if (e.type === 'boss') { damageBoss(s, e, GUIDE.counter, 'counter'); addPosture(s, e, C.posturePerParry); }
            else addPosture(s, e, C.postureMax); // a duelist's own saw staggers it
            if (e.state === 'act') { e.state = 'recover'; e.t = 30; }
          }
        }
      } else if (e.atk === 'rush') { // the sent cut runs its path; it tests KITE once, as it passes the point nearest him
        const c = e.cut; c.d = Math.min(c.len, c.d + RUSH.speed); Object.assign(c, pathAt(e.path, c.d));
        for (const q of s.players) if (!c.done) { const k = pathNear(e.path, foot(q)); if (k.at <= c.d) { c.done = true; if (k.d <= RUSH.r) hit(s, q, 'rush'); } }
        if (c.d >= c.len) { e.state = 'recover'; e.t = 30; } // the path's own end: 900, or the second page edge
      } else if (e.atk === 'mark') { // every line cuts at once; the diamond cells between are safe
        const lines = [...e.marks.a, ...(e.marks.b || [])];
        for (const q of s.players) if (q.inv === 0 && lines.some(l => segBox(l, q, MARK.half))) hit(s, q, 'mark');
        if (e.t <= 0) { e.state = 'recover'; e.t = 30; }
      } else if (e.atk === 'crescent') { // the second blade flies high
        if (e.t === 1) throwCrescent(s, e, p, true);
        if (e.t <= 0) { e.state = 'recover'; e.t = 30; }
      } else if (e.atk === 'spiral') { // three turning arms, 40 embers over 60 ticks
        if (e.t % 3) { const k = Math.floor((60 - e.t) * 2 / 3); bolt(s, e, k % 3 / 3 * Math.PI * 2 + k * 0.12, 3); }
        if (e.t <= 0) { e.state = 'recover'; e.t = 20; }
      } else { // floor/storm: everything on the ground burns; shock: every platform is live
        e.vx *= 0.8;
        for (const q of s.players) {
          const onFloor = q.y + q.h >= FLOOR_Y - 1;
          if (q.ground && (e.atk === 'shock' ? !onFloor : onFloor)) hit(s, q, e.atk);
        }
        if (e.t <= 0) { e.state = 'recover'; e.t = 20; }
      }
    }
  }

  // The grab (angled lunge): an arm shoots straight from the hub at where KITE stood when it committed, GRAB.speed a
  // tick, GRAB.over past it. It hits his foot core anywhere along its length. Parried, it knocks back for posture and
  // lies down as a path from his feet to GRAB.gap px from the hub (at most GRAB.max; the oldest goes unless he's on it).
  // The rush (angled): a sent cut (user, 2026-11-29: the boss stays on the hub). Its path runs from the hub through
  // KITE's feet to the page edge, bounces once and is `len` long in all; the cut runs it at `speed` and tests KITE once,
  // at its closest pass, within `r` of his feet: a dodge in the just window there is perfect, a step off the path is safe.
  const RUSH = { len: 900, speed: 16, r: 20 };
  function rushPath(h, k, B = { x0: 0, y0: 0, x1: W, y1: H }) {
    let x = h.x, y = h.y, a = Math.atan2(k.y - h.y, k.x - h.x), left = RUSH.len, bounces = 0; const pts = [[x, y]];
    while (left > 0 && bounces < 2) {
      const dx = Math.cos(a), dy = Math.sin(a);
      const tx = dx > 1e-9 ? (B.x1 - x) / dx : dx < -1e-9 ? (B.x0 - x) / dx : Infinity, ty = dy > 1e-9 ? (B.y1 - y) / dy : dy < -1e-9 ? (B.y0 - y) / dy : Infinity, d = Math.min(tx, ty, left);
      x += dx * d; y += dy * d; left -= d; pts.push([x, y]);
      if (left > 0) { bounces++; a = tx < ty ? Math.PI - a : -a; }
    }
    return pts;
  }
  const pathLen = pts => pts.slice(1).reduce((n, q, i) => n + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0);
  function pathAt(pts, d) { // the point d along a path
    for (let i = 1; i < pts.length; i++) { const [x1, y1] = pts[i - 1], [x2, y2] = pts[i], l = Math.hypot(x2 - x1, y2 - y1);
      if (d <= l || i === pts.length - 1) { const u = l ? Math.min(1, d / l) : 0; return { x: x1 + (x2 - x1) * u, y: y1 + (y2 - y1) * u }; } d -= l; }
    return { x: pts[0][0], y: pts[0][1] };
  }
  function pathNear(pts, f) { // the path's point nearest f: how far along it (`at`) and how far from f (`d`)
    let best = { at: 0, d: 1e9 }, run = 0;
    for (let i = 1; i < pts.length; i++) { const g = [...pts[i - 1], ...pts[i]], q = closest(g, f.x, f.y);
      if (q.d < best.d) best = { at: run + Math.hypot(q.x - g[0], q.y - g[1]), d: q.d }; run += Math.hypot(g[2] - g[0], g[3] - g[1]); }
    return best;
  }
  const DROPS = { n: 10, speed: 3.2 };
  // the bullet waves (angled standard attack): a ring of `n` magenta bullets from the hub, the first aimed at KITE's
  // feet, so standing still is never safe; they die a little past the ring. P4 adds a slower ring between them.
  function fireWave(s, e, p, V, k) {
    const h = foot(e), f = foot(p), a0 = Math.atan2(f.y - h.y, f.x - h.x), life = Math.ceil(((CH(s).ringR || 300) + PLANE.walk + 40) / V.speed);
    const ring = (sp, off, n) => { const n0 = s.bullets.length;
      for (let i = 0; i < n; i++) fire(s, e, a0 + (i + off) / n * Math.PI * 2, { pellets: 1, spread: 0, speed: sp, dmg: 0 }, 'e');
      for (let i = n0; i < s.bullets.length; i++) s.bullets[i].life = Math.ceil(life * V.speed / sp); };
    ring(V.speed, 0, V.n);
    if (V.slow && k % 2) ring(V.slow, 0.5, V.n / 2); // half as many, slower: where it meets a later fast ring the gaps stay open
    s.events.push({ t: 'volley', x: h.x, y: h.y }); // not 'wave': that one is the wave banner
  }
  // bloom (special): seeds fly out and burst into leaves that sway side to side as they drift, so the lanes bend
  const BLOOM = { seeds: 8, seedSpeed: 2.2, split: 55, leaves: 5, fan: 1.1, leafSpeed: 1.5, sway: 1.3, freq: 0.07, leafLife: 260 };
  // The bolas (P4): two orbs (`r`, 1 hp each) on a `cord`-long cord, spinning `spin` a tick, flying at `speed` toward where
  // KITE stood, for `life` ticks. The cord hits like a line; shoot an orb and the cord drops, the other orb flies on alone.
  const BOLAS = { r: 6, cord: 70, spin: 0.12, speed: 2.6, life: 240 };
  const bolasOrb = (o, i) => { const k = (i ? -1 : 1) * BOLAS.cord / 2; return { x: o.x + Math.cos(o.a) * k, y: o.y + Math.sin(o.a) * k }; };
  function stepBolas(s) {
    const angled = s.view === 'angled';
    for (const o of s.bolas) {
      o.x += o.vx; o.y += o.vy; o.a += BOLAS.spin; o.life--;
      if (o.orbs[0] && o.orbs[1]) {
        const p0 = bolasOrb(o, 0), p1 = bolasOrb(o, 1), cord = [p0.x, p0.y, p1.x, p1.y];
        for (const q of s.players) if (o.life > 0 && q.inv === 0 && (angled ? closest(cord, foot(q).x, foot(q).y).d <= PLANE.core + BOLAS.r : segBox(cord, q, BOLAS.r))) {
          hit(s, q, 'bolas'); if (s.restart) o.life = 0;
        }
      } else { // the cord is cut: the orb left flies on as a plain ember
        const i = o.orbs[0] ? 0 : o.orbs[1] ? 1 : -1;
        if (i >= 0) { const q = bolasOrb(o, i); s.bullets.push({ x: q.x, y: q.y, vx: o.vx, vy: o.vy, dmg: 0, team: 'e', life: o.life, src: 0, pel: false }); }
        o.life = 0;
      }
      const B = PB(s); if (o.x < B.x0 - 60 || o.x > B.x1 + 60 || o.y < B.y0 - 60 || o.y > B.y1 + 60) o.life = 0;
    }
    s.bolas = s.bolas.filter(o => o.life > 0);
  } // drops (angled): gold, deflectable
  const GRAB = { speed: 24, over: 30, half: 6, gap: 30, max: 2 };
  function stepGrab(s, e, C, P) {
    const h = foot(e), g = e.grab || h, a = Math.atan2(g.y - h.y, g.x - h.x), L = Math.hypot(g.x - h.x, g.y - h.y) + GRAB.over;
    e.reach = Math.min(L, (e.reach || 0) + GRAB.speed);
    const arm = [h.x, h.y, h.x + Math.cos(a) * e.reach, h.y + Math.sin(a) * e.reach];
    for (const q of s.players) if (!e.hitDone && closest(arm, foot(q).x, foot(q).y).d <= PLANE.core + GRAB.half) {
      e.hitDone = true;
      if (q.parry > 0) {
        q.parry = 0; q.parryCd = 0; forgive(s);
        const f = foot(q), d = Math.hypot(f.x - h.x, f.y - h.y) || 1, lay = !onSpoke(s, q), path = [f.x, f.y, h.x + (f.x - h.x) / d * GRAB.gap, h.y + (f.y - h.y) / d * GRAB.gap];
        if (lay && s.spokes.length >= GRAB.max) { const old = s.spokes[0]; if (!s.players.some(o => onWalk([old], foot(o).x, foot(o).y))) s.spokes.shift(); }
        if (lay && s.spokes.length < GRAB.max) { s.spokes.push(path); s.events.push({ t: 'spoke', x1: path[0], y1: path[1], x2: path[2], y2: path[3] }); }
        s.events.push({ t: 'parry', x: f.x, y: f.y });
        addPosture(s, e, C.posturePerParry);
        if (e.state === 'stagger') { e.reach = 0; return; }
        e.t = 0;
      } else if (q.inv === 0) { hit(s, q, 'lunge'); if (e.state === 'stagger') { e.reach = 0; return; } }
    }
    if (e.t <= 0) { e.reach = 0; e.state = 'recover'; e.t = 45; } // the arm stays out to the end of the swing, then the punish window
  }

  function reachBox(e, atk, box) { // a boss with a weapon reach: extend its hit area forward to the tip
    const reach = CFG(e).reach;
    if (!reach) return box;
    const cx = e.x + e.w / 2, r = reach[atk];
    const left = e.face < 0 ? Math.min(box.x, cx - r) : box.x, right = e.face > 0 ? Math.max(box.x + box.w, cx + r) : box.x + box.w;
    return { x: left, y: box.y, w: right - left, h: box.h };
  }

  const GUIDES = ['guideG', 'guideM'];
  // a guide line: from the boss centre through KITE (his feet in the angled view) to the arena edge
  function guideLine(s, e, p) {
    const c = at(s, e), t = at(s, p), a = Math.atan2(t.y - c.y, t.x - c.x); // angled: from the hub, at his feet
    const ca = Math.cos(a), sa = Math.sin(a), B = s.view === 'angled' ? PB(s) : { x0: 0, y0: 0, x1: W, y1: FLOOR_Y };
    const len = Math.min(ca > 1e-9 ? (B.x1 - c.x) / ca : ca < -1e-9 ? (B.x0 - c.x) / ca : 1e9, sa > 1e-9 ? (B.y1 - c.y) / sa : sa < -1e-9 ? (B.y0 - c.y) / sa : 1e9);
    return { x: c.x, y: c.y, a, len: Math.max(0, len) };
  }
  const at = (s, b) => s.view === 'angled' ? foot(b) : center(b); // where a body is: its feet on the page, else its centre
  function sawTouches(w, b, s) { // the saw's circle against a box; on the page, against the foot (KITE's core, a body's half width)
    if (s && s.view === 'angled') return Math.hypot(w.x - foot(b).x, w.y - foot(b).y) <= GUIDE.r + (b.type ? b.w / 2 : PLANE.core);
    const nx = Math.max(b.x, Math.min(b.x + b.w, w.x)), ny = Math.max(b.y, Math.min(b.y + b.h, w.y));
    return Math.hypot(w.x - nx, w.y - ny) <= GUIDE.r;
  }
  // a mark set: n parallel lines MARK.gap apart, `side` × tilt from vertical, one of them through point c (KITE at the tell)
  function markSet(c, n, side) {
    const th = side * MARK.tilt, tn = Math.tan(th);
    const line = o => { const px = c.x + o * Math.cos(th), py = c.y - o * Math.sin(th); return [px + (-40 - py) * tn, -40, px + (FLOOR_Y + 40 - py) * tn, FLOOR_Y + 40]; };
    return [...Array(n).keys()].map(i => line((i - Math.floor(n / 2)) * MARK.gap));
  }
  // the level KITE stands on: his feet, or the ledge top under him while he is in the air
  function levelOf(s, p) {
    if (p.ground) return p.y + p.h;
    const f = foot(p), tops = CH(s).platforms.filter(q => f.x >= q.x && f.x <= q.x + q.w && q.y >= f.y - 0.01).map(q => q.y);
    return tops.length ? Math.min(...tops) : FLOOR_Y;
  }
  function throwCrescent(s, e, p, high) { // a blade flying flat at KITE's level: low = its bottom at his feet, high = 40 px above
    if (!p) return;
    const lv = levelOf(s, p), c = center(e), dir = Math.sign(p.x + p.w / 2 - c.x) || e.face;
    const k = { x: c.x - CRESCENT.w / 2, y: lv - (high ? CRESCENT.high : 0) - CRESCENT.h, w: CRESCENT.w, h: CRESCENT.h, vx: dir * CRESCENT.speed, high };
    (s.blades || (s.blades = [])).push(k);
    s.events.push({ t: 'crescent', high, x: k.x + k.w / 2, y: k.y + k.h / 2 });
  }
  function stepBlades(s) {
    for (const k of s.blades) {
      k.x += k.vx;
      for (const q of s.players) if (!k.gone && q.inv === 0 && overlap(k, q)) { hit(s, q, k.high ? 'crescentHi' : 'crescent'); k.gone = !!s.restart; }
      if (k.x + k.w < -20 || k.x > W + 20) k.gone = true;
    }
    s.blades = s.blades.filter(k => !k.gone);
  }

  // a flyer ignores gravity. Angled view: it holds still over the hub, and KITE circles it (user, 2026-11-29).
  // Side view: it keeps 150-220 px from KITE on its own side, its centre 30 px above his and between y 120 and 440 (so
  // it never touches the floor), easing 1.5 px a tick. It drifts only while idle or recovering; attacks move it by vx.
  const HOVER = { near: 150, far: 220, up: 30, top: 120, low: 440, speed: 1.5 };
  function moveFly(s, e, p) {
    if (s.view === 'angled') { e.vx = e.vy = 0; return; }
    e.x += e.vx;
    if (p && (e.state === 'idle' || e.state === 'recover')) {
      const c = center(e), q = center(p), side = Math.sign(c.x - q.x) || 1, d = Math.abs(c.x - q.x);
      const tx = d < HOVER.near ? q.x + side * HOVER.near : d > HOVER.far ? q.x + side * HOVER.far : c.x;
      const ty = Math.max(HOVER.top, Math.min(HOVER.low, q.y - HOVER.up));
      e.x += Math.max(-HOVER.speed, Math.min(HOVER.speed, tx - c.x));
      e.y += Math.max(-HOVER.speed, Math.min(HOVER.speed, ty - c.y));
    }
    e.x = Math.max(0, Math.min(W - e.w, e.x));
    e.y = Math.max(HOVER.top - e.h / 2, Math.min(HOVER.low - e.h / 2, e.y));
    e.vy = 0; e.ground = false;
  }

  // true once `now` has held for `wait` ticks in a row: how enemies decide to jump or drop after KITE, the same every time
  function waited(e, key, now, wait) {
    e[key] = now ? (e[key] || 0) + 1 : 0;
    if (e[key] < wait) return false;
    e[key] = 0; return true;
  }

  function stepEnemy(s, e) {
    const d = ENEMIES[e.type], p = nearestPlayer(s, e);
    const dx = (p.x + p.w / 2) - (e.x + e.w / 2), dy = (p.y + p.h / 2) - (e.y + e.h / 2);
    const dir = Math.sign(dx) || 1;
    if (CFG(e)) {
      stepBoss(s, e, p, dx, dir, dy); if (e.drop > 0) e.drop--;
      if (CFG(e).fly) moveFly(s, e, p); else moveBody(e, e.drop > 0, CH(s).platforms);
      return;
    }
    if (e.cd > 0) e.cd--;
    if (e.lure) stepLure(s, e, p, dir);
    else if (e.type === 'grunt' || e.type === 'spindle') {
      e.vx = dir * d.speed;
      if (waited(e, 'climb', e.ground && dy < -60, 30)) e.vy = -11;
      if (waited(e, 'fall', e.ground && dy > 60, 45)) e.drop = 12;
    } else { // ranged: gunner / orber / bomber keep their distance
      const want = Math.abs(dx) > 300 ? dir : Math.abs(dx) < 200 ? -dir : 0;
      e.vx = want * d.speed;
      if (waited(e, 'climb', e.ground && dy < -60, 60)) e.vy = -11;
      if (e.type === 'gunner') stepLaser(s, e, dx, p);
      else if (e.type === 'marker') stepMarker(s, e, p);
      else if (e.type === 'slinger') { if (e.cd === 0) { throwBolas(s, e, p); e.cd = SLINGER.every; } }
      else if (e.cd === 0 && e.type === 'bomber') {
        s.bombs.push({ src: e.id, x: e.x + 4, y: e.y - 10, w: 20, h: 20, vx: Math.max(-7, Math.min(7, dx / 40)), vy: -9,
          ground: false, hits: 5, need: 5, timer: 300, max: 300 });
        e.cd = 420; s.events.push({ t: 'battack', atk: 'bomb', x: e.x, y: e.y });
      } else if (e.cd === 0) {
        const n0 = s.bullets.length;
        fire(s, e, Math.atan2(dy, dx), { pellets: 1, spread: 0, speed: 5, dmg: 0 }, 'e');
        s.bullets[n0].refl = true;
        e.cd = 100; s.events.push({ t: 'eshot', x: s.bullets[n0].x, y: s.bullets[n0].y });
      }
    }
    if (e.drop > 0) e.drop--;
    moveBody(e, e.drop > 0, CH(s).platforms);
    if (e.type === 'grunt' || e.type === 'spindle') for (const q of s.players) if (overlap(e, q)) hit(s, q, e.type); // the Cinderling and the spindle burn on touch
  }

  // the lure: the spindle runs straight at KITE; at LURE.at ticks of travel a wire forms where it will be in WIRE.form
  // ticks, and it holds its course till the snap cuts it
  function stepLure(s, e, p, dir) {
    const d = ENEMIES[e.type];
    if (e.lured === undefined) { e.vx = dir * d.speed; if (e.ground && Math.abs(foot(p).x - foot(e).x) <= d.speed * LURE.at) {
      e.lured = e.vx; const x = foot(e).x + e.vx * WIRE.form, y = foot(e).y;
      s.wires.push({ n: 'lure', once: true, x1: x, y1: y, x2: x + LURE.lean, y2: y - LURE.len, form: WIRE.form });
      s.events.push({ t: 'wireform', n: 'lure', x, y, x2: x + LURE.lean, y2: y - LURE.len }); } }
    else e.vx = e.lured;
  }
  // the Marker: every MARKER.every ticks it marks 5 lines through KITE, 5 more the other way MARK.late ticks before the cut (through him again); after
  // MARKER.tele they cut for MARK.live ticks (magenta: step into a cell)
  function stepMarker(s, e, p) {
    if (e.marks) {
      e.vx = 0; e.mt--;
      if (e.mt === MARK.late) { e.marks.b = markSet(center(p), MARKER.n, -1); e.marks.yb = center(p).y; s.events.push({ t: 'markset', ...center(p) }); }
      if (e.mt === 0) s.events.push({ t: 'battack', atk: 'mark', ...center(e) });
      if (e.mt <= 0) { const lines = [...e.marks.a, ...(e.marks.b || [])];
        for (const q of s.players) if (q.inv === 0 && lines.some(l => segBox(l, q, MARK.half))) hit(s, q, 'mark'); }
      if (e.mt <= -MARK.live) { e.marks = null; e.cd = MARKER.every; }
    } else if (e.cd === 0) { e.mt = MARKER.tele; e.marks = { n: MARKER.n, T: MARKER.tele, a: markSet(center(p), MARKER.n, 1), b: null, ya: center(p).y, yb: 0 }; s.events.push({ t: 'tele', atk: 'mark', x: e.x + e.w / 2, y: e.y }); }
  }
  function throwBolas(s, e, p) { // two magenta orbs on a cord, spinning, thrown at where KITE stands
    const h = at(s, e), f = at(s, p), a = Math.atan2(f.y - h.y, f.x - h.x);
    (s.bolas || (s.bolas = [])).push({ x: h.x, y: h.y, a, vx: Math.cos(a) * BOLAS.speed, vy: Math.sin(a) * BOLAS.speed, life: BOLAS.life, orbs: [1, 1] });
    s.events.push({ t: 'battack', atk: 'bolas', x: h.x, y: h.y });
  }

  function beamHits(x, y, a, q) { // ray from (x, y) against q, 5 px wide each side
    let t0 = 0, t1 = 1500;
    for (const [o, d, lo, hi] of [[x, Math.cos(a), q.x - 5, q.x + q.w + 5], [y, Math.sin(a), q.y - 5, q.y + q.h + 5]]) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return false; continue; }
      const m = (lo - o) / d, n = (hi - o) / d;
      t0 = Math.max(t0, Math.min(m, n)); t1 = Math.min(t1, Math.max(m, n));
    }
    return t0 <= t1;
  }

  function stepLaser(s, e, dx, p) {
    const x = e.x + e.w / 2, y = e.y + GUNNER.pivot;
    if (e.beam > 0) { e.beam--; for (const q of s.players) if (beamHits(x, y, e.aim, q)) hit(s, q, 'laser'); return; }
    if (e.aim === undefined || (e.cd > LASER.lock && e.cd < LASER.cd - 15)) e.aim = Math.atan2(p.y + p.h / 2 - y, dx);
    if (e.cd <= LASER.aim) e.vx = 0;
    if (e.cd === 0) {
      e.beam = LASER.on; e.cd = LASER.cd;
      s.events.push({ t: 'laser', x: x + Math.cos(e.aim) * GUNNER.len, y: y + Math.sin(e.aim) * GUNNER.len, a: e.aim });
    }
  }

  function dropLoot(s, e) { // what an enemy drops is written in the wave script
    if (e.loot) s.pickups.push({ kind: e.loot, x: e.x, y: e.y, w: 18, h: 18, vx: 0, vy: -4, ground: false, life: 900 });
  }

  function collect(s, p, k) {
    if (k.kind === 'life') s.lives = Math.min(MAX_LIVES, s.lives + 1);
    else if (k.kind === 'ammo') { for (const g of p.guns) if (g.ammo >= 0) g.ammo += Math.ceil(WEAPONS[g.id].ammo / 2); }
    else {
      const have = p.guns.findIndex(g => g.id === k.kind);
      if (have >= 0) p.guns[have].ammo += WEAPONS[k.kind].ammo;
      else { p.guns.push({ id: k.kind, ammo: WEAPONS[k.kind].ammo }); p.cur = p.guns.length - 1; }
    }
    s.events.push({ t: 'pickup', kind: k.kind, x: k.x, y: k.y });
  }

  const HURRY = 75; // ticks to the first wave once the tutorial lets go
  function stepDirector(s, ctl) {
    if (ctl.hold !== undefined) s.hold = !!ctl.hold; // the tutorial holds the first wave until the player has tried the basic controls
    if (ctl.hurry) s.timer = Math.min(s.timer, HURRY);
    if (s.hold) return;
    if (s.phase === 'break') {
      if (--s.timer > 0) return;
      const waves = CH(s).waves;
      if (s.wave < waves.length) {
        const w = waves[s.wave];
        s.queue = w.list.slice(); s.one = !!w.one; s.pace = w.pace || null;
        s.wave++; s.phase = 'wave'; s.timer = 0;
        if (s.wires) setClock(s, w.wires); // the last wave's wires stay (user, 2026-11-29); the clock forms the missing ones
        checkpoint(s);
        s.events.push({ t: 'wave', n: s.wave });
      } else spawnBoss(s);
    } else if (s.phase === 'wave') {
      const P = s.pace, head = s.queue[0], n = s.enemies.length;
      const paced = !P || ((!P.max || n < P.max) && !(P.alone && n && ((Array.isArray(head) && DUELISTS[head[0]]) || s.enemies.some(e => DUELISTS[e.type])))); // alone: a duelist fights KITE by itself
      if (s.queue.length && (!s.one || !n || head.wire) && paced && --s.timer <= 0) {
        const it = s.queue.shift();
        if (it.wire) { formWire(s, it.wire); s.timer = it.pause || 0; } // a scripted wire: form it now, then wait
        else if (it.mob) { spawnEnemy(s, it.mob, null, it.at, it.loot); if (it.lure) s.enemies[s.enemies.length - 1].lure = true; s.timer = s.one ? 60 : (P && P.gap) || SPAWN_GAP; }
        else { const [type, at, loot] = it; spawnEnemy(s, type, null, at, loot); s.timer = s.one ? 60 : (P && P.gap) || SPAWN_GAP; }
      }
      if (!s.queue.length && !s.enemies.length) {
        s.phase = 'break'; s.timer = BREAK; s.events.push({ t: 'cleared' });
        if (s.wires) s.wclock = null; // wires carry to the next wave, and stay until the boss cuts them as it arrives
      }
    } else if (s.phase === 'boss') {
      if (!s.enemies.length) { s.phase = 'clear'; s.events.push({ t: 'win' }); }
    }
  }

  // inputs[i] = { left, right, jump, down, shoot, swap, parry, dodge, execute, aim } for player i.
  // ctl = commands from the game shell, part of the input stream (record them for replays):
  //   hold: tutorial holds the first wave; hurry: the tutorial let go, start the first wave soon; dev: a stage to jump to (devJump; dev shortcuts for play-testing).
  // Dev shortcuts for play-testing every stage (the shell maps URL hashes to these; see docs/todo.md):
  //   'wN' wave N; 'boss' / 'pN' the boss at phase N, full hp; 'end' one hit from the win (no secret phase);
  //   'ashen' / 'secret2' one hit from the secret phase (a clean fight); 'fin' in the secret phase, one hit from its end;
  //   'angled' = 'p3' (chapter 2). A ':dead' suffix starts with no spare lives (to reach the loss screen fast).
  function devJump(s, d) { // d: a stage, optionally ':dead' (no spare lives: the next hit ends the run)
    const [dev, opt] = d.split(':'); s.devBoss = true; s.enemies = [];
    if (opt === 'dead') s.lives = 0;
    const w = /^w(\d)$/.exec(dev);
    if (w) { s.wave = Math.min(+w[1], CH(s).waves.length) - 1; s.phase = 'break'; s.timer = 1; return; }
    const b = spawnBoss(s), C = CFG(b), last = C.phases.length - 1;
    const ph = dev === 'angled' ? 2 : dev === 'ashen' || dev === 'secret2' || dev === 'end' || dev === 'fin' ? last : /^p(\d)$/.test(dev) ? Math.min(+dev.slice(1) - 1, last) : 0;
    if (ph) {
      Object.assign(b, { ph, max: b.hp = C.phases[ph].hp || C.hp });
      if (s.wires && C.phases[ph].view === 'angled') for (const n of Object.keys(CH(s).wires)) formWire(s, n, true);
      if (s.wires) setClock(s, C.phases[ph].wires);
      setView(s, C.phases[ph].view || 'side');
    }
    if (dev === 'ashen' || dev === 'secret2') Object.assign(b, { max: b.hp = 1, clean: true });
    if (dev === 'end') Object.assign(b, { hp: 1, clean: false });
    if (dev === 'fin') { Object.assign(b, { hp: 1, clean: true, state: 'idle' }); damageBoss(s, b, 1, 'flat'); b.hp = 1; } // inside the secret phase, one hit from its end
    checkpoint(s);
  }

  function step(s, inputs, ctl) {
    ctl = ctl || {};
    s.events = [];
    if (s.phase === 'clear' || s.phase === 'dead') return s;
    s.tick++;
    if (ctl.dev && !s.devBoss && s.phase !== 'boss') devJump(s, ctl.dev);
    s.players.forEach((p, i) => stepPlayer(s, p, inputs[i] || {}, i));
    if (s.spokeDrop) dropSpokes(s);
    stepDirector(s, ctl);
    stepWires(s);
    for (const e of s.enemies) stepEnemy(s, e);
    if (s.blades) stepBlades(s);
    if (s.bolas) stepBolas(s);

    for (const b of s.bullets) {
      if (b.home > 0 && b.team === 'e') { // homing orb: fly out, then steer toward the nearest player (limited turn rate)
        if (b.delay > 0) { b.delay--; b.vx *= 0.93; b.vy *= 0.93; }
        else {
          b.home--;
          const q = nearestPlayer(s, b);
          const want = Math.atan2(q.y + q.h / 2 - b.y, q.x + q.w / 2 - b.x);
          let cur = Math.atan2(b.vy, b.vx), d = want - cur;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          cur += Math.max(-0.07, Math.min(0.07, d));
          b.vx = Math.cos(cur) * b.sp; b.vy = Math.sin(cur) * b.sp;
        }
      }
      if (b.sway) { // a leaf: it drifts along its heading and sways side to side
        b.age++; const w = b.sway * Math.cos(b.ph + b.age * BLOOM.freq);
        b.vx = b.ux * b.sp - b.uy * w; b.vy = b.uy * b.sp + b.ux * w;
      }
      b.x += b.vx; b.y += b.vy; b.life--;
      if (b.seed && --b.seed === 0) { // a seed bursts into leaves: gold, parry one back (user 2026-11-29: only once they are leaves)
        b.life = 0; const a0 = Math.atan2(b.vy, b.vx);
        for (let i = 0; i < BLOOM.leaves; i++) { const a = a0 + (i / (BLOOM.leaves - 1) - 0.5) * BLOOM.fan, ux = Math.cos(a), uy = Math.sin(a);
          s.bullets.push({ x: b.x, y: b.y, vx: ux * BLOOM.leafSpeed, vy: uy * BLOOM.leafSpeed, ux, uy, sp: BLOOM.leafSpeed, sway: BLOOM.sway, ph: i * 1.3, age: 0, leaf: true, refl: true,
            dmg: 0, team: 'e', life: BLOOM.leafLife, src: b.src }); }
        continue;
      }
      const angled = s.view === 'angled'; // on the page: round hits at the feet, and no floor
      const B = angled ? PB(s) : null;
      if (angled ? b.x < B.x0 - 20 || b.x > B.x1 + 20 || b.y < B.y0 - 20 || b.y > B.y1 + 20 : b.x < -20 || b.x > W + 20 || b.y < -40 || (b.y > FLOOR_Y && !(b.home > 0))) b.life = 0;
      if (!angled && b.home > 0 && b.y > FLOOR_Y - 3) { b.y = FLOOR_Y - 3; b.vy = -Math.abs(b.vy); } // orbs skim the floor instead of dying
      const pt = { x: b.x - 2, y: b.y - 2, w: 4, h: 4 };
      if (b.team === 'p') {
        if (s.bolas) for (const o of s.bolas) for (let i = 0; i < 2; i++) { const q = bolasOrb(o, i); // an orb shot down drops the cord
          if (b.life > 0 && o.orbs[i] > 0 && Math.hypot(b.x - q.x, b.y - q.y) <= BOLAS.r + 2) { o.orbs[i] = 0; b.life = 0; s.events.push({ t: 'orbhit', x: q.x, y: q.y }); }
        }
        for (const k of s.bombs) if (b.life > 0 && k.hits > 0 && overlap(pt, k)) {
          k.hits--; b.life = 0; s.events.push({ t: 'bombhit', x: k.x + 10, y: k.y + 10, left: k.hits });
        }
        for (const e of s.enemies) if (b.life > 0 && e.hp > 0 && !(b.hits && b.hits.includes(e.id)) && (angled ? away(b, e) <= e.w / 2 : overlap(pt, e))) {
          if (b.full && !b.ctr) { // a full bolt: on through, each enemy once
            b.hits.push(e.id); s.events.push({ t: 'impact', x: b.x, y: b.y, a: Math.atan2(b.vy, b.vx), big: true, armor: false, pierce: true });
            if (e.type === 'boss') { damageBoss(s, e, b.dmg, 'gun'); if (e.state !== 'stagger') addPosture(s, e, b.bpost); }
            else if (CFG(e)) addPosture(s, e, b.post);
            else { e.hp = 0; s.events.push({ t: 'hit', ...center(e), kind: e.type }); }
            continue;
          }
          s.events.push({ t: 'impact', x: b.x, y: b.y, a: Math.atan2(b.vy, b.vx), big: !!b.ctr, armor: !b.ctr && (e.type === 'boss' ? e.state === 'trans' : !!CFG(e)) });
          if (CFG(e) && b.ctr) { // riposte shot (boss: damage) / deflected orb: posture
            if (b.cdmg && e.type === 'boss') damageBoss(s, e, b.cdmg, 'counter');
            else s.events.push({ t: 'hit', x: e.x + e.w / 2, y: e.y + e.h / 2, kind: e.type, big: true });
            if (e.state !== 'trans') addPosture(s, e, b.cpost || CFG(e).posturePerDeflect);
          }
          else if (e.type === 'boss') damageBoss(s, e, b.dmg, 'gun');
          else if (CFG(e)) { s.events.push({ t: 'clink', x: b.x, y: b.y }); addPosture(s, e, b.dmg * CFG(e).posturePerDmg); } // armored: no damage, a sliver of posture
          else { e.hp -= b.dmg; e.vx += Math.sign(b.vx) * 1.5; s.events.push({ t: 'hit', ...center(e), kind: e.type }); }
          b.life = 0;
        }
      } else {
        for (const p of s.players) if (b.life > 0 && b.refl && p.parry > 0 && (angled ? away(b, p) <= 24 : overlap(pt, { x: p.x - 16, y: p.y - 16, w: p.w + 32, h: p.h + 32 }))) {
          const tgt = s.enemies.find(e => e.id === b.src) || s.enemies[0];
          const a = tgt ? Math.atan2(tgt.y + tgt.h * (angled ? 1 : 0.5) - b.y, tgt.x + tgt.w / 2 - b.x) : Math.atan2(-b.vy, -b.vx);
          Object.assign(b, { team: 'p', ctr: true, refl: false, home: 0, sway: 0, dmg: 30, vx: Math.cos(a) * 13, vy: Math.sin(a) * 13, life: 90 });
          p.parryCd = 0; forgive(s); // chain deflects like Sekiro
          s.events.push({ t: 'parry', x: b.x, y: b.y, deflect: true });
        }
        if (b.team === 'e') for (const p of s.players) if (b.life > 0 && p.inv === 0 && (angled ? away(b, p) <= PLANE.core + 3 : overlap(pt, p))) { hit(s, p, b.refl ? 'orb' : 'ember'); b.life = 0; }
      }
    }
    s.bullets = s.bullets.filter(b => b.life > 0);

    // Timed bombs: shoot them `need` times before the timer runs out, or the whole arena takes the blast.
    for (const k of s.bombs) {
      const owner = s.enemies.find(e => e.id === k.src), boss = owner && owner.type === 'boss' ? owner : null;
      k.vx *= k.ground ? 0.8 : 1; if (s.view !== 'angled') moveBody(k, false, CH(s).platforms); k.timer--;
      if (k.hits <= 0) {
        s.events.push({ t: 'defuse', x: k.x + 10, y: k.y + 10 });
        if (boss) { if (boss.state !== 'stagger') boss.posture = Math.min(DUEL.postureMax - 1, boss.posture + 15); damageBoss(s, boss, 15, 'counter'); }
        k.timer = -1;
      } else if (k.timer <= 0) { // firework: radial burst, then each orb turns and chases the nearest player
        const F = (boss && phaseOf(boss).firework) || BOMBER_FIREWORK;
        for (let i = 0; i < F.n; i++) {
          const a = (i / F.n) * Math.PI * 2 - Math.PI / 2;
          s.bullets.push({ x: k.x + 10, y: k.y + 10, vx: Math.cos(a) * F.speed * 1.6, vy: Math.sin(a) * F.speed * 1.6,
            dmg: 0, team: 'e', life: F.home + 120, refl: true, sp: F.speed, delay: 18, home: F.home, src: k.src });
        }
        s.events.push({ t: 'boom', x: k.x + 10, y: k.y + 10, n: F.n });
        k.timer = -1;
      }
    }
    s.bombs = s.bombs.filter(k => k.timer >= 0);

    for (const e of s.enemies) if (e.hp <= 0) {
      dropLoot(s, e);
      s.events.push({ t: 'die', kind: e.type, id: e.id, ...center(e) });
    }
    s.enemies = s.enemies.filter(e => e.hp > 0);

    for (const k of s.pickups) {
      k.vx = 0; if (s.view !== 'angled') moveBody(k, false, CH(s).platforms); k.life--;
      for (const p of s.players) if (k.life > 0 && overlap(k, p)) { collect(s, p, k); k.life = 0; }
    }
    s.pickups = s.pickups.filter(k => k.life > 0);

    // Execute: close to a staggered boss, one press = flat big damage and the stagger ends.
    s.players.forEach((p, i) => {
      const inp = inputs[i] || {};
      const b = inp.execute && !p.prevExec && s.enemies.find(e => CFG(e) && e.state === 'stagger' &&
          Math.hypot(e.x + e.w / 2 - (p.x + p.w / 2), s.view === 'angled' ? e.y + e.h - p.y - p.h : e.y + e.h / 2 - (p.y + p.h / 2)) <= DUEL.executeRange);
      if (b) {
        s.events.push({ t: 'execute', x: b.x + b.w / 2, y: b.y + b.h / 2, kind: b.type });
        if (b.type === 'boss') damageBoss(s, b, DUEL.execute, 'flat'); else b.hp = 0; // duelists die to one execute
        if (b.state === 'stagger') { b.state = 'recover'; b.t = 50; b.posture = 0; }
        if (b.hp <= 0) { dropLoot(s, b); s.enemies = s.enemies.filter(e => e !== b); s.events.push({ t: 'die', kind: b.type, id: b.id, x: b.x + b.w / 2, y: b.y + b.h / 2 }); }
      }
      p.prevExec = !!inp.execute;
    });
    if (s.restart) restart(s);
    return s;
  }

  const KB = { SHOULDER, BARREL, GUNNER, LASER, W, H, FLOOR_Y, PLATFORMS, CHAPTERS, WEAPONS, ENEMIES, WAVES, ARENA, DUEL, DUELISTS, BOSSES, GUIDE, BEAM, ICE, MARK, MARKER, SLINGER, LURE, CRESCENT, HOVER, PARRY, DODGE, PLANE, WIRE, NEAR, LIVES, GRAB, RUSH, BOLAS, BLOOM, walkways, ringSegs, rushPath, segBox, onWalk, init, step, rand, spawnBoss, phaseOf };
  if (typeof module !== 'undefined') module.exports = KB; else root.KB = KB;
})(this);
