// UI shell for the Binairo engine in ./binairo. The engine is pure; this
// file owns the SVG board, the black/white stone cycling, locked givens
// (marked with a small pin), live conflict highlighting (triples, color
// over quota, duplicated finished lines), the one-cell Hint, and the
// animated Solve.

import { UNKNOWN, WHITE, BLACK, isSolved, solve, type Puzzle, type Grid } from './binairo';
import { BOARDS } from './puzzles';

const SVGNS = 'http://www.w3.org/2000/svg';

const boardEl = document.getElementById('board') as unknown as SVGSVGElement;
const statusEl = document.getElementById('status') as HTMLSpanElement;
const puzzleEl = document.getElementById('puzzle') as HTMLSelectElement;
const hintBtn = document.getElementById('hint') as HTMLButtonElement;
const solveBtn = document.getElementById('solve') as HTMLButtonElement;
const clearBtn = document.getElementById('clear') as HTMLButtonElement;

BOARDS.forEach((b, i) => {
  const opt = document.createElement('option');
  opt.value = String(i);
  opt.textContent = `${b.name} · ${b.puzzle.size}×${b.puzzle.size}`;
  puzzleEl.appendChild(opt);
});

const START_MSG = 'Never three alike in a line, every line half and half, no two lines twins.';

let puzzle: Puzzle = BOARDS[0].puzzle;
let size = puzzle.size;
let values: Grid = new Int8Array(0) as Grid;
let solution: Grid | null = null;
let cell = 52;
let pad = 10;
let animating = false;
let hintedCell = -1;

let rectEls: SVGRectElement[] = [];
let stoneEls: SVGCircleElement[] = [];
let pinEls: (SVGCircleElement | null)[] = [];

