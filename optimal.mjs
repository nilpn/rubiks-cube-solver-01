// Optimal-search module for the kit's 3x3x3 cube (half-turn metric, moves 0..17 = face URFDLB x 3 + power).
//
// API:
//   init()                         build all tables (idempotent, called lazily by solve)
//   solve(facelets, maxDepth, nodeBudget, out) -> length | -1
//   heuristic(facelets)            -> admissible lower bound (diagnostics)
//   getNodes()                     -> total nodes expanded so far
//
// `facelets` is a Uint8Array(54) of URFDLB indices 0..5, or a facelet string.
//
// Tables (all deterministic, built by BFS, no clock/file/network reads):
//   coMov  Uint16Array(18*2187)     corner-orientation coordinate transitions
//   eoMov  Uint16Array(18*2048)     edge-orientation coordinate transitions
//   cpMov  Uint16Array(18*40320)    corner-permutation coordinate transitions
//   slMov  Uint16Array(18*495)      slice-position subset transitions
//   posMov Int8Array(18*12)         inverse position map for tracked edges
//   distCO Uint8Array(2187), distEO Uint8Array(2048), distCP Uint8Array(40320)
//   distCOEO Uint8Array(2187*2048)       combined orientation
//   distCOSL Uint8Array(2187*495)        corner twist + slice positions
//   distEOSL Uint8Array(2048*495)        edge flip + slice positions
//   dist6E Uint8Array(665280)            positions of edges UR,UF,UL,UB,DR,DF (12P6)
//   dist4E Uint8Array(11880)             positions of the four slice edges FR,FL,BL,BR (12P4)
// Edge coordinates are maintained as packed positions and ranked on the fly in the search loop
// (no 48 MB move tables), which keeps init short and memory well under 300 MB.
//
// Every PDB is built with all 18 moves and is therefore admissible. The 8-edge/phase-2 and
// orientation+slice/phase-2 coordinates suggested in the brief are NOT admissible: a brute-force
// check found states at true depth 5 whose phase-2 8-edge distance is 6, so they are not used.

// ---------------------------------------------------------------- constants

