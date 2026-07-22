import { describe, it, expect } from 'vitest';
import {
  UNKNOWN,
  WHITE,
  BLACK,
  hasTriple,
  lineWords,
  candidates,
  propagate,
  solve,
  solveAll,
  hasUniqueSolution,
  isSolved,
  type Grid,
  type Puzzle,
} from './binairo';
import { BOARDS, parseBoard, type Raw } from './puzzles';

function grid(rows: string[]): Grid {
  const size = rows.length;
  const g = new Int8Array(size * size) as Grid;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const ch = rows[r][c];
      g[r * size + c] = ch === '.' ? UNKNOWN : ch === '0' ? WHITE : BLACK;
    }
  }
  return g;
}

function rows(g: Grid, size: number): string[] {
  const out: string[] = [];
  for (let r = 0; r < size; r++) {
    let line = '';
    for (let c = 0; c < size; c++) {
      const v = g[r * size + c];
      line += v === UNKNOWN ? '.' : String(v);
    }
    out.push(line);
  }
  return out;
}

describe('lineWords', () => {
  it('matches a brute-force enumeration for n = 4, 6, 8', () => {
    for (const n of [4, 6, 8]) {
      const brute: number[] = [];
      for (let w = 0; w < 1 << n; w++) {
        const bits = [...Array(n)].map((_, p) => (w >> p) & 1);
        const ones = bits.reduce((a, b) => a + b, 0);
        const triple = bits.some((b, i) => i >= 2 && bits[i - 1] === b && bits[i - 2] === b);
        if (ones === n / 2 && !triple) brute.push(w);
      }
      expect(lineWords(n)).toEqual(brute);
    }
  });

  it('has the expected sizes', () => {
    // central binomial C(n, n/2) minus the words with a triple
    expect(lineWords(4).length).toBe(6);
    expect(lineWords(6).length).toBe(14);
    expect(lineWords(8).length).toBe(34);
    expect(lineWords(10).length).toBe(84);
    expect(lineWords(12).length).toBe(208);
  });

  it('hasTriple sees runs anywhere in the word', () => {
    expect(hasTriple(0b000110, 6)).toBe(true); // three trailing 0s? bits 3,4,5 are 0
    expect(hasTriple(0b111000 >> 0, 6)).toBe(true);
    expect(hasTriple(0b010101, 6)).toBe(false);
    expect(hasTriple(0b0111, 4)).toBe(true);
  });
});

describe('isSolved', () => {
  const good = ['0011', '1100', '0101', '1010'];
  it('accepts a valid grid', () => {
    expect(isSolved(grid(good), 4)).toBe(true);
  });
  it('rejects incomplete grids', () => {
    expect(isSolved(grid(['0011', '1100', '0101', '101.']), 4)).toBe(false);
  });
  it('rejects an unbalanced line', () => {
    expect(isSolved(grid(['0011', '1101', '0100', '1010']), 4)).toBe(false);
  });
  it('rejects a column triple', () => {
    // rows legal, but column 0 starts 0,0,0
    expect(isSolved(grid(['0011', '0110', '0101', '1010']), 4)).toBe(false);
  });
  it('rejects duplicate rows and duplicate columns', () => {
    expect(isSolved(grid(['0101', '1010', '0101', '1010']), 4)).toBe(false);
    // six distinct valid rows, every column balanced and triple-free,
    // but columns 0 and 3 are identical
    expect(
      isSolved(grid(['110100', '101100', '010011', '011010', '100101', '001011']), 6),
    ).toBe(false);
  });
});

