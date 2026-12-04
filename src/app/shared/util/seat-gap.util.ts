import { SEAT_GEOMETRY, SeatPoint, TableShape } from './seat-layout.util';
import { SeatTrack } from './seat-constraint.util';

const CENTER = 50;
const STEP = 1;
const MAX_ANGLE = 180;
const EPSILON = 1e-9;

/** Distanța euclidiană dintre două puncte, în procentele scenei. */
function distance(left: SeatPoint, right: SeatPoint): number {
  return Math.hypot(left.x - right.x, left.y - right.y);
}

/** `true` dacă punctul păstrează distanța minimă față de toate celelalte locuri. */
function fits(point: SeatPoint, others: readonly SeatPoint[], minDistance: number): boolean {
  return others.every((other: SeatPoint) => distance(point, other) >= minDistance - EPSILON);
}

/** Semiaxele inelului formei date, în procentele scenei. */
function ringRadii(shape: TableShape): { rx: number; ry: number } {
  if (shape === 'oval') {
    return { rx: SEAT_GEOMETRY.oval.a, ry: SEAT_GEOMETRY.oval.b };
  }
  const radius: number = SEAT_GEOMETRY.round.radius;
  return { rx: radius, ry: radius };
}

/** Punctul de pe inel la unghiul dat (0° sus, crescând în sensul acelor de ceas). */
function ringPoint(radii: { rx: number; ry: number }, degrees: number): SeatPoint {
  const radians: number = (degrees * Math.PI) / 180;
  return {
    x: CENTER + radii.rx * Math.sin(radians),
    y: CENTER - radii.ry * Math.cos(radians),
  };
}

/** Unghiul punctului pe inel, în grade. */
function ringAngle(radii: { rx: number; ry: number }, point: SeatPoint): number {
  return (Math.atan2((point.x - CENTER) / radii.rx, -(point.y - CENTER) / radii.ry) * 180) / Math.PI;
}

/** Capetele liniei pe care se mișcă locurile formei date. */
function lineSpan(shape: TableShape): { from: number; to: number } {
  if (shape === 'head') {
    return { from: SEAT_GEOMETRY.head.from, to: SEAT_GEOMETRY.head.to };
  }
  if (shape === 'rectangle') {
    return { from: SEAT_GEOMETRY.rectangle.from, to: SEAT_GEOMETRY.rectangle.to };
  }
  return { from: SEAT_GEOMETRY.square.from, to: SEAT_GEOMETRY.square.to };
}

/**
 * Mută candidatul pe axa lui până când păstrează distanța minimă față de
 * celelalte locuri; întoarce `null` când nimic nu încape.
 */
export function applySeatGap(
  track: SeatTrack,
  candidate: SeatPoint,
  others: readonly SeatPoint[],
  minDistance: number,
  shape: TableShape,
): SeatPoint | null {
  if (minDistance <= 0 || fits(candidate, others, minDistance)) {
    return candidate;
  }
  if (track.kind === 'ring') {
    const radii: { rx: number; ry: number } = ringRadii(shape);
    const start: number = ringAngle(radii, candidate);
    for (let step = STEP; step <= MAX_ANGLE; step += STEP) {
      for (const direction of [1, -1]) {
        const point: SeatPoint = ringPoint(radii, start + direction * step);
        if (fits(point, others, minDistance)) {
          return point;
        }
      }
    }
    return null;
  }
  const span: { from: number; to: number } = lineSpan(shape);
  const start: number = track.orientation === 'vertical' ? candidate.y : candidate.x;
  const limit: number = span.to - span.from;
  for (let step = STEP; step <= limit; step += STEP) {
    for (const direction of [1, -1]) {
      const value: number = start + direction * step;
      if (value < span.from || value > span.to) {
        continue;
      }
      const point: SeatPoint =
        track.orientation === 'vertical'
          ? { x: track.position, y: value }
          : { x: value, y: track.position };
      if (fits(point, others, minDistance)) {
        return point;
      }
    }
  }
  return null;
}
