// The bundled boards. Each is authored answer-first: tools/generate.mts
// builds a full valid grid row-by-row out of the line dictionary, then
// greedily deletes givens in random order while the engine still proves
// exactly one solution. The surviving givens are emitted here together with
// the grid they came from, and src/binairo.test.ts re-solves every board
// and asserts it recovers exactly that grid.

import { UNKNOWN, WHITE, BLACK, type Puzzle, type Grid } from './binairo';

export interface Board {
  name: string;
  puzzle: Puzzle;
  /** the solved grid: WHITE / BLACK everywhere. */
  solution: Grid;
}

export interface Raw {
  name: string;
  size: number;
  /** size strings of size chars: '.' = open, '0' = white, '1' = black. */
  givens: string[];
  /** size strings of size chars, all '0'/'1'. */
  solution: string[];
}

/** Parse the compact strings into a puzzle and its solution. */
export function parseBoard(raw: Raw): Board {
  const { name, size } = raw;
  const bad = (what: string): never => {
    throw new Error(`board "${name}": ${what}`);
  };
  const parse = (lines: string[], allowOpen: boolean, which: string): Grid => {
    if (lines.length !== size) bad(`${which} row count`);
    const grid = new Int8Array(size * size) as Grid;
    for (let r = 0; r < size; r++) {
      if (lines[r].length !== size) bad(`${which} row ${r} wrong length`);
      for (let c = 0; c < size; c++) {
        const ch = lines[r][c];
        if (ch === '0') grid[r * size + c] = WHITE;
        else if (ch === '1') grid[r * size + c] = BLACK;
        else if (ch === '.' && allowOpen) grid[r * size + c] = UNKNOWN;
        else bad(`${which} char "${ch}"`);
      }
    }
    return grid;
  };
  return {
    name,
    puzzle: { size, givens: parse(raw.givens, true, 'givens') },
    solution: parse(raw.solution, false, 'solution'),
  };
}

export const RAW_BOARDS: Raw[] = [
  {
    name: 'Nibble',
    size: 6,
    givens: [
      '.0....',
      '...0..',
      '.11.1.',
      '....1.',
      '......',
      '.....1',
    ],
    solution: [
      '100110',
      '101001',
      '011010',
      '010110',
      '100101',
      '011001',
    ],
  },
  {
    name: 'Flip',
    size: 6,
    givens: [
      '.....0',
      '.1..1.',
      '..00..',
      '1.....',
      '...0..',
      '......',
    ],
    solution: [
      '101100',
      '011010',
      '010011',
      '100101',
      '101010',
      '010101',
    ],
  },
  {
    name: 'Byte',
    size: 8,
    givens: [
      '......0.',
      '..00.1..',
      '.......1',
      '1..0..0.',
      '.0..1...',
      '........',
      '..00.1..',
      '1.......',
    ],
    solution: [
      '00110101',
      '11001100',
      '01010011',
      '10101100',
      '00101011',
      '11010010',
      '01001101',
      '10110010',
    ],
  },
  {
    name: 'Parity',
    size: 8,
    givens: [
      '.0......',
      '.....1..',
      '0.0.0...',
      '..0..11.',
      '1.......',
      '.......1',
      '0.....0.',
      '......0.',
    ],
    solution: [
      '10100110',
      '10101100',
      '01010011',
      '01010110',
      '10101001',
      '10010011',
      '01101100',
      '01011001',
    ],
  },
  {
    name: 'Register',
    size: 10,
    givens: [
      '......0...',
      '..0.1..1.1',
      '.....0..0.',
      '00..0..1..',
      '.........1',
      '0.......0.',
      '1..0.....1',
      '..........',
      '..00......',
      '..0..0.1..',
    ],
    solution: [
      '1011010010',
      '0100110101',
      '1101001001',
      '0011010110',
      '1010101001',
      '0101101100',
      '1010010011',
      '0011011010',
      '0100101101',
      '1100100110',
    ],
  },
  {
    name: 'Word',
    size: 12,
    givens: [
      '..00......00',
      '1...10..0...',
      '.0......0..1',
      '..........0.',
      '11.......0..',
      '...00.......',
      '...1.1.....0',
      '0.....1.1.0.',
      '..0....0..0.',
      '.........1..',
      '.1.1.0.0..0.',
      '....10......',
    ],
    solution: [
      '110011001100',
      '110010110010',
      '001101010011',
      '001101001101',
      '110010101010',
      '101001010101',
      '001101011010',
      '010110101001',
      '110010100101',
      '001101010110',
      '110100101001',
      '001010110110',
    ],
  },
];

export const BOARDS: Board[] = RAW_BOARDS.map(parseBoard);
