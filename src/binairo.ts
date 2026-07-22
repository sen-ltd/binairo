// Pure Binairo (Takuzu) engine. No DOM, no dependencies.
//
// The rules of a solved n×n board (n even):
//   1. every cell is WHITE or BLACK;
//   2. no three equal cells sit consecutively in any row or column;
//   3. every row and every column holds exactly n/2 of each color;
//   4. no two rows are identical, and no two columns are identical.
//
// The solver never encodes the human trick catalog (sandwiches, pairs,
// counting). Instead it enumerates — once per size — the DICTIONARY of all
// n-bit words that are balanced and triple-free (rules 2+3 for one line).
// Each row and each column ranges over that dictionary; propagation keeps,
// per line, the candidate words that match its fixed cells and projects:
// a cell on which every surviving word agrees is decided. Every classic
// technique is a shadow of that single projection. Rule 4 is alldifferent
// over the dictionary: a word already spent by a finished parallel line is
// removed from every sibling's candidates. When the fixpoint stalls, a
// search branches on the line with the fewest candidates and counts
// solutions, proving (or refuting) uniqueness.

export const UNKNOWN = -1;
export const WHITE = 0;
export const BLACK = 1;

/** size*size cells, row-major, each UNKNOWN / WHITE / BLACK. */
export type Grid = Int8Array;

export interface Puzzle {
  /** board side; even, at most 14. */
  size: number;
  /** the given cells; UNKNOWN elsewhere. */
  givens: Grid;
}

// ---- The dictionary --------------------------------------------------------

/** true iff word w (n bits, bit p = position p) has three equal consecutive bits. */
export function hasTriple(w: number, n: number): boolean {
  for (let p = 0; p + 2 < n; p++) {
    const three = (w >> p) & 7;
    if (three === 0 || three === 7) return true;
  }
  return false;
}

function popcount(w: number): number {
  let c = 0;
  while (w) {
    w &= w - 1;
    c++;
  }
  return c;
}

const dictCache = new Map<number, number[]>();

/**
 * Every n-bit word with exactly n/2 set bits and no triple — the domain of
 * one Binairo line. Bit p of a word is the color of position p (1 = BLACK).
 */
export function lineWords(n: number): number[] {
  if (n % 2 !== 0 || n < 4 || n > 14) throw new Error(`bad line size ${n}`);
  let words = dictCache.get(n);
  if (!words) {
    words = [];
    for (let w = 0; w < 1 << n; w++) {
      if (popcount(w) === n / 2 && !hasTriple(w, n)) words.push(w);
    }
    dictCache.set(n, words);
  }
  return words;
}

// ---- Lines as words --------------------------------------------------------

/** cell index of position p on row/column `idx`. */
function at(size: number, isRow: boolean, idx: number, p: number): number {
  return isRow ? idx * size + p : p * size + idx;
}

/** The line's word if fully decided, else null. */
function fullWord(grid: Grid, size: number, isRow: boolean, idx: number): number | null {
  let w = 0;
  for (let p = 0; p < size; p++) {
    const v = grid[at(size, isRow, idx, p)];
    if (v === UNKNOWN) return null;
    if (v === BLACK) w |= 1 << p;
  }
  return w;
}

interface LineState {
  /** bitmask of decided positions. */
  mask: number;
  /** decided colors on those positions (BLACK bits). */
  val: number;
}

function lineState(grid: Grid, size: number, isRow: boolean, idx: number): LineState {
  let mask = 0;
  let val = 0;
  for (let p = 0; p < size; p++) {
    const v = grid[at(size, isRow, idx, p)];
    if (v === UNKNOWN) continue;
    mask |= 1 << p;
    if (v === BLACK) val |= 1 << p;
  }
  return { mask, val };
}

/**
 * Candidate words of one line: dictionary words matching its decided cells,
 * minus words already spent by a finished parallel line (alldifferent).
 */
