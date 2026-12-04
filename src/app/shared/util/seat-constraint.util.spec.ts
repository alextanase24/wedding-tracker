import { computeSeatLayout, SeatPoint, TableShape } from './seat-layout.util';
import { constrainSeatPosition, seatTrackAt } from './seat-constraint.util';

const SHAPES: readonly TableShape[] = ['round', 'oval', 'square', 'rectangle', 'head'];
const SEAT_COUNTS: readonly number[] = [2, 10, 20];
const CENTER = 50;
const RADIUS = 40;
const SEMI_AXIS_X = 45;
const SEMI_AXIS_Y = 28;
const MARGIN = 10;

/** Puncte brute: centru, colțuri, mult în afara containerului. */
const RAW_POINTS: readonly SeatPoint[] = [
  { x: 50, y: 50 },
  { x: 0, y: 0 },
  { x: 100, y: 100 },
  { x: 50, y: -40 },
  { x: 140, y: 50 },
  { x: -20, y: 30 },
];

/** Punctele unei grile, ca invariantul să acopere tot planul. */
function gridPoints(): SeatPoint[] {
  const points: SeatPoint[] = [];
  for (let x = -30; x <= 130; x += 20) {
    for (let y = -30; y <= 130; y += 20) {
      points.push({ x, y });
    }
  }
  return points;
}

/** Distanța față de centrul containerului. */
function distanceFromCenter(point: SeatPoint): number {
  return Math.hypot(point.x - CENTER, point.y - CENTER);
}

/** Ecuația elipsei, 1 pentru un punct de pe contur. */
function ellipseValue(point: SeatPoint): number {
  return Math.hypot((point.x - CENTER) / SEMI_AXIS_X, (point.y - CENTER) / SEMI_AXIS_Y);
}

/** Verifică plaja 0..100 și idempotența. */
function expectBoundedAndIdempotent(shape: TableShape, point: SeatPoint): void {
  expect(point.x).toBeGreaterThanOrEqual(0);
  expect(point.x).toBeLessThanOrEqual(100);
  expect(point.y).toBeGreaterThanOrEqual(0);
  expect(point.y).toBeLessThanOrEqual(100);
  expect(constrainSeatPosition(shape, point.x, point.y)).toEqual(point);
}

