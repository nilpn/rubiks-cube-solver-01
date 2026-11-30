/**
 * Adapter for vendor/min2phase.cjs's solve() contract (scramble output).
 * Both models use the SAME position -> piece order and orientation convention:
 * corners URF UFL ULB UBR DFR DLF DBL DRB;
 * edges UR UF UL UB DR DF DL DB FR FL BL BR.
 * All 18 decoded reference move cubes agree field for field with Cube.turn().
 * The reference unconditionally adds 3 to urfidx in init2(), producing the
 * inverse of its search solution. Feed the inverse state so that scramble
 * output is a solution to the original cube. This is group inversion, not
 * a relabeling of cubies. Fresh arrays also avoid aliasing in reference solve.
 */
export function toReference(cube) {
  const cp = Array(8), co = Array(8), ep = Array(12), eo = Array(12);
  for (let i = 0; i < 8; i++) {
    cp[cube.cp[i]] = i;
    co[cube.cp[i]] = (3 - cube.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    ep[cube.ep[i]] = i;
    eo[cube.ep[i]] = cube.eo[i];
  }
  return { cp, co, ep, eo };
}

export const toMin2phase = toReference;
