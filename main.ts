// A Rubik's cube solver for rubiks-cube-solver-01: reads every instance under /input/<id>/cube.txt and writes its
// solution as /output/<id>/solution.txt. The solver is a two-phase search (twophase.mjs) on the kit's cubie model
// (cube.mjs).
//
// Every cube is answered. The search runs in rounds; each round walks a cube through a range of solution lengths, from
// short to long, and a length is searched with its own node budget, so a cube is never cut off by one long search. The
// search stops on its node count alone (never on the clock), so two runs write the same bytes. A cube's answer is
// written as soon as a round finds it, and a later round never lengthens it.
//
// MAKEFUN_INPUT_DIR and MAKEFUN_OUTPUT_DIR override /input and /output, as the kit's starter does.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromFacelets } from './cube.mjs';
import { initTables, moveString, solve } from './twophase.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Rounds: the range of lengths each tries, the nodes each length may spend (per cube), and any length it skips.
const ROUNDS = [
  { from: 14, to: 20, nodes: 3_000_000 },
  { from: 14, to: 21, nodes: 6_000_000, skip: [20] },
  { from: 14, to: 22, nodes: 8_000_000, skip: [20] },
];

initTables();

const ids = readdirSync(I).sort();
const cubes = ids.map((id) => fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim()));
const answers = ids.map(() => null);

function write(i, moves) {
  mkdirSync(join(O, ids[i]), { recursive: true });
  writeFileSync(join(O, ids[i], 'solution.txt'), moves === null ? '\n' : moveString(moves) + '\n');
  process.stderr.write(`${ids[i]}: ${moves === null ? 'no solution' : moves.length + ' moves'}\n`);
}

cubes.forEach((cube, i) => {
  if (cube === null) {
    answers[i] = [];
    write(i, null);
  }
});

for (const round of ROUNDS) {
  for (let i = 0; i < cubes.length; i++) {
    if (cubes[i] === null || answers[i] !== null) continue;
    for (let len = round.from; len <= round.to; len++) {
      if (round.skip && round.skip.includes(len)) continue;
      const r = solve(cubes[i], { maxLength: len, nodes: round.nodes });
      if (r.moves !== null) {
        answers[i] = r.moves;
        write(i, r.moves);
        break;
      }
    }
  }
}

// A cube no round answered still gets an answer: a plain search of any length the two-phase search reaches.
cubes.forEach((cube, i) => {
  if (cube === null || answers[i] !== null) return;
  const r = solve(cube, { maxLength: 30, nodes: 10_000_000 });
  answers[i] = r.moves;
  write(i, r.moves);
});
