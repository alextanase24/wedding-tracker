import { ApplicationRef } from '@angular/core';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { providePrimeNG } from 'primeng/config';
import { MessageService } from 'primeng/api';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';

import { Seating } from './seating';
import { ApiService } from '../../core/api.service';
import { SeatingStore } from '../../core/seating.store';
import { EventContextService } from '../../core/services/event-context.service';
import { ToastService, UndoId } from '../../core/services/toast.service';
import { SeatingGuest, SeatingSummary, SeatingTable } from '../../core/models';
import { WEDDING_PRESET, THEME_OPTIONS } from '../../core/theme/theme.config';

beforeEach(() => {
  mockIPC((): unknown[] => []);
});

afterEach(() => {
  clearMocks();
});

/** Rulează un ciclu global de detecție (dialogurile montate dinamic nu țin de fixture). */
function tick(): void {
  TestBed.inject(ApplicationRef).tick();
}

/** Construiește o masă de test. */
function tableFixture(partial: Partial<SeatingTable> & Pick<SeatingTable, 'id'>): SeatingTable {
  return {
    eventId: 1,
    name: `Masa ${partial.id}`,
    shape: 'round',
    seats: 10,
    seatGap: 3,
    sortOrder: partial.id,
    deletedAt: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    seatedCount: 0,
    sides: [],
    groups: [],
    declinedSeated: 0,
    posX: 12,
    posY: 12,
    rotation: 0,
    layout: null,
    ...partial,
  };
}

/** Construiește un invitat de așezare de test. */
function guestFixture(partial: Partial<SeatingGuest> & Pick<SeatingGuest, 'id'>): SeatingGuest {
  return {
    displayName: `Invitat ${partial.id}`,
    isChild: false,
    plusOneOf: null,
    groupId: null,
    groupName: null,
    sideId: null,
    statusCode: 'invited',
    assignment: null,
    ...partial,
  };
}

/** Sumarul implicit pentru teste. */
function summaryFixture(partial: Partial<SeatingSummary>): SeatingSummary {
  return {
    tablesCount: 1,
    seatsTotal: 10,
    seated: 8,
    unseated: 2,
    freeSeats: 2,
    occupancyPercent: 80,
    missingSeats: 0,
    declinedSeated: 0,
    ...partial,
  };
}

function apiMock(): Partial<ApiService> {
  return {
    seatingTablesList: vi.fn().mockResolvedValue([]),
    seatingGuests: vi.fn().mockResolvedValue([]),
    seatingSummary: vi.fn().mockResolvedValue(summaryFixture({})),
    seatingTablesCreate: vi.fn().mockResolvedValue(tableFixture({ id: 1 })),
    seatingTablesUpdate: vi.fn().mockResolvedValue(tableFixture({ id: 1 })),
    seatingTablesDelete: vi.fn().mockResolvedValue({ changes: [], skipped: 0 }),
    seatingTablesRestore: vi.fn().mockResolvedValue({ changes: [], skipped: 0 }),
    seatingMove: vi.fn().mockResolvedValue({ changes: [], skipped: 0 }),
    seatingUnseat: vi.fn().mockResolvedValue({ changes: [], skipped: 0 }),
    seatingSeatFirstFree: vi.fn().mockResolvedValue({ changes: [], skipped: 0 }),
    seatingSeatGroup: vi.fn().mockResolvedValue({ seated: 0, notFit: 0, changes: [] }),
    seatingApply: vi.fn().mockResolvedValue({ changes: [], skipped: 0 }),
    seatingLayoutSides: vi.fn().mockResolvedValue(tableFixture({ id: 1 })),
    seatingSetSeatPosition: vi.fn().mockResolvedValue(tableFixture({ id: 1 })),
    seatingResetLayout: vi.fn().mockResolvedValue(tableFixture({ id: 1 })),
    eventsList: vi.fn().mockResolvedValue([
      { id: 1, name: 'Cununie', date: '2026-06-01', location: null, isEstimated: false },
    ]),
    settingsGet: vi.fn().mockResolvedValue(null),
    settingsSet: vi.fn().mockResolvedValue(undefined),
    nomenclatureList: vi.fn().mockResolvedValue([]),
  };
}

