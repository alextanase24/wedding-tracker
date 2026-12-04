import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { providePrimeNG } from 'primeng/config';
import { MessageService } from 'primeng/api';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';

import { Dashboard } from './dashboard';
import { ApiService } from '../../core/api.service';
import { EventContextService } from '../../core/services/event-context.service';
import { DialogService } from '../../shared/dialog/dialog.service';
import { GuestDialog } from '../guests/guest-dialog/guest-dialog';
import { Event, Invitation, Nomenclature } from '../../core/models';
import { WEDDING_PRESET, THEME_OPTIONS } from '../../core/theme/theme.config';
import { cleanupDialogs } from '../../shared/dialog/testing/dialog-test-cleanup';
import { guestFixture, taskFixture } from '../../shared/testing/fixtures';

/** Construiește un eveniment de test. */
function event(partial: Partial<Event> & Pick<Event, 'id'>): Event {
  return {
    name: `Eveniment ${partial.id}`,
    date: '2999-01-01',
    location: 'Cluj',
    isEstimated: false,
    ...partial,
  };
}

/** Construiește o valoare de nomenclator de status de test. */
function statusNom(id: number, label: string): Nomenclature {
  return {
    id,
    kind: 'invitation_status',
    code: label,
    label,
    color: '#3b82f6',
    sortOrder: id,
    isSystem: true,
    deletedAt: null,
    usageCount: 0,
  };
}

/** Construiește o invitație de test pentru un invitat și un status. */
function invitation(guestId: number, statusId: number): Invitation {
  return {
    id: guestId * 10 + statusId,
    guestId,
    eventId: 1,
    statusId,
    channelId: null,
    sentOn: null,
    respondedOn: null,
    remindOn: null,
    notes: null,
    deletedAt: null,
  };
}

type ApiMock = Partial<Record<keyof ApiService, ReturnType<typeof vi.fn>>>;

/** Dublura API-ului pentru panou. */
function apiMock(): ApiMock {
  return {
    eventsList: vi.fn().mockResolvedValue([event({ id: 1 })]),
    guestsList: vi.fn().mockResolvedValue([]),
    invitationsListForGuest: vi.fn().mockResolvedValue([]),
    expensesList: vi.fn().mockResolvedValue([]),
    expensesTotals: vi
      .fn()
      .mockResolvedValue({ estimated: 0, actual: 0, paid: 0, remaining: 0 }),
    giftsSummary: vi
      .fn()
      .mockResolvedValue({ moneyTotal: 0, giftsCount: 0 }),
    expensePaymentsList: vi.fn().mockResolvedValue([]),
    tasksSummary: vi.fn().mockResolvedValue({
      open: 0,
      overdue: 0,
      done: 0,
      dueNext7Days: 0,
      upcoming: [],
    }),
    nomenclatureList: vi.fn().mockResolvedValue([]),
    settingsGet: vi.fn().mockResolvedValue(null),
    settingsSet: vi.fn().mockResolvedValue(undefined),
  };
}

/** Configurează TestBed-ul panoului cu evenimentul selectat. */
async function setup(api: ApiMock = apiMock()): Promise<{
  fixture: ReturnType<typeof TestBed.createComponent<Dashboard>>;
}> {
  await TestBed.configureTestingModule({
    imports: [Dashboard],
    providers: [
      provideRouter([]),
      providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
      PrimeDialogService,
      MessageService,
      { provide: ApiService, useValue: api },
    ],
  }).compileComponents();
  const context: EventContextService = TestBed.inject(EventContextService);
  await context.load();
  context.select(1);
  const fixture = TestBed.createComponent(Dashboard);
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture };
}

