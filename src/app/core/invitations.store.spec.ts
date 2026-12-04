import { TestBed } from '@angular/core/testing';
import { providePrimeNG } from 'primeng/config';

import { InvitationsStore } from './invitations.store';
import { ApiService } from './api.service';
import { EventContextService } from './services/event-context.service';
import { ToastService } from './services/toast.service';
import { Event, Invitation, Nomenclature } from './models';
import { WEDDING_PRESET, THEME_OPTIONS } from './theme/theme.config';
import { guestFixture } from '../shared/testing/fixtures';

function event(id: number, name: string, date: string | null): Event {
  return { id, name, date, location: null, isEstimated: false };
}

function status(id: number, code: string, label: string): Nomenclature {
  return { id, kind: 'invitation_status', code, label, color: '#3b82f6', sortOrder: id, isSystem: true, deletedAt: null, usageCount: 0 };
}

function channel(id: number, code: string, label: string): Nomenclature {
  return { id, kind: 'invitation_channel', code, label, color: null, sortOrder: id, isSystem: true, deletedAt: null, usageCount: 0 };
}

function invitation(
  id: number,
  guestId: number,
  eventId: number,
  overrides: Partial<Invitation> = {},
): Invitation {
  return {
    id,
    guestId,
    eventId,
    statusId: 1,
    channelId: null,
    sentOn: null,
    respondedOn: null,
    remindOn: null,
    notes: null,
    deletedAt: null,
    ...overrides,
  };
}

function apiMock(overrides: Partial<ApiService> = {}): Partial<ApiService> {
  return {
    eventsList: vi.fn().mockResolvedValue([]),
    settingsGet: vi.fn().mockResolvedValue(null),
    settingsSet: vi.fn().mockResolvedValue(undefined),
    guestsList: vi.fn().mockResolvedValue([]),
    nomenclatureList: vi.fn().mockResolvedValue([]),
    invitationsListForGuest: vi.fn().mockResolvedValue([]),
    invitationsUpdate: vi.fn().mockResolvedValue(invitation(1, 1, 1)),
    ...overrides,
  };
}

async function makeStore(api: Partial<ApiService>): Promise<InvitationsStore> {
  await TestBed.configureTestingModule({
    providers: [
      providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
      { provide: ApiService, useValue: api },
      { provide: ToastService, useValue: { undo: vi.fn(), success: vi.fn(), error: vi.fn() } },
    ],
  }).compileComponents();
  return TestBed.inject(InvitationsStore);
}

