// Board generator. Authors each board answer-first:
//
//   1. Build a full valid grid row-by-row: each row is drawn from the line
//      dictionary (balanced, triple-free), shuffled, and accepted only if it
//      keeps every column prefix legal — no column triple, no color over
//      n/2 — and repeats no earlier row. Column balance then comes free:
//      n cells with at most n/2 of each color is exactly n/2 of each.
//      Distinct columns are checked at the end; reroll when violated.
//   2. Greedily delete givens in random order, keeping a deletion only
//      while the engine still proves exactly ONE solution. What survives is
//      a locally-minimal clue set: putting any single given back in play as
//      an open cell makes the board ambiguous.
//
// Emits the RAW literals for src/puzzles.ts on stdout.
//
//   npm run generate

import {
  UNKNOWN,
  WHITE,
  BLACK,
  lineWords,
  hasUniqueSolution,
  isSolved,
  type Grid,
} from '../src/binairo';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(xs: readonly T[], rnd: () => number): T[] {
  const out = xs.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** A full valid grid: rows drawn from the dictionary, columns kept legal. */
function makeSolution(size: number, rnd: () => number): Grid {
  const words = lineWords(size);
  for (;;) {
    const rows: number[] = [];
    const ok = (function place(): boolean {
      if (rows.length === size) return true;
      const r = rows.length;
      for (const w of shuffled(words, rnd)) {
        if (rows.includes(w)) continue;
        let legal = true;
        for (let c = 0; c < size && legal; c++) {
          const v = (w >> c) & 1;
          let ones = v;
          for (const prev of rows) ones += (prev >> c) & 1;
          if (ones > size / 2 || r + 1 - ones > size / 2) legal = false;
          if (r >= 2 && ((rows[r - 1] >> c) & 1) === v && ((rows[r - 2] >> c) & 1) === v)
            legal = false;
        }
        if (!legal) continue;
        rows.push(w);
        if (place()) return true;
        rows.pop();
      }
      return false;
    })();
    if (!ok) continue;
    const grid = new Int8Array(size * size) as Grid;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) grid[r * size + c] = (rows[r] >> c) & 1 ? BLACK : WHITE;
    }
    // Row construction guarantees rules 1–3 and distinct rows; only column
    // distinctness can still fail.
    if (isSolved(grid, size)) return grid;
  }
}

function makeBoard(
  name: string,
  size: number,
  seed: number,
): { name: string; size: number; solution: Grid; givens: Grid; kept: number } {
  const rnd = mulberry32(seed);
  const solution = makeSolution(size, rnd);
  const givens = solution.slice() as Grid;
  let kept = size * size;
  for (const i of shuffled([...Array(size * size).keys()], rnd)) {
    const saved = givens[i];
    givens[i] = UNKNOWN;
    if (hasUniqueSolution({ size, givens })) {
      kept--;
    } else {
      givens[i] = saved;
    }
  }
  return { name, size, solution, givens, kept };
}

function gridStrings(size: number, grid: Grid): string[] {
  const out: string[] = [];
  for (let r = 0; r < size; r++) {
    let line = '';
    for (let c = 0; c < size; c++) {
      const v = grid[r * size + c];
      line += v === UNKNOWN ? '.' : v === WHITE ? '0' : '1';
    }
    out.push(line);
  }
  return out;
}

const SPECS: [string, number, number][] = [
  // name, size, seed
  ['Nibble', 6, 11],
  ['Flip', 6, 22],
  ['Byte', 8, 33],
  ['Parity', 8, 44],
  ['Register', 10, 55],
  ['Word', 12, 66],
];

for (const [name, size, seed] of SPECS) {
  const t0 = performance.now();
  const { solution, givens, kept } = makeBoard(name, size, seed);
  const ms = Math.round(performance.now() - t0);
  console.error(
    `${name}: ${size}x${size}, dictionary ${lineWords(size).length} words, ` +
      `${kept}/${size * size} givens kept, ${ms}ms`,
  );
  const g = gridStrings(size, givens)
    .map((l) => `      '${l}',`)
    .join('\n');
  const s = gridStrings(size, solution)
    .map((l) => `      '${l}',`)
    .join('\n');
  console.log(`  {
    name: '${name}',
    size: ${size},
    givens: [
${g}
    ],
    solution: [
${s}
    ],
  },`);
}