function el<K extends keyof SVGElementTagNameMap>(
  name: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVGNS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

function pos(i: number): { x: number; y: number } {
  return { x: pad + (i % size) * cell, y: pad + Math.floor(i / size) * cell };
}

function load(i: number) {
  puzzle = BOARDS[i].puzzle;
  size = puzzle.size;
  solution = null;
  values = puzzle.givens.slice() as Grid;
  hintedCell = -1;
  cell = Math.max(36, Math.min(56, Math.floor(480 / size)));
  pad = 10;
  buildBoard();
  setStatus(START_MSG);
  paint();
}

function setStatus(text: string, cls = '') {
  statusEl.textContent = text;
  statusEl.className = cls;
}

function buildBoard() {
  const w = size * cell + pad * 2;
  boardEl.setAttribute('viewBox', `0 0 ${w} ${w}`);
  boardEl.setAttribute('width', String(w));
  boardEl.setAttribute('height', String(w));
  boardEl.replaceChildren();
  boardEl.classList.remove('won');

  const N = size * size;
  rectEls = new Array(N);
  stoneEls = new Array(N);
  pinEls = new Array(N).fill(null);

  for (let i = 0; i < N; i++) {
    const { x, y } = pos(i);
    const given = puzzle.givens[i] !== UNKNOWN;
    const rect = el('rect', {
      x: x + 1,
      y: y + 1,
      width: cell - 2,
      height: cell - 2,
      rx: 7,
      class: given ? 'cell given' : 'cell',
    });
    if (!given) rect.addEventListener('click', () => cycle(i));
    boardEl.appendChild(rect);
    rectEls[i] = rect;

    const stone = el('circle', {
      cx: x + cell / 2,
      cy: y + cell / 2,
      r: cell * 0.33,
      class: 'stone',
    });
    boardEl.appendChild(stone);
    stoneEls[i] = stone;

    if (given) {
      const pin = el('circle', { cx: x + cell / 2, cy: y + cell / 2, r: cell * 0.06, class: 'pin' });
      boardEl.appendChild(pin);
      pinEls[i] = pin;
    }
  }

  boardEl.appendChild(
    el('rect', { x: pad, y: pad, width: size * cell, height: size * cell, rx: 8, class: 'frame' }),
  );
}

type Kind = 'triple' | 'count' | 'twin';

/** Rule-breaking cells right now, with the first broken rule for the status line. */
function conflicts(): { cells: Set<number>; kind: Kind | null } {
  const cells = new Set<number>();
  let kind: Kind | null = null;
  const found = (k: Kind) => {
    if (kind === null) kind = k;
  };
  const idx = (isRow: boolean, line: number, p: number) =>
    isRow ? line * size + p : p * size + line;

  for (const isRow of [true, false]) {
    for (let line = 0; line < size; line++) {
      // triples
      for (let p = 0; p + 2 < size; p++) {
        const a = values[idx(isRow, line, p)];
        if (a === UNKNOWN) continue;
        if (a === values[idx(isRow, line, p + 1)] && a === values[idx(isRow, line, p + 2)]) {
          cells.add(idx(isRow, line, p));
          cells.add(idx(isRow, line, p + 1));
          cells.add(idx(isRow, line, p + 2));
          found('triple');
        }
      }
      // a color over quota
      for (const color of [WHITE, BLACK]) {
        let n = 0;
        for (let p = 0; p < size; p++) if (values[idx(isRow, line, p)] === color) n++;
        if (n > size / 2) {
          for (let p = 0; p < size; p++) {
            if (values[idx(isRow, line, p)] === color) cells.add(idx(isRow, line, p));
          }
          found('count');
        }
      }
      // duplicated finished lines
      for (let other = 0; other < line; other++) {
        let equal = true;
        for (let p = 0; p < size && equal; p++) {
          const a = values[idx(isRow, line, p)];
          if (a === UNKNOWN || a !== values[idx(isRow, other, p)]) equal = false;
        }
        if (equal) {
          for (let p = 0; p < size; p++) {
            cells.add(idx(isRow, line, p));
            cells.add(idx(isRow, other, p));
          }
          found('twin');
        }
      }
    }
  }
  return { cells, kind };
}

const KIND_MSG: Record<Kind, string> = {
  triple: 'Highlighted cells make three alike in a line.',
  count: 'A highlighted line holds more than half of one color.',
  twin: 'Two highlighted lines are identical twins.',
};

function paint() {
  const bad = conflicts();
  for (let i = 0; i < values.length; i++) {
    stoneEls[i].classList.toggle('black', values[i] === BLACK);
    stoneEls[i].classList.toggle('white', values[i] === WHITE);
    stoneEls[i].style.display = values[i] === UNKNOWN ? 'none' : '';
    rectEls[i].classList.toggle('bad', bad.cells.has(i));
    rectEls[i].classList.toggle('hinted', i === hintedCell);
  }

  const complete = !values.includes(UNKNOWN);
  const won = bad.cells.size === 0 && complete && isSolved(values, size);
  if (won) {
    boardEl.classList.add('won');
    setStatus('Solved — balanced, triple-free, and no line repeats ✔', 'win');
  } else {
    boardEl.classList.remove('won');
    if (bad.kind) setStatus(KIND_MSG[bad.kind], 'bad');
    else if (statusEl.classList.contains('win')) setStatus('');
  }
}

function cycle(i: number) {
  if (animating || puzzle.givens[i] !== UNKNOWN) return;
  values[i] = values[i] === UNKNOWN ? BLACK : values[i] === BLACK ? WHITE : UNKNOWN;
  hintedCell = -1;
  paint();
}

function getSolution(): Grid | null {
  if (!solution) solution = solve(puzzle);
  return solution;
}

// ---- Hint: fix one wrong cell, or reveal one stone --------------------------

function hint() {
  if (animating) return;
  hintedCell = -1;
  const sol = getSolution();
  if (!sol) {
    setStatus('This board has no unique solution.', 'bad');
    return;
  }
  for (let i = 0; i < values.length; i++) {
    if (values[i] !== UNKNOWN && values[i] !== sol[i]) {
      values[i] = sol[i];
      hintedCell = i;
      paint();
      setStatus('Flipped a stone you placed — it was wrong.');
      return;
    }
  }
  for (let i = 0; i < values.length; i++) {
    if (values[i] === UNKNOWN) {
      values[i] = sol[i];
      hintedCell = i;
      paint();
      setStatus('Placed one stone for you.');
      return;
    }
  }
  setStatus('The board is already full — and right.');
}

// ---- Solve: sweep the stones in, row by row ---------------------------------

function runSolve() {
  if (animating) return;
  hintedCell = -1;
  const sol = getSolution();
  if (!sol) {
    setStatus('This board has no unique solution.', 'bad');
    return;
  }
  values = puzzle.givens.slice() as Grid;
  paint();
  animating = true;
  setStatus('Thinking in whole lines…');

  const open: number[] = [];
  for (let i = 0; i < sol.length; i++) if (values[i] === UNKNOWN) open.push(i);
  let k = 0;
  const perStep = Math.max(1, Math.ceil(open.length / 24));
  const step = () => {
    if (k >= open.length) {
      animating = false;
      paint();
      return;
    }
    for (let j = 0; j < perStep && k < open.length; j++, k++) values[open[k]] = sol[open[k]];
    paint();
    setTimeout(step, 45);
  };
  step();
}

puzzleEl.addEventListener('change', () => load(Number(puzzleEl.value)));
hintBtn.addEventListener('click', hint);
solveBtn.addEventListener('click', runSolve);
clearBtn.addEventListener('click', () => {
  if (animating) return;
  values = puzzle.givens.slice() as Grid;
  hintedCell = -1;
  setStatus(START_MSG);
  paint();
});

load(0);
