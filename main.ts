// Submitted entry: reference search, validated two-phase fallback, then bounded reference refinement.
// All search budgets count nodes. Each completed cube is written immediately.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import ref from './vendor/min2phase.cjs';
import { fromFacelets, parseMoves, moveName } from './cube.mjs';
import { toReference } from './converter.mjs';
import { initTables, solveCube } from './twophase.mjs';
const input = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
function checked(cube, text) {
  if (typeof text !== 'string') return null;
  const moves = parseMoves(text);
  if (!moves) return null;
  const replay = cube.clone();
  for (const m of moves) replay.turn(m);
  return replay.isSolved() ? moves : null;
}
ref.initialize();
for (const id of readdirSync(input).sort()) {
  const cube = fromFacelets(readFileSync(join(input, id, 'cube.txt'), 'utf8').trim());
  if (!cube) throw new Error(`${id}: invalid cube`);
  let moves = checked(cube, ref.solve(toReference(cube), { nodes: 2_000_000 }));
  if (!moves) {
    initTables();
    for (const pass of [{maxLength:20,nodes:2_000_000}, {maxLength:21,nodes:1_000_000}, {maxLength:22,nodes:2_500_000}]) {
      const result = solveCube(cube, {...pass, first:true});
      moves = result.moves && checked(cube, result.moves.map(moveName).join(' '));
      if (moves) break;
    }
  }
  if (!moves) throw new Error(`${id}: reference and fallback budgets exhausted`);
  if (moves.length > 17) {
    // Spend more nodes on the longer answers, and on pushing an 18-move answer to 17.
    const refineNodes = moves.length > 20 ? 1_000_000 : moves.length === 18 ? 600_000 : 500_000;
    const shorter = checked(cube, ref.solve(toReference(cube), { nodes: refineNodes, maxLength: Math.min(18, moves.length - 1) }));
    if (shorter && shorter.length < moves.length) moves = shorter;
  }
  mkdirSync(join(output, id), { recursive: true });
  writeFileSync(join(output, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
  console.error(`${id}: ${moves.length} moves`);
}
