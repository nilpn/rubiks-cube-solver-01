// A Rubik's cube solver for rubiks-cube-solver-01: reads every instance under /input/<id>/cube.txt and writes its
// solution as /output/<id>/solution.txt. The solver is a two-phase search (twophase.mjs) on the kit's cubie model
// (cube.mjs). Every cube is answered by a solution of at most 22 moves: a solution of 20 or fewer, then one of 21, then
// one of 22 for a cube the two before left unanswered. Each pass has a finite node budget and the search stops on that
// count alone (never on the clock), so two runs write the same bytes. Each answer is written as soon as its cube is
// solved.
//
// MAKEFUN_INPUT_DIR and MAKEFUN_OUTPUT_DIR override /input and /output, as the kit's starter does.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromFacelets } from './cube.mjs';
import { initTables, moveString, solve } from './twophase.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Nodes per cube per pass (about 2M nodes a second on one core here). A pass stops at its first solution.
const PASSES = [
  { maxLength: 20, nodes: 2_000_000 },
  { maxLength: 21, nodes: 1_500_000 },
  { maxLength: 22, nodes: 2_000_000 },
];

initTables();

const ids = readdirSync(I).sort();
for (const id of ids) {
  const text = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const cube = fromFacelets(text);
  let moves = null;
  if (cube !== null) {
    for (const pass of PASSES) {
      const r = solve(cube, { maxLength: pass.maxLength, nodes: pass.nodes, first: true });
      if (r.moves !== null) {
        moves = r.moves;
        break;
      }
    }
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves === null ? '\n' : moveString(moves) + '\n');
  process.stderr.write(`${id}: ${moves === null ? 'no solution' : moves.length + ' moves'}\n`);
}
