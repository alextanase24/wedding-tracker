/** Ținta unui drop: un loc, un card de masă sau panoul invitaților. */
export type SeatingDropTarget =
  | { kind: 'seat'; tableId: number; seatIndex: number }
  | { kind: 'table_card'; tableId: number }
  | { kind: 'guest_panel' };

/** Invitatul tras; poate fi așezat sau nu. */
export interface SeatingDragPayload {
  guestId: number;
}

/** Contextul necesar rezolvării: evenimentul și locurile ocupate pe masă. */
export interface SeatingDropContext {
  eventId: number;
  occupiedSeats: ReadonlySet<number>;
  seatsTotal: number;
}

/** Comanda de așezare rezolvată, aliniată la `seating_move`. */
export type SeatingDropCommand =
  | { command: 'move'; args: { eventId: number; guestId: number; tableId: number; seatIndex: number } }
  | { command: 'unseat'; args: { eventId: number; guestId: number } }
  | { command: 'first_free'; args: { eventId: number; guestId: number; tableId: number } };

/** Rezolvă ținta și payload-ul într-o comandă; `null` la țintă invalidă sau masă plină. */
export function resolveSeatingDrop(
  target: SeatingDropTarget,
  payload: SeatingDragPayload,
  ctx: SeatingDropContext,
): SeatingDropCommand | null {
  switch (target.kind) {
    case 'seat':
      return {
        command: 'move',
        args: {
          eventId: ctx.eventId,
          guestId: payload.guestId,
          tableId: target.tableId,
          seatIndex: target.seatIndex,
        },
      };
    case 'table_card':
      if (ctx.occupiedSeats.size >= ctx.seatsTotal) {
        return null;
      }
      return {
        command: 'first_free',
        args: { eventId: ctx.eventId, guestId: payload.guestId, tableId: target.tableId },
      };
    case 'guest_panel':
      return {
        command: 'unseat',
        args: { eventId: ctx.eventId, guestId: payload.guestId },
      };
    default:
      return null;
  }
}