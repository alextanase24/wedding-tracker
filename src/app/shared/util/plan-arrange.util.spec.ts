import { autoArrangePositions } from './plan-arrange.util';
import { TablePosition } from './table-position.util';

const COUNTS: readonly number[] = [0, 1, 2, 3, 5, 9, 12];

describe('autoArrangePositions', () => {
  it('fără mese întoarce o listă goală', () => {
    expect(autoArrangePositions(0)).toEqual([]);
  });

  it('o singură masă stă în centrul planului', () => {
    expect(autoArrangePositions(1)).toEqual([{ x: 50, y: 50 }]);
  });

  it('două mese stau pe un singur rând', () => {
    expect(autoArrangePositions(2)).toEqual([
      { x: 12, y: 50 },
      { x: 88, y: 50 },
    ]);
  });

  it.each(COUNTS)('ține %i mese în limitele 2..98', (count: number) => {
    for (const position of autoArrangePositions(count)) {
      expect(position.x).toBeGreaterThanOrEqual(2);
      expect(position.x).toBeLessThanOrEqual(98);
      expect(position.y).toBeGreaterThanOrEqual(2);
      expect(position.y).toBeLessThanOrEqual(98);
    }
  });

  it.each(COUNTS)('dă %i poziții unice, în ordinea meselor', (count: number) => {
    const positions: TablePosition[] = autoArrangePositions(count);
    expect(positions).toHaveLength(count);
    expect(new Set(positions.map((position) => `${position.x},${position.y}`)).size).toBe(count);
  });

  it('este determinist', () => {
    expect(autoArrangePositions(9)).toEqual(autoArrangePositions(9));
  });

  it('12 mese se așază pe 4 coloane și 3 rânduri', () => {
    const positions: TablePosition[] = autoArrangePositions(12);
    expect(new Set(positions.map((position) => position.x)).size).toBe(4);
    expect(new Set(positions.map((position) => position.y)).size).toBe(3);
  });
});