describe('constrainSeatPosition', () => {
  describe('round', () => {
    it('centrul corpului ajunge pe inel, nu în corp', () => {
      const point: SeatPoint = constrainSeatPosition('round', CENTER, CENTER);
      expect(distanceFromCenter(point)).toBeCloseTo(RADIUS, 9);
    });

    it('orice punct brut păstrează aceeași rază și rămâne în 0..100', () => {
      for (const raw of RAW_POINTS) {
        const point: SeatPoint = constrainSeatPosition('round', raw.x, raw.y);
        expect(distanceFromCenter(point)).toBeCloseTo(RADIUS, 9);
        expectBoundedAndIdempotent('round', point);
      }
    });

    it('invariant pe grilă', () => {
      for (const raw of gridPoints()) {
        const point: SeatPoint = constrainSeatPosition('round', raw.x, raw.y);
        expect(distanceFromCenter(point)).toBeCloseTo(RADIUS, 9);
        expectBoundedAndIdempotent('round', point);
      }
    });
  });

  describe('oval', () => {
    it('centrul corpului ajunge pe elipsă, nu în corp', () => {
      const point: SeatPoint = constrainSeatPosition('oval', CENTER, CENTER);
      expect(ellipseValue(point)).toBeCloseTo(1, 9);
    });

    it('orice punct brut ajunge pe elipsă și rămâne în 0..100', () => {
      for (const raw of RAW_POINTS) {
        const point: SeatPoint = constrainSeatPosition('oval', raw.x, raw.y);
        expect(ellipseValue(point)).toBeCloseTo(1, 9);
        expectBoundedAndIdempotent('oval', point);
      }
    });

    it('invariant pe grilă', () => {
      for (const raw of gridPoints()) {
        const point: SeatPoint = constrainSeatPosition('oval', raw.x, raw.y);
        expect(ellipseValue(point)).toBeCloseTo(1, 9);
        expectBoundedAndIdempotent('oval', point);
      }
    });
  });

  describe('square', () => {
    it('punctul de lângă marginea dreaptă trece pe latura dreaptă', () => {
      expect(constrainSeatPosition('square', 85, 50)).toEqual({ x: 90, y: 50 });
    });

    it('punctul de lângă marginea de jos trece pe latura de jos', () => {
      expect(constrainSeatPosition('square', 50, 85)).toEqual({ x: 50, y: 90 });
    });

    it('dincolo de colț schimbă latura și se oprește la capătul ei', () => {
      expect(constrainSeatPosition('square', 95, 80)).toEqual({ x: 90, y: 80 });
      expect(constrainSeatPosition('square', 100, 100)).toEqual({ x: 90, y: 80 });
      expect(constrainSeatPosition('square', 0, 0)).toEqual({ x: 20, y: 10 });
    });

    it('orice punct brut stă pe o latura la offset fix, în plaja laturii', () => {
      for (const raw of RAW_POINTS) {
        const point: SeatPoint = constrainSeatPosition('square', raw.x, raw.y);
        const onVertical: boolean = point.x === MARGIN || point.x === 100 - MARGIN;
        const onHorizontal: boolean = point.y === MARGIN || point.y === 100 - MARGIN;
        expect(onVertical || onHorizontal).toBe(true);
        if (onHorizontal) {
          expect(point.x).toBeGreaterThanOrEqual(20);
          expect(point.x).toBeLessThanOrEqual(80);
        } else {
          expect(point.y).toBeGreaterThanOrEqual(20);
          expect(point.y).toBeLessThanOrEqual(80);
        }
        expectBoundedAndIdempotent('square', point);
      }
    });

    it('invariant pe grilă', () => {
      for (const raw of gridPoints()) {
        const point: SeatPoint = constrainSeatPosition('square', raw.x, raw.y);
        expectBoundedAndIdempotent('square', point);
      }
    });
  });

  describe('rectangle', () => {
    it('deasupra mesei merge pe latura de sus, sub masă pe cea de jos', () => {
      expect(constrainSeatPosition('rectangle', 50, 0)).toEqual({ x: 50, y: 10 });
      expect(constrainSeatPosition('rectangle', 50, 100)).toEqual({ x: 50, y: 90 });
    });

    it('dincolo de capete se oprește la capătul laturii', () => {
      expect(constrainSeatPosition('rectangle', 0, 0)).toEqual({ x: 8, y: 10 });
      expect(constrainSeatPosition('rectangle', 100, 100)).toEqual({ x: 92, y: 90 });
      expect(constrainSeatPosition('rectangle', -50, 50)).toEqual({ x: 8, y: 10 });
    });

    it('y rămâne exact la offset, x în plaja laturii', () => {
      for (const raw of RAW_POINTS) {
        const point: SeatPoint = constrainSeatPosition('rectangle', raw.x, raw.y);
        expect([10, 90]).toContain(point.y);
        expect(point.x).toBeGreaterThanOrEqual(8);
        expect(point.x).toBeLessThanOrEqual(92);
        expectBoundedAndIdempotent('rectangle', point);
      }
    });

    it('invariant pe grilă', () => {
      for (const raw of gridPoints()) {
        const point: SeatPoint = constrainSeatPosition('rectangle', raw.x, raw.y);
        expect([10, 90]).toContain(point.y);
        expectBoundedAndIdempotent('rectangle', point);
      }
    });
  });

  describe('head', () => {
    it('rămâne pe rândul unic, în plaja rândului', () => {
      for (const raw of RAW_POINTS) {
        const point: SeatPoint = constrainSeatPosition('head', raw.x, raw.y);
        expect(point.y).toBe(50);
        expect(point.x).toBeGreaterThanOrEqual(5);
        expect(point.x).toBeLessThanOrEqual(95);
        expectBoundedAndIdempotent('head', point);
      }
    });

    it('invariant pe grilă', () => {
      for (const raw of gridPoints()) {
        const point: SeatPoint = constrainSeatPosition('head', raw.x, raw.y);
        expect(point.y).toBe(50);
        expectBoundedAndIdempotent('head', point);
      }
    });
  });

  it('locurile alinierii automate sunt deja valide', () => {
    for (const shape of SHAPES) {
      for (const seats of SEAT_COUNTS) {
        for (const seat of computeSeatLayout(shape, seats).seats) {
          expect(constrainSeatPosition(shape, seat.x, seat.y)).toEqual(seat);
        }
      }
    }
  });
});

