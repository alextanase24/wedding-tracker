/** Limitele poziției unei mese pe plan, în procente, ca masa să rămână vizibilă. */
export const TABLE_POSITION_MIN = 2;
export const TABLE_POSITION_MAX = 98;

/** Poziția limitată a unei mese pe plan. */
export interface TablePosition {
  x: number;
  y: number;
}

/** Încadrează poziția mesei în 2..98; valorile nefinite devin limita minimă. */
export function clampTablePosition(x: number, y: number): TablePosition {
  return { x: clampPercent(x), y: clampPercent(y) };
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) {
    return TABLE_POSITION_MIN;
  }
  return Math.min(TABLE_POSITION_MAX, Math.max(TABLE_POSITION_MIN, value));
}