/** Configurează testbed-ul paginii de așezare. */
async function provideSeatingTestBed(): Promise<void> {
  await TestBed.configureTestingModule({
    imports: [Seating],
    providers: [
      provideRouter([]),
      providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
      PrimeDialogService,
      MessageService,
      { provide: ApiService, useValue: apiMock() },
    ],
  }).compileComponents();
}

/** Creează pagina cu evenimentul selectat și datele date. */
async function setup(
  tables: readonly SeatingTable[],
  guests: readonly SeatingGuest[],
  summary: SeatingSummary,
): Promise<ComponentFixture<Seating>> {
  const api = TestBed.inject(ApiService) as unknown as {
    seatingTablesList: ReturnType<typeof vi.fn>;
    seatingGuests: ReturnType<typeof vi.fn>;
    seatingSummary: ReturnType<typeof vi.fn>;
  };
  api.seatingTablesList.mockResolvedValue(tables);
  api.seatingGuests.mockResolvedValue(guests);
  api.seatingSummary.mockResolvedValue(summary);

  const eventContext = TestBed.inject(EventContextService);
  await eventContext.load();
  eventContext.select(1);

  const fixture = TestBed.createComponent(Seating);
  await TestBed.inject(SeatingStore).load();
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

describe('Seating - bandă de statistici și carduri', () => {
  beforeEach(async () => {
    await provideSeatingTestBed();
  });

  it('afișează procentul de ocupare din sumar', async () => {
    const fixture = await setup(
      [tableFixture({ id: 1, seats: 10, seatedCount: 8 })],
      [],
      summaryFixture({ occupancyPercent: 80 }),
    );
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('80%');
    expect(text).toContain('8/10');
  });

  it('cardul are bară de progres cu valori ARIA', async () => {
    const fixture = await setup(
      [tableFixture({ id: 1, seats: 10, seatedCount: 8 })],
      [],
      summaryFixture({}),
    );
    const bar = (fixture.nativeElement as HTMLElement).querySelector(
      '.wt-table-card__bar[role="progressbar"]',
    ) as HTMLElement;
    expect(bar).toBeTruthy();
    expect(bar.getAttribute('aria-valuenow')).toBe('80');
    expect(bar.getAttribute('aria-valuemax')).toBe('100');
  });
});

describe('Seating - editorul mesei', () => {
  beforeEach(async () => {
    await provideSeatingTestBed();
  });

  it('desenează exact numărul de locuri al mesei selectate', async () => {
    const fixture = await setup(
      [tableFixture({ id: 1, seats: 8 })],
      [],
      summaryFixture({ seatsTotal: 8 }),
    );
    const card = (fixture.nativeElement as HTMLElement).querySelector(
      '.wt-table-card',
    ) as HTMLButtonElement;
    card.click();
    fixture.detectChanges();
    const seats = (fixture.nativeElement as HTMLElement).querySelectorAll('.wt-seat');
    expect(seats.length).toBe(8);
  });

  it('locul ocupat are inițiale și etichetă ARIA, locul liber invită la adăugare', async () => {
    const fixture = await setup(
      [tableFixture({ id: 1, seats: 4, seatedCount: 1 })],
      [guestFixture({ id: 7, displayName: 'Ana Popa', assignment: { tableId: 1, tableName: 'Masa 1', seatIndex: 0 } })],
      summaryFixture({ seatsTotal: 4, seated: 1, freeSeats: 3 }),
    );
    const card = (fixture.nativeElement as HTMLElement).querySelector(
      '.wt-table-card',
    ) as HTMLButtonElement;
    card.click();
    fixture.detectChanges();

    const seats = (fixture.nativeElement as HTMLElement).querySelectorAll('.wt-seat');
    const occupied = seats[0] as HTMLButtonElement;
    const free = seats[1] as HTMLButtonElement;
    expect(occupied.classList.contains('is-filled')).toBe(true);
    expect((occupied.textContent ?? '').trim()).toBe('AP');
    expect(occupied.getAttribute('aria-label')).toContain('Ana Popa');
    expect(free.getAttribute('aria-label')).toContain('liber');
  });

  it('la 20 de locuri pe dreptunghi scena e suficient de lată și are 20 de locuri', async () => {
    const fixture = await setup(
      [tableFixture({ id: 1, shape: 'rectangle', seats: 20 })],
      [],
      summaryFixture({ seatsTotal: 20, seated: 0, freeSeats: 20, occupancyPercent: 0 }),
    );
    const card = (fixture.nativeElement as HTMLElement).querySelector(
      '.wt-table-card',
    ) as HTMLButtonElement;
    card.click();
    fixture.detectChanges();

    const stage = (fixture.nativeElement as HTMLElement).querySelector(
      '.wt-seating__stage',
    ) as HTMLElement;
    const seats = (fixture.nativeElement as HTMLElement).querySelectorAll('.wt-seat');
    expect(seats.length).toBe(20);
    expect(parseFloat(stage.style.minWidth)).toBeGreaterThanOrEqual(20 * 44);
  });

  it('Așează automat: Undo repune pozițiile fixe anterioare', async () => {
    const layout = {
      sides: null,
      positions: [
        { seatIndex: 0, x: 12, y: 34 },
        { seatIndex: 2, x: 56, y: 78 },
      ],
    };
    const fixture = await setup(
      [tableFixture({ id: 1, seats: 10, layout })],
      [],
      summaryFixture({ seatsTotal: 10, seated: 0, freeSeats: 10 }),
    );
    const card = (fixture.nativeElement as HTMLElement).querySelector(
      '.wt-table-card',
    ) as HTMLButtonElement;
    card.click();
    fixture.detectChanges();

    const api = TestBed.inject(ApiService) as unknown as {
      seatingResetLayout: ReturnType<typeof vi.fn>;
      seatingSetSeatPosition: ReturnType<typeof vi.fn>;
    };
    let captured: { action?: () => void } = {};
    vi.spyOn(TestBed.inject(ToastService), 'undo').mockImplementation(
      (_detail: string, onUndo: () => void): UndoId => {
        captured.action = onUndo;
        return 0;
      },
    );

    const resetButton = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
        '.wt-seating__editor header button',
      ),
    ].find((button: HTMLButtonElement) =>
      (button.textContent ?? '').includes('Așează automat'),
    );
    expect(resetButton).toBeTruthy();
    resetButton?.click();
    await vi.waitFor(() => {
      expect(api.seatingResetLayout).toHaveBeenCalledWith(1, 1);
      expect(captured.action).toBeDefined();
    });

    const runUndo: (() => void) | undefined = captured.action;
    runUndo?.();
    await vi.waitFor(() => {
      expect(api.seatingSetSeatPosition).toHaveBeenCalledWith(1, 1, 0, 12, 34);
      expect(api.seatingSetSeatPosition).toHaveBeenCalledWith(1, 1, 2, 56, 78);
    });
    expect(api.seatingResetLayout).toHaveBeenCalledTimes(1);
  });
});