describe('seatTrackAt', () => {
  it('round și oval se mișcă pe inel, la orice unghi', () => {
    for (const shape of ['round', 'oval'] as const) {
      for (const angle of [0, 45, 90, 180, 270]) {
        const radians: number = (angle * Math.PI) / 180;
        const point: SeatPoint = {
          x: CENTER + RADIUS * Math.cos(radians),
          y: CENTER + RADIUS * Math.sin(radians),
        };
        expect(seatTrackAt(shape, point)).toEqual({ kind: 'ring' });
      }
    }
  });

  it('pătratul aproape de latura de sus sau de jos merge orizontal, la margine', () => {
    expect(seatTrackAt('square', { x: 50, y: 30 })).toEqual({
      kind: 'line',
      orientation: 'horizontal',
      position: MARGIN,
    });
    expect(seatTrackAt('square', { x: 50, y: 70 })).toEqual({
      kind: 'line',
      orientation: 'horizontal',
      position: 100 - MARGIN,
    });
  });

  it('pătratul aproape de latura din stânga sau dreapta merge vertical, la margine', () => {
    expect(seatTrackAt('square', { x: 30, y: 50 })).toEqual({
      kind: 'line',
      orientation: 'vertical',
      position: MARGIN,
    });
    expect(seatTrackAt('square', { x: 70, y: 50 })).toEqual({
      kind: 'line',
      orientation: 'vertical',
      position: 100 - MARGIN,
    });
  });

  it('la colț egalitatea se rezolvă determinist, sus înaintea stângii', () => {
    const corner: SeatPoint = { x: MARGIN, y: MARGIN };
    expect(seatTrackAt('square', corner)).toEqual(seatTrackAt('square', corner));
    expect(seatTrackAt('square', corner)).toEqual({
      kind: 'line',
      orientation: 'horizontal',
      position: MARGIN,
    });
  });

  it('dreptunghiul folosește aceleași muchii, cu aceeași margine', () => {
    expect(seatTrackAt('rectangle', { x: 50, y: 20 })).toEqual({
      kind: 'line',
      orientation: 'horizontal',
      position: MARGIN,
    });
    expect(seatTrackAt('rectangle', { x: 20, y: 50 })).toEqual({
      kind: 'line',
      orientation: 'vertical',
      position: MARGIN,
    });
  });

  it('masa de cap merge orizontal pe rândul unic', () => {
    expect(seatTrackAt('head', { x: 50, y: 20 })).toEqual({
      kind: 'line',
      orientation: 'horizontal',
      position: 50,
    });
    expect(seatTrackAt('head', { x: 30, y: 90 })).toEqual({
      kind: 'line',
      orientation: 'horizontal',
      position: 50,
    });
  });

  it('axa nu se schimbă după limitarea la contur', () => {
    for (const shape of ['round', 'oval', 'square', 'head'] as const) {
      for (const raw of RAW_POINTS) {
        const point: SeatPoint = constrainSeatPosition(shape, raw.x, raw.y);
        expect(seatTrackAt(shape, point)).toEqual(seatTrackAt(shape, raw));
      }
    }
  });
});
