import { clampTablePosition, TablePosition } from './table-position.util';

/** O masă redusă la datele necesare pentru ghidaje. */
export interface PlanGuideTable {
  readonly id: number;
  readonly posX: number;
  readonly posY: number;
}

/** Axele de aliniere ale planului: pozițiile celorlalte mese plus centrul. */
export interface PlanGuides {
  readonly xs: readonly number[];
  readonly ys: readonly number[];
}

/** Poziția după lipire și ghidajul atins pe fiecare axă (`null` dacă nu s-a lipit). */
export interface PlanSnap {
  readonly x: number;
  readonly y: number;
  readonly guideX: number | null;
  readonly guideY: number | null;
}

/** Pragul implicit de lipire, în procente față de plan. */
export const PLAN_SNAP_THRESHOLD = 1.5;

const CENTRE = 50;

function uniqueSorted(values: number[]): number[] {
  return Array.from(new Set(values)).sort((a: number, b: number) => a - b);
}

/** Axele celorlalte mese plus centrul planului, fără duplicate și sortate. */
export function collectPlanGuides(
  tables: readonly PlanGuideTable[],
  activeId: number,
): PlanGuides {
  const xs: number[] = [CENTRE];
  const ys: number[] = [CENTRE];
  for (const table of tables) {
    if (table.id === activeId) {
      continue;
    }
    xs.push(table.posX);
    ys.push(table.posY);
  }
  return { xs: uniqueSorted(xs), ys: uniqueSorted(ys) };
}

/** Cel mai apropiat ghidaj din prag; la egalitate câștigă valoarea mai mică. */
function nearestGuide(guides: readonly number[], raw: number, threshold: number): number | null {
  let best: number | null = null;
  let bestDistance: number = Number.POSITIVE_INFINITY;
  for (const guide of guides) {
    const distance: number = Math.abs(guide - raw);
    if (distance > threshold || distance >= bestDistance) {
      continue;
    }
    best = guide;
    bestDistance = distance;
  }
  return best;
}

/** Lipește fiecare axă de cel mai apropiat ghidaj aflat în prag, apoi limitează la 2..98. */
export function snapPlanPosition(
  rawX: number,
  rawY: number,
  guides: PlanGuides,
  threshold: number = PLAN_SNAP_THRESHOLD,
): PlanSnap {
  const guideX: number | null = nearestGuide(guides.xs, rawX, threshold);
  const guideY: number | null = nearestGuide(guides.ys, rawY, threshold);
  const position: TablePosition = clampTablePosition(guideX ?? rawX, guideY ?? rawY);
  return { x: position.x, y: position.y, guideX, guideY };
}
