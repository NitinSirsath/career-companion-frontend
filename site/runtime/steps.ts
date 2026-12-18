import { noMotion, whenSeen } from './motion.ts';

/** One cell's piece takes about this long to land before the next cell starts. */
const TURN = 1100;
/** A cell stays lit a little past its turn, so the light hands over softly. */
const LIT = 1700;

/**
 * Numbered steps (owner, 17-18 Dec 2026): side by side, the cells of a `[data-steps]` list land one
 * after another, each lit for its turn, so the eye reads 1, 2, 3. `data-steps` may give the turn in
 * milliseconds, for cells whose piece does not play. Stacked (tablet, phone), each cell lands when it
 * comes into view. Reduced motion shows all of them at once.
 */
export function startSteps(): void {
  document.querySelectorAll<HTMLElement>('[data-steps]').forEach(run);
}

function run(grid: HTMLElement): void {
  const cells = [...grid.children] as HTMLElement[];
  if (noMotion) return cells.forEach((cell) => cell.classList.add('in'));
  const turn = Number(grid.dataset.steps) || TURN;
  grid.classList.add('st-seq');
  const land = (cell: HTMLElement) => {
    cell.classList.add('in', 'lit');
    setTimeout(() => cell.classList.remove('lit'), turn + LIT - TURN);
  };
  if (!matchMedia('(min-width: 1024px)').matches)
    return cells.forEach((cell) => whenSeen(cell, () => land(cell), 0.3));
  whenSeen(grid, () => cells.forEach((cell, i) => setTimeout(() => land(cell), i * turn)), 0.4);
}