export function candidates(grid: Grid, size: number, isRow: boolean, idx: number): number[] {
  const { mask, val } = lineState(grid, size, isRow, idx);
  const spent = new Set<number>();
  for (let j = 0; j < size; j++) {
    if (j === idx) continue;
    const w = fullWord(grid, size, isRow, j);
    if (w !== null) spent.add(w);
  }
  const out: number[] = [];
  for (const w of lineWords(size)) {
    if ((w & mask) === val && !spent.has(w)) out.push(w);
  }
  return out;
}

// ---- Propagation -----------------------------------------------------------

/**
 * Run the dictionary projection to a fixpoint, mutating `grid`. For every
 * line, filter its candidates and decide each open cell on which all
 * surviving words agree. Returns false on contradiction (some line has no
 * candidate left — which also catches duplicated finished lines).
 */
export function propagate(grid: Grid, size: number): boolean {
  const full = (1 << size) - 1;
  let changed = true;
  while (changed) {
    changed = false;
    for (const isRow of [true, false]) {
      for (let idx = 0; idx < size; idx++) {
        const cands = candidates(grid, size, isRow, idx);
        if (cands.length === 0) return false;
        let and = full;
        let or = 0;
        for (const w of cands) {
          and &= w;
          or |= w;
        }
        const { mask } = lineState(grid, size, isRow, idx);
        for (let p = 0; p < size; p++) {
          if (mask & (1 << p)) continue;
          if (and & (1 << p)) {
            grid[at(size, isRow, idx, p)] = BLACK;
            changed = true;
          } else if (!((or >> p) & 1)) {
            grid[at(size, isRow, idx, p)] = WHITE;
            changed = true;
          }
        }
      }
    }
  }
  return true;
}

// ---- Search ----------------------------------------------------------------

/**
 * All solutions of the puzzle, up to `limit`. After propagation reaches a
 * fixpoint, an undecided line always has ≥2 candidates (a single candidate
 * would have been projected onto every cell), so branching on the line with
 * the fewest candidates is a genuine choice point.
 */
export function solveAll(puzzle: Puzzle, limit = 2): Grid[] {
  const { size } = puzzle;
  const sols: Grid[] = [];
  const rec = (grid: Grid): void => {
    if (!propagate(grid, size)) return;
    let best: { isRow: boolean; idx: number; cands: number[] } | null = null;
    for (const isRow of [true, false]) {
      for (let idx = 0; idx < size; idx++) {
        if (fullWord(grid, size, isRow, idx) !== null) continue;
        const cands = candidates(grid, size, isRow, idx);
        if (!best || cands.length < best.cands.length) best = { isRow, idx, cands };
      }
    }
    if (!best) {
      sols.push(grid);
      return;
    }
    for (const w of best.cands) {
      const next = grid.slice() as Grid;
      for (let p = 0; p < size; p++) {
        next[at(size, best.isRow, best.idx, p)] = (w >> p) & 1 ? BLACK : WHITE;
      }
      rec(next);
      if (sols.length >= limit) return;
    }
  };
  rec(puzzle.givens.slice() as Grid);
  return sols;
}

/** The unique solution, or null if there are zero or several. */
export function solve(puzzle: Puzzle): Grid | null {
  const sols = solveAll(puzzle, 2);
  return sols.length === 1 ? sols[0] : null;
}

export function hasUniqueSolution(puzzle: Puzzle): boolean {
  return solveAll(puzzle, 2).length === 1;
}

// ---- Validation ------------------------------------------------------------

/** Full rule check of a completed grid (rules 1–4). */
export function isSolved(grid: Grid, size: number): boolean {
  for (const v of grid) if (v !== WHITE && v !== BLACK) return false;
  const seen = { row: new Set<number>(), col: new Set<number>() };
  for (const isRow of [true, false]) {
    for (let idx = 0; idx < size; idx++) {
      const w = fullWord(grid, size, isRow, idx)!;
      if (popcount(w) !== size / 2 || hasTriple(w, size)) return false;
      const set = isRow ? seen.row : seen.col;
      if (set.has(w)) return false;
      set.add(w);
    }
  }
  return true;
}
