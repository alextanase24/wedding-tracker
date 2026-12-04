import {
  resolveSeatingDrop,
  SeatingDragPayload,
  SeatingDropContext,
  SeatingDropTarget,
} from './seating-drop.util';

const PAYLOAD: SeatingDragPayload = { guestId: 7 };

/** Context cu o masă de 10 locuri, parțial ocupată. */
function context(occupiedSeats: number[], seatsTotal = 10): SeatingDropContext {
  return { eventId: 1, occupiedSeats: new Set(occupiedSeats), seatsTotal };
}

describe('resolveSeatingDrop', () => {
  it('loc liber → move cu eveniment, invitat, masă și loc', () => {
    const target: SeatingDropTarget = { kind: 'seat', tableId: 3, seatIndex: 4 };
    expect(resolveSeatingDrop(target, PAYLOAD, context([]))).toEqual({
      command: 'move',
      args: { eventId: 1, guestId: 7, tableId: 3, seatIndex: 4 },
    });
  });

  it('loc ocupat → tot move (backend-ul decide swap/replace)', () => {
    const target: SeatingDropTarget = { kind: 'seat', tableId: 3, seatIndex: 4 };
    expect(resolveSeatingDrop(target, PAYLOAD, context([4]))).toEqual({
      command: 'move',
      args: { eventId: 1, guestId: 7, tableId: 3, seatIndex: 4 },
    });
  });

  it('card de masă cu locuri libere → first_free', () => {
    const target: SeatingDropTarget = { kind: 'table_card', tableId: 5 };
    expect(resolveSeatingDrop(target, PAYLOAD, context([0, 1]))).toEqual({
      command: 'first_free',
      args: { eventId: 1, guestId: 7, tableId: 5 },
    });
  });

  it('card de masă plină → null', () => {
    const target: SeatingDropTarget = { kind: 'table_card', tableId: 5 };
    const full: SeatingDropContext = context([0, 1, 2], 3);
    expect(resolveSeatingDrop(target, PAYLOAD, full)).toBeNull();
  });

  it('panou invitați → unseat', () => {
    const target: SeatingDropTarget = { kind: 'guest_panel' };
    expect(resolveSeatingDrop(target, PAYLOAD, context([]))).toEqual({
      command: 'unseat',
      args: { eventId: 1, guestId: 7 },
    });
  });

  it('țintă invalidă → null', () => {
    const invalid: SeatingDropTarget = { kind: 'nope' } as unknown as SeatingDropTarget;
    expect(resolveSeatingDrop(invalid, PAYLOAD, context([]))).toBeNull();
  });
});