describe('Seating - stare goală și filtre', () => {
  beforeEach(async () => {
    await provideSeatingTestBed();
  });

  it('starea goală afișează CTA „Adaugă prima masă”', async () => {
    const fixture = await setup([], [], summaryFixture({ tablesCount: 0, seatsTotal: 0, seated: 0 }));
    const cta = (fixture.nativeElement as HTMLElement).querySelector(
      '.wt-seating__empty-state .wt-button--primary',
    ) as HTMLButtonElement;
    expect(cta).toBeTruthy();

    cta.click();
    await vi.waitFor(() => {
      tick();
      const dialog = document.querySelector('.wt-sheet') as HTMLElement | null;
      expect(dialog?.querySelector('.wt-sheet__title')?.textContent?.trim()).toBe('Masă nouă');
    });
  });

  it('segmentul „Așezați” restrânge lista la invitații așezați', async () => {
    const fixture = await setup(
      [tableFixture({ id: 1 })],
      [
        guestFixture({ id: 1, displayName: 'Ana', assignment: { tableId: 1, tableName: 'Masa 1', seatIndex: 0 } }),
        guestFixture({ id: 2, displayName: 'Bogdan', assignment: null }),
      ],
      summaryFixture({ seated: 1, unseated: 1 }),
    );
    const component = fixture.componentInstance as unknown as { setSegment: (value: string) => void };
    component.setSegment('seated');
    fixture.detectChanges();

    const rows = (fixture.nativeElement as HTMLElement).querySelectorAll('.wt-guest-row');
    expect(rows.length).toBe(1);
    expect((rows[0].textContent ?? '').trim()).toContain('Ana');
  });
});
describe('Seating - drag & drop', () => {
  beforeEach(async () => {
    await provideSeatingTestBed();
  });

  /** Un `DataTransfer` de test, cu payload-ul invitatului. */
  interface TestDataTransfer {
    types: string[];
    data: Record<string, string>;
    effectAllowed: string;
    dropEffect: string;
    setData: (mime: string, value: string) => void;
    getData: (mime: string) => string;
    setDragImage: () => void;
  }

  /** Creează un `DragEvent` cu un `DataTransfer` de test. */
  function dragEvent(type: string, guestId: number | null): DragEvent {
    const data: TestDataTransfer = {
      types: [],
      data: {},
      effectAllowed: 'none',
      dropEffect: 'none',
      setData: (mime: string, value: string): void => {
        data.types = [mime];
        data.data[mime] = value;
      },
      getData: (mime: string): string => data.data[mime] ?? '',
      setDragImage: (): void => undefined,
    };
    const event: DragEvent = new Event(type, { bubbles: true, cancelable: true }) as DragEvent;
    Object.assign(event, { dataTransfer: data as unknown as DataTransfer });
    if (guestId !== null) {
      data.setData('application/x-seating-guest', JSON.stringify({ guestId }));
    }
    return event;
  }

  it('rândul de invitat este sursă de drag cu identificatorul încărcat', async () => {
    const fixture = await setup(
      [tableFixture({ id: 1, seats: 4 })],
      [guestFixture({ id: 9, displayName: 'Ana' })],
      summaryFixture({}),
    );
    const row = (fixture.nativeElement as HTMLElement).querySelector(
      '.wt-guest-row',
    ) as HTMLElement;
    expect(row.getAttribute('draggable')).toBe('true');
    row.dispatchEvent(dragEvent('dragstart', 9));
    expect(row.classList.contains('is-dragging')).toBe(true);
  });

  it('locul liber anulează dragover doar pentru un drag de invitat', async () => {
    const fixture = await setup(
      [tableFixture({ id: 1, seats: 4 })],
      [],
      summaryFixture({ seatsTotal: 4 }),
    );
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.wt-table-card')?.click();
    fixture.detectChanges();
    const seat = (fixture.nativeElement as HTMLElement).querySelector('.wt-seat') as HTMLElement;

    const valid: DragEvent = dragEvent('dragover', 9);
    seat.dispatchEvent(valid);
    expect(valid.defaultPrevented).toBe(true);
    expect(seat.classList.contains('is-drop-target')).toBe(true);

    const invalid: DragEvent = dragEvent('dragover', null);
    seat.dispatchEvent(invalid);
    expect(invalid.defaultPrevented).toBe(false);
  });

  it('drop pe un loc liber așază invitatul prin store', async () => {
    const fixture = await setup(
      [tableFixture({ id: 1, seats: 4 })],
      [guestFixture({ id: 9, displayName: 'Ana' })],
      summaryFixture({ seatsTotal: 4 }),
    );
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.wt-table-card')?.click();
    fixture.detectChanges();
    const seat = (fixture.nativeElement as HTMLElement).querySelector('.wt-seat') as HTMLElement;
    seat.dispatchEvent(dragEvent('drop', 9));

    await vi.waitFor(() => {
      const api = TestBed.inject(ApiService) as unknown as {
        seatingMove: ReturnType<typeof vi.fn>;
      };
      expect(api.seatingMove).toHaveBeenCalledWith(1, 9, 1, 0);
    });
  });

  it('drop pe panoul invitaților scoate invitatul de la masă', async () => {
    const fixture = await setup(
      [tableFixture({ id: 1, seats: 4 })],
      [guestFixture({ id: 9, displayName: 'Ana', assignment: { tableId: 1, tableName: 'Masa 1', seatIndex: 0 } })],
      summaryFixture({ seatsTotal: 4, seated: 1 }),
    );
    const panel = (fixture.nativeElement as HTMLElement).querySelector(
      '.wt-seating__guests',
    ) as HTMLElement;
    panel.dispatchEvent(dragEvent('drop', 9));

    await vi.waitFor(() => {
      const api = TestBed.inject(ApiService) as unknown as {
        seatingUnseat: ReturnType<typeof vi.fn>;
      };
      expect(api.seatingUnseat).toHaveBeenCalledWith(1, 9);
    });
  });

  it('drop pe un card de masă așază în primul loc liber', async () => {
    const fixture = await setup(
      [tableFixture({ id: 1, seats: 4 })],
      [guestFixture({ id: 9, displayName: 'Ana' })],
      summaryFixture({ seatsTotal: 4 }),
    );
    const card = (fixture.nativeElement as HTMLElement).querySelector(
      '.wt-table-card',
    ) as HTMLElement;
    card.dispatchEvent(dragEvent('drop', 9));

    await vi.waitFor(() => {
      const api = TestBed.inject(ApiService) as unknown as {
        seatingSeatFirstFree: ReturnType<typeof vi.fn>;
      };
      expect(api.seatingSeatFirstFree).toHaveBeenCalledWith(1, 9, 1);
    });
  });

  it('masa plină la drop pe card afișează eroare și nu așază', async () => {
    const fixture = await setup(
      [tableFixture({ id: 1, seats: 1, seatedCount: 1 })],
      [
        guestFixture({ id: 8, displayName: 'Ion', assignment: { tableId: 1, tableName: 'Masa 1', seatIndex: 0 } }),
        guestFixture({ id: 9, displayName: 'Ana' }),
      ],
      summaryFixture({ seatsTotal: 1, seated: 1, freeSeats: 0 }),
    );
    const card = (fixture.nativeElement as HTMLElement).querySelector(
      '.wt-table-card',
    ) as HTMLElement;
    card.dispatchEvent(dragEvent('drop', 9));

    await vi.waitFor(() => {
      const api = TestBed.inject(ApiService) as unknown as {
        seatingSeatFirstFree: ReturnType<typeof vi.fn>;
      };
      expect(api.seatingSeatFirstFree).not.toHaveBeenCalled();
    });
  });
});

