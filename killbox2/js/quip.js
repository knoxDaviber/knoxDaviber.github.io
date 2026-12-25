// The death lesson: one short line saying what went wrong, worked out from what was pressed and what hit.
// Render-only: it reads the inputs and the sim's events and never writes sim state. No DOM, so test_sim checks its
// timing against the real sim.
(function (root) {
  'use strict';
  const LATE = 20;   // ticks after a hit in which a press still counts as late; the line appears when this closes
  // a press longer than this before a hit was about something else. Parry's covers a whole gold wind-up (contact comes
  // up to ~60 ticks after the gold appears); dash and jump are movement too, so theirs are shorter.
  const RECENT = { parry: 90, dodge: 40, jump: 60 };
  const MOVES = ['parry', 'dodge', 'jump'];
  // what answers each cause, the intended answer first (a cause with no entry has only its plain line)
  const ANSWERS = { lunge: ['parry', 'dodge'], orb: ['parry', 'dodge'], ember: ['dodge'], nova: ['dodge'], laser: ['dodge'],
    sweep: ['jump', 'dodge'], floor: ['jump'], storm: ['jump'], shock: [], guideG: ['parry', 'dodge'], guideM: ['dodge'], mark: ['dodge'], crescent: ['jump', 'dodge'], rush: ['dodge'], bolas: ['dodge'], beam: ['dodge'],
    horn: ['parry', 'dodge'], stamp: ['jump'], boulder: ['parry', 'dodge'], roller: ['parry', 'jump'], crush: ['dodge'], roll: ['parry', 'jump'] }; // chapter 3 (roll: a flank boulder in the run)
  // nothing pressed explains it
  const PLAIN = { lunge: 'no parry', orb: 'no parry', ember: 'no dash', nova: 'no dash', laser: 'stood on the line',
    sweep: 'feet on the ground', floor: 'feet on the ground', storm: 'feet on the ground', shock: 'stayed up high', grunt: 'it touched you', spindle: 'it touched you', wire: 'touched a wire',
    guideG: 'no parry', guideM: 'stood on the line', mark: 'stood on a mark', crescent: 'feet on the ground', crescentHi: 'jumped into it', rush: 'stood on its path', bolas: 'caught in the cord', beam: 'stood in the beam',
    horn: 'no parry', stamp: 'feet on the ground', boulder: 'no parry', pile: 'touched the pile', roller: 'no parry', block: 'it touched you', crush: 'caught between the faces',
    roll: 'no parry', heavy: 'stood in its lane', flash: 'stood in the lane', wall: 'ran into the wall' }; // chapter 3 (the run: P4, P5)
  const ticks = n => n + (n === 1 ? ' tick' : ' ticks');

  // parry and dash each protect for `lasts` ticks, counted from the tick of the press
  function timed(KB, d, move) {
    const parry = move === 'parry', lasts = parry ? KB.PARRY.window : KB.DODGE.just;
    const mine = d.before.filter(q => q.move === move);
    if (mine.some(q => !q.taken && d.at - q.tick < lasts)) return parry ? 'locked out' : 'dash not ready'; // on time, but still cooling down
    const gaps = mine.filter(q => q.taken).map(q => d.at - q.tick - lasts + 1).filter(n => n > 0);
    const early = gaps.length ? Math.min(...gaps) : 0, late = d.late[move] || 0;
    if (early && (!late || early <= late)) return (parry ? '' : 'dashed ') + ticks(early) + ' early';
    return late ? (parry ? '' : 'dash ') + ticks(late) + ' late' : '';
  }
  function jumped(d) {
    if (d.late.jump) return 'jumped ' + ticks(d.late.jump) + ' late';
    const q = d.before.filter(q => q.move === 'jump').pop();
    return !q ? '' : d.at - q.tick <= 3 ? 'jumped late' : 'came down too soon';
  }
  function judge(KB, d) {
    const answers = ANSWERS[d.cause];
    if (!answers) return PLAIN[d.cause] || '';
    for (const move of answers) { const line = move === 'jump' ? jumped(d) : timed(KB, d, move); if (line) return line; }
    // magenta can't be parried: say so when that is what was tried
    if (!answers.includes('parry') && d.before.some(q => q.move === 'parry' && d.at - q.tick < LATE)) return "can't parry that";
    return PLAIN[d.cause];
  }

  // One per run. Call tick() every real tick (hit-stop included) and step() after every KB.step.
  function create(KB) {
    let presses = [], inSim = {}, inReal = {}, death = null;
    return {
      tick(held) { // the keys held now: a press shortly after a hit is a late one
        if (death && death.line === null) {
          death.since++;
          for (const move of MOVES) if (held[move] && !inReal[move] && !death.late[move]) death.late[move] = death.since;
          if (death.since >= LATE) death.line = judge(KB, death);
        }
        for (const move of MOVES) inReal[move] = !!held[move];
      },
      step(s, inp) { // the inputs the sim was just given
        for (const move of MOVES) { if (inp[move] && !inSim[move]) presses.push({ move, tick: s.tick, taken: false }); inSim[move] = !!inp[move]; }
        presses = presses.filter(q => s.tick - q.tick <= RECENT[q.move]);
        for (const e of s.events) {
          const taken = e.t === 'parrytry' ? 'parry' : e.t === 'dodge' ? 'dodge' : '';
          if (taken) for (const q of presses) if (q.move === taken && q.tick === s.tick) q.taken = true;
          if (e.t === 'parry') presses = presses.filter(q => q.move !== 'parry'); // spent on an attack it answered
          if (e.t === 'perfect') presses = presses.filter(q => q.move !== 'dodge');
          if (e.t === 'hurt') death = { cause: e.cause, at: s.tick, before: presses.slice(), late: {}, since: 0, line: null };
          if (e.t === 'lifelost') presses = [];
        }
      },
      line: () => (death && death.line) || ''
    };
  }

  const QUIP = { create, LATE };
  if (typeof module !== 'undefined') module.exports = QUIP; else root.QUIP = QUIP;
})(this);
