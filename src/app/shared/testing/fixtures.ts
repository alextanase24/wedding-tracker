import { Expense, Gift, Guest, Task } from '../../core/models';

/** Construiește un invitat de test; câmpurile neprecizate primesc valori implicite. */
export function guestFixture(partial: Partial<Guest> & Pick<Guest, 'id'>): Guest {
  const name: string = partial.name ?? `Invitat ${partial.id}`;
  return {
    name,    displayName: partial.displayName ?? name,
    phone: null,
    email: null,
    guestTypeId: null,
    sideId: null,
    groupId: null,
    groupName: null,
    plusOneOf: null,
    ageCategory: 'adult',
    dietaryNotes: null,
    notes: null,
    dietaryTagIds: [],
    deletedAt: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    ...partial,
  };
}

/** Construiește o cheltuială de test; câmpurile calculate se deduc din sume. */
export function expenseFixture(partial: Partial<Expense> & Pick<Expense, 'id'>): Expense {
  const estimatedAmount: number = partial.estimatedAmount ?? 100000;
  const actualAmount: number | null = partial.actualAmount ?? null;
  const referenceAmount: number = actualAmount ?? estimatedAmount;
  const paidTotal: number = partial.paidTotal ?? 0;
  return {
    title: `Cheltuială ${partial.id}`,
    categoryId: 1,
    vendorId: null,
    eventId: null,
    payerId: null,
    estimatedAmount,
    actualAmount,
    notes: null,
    deletedAt: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    paidTotal,
    referenceAmount,
    remaining: Math.max(referenceAmount - paidTotal, 0),
    overpaid: paidTotal > referenceAmount,
    paymentStatus: paidTotal === 0 ? 'unpaid' : paidTotal >= referenceAmount ? 'paid' : 'partial',
    overdue: false,
    plannedTotal: 0,
    nextDueOn: null,
    ...partial,
  };
}

/** Construiește o sarcină de test; câmpurile calculate se deduc din `doneOn`. */
export function taskFixture(partial: Partial<Task> & Pick<Task, 'id'>): Task {
  const doneOn: string | null = partial.doneOn ?? null;
  return {
    title: `Sarcina ${partial.id}`,
    notes: null,
    categoryId: null,
    eventId: null,
    dueOn: null,
    doneOn,
    deletedAt: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    done: doneOn !== null,
    overdue: false,
    ...partial,
  };
}

/** Construiește un cadou de test; câmpurile neprecizate primesc valori implicite. */
export function giftFixture(partial: Partial<Gift> & Pick<Gift, 'id'>): Gift {
  const giverName: string | null = partial.giverName ?? `Donator ${partial.id}`;
  return {
    guestId: null,
    giverName,
    giverDisplayName: partial.giverDisplayName ?? giverName ?? `Donator ${partial.id}`,
    eventId: null,
    giftTypeId: 1,
    amount: null,
    description: null,
    receivedOn: null,
    notes: null,
    deletedAt: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    ...partial,
  };
}