describe('Seating - previzualizare la mutarea locurilor', () => {
  beforeEach(async () => {
    await provideSeatingTestBed();
  });

  interface SeatDataTransfer {
    types: string[];
    data: Record<string, string>;
    effectAllowed: string;
    dropEffect: string;
    setData: (mime: string, value: string) => void;
    getData: (mime: string) => string;
    setDragImage: () => void;
  }

  /** Un `DragEvent` cu payload-ul unui loc, pentru o singură țintă. */
  function seatDragEvent(type: string, seatIndex: number): DragEvent {
    const data: SeatDataTransfer = {
      types: [],
      data: {},
      effectAllowed: 'none',
      dropEffect: 'none',
      setData: (mime: string, value: string): void => {
        data.types = [mime];
        data.data[mime] = value;
      },
      getData: (mime: string): string => data.data[mime] ?? '',
      setDragImage: (): void => undefined,
    };
    const event: DragEvent = new Event(type, { bubbles: true, cancelable: true }) as DragEvent;
    Object.assign(event, { dataTransfer: data as unknown as DataTransfer });
    data.setData('application/x-seating-seat', JSON.stringify({ seatIndex }));
    return event;
  }

  /** Așteaptă un cadru, cât timp emisia de previzualizare e programată. */
  function nextFrame(): Promise<void> {
    return new Promise<void>((resolve: () => void) => {
      requestAnimationFrame(() => resolve());
    });
  }

  it('dragover arată locul fantomă și axa, dragleave le ascunde', async () => {
    const fixture = await setup(
      [tableFixture({ id: 1, seats: 4 })],
      [],
      summaryFixture({ seatsTotal: 4 }),
    );
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLElement>('.wt-table-card')?.click();
    fixture.detectChanges();
    const seat = root.querySelector('.wt-seat') as HTMLElement;
    const stage = root.querySelector('.wt-seating__stage') as HTMLElement;

    seat.dispatchEvent(seatDragEvent('dragstart', 0));
    stage.dispatchEvent(seatDragEvent('dragover', 0));
    await nextFrame();
    fixture.detectChanges();

    const ghost = stage.querySelector('.wt-seat--ghost');
    expect(ghost?.textContent?.trim()).toBe('1');
    expect(stage.querySelector('.wt-seating__track circle')).toBeTruthy();

    stage.dispatchEvent(seatDragEvent('dragleave', 0));
    fixture.detectChanges();
    expect(stage.querySelector('.wt-seat--ghost')).toBeNull();
    seat.dispatchEvent(seatDragEvent('dragend', 0));
  });

  it('săgeata blocată de spațiul dintre scaune nu mută locul', async () => {
    const fixture = await setup(
      [tableFixture({ id: 1, seats: 20, seatGap: 10 })],
      [],
      summaryFixture({ seatsTotal: 20, seated: 0, freeSeats: 20, occupancyPercent: 0 }),
    );
    const api = TestBed.inject(ApiService) as unknown as {
      seatingSetSeatPosition: ReturnType<typeof vi.fn>;
    };
    api.seatingSetSeatPosition.mockClear();
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLElement>('.wt-table-card')?.click();
    fixture.detectChanges();

    const seat = root.querySelector('.wt-seat') as HTMLElement;
    seat.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
    );
    fixture.detectChanges();
    await fixture.whenStable();

    expect(api.seatingSetSeatPosition).not.toHaveBeenCalled();
  });

  it('săgețile afișează axa, care dispare după 1200 ms', async () => {
    const fixture = await setup(
      [tableFixture({ id: 1, seats: 4 })],
      [],
      summaryFixture({ seatsTotal: 4 }),
    );
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLElement>('.wt-table-card')?.click();
    fixture.detectChanges();
    const seat = root.querySelector('.wt-seat') as HTMLElement;
    const hint = (): HTMLElement =>
      root.querySelector('.wt-seating__stage-hint') as HTMLElement;

    vi.useFakeTimers();
    try {
      seat.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
      );
      fixture.detectChanges();
      expect(hint().textContent).toContain('pe inel');

      vi.advanceTimersByTime(1200);
      fixture.detectChanges();
      expect(hint().textContent).not.toContain('pe inel');
    } finally {
      vi.useRealTimers();
      fixture.destroy();
    }
  });
});