describe('propagate = the whole trick catalog as one projection', () => {
  it('sandwich: 1_1 forces a 0 between', () => {
    const g = grid(['1.1...', '......', '......', '......', '......', '......']);
    expect(propagate(g, 6)).toBe(true);
    expect(g[1]).toBe(WHITE);
  });

  it('pair: 11 forces 0s on both flanks', () => {
    const g = grid(['.11...', '......', '......', '......', '......', '......']);
    expect(propagate(g, 6)).toBe(true);
    expect(g[0]).toBe(WHITE);
    expect(g[3]).toBe(WHITE);
  });

  it('counting: a color at quota turns the rest of the line over', () => {
    const g = grid(['1.1..1', '......', '......', '......', '......', '......']);
    expect(propagate(g, 6)).toBe(true);
    expect(rows(g, 6)[0]).toBe('101001');
  });

  it('works down columns too', () => {
    const g = grid(['1.....', '1.....', '......', '......', '......', '......']);
    expect(propagate(g, 6)).toBe(true);
    expect(g[2 * 6]).toBe(WHITE); // pair in column 0
  });

  it('no-duplicate-rows: a finished twin forces the swap', () => {
    // Row 0 is finished. Row 1 agrees with it everywhere except two open
    // cells whose dictionary fills are exactly {copy of row 0, the swap} —
    // alldifferent kills the copy, forcing the swap.
    const g = grid(['0101', '0..1', '....', '....']);
    expect(propagate(g, 4)).toBe(true);
    expect(g[5]).toBe(WHITE);
    expect(g[6]).toBe(BLACK);
  });

  it('detects a contradiction (three in a row already placed)', () => {
    const g = grid(['111...', '......', '......', '......', '......', '......']);
    expect(propagate(g, 6)).toBe(false);
  });

  it('detects duplicated finished lines', () => {
    const g = grid(['0101', '0101', '....', '....']);
    expect(propagate(g, 4)).toBe(false);
  });
});

describe('candidates', () => {
  it('filters by fixed cells and by spent words', () => {
    const g = grid(['0011', '....', '....', '....']);
    const c1 = candidates(g, 4, true, 1);
    expect(c1.length).toBe(5); // dictionary 6 minus the spent word
    const open = candidates(g, 4, true, 2);
    expect(open).toEqual(c1);
  });
});

describe('search', () => {
  it('an empty 4x4 board has many solutions', () => {
    const p: Puzzle = { size: 4, givens: new Int8Array(16).fill(UNKNOWN) as Grid };
    expect(solveAll(p, 5).length).toBe(5);
    expect(hasUniqueSolution(p)).toBe(false);
    expect(solve(p)).toBeNull();
  });

  it('an unsolvable board yields nothing', () => {
    const p: Puzzle = { size: 4, givens: grid(['11.1', '....', '....', '....']) };
    expect(solveAll(p, 2).length).toBe(0);
  });

  it('solutions found by search pass the full rule check', () => {
    const p: Puzzle = { size: 6, givens: new Int8Array(36).fill(UNKNOWN) as Grid };
    for (const s of solveAll(p, 4)) expect(isSolved(s, 6)).toBe(true);
  });
});

describe('bundled boards', () => {
  it('ships six boards with unique names', () => {
    expect(BOARDS.length).toBe(6);
    expect(new Set(BOARDS.map((b) => b.name)).size).toBe(6);
  });

  for (const board of BOARDS) {
    describe(board.name, () => {
      const { size } = board.puzzle;

      it('stores a valid solution consistent with its givens', () => {
        expect(isSolved(board.solution, size)).toBe(true);
        for (let i = 0; i < size * size; i++) {
          const v = board.puzzle.givens[i];
          if (v !== UNKNOWN) expect(board.solution[i]).toBe(v);
        }
      });

      it('is solved uniquely to exactly the stored solution', () => {
        const sols = solveAll(board.puzzle, 2);
        expect(sols.length).toBe(1);
        expect(rows(sols[0], size)).toEqual(rows(board.solution, size));
      });

      it('every given is load-bearing: removing any one breaks uniqueness', () => {
        for (let i = 0; i < size * size; i++) {
          if (board.puzzle.givens[i] === UNKNOWN) continue;
          const givens = board.puzzle.givens.slice() as Grid;
          givens[i] = UNKNOWN;
          expect(solveAll({ size, givens }, 2).length).toBe(2);
        }
      });
    });
  }
});

describe('parseBoard', () => {
  it('rejects malformed boards', () => {
    const raw: Raw = { name: 'x', size: 4, givens: ['....'], solution: ['0011'] };
    expect(() => parseBoard(raw)).toThrow(/row count/);
    expect(() =>
      parseBoard({
        name: 'x',
        size: 4,
        givens: ['....', '....', '....', '...'],
        solution: ['0011', '1100', '0101', '1010'],
      }),
    ).toThrow(/wrong length/);
    expect(() =>
      parseBoard({
        name: 'x',
        size: 4,
        givens: ['....', '....', '....', '....'],
        solution: ['0011', '1100', '0101', '10.0'],
      }),
    ).toThrow(/char/);
  });
});