describe('InvitationsStore - rânduri și grupare', () => {
  it('construiește rânduri invitat × eveniment și le grupează după dată', async () => {
    const api = apiMock({
      eventsList: vi.fn().mockResolvedValue([
        event(1, 'Nuntă', '2028-09-23'),
        event(2, 'Cununie', '2027-09-24'),
        event(3, 'Fără dată', null),
      ]),
      guestsList: vi.fn().mockResolvedValue([guestFixture({ id: 1, name: 'Ana' }), guestFixture({ id: 2, name: 'Bogdan' }), guestFixture({ id: 3, name: 'Cara' })]),
      invitationsListForGuest: vi.fn().mockImplementation((guestId: number) =>
        Promise.resolve([invitation(guestId * 10, guestId, guestId)]),
      ),
    });
    const store = await makeStore(api);
    await store.load();

    const rows = store.rows();
    expect(rows.length).toBe(3);

    const groups = store.groupedView();
    expect(groups.map((g) => g.eventId)).toEqual([2, 1, 3]);
    expect(groups[2].undated).toBe(true);
  });

  it('ascunde gruparea când un eveniment este selectat (listă plată)', async () => {
    const api = apiMock({
      eventsList: vi.fn().mockResolvedValue([event(1, 'Nuntă', '2028-09-23')]),
      guestsList: vi.fn().mockResolvedValue([guestFixture({ id: 1, name: 'Ana' })]),
      invitationsListForGuest: vi.fn().mockResolvedValue([invitation(1, 1, 1)]),
    });
    const store = await makeStore(api);
    const context = TestBed.inject(EventContextService);
    await context.load();
    await store.load();
    context.select(1);

    expect(store.groupedView()).toEqual([]);
    expect(store.rows().length).toBe(1);
  });

  it('filtrează după căutare, canal, status și scadență', async () => {
    const api = apiMock({
      eventsList: vi.fn().mockResolvedValue([event(1, 'Nuntă', '2028-09-23')]),
      guestsList: vi.fn().mockResolvedValue([guestFixture({ id: 1, name: 'Ana' }), guestFixture({ id: 2, name: 'Bogdan' })]),
      nomenclatureList: vi.fn().mockImplementation((kind: string) =>
        Promise.resolve(
          kind === 'invitation_status'
            ? [status(1, 'sent', 'Trimisă'), status(2, 'confirmed', 'Confirmată')]
            : [channel(1, 'email', 'Email')],
        ),
      ),
      invitationsListForGuest: vi.fn().mockImplementation((guestId: number) =>
        Promise.resolve([
          invitation(guestId * 10, guestId, 1, {
            statusId: guestId === 1 ? 1 : 2,
            channelId: guestId === 1 ? 1 : null,
            remindOn: guestId === 1 ? '2020-01-01' : null,
          }),
        ]),
      ),
    });
    const store = await makeStore(api);
    store.setClock(() => new Date(2026, 5, 15));
    await store.load();

    store.setSearch('Ana');
    expect(store.rows().length).toBe(1);

    store.setSearch('');
    store.setChannelFilter(1);
    expect(store.rows().length).toBe(1);

    store.setChannelFilter(null);
    store.toggleStatusFilter(2);
    expect(store.rows().length).toBe(1);
    store.toggleStatusFilter(2);
    expect(store.rows().length).toBe(2);

    store.setDueOnly(true);
    expect(store.rows().length).toBe(1);
  });

  it('numără invitațiile pe status pentru chipuri', async () => {
    const api = apiMock({
      eventsList: vi.fn().mockResolvedValue([event(1, 'Nuntă', '2028-09-23')]),
      guestsList: vi.fn().mockResolvedValue([guestFixture({ id: 1, name: 'Ana' }), guestFixture({ id: 2, name: 'Bogdan' })]),
      nomenclatureList: vi.fn().mockImplementation((kind: string) =>
        Promise.resolve(kind === 'invitation_status' ? [status(1, 'sent', 'Trimisă'), status(2, 'confirmed', 'Confirmată')] : []),
      ),
      invitationsListForGuest: vi.fn().mockImplementation((guestId: number) =>
        Promise.resolve([invitation(guestId * 10, guestId, 1, { statusId: guestId })]),
      ),
    });
    const store = await makeStore(api);
    await store.load();

    const counts = store.statusCounts();
    expect(counts.get(1)).toBe(1);
    expect(counts.get(2)).toBe(1);
  });
});

describe('InvitationsStore - scadență mementouri', () => {
  async function storeWith(remindOn: string | null, statusId: number): Promise<InvitationsStore> {
    const api = apiMock({
      eventsList: vi.fn().mockResolvedValue([event(1, 'Nuntă', '2028-09-23')]),
      guestsList: vi.fn().mockResolvedValue([guestFixture({ id: 1, name: 'Ana' })]),
      nomenclatureList: vi.fn().mockImplementation((kind: string) =>
        Promise.resolve(kind === 'invitation_status' ? [status(1, 'sent', 'Trimisă'), status(2, 'confirmed', 'Confirmată'), status(3, 'unconfirmed', 'Neconfirmată')] : []),
      ),
      invitationsListForGuest: vi.fn().mockResolvedValue([invitation(1, 1, 1, { statusId, remindOn })]),
    });
    const store = await makeStore(api);
    store.setClock(() => new Date(2026, 5, 15));
    await store.load();
    return store;
  }

  it('scadentă când remind_on <= azi și status sent', async () => {
    const store = await storeWith('2026-06-15', 1);
    expect(store.isReminderDue(invitation(1, 1, 1, { statusId: 1, remindOn: '2026-06-15' }))).toBe(true);
  });

  it('ne scadentă când remind_on este în viitor', async () => {
    const store = await storeWith('2026-06-16', 1);
    expect(store.isReminderDue(invitation(1, 1, 1, { statusId: 1, remindOn: '2026-06-16' }))).toBe(false);
  });

  it('ne scadentă când statusul nu este sent/unconfirmed', async () => {
    const store = await storeWith('2020-01-01', 2);
    expect(store.isReminderDue(invitation(1, 1, 1, { statusId: 2, remindOn: '2020-01-01' }))).toBe(false);
  });

  it('ne scadentă când nu există dată', async () => {
    const store = await storeWith('2020-01-01', 1);
    expect(store.isReminderDue(invitation(1, 1, 1, { statusId: 1, remindOn: null }))).toBe(false);
  });
});