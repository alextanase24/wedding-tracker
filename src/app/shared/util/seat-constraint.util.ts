import { SEAT_GEOMETRY, SeatPoint, TableShape } from './seat-layout.util';

const CENTER = 50;
const TOLERANCE = 1e-9;

/** `true` dacă punctul e deja pe curbă, ca proiecția să fie un no-op. */
function onCurve(value: number): boolean {
  return Math.abs(value - 1) <= TOLERANCE;
}

/** Încadrează un procent în intervalul dat. */
function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Axa pe care se poate mișca un loc: un inel sau o linie fixă. */
export type SeatTrack =
  | { readonly kind: 'ring' }
  | {
      readonly kind: 'line';
      readonly orientation: 'horizontal' | 'vertical';
      readonly position: number;
    };

/** Axa de deplasare a unui loc, dedusă din forma mesei și poziția lui. */
export function seatTrackAt(shape: TableShape, point: SeatPoint): SeatTrack {
  switch (shape) {
    case 'round':
    case 'oval':
      return { kind: 'ring' };
    case 'head':
      return { kind: 'line', orientation: 'horizontal', position: SEAT_GEOMETRY.head.y };
    case 'square':
    case 'rectangle': {
      const margin: number = SEAT_GEOMETRY[shape].margin;
      const high: number = 100 - margin;
      const toTop: number = Math.abs(point.y - margin);
      const toRight: number = Math.abs(point.x - high);
      const toBottom: number = Math.abs(point.y - high);
      const toLeft: number = Math.abs(point.x - margin);
      const nearest: number = Math.min(toTop, toRight, toBottom, toLeft);
      if (nearest === toTop) {
        return { kind: 'line', orientation: 'horizontal', position: margin };
      }
      if (nearest === toRight) {
        return { kind: 'line', orientation: 'vertical', position: high };
      }
      if (nearest === toBottom) {
        return { kind: 'line', orientation: 'horizontal', position: high };
      }
      return { kind: 'line', orientation: 'vertical', position: margin };
    }
  }
}

/** Aduce un punct brut pe conturul mesei: inel, elipsă, latură sau rând. */
export function constrainSeatPosition(shape: TableShape, rawX: number, rawY: number): SeatPoint {
  const x: number = Number.isFinite(rawX) ? rawX : CENTER;
  const y: number = Number.isFinite(rawY) ? rawY : CENTER;
  switch (shape) {
    case 'round': {
      const radius: number = SEAT_GEOMETRY.round.radius;
      const dx: number = x - CENTER;
      const dy: number = y - CENTER;
      const length: number = Math.hypot(dx, dy);
      if (length === 0) {
        return { x: CENTER, y: CENTER - radius };
      }
      if (onCurve(length / radius)) {
        return { x, y };
      }
      return { x: CENTER + (radius * dx) / length, y: CENTER + (radius * dy) / length };
    }
    case 'oval': {
      const a: number = SEAT_GEOMETRY.oval.a;
      const b: number = SEAT_GEOMETRY.oval.b;
      const dx: number = x - CENTER;
      const dy: number = y - CENTER;
      const scale: number = Math.hypot(dx / a, dy / b);
      if (scale === 0) {
        return { x: CENTER, y: CENTER - b };
      }
      if (onCurve(scale)) {
        return { x, y };
      }
      return { x: CENTER + dx / scale, y: CENTER + dy / scale };
    }
    case 'square': {
      const margin: number = SEAT_GEOMETRY.square.margin;
      const from: number = SEAT_GEOMETRY.square.from;
      const to: number = SEAT_GEOMETRY.square.to;
      const high: number = 100 - margin;
      const toTop: number = Math.abs(y - margin);
      const toRight: number = Math.abs(x - high);
      const toBottom: number = Math.abs(y - high);
      const toLeft: number = Math.abs(x - margin);
      const nearest: number = Math.min(toTop, toRight, toBottom, toLeft);
      if (nearest === toTop) {
        return { x: clamp(x, from, to), y: margin };
      }
      if (nearest === toRight) {
        return { x: high, y: clamp(y, from, to) };
      }
      if (nearest === toBottom) {
        return { x: clamp(x, from, to), y: high };
      }
      return { x: margin, y: clamp(y, from, to) };
    }
    case 'rectangle': {
      const margin: number = SEAT_GEOMETRY.rectangle.margin;
      const from: number = SEAT_GEOMETRY.rectangle.from;
      const to: number = SEAT_GEOMETRY.rectangle.to;
      const top: boolean = Math.abs(y - margin) <= Math.abs(y - (100 - margin));
      return { x: clamp(x, from, to), y: top ? margin : 100 - margin };
    }
    case 'head': {
      const from: number = SEAT_GEOMETRY.head.from;
      const to: number = SEAT_GEOMETRY.head.to;
      return { x: clamp(x, from, to), y: SEAT_GEOMETRY.head.y };
    }
  }
}
