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
    // chapter 2 drops (docs/ch2/build-ch2.md §2.7). The hatchet: press to swing, the hit lands on the press tick, every enemy
    // whose body is within `reach` and ±arc/2 of the aim. The bolt caster: hold to charge (up to `charge` ticks), it
    // fires on release; a tap is weak, a full charge (`full`) pierces, kills small mobs outright and breaks posture.
    hatchet: { melee: true, rate: 26, reach: 48, arc: 1.6, dmg: 24, posture: 5, ammo: 30 },
    // chapter 3 (ch3/build-ch3.md §2.5): the Fist. Fired, it flies at `speed` to the aim point (`aimD`, at most `reach`) or
    // the first body it meets (mobs take `dmg`, the boss chips at gunMul); there it is a parry zone (`zone` across) for
    // `window` ticks: anything gold inside goes cyan along the line from KITE through it (posture × `sent`: less
    // than a real parry), and a pile block it touches is knocked loose. Its cooldown is its `rate`, apart from the parry.
    fist:    { fist: true, rate: 42, speed: 22, reach: 360, zone: 40, window: 8, ammo: -1, dmg: 30, sent: 0.5 },
    bolt:    { charge: 45, rate: 18, speed: 16, dmg: 10, ammo: 14, pellets: 1, spread: 0.01, full: { dmg: 60, speed: 20, pierce: true, posture: 25, bossPosture: 12 } }
  };
  const ENEMIES = {
    grunt:  { w: 24, h: 32, hp: 30, speed: 1.6 },
    gunner: { w: 24, h: 34, hp: 25, speed: 1.2 },
    orber:  { w: 24, h: 34, hp: 25, speed: 1.1 },   // fires gold orbs: deflect them back (one-shots it)
    bomber: { w: 28, h: 30, hp: 25, speed: 1.0 },   // lobs a bomb: shoot it down
    brute:  { w: 34, h: 44, hp: 1, speed: 1.0 },    // armored duelist: only parry → stagger → execute kills it
    reaver: { w: 34, h: 44, hp: 1, speed: 1.0 },    // brute + combos + magenta sweep (jump/dodge)
    // chapter 2 (docs/ch2/build-ch2.md §2.5): spindle rushes and burns on touch; cutter is a duelist that runs guide saws;
    // marker cuts crosshatch lines through KITE; slinger throws a bolas. Every branch is keyed on these types.
    spindle: { w: 22, h: 26, hp: 30, speed: 1.9 },
    cutter:  { w: 34, h: 44, hp: 1, speed: 1.0 },
    marker:  { w: 24, h: 30, hp: 25, speed: 1.1 },
    slinger: { w: 26, h: 30, hp: 30, speed: 1.1 },
    // chapter 3 (ch3/build-ch3.md §2.6, the hallway teaches them): the Pitcher lobs gold stones from behind its pillar; the
    // Slab shoves, armoured in front; the Stamper is a duelist (its horn is the lunge, its stamp the sweep); the Roller
    // rolls at KITE.
    pitcher: { w: 24, h: 34, hp: 25, speed: 0 },
    slab:    { w: 60, h: 50, hp: 60, speed: 0.9 },
    stamper: { w: 34, h: 44, hp: 1, speed: 1.0 },
    roller:  { w: 30, h: 30, hp: 30, speed: 3 }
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
      // the final wire shape (docs/ch2/build-ch2.md §2.2), [x1, y1, x2, y2]; in the angled view the wires are floor
      // the top end hangs from the underside of the ledge above (ledge y + 14), so a ledge top never touches a wire tip
      wires: { a: [180, 500, 150, 404], b: [780, 500, 810, 404], c: [300, 390, 350, 294], d: [660, 390, 610, 294],
        e: [420, 500, 520, 294], f: [540, 500, 440, 294], g: [140, 390, 130, 184], h: [820, 390, 830, 184],
        i: [355, 280, 300, 184], j: [605, 280, 660, 184], k: [40, 500, 130, 184], l: [920, 500, 830, 184] },
      // the angled view (user, 2026-11-29): when the page lies down each wire swings into one twelfth of a vast ring
      // round the hub, where the boss holds still. The ring is the only floor there (user: radius 320, band 110, round).
      // `plane`: the page laid down is bigger than the screen page; the camera follows KITE across it.
      hub: { x: 480, y: 400 }, ringR: 320, ringN: 48, plane: { x0: 0, y0: 0, x1: 960, y1: 800 },
      ringOrder: 'eackgijhldbf' }, // the wire each twelfth comes from, from the bottom of the ring clockwise on screen
    // chapter 3 (docs/ch3/build-ch3.md), M1 scaffolding: the hallway is three screens wide (`width`); one placeholder wave,
    // then the Vise. M2: P1, the Throat, is a room at the hallway's end (`room`: centre x, width, the walls' minimum gap,
    // how far and how often they step in). Its three ledge tiers each have a drop-through gap, offset from the tier below.
    // (user, 2026-12-01: taller) five tiers, the gaps alternating right and left
    // M6, the hallway (§2.7): x 0 to 2240, a low ceiling (`hall.ceil`), low ledges, two ramps up to a ledge (listed
    // before the floor, so a body walks up them), a stone pillar (`wall`: nothing walks or shoots through them). Its far
    // end (`hall.end`, the Throat's left wall) stays shut until the wave is cleared; KITE walks on in and the Vise wakes.
    // Spawns come from ahead, out of view, once KITE passes their `mark`; the last Slab comes from behind (`crush`: the
    // crusher near the end starts its clock).
    { platforms: [{ x: 940, y: FLOOR_Y, w: 140, h: 14, dy: -114 }, { x: 1700, y: FLOOR_Y, w: 140, h: 14, dy: -114 },
        { x: 0, y: FLOOR_Y, w: 2880, h: 40, solid: true },
        { x: 300, y: FLOOR_Y - 80, w: 110, h: 14 }, { x: 1330, y: FLOOR_Y - 80, w: 110, h: 14 },
        { x: 1080, y: FLOOR_Y - 110, w: 160, h: 14 }, { x: 1840, y: FLOOR_Y - 110, w: 120, h: 14 },
        { x: 640, y: FLOOR_Y - 56, w: 24, h: 56, solid: true, wall: true },
        ...[0, 1, 2, 3, 4].flatMap(i => { const y = FLOOR_Y - 100 - i * 90, g = i % 2 ? 2340 : 2420; return [{ x: 2240, y, w: g - 2240, h: 14 }, { x: g + 44, y, w: 2560 - g - 44, h: 14 }]; })],
      width: 2880, boss: 'vise', respawn: { x: 100 },
      hub: { x: 480, y: 400 }, ringR: 320, ringN: 48, plane: { x0: 0, y0: 0, x1: 960, y1: 800 }, // the ring: Padma only (the secret)
      hall: { end: 2240, ceil: FLOOR_Y - 240, near: 345, // near: a spawn waits while KITE is closer than this (it must appear out of view)
        crush: { x: 2110, w: 70, open: 150, close: 40, shut: 16, back: 30 } },
      spawns: [{ x: 680, y: 466, mark: 220 }, { x: 1160, y: 356, mark: 640 }, { x: 1210, y: 360, mark: 660 }, { x: 1520, y: 450, mark: 1020 },
        { x: 1680, y: 456, mark: 1180 }, { x: 1900, y: 360, mark: 1400 }, { x: 2060, y: 466, mark: 1460 }, { x: 2120, y: 466, mark: 1500 },
        { x: 2150, y: 456, mark: 1560 }, { x: 1650, y: 450, mark: 1960, crush: true }],
      // the order (§2.7): a Pitcher behind its pillar; a Roller down the ramp past a second Pitcher (parry it into him);
      // the Fist from a Slab; a Stamper alone; two Rollers and a Pitcher in the open; a Lantern; the shotgun from an Anvil; a Slab from
      // behind, pushing KITE toward the crusher
      waves: [{ pace: { max: 3, alone: true }, list: [['pitcher', 0], ['pitcher', 1], ['roller', 2], ['slab', 3, 'fist'], ['stamper', 4],
        ['roller', 5], ['roller', 5], ['pitcher', 6, 'ammo'], ['orber', 7], ['brute', 8, 'shotgun'], ['slab', 9]] }],
      room: { x: 2400, w: 320, min: 200, step: 20, every: 300 } } // (user, 2026-12-01: back to 320 wide, it steps in)
  ];
  // The angled view (chapter 2): x and y stay, y is depth and only the renderer tips the page. `walk` is half a walkway's
  // width, `core` the hit radius at the feet, `depth` scales speed along y (1 = true to the page).
  const PLANE = { max: 4.2, accel: 1.2, friction: 0.7, dash: 8, depth: 1, walk: 55, core: 4 };
  const CH = s => CHAPTERS[s.ch];
  const WD = s => CH(s).width || W; // the arena's width: one screen, or chapter 3's scrolling hallway
  // the ring, built from its data: `ring` = one chord per wire (the tipping animation swings each wire onto its chord),
  // `ringSegs` = the round walkway, ringN short sides
  for (const C of CHAPTERS) if (C.ringR) {
    const at = a => [C.hub.x + Math.cos(a) * C.ringR, C.hub.y + Math.sin(a) * C.ringR], d = Math.PI / 6;
    C.ring = {}; [...(C.ringOrder || '')].forEach((n, i) => { C.ring[n] = [...at(Math.PI / 2 + i * d), ...at(Math.PI / 2 + (i + 1) * d)]; });
    C.ringSegs = []; for (let i = 0; i < C.ringN; i++) C.ringSegs.push([...at(Math.PI / 2 + i * 2 * Math.PI / C.ringN), ...at(Math.PI / 2 + (i + 1) * 2 * Math.PI / C.ringN)]);
  }
  const PB = s => CH(s).plane || { x0: 0, y0: 0, x1: W, y1: H }; // the angled view's bounds
  // Wires (chapter 2, docs/ch2/build-ch2.md §2.2): a wire draws in for `form` ticks (safe), then snaps taut and stays until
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
    // the Vise, M1 stub (ch3/build-ch3.md §2.2 is the real one, M2+): it stands, takes returns, and its second phase is the run
    // the Vise (ch3/build-ch3.md §2.2): one bar of `bar` hp shown whole; each phase's hp is its slice, so a break clamps the
    // damage at the mark. Its own stepper (stepVise). P1, the Throat: it spits `spit` (in order, at most `alive` at a
    // time, `spitEvery` apart) into the column KITE stood in at the last spit; every kill drains `drain` × the mob's
    // max hp. Between spits the skull on KITE's side attacks by `rot`, `every` ticks apart.
    vise: { name: 'THE VISE', w: 70, h: 70, spawn: { x: 2365, y: 100 }, bar: 1725,
      over: { won: 'The Vise is open.', lost: 'Crushed by the Vise.' }, // the game-over line
      phases: [{ view: 'side', hp: 450, gunMul: 0.02, drain: 2, spit: ['grunt', 'grunt', 'orber', 'grunt', 'grunt', 'orber'], spitEvery: 110, alive: 3,
          rot: ['horn', 'stamp', 'horn', 'horn', 'stamp'], every: 150 },
        { view: 'run', hp: 300, gunMul: 0.02 },
        // P3, the Slope (ch3/build-ch3.md §2.4, M4): its own room (240 wide, stepping to 170) and three sloped ledges, high
        // end at a wall, a 70 px drop gap at the low end, alternating, so a boulder rolls a Z down to the floor. `drops`:
        // a skull slides to the high end furthest from KITE (`tell`), then lets a boulder go; `gaps` ticks apart, at
        // most `alive` rolling; they roll at `speed` [start, end of the phase]. No horn or stamp here: the boulders.
        { view: 'side', hp: 300, gunMul: 0.02, room: { x: 2400, w: 240, min: 170, step: 10, every: 300 },
          platforms: [{ x: 0, y: FLOOR_Y, w: 2880, h: 40, solid: true },
            { x: 2280, y: FLOOR_Y - 400, w: 170, h: 14, dy: 50 }, { x: 2350, y: FLOOR_Y - 240, w: 170, h: 14, dy: -50 }, { x: 2280, y: FLOOR_Y - 180, w: 170, h: 14, dy: 50 }],
          drops: { tell: 40, slide: 20, gaps: [130, 130, 80, 130, 80, 80], alive: 3, speed: [2.5, 4] } },
        // P4, the Landslide (ch3/boss3.md; the rules are in RUN's notes, M7): the rally with tricks, the flank boulders, the
        // wall-offs, the lean and the lane flash. No obstacle rows: its own misses are the obstacles.
        { view: 'run', hp: 375, gunMul: 0.02, run: { road: 20, smack: { on: [] }, // obstacle rows too (user, 2026-12-08; M7 had none)
          obst: [[150, [['body', 1]]], [140, [['rock', 0]]], [160, [['log']]], [150, [['rock', 2]]], [170, [['body', 0], ['body', 2]]], [150, [['slider', 0]]], [140, [['wall', 1, 2]]], [160, [['rock', 1]]]],
          tricks: [0, 0, 1, 0, 0, 1, 1, 0, 0, 1],
          flank: { first: 160, gaps: [140, 110, 170, 90, 150, 120, 100, 160], lanes: [0, 2, 1, 2, 0, 1, 0, 2], tell: 40, roll: 70, vz: 8, max: 2, fly: 30, ret: 25, smash: 45, stopZ: 900, wall: 3, walled: 2 },
          lean: { first: 420, every: 520, tell: 45, live: 200, drift: 0.006, sides: [-1, 1, 1, -1] },
          flash: { first: 300, gaps: [360, 420, 300, 380], lanes: [1, 0, 2, 1], tell: 50, live: 30 } } },
        // P5, the Beat: two lanes after the landslide; balls on the beat, a pair (one from each skull) in one lane, one
        // parry returns both. Every return that reaches a skull is a step of the road.
        { view: 'run', hp: 300, gunMul: 0.02, run: { road: 40, kmh: 90, step: 2, smack: { on: [] }, landslide: true, // twice P2's returns (user)
          obst: [[120, [['rock', 1]]], [110, [['body', 0], ['body', 2]]], [130, [['log']]], [110, [['wall', 0, 1]]], [120, [['slider', 2]]], [110, [['rock', 0], ['rock', 2]]], [120, [['body', 1]]], [130, [['wall', 1, 2]]]],
          multi: { n: [2, 3], gap: 50 } } }], // several rallies at once (user, 2026-12-08): 2 balls in play, 3 from half the road; `gap` ticks between fresh throws
      // Padma, the secret (ch3/build-ch3.md §2.8, ch3/boss3.md "Padma"): chapter 2's ring frozen; guns gone, the gauntlet is the
      // swing (PADMA); one boulder, polar pong; the kill is a full stagger and one execute (stepPadma)
      finale: { secret: true, ice: true, guns: false, oneExecute: true, hp: 100, gunMul: 0, rest: 0, react: {}, tele: {} } },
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
    // The Surveyor (chapter 2, docs/ch2/build-ch2.md §2.4): it hovers, measures KITE with guide lines (gold saws to parry,
    // magenta to step off), marks him with crosshatch sets and throws crescents. Each phase has its own hp and gun cut.
    // `mark`: line count and telegraph of each pick in turn (9, 7, then 5: odd, so each set is even on both sides of KITE).
    surveyor: { name: 'SURVEYOR', w: 48, h: 104, hp: 300, fly: true, reach: { lunge: 120 }, spawn: { x: 700, y: 260 }, lifePerBreak: true,
      over: { won: 'The Surveyor falls.', lost: 'Fell to the Surveyor.' }, // the game-over line
      phases: [
        { view: 'side', hp: 300, gunMul: 0.5, rest: 50, tele: { lunge: 40, guideG: 44, guideM: 44 },
          react: { whiffed: ['guideM'], high: ['guideG', 'guideM'], far: ['guideG', 'guideM', 'guideG'], near: ['lunge', 'combo'] },
          wires: { list: 'efabcd', every: 150 } },
        { view: 'side', hp: 300, gunMul: 0.5, rest: 40, tele: { lunge: 34, guideG: 36, guideM: 36, mark: 50, crescent: 30 },
          mark: { lines: [9, 7, 5], tele: [80, 70, 60], tb: [50, 44, 38] },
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
      // The secret phase (its cold hell, ch2/build-ch2.md M6): only after a flawless fight. The void freezes into paper-white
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
  // The Surveyor's mark (user 2026-11-30, reworked same day): two sets, cut one after the other, a dodge each. Set a winds up
  // `T` ticks and cuts for `live`; set b (the other tilt) is laid `next` ticks after a cuts (just before a ends) and winds up
  // its own `tb`. Each set follows KITE through its windup and holds for its last `late` ticks, so outrunning it is hard
  // (the small sets only). Lines are `gap` apart, too close for KITE to stand between.
  const MARK = { gap: 34, tilt: 15 * Math.PI / 180, late: 20, live: 6, half: 4, next: 6 };
  const CRESCENT = { w: 64, h: 16, speed: 6, gap: 45, high: 40 };
  const BOMBER_FIREWORK = { n: 8, speed: 4, home: 150 }; // a Bomber's unshot bomb

  // Duelists use the boss's posture/attack machine with one phase of their own.
  const DUELISTS = {
    brute:  { ...DUEL, posturePerParry: 50, phases: [{ react: { near: ['lunge'] }, rest: 80, tele: { lunge: 60 } }] },
    reaver: { ...DUEL, phases: [{ react: { far: ['combo'], near: ['lunge', 'sweep'] }, rest: 60, tele: { lunge: 42, sweep: 48 } }] },
    // the Cutter (chapter 2): teaches the Surveyor's guide lines. A parried gold saw runs back cyan and staggers it.
    cutter: { ...DUEL, posturePerParry: 50, reach: { lunge: 60 },
      phases: [{ react: { whiffed: ['guideM'], far: ['guideG', 'guideM'], near: ['lunge', 'guideG'] }, rest: 70, tele: { guideG: 44, guideM: 44, lunge: 50 } }] },
    // the Stamper (chapter 3): P1's two attacks in small. Horn charge = the gold lunge, stamp = the magenta sweep (jump it).
    stamper: { ...DUEL, posturePerParry: 50, phases: [{ react: { far: ['lunge'], near: ['lunge', 'sweep', 'lunge', 'sweep'] }, rest: 70, tele: { lunge: 44, sweep: 46 } }] }
  };
  // chapter 2 mobs: the Marker's crosshatch (5 lines, then 5 more the other way, through KITE), the Slinger's bolas,
  // the lure (wave 1: a one-off wire forms where a spindle will be 45 ticks on, so the snap cuts it)
  const MARKER = { every: 300, n: 5, tele: 80, tb: 50 }; // the boss's hatch (MARK), its smallest set: it teaches the double dodge
  const SLINGER = { every: 240 };
  const LURE = { at: 90, len: 110, lean: 20 }; // fires at 90 ticks of travel from KITE; a steep wire 110 tall
  const BOSS_RULES = Object.fromEntries(Object.entries(BOSSES).map(([id, b]) => [id, { ...DUEL, ...b }]));
  const CFG = e => e.type === 'boss' ? BOSS_RULES[e.def] : DUELISTS[e.type];
  const phaseOf = e => { const C = CFG(e); return e.finale ? C.finale : C.phases[e.ph]; }; // this phase's reactions, tells and rest
  // the Vise's phases may bring their own room and ledges (P3); everything else uses the chapter's
  const viseP = s => { if (!s.vise) return null; const b = s.enemies.find(e => e.def === 'vise'); return b ? phaseOf(b) : null; };
  const plats = s => { const P = viseP(s); return (P && P.platforms) || CH(s).platforms; };
  const roomCfg = s => { const P = viseP(s); return (P && P.room) || CH(s).room; };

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
  // the pistol plus every gun the chapter's waves drop, with the ammo of all their drops, in the order they first drop
  function chapterGuns(ch) {
    const guns = [{ id: 'pistol', ammo: -1 }];
    for (const w of CHAPTERS[ch].waves) for (const it of w.list) {
      const loot = Array.isArray(it) ? it[2] : it.loot;
      if (!WEAPONS[loot]) continue;
      const g = guns.find(x => x.id === loot);
      if (g) g.ammo += WEAPONS[loot].ammo; else guns.push({ id: loot, ammo: WEAPONS[loot].ammo });
    }
    return guns;
  }
  function init(seed, nPlayers, start) {
    const players = [], ch = (start && start.ch) || 0;
    for (let i = 0; i < (nPlayers || 1); i++) {
      const p = newPlayer(460 + i * 40);
      if (start && start.x !== undefined) Object.assign(p, { x: start.x - p.w / 2 + i * 40, y: FLOOR_Y - p.h, ground: true });
      else if (CHAPTERS[ch].hall) Object.assign(p, { x: CHAPTERS[ch].respawn.x + i * 40, y: FLOOR_Y - p.h, ground: true }); // the hallway starts at its left end
      players.push(p);
    }
    const wave = start && start.at === 'boss' ? CHAPTERS[ch].waves.length : 0;
    if (wave) for (const p of players) { p.guns = chapterGuns(ch); p.cur = p.guns.length - 1; } // retry the boss: every gun the waves drop (user, 2026-11-30)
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
    if (view === 'run') runStart(s);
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

  function moveBody(b, dropping, platforms, width = W) {
    const prevBottom = b.y + b.h, was = b.ground;
    b.x = Math.max(0, Math.min(width - b.w, b.x + b.vx));
    for (const p of platforms) if (p.wall && b.y + b.h > p.y + 0.5 && b.y < p.y + p.h && b.x + b.w > p.x && b.x < p.x + p.w) // a pillar: nothing walks through it
      b.x = b.x + b.w / 2 < p.x + p.w / 2 ? p.x - b.w : p.x + p.w;
    b.vy = Math.min(MAX_FALL, b.vy + G);
    b.y += b.vy;
    b.ground = false;
    if (b.vy >= 0) for (const p of platforms) {
      if (dropping && !p.solid) continue;
      if (p.dy) { // a slope: its top under the body's centre; steps up as it climbs, sticks as it walks down
        const cx = b.x + b.w / 2; if (cx < p.x || cx > p.x + p.w) continue;
        const top = p.y + p.dy * (cx - p.x) / p.w, tol = Math.abs(p.dy / p.w * b.vx) + 2;
        if (prevBottom <= top + tol && b.y + b.h >= top - (was ? tol + 2 : 0)) { b.y = top - b.h; b.vy = 0; b.ground = true; break; }
        continue;
      }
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
    if (s.crush) s.crush = null;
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
    if (s.view === 'run') runStart(s); // the run starts over: centre lane, the travel time back to its start
    if (s.vise && boss) viseStart(s, true); // the Throat starts over: walls out, no spit alive, KITE in the room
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
    else if (p.shove > 0) { p.shove--; p.vx = p.shoveDir * SLAB.push; } // a Slab shoves him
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
    moveBody(p, p.drop > 0, plats(s), WD(s)); hallClamp(s, p);
    if (p.ground) p.high = p.y + p.h < FLOOR_Y - 1;
  }

  // Angled view: eight ways on the page, no gravity and no jump (jump moves up the page). A dash stops dead where it
  // ends. Nothing leaves the ring (user, 2026-11-29: walking off was far too hard): a step or a dash that would leave it
  // slides along its edge instead, so the ring is a track round the boss.
  function movePlane(s, p, inp) {
    if (p.freeze > 0) { p.freeze--; p.vx = p.vy = 0; p.dodge = 0; p.prevJump = !!inp.jump; return; } // Padma: he stops dead after each hit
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
      const PW = s.padma ? PADMA.swing : PARRY; p.parry = PW.window; p.parryCd = PW.cd; // Padma: the gauntlet's big swing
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
    if (s.view !== 'run' && (tap || (p.dbuf > 0 && p.chain > 0)) && ((p.dodgeCd === 0 && p.dodge === 0) || p.chain > 0)) {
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
    else if (s.view === 'run') runMove(s, p, inp);
    else sideMove(s, p, inp);

    if (inp.swap && !p.prevSwap && p.guns.length > 1) {
      p.cur = (p.cur + 1) % p.guns.length;
      s.events.push({ t: 'swap', p: idx });
    }
    p.prevSwap = !!inp.swap;

    if (p.cd > 0) p.cd--;
    const g = p.guns[p.cur], wp = WEAPONS[g.id];
    if (s.view === 'run') { if (inp.shoot && p.cd === 0 && (wp.fist || p.parry === 0)) fireRun(s, p, inp, g, wp, idx); }
    else if (wp.charge) stepBolt(s, p, inp, g, wp, idx); // the bolt caster fires on release
    else if (wp.fist) { if (inp.shoot && p.cd === 0 && p.dodge === 0) fireFist(s, p, inp, g, wp, idx); } // firing never blocks the dodge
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
    if (p.fist && !p.fist.run) stepFist(s, p);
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
  // the Fist: one at a time per player (a new one replaces it), from the shoulder
  function fireFist(s, p, inp, g, wp, idx) {
    if (gunsDead(s)) { p.cd = 20; s.events.push({ t: 'empty', p: idx }); return; }
    const x = p.x + p.w / 2, y = p.y + SHOULDER, d = Math.max(20, Math.min(wp.reach, inp.aimD ?? wp.reach));
    p.fist = { st: 'fly', x, y, a: p.aim, d, gone: 0, t: 0, knocked: false };
    if (g.ammo > 0) g.ammo--;
    p.cd = wp.rate;
    s.events.push({ t: 'shot', gun: 'fist', x, y, a: p.aim });
  }
  function stepFist(s, p) {
    const F = p.fist, wp = WEAPONS.fist, R = wp.zone / 2, side = s.view === 'side';
    if (F.st === 'fly') {
      const step = Math.min(wp.speed, F.d - F.gone); F.gone += step; F.x += Math.cos(F.a) * step; F.y += Math.sin(F.a) * step;
      let stop = F.gone >= F.d;
      if (s.vise && side && (F.x < s.vise.l || F.x > s.vise.r)) { F.x = Math.max(s.vise.l, Math.min(s.vise.r, F.x)); stop = true; } // the walls stop it
      if (side && F.y > FLOOR_Y) { F.y = FLOOR_Y; stop = true; }
      const H = CH(s).hall; if (side && H && !s.vise && F.x < H.end && F.y < H.ceil) { F.y = H.ceil; stop = true; } // the hallway's ceiling
      if (side && plats(s).some(q => q.wall && F.x > q.x && F.x < q.x + q.w && F.y > q.y)) stop = true; // a pillar
      const pt = { x: F.x - 6, y: F.y - 6, w: 12, h: 12 }, e = s.enemies.find(q => q.hp > 0 && overlap(pt, q));
      if (e) { // a body: the punch lands and the zone opens there
        stop = true;
        if (e.type === 'boss') damageBoss(s, e, wp.dmg, 'gun');
        else if (CFG(e)) { s.events.push({ t: 'clink', x: F.x, y: F.y }); addPosture(s, e, wp.dmg * CFG(e).posturePerDmg); }
        else if (e.type === 'slab' && (p.x + p.w / 2 - e.x - e.w / 2) * e.face > 0) { e.kb = SLAB.kb; s.events.push({ t: 'clink', x: F.x, y: F.y }); } // its front: knocked back
        else { e.hp -= wp.dmg; e.vx += Math.cos(F.a) * 3; if (e.type === 'slab') e.kb = SLAB.kb; s.events.push({ t: 'hit', ...center(e), kind: e.type }); }
        s.events.push({ t: 'punch', x: F.x, y: F.y });
      }
      if (stop) { F.st = 'zone'; F.t = wp.window; s.events.push({ t: 'fistzone', x: F.x, y: F.y }); }
      else return;
    }
    if (F.st === 'zone') {
      const c = { x: p.x + p.w / 2, y: p.y + p.h / 2 }, a = Math.atan2(F.y - c.y, F.x - c.x); // the line from KITE through the zone
      for (const b of s.bullets) if (b.team === 'e' && b.refl && Math.hypot(b.x - F.x, b.y - F.y) <= R) {
        Object.assign(b, { team: 'p', ctr: true, refl: false, home: 0, sway: 0, dmg: 30, vx: Math.cos(a) * 13, vy: Math.sin(a) * 13, life: 90, cpost: DUEL.posturePerDeflect * wp.sent, ...RETURN });
        s.events.push({ t: 'parry', x: b.x, y: b.y, deflect: true, fist: true });
      }
      for (const e of s.enemies) if (e.type === 'roller' && e.st === 'roll' && Math.hypot(center(e).x - F.x, center(e).y - F.y) <= R + ROLLER.r) rollerSend(s, e, a, true);
      if (s.boulders) for (const bl of s.boulders) if (bl.st !== 'fly' && Math.hypot(bl.x - F.x, bl.y - F.y) <= R + VISE.boulder.r) {
        Object.assign(bl, { st: 'fly', fist: true, vx: Math.cos(a) * VISE.boulder.fly, vy: Math.sin(a) * VISE.boulder.fly, life: VISE.boulder.life });
        s.events.push({ t: 'parry', x: bl.x, y: bl.y, deflect: true, fist: true });
      }
      if (s.pile && !F.knocked) for (let i = 0; i < s.pile.length && !F.knocked; i++) if (s.pile[i] > 0) {
        const box = pileBox(s, i), nx = Math.max(box.x, Math.min(box.x + box.w, F.x)), ny = Math.max(box.y, Math.min(box.y + box.h, F.y));
        if (Math.hypot(nx - F.x, ny - F.y) <= R) F.knocked = knockLoose(s, i, Math.atan2(-Math.abs(Math.sin(a)), Math.cos(a))); // it bounces up off the floor
      }
      if (--F.t <= 0) F.st = 'back';
      return;
    }
    // back: it flies home to the shoulder (no effect), then it is gone
    const hx = p.x + p.w / 2, hy = p.y + SHOULDER, d = Math.hypot(hx - F.x, hy - F.y);
    if (d <= wp.speed) p.fist = null; else { F.x += (hx - F.x) / d * wp.speed; F.y += (hy - F.y) / d * wp.speed; }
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

  function spawnBoss(s, def, keep) { // keep: KITE stays where he is (he walked in)
    s.phase = 'boss'; s.wave = CH(s).waves.length;
    if (s.wires && s.wires.length) { // the boss cuts the waves' wires as it arrives (its phases build their own)
      s.events.push({ t: 'wirecut', lines: s.wires.filter(w => !w.form).map(seg) }); s.wires = []; }
    spawnEnemy(s, 'boss', def || CH(s).boss);
    checkpoint(s);
    const b = s.enemies[s.enemies.length - 1];
    b.clean = !s.flaw; // the secret phase needs the whole chapter without a life lost, from wave 1
    if (s.wires) setClock(s, CFG(b).phases[0].wires);
    if (b.def === 'vise') viseStart(s, true, keep);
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
      if (e.def === 'vise' && s.view === 'run') runStart(s, 120); // into a run phase (run to run too): its own road, after the camera move
      if (e.def === 'vise' && s.view === 'side') viseStart(s, true); // a side phase after the run: its own room, KITE on its floor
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
        if (e.def === 'vise') padmaStart(s, e);
        s.events.push({ t: 'secret', def: e.def, x: e.x + e.w / 2, y: e.y + e.h / 2, lives: s.lives });
      } else s.events.push({ t: 'ashen', x: e.x + e.w / 2, y: e.y + e.h / 2, lives: s.lives });
      s.lives = 0; // he takes every spare life: the next hit ends the run
    }
  }

  function addPosture(s, e, n) {
    if (e.state === 'stagger' || e.state === 'trans') return; // no gaining (or re-staggering) mid-stagger
    if (e.def === 'vise' && !e.finale) return; // the Vise has no stagger (user, 2026-12-08): only its challenges break it (Padma keeps its own kill)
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
        if (e.ground && Math.abs(dx) > 60 && plats(s).some(q => q.wall && e.y + e.h > q.y && (dir > 0 ? q.x - e.x - e.w : e.x - q.x - q.w) > -1 && (dir > 0 ? q.x - e.x - e.w : e.x - q.x - q.w) < 6)) e.vy = -12; // the hallway: it hops a pillar
        if (waited(e, 'climb', e.ground && dy < -70, 25)) e.vy = -13.5;
      }
      if (e.t <= 0) {
        let pick = e.next || answer(s, e, P, p, dx); e.next = null;
        if (pick === 'combo') { e.combo = ph >= 2 ? 3 : 2; pick = 'lunge'; } else e.combo = 1;
        if (pick === 'mark') { // each mark in a phase is smaller and quicker: 8 lines, then 6, then 4
          const k = Math.min(e.sets || 0, P.mark.tele.length - 1); e.sets = (e.sets || 0) + 1;
          bossTele(s, e, pick, P.mark.tele[k]); e.marks = markNew(p, P.mark.lines[k], P.mark.tele[k], P.mark.tb[k]);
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
      if (e.atk === 'mark') markStep(s, e, p);
      if (e.t <= 0) {
        const aim = p ? Math.atan2((p.y + p.h / 2) - (e.y + e.h / 2), dx) : 0;
        if (e.atk === 'beam') { e.state = 'act'; e.t = BEAM.live; e.hitDone = false; e.line = e.line || (p && guideLine(s, e, p)); s.events.push({ t: 'beam', x: e.line.x, y: e.line.y, a: e.line.a }); }
        else if (GUIDES.includes(e.atk)) { e.state = 'act'; e.t = 999; e.saw = { d: 0, back: false, x: e.line.x, y: e.line.y }; s.events.push({ t: 'guide', atk: e.atk, x: e.line.x, y: e.line.y, a: e.line.a }); }
        else if (e.atk === 'rush') { e.state = 'act'; e.t = 999; e.path = e.path || rushPath(foot(e), p ? foot(p) : foot(e), PB(s)); e.cut = { d: 0, done: false, len: pathLen(e.path), ...pathAt(e.path, 0) }; s.events.push({ t: 'rush', x: e.cut.x, y: e.cut.y }); }
        else if (e.atk === 'mark') { e.state = 'act'; e.t = 999; }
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
        if (e.t <= 0 || (e.face < 0 && e.x <= 0) || (e.face > 0 && e.x >= WD(s) - e.w)) {
          e.vx = 0;
          if (--e.combo > 0) bossTele(s, e, 'lunge', 20 - Math.min(ph, 2) * 2);
          else { e.state = 'recover'; e.t = 45; } // punish window
        }
      } else if (e.atk === 'sweep') { // perilous: low dash along the floor, parry does nothing — jump it
        e.vx = e.face * 15;
        const feet = e.y + e.h; // low along whatever it stands on: a sweep on a platform misses the floor below
        for (const q of s.players) if (!e.hitDone && q.y + q.h >= feet - 26 && q.y + q.h <= feet + 4 && overlap(reachBox(e, 'sweep', { x: e.x, y: feet - 40, w: e.w, h: 40 }), q)) { e.hitDone = true; hit(s, q, 'sweep'); }
        if (e.state === 'stagger') return;
        if (e.t <= 0 || (e.face < 0 && e.x <= 0) || (e.face > 0 && e.x >= WD(s) - e.w)) { e.vx = 0; e.state = 'recover'; e.t = 40; }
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
      } else if (e.atk === 'mark') { // set a cuts, then set b
        if (markStep(s, e, p)) { e.state = 'recover'; e.t = 30; }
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
  // a mark's clock (MARK): k ticks since it began; set a cuts at T, set b is laid at T + next (t0b) and cuts tb later (Tb)
  const markNew = (p, n, T, tb) => ({ n, T, tb, k: 0, Tb: 0, t0b: 0, a: markSet(center(p), n, 1), b: null, ya: center(p).y, yb: 0 });
  const markLive = (m, set) => set === m.a ? m.k >= m.T && m.k < m.T + MARK.live : !!m.b && m.k >= m.Tb && m.k < m.Tb + MARK.live;
  function markStep(s, e, p) { // one tick; true once set b has cut
    const m = e.marks; m.k++;
    if (p && m.k < m.T - MARK.late) { m.a = markSet(center(p), m.n, 1); m.ya = center(p).y; } // set a follows KITE, then holds
    if (m.k === m.T + MARK.next && p) { m.t0b = m.k; m.Tb = m.k + m.tb; s.events.push({ t: 'markset', ...center(p) }); }
    if (p && m.Tb && m.k < m.Tb - MARK.late) { m.b = markSet(center(p), m.n, -1); m.yb = center(p).y; } // and so does set b
    if (m.k === m.T || (m.Tb && m.k === m.Tb)) s.events.push({ t: 'battack', atk: 'mark', ...center(e) });
    const lines = [...(markLive(m, m.a) ? m.a : []), ...(markLive(m, m.b) ? m.b : [])];
    if (lines.length) for (const q of s.players) if (q.inv === 0 && lines.some(l => segBox(l, q, MARK.half))) hit(s, q, 'mark');
    return !!m.Tb && m.k >= m.Tb + MARK.live - 1;
  }
  // the level KITE stands on: his feet, or the ledge top under him while he is in the air
  function levelOf(s, p) {
    if (p.ground) return p.y + p.h;
    const f = foot(p), tops = plats(s).filter(q => f.x >= q.x && f.x <= q.x + q.w && q.y >= f.y - 0.01).map(q => q.y);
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
    if (e.def === 'vise') { stepVise(s, e, p); return; }
    if (CFG(e)) {
      stepBoss(s, e, p, dx, dir, dy); if (e.drop > 0) e.drop--;
      if (CFG(e).fly) moveFly(s, e, p); else { moveBody(e, e.drop > 0, plats(s), WD(s)); hallClamp(s, e); }
      return;
    }
    if (e.cd > 0) e.cd--;
    if (e.lure) stepLure(s, e, p, dir);
    else if (e.type === 'pitcher') stepPitcher(s, e, p);
    else if (e.type === 'slab') stepSlab(s, e, p, dir);
    else if (e.type === 'roller') { if (stepRoller(s, e, p)) return; }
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
    moveBody(e, e.drop > 0, plats(s), WD(s)); hallClamp(s, e);
    if (e.type === 'grunt' || e.type === 'spindle') for (const q of s.players) if (overlap(e, q)) hit(s, q, e.type); // the Cinderling and the spindle burn on touch
    if (e.type === 'roller') rollerTouch(s, e);
  }

  // --- chapter 3's hallway and its mobs (ch3/build-ch3.md §2.6–2.7, M6)
  // The hallway: a low ceiling over it, and its far end shut until the wave is cleared (`s.hallOpen`).
  function hallClamp(s, b) {
    const H = CH(s).hall; if (!H || s.vise) return;
    if (b.x < H.end && b.y < H.ceil) { b.y = H.ceil; if (b.vy < 0) b.vy = 0; }
    if (!s.hallOpen && b.x + b.w > H.end) b.x = H.end - b.w;
  }
  // Its pillars and ceiling stop shots; a parried shot (`bank`) banks off them once instead, so a Pitcher hiding behind
  // its pillar can be hit off the ceiling (my reading of "bank the return off the pillar": the pillar hides him, the
  // bank goes over it). A lobbed stone arcs over the pillars.
  function hallBullet(s, b) {
    const H = CH(s).hall;
    if (b.x < H.end && b.y < H.ceil) {
      if (b.bank > 0) { b.bank--; b.y = 2 * H.ceil - b.y; b.vy = Math.abs(b.vy); s.events.push({ t: 'bank', x: b.x, y: H.ceil }); } else b.life = 0;
      return;
    }
    if (b.lob) return;
    for (const q of plats(s)) if (q.wall && b.x > q.x && b.x < q.x + q.w && b.y > q.y && b.y < q.y + q.h) {
      if (!(b.bank > 0)) { b.life = 0; return; }
      b.bank--; const px = b.x - b.vx;
      if (px <= q.x || px >= q.x + q.w) { b.vx = -b.vx; b.x = px; } else { b.vy = -b.vy; b.y = 2 * q.y - b.y; }
      s.events.push({ t: 'bank', x: b.x, y: b.y }); return;
    }
  }
  // The crusher (the hallway's last lesson): two rock faces, from the ceiling and the floor, on a clock that starts with
  // the last Slab: open `open` ticks, closing `close` (the tell), shut `shut` (what is between them is crushed: KITE
  // loses a life, a mob dies and drops its loot), opening `back`. It stops when the wave is cleared.
  function stepCrush(s) {
    const H = CH(s).hall, C = H.crush, t = s.crush.t++ % (C.open + C.close + C.shut + C.back), shut = C.open + C.close;
    if (t < shut || t >= shut + C.shut) return;
    const zone = { x: C.x, y: H.ceil, w: C.w, h: FLOOR_Y - H.ceil };
    if (t === shut) s.events.push({ t: 'crushshut', x: C.x + C.w / 2, y: (H.ceil + FLOOR_Y) / 2 });
    for (const q of s.players) if (q.inv === 0 && overlap(q, zone)) hit(s, q, 'crush');
    for (const e of s.enemies) if (e.hp > 0 && e.type !== 'boss' && overlap(e, zone)) { e.hp = 0; e.crushed = true; s.events.push({ t: 'crush', ...center(e) }); }
  }
  // PITCHER: it stands behind its pillar and lobs a gold stone at KITE every `every` ticks, each throw quicker
  // (`flight`, ticks in the air); the arc clears the pillar. Parried, the stone flies along the aim; three returns
  // (`ret`) kill it, as does a Roller sent into it; plain shots do their damage.
  const PITCHER = { first: 70, every: 120, flight: [64, 54, 46], grav: 0.2, returns: 3 };
  const RETURN = { grav: 0, lob: false, bank: 1, ret: true }; // what a parried shot becomes (the bank: the hallway only)
  function stepPitcher(s, e, p) {
    e.vx = 0; e.face = p.x + p.w / 2 < e.x + e.w / 2 ? -1 : 1;
    if (e.throws === undefined) { e.throws = 0; e.cd = PITCHER.first; }
    if (e.cd > 0) return;
    const T = PITCHER.flight[Math.min(e.throws++, PITCHER.flight.length - 1)], x = e.x + e.w / 2, y = e.y + 4, tx = p.x + p.w / 2, ty = p.y + p.h / 2;
    s.bullets.push({ x, y, vx: (tx - x) / T, vy: (ty - y) / T - PITCHER.grav * (T + 1) / 2, grav: PITCHER.grav, lob: true, stone: true, refl: true,
      dmg: 0, team: 'e', life: T + 60, src: e.id });
    e.cd = PITCHER.every; s.events.push({ t: 'eshot', x, y, stone: true });
  }
  // SLAB: it walks at KITE, armoured in front (shots and punches from the side it faces clink off; a punch there knocks it
  // back `kb` ticks), and turns only once KITE has been behind it for `turn` ticks: jump it and shoot its back. Touching
  // it shoves KITE away (`shove` ticks at `push`); it never costs a life by itself.
  const SLAB = { turn: 40, shove: 10, push: 6, kb: 18, kbSpeed: 4 };
  function stepSlab(s, e, p, dir) {
    if (!e.faced) { e.faced = true; e.face = dir; }
    if (waited(e, 'turn', dir !== e.face, SLAB.turn)) e.face = dir;
    if (e.kb > 0) { e.kb--; e.vx = -e.face * SLAB.kbSpeed; } else e.vx = e.face * ENEMIES.slab.speed;
    for (const q of s.players) if (overlap(e, q) && q.dodge === 0) { q.shove = SLAB.shove; q.shoveDir = Math.sign(q.x + q.w / 2 - e.x - e.w / 2) || e.face; }
  }
  // ROLLER: it rolls at KITE (gold: parry it, or jump it). Parried, or caught in the Fist's zone, it flies cyan along the
  // aim and smashes the first body it meets (a Pitcher dies outright, a mob takes `smash`, a duelist posture); a pillar,
  // the ceiling or the floor shatters it. Once it has rolled past KITE (jumped), or stuck on a pillar, it stops and blocks
  // the floor: magenta, deadly to touch, and still shootable.
  const ROLLER = { r: 15, zone: 8, fly: 11, life: 70, smash: 40 };
  function rollerSend(s, e, a, fist) {
    Object.assign(e, { st: 'fly', vx: Math.cos(a) * ROLLER.fly, vy: Math.sin(a) * ROLLER.fly, flyT: ROLLER.life, sent: !!fist });
    s.events.push({ t: 'parry', ...center(e), deflect: true, fist: !!fist });
  }
  function stepRoller(s, e, p) { // true: it moved itself (in flight)
    if (!e.st) { e.st = 'roll'; e.dir = p.x + p.w / 2 < e.x + e.w / 2 ? -1 : 1; }
    if (e.st === 'fly') {
      e.x += e.vx; e.y += e.vy;
      const H = CH(s).hall, o = s.enemies.find(q => q !== e && q.hp > 0 && q.type !== 'boss' && overlap(e, q));
      if (o) {
        if (o.type === 'pitcher') o.hp = 0; else if (CFG(o)) addPosture(s, o, CFG(o).posturePerParry); else o.hp -= ROLLER.smash;
        e.hp = 0; s.events.push({ t: 'smash', ...center(e) }); return true;
      }
      if (--e.flyT <= 0 || e.y + e.h > FLOOR_Y || e.x < 0 || e.x + e.w > WD(s) || (H && e.x < H.end && e.y < H.ceil) || plats(s).some(q => q.wall && overlap(e, q))) {
        e.hp = 0; s.events.push({ t: 'shatter', ...center(e) });
      }
      return true;
    }
    if (e.st === 'roll') {
      e.vx = e.dir * ENEMIES.roller.speed;
      const c = center(e);
      for (const q of s.players) {
        if (q.parry > 0 && circBox(c, q) <= ROLLER.r + ROLLER.zone) { q.parryCd = 0; forgive(s); rollerSend(s, e, q.aim); return true; }
        if (e.dir * (c.x - q.x - q.w / 2) > q.w / 2) e.st = 'block'; // it rolled on under him
      }
      if (e.ground && e.lastX !== undefined && Math.abs(e.x - e.lastX) < 0.5) e.st = 'block'; // stuck on a pillar
      e.lastX = e.x;
    }
    if (e.st === 'block') e.vx = 0;
    return false;
  }
  function rollerTouch(s, e) { // rolling: gold, it hits; stopped: magenta, deadly to touch
    for (const q of s.players) if (q.inv === 0 && (e.st === 'block' ? overlap(e, q) : circBox(center(e), q) < ROLLER.r - 2)) hit(s, q, e.st === 'block' ? 'block' : 'roller');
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
  // the Marker: every MARKER.every ticks the boss's mark (MARK), small: 5 lines on KITE, then 5 the other way as they cut
  function stepMarker(s, e, p) {
    if (e.marks) { e.vx = 0; if (markStep(s, e, p)) { e.marks = null; e.cd = MARKER.every; } }
    else if (e.cd === 0) { e.marks = markNew(p, MARKER.n, MARKER.tele, MARKER.tb); s.events.push({ t: 'tele', atk: 'mark', x: e.x + e.w / 2, y: e.y }); }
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
      if (s.hallOpen && !s.vise) { if (s.players.some(p => p.x >= CH(s).hall.end + 10)) spawnBoss(s, null, true); return; } // KITE walks into the Throat: it wakes, no cut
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
      const sp = Array.isArray(head) && CH(s).spawns[head[1]], gate = !sp || sp.mark === undefined || (s.players.some(p => p.x >= sp.mark) && s.players.every(p => Math.abs(p.x + p.w / 2 - sp.x) >= CH(s).hall.near)); // the hallway: once KITE passes its mark, never in view
      const paced = !P || ((!P.max || n < P.max) && !(P.alone && n && ((Array.isArray(head) && DUELISTS[head[0]]) || s.enemies.some(e => DUELISTS[e.type])))); // alone: a duelist fights KITE by itself
      if (s.queue.length && (!s.one || !n || head.wire) && paced && gate && --s.timer <= 0) {
        const it = s.queue.shift();
        if (it.wire) { formWire(s, it.wire); s.timer = it.pause || 0; } // a scripted wire: form it now, then wait
        else if (it.mob) { spawnEnemy(s, it.mob, null, it.at, it.loot); if (it.lure) s.enemies[s.enemies.length - 1].lure = true; s.timer = s.one ? 60 : (P && P.gap) || SPAWN_GAP; }
        else { const [type, at, loot] = it; spawnEnemy(s, type, null, at, loot); s.timer = s.one ? 60 : (P && P.gap) || SPAWN_GAP;
          if (CH(s).spawns[at].crush) s.crush = { t: 0 }; } // the crusher's clock starts
      }
      if (!s.queue.length && !s.enemies.length) {
        s.phase = 'break'; s.timer = BREAK; s.events.push({ t: 'cleared' });
        if (s.wires) s.wclock = null; // wires carry to the next wave, and stay until the boss cuts them as it arrives
        if (CH(s).hall && s.wave >= CH(s).waves.length) { s.hallOpen = true; s.crush = null; s.events.push({ t: 'hallopen', x: CH(s).hall.end }); } // the far end splits open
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
  // The Vise in the side view (ch3/build-ch3.md §2.1–2.2, M2). s.vise: the walls' inner faces l and r, their clock, the spit
  // and attack scripts. s.skulls: the ram (left, side -1) and the ox (right, side 1), 70 px boxes that ride the walls,
  // half sunk in them. The boss entity's box follows the skull nearer KITE (bullets, the execute range).
  // spit: a skull slides over the column (`slide` ticks), its jaw open for the rest of `tell`, then drops the mob.
  // horn (gold): the skull slides down to the floor for `tele`, rams out from its wall until its front is `reach` px
  // in, and slides back; a parry stops it (posture). stamp (magenta): the floor `w` px in front of the wall, after
  // `tele`, is live for `live` ticks: jump it or stand clear. A stagger brings both skulls low and the walls back out.
  const VISE = { skull: 70, top: FLOOR_Y - 560, mid: FLOOR_Y - 330, tell: 50, slide: 20, // (tall room, 320 wide stepping to 200)
    horn: { tele: 40, reach: 140, speed: 14, back: 20 }, stamp: { tele: 45, live: 20, w: 100 },
    // P3's boulders: radius, a parried one's speed and life, the parry band past KITE's box, a smash's and a skull hit's
    // damage (and posture), a pile block's height, the pile's columns (centred in the room) and their width, the layer cap
    boulder: { r: 12, fly: 11, life: 70, zone: 8, smash: 30, skull: 20, layer: 40, cols: 4, colW: 40, max: 2, heavy: 1.5 } }; // heavy: the ram's roll faster (1.3 put the P3 Fist mash at 69%: the check aliases with speed)
  const roomOf = s => { const R = roomCfg(s), V = s.vise; return { l: V ? V.l : R.x - R.w / 2, r: V ? V.r : R.x + R.w / 2 }; };
  function viseStart(s, reset, keep) { // the room as it starts: walls out, skulls home, no spit alive, KITE in the middle
    const R = roomCfg(s), b = s.enemies.find(e => e.def === 'vise'), P = b && phaseOf(b);
    s.vise = { l: R.x - R.w / 2, r: R.x + R.w / 2, t: R.every, sp: { i: 0, t: (P && P.spitEvery) || 0, col: 1, sk: null, alt: 1 }, at: { i: 0, t: (P && P.every) || 0, cur: null }, out: false };
    s.skulls = [-1, 1].map(side => ({ side, x: 0, y: VISE.mid, jaw: 0 }));
    skullsHome(s);
    if (P && P.drops) { s.boulders = []; s.pile = new Array(VISE.boulder.cols).fill(0); s.vise.dr = { i: 0, t: P.drops.gaps[0], sk: null }; }
    else { delete s.boulders; delete s.pile; }
    if (reset) {
      s.enemies = s.enemies.filter(e => e.type === 'boss');
      if (!keep) s.players.forEach((p, i) => Object.assign(p, { x: R.x - p.w / 2 + i * 30, y: FLOOR_Y - p.h, vx: 0, vy: 0, ground: true }));
    }
  }
  const skullHome = (s, k) => ({ x: (k.side < 0 ? s.vise.l : s.vise.r) - VISE.skull / 2, y: VISE.mid });
  function skullsHome(s) { for (const k of s.skulls) Object.assign(k, skullHome(s, k)); }
  const colX = (s, c) => { const V = s.vise, w = V.r - V.l; return V.l + w * (1 + 2 * c) / 6; }; // the three spit columns
  const colOf = (s, p) => { const V = s.vise, f = (p.x + p.w / 2 - V.l) / (V.r - V.l); return f < 1 / 3 ? 0 : f < 2 / 3 ? 1 : 2; };
  function viseClamp(s) { // nothing passes the walls; a mob a stepping wall catches is crushed (its kill drains the bar)
    const V = s.vise;
    for (const q of [...s.players, ...s.pickups]) q.x = Math.max(V.l, Math.min(V.r - q.w, q.x));
    for (const e of s.enemies) if (e.type !== 'boss') {
      if (V.moved && (e.x < V.l || e.x + e.w > V.r) && e.hp > 0) { e.hp = 0; e.crushed = true; s.events.push({ t: 'crush', ...center(e) }); }
      e.x = Math.max(V.l, Math.min(V.r - e.w, e.x));
    }
    V.moved = false;
  }
  function viseDrain(s, e) { // the dead it spits are its own flesh
    const b = s.enemies.find(x => x.def === 'vise'), P = b && phaseOf(b);
    if (b && P.drain && b.hp > 0) damageBoss(s, b, e.max * P.drain, 'flat');
  }
  const kBox = k => ({ x: k.x, y: k.y, w: VISE.skull, h: VISE.skull });
  function stepVise(s, e, p) {
    if (e.finale) return stepPadma(s, e, p);
    if (e.state === 'trans' || e.state === 'stagger' || e.state === 'recover') { if (--e.t <= 0) { if (e.state === 'stagger') e.posture = 0; e.state = 'idle'; } }
    if (s.view !== 'side' || !s.vise) return; // the run phases: the run view drives the skulls
    const V = s.vise, P = phaseOf(e), R = roomCfg(s), side = p && p.x + p.w / 2 < (V.l + V.r) / 2 ? -1 : 1;
    if (e.state === 'stagger') { // both skulls ride low, the walls step back out
      if (!V.out) { V.out = true; V.l = R.x - R.w / 2; V.r = R.x + R.w / 2; V.sp.sk = null; V.at.cur = null; e.atk = '';
        if (V.dr) V.dr.sk = null;
        if (s.pile && s.pile.some(n => n > 0)) { s.pile = s.pile.map(n => Math.max(0, n - 1)); s.events.push({ t: 'pileshatter' }); } } // a stagger shatters the pile's top layer
      // P3: the skulls come to KITE's height (he stands on the ledges above the pile); P1: low on the floor
      const ky = P.drops && p ? Math.max(VISE.top, Math.min(FLOOR_Y - VISE.skull, p.y + p.h / 2 - VISE.skull / 2)) : FLOOR_Y - VISE.skull;
      for (const k of s.skulls) Object.assign(k, { x: skullHome(s, k).x, y: ky, jaw: 0 });
    } else {
      if (V.out) { V.out = false; skullsHome(s); }
      if (e.state === 'idle' && --V.t <= 0) { // the walls step in, never past the minimum gap
        V.t = R.every; const n = Math.min(R.step, (V.r - V.l - R.min) / 2);
        if (n > 0) { V.l += n; V.r -= n; V.moved = true; s.events.push({ t: 'wallstep', l: V.l, r: V.r }); if (!V.at.cur && !V.sp.sk) skullsHome(s); }
      }
      if (e.state === 'idle') { if (P.drops) viseDrops(s, e, P, p); else { visSpit(s, e, P, p); viseAttack(s, e, P, p, side); } }
    }
    // the boss's box follows the skull nearer KITE
    const near = p ? s.skulls.reduce((a, k) => Math.abs(k.x + VISE.skull / 2 - p.x - p.w / 2) < Math.abs(a.x + VISE.skull / 2 - p.x - p.w / 2) ? k : a) : s.skulls[0];
    Object.assign(e, { x: near.x, y: near.y, w: VISE.skull, h: VISE.skull, vx: 0, vy: 0 });
  }
  function visSpit(s, e, P, p) { // the spit script: column answer rule (where KITE stood at the last spit)
    const V = s.vise, S = V.sp;
    if (S.sk) {
      const k = s.skulls[S.sk.k], home = skullHome(s, k), u = Math.min(1, (VISE.tell - S.sk.t) / VISE.slide), cx = colX(s, S.sk.col) - VISE.skull / 2;
      k.x = home.x + (cx - home.x) * u; k.y = home.y + (VISE.top - home.y) * u; k.jaw = u >= 1 ? 1 : 0;
      if (--S.sk.t <= 0) {
        const type = P.spit[S.i++ % P.spit.length], d = ENEMIES[type];
        spawnEnemy(s, type, null, 0); const m = s.enemies[s.enemies.length - 1];
        Object.assign(m, { x: colX(s, S.sk.col) - d.w / 2, y: VISE.top + VISE.skull, spit: true, state: 'idle', t: 0 });
        s.events.push({ t: 'spit', col: S.sk.col, ...center(m) });
        if (p) S.col = colOf(s, p); // the next spit falls where KITE stands now
        Object.assign(k, skullHome(s, k), { jaw: 0 }); S.sk = null; S.t = P.spitEvery;
      }
      return;
    }
    const alive = s.enemies.filter(x => x.type !== 'boss').length;
    if (!V.at.cur && --S.t <= 0 && alive < P.alive) {
      const k = 0; // the ram spits (the split roles, user 2026-12-01: the ram is heavy and straight, the ox quick and tricky)
      S.sk = { k, t: VISE.tell, col: S.col }; e.atk = 'spit';
      s.events.push({ t: 'tele', atk: 'spit', col: S.col, x: colX(s, S.col), y: VISE.top });
    }
  }
  function viseAttack(s, e, P, p, side) {
    const V = s.vise, A = V.at;
    if (!A.cur) {
      if (V.sp.sk || --A.t > 0) return;
      const atk = P.rot[A.i++ % P.rot.length], k = atk === 'horn' ? 1 : 0; // the ox charges (gold), the ram stamps (magenta)
      A.cur = { atk, k, t: 0, hit: false }; e.atk = atk;
      s.events.push({ t: 'tele', atk, side: s.skulls[k].side, x: s.skulls[k].x + VISE.skull / 2, y: FLOOR_Y });
      return;
    }
    const c = A.cur, k = s.skulls[c.k], home = skullHome(s, k); c.t++;
    if (c.atk === 'horn') {
      const H = VISE.horn, low = FLOOR_Y - VISE.skull, out = H.reach - VISE.skull / 2, run = Math.ceil(out / H.speed); // out: how far it moves, so its front ends reach px in
      if (c.t <= H.tele) { k.y = home.y + (low - home.y) * Math.min(1, c.t / (H.tele * 0.6)); k.x = home.x; } // slides down its wall
      else if (c.t <= H.tele + run && !c.hit) {
        k.y = low; k.x = home.x - k.side * Math.min(out, (c.t - H.tele) * H.speed);
        for (const q of s.players) if (!c.hit && overlap(kBox(k), q)) {
          if (q.parry > 0) { // parried: it stops dead, posture
            c.hit = true; q.parry = 0; q.parryCd = 0; forgive(s);
            s.events.push({ t: 'parry', x: q.x + q.w / 2, y: q.y + q.h / 2 }); addPosture(s, e, CFG(e).posturePerParry);
          } else if (q.inv === 0) { c.hit = true; hit(s, q, 'horn'); }
        }
        c.at = k.x;
      } else { // slides back up home
        c.back = (c.back || 0) + 1; const u = Math.min(1, c.back / H.back);
        k.x = (c.at ?? k.x) + (home.x - (c.at ?? k.x)) * u; k.y = low + (home.y - low) * u;
        if (u >= 1) { A.cur = null; A.t = P.every; e.atk = ''; }
      }
    } else if (c.atk === 'stamp') {
      const T = VISE.stamp, zone = stampZone(s, k);
      if (c.t > T.tele && c.t <= T.tele + T.live) for (const q of s.players) if (q.ground && q.y + q.h >= FLOOR_Y - 1 && q.x + q.w > zone.x && q.x < zone.x + zone.w) hit(s, q, 'stamp');
      if (c.t === T.tele + 1) s.events.push({ t: 'stamp', side: k.side, x: zone.x + zone.w / 2, y: FLOOR_Y });
      if (c.t > T.tele + T.live) { A.cur = null; A.t = P.every; e.atk = ''; }
    }
  }
  // P3, the Slope. A ledge's high end is at a wall (dy > 0: the left, the ram's; dy < 0: the right, the ox's).
  const slopes = s => plats(s).filter(q => q.dy);
  const topAt = (L, x) => L.y + L.dy * (x - L.x) / L.w;
  function highEnd(s, L) { const V = s.vise, r = VISE.boulder.r, x = L.dy > 0 ? Math.max(L.x, V.l) + r : Math.min(L.x + L.w, V.r) - r; return { x, y: topAt(L, x) - r, k: L.dy > 0 ? 0 : 1 }; }
  const pileX0 = s => roomCfg(s).x - VISE.boulder.cols * VISE.boulder.colW / 2;
  const pileCol = (s, x) => Math.max(0, Math.min(VISE.boulder.cols - 1, Math.floor((x - pileX0(s)) / VISE.boulder.colW)));
  const pileBox = (s, c) => { const B = VISE.boulder, n = s.pile[c]; return { x: pileX0(s) + c * B.colW, y: FLOOR_Y - n * B.layer, w: B.colW, h: n * B.layer }; };
  function viseDrops(s, e, P, p) { // answer rule: the boulder comes from the high end furthest from KITE
    const V = s.vise, D = V.dr, Q = P.drops, Ls = slopes(s);
    if (D.sk) {
      const k = s.skulls[D.sk.k], home = skullHome(s, k), h = highEnd(s, Ls[D.sk.led]), u = Math.min(1, (Q.tell - D.sk.t) / Q.slide);
      k.x = home.x; k.y = home.y + (h.y - VISE.skull / 2 - home.y) * u; k.jaw = u >= 1 ? 1 : 0;
      if (--D.sk.t <= 0) {
        s.boulders.push({ id: s.nextId++, st: 'roll', led: D.sk.led, x: h.x, y: h.y, vy: 0, heavy: D.sk.k === 0 });
        s.events.push({ t: 'boulder', x: h.x, y: h.y });
        Object.assign(k, home, { jaw: 0 }); D.sk = null; D.t = Q.gaps[D.i++ % Q.gaps.length]; e.atk = '';
      }
      return;
    }
    if (--D.t > 0 || s.boulders.filter(b => b.st !== 'fly').length >= Q.alive) return;
    const cx = p ? p.x + p.w / 2 : V.l, cy = p ? p.y + p.h / 2 : FLOOR_Y; let led = 0, far = -1;
    Ls.forEach((L, i) => { const h = highEnd(s, L), d = Math.hypot(h.x - cx, h.y - cy); if (d > far) { far = d; led = i; } });
    const h = highEnd(s, Ls[led]); D.sk = { k: h.k, led, t: Q.tell }; e.atk = 'boulder';
    s.events.push({ t: 'tele', atk: 'boulder', x: h.x, y: h.y });
  }
  const circBox = (c, q) => Math.hypot(c.x - Math.max(q.x, Math.min(q.x + q.w, c.x)), c.y - Math.max(q.y, Math.min(q.y + q.h, c.y)));
  function stepBoulders(s) {
    const V = s.vise, B = VISE.boulder, r = B.r, boss = s.enemies.find(e => e.def === 'vise'), Q = boss && phaseOf(boss).drops;
    if (!Q) return;
    const sp = Q.speed[0] + (Q.speed[1] - Q.speed[0]) * (1 - Math.max(0, boss.hp) / boss.max), Ls = slopes(s);
    const land = bl => { // it reaches the floor (or the pile's top): a new layer, or on over a full column
      const c = pileCol(s, bl.x), top = FLOOR_Y - s.pile[c] * B.layer;
      if (bl.y + r < top) return;
      if (s.pile[c] < B.max) { s.pile[c]++; bl.dead = true; s.events.push({ t: 'pile', x: pileX0(s) + (c + 0.5) * B.colW, y: top - B.layer, n: s.pile[c] }); }
      else { bl.st = 'top'; bl.y = top - r; bl.dir = c >= B.cols / 2 ? -1 : 1; } // a full column: it rolls on over the top
    };
    const smash = (bl, kind, n) => { bl.dead = true; s.events.push({ t: kind, x: bl.x, y: bl.y });
      if (boss.state !== 'trans') { damageBoss(s, boss, n, 'counter'); if (boss.hp > 0 && boss.state !== 'stagger') addPosture(s, boss, bl.fist ? n * WEAPONS.fist.sent : n); } }; // the Fist's sends: less posture
    for (const bl of s.boulders) {
      if (bl.dead) continue;
      if (bl.st === 'roll') {
        const L = Ls[bl.led], dir = L.dy > 0 ? 1 : -1;
        bl.x = Math.max(V.l + r, Math.min(V.r - r, bl.x + dir * sp * (bl.heavy ? B.heavy : 1)));
        if ((dir > 0 ? bl.x > L.x + L.w || bl.x >= V.r - r : bl.x < L.x || bl.x <= V.l + r)) { bl.st = 'fall'; bl.vy = 0; bl.off = bl.led; }
        else bl.y = topAt(L, bl.x) - r;
      } else if (bl.st === 'fall') {
        const prev = bl.y + r; bl.vy = Math.min(MAX_FALL, bl.vy + G); bl.y += bl.vy;
        const i = Ls.findIndex((L, j) => j !== bl.off && bl.x >= L.x && bl.x <= L.x + L.w && prev <= topAt(L, bl.x) + 0.01 && bl.y + r >= topAt(L, bl.x));
        if (i >= 0) Object.assign(bl, { st: 'roll', led: i, y: topAt(Ls[i], bl.x) - r, vy: 0, off: -1 });
        else land(bl);
      } else if (bl.st === 'top') {
        bl.x += bl.dir * sp * (bl.heavy ? B.heavy : 1);
        if (bl.x - r <= V.l || bl.x + r >= V.r) { bl.dead = true; s.events.push({ t: 'shatter', x: bl.x, y: bl.y }); } // every column full: it breaks on the far wall
        else if (s.pile[pileCol(s, bl.x)] < B.max) { bl.st = 'fall'; bl.vy = 0; bl.off = -1; }
      } else { // fly: cyan, along the aim, through the ledges
        bl.x += bl.vx; bl.y += bl.vy;
        const o = s.boulders.find(q => q !== bl && !q.dead && q.st !== 'fly' && Math.hypot(q.x - bl.x, q.y - bl.y) < 2 * r);
        const k = !o && s.skulls.find(k => circBox(bl, kBox(k)) < r);
        if (o) { o.dead = true; smash(bl, 'smash', B.smash); } // boulder into boulder: both go
        else if (k) smash(bl, 'skullhit', B.skull);
        else if (--bl.life <= 0 || bl.x - r < V.l || bl.x + r > V.r || bl.y + r > FLOOR_Y - s.pile[pileCol(s, bl.x)] * B.layer || bl.y < VISE.top - 200) { bl.dead = true; s.events.push({ t: 'shatter', x: bl.x, y: bl.y }); }
        continue;
      }
      for (const q of s.players) { // gold: parry it along the aim, or it hits
        if (bl.dead) break;
        const d = circBox(bl, q);
        if (q.parry > 0 && d <= r + B.zone) {
          Object.assign(bl, { st: 'fly', vx: Math.cos(q.aim) * B.fly, vy: Math.sin(q.aim) * B.fly, life: B.life });
          q.parryCd = 0; forgive(s); s.events.push({ t: 'parry', x: bl.x, y: bl.y, deflect: true });
        } else if (d < r - 2 && q.inv === 0) hit(s, q, 'boulder');
      }
    }
    for (let c = 0; c < B.cols; c++) if (s.pile[c] > 0) { const box = pileBox(s, c); for (const q of s.players) if (q.inv === 0 && overlap(q, box)) hit(s, q, 'pile'); } // magenta: deadly to touch
    s.boulders = s.boulders.filter(b => !b.dead);
  }
  // M5 hook (the Fist): knock column c's top block loose; it flies cyan along the aim from where it sat
  function knockLoose(s, c, aim) {
    const B = VISE.boulder; if (!s.pile || !(s.pile[c] > 0)) return false;
    const x = pileX0(s) + (c + 0.5) * B.colW, y = FLOOR_Y - (s.pile[c] - 0.5) * B.layer; s.pile[c]--;
    s.boulders.push({ id: s.nextId++, st: 'fly', x, y, vx: Math.cos(aim) * B.fly, vy: Math.sin(aim) * B.fly, life: B.life });
    s.events.push({ t: 'knock', x, y }); return true;
  }
  const stampZone = (s, k) => k.side < 0 ? { x: s.vise.l, w: VISE.stamp.w } : { x: s.vise.r - VISE.stamp.w, w: VISE.stamp.w }; // the floor in front of its wall

  // The run view (chapter 3, ch3/build-ch3.md §2.3; the M1 prototype as the user reshaped it, 2026-11-30). x: lateral, -1..1
  // across the road (lanes at ±0.66 and 0); z: distance ahead of KITE, who stays at z 0; hy: his height over the road.
  // `px`: the road's half width in px at KITE (p.x/p.y follow it, so shared code still has a body). KITE moves a lane per
  // 14 ticks and snaps to the nearest lane when let go; he jumps. No dodge here (it felt useless next to the jump).
  // Obstacles close at `speed`, in the scripted rows of `obst` ([ticks before the row, its items]); kinds: rock (tall,
  // one lane), body (low: jump it), wall (tall, two lanes), log (low, the whole road), slider (tall, sweeps across).
  // The rally: the skulls ride the walls (lateral ±`wall`) at `skullZ`. A throw leaves at `kmh` and every hit adds
  // `step` km/h (user, 2026-11-30; it doubled before, far too fast): KITE's parry, a skull's hit-back, a smack. z per
  // tick = km/h × `zk`. A ball below `aim` km/h goes to the next lane of `throws`; faster, it goes at KITE's lane.
  // KITE parries it between the hit line `hitZ` and himself, in its lane; it flies back along the aim (left: the ram,
  // right: the ox). A skull can't return anything over `limit`: that ball beats it, a point, a step of the road (the boss
  // bar); `road` points end the phase. A skull that can return it hits it straight back.
  // The smack: on KITE's returns listed in `smack.on` (counted over the phase), the other skull lunges in `at` of the way back and
  // smacks the ball at KITE instead: off the walls (road edge ±1) `bounces` times, no ring, landing exactly in a lane at
  // the hit line. A miss below `fast` km/h is a plain miss (it hits KITE if it is in his lane).
  // The crush: a miss at `fast` or more starts it. The road warns for `warn` ticks, then is deadly to stand on except
  // tiny pads (half width `w`) down the lanes of `lanes`: the first spans the road (`first` ticks deep), each other is
  // `pad` ticks deep, `gaps` ticks of deadly road after the one before; the last spans the road and ends it. Holding jump
  // sets the hop (let go while rising and it is cut to `cut`): a hop from anywhere on a small pad can land on the next.
  // Padma, the Vise's secret (ch3/build-ch3.md §2.8; the rules: ch3/boss3.md "Padma"). Polar pong on chapter 2's ring, frozen:
  // KITE at the hub (never past `keep`), the ram and the ox ride the rim, one boulder. Speeds in px/tick (km/h = ×11.4).
  // A skull meets the ball where it reaches the rim (`r`) if it is within `catch` px of arc. While the ball goes out, the
  // skull nearer the meeting point rides to it and the other to the opposite side, each at its `ride` speed. The ram returns
  // it straight at KITE, the ox `oxOff` px beside him (alternating sides), both adding their `add`; KITE's swing adds his.
  // A return of KITE's no skull meets: at `kill` or faster it breaks through (a full stagger, then one execute); slower, the
  // rim sends it straight back at him unchanged. After each of his hits KITE freezes `freeze[0] + v / freeze[1]` ticks.
  const PADMA = { r: 300, keep: 250, catch: 40, ride: { ram: 3, ox: 5 }, ball: 10, serve: 6, wait: 60, add: { kite: 1, ram: 2, ox: 1 },
    kill: 26, cap: 36, oxOff: 26, freeze: [2, 3], swing: { window: 14, cd: 30, reach: 48 } };
  function padmaStart(s, e) {
    Object.assign(s, { run: null, vise: null, skulls: null, boulders: null, pile: null, crush: null });
    s.enemies = s.enemies.filter(q => q === e); s.bullets = [];
    setView(s, 'angled');
    const h = CH(s).hub;
    for (const p of s.players) Object.assign(p, { x: h.x - p.w / 2, y: h.y - p.h, vx: 0, vy: 0, dodge: 0, freeze: 0, parry: 0, parryCd: 0 });
    s.padma = { sk: [{ k: 'ram', a: Math.PI }, { k: 'ox', a: 0 }], ball: null, wait: PADMA.wait, ox: 1, hits: 0, kill: null };
    padmaBox(s, e);
  }
  const rimAt = (s, a, r = PADMA.r) => ({ x: CH(s).hub.x + Math.cos(a) * r, y: CH(s).hub.y + Math.sin(a) * r });
  const angTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a)); // the signed turn from a to b
  function padmaBox(s, e) { // the boss's box stands on the rim: at the break while staggered, else at the ram
    const Q = s.padma, a = Q.kill != null ? Q.kill : Q.sk[0].a, q = rimAt(s, a);
    Object.assign(e, { x: q.x - e.w / 2, y: q.y - e.h, vx: 0, vy: 0 });
  }
  function padmaSend(s, Q, x, y, tx, ty, v, by) { // the ball from (x, y) toward (tx, ty) at speed v
    const d = Math.hypot(tx - x, ty - y) || 1;
    Q.ball = { x, y, vx: (tx - x) / d * v, vy: (ty - y) / d * v, v, by };
  }
  function padmaMeet(s, b) { // where a ball going out reaches the rim: its angle
    const h = CH(s).hub, dx = b.x - h.x, dy = b.y - h.y, ux = b.vx / b.v, uy = b.vy / b.v, dot = dx * ux + dy * uy;
    const t = -dot + Math.sqrt(Math.max(0, dot * dot - (dx * dx + dy * dy - PADMA.r * PADMA.r)));
    return Math.atan2(dy + uy * t, dx + ux * t);
  }
  function stepPadma(s, e, p) {
    const Q = s.padma, h = CH(s).hub;
    if (p) { const f = foot(p), dx = f.x - h.x, dy = f.y - h.y, d = Math.hypot(dx, dy); // the ice runs out before the rim
      if (d > PADMA.keep) { const k = PADMA.keep / d; p.x = h.x + dx * k - p.w / 2; p.y = h.y + dy * k - p.h; p.vx = p.vy = 0; } }
    if (e.state === 'trans' || e.state === 'stagger' || e.state === 'recover') {
      if (--e.t <= 0) { if (e.state === 'stagger') e.posture = 0; e.state = 'idle'; Q.kill = null; Q.wait = PADMA.wait; }
      padmaBox(s, e); return;
    }
    if (!Q.ball) { // the serve: the ram throws it straight at KITE
      if (p && --Q.wait <= 0) { const q = rimAt(s, Q.sk[0].a), f = foot(p); padmaSend(s, Q, q.x, q.y, f.x, f.y, PADMA.serve, 'vise'); s.events.push({ t: 'pserve', x: q.x, y: q.y }); }
      padmaBox(s, e); return;
    }
    const b = Q.ball;
    if (b.by === 'kite') { // the skulls ride to meet it: the nearer to the meeting point, the other to the far side
      const [n, o] = Math.abs(angTo(Q.sk[0].a, b.meet)) <= Math.abs(angTo(Q.sk[1].a, b.meet)) ? Q.sk : [Q.sk[1], Q.sk[0]];
      for (const [k, to] of [[n, b.meet], [o, b.meet + Math.PI]]) { const d = angTo(k.a, to), m = PADMA.ride[k.k] / PADMA.r; k.a += Math.max(-m, Math.min(m, d)); }
    }
    b.x += b.vx; b.y += b.vy;
    if (p && b.by === 'vise') { // swept: the nearest it came to his feet this tick (at 36 px a tick it could skip past him)
      const f = foot(p), u = Math.max(0, Math.min(1, ((f.x - b.x + b.vx) * b.vx + (f.y - b.y + b.vy) * b.vy) / (b.v * b.v)));
      const cx = b.x - b.vx * (1 - u), cy = b.y - b.vy * (1 - u), d = Math.hypot(cx - f.x, cy - f.y);
      if (p.parry > 0 && d <= PADMA.swing.reach) { // KITE's swing: along his aim, a little faster; he stops dead
        const v = Math.min(PADMA.cap, b.v + PADMA.add.kite), a = p.aim;
        padmaSend(s, Q, b.x, b.y, b.x + Math.cos(a), b.y + Math.sin(a), v, 'kite'); Q.ball.meet = padmaMeet(s, Q.ball); Q.hits++;
        p.parry = 0; p.freeze = p.parryCd = Math.round(PADMA.freeze[0] + v / PADMA.freeze[1]);
        s.events.push({ t: 'pswing', x: b.x, y: b.y, v }); return padmaBox(s, e);
      }
      if (d <= PLANE.core + PADMA.ball && p.inv === 0) { hit(s, p, 'boulder'); if (s.restart) { Q.ball = null; return padmaBox(s, e); } } // a just dodge lets it fly on past
    }
    const r = Math.hypot(b.x - h.x, b.y - h.y);
    if (r >= PADMA.r) { // the rim
      const a = Math.atan2(b.y - h.y, b.x - h.x), q = rimAt(s, a), f = p ? foot(p) : h;
      const k = b.by === 'kite' && Q.sk.find(k => Math.abs(angTo(k.a, a)) * PADMA.r <= PADMA.catch);
      if (k) { // the skull returns it: the ram straight at KITE, the ox beside him
        const v = Math.min(PADMA.cap, b.v + PADMA.add[k.k]); let tx = f.x, ty = f.y;
        if (k.k === 'ox') { const ux = f.x - q.x, uy = f.y - q.y, l = Math.hypot(ux, uy) || 1; Q.ox = -Q.ox; tx += -uy / l * PADMA.oxOff * Q.ox; ty += ux / l * PADMA.oxOff * Q.ox; }
        padmaSend(s, Q, q.x, q.y, tx, ty, v, 'vise'); s.events.push({ t: 'pret', k: k.k, x: q.x, y: q.y, v });
      } else if (b.by === 'kite' && b.v >= PADMA.kill) { // through: the rim breaks, the Vise staggers; one execute ends it
        Q.ball = null; Q.kill = a; addPosture(s, e, CFG(e).postureMax); s.events.push({ t: 'pkill', x: q.x, y: q.y, v: b.v });
      } else { // too slow, or a ball he let pass: the rim sends it straight back at him, unchanged
        padmaSend(s, Q, q.x, q.y, f.x, f.y, b.v, 'vise'); s.events.push({ t: 'prim', x: q.x, y: q.y, v: b.v });
      }
    }
    padmaBox(s, e);
  }

  const RUN = { lanes: [-0.66, 0, 0.66], px: 150, move: 0.66 / 14, kw: 0.08, ow: 0.22, reach: 0.3, speed: 8, depth: 14, low: 22,
    skullZ: 700, wall: 1.3, hitZ: 40, gap: 40, road: 20, objZ: 900, jump: 10, slide: 0.015,
    kmh: 40, step: 3, zk: 660 / 90 / 40, aim: 130, limit: 1e9, fast: 100, cut: 3, sep: 16, hot: 90, // the rally (user, 2026-12-08): every return of KITE's is a step of the road, about 20 to a phase; the skulls return everything; +3 km/h a hit keeps it readable
    smack: { on: [3, 7, 12, 16], bounces: [1, 2, 1, 2], at: 0.5 }, // on KITE's 3rd, 7th, 12th, 16th return of the phase (the rally no longer ends by itself)
    crush: { after: 3, warn: 60, first: 36, pad: 14, w: 0.22, last: 40, lanes: [1, 0, 0, 1, 2, 2, 1, 0, 1, 2], gaps: [14, 18, 22, 14, 24, 16, 20, 14, 22, 18, 16] },
    throws: [1, 0, 2, 2, 1, 0, 1, 2, 0, 2], // the lane of each slow throw, in order (scripted)
    obst: [[90, [['rock', 1]]], [70, [['body', 0], ['body', 2]]], [80, [['wall', 0, 1]]], [60, [['log']]], [80, [['rock', 0], ['rock', 2]]],
      [70, [['slider', 0]]], [60, [['wall', 1, 2]]], [40, [['body', 0]]], [60, [['log']]], [50, [['rock', 1], ['body', 0]]],
      [70, [['wall', 0, 1]]], [35, [['wall', 1, 2]]], [70, [['slider', 2], ['body', 1]]], [60, [['log']]], [40, [['rock', 0], ['rock', 1]]]] };
  // M7: a run phase's `run` overrides these (RC(s)): `lanes`, the scripts, `road`, `crush` (null: a fast miss is a plain
  // miss), `smack`. The road is the boss's hp: a point deals hp / `road` (the last one all that is left); flank returns,
  // smashes, the Fist's knocks and gunfire deal the rest, so every source moves KITE along the same bar. Posture: +20 a
  // point or a flank return, +30 a smash. Guns: a shot flies up the road to the aimed skull; it lands only while the
  // skulls are rallying with KITE (`hot` ticks after his last return), else it clinks off (a gun-only KITE can't win).
  // `tricks` (per skull ball, in order; 1 = the thrower's trick): the ram's fresh throw is magenta (heavy: no parry,
  // change lanes), the ox's ball curves one lane over halfway (gold, parry where it ends up).
  // P4's `flank`: the skull on the side KITE stands on (the centre: the other one than last) braces for `tell` ticks, then
  // kicks a gold boulder down its slope; it rolls across the road on a slant and crosses the hit line in lane `lanes[i]`
  // after `roll` ticks, at most `max` rolling. Parried, it flies cyan to the aimed skull (`ret` hp, 20 posture), smashing
  // any other rolling boulder on that side on the way (`smash`, 30). Jumped or steered round, it rolls on and stops in its
  // lane `stopZ` ahead (one lane toward the low side while the road leans): an obstacle. `wall` stops in one lane wall it
  // off to the road's end, never more than `walled` lanes: one that would close more breaks instead. A Fist punch on a
  // stopped block knocks it loose up the road into the skull; a stagger clears every wall-off.
  // The scheduler (fixed rules, no dice): a kick or a throw waits, and a skull holds its hit-back, while its arrival at
  // the hit line would come within `sep` ticks of another threat's, unless both arrive in the same lane on the same tick
  // (one parry returns both).
  // `lean`: on a clock a skull braces (`tell`), then the road tilts its way for `live` ticks and KITE drifts `drift` a
  // tick toward it. `flash`: a lane warns (`tell`), then is deadly for `live` ticks, by a fixed list.
  // P5's `beat`: every `every` ticks the next entry of `list` ([lane, count]): count balls (0 a rest, 2 one from each
  // skull) arrive at the hit line in that lane `travel` ticks later. A return that reaches a skull scores; none comes back.
  const RCache = new Map();
  function RC(s) {
    const b = s.enemies.find(e => e.def === 'vise'), P = b && !b.finale && CFG(b).phases[b.ph], o = P && P.run;
    if (!o) return RUN;
    let c = RCache.get(o); if (!c) RCache.set(o, c = { ...RUN, ...o }); return c;
  }
  // the index of the lane nearest x (among those `ok` allows; the first on a tie)
  const nearLane = (L, x, ok) => L.reduce((a, b, i) => (ok && !ok(i)) || (a !== null && Math.abs(L[a] - x) <= Math.abs(b - x)) ? a : i, null);
  const laneHalf = C => (C.lanes[1] - C.lanes[0]) / 2;
  const newRun = C => ({ returns: 0, road: 0, points: 0, rally: 0, next: RUN.gap, k: 0, ti: 0, side: -1, balls: [], objs: [], ot: C.obst.length ? C.obst[0][0] : 0, oi: 0, crush: null, crushes: 0,
    hold: 0, hot: 0, shots: [], rolls: [], stops: C.lanes.map(() => 0), walls: [], stg: false,
    fk: C.flank ? { i: 0, t: C.flank.first, st: null, side: 1, last: 1, lane: 0 } : null,
    lean: C.lean ? { i: 0, t: C.lean.first, st: null, side: 0 } : null,
    fl: C.flash ? { i: 0, t: C.flash.first, st: null, lane: 0 } : null,
    bt: C.beat ? { i: 0, t: C.beat.first } : null });
  function runPlace(p) { p.x = W / 2 - p.w / 2 + p.lx * RUN.px; p.y = FLOOR_Y - p.h - p.hy; }
  function runStart(s, hold) {
    const C = RC(s); s.run = newRun(C); s.run.hold = hold || 0;
    const lx = C.lanes[nearLane(C.lanes, 0)];
    for (const p of s.players) { Object.assign(p, { lx, hy: 0, vx: 0, vy: 0, dodge: 0 }); delete p.fist; runPlace(p); }
    if (hold && C.landslide) s.events.push({ t: 'landslide' }); // P4's end: the flanks fall in, two lanes left
  }
  const wallUp = (R, i) => R.walls.some(w => w.lane === i && w.z <= 0); // a wall-off KITE has reached
  function runMove(s, p, inp) {
    const C = RC(s), R = s.run, L = C.lanes, h = laneHalf(C);
    const leaning = R.lean && R.lean.st === 'live';
    if (inp.left) p.lx -= RUN.move; else if (inp.right) p.lx += RUN.move;
    else if (!leaning) { const n = L[nearLane(L, p.lx, i => !wallUp(R, i))]; p.lx += Math.max(-RUN.move / 2, Math.min(RUN.move / 2, n - p.lx)); }
    if (leaning) p.lx += R.lean.side * C.lean.drift; // the road tilts: he slides to the low side (no lane snap holds him)
    p.lx = Math.max(-1, Math.min(1, p.lx));
    for (let i = 0; i < L.length; i++) if (wallUp(R, i) && Math.abs(p.lx - L[i]) < h) p.lx = p.lx < L[i] ? L[i] - h : L[i] + h; // a wall-off: he can't go in
    if (inp.jump && !p.prevJump && p.hy === 0) { p.vy = -RUN.jump; s.events.push({ t: 'jump', x: p.x + p.w / 2, y: p.y + p.h }); }
    else if (!inp.jump && p.vy < -RUN.cut) p.vy = -RUN.cut; // let go while rising: a shorter hop
    p.prevJump = !!inp.jump;
    if (p.hy > 0 || p.vy < 0) { p.hy -= p.vy; p.vy += G; if (p.hy <= 0) { p.hy = 0; p.vy = 0; } }
    p.ground = p.hy === 0; runPlace(p);
  }
  function runObj(kind, a, b) { // an obstacle row item: [kind, lane, second lane]
    const L = RUN.lanes, tall = kind !== 'body' && kind !== 'log';
    if (kind === 'wall') return { kind, tall, x: (L[a] + L[b]) / 2, w: RUN.ow + 0.33 };
    if (kind === 'log') return { kind, tall, x: 0, w: 1.05 };
    return { kind, tall, x: L[a], w: RUN.ow, vx: kind === 'slider' ? (a === 0 ? 1 : -1) * RUN.slide : 0 };
  }
  const runMeets = (o, q) => Math.abs(o.x - q.lx) < o.w + RUN.kw && (o.tall || q.hy < RUN.low); // an obstacle in KITE's way
  const runFold = u => { const m = (((u + 1) % 4) + 4) % 4; return m <= 2 ? m - 1 : 3 - m; }; // a straight path, folded between the walls at ±1
  function runIn(R, from, zs, sp, x0, q, C) { // a ball coming at KITE: from a skull's throw or hit-back (x0 = the wall), or a smack
    C = C || RUN; const L = C.lanes, F = R.fl && R.fl.st ? L[R.fl.lane] : null, wall = i => R.walls.some(w => w.lane === i);
    const near = i => !wall(i) && (F === null || (L[i] !== F && !(q && (L[i] - F) * (q.lx - F) < 0))); // never a walled-off or flashing lane, nor one across the flash from KITE
    const open = L.some((l, i) => near(i)) ? near : i => !wall(i);
    let li = sp >= C.aim && q ? nearLane(L, q.lx, open) : C.throws[R.k++ % C.throws.length] % L.length;
    if (!open(li)) li = nearLane(L, L[li], open);
    const v = sp * C.zk, b = { from, sx: x0, x: x0, lane: L[li], zs, z: zs, t: 0, T: Math.max(1, (zs - C.hitZ) / v), v, sp, back: false };
    if (C.tricks && Math.abs(x0) >= C.wall - 0.01) { // a skull's ball: its trick, by the list
      const tr = C.tricks[R.ti++ % C.tricks.length];
      if (tr && from < 0 && R.fresh) b.mag = true; // the ram: heavy, magenta
      else if (tr && from > 0) { const lj = li === 0 ? 1 : li === L.length - 1 ? li - 1 : (R.ti % 2 ? li - 1 : li + 1); if (open(lj)) b.curve = L[lj]; } // the ox: it curves one lane over
    }
    return b;
  }
  function runSmack(R, b, side, nb) { // the other skull smacks the return at KITE: off the walls nb times, into the next lane
    const x0 = Math.max(-0.8, Math.min(0.8, b.x)), dir = -side, odd = (a, c) => { let n = 0; for (let w = -15; w <= 15; w += 2) if (w > Math.min(a, c) && w < Math.max(a, c)) n++; return n; };
    const nbl = runIn(R, side, b.z, b.sp + RUN.step, x0, null);
    let uf = null; for (let m = -4; m <= 4; m++) for (const u of [nbl.lane + 4 * m, 2 - nbl.lane + 4 * m]) if (Math.sign(u - x0) === dir && odd(x0, u) === nb && (uf === null || Math.abs(u - x0) < Math.abs(uf - x0))) uf = u;
    return { ...nbl, uf, blind: true };
  }
  function runCrush(s, R, P) { // a miss after 3 returns: the road turns deadly but for the pads
    const C = RUN.crush, sp = RUN.speed, pads = [], L = (P || RUN).lanes, lane = l => { const i = l % L.length; return R.walls.some(w => w.lane === i) ? L[nearLane(L, L[i], j => !R.walls.some(w => w.lane === j))] : L[i]; }; // never a pad in a walled-off lane
    let near = sp * C.warn - sp, D = sp * C.first; pads.push({ z: near, d: D, x: 0, w: 1.05 });
    const next = (g, d, x, w) => { near += D + sp * g; D = d; pads.push({ z: near, d, x, w }); };
    C.lanes.forEach((l, i) => next(C.gaps[i], sp * C.pad, lane(l), C.w));
    next(C.gaps[C.lanes.length], sp * C.last, 0, 1.05);
    R.crush = { t: 0, pads }; R.balls = []; R.objs = []; R.crushes++;
    s.events.push({ t: 'crush' });
  }
  const runOnPad = (R, q) => R.crush.pads.some(g => g.z - RUN.speed / 2 <= 0 && g.z + g.d + RUN.speed / 2 >= 0 && Math.abs(g.x - q.lx) < g.w + RUN.kw);
  // when each live gold threat reaches the hit line (ticks from now) and in which lane; a ball going back is assumed hit
  // back (unless it is past the skull's limit or nothing comes back), and a braced kick is on its way
  function runArrivals(R, C) {
    const out = [];
    for (const b of R.balls) {
      if (b.done) continue;
      if (!b.back) { if (b.z > C.hitZ) out.push({ dt: Math.ceil((b.z - C.hitZ) / b.v) + Math.max(0, -b.t), lane: b.curve ?? b.lane, mag: !!b.mag }); }
      else if (!C.beat && b.sp + C.step <= C.limit) out.push({ dt: (b.tb - b.t) + Math.ceil((C.skullZ - C.hitZ) / ((b.sp + C.step) * C.zk)), lane: null });
    }
    for (const r of R.rolls) if (!r.back && r.t < r.T) out.push({ dt: r.T - r.t, lane: r.lane });
    if (R.fk && R.fk.st === 'tell') out.push({ dt: R.fk.t + C.flank.roll, lane: R.fk.lane });
    if (C.flank || C.multi) for (const o of R.objs) if (o.tall && o.kind !== 'block' && o.z > 0) out.push({ dt: Math.ceil(o.z / RUN.speed), lane: o.x, mag: true }); // a tall obstacle reaching KITE: nothing else to answer then (P4, P5: the rally never pauses)
    return out;
  }
  const runClear = (R, C, dt, lane) => runArrivals(R, C).every(a => Math.abs(a.dt - dt) > C.sep || (a.dt === dt && a.lane === lane && !a.mag)); // a magenta ball pairs with nothing
  function runReturn(s, R, C, boss) { // a return of KITE's (user, 2026-12-08): a step of the road; `road` of them end the phase
    if (!boss || boss.hp <= 0 || boss.state === 'trans') return;
    R.points++; runScore(s, R, C, boss, R.points >= C.road ? boss.hp : boss.max / C.road, 0, { t: 'rstep', n: R.points });
  }
  function runScore(s, R, C, boss, dmg, post, ev) { // a hit on the boss from the run: a step of the road
    if (!boss || boss.hp <= 0 || boss.state === 'trans') return;
    damageBoss(s, boss, Math.min(dmg, boss.hp), 'flat');
    if (post && boss.hp > 0 && s.run === R) addPosture(s, boss, post);
    if (ev) s.events.push(ev);
  }
  function fireRun(s, p, inp, g, wp, idx) { // guns and the Fist, up the road
    const R = s.run, to = Math.cos(p.aim) < 0 ? -1 : 1;
    if (g.ammo === 0) { p.cur = 0; s.events.push({ t: 'empty', p: idx }); return; }
    if (wp.fist) {
      if (p.fist) return;
      const L = RC(s).lanes, ax = Math.max(-1, Math.min(1, inp.aimX ?? (p.lx + to * 0.66))), lane = L[nearLane(L, ax)]; // up the lane nearest the aim, to full reach (user, 2026-12-08: depth is hard to judge, so the lane is what counts)
      p.fist = { run: true, st: 'zone', x: p.lx, z: RC(s).hitZ, lane, t: wp.window, to: Math.sign(ax - p.lx) || to };
      s.events.push({ t: 'fistzone', run: true, x: lane, z: RC(s).hitZ });
    } else if (!wp.melee && !wp.charge) R.shots.push({ x: p.lx, z: 0, x0: p.lx, to, dmg: wp.dmg * (wp.pellets || 1) });
    else return;
    s.events.push({ t: 'shot', gun: g.id, x: p.x + p.w / 2, y: p.y + SHOULDER, a: p.aim, run: true });
    if (g.ammo > 0) g.ammo--;
    p.cd = wp.rate;
  }
  function sendRoll(s, R, C, r, to) { // a flank boulder (or a knocked block) flies cyan up the road to the skull on `to`
    Object.assign(r, { back: true, to, t: 0, x0: r.x, z0: Math.max(0, r.z), tb: Math.max(1, Math.ceil((C.skullZ - Math.max(0, r.z)) / C.flank.fly)) });
    R.hot = C.hot;
    const o = R.rolls.find(q => q !== r && !q.back && Math.sign(q.x) === to && q.t < q.T); // a rolling boulder on that side: smashed on the way
    if (o) { o.done = true; r.smash = true; s.events.push({ t: 'rsmash', x: o.x, z: o.z }); }
  }
  // The Fist in the run (user, 2026-12-08: depth is hard to judge, so the lane and the timing count, not the depth): it
  // punches into the lane nearest the aim at the hit line, open `window` ticks: a ball or a flank boulder that reaches the
  // hit line in that lane meanwhile is sent back, as by a parry (the rings time it). Caught nothing: it flies on up the
  // lane to `reach`, and the first stopped block or wall-off it gets to is knocked loose.
  function stepRunFist(s, p, R, C) {
    const F = p.fist, wp = WEAPONS.fist, zw = wp.zone / 2, lh = laneHalf(C), inLane = (x, w) => Math.abs(x - F.lane) < (w || 0) + lh;
    if (F.st === 'zone') {
      F.x += Math.max(-0.15, Math.min(0.15, F.lane - F.x));
      const atLine = z => z <= C.hitZ + zw && z > -RUN.depth;
      for (const b of R.balls) if (!b.back && !b.mag && !b.done && inLane(b.x) && atLine(b.z)) { // a ball: sent back as by a parry
        R.returns++; b.sp += C.step; R.hot = C.hot; delete b.curve; delete b.bend; F.hit = true;
        Object.assign(b, { back: true, t: 0, z0: Math.max(0, b.z), x0: b.x, to: F.to, blind: false, tb: Math.max(1, Math.ceil((C.skullZ - Math.max(0, b.z)) / (b.sp * C.zk))) });
        b.n = (b.n || 0) + 1; s.events.push({ t: 'parry', x: p.x + p.w / 2, y: p.y + p.h / 2, run: true, fist: true, sp: b.sp });
        runReturn(s, R, C, s.enemies.find(e => e.type === 'boss')); if (s.run !== R) return;
      }
      if (C.flank) for (const r of R.rolls) if (!r.back && !r.done && inLane(r.x) && atLine(r.z)) { F.hit = true; sendRoll(s, R, C, r, F.to); s.events.push({ t: 'parry', x: p.x + p.w / 2, y: p.y + p.h / 2, run: true, fist: true }); }
      if (--F.t > 0) return;
      if (F.hit) { delete p.fist; return; }
      F.st = 'fly'; F.x = F.lane; return;
    }
    F.z = Math.min(wp.reach, F.z + wp.speed);
    let hit = false;
    if (C.flank) {
      for (const o of R.objs) if (!hit && o.kind === 'block' && inLane(o.x, o.w) && o.z > 0 && o.z <= F.z + zw) { // knocked loose: it rolls up the road into the skull
        o.gone = hit = true; const li = C.lanes.indexOf(o.lane); if (li >= 0 && R.stops[li] > 0) R.stops[li]--;
        const r = { lane: o.lane, x: o.x, z: o.z, t: 0, T: 0, knock: true }; R.rolls.push(r); sendRoll(s, R, C, r, F.to);
        s.events.push({ t: 'knock', run: true, x: o.x, z: o.z });
      }
      R.objs = R.objs.filter(o => !o.gone);
      for (const w of R.walls) if (!hit && !w.gone && w.z > 0 && F.z >= w.z - zw && Math.abs(C.lanes[w.lane] - F.lane) < lh) { // a punch on a wall-off: its front boulder rolls up into the skull, the lane opens
        w.gone = hit = true; R.stops[w.lane] = 0; const r = { lane: C.lanes[w.lane], x: C.lanes[w.lane], z: Math.max(1, w.z), t: 0, T: 0, knock: true }; R.rolls.push(r); sendRoll(s, R, C, r, F.to);
        s.events.push({ t: 'unwall', lane: w.lane, fist: true });
      }
      R.walls = R.walls.filter(w => !w.gone);
    }
    if (hit || F.z >= wp.reach) delete p.fist;
  }
  function stepRun(s) {
    const R = s.run, C = RC(s), d = RUN.depth / 2, L = C.lanes, boss = s.enemies.find(e => e.type === 'boss'), q0 = s.players[0];
    if (!boss) return; // won
    if (R.hold > 0) { R.hold--; return; } // the camera move into the run: nothing comes yet
    if (R.hot > 0) R.hot--;
    if (boss && boss.state === 'stagger') { if (!R.stg) { R.stg = true; if (R.walls.length) { R.walls = []; R.stops = R.stops.map(() => 0); s.events.push({ t: 'unwall' }); } } } // a stagger clears every wall-off
    else R.stg = false;
    for (const q of s.players) if (q.fist && q.fist.run) stepRunFist(s, q, R, C);
    if (s.run !== R) return; // the Fist's return finished the road
    for (const sh of R.shots) { // gunfire up the road
      sh.z += 40; sh.x = sh.x0 + (sh.to * C.wall - sh.x0) * Math.min(1, sh.z / C.skullZ);
      if (sh.z < C.skullZ) continue;
      sh.done = true;
      if (R.hot > 0 && boss) runScore(s, R, C, boss, sh.dmg * (phaseOf(boss).gunMul ?? 0.3), 0, { t: 'rgun', side: sh.to });
      else s.events.push({ t: 'clink', run: true, side: sh.to });
      if (s.run !== R) return; // the phase broke
    }
    R.shots = R.shots.filter(sh => !sh.done);
    if (R.crush) {
      const K = R.crush, last = K.pads[K.pads.length - 1]; K.t++;
      for (const g of K.pads) g.z -= RUN.speed;
      if (last.z <= 0) { R.crush = null; R.next = RUN.gap; if (C.obst.length) R.ot = C.obst[R.oi % C.obst.length][0]; s.events.push({ t: 'crushend' }); return; } // on the last pad: through
      if (K.t > RUN.crush.warn) for (const q of s.players) if (q.hy === 0 && !runOnPad(R, q)) hit(s, q, 'crush');
      return;
    }
    if (C.obst.length && --R.ot <= 0) { // the next scripted row of obstacles
      const row = C.obst[R.oi++ % C.obst.length];
      const items = row[1].map(it => runObj(...it)), L = C.lanes, free = () => L.some((l, i) => !R.walls.some(w => w.lane === i) && !items.some(o => o.tall && Math.abs(o.x - l) < o.w + RUN.kw));
      for (const o of items) if (o.tall && (!free() || (o.kind === 'slider' && R.walls.length))) { // a slider sweeps every lane: none while a lane is walled off
        o.tall = false; o.kind = 'body'; o.w = RUN.ow; o.vx = 0; if (o.x !== L[0] && o.x !== L[1] && o.x !== L[2]) o.x = L[nearLane(L, o.x)]; } // never the last way (walled lanes count)
      for (const o of items) R.objs.push({ z: RUN.objZ, ...o });
      R.ot = C.obst[R.oi % C.obst.length][0];
    }
    for (const o of R.objs) {
      const z0 = o.z; o.z -= RUN.speed;
      if (o.vx) { o.x += o.vx; if (Math.abs(o.x) > RUN.lanes[2]) { o.x = Math.sign(o.x) * RUN.lanes[2]; o.vx = -o.vx; } } // the slider sweeps lane to lane
      for (const q of s.players) if (o.z < d && z0 > -d && runMeets(o, q)) hit(s, q, o.kind === 'block' ? 'block' : o.tall ? 'rock' : 'dead');
      if (s.run !== R) return; // a hit restarted the run
    }
    R.objs = R.objs.filter(o => o.z > -60);
    for (const w of R.walls) { // a wall-off's front: whoever stands in its lane meets it
      const z0 = w.z; w.z = Math.max(-100, w.z - RUN.speed);
      if (z0 > 0 && w.z <= 0) for (const q of s.players) if (Math.abs(q.lx - L[w.lane]) < laneHalf(C)) hit(s, q, 'wall');
      if (s.run !== R) return;
    }
    if (R.lean) { // the lean: a skull braces, then the road tilts its way
      const E = R.lean, K = C.lean;
      if (--E.t <= 0) {
        if (!E.st) { E.st = 'tell'; E.side = K.sides[E.i++ % K.sides.length]; E.t = K.tell; s.events.push({ t: 'brace', side: E.side }); }
        else if (E.st === 'tell') { E.st = 'live'; E.t = K.live; s.events.push({ t: 'lean', side: E.side }); }
        else { E.st = null; E.t = K.every; s.events.push({ t: 'lean', side: 0 }); }
      }
    }
    if (R.fl) { // the lane flash
      const E = R.fl, K = C.flash;
      if (--E.t <= 0) {
        if (!E.st) { const li = K.lanes[E.i++ % K.lanes.length] % L.length, open = L.filter((l, i) => !R.walls.some(w => w.lane === i));
          if (open.length === 1 && open[0] === L[li]) E.t = K.gaps[(E.i - 1) % K.gaps.length]; // never the last open lane: this one is skipped
          else if (runArrivals(R, C).some(a => a.lane !== null && (a.lane === L[li] || (q0 && (a.lane - L[li]) * (q0.lx - L[li]) < 0)) && a.dt <= K.tell + K.live + C.sep + 2 * RUN.depth * 2) || R.objs.some(o => o.tall && o.z > 0 && o.z / RUN.speed <= K.tell + K.live + C.sep + 2 * RUN.depth * 2)) { E.i--; E.t = 6; } // nor while a tall obstacle reaches KITE then, or soon after (time to step two lanes out of its way) // a ball due in that lane, or across it from KITE, while it would be live: it waits
          else { E.st = 'tell'; E.lane = li; E.t = K.tell; s.events.push({ t: 'flash', lane: E.lane }); } }
        else if (E.st === 'tell') { E.st = 'live'; E.t = K.live; }
        else { E.st = null; E.t = K.gaps[(E.i - 1) % K.gaps.length]; }
      }
      if (E.st === 'live') for (const q of s.players) if (Math.abs(q.lx - L[E.lane]) < RUN.ow + RUN.kw) hit(s, q, 'flash');
      if (s.run !== R) return;
    }
    if (R.fk) { // the flank kicks
      const E = R.fk, K = C.flank;
      if (!E.st) {
        if (--E.t <= 0) {
          const li = K.lanes[E.i % K.lanes.length] % L.length, lane = R.walls.some(w => w.lane === li) ? L[nearLane(L, L[li], i => !R.walls.some(w => w.lane === i))] : L[li];
          const Fl = R.fl && R.fl.st ? L[R.fl.lane] : null, cross = Fl !== null && q0 && (lane === Fl || (lane - Fl) * (q0.lx - Fl) < 0); // never into a flashing lane, nor across one from KITE: it waits
          if (!cross && R.rolls.filter(r => !r.back).length < K.max && runClear(R, C, K.tell + K.roll, lane)) {
            const sd = q0 && Math.abs(q0.lx) > 0.05 ? Math.sign(q0.lx) : -E.last; // the side KITE stands toward kicks
            Object.assign(E, { st: 'tell', t: K.tell, side: sd, last: sd, lane }); E.i++;
            s.events.push({ t: 'brace', kick: true, side: sd, lane });
          } else E.t = 1; // it waits its turn
        }
      } else if (--E.t <= 0) {
        const x0 = E.side * 1.15;
        R.rolls.push({ side: E.side, lane: E.lane, x0, z0: C.hitZ + K.vz * K.roll, x: x0, z: C.hitZ + K.vz * K.roll, t: 0, T: K.roll });
        E.st = null; E.t = K.gaps[(E.i - 1) % K.gaps.length]; s.events.push({ t: 'kick', side: E.side, lane: E.lane });
      }
    }
    for (const r of R.rolls) { // flank boulders: rolling in, or flying back
      if (r.done) continue;
      if (r.back) {
        r.t++; const u = Math.min(1, r.t / r.tb); r.z = r.z0 + (C.skullZ - r.z0) * u; r.x = r.x0 + (r.to * C.wall - r.x0) * u;
        if (u >= 1) { r.done = true; runScore(s, R, C, boss, r.smash ? C.flank.smash : C.flank.ret, r.smash ? 30 : 20, { t: r.smash ? 'rsmashhit' : 'rhitskull', side: r.to }); if (s.run !== R) return; }
        continue;
      }
      const z0 = r.z; r.t++; const u = r.t / r.T; r.z = r.z0 + (C.hitZ - r.z0) * u; r.x = r.x0 + (r.lane - r.x0) * u; // a straight slant, on past the hit line
      for (const q of s.players) {
        if (Math.abs(q.lx - r.x) < RUN.reach && q.parry > 0 && r.z <= C.hitZ && z0 > -d) { sendRoll(s, R, C, r, Math.cos(q.aim) < 0 ? -1 : 1); q.parryCd = 0; s.events.push({ t: 'parry', x: q.x + q.w / 2, y: q.y + q.h / 2, run: true, roll: true }); break; }
        if (z0 > 0 && r.z <= 0 && Math.abs(q.lx - r.x) < RUN.ow + RUN.kw && q.hy < RUN.low) hit(s, q, 'roll');
      }
      if (s.run !== R) return;
      if (!r.back && r.z < -40) { // missed: it rolls on and stops in its lane ahead
        r.done = true; let li = L.indexOf(r.lane);
        if (R.lean && R.lean.st === 'live') { const lj = li + R.lean.side; if (lj >= 0 && lj < L.length && !R.walls.some(w => w.lane === lj)) li = lj; } // the low side gathers them
        const K = C.flank, wallNow = R.stops[li] + 1 >= K.wall;
        if (R.walls.some(w => w.lane === li) || (wallNow && R.walls.length >= K.walled)) { s.events.push({ t: 'rbreak', lane: li }); continue; } // never the last way: it breaks
        R.stops[li]++;
        if (wallNow) { R.walls.push({ lane: li, z: K.stopZ }); s.events.push({ t: 'walloff', lane: li }); }
        else { R.objs.push({ kind: 'block', tall: true, lane: L[li], x: L[li], w: RUN.ow, z: K.stopZ }); s.events.push({ t: 'rstop', lane: li }); }
      }
    }
    R.rolls = R.rolls.filter(r => !r.done);
    if (R.bt) { // P5: the beat
      const E = R.bt, K = C.beat;
      if (--E.t <= 0) {
        const [li, n] = K.list[E.i++ % K.list.length], sp = K.sp[0] + (K.sp[1] - K.sp[0]) * Math.min(1, R.points / C.road), zs = C.hitZ + K.travel * sp * C.zk;
        E.t = K.every;
        for (let j = 0; j < n; j++) { const from = n === 2 ? (j ? 1 : -1) : q0 && q0.lx < 0 ? -1 : 1; // a single ball: the skull on the side KITE stands toward (user)
          R.balls.push({ from, sx: from * C.wall, x: from * C.wall, lane: L[li], zs, z: zs, t: 0, T: K.travel, v: sp * C.zk, sp, back: false }); }
        if (n) s.events.push({ t: 'rthrow', from: n === 2 ? 0 : q0 && q0.lx < 0 ? -1 : 1, lane: L[li], sp, beat: n });
      }
    } else if ((C.multi ? R.balls.length < C.multi.n[R.points * 2 >= C.road ? 1 : 0] : !R.balls.length) && --R.next <= 0) { // a fresh rally: the skull whose turn it is throws (P5: while fewer than `multi.n` are in play)
      R.fresh = true; const k = R.k, ti = R.ti, b = runIn(R, R.side, C.skullZ, C.kmh, R.side * C.wall, q0, C); R.fresh = false;
      if ((C.flank || C.multi) && !runClear(R, C, Math.ceil(b.T), b.curve ?? b.lane)) { R.k = k; R.ti = ti; R.next = 1; } // it waits its turn
      else { if (C.multi) R.next = C.multi.gap; R.side = -R.side; R.rally++; R.first = true; R.balls.push(b); s.events.push({ t: 'rthrow', from: b.from, lane: b.lane, sp: b.sp, mag: !!b.mag, curve: b.curve !== undefined }); }
    }
    for (const b of R.balls) {
      if (b.back) { // sent back along the aim
        b.t++; const u = Math.min(1, b.t / b.tb); b.z = b.z0 + (C.skullZ - b.z0) * u; b.x = b.x0 + (b.to * C.wall - b.x0) * u;
        const S = C.smack, si = S.on.indexOf(R.points);
        if (si >= 0 && R.smk !== R.points && b.to < 0 && u >= S.at) { // the ox smacks it at KITE (only the ox plays tricks: a return to the ox goes through)
          R.smk = R.points; R.first = false; s.events.push({ t: 'rsmack', side: -b.to, x: b.x, z: b.z, sp: b.sp + C.step });
          const nb = runSmack(R, b, -b.to, S.bounces[si]); nb.n = b.n; for (const k of Object.keys(b)) delete b[k]; Object.assign(b, nb);
          continue;
        }
        if (u >= 1) {
          R.first = false;
          if (C.beat || b.sp > C.limit) { // too fast for the skull (P5: nothing comes back): a point, a step of the road
            b.done = true; R.points++; s.events.push({ t: 'rscore', side: b.to, sp: b.sp });
            runScore(s, R, C, boss, R.points >= C.road ? (boss ? boss.hp : 0) : (boss ? boss.max : 0) / C.road, 20);
            if (s.run !== R) return;
          } else { // the skull hits it straight back
            s.events.push({ t: 'rhit', side: b.to, sp: b.sp + C.step });
            const nb = runIn(R, b.to, C.skullZ, b.sp + C.step, b.to * C.wall, q0, C); nb.n = b.n;
            for (const k of Object.keys(b)) delete b[k]; Object.assign(b, nb); R.side = -nb.from;
            if (C.flank || C.multi) { b.done = true; let w = 0; while (w < 300 && !runClear(R, C, Math.ceil(b.T) + w, b.curve ?? b.lane)) w++; b.done = false; b.t = -w; if (w >= 300) s.events.push({ t: 'rholdcap' }); } // the skull holds it until the hit line is clear
          }
        }
        continue;
      }
      const z0 = b.z; b.t++; const tt = Math.max(0, b.t), u = Math.min(1, tt / b.T); b.z = b.zs - b.v * tt;
      if (b.curve !== undefined && u >= 0.5 && b.bend === undefined) { b.bend = b.x; b.lane = b.curve; s.events.push({ t: 'rcurve', lane: b.lane }); }
      b.x = b.blind ? runFold(b.sx + (b.uf - b.sx) * u) : b.bend !== undefined ? b.bend + (b.lane - b.bend) * (u - 0.5) / 0.5 : b.sx + (b.lane - b.sx) * u;
      for (const q of s.players) {
        if (b.back) break;
        const near = Math.abs(q.lx - b.x) < RUN.reach;
        if (near && !b.mag && q.parry > 0 && b.z <= C.hitZ && z0 > -d) { // inside the hit zone this tick (swept: a fast ball crosses it in one)
          R.returns++; b.sp += C.step; b.zs = 0; R.hot = C.hot; delete b.curve; delete b.bend;
          Object.assign(b, { back: true, t: 0, z0: Math.max(0, b.z), x0: b.x, to: Math.cos(q.aim) < 0 ? -1 : 1, blind: false, tb: Math.max(1, Math.ceil((C.skullZ - Math.max(0, b.z)) / (b.sp * C.zk))) });
          q.parryCd = 0; b.n = (b.n || 0) + 1; s.events.push({ t: 'parry', x: q.x + q.w / 2, y: q.y + q.h / 2, run: true, sp: b.sp });
          runReturn(s, R, C, boss); if (s.run !== R) return;
        } else if (z0 > 0 && b.z <= 0) { // it reached KITE unanswered
          if (C.crush && (b.n || 0) >= C.crush.after && !b.mag) { runCrush(s, R, C); return; } // a miss after 3 returns: the platforms (user)
          if (b.mag ? Math.abs(q.lx - b.x) < RUN.ow + RUN.kw : near) hit(s, q, b.mag ? 'heavy' : 'boulder');
        }
      }
      if (s.run !== R) return;
      if (!b.back && b.z < -60) b.done = true;
    }
    if (R.balls.some(b => b.done)) { R.balls = R.balls.filter(b => !b.done); if (!C.multi) R.next = RUN.gap; else R.next = Math.max(R.next, C.multi.gap); }
    if (boss) R.road = C.road * (1 - boss.hp / boss.max);
  }

  function devJump(s, d) { // d: a stage, optionally ':dead' (no spare lives: the next hit ends the run)
    const [dev, opt] = d.split(':'); s.devBoss = true; s.enemies = [];
    if (opt === 'dead') s.lives = 0;
    const w = /^w(\d)$/.exec(dev);
    if (w) { s.wave = Math.min(+w[1], CH(s).waves.length) - 1; s.phase = 'break'; s.timer = 1; return; }
    const b = spawnBoss(s), C = CFG(b), last = C.phases.length - 1;
    const ph = dev === 'run' ? Math.max(0, C.phases.findIndex(q => q.view === 'run')) : dev === 'angled' ? 2 : dev === 'ashen' || dev === 'secret2' || dev === 'end' || dev === 'fin' ? last : /^p(\d)$/.test(dev) ? Math.min(+dev.slice(1) - 1, last) : 0;
    if (ph) {
      Object.assign(b, { ph, max: b.hp = C.phases[ph].hp || C.hp });
      if (s.wires && C.phases[ph].view === 'angled') for (const n of Object.keys(CH(s).wires)) formWire(s, n, true);
      if (s.wires) setClock(s, C.phases[ph].wires);
      setView(s, C.phases[ph].view || 'side');
      if (b.def === 'vise' && s.view === 'side') viseStart(s, true);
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
    if (ctl.dev && !s.devBoss && s.phase !== 'boss') { devJump(s, ctl.dev); if (ctl.devGuns && s.phase === 'boss') for (const p of s.players) { p.guns = chapterGuns(s.ch); const fi = p.guns.findIndex(g => g.id === 'fist'); p.cur = fi >= 0 ? fi : p.guns.length - 1; } } // in hand: the Fist where the chapter has it; the shell's dev jumps: every gun the chapter drops (user: to test the Fist)
    s.players.forEach((p, i) => stepPlayer(s, p, inputs[i] || {}, i));
    if (s.view === 'run') stepRun(s);
    if (s.spokeDrop) dropSpokes(s);
    stepDirector(s, ctl);
    stepWires(s);
    if (s.crush) stepCrush(s);
    for (const e of s.enemies) stepEnemy(s, e);
    if (s.blades) stepBlades(s);
    if (s.bolas) stepBolas(s);
    if (s.vise && s.view === 'side') viseClamp(s);
    if (s.boulders && s.view === 'side') stepBoulders(s);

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
      if (b.grav) b.vy += b.grav; // a lobbed stone
      b.x += b.vx; b.y += b.vy; b.life--;
      if (CH(s).hall && !s.vise && s.view === 'side') hallBullet(s, b);
      if (b.seed && --b.seed === 0) { // a seed bursts into leaves: gold, parry one back (user 2026-11-29: only once they are leaves)
        b.life = 0; const a0 = Math.atan2(b.vy, b.vx);
        for (let i = 0; i < BLOOM.leaves; i++) { const a = a0 + (i / (BLOOM.leaves - 1) - 0.5) * BLOOM.fan, ux = Math.cos(a), uy = Math.sin(a);
          s.bullets.push({ x: b.x, y: b.y, vx: ux * BLOOM.leafSpeed, vy: uy * BLOOM.leafSpeed, ux, uy, sp: BLOOM.leafSpeed, sway: BLOOM.sway, ph: i * 1.3, age: 0, leaf: true, refl: true,
            dmg: 0, team: 'e', life: BLOOM.leafLife, src: b.src }); }
        continue;
      }
      const angled = s.view === 'angled'; // on the page: round hits at the feet, and no floor
      const B = angled ? PB(s) : null;
      if (angled ? b.x < B.x0 - 20 || b.x > B.x1 + 20 || b.y < B.y0 - 20 || b.y > B.y1 + 20 : b.x < -20 || b.x > WD(s) + 20 || b.y < -40 || (b.y > FLOOR_Y && !(b.home > 0))) b.life = 0;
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
          else if (e.type === 'slab' && (b.x - b.vx - e.x - e.w / 2) * e.face > 0) s.events.push({ t: 'clink', x: b.x, y: b.y }); // the Slab's armoured front
          else { e.hp -= b.ret && e.type === 'pitcher' ? e.max / PITCHER.returns + 0.01 : b.dmg; e.vx += Math.sign(b.vx) * 1.5; s.events.push({ t: 'hit', ...center(e), kind: e.type }); }
          b.life = 0;
        }
      } else {
        for (const p of s.players) if (b.life > 0 && b.refl && p.parry > 0 && (angled ? away(b, p) <= 24 : overlap(pt, { x: p.x - 16, y: p.y - 16, w: p.w + 32, h: p.h + 32 }))) {
          const a = p.aim; // the aimed parry (game-wide, ch3/build-ch3.md M3): it flies along KITE's aim, not back at its source
          Object.assign(b, { team: 'p', ctr: true, refl: false, home: 0, sway: 0, dmg: 30, vx: Math.cos(a) * 13, vy: Math.sin(a) * 13, life: 90, ...RETURN });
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
      k.vx *= k.ground ? 0.8 : 1; if (s.view !== 'angled') moveBody(k, false, plats(s), WD(s)); k.timer--;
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
      if (e.spit) viseDrain(s, e);
      dropLoot(s, e);
      s.events.push({ t: 'die', kind: e.type, id: e.id, ...center(e) });
    }
    s.enemies = s.enemies.filter(e => e.hp > 0);

    for (const k of s.pickups) {
      k.vx = 0; if (s.view !== 'angled') { moveBody(k, false, plats(s), WD(s)); hallClamp(s, k); } k.life--;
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

  const KB = { SHOULDER, BARREL, GUNNER, LASER, W, H, FLOOR_Y, PLATFORMS, CHAPTERS, WEAPONS, ENEMIES, WAVES, ARENA, DUEL, DUELISTS, BOSSES, GUIDE, BEAM, ICE, MARK, MARKER, markLive, RUN, runCfg: RC, runObj, PADMA, VISE, PITCHER, SLAB, ROLLER, roomOf, platsOf: plats, topAt, pileBox, knockLoose, SLINGER, LURE, CRESCENT, HOVER, PARRY, DODGE, PLANE, WIRE, NEAR, LIVES, GRAB, RUSH, BOLAS, BLOOM, walkways, ringSegs, rushPath, segBox, onWalk, init, step, rand, spawnBoss, phaseOf };
  if (typeof module !== 'undefined') module.exports = KB; else root.KB = KB;
})(this);
