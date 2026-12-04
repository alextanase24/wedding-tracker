import { clampTablePosition, TablePosition } from './table-position.util';

function arrangeColumns(count: number): number {
  return Math.min(4, Math.max(1, Math.ceil(Math.sqrt(count))));
}

/**
 * Pozițiile unei grile deterministe, în ordinea meselor: coloane cât mai
 * pătrate, răspândite uniform în caseta 12..88 (o singură coloană/rând → 50).
 */
export function autoArrangePositions(count: number): TablePosition[] {
  if (count <= 0) {
    return [];
  }
  const columns: number = arrangeColumns(count);
  const rows: number = Math.ceil(count / columns);
  const positions: TablePosition[] = [];
  for (let index = 0; index < count; index += 1) {
    const column: number = index % columns;
    const row: number = Math.floor(index / columns);
    const x: number = columns === 1 ? 50 : 12 + (76 * column) / (columns - 1);
    const y: number = rows === 1 ? 50 : 12 + (76 * row) / (rows - 1);
    positions.push(clampTablePosition(round2(x), round2(y)));
  }
  return positions;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
