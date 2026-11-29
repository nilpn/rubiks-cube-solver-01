// A Rubik's cube solver for rubiks-cube-solver-01: reads every instance under /input/<id>/cube.txt and writes its
// solution as /output/<id>/solution.txt. The solver is a two-phase search (twophase.mjs) over the kit's cubie model
// (cube.mjs).
//
// Two stages, per cube:
//   1. PASSES: a solution of 20 moves or fewer, then 21, then 22. Each pass has a FINITE node budget and asks for
//      the FIRST solution inside its length, so the program always terminates with an answer for every cube.
//   2. REFINE: with the cube already answered, spend `refineNodes` more on a search for something strictly shorter.
//      This is where the short answers come from: the first solution of a 20-move pass is often 19 or 18 moves.
//
// Every budget is counted in search nodes and never on the clock, so two runs write the same bytes.
//
// Each cube's answer is written the moment that cube is finished, so a slow cube can never erase the others.
//
// MAKEFUN_INPUT_DIR and MAKEFUN_OUTPUT_DIR override /input and /output, as the kit's starter does.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromFacelets } from './cube.mjs';
import { initTables, moveString, solveCube } from './twophase.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// maxLength is the most moves a pass accepts; nodes is its hard cap. `first: true` stops at the first solution found
// inside maxLength, which is what keeps each pass cheap.
const PASSES = [
  { maxLength: 20, nodes: 2_000_000 },
  { maxLength: 21, nodes: 1_500_000 },
  { maxLength: 22, nodes: 2_000_000 },
];

// Nodes spent, after a cube is answered, looking for a solution shorter than the one in hand.
const REFINE_NODES = 15_000_000;

initTables();

for (const id of readdirSync(I).sort()) {
  const cube = fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  let moves = null;

  if (cube !== null) {
    for (const pass of PASSES) {
      const r = solveCube(cube, { maxLength: pass.maxLength, nodes: pass.nodes, first: true });
      if (r.moves !== null) {
        moves = r.moves;
        break;
      }
    }
    // Already answered: try to beat it. `maxLength` one under the current answer, and `first: false` so the whole
    // budget goes on finding a shorter one rather than stopping at the first.
    if (moves !== null && moves.length > 2) {
      const shorter = solveCube(cube, { maxLength: moves.length - 1, nodes: REFINE_NODES, first: false });
      if (shorter.moves !== null && shorter.moves.length < moves.length) moves = shorter.moves;
    }
  }

  // Written as soon as this cube is finished, never batched: a later cube cannot undo it.
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves === null ? '\n' : moveString(moves) + '\n');
  process.stderr.write(`${id}: ${moves === null ? 'no solution' : moves.length + ' moves'}\n`);
}
