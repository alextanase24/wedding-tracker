/** Formele de masă acceptate de backend. */
export type TableShape = 'round' | 'oval' | 'square' | 'rectangle' | 'head';

/** Un loc al mesei, în procente (0..100) față de container. */
export interface SeatPoint {
  x: number;
  y: number;
}

/** O poziție fixă salvată pentru un loc. */
export interface SavedSeatPosition {
  seatIndex: number;
  x: number;
  y: number;
}

/** Layout-ul salvat al mesei: locuri pe părți și poziții fixe. */
export interface SeatingLayout {
  sides: number[] | null;
  positions: SavedSeatPosition[] | null;
}

/** Geometria mesei: raportul corpului și locurile în procente. */
export interface SeatLayout {
  body: { aspectRatio: number };
  seats: SeatPoint[];
}

const TAU: number = Math.PI * 2;

/** Constantele geometrice ale locurilor, împărțite cu constrângerea trasării. */
export interface SeatGeometry {
  round: { radius: number };
  oval: { a: number; b: number };
  square: { margin: number; from: number; to: number };
  rectangle: { margin: number; from: number; to: number };
  head: { from: number; to: number; y: number };
}

/** Aceleași valori pentru alinierea automată și pentru limitarea la trasare. */
export const SEAT_GEOMETRY: SeatGeometry = {
  round: { radius: 40 },
  oval: { a: 45, b: 28 },
  square: { margin: 10, from: 20, to: 80 },
  rectangle: { margin: 10, from: 8, to: 92 },
  head: { from: 5, to: 95, y: 50 },
};

/** Diametrul unui loc în procentele scenei (36 px la scena de 520 px). */
export const SEAT_SIZE_PERCENT = 7;

/** Împarte `total` cât mai egal pe `sides` părți, primele `rest` primesc unul în plus. */
function distribute(total: number, sides: number): number[] {
  const base: number = Math.floor(total / sides);
  const rest: number = total % sides;
  return Array.from({ length: sides }, (_unused: unknown, index: number) =>
    base + (index < rest ? 1 : 0),
  );
}

/** Pozițiile pe o latură, întinse între `from` și `to`, centrate. */
function spread(count: number, from: number, to: number): number[] {
  if (count <= 0) {
    return [];
  }
  if (count === 1) {
    return [(from + to) / 2];
  }
  const step: number = (to - from) / (count - 1);
  return Array.from({ length: count }, (_unused: unknown, index: number) => from + step * index);
}

function roundLayout(seats: number): SeatLayout {
  const radius: number = SEAT_GEOMETRY.round.radius;
  const points: SeatPoint[] = [];
  for (let index = 0; index < seats; index += 1) {
    const angle: number = (TAU * index) / seats;
    points.push({ x: 50 + radius * Math.sin(angle), y: 50 - radius * Math.cos(angle) });
  }
  return { body: { aspectRatio: 1 }, seats: points };
}

function ovalLayout(seats: number): SeatLayout {
  const { a, b }: { a: number; b: number } = SEAT_GEOMETRY.oval;
  const points: SeatPoint[] = [];
  for (let index = 0; index < seats; index += 1) {
    const angle: number = (TAU * index) / seats;
    points.push({ x: 50 + a * Math.sin(angle), y: 50 - b * Math.cos(angle) });
  }
  return { body: { aspectRatio: 1.6 }, seats: points };
}

function squareLayout(seats: number, sides?: number[] | null): SeatLayout {
  const { margin, from, to }: { margin: number; from: number; to: number } = SEAT_GEOMETRY.square;
  const [top, right, bottom, left] = sides ?? distribute(seats, 4);
  const points: SeatPoint[] = [];
  for (const x of spread(top ?? 0, from, to)) {
    points.push({ x, y: margin });
  }
  for (const y of spread(right ?? 0, from, to)) {
    points.push({ x: 100 - margin, y });
  }
  for (const x of spread(bottom ?? 0, from, to)) {
    points.push({ x, y: 100 - margin });
  }
  for (const y of spread(left ?? 0, from, to)) {
    points.push({ x: margin, y });
  }
  return { body: { aspectRatio: 1 }, seats: points };
}

function rectangleLayout(seats: number, sides?: number[] | null): SeatLayout {
  const top: number = sides?.[0] ?? Math.ceil(seats / 2);
  const bottom: number = sides?.[1] ?? Math.floor(seats / 2);
  const { margin, from, to }: { margin: number; from: number; to: number } =
    SEAT_GEOMETRY.rectangle;
  const points: SeatPoint[] = [];
  for (const x of spread(top, from, to)) {
    points.push({ x, y: margin });
  }
  for (const x of spread(bottom, from, to)) {
    points.push({ x, y: 100 - margin });
  }
  return { body: { aspectRatio: Math.max(1.6, seats / 6) }, seats: points };
}

function headLayout(seats: number): SeatLayout {
  const { from, to, y }: { from: number; to: number; y: number } = SEAT_GEOMETRY.head;
  const points: SeatPoint[] = spread(seats, from, to).map((x: number) => ({ x, y }));
  return { body: { aspectRatio: Math.max(2.5, seats / 4) }, seats: points };
}

/** Suprascrie locurile cu pozițiile fixe salvate, pe indicii lor. */
function applySaved(seats: SeatPoint[], positions: SavedSeatPosition[] | null): SeatPoint[] {
  if (!positions || positions.length === 0) {
    return seats;
  }
  const result: SeatPoint[] = seats.map((seat: SeatPoint) => ({ ...seat }));
  for (const saved of positions) {
    if (saved.seatIndex >= 0 && saved.seatIndex < result.length) {
      result[saved.seatIndex] = { x: saved.x, y: saved.y };
    }
  }
  return result;
}

/** Calculează geometria locurilor pentru forma și numărul de locuri date. */
export function computeSeatLayout(
  shape: TableShape,
  seats: number,
  layout?: SeatingLayout | null,
): SeatLayout {
  const sides: number[] | null = layout?.sides ?? null;
  const positions: SavedSeatPosition[] | null = layout?.positions ?? null;
  let geometry: SeatLayout;
  switch (shape) {
    case 'round':
      geometry = roundLayout(seats);
      break;
    case 'oval':
      geometry = ovalLayout(seats);
      break;
    case 'square':
      geometry = squareLayout(seats, sides);
      break;
    case 'rectangle':
      geometry = rectangleLayout(seats, sides);
      break;
    case 'head':
      geometry = headLayout(seats);
      break;
  }
  return { body: geometry.body, seats: applySaved(geometry.seats, positions) };
}