const BASIC = [
  [[3, 0, 1, 2, 4, 5, 6, 7], [0, 0, 0, 0, 0, 0, 0, 0], [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
  [[4, 1, 2, 0, 7, 5, 6, 3], [2, 0, 0, 1, 1, 0, 0, 2], [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
  [[1, 5, 2, 3, 0, 4, 6, 7], [1, 2, 0, 0, 2, 1, 0, 0], [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0]],
  [[0, 1, 2, 3, 5, 6, 7, 4], [0, 0, 0, 0, 0, 0, 0, 0], [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
  [[0, 2, 6, 3, 4, 1, 5, 7], [0, 1, 2, 0, 0, 2, 1, 0], [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
  [[0, 1, 3, 7, 4, 5, 2, 6], [0, 0, 1, 2, 0, 0, 2, 1], [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1]],
];

const CORNER_FACELET = [[8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11], [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51]];
const EDGE_FACELET = [[5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25], [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14]];
const CORNER_COLOR = [[0, 1, 2], [0, 2, 4], [0, 4, 5], [0, 5, 1], [3, 2, 1], [3, 4, 2], [3, 5, 4], [3, 1, 5]];
const EDGE_COLOR = [[0, 1], [0, 2], [0, 4], [0, 5], [3, 1], [3, 2], [3, 4], [3, 5], [2, 1], [2, 4], [5, 4], [5, 1]];

const OPP = [3, 4, 5, 0, 1, 2];
const MAXD = 64;

// ---------------------------------------------------------------- module state

let inited = false;
let mcp, mco, mep; // Int8Array(18*8), Int8Array(18*8), Int8Array(18*12)
let posMov; // Int8Array(18*12)
let coMov, eoMov, cpMov, slMov;
let distCO, distEO, distCP, distCOEO, dist6E, dist4E, distCOSL, distEOSL;
let cornerLookup, edgeLookup;
let SLICE_GOAL = 8720; // rank4(8,9,10,11): the four slice edges in their solved positions
let nodes = 0;

// DFS state, one coordinate set per depth (no allocation in the hot loop).
const coS = new Uint16Array(MAXD + 2);
const eoS = new Uint16Array(MAXD + 2);
const cpS = new Uint16Array(MAXD + 2);
const slS = new Uint16Array(MAXD + 2);
const pos6S = new Uint32Array(MAXD + 2); // packed positions (4 bits each) of edges 0..5
const pos4S = new Uint32Array(MAXD + 2); // packed positions of edges 8..11
const POS6_GOAL = 0 | (1 << 4) | (2 << 8) | (3 << 12) | (4 << 16) | (5 << 20);
const POS4_GOAL = 8 | (9 << 4) | (10 << 8) | (11 << 12);
const hS = new Uint8Array(MAXD + 2);
let bound = 0;
let solutionLen = -1;
let abort = false;
let budgetEnd = Infinity;

// ---------------------------------------------------------------- ranking helpers

function rankCP(p) {
  let r = 0;
  for (let i = 0; i < 8; i++) {
    let c = 0;
    const v = p[i];
    for (let j = i + 1; j < 8; j++) if (p[j] < v) c++;
    r = r * (8 - i) + c;
  }
  return r;
}

function unrankCP(r) {
  const f = [1, 1, 2, 6, 24, 120, 720, 5040];
  const avail = [0, 1, 2, 3, 4, 5, 6, 7];
  const p = new Array(8);
  for (let i = 0; i < 8; i++) {
    const q = Math.floor(r / f[7 - i]);
    r -= q * f[7 - i];
    p[i] = avail[q];
    avail.splice(q, 1);
  }
  return p;
}

function rankCO(c) {
  let r = 0;
  for (let i = 0; i < 7; i++) r = r * 3 + c[i];
  return r;
}

function unrankCO(r) {
  const c = new Array(8);
  let s = 0;
  for (let i = 6; i >= 0; i--) { c[i] = r % 3; r = (r / 3) | 0; s += c[i]; }
  c[7] = (3 - (s % 3)) % 3;
  return c;
}

function rankEO(e) {
  let r = 0;
  for (let i = 0; i < 11; i++) r = (r << 1) | e[i];
  return r;
}

function unrankEO(r) {
  const e = new Array(12);
  let s = 0;
  for (let i = 10; i >= 0; i--) { e[i] = r & 1; r >>= 1; s += e[i]; }
  e[11] = s & 1;
  return e;
}

// Mixed-radix rank of the ordered positions of 6 (or 4) labelled edges: p0 in 0..11,
// p1 in 0..11\{p0}, ..., radices 12,11,10,... For k=6 there are 12P6 = 665280 states.
function rank6(a, b, c, d, e, f) {
  let r = a;
  r = r * 11 + b - (b > a ? 1 : 0);
  r = r * 10 + c - (c > a ? 1 : 0) - (c > b ? 1 : 0);
  r = r * 9 + d - (d > a ? 1 : 0) - (d > b ? 1 : 0) - (d > c ? 1 : 0);
  r = r * 8 + e - (e > a ? 1 : 0) - (e > b ? 1 : 0) - (e > c ? 1 : 0) - (e > d ? 1 : 0);
  r = r * 7 + f - (f > a ? 1 : 0) - (f > b ? 1 : 0) - (f > c ? 1 : 0) - (f > d ? 1 : 0) - (f > e ? 1 : 0);
  return r;
}

function rank4(a, b, c, d) {
  let r = a;
  r = r * 11 + b - (b > a ? 1 : 0);
  r = r * 10 + c - (c > a ? 1 : 0) - (c > b ? 1 : 0);
  r = r * 9 + d - (d > a ? 1 : 0) - (d > b ? 1 : 0) - (d > c ? 1 : 0);
  return r;
}

// Combinatorial rank of the 4 positions holding the slice edges (495 subsets of 12 positions).
const BINOM = new Array(13);
for (let n = 0; n <= 12; n++) {
  BINOM[n] = new Int32Array(5);
  for (let k = 0; k <= 4; k++) BINOM[n][k] = k === 0 ? 1 : (k > n ? 0 : BINOM[n - 1][k - 1] + BINOM[n - 1][k]);
}

function rankSL(a, b, c, d) {
  return BINOM[a][1] + BINOM[b][2] + BINOM[c][3] + BINOM[d][4];
}

function unrankSL(r) {
  const out = new Array(4);
  for (let k = 4, left = r; k >= 1; k--) {
    let v = 11;
    while (BINOM[v][k] > left) v--;
    out[k - 1] = v;
    left -= BINOM[v][k];
  }
  return out; // ascending positions
}

function unrankSmall(r, k) {
  // Unrank a k-permutation of positions 0..11 in mixed radix 12*11*...*(13-k).
  const radices = [12, 11, 10, 9, 8, 7];
  const out = new Array(k);
  const avail = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  let div = 1;
  for (let j = 1; j < k; j++) div *= radices[j];
  for (let i = 0; i < k; i++) {
    const q = Math.floor(r / div);
    r -= q * div;
    out[i] = avail[q];
    avail.splice(q, 1);
    if (i + 1 < k) div /= radices[i + 1];
  }
  return out;
}

// ---------------------------------------------------------------- table construction

function buildMoveTables() {
  mcp = new Int8Array(18 * 8);
  mco = new Int8Array(18 * 8);
  mep = new Int8Array(18 * 12);
  const eoM = new Int8Array(18 * 12);
  posMov = new Int8Array(18 * 12);
  for (let m = 0; m < 18; m++) {
    let cp = [0, 1, 2, 3, 4, 5, 6, 7], co = [0, 0, 0, 0, 0, 0, 0, 0];
    let ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const [bcp, bco, bep, beo] = BASIC[(m / 3) | 0];
    for (let k = 0; k <= m % 3; k++) {
      const ncp = new Array(8), nco = new Array(8), nep = new Array(12), neo = new Array(12);
      for (let i = 0; i < 8; i++) { ncp[i] = cp[bcp[i]]; nco[i] = (co[bcp[i]] + bco[i]) % 3; }
      for (let i = 0; i < 12; i++) { nep[i] = ep[bep[i]]; neo[i] = (eo[bep[i]] + beo[i]) & 1; }
      cp = ncp; co = nco; ep = nep; eo = neo;
    }
    for (let i = 0; i < 8; i++) { mcp[m * 8 + i] = cp[i]; mco[m * 8 + i] = co[i]; }
    for (let i = 0; i < 12; i++) { mep[m * 12 + i] = ep[i]; eoM[m * 12 + i] = eo[i]; }
    for (let q = 0; q < 12; q++) posMov[m * 12 + ep[q]] = q;
  }

  coMov = new Uint16Array(18 * 2187);
  for (let s = 0; s < 2187; s++) {
    const c = unrankCO(s);
    for (let m = 0; m < 18; m++) {
      const nc = new Array(8);
      for (let i = 0; i < 8; i++) nc[i] = (c[mcp[m * 8 + i]] + mco[m * 8 + i]) % 3;
      coMov[s * 18 + m] = rankCO(nc);
    }
  }

  eoMov = new Uint16Array(18 * 2048);
  for (let s = 0; s < 2048; s++) {
    const e = unrankEO(s);
    for (let m = 0; m < 18; m++) {
      let r = 0;
      for (let i = 0; i < 11; i++) r = (r << 1) | ((e[mep[m * 12 + i]] + eoM[m * 12 + i]) & 1);
      eoMov[s * 18 + m] = r;
    }
  }

  cpMov = new Uint16Array(18 * 40320);
  for (let s = 0; s < 40320; s++) {
    const p = unrankCP(s);
    for (let m = 0; m < 18; m++) {
      const np = new Array(8);
      for (let i = 0; i < 8; i++) np[i] = p[mcp[m * 8 + i]];
      cpMov[s * 18 + m] = rankCP(np);
    }
  }

  slMov = new Uint16Array(495 * 18);
  for (let s = 0; s < 495; s++) {
    const p = unrankSL(s);
    for (let m = 0; m < 18; m++) {
      const q = [posMov[m * 12 + p[0]], posMov[m * 12 + p[1]], posMov[m * 12 + p[2]], posMov[m * 12 + p[3]]];
      q.sort((x, y) => x - y);
      slMov[s * 18 + m] = rankSL(q[0], q[1], q[2], q[3]);
    }
  }

  cornerLookup = new Int8Array(216).fill(-1);
  edgeLookup = new Int8Array(36).fill(-1);
  for (let j = 0; j < 8; j++) { const c = CORNER_COLOR[j]; cornerLookup[c[0] * 36 + c[1] * 6 + c[2]] = j; }
  for (let j = 0; j < 12; j++) { const e = EDGE_COLOR[j]; edgeLookup[e[0] * 6 + e[1]] = j; }
}

function bfsSimple(n, moveTab) {
  const dist = new Uint8Array(n).fill(255);
  const q = new Int32Array(n);
  let qh = 0, qt = 0;
  dist[0] = 0; q[qt++] = 0;
  while (qh < qt) {
    const s = q[qh++], d = dist[s] + 1, base = s * 18;
    for (let m = 0; m < 18; m++) {
      const t = moveTab[base + m];
      if (dist[t] === 255) { dist[t] = d; q[qt++] = t; }
    }
  }
  return dist;
}

function bfsPosPDB(k, sourceRank, moveTableSize) {
  // BFS over ordered positions of k labelled edges among 12 positions.
  // The queue holds mixed-radix ranks; unrank once per expansion.
  const n = moveTableSize;
  const dist = new Uint8Array(n).fill(255);
  const q = new Int32Array(n);
  let qh = 0, qt = 0;
  dist[sourceRank] = 0; q[qt++] = sourceRank;
  const p = new Array(k);
  while (qh < qt) {
    const s = q[qh++], d = dist[s] + 1;
    const ps = unrankSmall(s, k);
    for (let i = 0; i < k; i++) p[i] = ps[i];
    for (let m = 0; m < 18; m++) {
      const mb = m * 12;
      const t = k === 6
        ? rank6(posMov[mb + p[0]], posMov[mb + p[1]], posMov[mb + p[2]], posMov[mb + p[3]], posMov[mb + p[4]], posMov[mb + p[5]])
        : rank4(posMov[mb + p[0]], posMov[mb + p[1]], posMov[mb + p[2]], posMov[mb + p[3]]);
      if (dist[t] === 255) { dist[t] = d; q[qt++] = t; }
    }
  }
  return dist;
}

export function init() {
  if (inited) return;
  buildMoveTables();
  distCO = bfsSimple(2187, coMov);
  distEO = bfsSimple(2048, eoMov);
  distCP = bfsSimple(40320, cpMov);

  // Combined corner+edge orientation: closed under all moves, 2187*2048 states.
  {
    const n = 2187 * 2048;
    const dist = new Uint8Array(n).fill(255);
    const q = new Int32Array(n);
    let qh = 0, qt = 0;
    dist[0] = 0; q[qt++] = 0;
    while (qh < qt) {
      const s = q[qh++], d = dist[s] + 1;
      const co = (s / 2048) | 0, eo = s - co * 2048;
      const cb = co * 18, eb = eo * 18, sb = s * 18;
      for (let m = 0; m < 18; m++) {
        const t = coMov[cb + m] * 2048 + eoMov[eb + m];
        if (dist[t] === 255) { dist[t] = d; q[qt++] = t; }
      }
    }
    distCOEO = dist;
  }

  // Orientation + slice-position combinations: closed under all 18 moves, 2187*495 and 2048*495 states.
  {
    const build = (nOri, oriMov) => {
      const n = nOri * 495;
      const dist = new Uint8Array(n).fill(255);
      const q = new Int32Array(n);
      let qh = 0, qt = 0;
      const source = BINOM[8][1] + BINOM[9][2] + BINOM[10][3] + BINOM[11][4]; // slice subset {8,9,10,11} = 494
      dist[source] = 0; q[qt++] = source;
      while (qh < qt) {
        const s = q[qh++], d = dist[s] + 1;
        const o = (s / 495) | 0, sl = s - o * 495;
        const ob = o * 18, sb = sl * 18;
        for (let m = 0; m < 18; m++) {
          const t = oriMov[ob + m] * 495 + slMov[sb + m];
          if (dist[t] === 255) { dist[t] = d; q[qt++] = t; }
        }
      }
      return dist;
    };
    distCOSL = build(2187, coMov);
    distEOSL = build(2048, eoMov);
  }

  dist6E = bfsPosPDB(6, 0, 665280);
  SLICE_GOAL = rank4(8, 9, 10, 11);
  dist4E = bfsPosPDB(4, SLICE_GOAL, 11880);
  inited = true;
}

// ---------------------------------------------------------------- facelet conversion

function digitsFrom(facelets) {
  if (typeof facelets === 'string') {
    const d = new Uint8Array(54);
    for (let i = 0; i < 54; i++) {
      const v = 'URFDLB'.indexOf(facelets[i]);
      if (v < 0) return null;
      d[i] = v;
    }
    return d;
  }
  if (facelets && facelets.length === 54) return facelets;
  return null;
}

/** Convert facelets to the five search coordinates. Returns null for bad input. */
function coordsFrom(facelets) {
  const d = digitsFrom(facelets);
  if (d === null) return null;
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  const seen = new Uint8Array(12);
  for (let i = 0; i < 8; i++) {
    const f = CORNER_FACELET[i];
    let ori = 0;
    while (ori < 3 && d[f[ori]] !== 0 && d[f[ori]] !== 3) ori++;
    if (ori === 3) return null;
    const key = d[f[ori]] * 36 + d[f[(ori + 1) % 3]] * 6 + d[f[(ori + 2) % 3]];
    const j = cornerLookup[key];
    if (j < 0 || seen[j]) return null;
    seen[j] = 1;
    cp[i] = j; co[i] = ori;
  }
  const seenE = new Uint8Array(12);
  for (let i = 0; i < 12; i++) {
    const f = EDGE_FACELET[i];
    const a = d[f[0]], b = d[f[1]];
    let j = edgeLookup[a * 6 + b], o = 0;
    if (j < 0) { j = edgeLookup[b * 6 + a]; o = 1; }
    if (j < 0 || seenE[j]) return null;
    seenE[j] = 1;
    ep[i] = j; eo[i] = o;
  }
  // rank 0 for each tracked set must be the solved positions
  let p0 = -1, p1 = -1, p2 = -1, p3 = -1, p4 = -1, p5 = -1;
  let s0 = -1, s1 = -1, s2 = -1, s3 = -1;
  for (let pos = 0; pos < 12; pos++) {
    const cubie = ep[pos];
    if (cubie === 0) p0 = pos; else if (cubie === 1) p1 = pos; else if (cubie === 2) p2 = pos;
    else if (cubie === 3) p3 = pos; else if (cubie === 4) p4 = pos; else if (cubie === 5) p5 = pos;
    else if (cubie === 8) s0 = pos; else if (cubie === 9) s1 = pos; else if (cubie === 10) s2 = pos; else if (cubie === 11) s3 = pos;
  }
  const sa = [s0, s1, s2, s3].sort((x, y) => x - y);
  return [rankCP(cp), rankCO(co), rankEO(eo), rank6(p0, p1, p2, p3, p4, p5), rank4(s0, s1, s2, s3), rankSL(sa[0], sa[1], sa[2], sa[3]),
    p0 | (p1 << 4) | (p2 << 8) | (p3 << 12) | (p4 << 16) | (p5 << 20), s0 | (s1 << 4) | (s2 << 8) | (s3 << 12)];
}

function coordH(cp, co, eo, i6, i4, sl) {
  let h = distCP[cp];
  const ho = distCO[co]; if (ho > h) h = ho;
  const he = distEO[eo]; if (he > h) h = he;
  const hoc = distCOEO[co * 2048 + eo]; if (hoc > h) h = hoc;
  const hcs = distCOSL[co * 495 + sl]; if (hcs > h) h = hcs;
  const hes = distEOSL[eo * 495 + sl]; if (hes > h) h = hes;
  const h6 = dist6E[i6]; if (h6 > h) h = h6;
  const h4 = dist4E[i4]; if (h4 > h) h = h4;
  return h;
}

export function heuristic(facelets) {
  if (!inited) init();
  const c = coordsFrom(facelets);
  if (c === null) return -1;
  return coordH(c[0], c[1], c[2], c[3], c[4], c[5]);
}

export function getNodes() { return nodes; }

// ---------------------------------------------------------------- IDA*

// Per-depth scratch for heuristic move ordering (children sorted by increasing h).
const cCo = new Uint16Array(MAXD * 18);
const cEo = new Uint16Array(MAXD * 18);
const cCp = new Uint16Array(MAXD * 18);
const cSl = new Uint16Array(MAXD * 18);
const cP6 = new Uint32Array(MAXD * 18);
const cP4 = new Uint32Array(MAXD * 18);
const cH = new Uint8Array(MAXD * 18);
const cM = new Uint8Array(MAXD * 18);

function dfs(depth, lastFace) {
  if (coS[depth] === 0 && eoS[depth] === 0 && cpS[depth] === 0 && pos6S[depth] === POS6_GOAL && pos4S[depth] === POS4_GOAL) {
    solutionLen = depth;
    return true;
  }
  const rem = bound - depth;
  if (rem === 0 || hS[depth] > rem) return false;
  const next = depth + 1;
  const base = depth * 18;
  const pk6 = pos6S[depth], pk4 = pos4S[depth];
  let cnt = 0;
  for (let m = 0; m < 18; m++) {
    const f = (m / 3) | 0;
    if (f === lastFace || (OPP[f] === lastFace && f < lastFace)) continue;
    const co = coMov[coS[depth] * 18 + m];
    const eo = eoMov[eoS[depth] * 18 + m];
    const cp = cpMov[cpS[depth] * 18 + m];
    const sl = slMov[slS[depth] * 18 + m];
    const mb = m * 12;
    const a = posMov[mb + (pk6 & 15)];
    const b = posMov[mb + ((pk6 >> 4) & 15)];
    const c = posMov[mb + ((pk6 >> 8) & 15)];
    const d = posMov[mb + ((pk6 >> 12) & 15)];
    const e = posMov[mb + ((pk6 >> 16) & 15)];
    const g = posMov[mb + ((pk6 >> 20) & 15)];
    const u = posMov[mb + (pk4 & 15)];
    const v = posMov[mb + ((pk4 >> 4) & 15)];
    const w = posMov[mb + ((pk4 >> 8) & 15)];
    const x = posMov[mb + ((pk4 >> 12) & 15)];
    const i6 = rank6(a, b, c, d, e, g);
    const i4 = rank4(u, v, w, x);
    const h = coordH(cp, co, eo, i6, i4, sl);
    nodes++;
    if (nodes > budgetEnd) { abort = true; return false; }
    if (h > rem - 1) continue;
    const j = base + cnt++;
    cCo[j] = co; cEo[j] = eo; cCp[j] = cp; cSl[j] = sl; cH[j] = h; cM[j] = m;
    cP6[j] = a | (b << 4) | (c << 8) | (d << 12) | (e << 16) | (g << 20);
    cP4[j] = u | (v << 4) | (w << 8) | (x << 12);
  }
  // insertion sort by h (at most 15 entries)
  for (let i = 1; i < cnt; i++) {
    const j = base + i;
    const hi = cH[j], hm = cM[j], hco = cCo[j], heo = cEo[j], hcp = cCp[j], hsl = cSl[j], hp6 = cP6[j], hp4 = cP4[j];
    let k = i - 1;
    while (k >= 0 && cH[base + k] > hi) {
      const s = base + k, dd = s + 1;
      cH[dd] = cH[s]; cM[dd] = cM[s]; cCo[dd] = cCo[s]; cEo[dd] = cEo[s]; cCp[dd] = cCp[s]; cSl[dd] = cSl[s]; cP6[dd] = cP6[s]; cP4[dd] = cP4[s];
      k--;
    }
    const dd = base + k + 1;
    cH[dd] = hi; cM[dd] = hm; cCo[dd] = hco; cEo[dd] = heo; cCp[dd] = hcp; cSl[dd] = hsl; cP6[dd] = hp6; cP4[dd] = hp4;
  }
  for (let i = 0; i < cnt; i++) {
    const j = base + i;
    coS[next] = cCo[j]; eoS[next] = cEo[j]; cpS[next] = cCp[j]; slS[next] = cSl[j]; hS[next] = cH[j];
    pos6S[next] = cP6[j]; pos4S[next] = cP4[j];
    if (dfs(next, (cM[j] / 3) | 0)) { solutionStack[depth] = cM[j]; return true; }
    if (abort) return false;
  }
  return false;
}

const solutionStack = new Uint8Array(MAXD + 2);

export function solve(facelets, maxDepth, nodeBudget, out) {
  if (!inited) init();
  const c = coordsFrom(facelets);
  if (c === null) return -1;
  if (!Number.isFinite(maxDepth) || maxDepth < 0 || maxDepth >= MAXD) maxDepth = MAXD - 2;
  coS[0] = c[1]; eoS[0] = c[2]; cpS[0] = c[0]; slS[0] = c[5]; pos6S[0] = c[6]; pos4S[0] = c[7];
  const h0 = coordH(cpS[0], coS[0], eoS[0], c[3], c[4], slS[0]);
  hS[0] = h0;
  budgetEnd = Number.isFinite(nodeBudget) ? nodes + nodeBudget : Infinity;
  nodes++;
  if (nodes > budgetEnd) return -1;
  abort = false;
  solutionLen = -1;
  for (let d = h0; d <= maxDepth; d++) {
    bound = d;
    if (dfs(0, -1)) {
      for (let i = 0; i < solutionLen; i++) out[i] = solutionStack[i];
      return solutionLen;
    }
    if (abort) return -1;
  }
  return -1;
}
