import { clampTablePosition } from './table-position.util';

describe('clampTablePosition', () => {
  it('păstrează pozițiile din interval', () => {
    expect(clampTablePosition(40, 60)).toEqual({ x: 40, y: 60 });
  });

  it('limitează la 2..98', () => {
    expect(clampTablePosition(-5, 120)).toEqual({ x: 2, y: 98 });
    expect(clampTablePosition(0, 100)).toEqual({ x: 2, y: 98 });
    expect(clampTablePosition(2, 98)).toEqual({ x: 2, y: 98 });
  });

  it('tratează valorile nefinite ca limita minimă', () => {
    expect(clampTablePosition(Number.NaN, Number.POSITIVE_INFINITY)).toEqual({ x: 2, y: 2 });
  });
});
