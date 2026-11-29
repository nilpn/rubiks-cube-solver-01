// A Rubik's cube solver for rubiks-cube-solver-01: reads every instance under /input/<id>/cube.txt and writes its
// solution as /output/<id>/solution.txt. The solver is a two-phase search (twophase.mjs) over the kit's cubie model
// (cube.mjs).
//
// Every cube gets three passes, each with a FINITE node budget, so the program always terminates: a solution of 20
// moves or fewer, then 21, then 22 as a last resort. Each pass asks for the FIRST solution inside its length; no pass
// asks for an exhaustive search. Budgets are counted in search nodes and never on the clock, so two runs write the
// same bytes.
//
// Each cube's answer is written the moment that cube is solved, so a slow cube can never erase the others.
//
// MAKEFUN_INPUT_DIR and MAKEFUN_OUTPUT_DIR override /input and /output, as the kit's starter does.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromFacelets } from './cube.mjs';
import { initTables, moveString, solveCube } from './twophase.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// maxLength is the most moves this pass accepts; nodes is its hard cap. `first: true` stops at the first solution
// found inside maxLength, which is what keeps each pass cheap.
const PASSES = [
  { maxLength: 20, nodes: 2_000_000, first: true },
  { maxLength: 21, nodes: 1_500_000, first: true },
  { maxLength: 22, nodes: 2_000_000, first: true },
];

initTables();

for (const id of readdirSync(I).sort()) {
  const cube = fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  let moves = null;
  if (cube !== null) {
    for (const pass of PASSES) {
      const r = solveCube(cube, { maxLength: pass.maxLength, nodes: pass.nodes, first: pass.first });
      if (r.moves !== null) {
        moves = r.moves;
        break;
      }
    }
  }
  // Written as soon as this cube is done, never batched: a later cube cannot undo it.
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves === null ? '\n' : moveString(moves) + '\n');
  process.stderr.write(`${id}: ${moves === null ? 'no solution' : moves.length + ' moves'}\n`);
}
