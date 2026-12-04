import { computeSeatLayout, SeatLayout, SeatPoint, TableShape } from './seat-layout.util';
import { SavedSeatPosition, SeatingLayout } from './seat-layout.util';

/** Dimensiunea minimă a containerului editorului și diametrul unui loc (px). */
const MIN_WIDTH = 640;
const MIN_HEIGHT = 480;
const SEAT_DIAMETER = 24;
const EPSILON = 1e-6;

const SHAPES: readonly TableShape[] = ['round', 'oval', 'square', 'rectangle', 'head'];

/** Convertește un loc în procente la pixeli, la dimensiunea minimă. */
function toPixels(seat: SeatPoint): { x: number; y: number } {
  return { x: (seat.x / 100) * MIN_WIDTH, y: (seat.y / 100) * MIN_HEIGHT };
}

/** Distanța minimă dintre oricare două locuri, în pixeli. */
function minDistance(layout: SeatLayout): number {
  let min = Number.POSITIVE_INFINITY;
  for (let i = 0; i < layout.seats.length; i += 1) {
    for (let j = i + 1; j < layout.seats.length; j += 1) {
      const a = toPixels(layout.seats[i] as SeatPoint);
      const b = toPixels(layout.seats[j] as SeatPoint);
      min = Math.min(min, Math.hypot(a.x - b.x, a.y - b.y));
    }
  }
  return min;
}

describe('computeSeatLayout', () => {
  for (const shape of SHAPES) {
    for (let seats = 2; seats <= 20; seats += 1) {
      it(`${shape} ${seats}: număr, unicitate, interior, distanță`, () => {
        const layout: SeatLayout = computeSeatLayout(shape, seats);
        expect(layout.seats).toHaveLength(seats);

        const keys = new Set(layout.seats.map((seat: SeatPoint) => `${seat.x.toFixed(6)},${seat.y.toFixed(6)}`));
        expect(keys.size).toBe(seats);

        for (const seat of layout.seats) {
          expect(seat.x).toBeGreaterThanOrEqual(0);
          expect(seat.x).toBeLessThanOrEqual(100);
          expect(seat.y).toBeGreaterThanOrEqual(0);
          expect(seat.y).toBeLessThanOrEqual(100);
        }

        expect(minDistance(layout)).toBeGreaterThan(SEAT_DIAMETER);
      });
    }
  }

  for (let seats = 2; seats <= 20; seats += 1) {
    it(`round ${seats}: simetrie față de axa verticală`, () => {
      const layout: SeatLayout = computeSeatLayout('round', seats);
      for (const seat of layout.seats) {
        const mirror = layout.seats.some(
          (other: SeatPoint) =>
            Math.abs(other.x - (100 - seat.x)) < EPSILON && Math.abs(other.y - seat.y) < EPSILON,
        );
        expect(mirror).toBe(true);
      }
    });
  }

  for (let seats = 2; seats <= 20; seats += 1) {
    it(`rectangle ${seats}: doar pe laturile lungi, împărțire corectă`, () => {
      const layout: SeatLayout = computeSeatLayout('rectangle', seats);
      const top = layout.seats.filter((seat: SeatPoint) => Math.abs(seat.y - 10) < EPSILON).length;
      const bottom = layout.seats.filter((seat: SeatPoint) => Math.abs(seat.y - 90) < EPSILON).length;
      expect(top).toBe(Math.ceil(seats / 2));
      expect(bottom).toBe(Math.floor(seats / 2));
      expect(layout.body.aspectRatio).toBeGreaterThanOrEqual(1.6);
    });
  }

  for (let seats = 2; seats <= 20; seats += 1) {
    it(`head ${seats}: un singur rând, stânga→dreapta`, () => {
      const layout: SeatLayout = computeSeatLayout('head', seats);
      for (const seat of layout.seats) {
        expect(Math.abs(seat.y - 50) < EPSILON).toBe(true);
      }
      for (let i = 1; i < layout.seats.length; i += 1) {
        expect(layout.seats[i]?.x).toBeGreaterThan(layout.seats[i - 1]?.x ?? 0);
      }
    });
  }

  it('square cu părți [3,2,3,2] respectă distribuția', () => {
    const layout: SeatLayout = computeSeatLayout('square', 10, {
      sides: [3, 2, 3, 2],
      positions: null,
    });
    const top = layout.seats.filter((seat: SeatPoint) => Math.abs(seat.y - 10) < EPSILON).length;
    const right = layout.seats.filter((seat: SeatPoint) => Math.abs(seat.x - 90) < EPSILON).length;
    const bottom = layout.seats.filter((seat: SeatPoint) => Math.abs(seat.y - 90) < EPSILON).length;
    const left = layout.seats.filter((seat: SeatPoint) => Math.abs(seat.x - 10) < EPSILON).length;
    expect([top, right, bottom, left]).toEqual([3, 2, 3, 2]);
  });

  it('rectangle cu părți [5,5] respectă distribuția', () => {
    const layout: SeatLayout = computeSeatLayout('rectangle', 10, {
      sides: [5, 5],
      positions: null,
    });
    const top = layout.seats.filter((seat: SeatPoint) => Math.abs(seat.y - 10) < EPSILON).length;
    const bottom = layout.seats.filter((seat: SeatPoint) => Math.abs(seat.y - 90) < EPSILON).length;
    expect([top, bottom]).toEqual([5, 5]);
  });

  it('poziția salvată suprascrie locul calculat', () => {
    const positions: SavedSeatPosition[] = [{ seatIndex: 0, x: 12, y: 34 }];
    const layout: SeatLayout = computeSeatLayout('round', 10, { sides: null, positions });
    expect(layout.seats[0]).toEqual({ x: 12, y: 34 });
  });

  it('reset (layout null) revine la alinierea automată', () => {
    const auto: SeatLayout = computeSeatLayout('square', 10);
    const withSaved: SeatLayout = computeSeatLayout('square', 10, {
      sides: null,
      positions: [{ seatIndex: 0, x: 1, y: 2 }],
    });
    const afterReset: SeatLayout = computeSeatLayout('square', 10, null);
    expect(afterReset).toEqual(auto);
    expect(withSaved.seats[0]).not.toEqual(auto.seats[0]);
  });

  it('round/oval/head ignoră părțile salvate', () => {
    const sides: SeatingLayout = { sides: [1, 1, 1, 1], positions: null };
    expect(computeSeatLayout('round', 10, sides)).toEqual(computeSeatLayout('round', 10));
    expect(computeSeatLayout('oval', 10, sides)).toEqual(computeSeatLayout('oval', 10));
    expect(computeSeatLayout('head', 10, sides)).toEqual(computeSeatLayout('head', 10));
  });
});