describe('Dashboard - panou eveniment selectat', () => {
  afterEach(async () => {
    await cleanupDialogs();
  });

  it('afișează zilele rămase și locația în antet', async () => {
    const { fixture } = await setup();
    const text: string = fixture.nativeElement.querySelector('.wt-dashboard__facts')?.textContent ?? '';
    expect(text).toContain('Zile rămase');
    expect(text).toContain('Cluj');
  });

  it('marchează evenimentul cu dată trecută drept încheiat', async () => {
    const api = apiMock();
    (api.eventsList as ReturnType<typeof vi.fn>).mockResolvedValue([
      event({ id: 1, date: '2000-01-01' }),
    ]);
    const { fixture } = await setup(api);
    const text: string =
      (fixture.nativeElement as HTMLElement).querySelector('.wt-dashboard__facts')?.textContent ?? '';
    expect(text).toContain('Eveniment încheiat');
  });

  it('afișează starea goală cu CTA în carduri fără date', async () => {
    const { fixture } = await setup();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelectorAll('.wt-dashboard__card').length).toBe(4);
    expect(element.querySelectorAll('.wt-dashboard__empty').length).toBe(4);
    expect(element.textContent).toContain('Adaugă primul invitat');
    expect(element.textContent).toContain('Adaugă primul cadou');
  });

  it('CTA-ul din cardul de invitați deschide foaia cu evenimentul pre-bifat', async () => {
    const { fixture } = await setup();
    const dialogs: DialogService = TestBed.inject(DialogService);
    const openSpy = vi.spyOn(dialogs, 'open').mockResolvedValue(null);

    const buttons: HTMLButtonElement[] = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
        '.wt-dashboard__card .wt-button',
      ),
    );
    const addGuest: HTMLButtonElement | undefined = buttons.find((button: HTMLButtonElement) =>
      (button.textContent ?? '').includes('Adaugă primul invitat'),
    );
    addGuest?.click();

    expect(openSpy).toHaveBeenCalledWith(
      GuestDialog,
      expect.objectContaining({ data: { guest: null, defaultEventIds: [1] } }),
    );
  });

  it('cartează invitați, buget și sarcini în carduri', async () => {
    const api = apiMock();
    (api.guestsList as ReturnType<typeof vi.fn>).mockResolvedValue([
      guestFixture({ id: 1 }),
      guestFixture({ id: 2 }),
    ]);
    (api.invitationsListForGuest as ReturnType<typeof vi.fn>).mockImplementation((guestId: number) =>
      Promise.resolve([invitation(guestId, 1)]),
    );
    (api.nomenclatureList as ReturnType<typeof vi.fn>).mockResolvedValue([
      statusNom(1, 'Trimisă'),
      statusNom(2, 'Confirmată'),
    ]);
    (api.expensesTotals as ReturnType<typeof vi.fn>).mockResolvedValue({
      estimated: 300000,
      actual: 250000,
      paid: 100000,
      remaining: 150000,
    });
    (api.expensePaymentsList as ReturnType<typeof vi.fn>).mockResolvedValue([
      { id: 1, expenseId: 7, amount: 10000, dueOn: '2000-01-01', paidOn: null, note: null, deletedAt: null },
    ]);
    (api.expensesList as ReturnType<typeof vi.fn>).mockResolvedValue([
      { id: 7, eventId: 1 },
    ]);
    (api.tasksSummary as ReturnType<typeof vi.fn>).mockResolvedValue({
      open: 4,
      overdue: 1,
      done: 2,
      dueNext7Days: 3,
      upcoming: [taskFixture({ id: 1 }), taskFixture({ id: 2 })],
    });

    const { fixture } = await setup(api);
    const element: HTMLElement = fixture.nativeElement;

    const guestsCard: string =
      element.querySelectorAll('.wt-dashboard__card')[0]?.textContent ?? '';
    expect(guestsCard).toContain('2');
    expect(guestsCard).toContain('invitați');
    expect(guestsCard).toContain('Trimisă · 2');

    const budgetCard: string =
      element.querySelectorAll('.wt-dashboard__card')[1]?.textContent ?? '';
    expect(budgetCard).toContain('3.000,00 RON');
    expect(budgetCard).toContain('100,00 RON');
    expect(budgetCard).toContain('Restant');

    const tasksCard: string =
      element.querySelectorAll('.wt-dashboard__card')[3]?.textContent ?? '';
    expect(tasksCard).toContain('Sarcina 1');

    // Cardul al 4-lea (cadouri) nu rupe cardurile anterioare.
    const giftsCard: string =
      element.querySelectorAll('.wt-dashboard__card')[2]?.textContent ?? '';
    expect(giftsCard).toContain('Cadouri vs cheltuieli');
  });
});
