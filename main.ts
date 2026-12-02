// Entry: compiled min2phase with a joint phase-one distance table.
import {mkdirSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fromFacelets,parseMoves,moveName} from './cube.mjs';
import {solveBudget,solveWithTail} from './vendor/min2phase-cxx.mjs';
import {initTables,solveCube} from './twophase.mjs';
const input=process.env.MAKEFUN_INPUT_DIR??'/input';
const output=process.env.MAKEFUN_OUTPUT_DIR??'/output';
function checked(cube,text){
 const moves=typeof text==='string'?parseMoves(text):null;
 if(!moves)return null;
 const replay=cube.clone();for(const m of moves)replay.turn(m);
 return replay.isSolved()?moves:null;
}
for(const id of readdirSync(input).sort()){
 const cube=fromFacelets(readFileSync(join(input,id,'cube.txt'),'utf8').trim());
 if(!cube)throw Error(id+': invalid cube');
 const facelets=cube.toFacelets();
 const result=solveBudget(facelets,21,4_000_000,16);
 let moves=checked(cube,result.text);
 if(!moves) moves=checked(cube,solveBudget(facelets,21,1_000_000,21,false).text);
 if(!moves){
  initTables();
  for(const pass of [{maxLength:20,nodes:2_000_000},{maxLength:21,nodes:1_000_000},{maxLength:22,nodes:2_500_000}]){
   const fallback=solveCube(cube,{...pass,first:true});
   moves=fallback.moves&&checked(cube,fallback.moves.map(moveName).join(' '));
   if(moves)break;
  }
 }
 if(!moves)throw Error(id+': budgets exhausted');
 let nodes=result.nodes;
 if(moves.length>=17){
  const refinement=solveWithTail(facelets,moves.length-1,60_000);
  nodes+=refinement.nodes;
  const shorter=checked(cube,refinement.text);
  if(shorter&&shorter.length<moves.length)moves=shorter;
 }
 mkdirSync(join(output,id),{recursive:true});writeFileSync(join(output,id,'solution.txt'),moves.map(moveName).join(' ')+'\n');
 console.error(`${id}: ${moves.length} moves; ${nodes} nodes`);
}
