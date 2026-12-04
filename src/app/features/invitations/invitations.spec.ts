import { ApplicationRef } from '@angular/core';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { providePrimeNG } from 'primeng/config';
import { MessageService } from 'primeng/api';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';

import { Invitations } from './invitations';
import { cleanupDialogs } from '../../shared/dialog/testing/dialog-test-cleanup';
import { ApiService } from '../../core/api.service';
import { InvitationsStore } from '../../core/invitations.store';
import { EventContextService } from '../../core/services/event-context.service';
import { ShortcutService } from '../../core/services/shortcut.service';

import { Event, Guest, Invitation, Nomenclature } from '../../core/models';
import { RO } from '../../core/i18n/ro';
import { WEDDING_PRESET, THEME_OPTIONS } from '../../core/theme/theme.config';
import { guestFixture } from '../../shared/testing/fixtures';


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

interface InvitationsTestable {
  toggleSelection(id: number, checked: boolean): void;
  openEdit(row: unknown): void;
}

async function setup(api: Partial<ApiService>): Promise<{
  fixture: ComponentFixture<Invitations>;
  component: InvitationsTestable;
  store: InvitationsStore;
}> {
  await TestBed.configureTestingModule({
    imports: [Invitations],
    providers: [
      provideRouter([]),
      providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
      MessageService,
      PrimeDialogService,
      { provide: ApiService, useValue: api },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(Invitations);
  const store = TestBed.inject(InvitationsStore);
  const context = TestBed.inject(EventContextService);
  await context.load();
  await store.load();
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, component: fixture.componentInstance as unknown as InvitationsTestable, store };
}

describe('Invitations - afișare și grupare', () => {

  it('afișează antet de grup cu numele evenimentului și numărul de invitații', async () => {
    const api = apiMock({
      eventsList: vi.fn().mockResolvedValue([event(1, 'Nuntă', '2028-09-23')]),
      guestsList: vi.fn().mockResolvedValue([guestFixture({ id: 1, name: 'Ana' })]),
      invitationsListForGuest: vi.fn().mockResolvedValue([invitation(1, 1, 1)]),
    });
    const { fixture } = await setup(api);
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Nuntă');
    expect(text).toContain('1 invitație');
  });

  it('nu afișează antet de grup când un eveniment este selectat', async () => {
    const api = apiMock({
      eventsList: vi.fn().mockResolvedValue([event(1, 'Nuntă', '2028-09-23')]),
      guestsList: vi.fn().mockResolvedValue([guestFixture({ id: 1, name: 'Ana' })]),
      invitationsListForGuest: vi.fn().mockResolvedValue([invitation(1, 1, 1)]),
    });
    const { fixture } = await setup(api);
    const context = TestBed.inject(EventContextService);
    context.select(1);
    fixture.detectChanges();
    const headers = fixture.nativeElement.querySelectorAll('.wt-invitations__group-head');
    expect(headers.length).toBe(0);
  });

  it('afișează starea goală cu CTA către invitați', async () => {
    const { fixture } = await setup(apiMock());
    const cta = fixture.nativeElement.querySelector('.wt-invitations__empty .wt-button--primary');
    expect(cta).toBeTruthy();
  });

  it('starea goală din filtre oferă buton care readuce rândurile', async () => {
    const api = apiMock({
      eventsList: vi.fn().mockResolvedValue([event(1, 'Nuntă', '2028-09-23')]),
      guestsList: vi.fn().mockResolvedValue([guestFixture({ id: 1, name: 'Ana' })]),
      invitationsListForGuest: vi.fn().mockResolvedValue([invitation(1, 1, 1, { statusId: 1 })]),
    });
    const { fixture, store } = await setup(api);
    const root: HTMLElement = fixture.nativeElement as HTMLElement;
    store.toggleStatusFilter(99);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const clear: HTMLButtonElement | null = root.querySelector<HTMLButtonElement>(
      '.wt-invitations__empty button.wt-button--ghost',
    );
    expect(clear?.textContent).toContain(RO.invitations.emptyClearFilters);

    clear?.click();
    fixture.detectChanges();
    expect(root.querySelectorAll('.wt-invitations__row').length).toBeGreaterThan(0);
    expect(root.querySelector('.wt-invitations__empty')).toBeNull();
  });

  it('afișează datele în format dd.MM.yyyy, nu ISO brut', async () => {
    const api = apiMock({
      eventsList: vi.fn().mockResolvedValue([event(1, 'Nuntă', '2028-09-23')]),
      guestsList: vi.fn().mockResolvedValue([guestFixture({ id: 1, name: 'Ana' })]),
      invitationsListForGuest: vi.fn().mockResolvedValue([
        invitation(1, 1, 1, { sentOn: '2027-09-24', respondedOn: '2027-10-01', remindOn: '2027-09-20' }),
      ]),
    });
    const { fixture } = await setup(api);
    const text: string = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(text).toContain('24.09.2027');
    expect(text).toContain('01.10.2027');
    expect(text).toContain('20.09.2027');
    expect(text).not.toContain('2027-09-24');
    expect(text).not.toContain('2027-10-01');
    expect(text).not.toContain('2027-09-20');
  });
});

describe('Invitations - foaie de editare', () => {

  afterEach(async () => {
    await cleanupDialogs();
  });

  it('randul afișează eticheta statusului și nu mai conține select în tabel', async () => {
    const api = apiMock({
      eventsList: vi.fn().mockResolvedValue([event(1, 'Nuntă', '2028-09-23')]),
      guestsList: vi.fn().mockResolvedValue([guestFixture({ id: 1, name: 'Ana' })]),
      nomenclatureList: vi.fn().mockResolvedValue([status(1, 'pending', 'În așteptare')]),
      invitationsListForGuest: vi.fn().mockResolvedValue([invitation(1, 1, 1, { statusId: 1 })]),
    });
    const { fixture } = await setup(api);
    const root: HTMLElement = fixture.nativeElement as HTMLElement;
    const table: HTMLElement | null = root.querySelector('.wt-invitations__table-wrap p-table');

    expect(table).not.toBeNull();
    expect(table?.querySelector('.wt-invitations__tag')?.textContent).toContain('În așteptare');
    expect(table?.querySelectorAll('tbody p-select').length).toBe(0);
  });

  it('deschide foaia de editare prin DialogService cu titlul de editare', async () => {
    const api = apiMock({
      eventsList: vi.fn().mockResolvedValue([event(1, 'Nuntă', '2028-09-23')]),
      guestsList: vi.fn().mockResolvedValue([guestFixture({ id: 1, name: 'Ana' })]),
      invitationsListForGuest: vi.fn().mockResolvedValue([invitation(1, 1, 1)]),
    });
    const { fixture, component } = await setup(api);
    const row = { invitation: invitation(1, 1, 1), guest: guestFixture({ id: 1, name: 'Ana' }), event: event(1, 'Nuntă', '2028-09-23') };
    component.openEdit(row);
    await fixture.whenStable();

    const sheet: HTMLElement | null = document.querySelector<HTMLElement>('.p-dialog.wt-sheet');
    expect(sheet).not.toBeNull();
    expect(sheet?.textContent).toContain(RO.invitations.editTitle);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await fixture.whenStable();
  });
});

describe('Invitations - scurtături', () => {

  it('mod+F pune focusul pe câmpul de căutare', async () => {
    const { fixture, component } = await setup(apiMock());
    const shortcuts = TestBed.inject(ShortcutService);
    shortcuts.start();
    const input = fixture.nativeElement.querySelector('.wt-invitations__search-input') as HTMLInputElement;
    (component as unknown as { registerSearch: (el: HTMLInputElement) => void }).registerSearch(input);
    const focus = vi.spyOn(input, 'focus');
    const event = new KeyboardEvent('keydown', { key: 'f', ctrlKey: true });
    document.dispatchEvent(event);
    expect(focus).toHaveBeenCalled();
  });
});
describe('Invitations - toolbar mereu vizibil', () => {
  it('toolbarul se randează și fără selecție, cu acțiunile inactive, active după selecție', async () => {
    const api = apiMock({
      eventsList: vi.fn().mockResolvedValue([event(1, 'Nuntă', '2028-09-23')]),
      guestsList: vi.fn().mockResolvedValue([guestFixture({ id: 1, name: 'Ana' }), guestFixture({ id: 2, name: 'Bogdan' })]),
      invitationsListForGuest: vi.fn().mockImplementation((guestId: number) =>
        Promise.resolve([invitation(guestId * 10, guestId, 1)]),
      ),
    });
    const { fixture, component } = await setup(api);
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.wt-invitations__selection')).toBeNull();
    const toolbar = el.querySelector('.wt-invitations__toolbar') as HTMLElement;
    expect(toolbar).toBeTruthy();
    const deselect = toolbar.querySelector('.wt-iconbtn') as HTMLButtonElement;
    expect(deselect.disabled).toBe(true);
    expect(el.querySelector('.wt-invitations__count')).toBeNull();

    component.toggleSelection(10, true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    TestBed.inject(ApplicationRef).tick();
    fixture.detectChanges();
    expect(deselect.disabled).toBe(false);
    const count = el.querySelector('.wt-invitations__count') as HTMLElement;
    expect(count.textContent?.trim()).toBe('1 selectate');

    component.toggleSelection(10, false);
    fixture.detectChanges();
    expect(el.querySelector('.wt-invitations__count')).toBeNull();
  });
});

describe('Invitations - paginare', () => {
  interface InvitationsPaged {
    onPage(event: { first: number; rows: number }): void;
    onSearch(value: string): void;
    pageFirst(): number;
  }

  /** Textele numelor vizibile, în ordinea DOM. */
  function visibleNames(el: HTMLElement): string[] {
    return Array.from(
      el.querySelectorAll('.wt-invitations__name') as NodeListOf<HTMLElement>,
    ).map((node) => node.textContent?.trim() ?? '');
  }

  it('pagina 2 arată restul invitațiilor, cu grupul evenimentului reconstruit', async () => {
    const guests: Guest[] = [];
    for (let i = 1; i <= 12; i += 1) {
      guests.push(guestFixture({ id: i, name: `Invitat ${String(i).padStart(2, '0')}` }));
    }
    const api = apiMock({
      eventsList: vi.fn().mockResolvedValue([event(1, 'Nuntă', '2028-09-23')]),
      guestsList: vi.fn().mockResolvedValue(guests),
      invitationsListForGuest: vi.fn().mockImplementation((guestId: number) =>
        Promise.resolve([invitation(guestId, guestId, 1)]),
      ),
    });
    const { fixture, component } = await setup(api);
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelectorAll('.wt-invitations__row').length).toBe(10);
    expect(el.querySelector('.wt-invitations__footer p-paginator')).toBeTruthy();
    expect(el.querySelector('.wt-invitations__footer .wt-invitations__range')).toBeTruthy();
    expect(visibleNames(el)).toContain('Invitat 01');

    (component as unknown as InvitationsPaged).onPage({ first: 10, rows: 10 });
    fixture.detectChanges();

    expect(visibleNames(el)).toEqual(['Invitat 11', 'Invitat 12']);
    const headers: string[] = Array.from(
      el.querySelectorAll('.wt-invitations__group-name') as NodeListOf<HTMLElement>,
    ).map((node) => node.textContent?.trim() ?? '');
    expect(headers).toEqual(['Nuntă']);
    const counts: string[] = Array.from(
      el.querySelectorAll('.wt-invitations__group-count') as NodeListOf<HTMLElement>,
    ).map((node) => node.textContent?.trim() ?? '');
    expect(counts).toEqual(['2 invitații']);
  });

  it('căutarea revine la prima pagină', async () => {
    const guests: Guest[] = [];
    for (let i = 1; i <= 12; i += 1) {
      guests.push(guestFixture({ id: i, name: `Invitat ${String(i).padStart(2, '0')}` }));
    }
    const api = apiMock({
      eventsList: vi.fn().mockResolvedValue([event(1, 'Nuntă', '2028-09-23')]),
      guestsList: vi.fn().mockResolvedValue(guests),
      invitationsListForGuest: vi.fn().mockImplementation((guestId: number) =>
        Promise.resolve([invitation(guestId, guestId, 1)]),
      ),
    });
    const { fixture, component } = await setup(api);
    const paged = component as unknown as InvitationsPaged;
    paged.onPage({ first: 10, rows: 10 });
    fixture.detectChanges();
    expect(paged.pageFirst()).toBe(10);

    paged.onSearch('Invitat 01');
    fixture.detectChanges();
    expect(paged.pageFirst()).toBe(0);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.wt-invitations__row').length).toBe(1);
    expect(visibleNames(el)).toEqual(['Invitat 01']);
  });
});
