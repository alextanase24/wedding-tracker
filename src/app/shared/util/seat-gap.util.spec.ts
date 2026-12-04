import { applySeatGap } from './seat-gap.util';
import { SEAT_GEOMETRY, SeatPoint } from './seat-layout.util';

const CENTER = 50;
const RADIUS = SEAT_GEOMETRY.round.radius;
const OVAL_A = SEAT_GEOMETRY.oval.a;
const OVAL_B = SEAT_GEOMETRY.oval.b;

/** Punctul de pe inelul rotund, la unghiul dat în grade. */
function ringPoint(degrees: number): SeatPoint {
  const radians: number = (degrees * Math.PI) / 180;
  return {
    x: CENTER + RADIUS * Math.sin(radians),
    y: CENTER - RADIUS * Math.cos(radians),
  };
}

/** Distanța dintre două puncte. */
function distance(left: SeatPoint, right: SeatPoint): number {
  return Math.hypot(left.x - right.x, left.y - right.y);
}

describe('applySeatGap', () => {
  it('împinge locul pe inel până păstrează distanța minimă', () => {
    const candidate: SeatPoint = ringPoint(0);
    const others: SeatPoint[] = [ringPoint(0)];

    const resolved: SeatPoint | null = applySeatGap(
      { kind: 'ring' },
      candidate,
      others,
      10,
      'round',
    );

    expect(resolved).not.toBeNull();
    if (resolved === null) {
      return;
    }
    expect(Math.hypot(resolved.x - CENTER, resolved.y - CENTER)).toBeCloseTo(RADIUS, 9);
    expect(distance(resolved, others[0])).toBeGreaterThanOrEqual(10);
    expect(distance(resolved, others[0])).toBeLessThan(10.6);
    const mirrored: SeatPoint = { x: 100 - resolved.x, y: resolved.y };
    expect(distance(mirrored, others[0])).toBeGreaterThanOrEqual(10);
  });

  it('împinge locul de-a lungul liniei, pe axa mesei de cap', () => {
    const candidate: SeatPoint = { x: 20, y: SEAT_GEOMETRY.head.y };
    const resolved: SeatPoint | null = applySeatGap(
      { kind: 'line', orientation: 'horizontal', position: SEAT_GEOMETRY.head.y },
      candidate,
      [{ x: 20, y: SEAT_GEOMETRY.head.y }],
      10,
      'head',
    );

    expect(resolved).not.toBeNull();
    if (resolved === null) {
      return;
    }
    expect(resolved.y).toBe(SEAT_GEOMETRY.head.y);
    expect(resolved.x).toBe(30);
    expect(distance(resolved, { x: 20, y: SEAT_GEOMETRY.head.y })).toBeGreaterThanOrEqual(10);
  });

  it('păstrează candidatul când distanța minimă este zero', () => {
    const candidate: SeatPoint = { x: 20, y: SEAT_GEOMETRY.head.y };
    const resolved: SeatPoint | null = applySeatGap(
      { kind: 'line', orientation: 'horizontal', position: SEAT_GEOMETRY.head.y },
      candidate,
      [{ x: 20, y: SEAT_GEOMETRY.head.y }],
      0,
      'head',
    );
    expect(resolved).toEqual(candidate);
  });

  it('păstrează candidatul când celelalte locuri sunt departe', () => {
    const candidate: SeatPoint = ringPoint(0);
    const resolved: SeatPoint | null = applySeatGap(
      { kind: 'ring' },
      candidate,
      [ringPoint(120), ringPoint(240)],
      10,
      'round',
    );
    expect(resolved).toEqual(candidate);
  });

  it('întoarce null când niciun punct de pe axă nu încape', () => {
    const others: SeatPoint[] = [];
    for (let x = SEAT_GEOMETRY.head.from; x <= SEAT_GEOMETRY.head.to; x += 1) {
      others.push({ x, y: SEAT_GEOMETRY.head.y });
    }
    const resolved: SeatPoint | null = applySeatGap(
      { kind: 'line', orientation: 'horizontal', position: SEAT_GEOMETRY.head.y },
      { x: 50, y: SEAT_GEOMETRY.head.y },
      others,
      10,
      'head',
    );
    expect(resolved).toBeNull();
  });

  it('este determinist pentru aceleași intrări', () => {
    const candidate: SeatPoint = ringPoint(0);
    const others: SeatPoint[] = [ringPoint(0)];
    const first: SeatPoint | null = applySeatGap({ kind: 'ring' }, candidate, others, 10, 'round');
    const second: SeatPoint | null = applySeatGap({ kind: 'ring' }, candidate, others, 10, 'round');
    expect(first).toEqual(second);
  });

  it('respectă conturul elipsei pe masa ovală', () => {
    const candidate: SeatPoint = { x: CENTER, y: CENTER - OVAL_B };
    const resolved: SeatPoint | null = applySeatGap(
      { kind: 'ring' },
      candidate,
      [candidate],
      10,
      'oval',
    );

    expect(resolved).not.toBeNull();
    if (resolved === null) {
      return;
    }
    const onEllipse: number = Math.hypot(
      (resolved.x - CENTER) / OVAL_A,
      (resolved.y - CENTER) / OVAL_B,
    );
    expect(onEllipse).toBeCloseTo(1, 9);
    expect(distance(resolved, candidate)).toBeGreaterThanOrEqual(10);
  });
});
