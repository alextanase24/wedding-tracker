import { ApplicationRef } from '@angular/core';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { providePrimeNG } from 'primeng/config';
import { MessageService } from 'primeng/api';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import { DialogService } from '../../shared/dialog/dialog.service';
import { Guests } from './guests';
import { GuestDialog } from './guest-dialog/guest-dialog';
import { ApiService } from '../../core/api.service';
import { GuestsStore } from '../../core/guests.store';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import { EventContextService } from '../../core/services/event-context.service';
import { Guest } from '../../core/models';
import { guestFixture } from '../../shared/testing/fixtures';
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

function apiMock(): Partial<ApiService> {
  return {
    guestsList: vi.fn().mockResolvedValue([]),
    guestsCreate: vi.fn().mockResolvedValue({ id: 1 }),
    guestsUpdate: vi.fn().mockResolvedValue({ id: 1 }),
    guestsSoftDelete: vi.fn().mockResolvedValue(undefined),
    guestsRestore: vi.fn().mockResolvedValue(undefined),
    guestsBulkSoftDelete: vi.fn().mockResolvedValue(undefined),
    guestsCreatePlusOne: vi.fn().mockResolvedValue({
      id: 9,
      name: null,
      displayName: 'Însoțitor Ana',
      phone: null,
      email: null,
      guestTypeId: null,
      sideId: null,
      groupId: null,
      groupName: null,
      plusOneOf: 1,
      ageCategory: 'adult',
      dietaryNotes: null,
      notes: null,
      deletedAt: null,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    }),
    invitationsListForGuest: vi.fn().mockResolvedValue([]),
    nomenclatureUpdate: vi.fn().mockResolvedValue({ id: 1 }),
    nomenclatureSoftDelete: vi.fn().mockResolvedValue(undefined),
    eventsList: vi.fn().mockResolvedValue([]),
    settingsGet: vi.fn().mockResolvedValue(null),
    settingsSet: vi.fn().mockResolvedValue(undefined),
    nomenclatureList: vi.fn().mockResolvedValue([]),
    guestsSetTags: vi.fn().mockResolvedValue([]),
  };
}

/** Înregistrează dependențele comune ale paginii de invitați. */
function provideGuestsTestBed(): Promise<unknown> {
  return TestBed.configureTestingModule({
    imports: [Guests],
    providers: [
      provideRouter([]),
      providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
      PrimeDialogService,
      MessageService,
      { provide: ApiService, useValue: apiMock() },
    ],
  }).compileComponents();
}

describe('Guests - CTA stare goală', () => {
  beforeEach(async () => {
    await provideGuestsTestBed();
  });

  it('butonul „Adaugă primul invitat” deschide foaia de creare', async () => {
    const fixture = TestBed.createComponent(Guests);
    const store = TestBed.inject(GuestsStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const cta = fixture.nativeElement.querySelector('.wt-guests__empty .wt-button--primary') as HTMLButtonElement;
    expect(cta).toBeTruthy();

    cta.click();
    await vi.waitFor(() => {
      tick();
      const dialog = document.querySelector('.wt-sheet') as HTMLElement | null;
      expect(dialog).toBeTruthy();
      expect(dialog?.querySelector('.wt-sheet__title')?.textContent?.trim()).toBe('Invitat nou');
    });
  });
});

describe('Guests - evenimentul implicit la creare', () => {
  beforeEach(async () => {
    await provideGuestsTestBed();
  });

  it('bifează evenimentul selectat, iar pentru „toate” nu bifează niciun eveniment', async () => {
    const api = TestBed.inject(ApiService) as unknown as { eventsList: ReturnType<typeof vi.fn> };
    api.eventsList.mockResolvedValue([
      { id: 1, name: 'Cununie', date: '2026-06-01', location: null, isEstimated: false },
      { id: 2, name: 'Petrecere', date: null, location: null, isEstimated: false },
    ]);
    const eventContext = TestBed.inject(EventContextService);
    await eventContext.load();

    const fixture = TestBed.createComponent(Guests);
    const store = TestBed.inject(GuestsStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      openCreate: () => void;
    };
    const dialogs = TestBed.inject(DialogService);
    const openSpy = vi.spyOn(dialogs, 'open').mockResolvedValue(null);

    eventContext.select(2);
    component.openCreate();
    expect(openSpy).toHaveBeenCalledWith(
      GuestDialog,
      expect.objectContaining({
        heading: 'Invitat nou',
        data: { guest: null, defaultEventIds: [2] },
      }),
    );

    eventContext.clear();
    component.openCreate();
    expect(openSpy).toHaveBeenLastCalledWith(
      GuestDialog,
      expect.objectContaining({ data: { guest: null, defaultEventIds: [] } }),
    );
    openSpy.mockRestore();
  });
});

interface GuestsTestable {
  toggleSelection(id: number, checked: boolean): void;
  refresh(): void;
}

describe('Guests - bară de acțiuni și paginare', () => {
  beforeEach(async () => {
    await provideGuestsTestBed();
  });

  async function setup(guests: readonly Guest[]): Promise<{
    fixture: ComponentFixture<Guests>;
    component: GuestsTestable;
  }> {
    const api = TestBed.inject(ApiService) as unknown as {
      guestsList: ReturnType<typeof vi.fn>;
    };
    api.guestsList.mockResolvedValue(guests);
    const fixture = TestBed.createComponent(Guests);
    const store = TestBed.inject(GuestsStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return {
      fixture,
      component: fixture.componentInstance as unknown as GuestsTestable,
    };
  }

  function toolbarButton(nativeElement: HTMLElement, label: string): HTMLButtonElement {
    const buttons = [
      ...nativeElement.querySelectorAll<HTMLButtonElement>('.wt-guests__toolbar button'),
    ];
    const button = buttons.find((candidate: HTMLButtonElement) =>
      (candidate.textContent ?? '').trim().includes(label),
    );
    expect(button).toBeTruthy();
    return button as HTMLButtonElement;
  }

  it('indicatorul de selecție arată numărul și dispare la zero', async () => {
    const fixture = (await setup([guestFixture({ id: 1, name: 'Ana' }), guestFixture({ id: 2, name: 'Bogdan' })])).fixture;
    const el = fixture.nativeElement as HTMLElement;
    const count = (): HTMLElement | null => el.querySelector('.wt-guests__count');

    expect(count()).toBeNull();
    expect(el.querySelector('.wt-guests__footer p-tag')).toBeNull();

    const component = fixture.componentInstance as unknown as GuestsTestable;
    component.toggleSelection(1, true);
    component.toggleSelection(2, true);
    fixture.detectChanges();
    expect(count()?.textContent?.trim()).toBe('2 selectate');

    component.toggleSelection(2, false);
    fixture.detectChanges();
    expect(count()?.textContent?.trim()).toBe('1 selectate');
  });

  it('butonul din bară cu selectare multiplă rămâne inactiv fără selecție', async () => {
    const { fixture } = await setup([guestFixture({ id: 1, name: 'Ana' }), guestFixture({ id: 2, name: 'Bogdan' })]);
    const edit = toolbarButton(fixture.nativeElement, 'Editează');
    const add = toolbarButton(fixture.nativeElement, 'Adaugă însoțitor');
    const del = toolbarButton(fixture.nativeElement, 'Șterge');
    expect(edit.disabled).toBe(true);
    expect(add.disabled).toBe(true);
    expect(del.disabled).toBe(true);
  });

  it('cu un singur selectat se activează editarea, cu doi doar ștergerea', async () => {
    const { fixture, component } = await setup([guestFixture({ id: 1, name: 'Ana' }), guestFixture({ id: 2, name: 'Bogdan' })]);
    const edit = toolbarButton(fixture.nativeElement, 'Editează');
    const add = toolbarButton(fixture.nativeElement, 'Adaugă însoțitor');
    const del = toolbarButton(fixture.nativeElement, 'Șterge');

    component.toggleSelection(1, true);
    fixture.detectChanges();
    expect(edit.disabled).toBe(false);
    expect(add.disabled).toBe(false);
    expect(del.disabled).toBe(false);

    component.toggleSelection(2, true);
    fixture.detectChanges();
    expect(edit.disabled).toBe(true);
    expect(add.disabled).toBe(true);
    expect(del.disabled).toBe(false);
  });

  it('butonul de reîmprospătare reîncarcă lista de la backend', async () => {
    const { fixture, component } = await setup([guestFixture({ id: 1, name: 'Ana' })]);
    const api = TestBed.inject(ApiService) as unknown as {
      guestsList: ReturnType<typeof vi.fn>;
    };
    const before = api.guestsList.mock.calls.length;

    toolbarButton(fixture.nativeElement, 'Reîncarcă').click();
    await fixture.whenStable();

    expect(api.guestsList.mock.calls.length).toBeGreaterThan(before);
  });
});

describe('Guests - rânduri de însoțitori', () => {
  beforeEach(async () => {
    await provideGuestsTestBed();
  });

  async function setup(): Promise<ComponentFixture<Guests>> {
    const api = TestBed.inject(ApiService) as unknown as {
      guestsList: ReturnType<typeof vi.fn>;
    };
    api.guestsList.mockResolvedValue([
      guestFixture({ id: 1, name: 'Ana Pop' }),
      { ...guestFixture({ id: 2, name: 'Bogdan' }), plusOneOf: 1, displayName: 'Însoțitor Ana Pop' },
    ]);
    const fixture = TestBed.createComponent(Guests);
    const store = TestBed.inject(GuestsStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('numele afișat este tăiat la spații de la capete', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      guestsList: ReturnType<typeof vi.fn>;
    };
    api.guestsList.mockResolvedValue([
      { ...guestFixture({ id: 1, name: 'Ana Pop' }), displayName: ' Ana Pop ' },
      { ...guestFixture({ id: 2, name: 'Bogdan' }), plusOneOf: 1, displayName: ' Însoțitor Ana Pop ' },
    ]);
    const fixture = TestBed.createComponent(Guests);
    const store = TestBed.inject(GuestsStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const names = [
      ...fixture.nativeElement.querySelectorAll('.wt-guests__name'),
    ].map((el: Element) => (el.textContent ?? '').trim());
    expect(names).toEqual(['Ana Pop', 'Însoțitor Ana Pop']);
  });

  it('meniul însoțitorului oferă ștergerea, cu confirmare și ștergere pe backend', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      guestsList: ReturnType<typeof vi.fn>;
      guestsSoftDelete: ReturnType<typeof vi.fn>;
    };
    api.guestsSoftDelete.mockImplementation((): Promise<void> => {
      api.guestsList.mockResolvedValue([guestFixture({ id: 1, name: 'Ana Pop' })]);
      return Promise.resolve();
    });
    const confirm = TestBed.inject(ConfirmService);
    const fixture = await setup();

    const kebab = fixture.nativeElement.querySelector(
      'tr.wt-guests__row--plusone .wt-iconbtn',
    ) as HTMLButtonElement;
    expect(kebab).toBeTruthy();
    kebab.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const item = [
      ...document.querySelectorAll<HTMLElement>('.p-menu .p-menu-item'),
    ].find((entry: HTMLElement) => (entry.textContent ?? '').includes('Șterge'));
    expect(item).toBeTruthy();
    item?.querySelector<HTMLElement>('.p-menu-item-link')?.click();
    fixture.detectChanges();

    expect(confirm.current()?.danger).toBe(true);
    confirm.resolve(true);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(api.guestsSoftDelete).toHaveBeenCalledWith(2);
    });
    await fixture.whenStable();
    fixture.detectChanges();

    const text: string = fixture.nativeElement.textContent ?? '';
    expect(text).not.toContain('Însoțitor Ana Pop');
  });
});

describe('Guests - selecție pe rând, notificări și bară pe listă goală', () => {
  beforeEach(async () => {
    await provideGuestsTestBed();
  });

  async function setup(guests: readonly Guest[]): Promise<ComponentFixture<Guests>> {
    const api = TestBed.inject(ApiService) as unknown as {
      guestsList: ReturnType<typeof vi.fn>;
    };
    api.guestsList.mockResolvedValue(guests);
    const fixture = TestBed.createComponent(Guests);
    const store = TestBed.inject(GuestsStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  function badgeText(fixture: ComponentFixture<Guests>): string {
    return (fixture.nativeElement.querySelector('.wt-guests__count')?.textContent ?? '').trim();
  }

  it('clic pe rând comută selecția; meniul de 3 puncte nu selecționează', async () => {
    const fixture = await setup([guestFixture({ id: 1, name: 'Ana' }), guestFixture({ id: 2, name: 'Bogdan' })]);
    const component = fixture.componentInstance as unknown as {
      selectedCount: () => number;
    };
    const rows = fixture.nativeElement.querySelectorAll('tr.wt-guests__row');

    (rows[0] as HTMLElement).click();
    fixture.detectChanges();
    expect(component.selectedCount()).toBe(1);
    expect(badgeText(fixture)).toContain('1 selectate');

    const kebab = rows[0].querySelector('.wt-iconbtn') as HTMLButtonElement;
    kebab.click();
    fixture.detectChanges();
    expect(component.selectedCount()).toBe(1);
    expect(badgeText(fixture)).toContain('1 selectate');
    expect(document.querySelector('.p-menu')).toBeTruthy();
  });

  it('bifa „selectează tot” este indeterminată la selecție parțială', async () => {
    const fixture = await setup([guestFixture({ id: 1, name: 'Ana' }), guestFixture({ id: 2, name: 'Bogdan' })]);
    const component = fixture.componentInstance as unknown as {
      toggleSelection(id: number, checked: boolean): void;
    };
    const header = fixture.nativeElement.querySelector(
      '.wt-guests__col-check .p-checkbox',
    ) as HTMLElement;

    component.toggleSelection(1, true);
    fixture.detectChanges();
    expect(header.querySelector('svg[data-p-icon="minus"]')).toBeTruthy();

    component.toggleSelection(2, true);
    fixture.detectChanges();
    expect(header.querySelector('svg[data-p-icon="minus"]')).toBeNull();
  });

  it('ștergerea unui invitat afișează notificarea de succes cu anulare', async () => {
    const fixture = await setup([guestFixture({ id: 1, name: 'Ana Pop' })]);
    const messages = TestBed.inject(MessageService);
    const addSpy = vi.spyOn(messages, 'add');
    const component = fixture.componentInstance as unknown as {
      deleteGuest: (guest: Guest) => void;
    };
    const store = TestBed.inject(GuestsStore);

    const confirm = TestBed.inject(ConfirmService);
    component.deleteGuest(store.guests().find((g: Guest) => g.id === 1) as Guest);
    confirm.resolve(true);
    await vi.waitFor(() =>
      expect(addSpy).toHaveBeenCalledWith(
        expect.objectContaining({ detail: 'Invitatul a fost șters.' }),
      ),
    );
    const undoCall = addSpy.mock.calls
      .map((call) => call[0] as Record<string, unknown>)
      .find((message) => message['detail'] === 'Invitatul a fost șters.');
    expect(undoCall).toBeTruthy();
    expect(undoCall).toMatchObject({ severity: 'success', summary: 'Reușit' });
    expect(undoCall).not.toHaveProperty('key');
  });

  it('ștergerea în bloc afișează notificarea cu anulare', async () => {
    const fixture = await setup([guestFixture({ id: 1, name: 'Ana' }), guestFixture({ id: 2, name: 'Bogdan' })]);
    const messages = TestBed.inject(MessageService);
    const addSpy = vi.spyOn(messages, 'add');
    const confirm = TestBed.inject(ConfirmService);
    const component = fixture.componentInstance as unknown as {
      toggleSelection(id: number, checked: boolean): void;
      deleteSelected(): void;
    };

    component.toggleSelection(1, true);
    component.toggleSelection(2, true);
    component.deleteSelected();
    confirm.resolve(true);
    await fixture.whenStable();

    const undoCall = addSpy.mock.calls
      .map((call) => call[0] as Record<string, unknown>)
      .find((message) => message['detail'] === 'Invitatul a fost șters.');
    expect(undoCall).toMatchObject({ severity: 'success', summary: 'Reușit' });
    expect(undoCall).not.toHaveProperty('key');
  });

  it('adăugarea însoțitorului din bară și din meniu afișează notificare de succes', async () => {
    const fixture = await setup([guestFixture({ id: 1, name: 'Ana' })]);
    const messages = TestBed.inject(MessageService);
    const addSpy = vi.spyOn(messages, 'add');
    const component = fixture.componentInstance as unknown as {
      addPlusOneSelected(): void;
      toggleSelection(id: number, checked: boolean): void;
    };
    component.toggleSelection(1, true);
    component.addPlusOneSelected();
    await vi.waitFor(() =>
      expect(addSpy).toHaveBeenCalledWith(
        expect.objectContaining({ severity: 'success', detail: 'Însoțitorul a fost adăugat.' }),
      ),
    );

    addSpy.mockClear();
    const kebab = fixture.nativeElement.querySelector(
      'tr.wt-guests__row .wt-iconbtn',
    ) as HTMLButtonElement;
    kebab.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const plusOneItem = (): HTMLElement | undefined =>
      [...document.querySelectorAll<HTMLElement>('.p-menu .p-menu-item')].find(
        (entry: HTMLElement) => (entry.textContent ?? '').includes('Adaugă însoțitor'),
      );
    await vi.waitFor(() => expect(plusOneItem()).toBeTruthy());
    plusOneItem()?.querySelector<HTMLElement>('.p-menu-item-link')?.click();
    await vi.waitFor(() =>
      expect(addSpy).toHaveBeenCalledWith(
        expect.objectContaining({ severity: 'success', detail: 'Însoțitorul a fost adăugat.' }),
      ),
    );
  });

  it('pe listă goală, întreaga bară de acțiuni dispare', async () => {
    const fixture = await setup([]);
    expect(fixture.nativeElement.querySelector('.wt-guests__toolbar')).toBeNull();
  });
});

interface SheetTestable {
  openCreate(): void;
  toggleFilters(): void;
}

describe('Guests - bife pătrate și selecție multiplă', () => {
  beforeEach(async () => {
    await provideGuestsTestBed();
  });

  async function setup(): Promise<ComponentFixture<Guests>> {
    const api = TestBed.inject(ApiService) as unknown as {
      guestsList: ReturnType<typeof vi.fn>;
    };
    api.guestsList.mockResolvedValue([guestFixture({ id: 1, name: 'Ana' }), guestFixture({ id: 2, name: 'Bogdan' }), guestFixture({ id: 3, name: 'Cara' })]);
    const fixture = TestBed.createComponent(Guests);
    const store = TestBed.inject(GuestsStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('tabelul folosește checkboxuri (p-checkbox), nu radioboxuri, toate pătrate din tokenul presetului', async () => {
    const fixture = await setup();
    const checks = fixture.nativeElement.querySelectorAll('p-checkbox');
    expect(checks.length).toBeGreaterThanOrEqual(4);
    expect(fixture.nativeElement.querySelector('p-radiobutton')).toBeNull();
  });

  it('clicuri pe rânduri diferite selectează multiplu, cu antetul în stare parțială', async () => {
    const fixture = await setup();
    const component = fixture.componentInstance as unknown as {
      selectedCount: () => number;
      toggleSelection: (id: number, checked: boolean) => void;
    };
    const rows = fixture.nativeElement.querySelectorAll('tr.wt-guests__row');

    (rows[0] as HTMLElement).click();
    fixture.detectChanges();
    (rows[1] as HTMLElement).click();
    fixture.detectChanges();
    expect(component.selectedCount()).toBe(2);

    const header = fixture.nativeElement.querySelector(
      '.p-datatable-thead .wt-guests__col-check .p-checkbox',
    ) as HTMLElement;
    expect(header.querySelector('svg[data-p-icon="minus"]')).toBeTruthy();
  });
});

describe('Guests - deselectare rapidă din bară', () => {
  beforeEach(async () => {
    await provideGuestsTestBed();
  });

  it('butonul e inactiv fără selecție, activ cu selecție și golește selecția', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      guestsList: ReturnType<typeof vi.fn>;
    };
    api.guestsList.mockResolvedValue([guestFixture({ id: 1, name: 'Ana' }), guestFixture({ id: 2, name: 'Bogdan' })]);
    const fixture = TestBed.createComponent(Guests);
    const store = TestBed.inject(GuestsStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const deselect = fixture.nativeElement.querySelector(
      '.wt-guests__toolbar .wt-iconbtn',
    ) as HTMLButtonElement;
    expect(deselect.disabled).toBe(true);
    expect(deselect.getAttribute('aria-label')).toBe('Deselectează tot');

    const component = fixture.componentInstance as unknown as {
      toggleSelection: (id: number, checked: boolean) => void;
      selectedCount: () => number;
    };
    component.toggleSelection(1, true);
    fixture.detectChanges();
    expect(deselect.disabled).toBe(false);

    deselect.click();
    fixture.detectChanges();
    expect(component.selectedCount()).toBe(0);
    expect(fixture.nativeElement.querySelector('.wt-guests__count')).toBeNull();
    expect(fixture.nativeElement.querySelector('.wt-guests__footer p-tag')).toBeNull();
    expect(fixture.nativeElement.querySelector('.wt-guests__footer p-paginator')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.wt-guests__footer .wt-guests__range')).toBeTruthy();
  });
});

describe('Guests - etichete flotante wt-field', () => {
  beforeEach(async () => {
    await provideGuestsTestBed();
  });

  it('panoul de filtre folosește wt-field stivuit pentru cele patru selectoare', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      guestsList: ReturnType<typeof vi.fn>;
    };
    api.guestsList.mockResolvedValue([guestFixture({ id: 1, name: 'Ana' })]);
    const fixture = TestBed.createComponent(Guests);
    const store = TestBed.inject(GuestsStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();

    const component = fixture.componentInstance as unknown as SheetTestable;
    component.toggleFilters();
    fixture.detectChanges();

    const panel = fixture.nativeElement.querySelector('#wt-guests-filter-panel') as HTMLElement;
    const fields = panel.querySelectorAll('wt-field');
    expect(fields.length).toBe(4);
    expect(panel.querySelectorAll('wt-field.wt-field--stacked').length).toBe(4);
    expect(panel.querySelectorAll('wt-field p-select.p-select-fluid').length).toBe(4);
    expect(panel.querySelector('.p-floatlabel')).toBeNull();
    for (const field of Array.from(panel.querySelectorAll('wt-field'))) {
      expect(field.querySelector('.p-select-label')?.textContent?.trim()).toBe('Toate');
    }
  });

  it('câmpurile de text rămân flotante, iar selectoarele și textarea foii sunt stivuite', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      guestsList: ReturnType<typeof vi.fn>;
    };
    api.guestsList.mockResolvedValue([guestFixture({ id: 1, name: 'Ana' })]);
    const fixture = TestBed.createComponent(Guests);
    const store = TestBed.inject(GuestsStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();

    const component = fixture.componentInstance as unknown as SheetTestable;
    component.openCreate();
    await vi.waitFor(() => {
      tick();
      expect(document.querySelector('.wt-sheet')).toBeTruthy();
    });
    const sheet = document.querySelector('.wt-sheet') as HTMLElement;

    expect(sheet.querySelectorAll('wt-field .wt-field__float').length).toBeGreaterThanOrEqual(3);
    // Inputurile flotante trebuie să poarte pInputText, altfel p-floatlabel nu primește `p-filled`.
    for (const id of ['wt-g-name', 'wt-g-phone', 'wt-g-email']) {
      expect(sheet.querySelector(`#${id}`)?.classList).toContain('p-inputtext');
    }
    expect(sheet.querySelectorAll('wt-field.wt-field--stacked').length).toBe(4);
    expect(sheet.querySelectorAll('wt-field.wt-field--stacked p-select.p-select-fluid').length).toBe(3);
    for (const select of Array.from(sheet.querySelectorAll('.wt-sheet p-select'))) {
      expect(select.querySelector('.p-select-label')?.textContent?.trim()).toBe('Alegeți…');
    }
    const nameLabel = sheet.querySelector('label[for="wt-g-name"]');
    expect(nameLabel?.textContent?.trim()).toBe('Nume');
  });
});

describe('Guests - grila evenimentelor din foaie', () => {
  beforeEach(async () => {
    await provideGuestsTestBed();
  });

  it('fieldșetul evenimentelor e o grilă pe 3 coloane, pe toată lățimea', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      guestsList: ReturnType<typeof vi.fn>;
      eventsList: ReturnType<typeof vi.fn>;
    };
    api.guestsList.mockResolvedValue([guestFixture({ id: 1, name: 'Ana' })]);
    api.eventsList.mockResolvedValue([
      { id: 1, name: 'Cununie civilă', date: null, location: null, isEstimated: false },
      { id: 2, name: 'Cununie religioasă cu nume foarte lung de eveniment', date: null, location: null, isEstimated: false },
      { id: 3, name: 'Petrecere', date: null, location: null, isEstimated: false },
    ]);
    const eventContext = TestBed.inject(EventContextService);
    await eventContext.load();

    const fixture = TestBed.createComponent(Guests);
    const store = TestBed.inject(GuestsStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as SheetTestable;
    component.openCreate();
    await vi.waitFor(() => {
      tick();
      const fieldset = document.querySelector('fieldset.wt-guests__events') as HTMLElement | null;
      expect(fieldset).toBeTruthy();
      expect(fieldset?.querySelectorAll('.wt-guests__event').length).toBe(3);
      expect(getComputedStyle(fieldset as HTMLElement).display).toBe('grid');
    });
    const css = [...document.querySelectorAll('style')]
      .map((style) => style.textContent ?? '')
      .join('\n');
    expect(css).toContain('repeat(3, minmax(0, 1fr))');
  });
});

describe('Guests - căutare cu debounce', () => {
  beforeEach(async () => {
    await provideGuestsTestBed();
  });

  it('tastarea rapidă pornește o singură cerere, după pauza de 200ms', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      guestsList: ReturnType<typeof vi.fn>;
    };
    api.guestsList.mockResolvedValue([guestFixture({ id: 1, name: 'Ana' })]);
    const fixture = TestBed.createComponent(Guests);
    const store = TestBed.inject(GuestsStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const input = fixture.nativeElement.querySelector(
      '.wt-guests__search-input',
    ) as HTMLInputElement;
    const before: number = api.guestsList.mock.calls.length;

    vi.useFakeTimers();
    try {
      for (const value of ['p', 'po', 'pop']) {
        input.value = value;
        input.dispatchEvent(new Event('input'));
      }
      expect(api.guestsList.mock.calls.length).toBe(before);

      await vi.advanceTimersByTimeAsync(250);

      expect(api.guestsList.mock.calls.length).toBe(before + 1);
      const lastFilter = api.guestsList.mock.calls[api.guestsList.mock.calls.length - 1]?.[0] as {
        search: string | null;
      };
      expect(lastFilter.search).toBe('pop');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Guests - invitațiile rândurilor vizibile', () => {
  beforeEach(async () => {
    await provideGuestsTestBed();
  });

  it('o eroare la invitații se cache-iază și nu repornește cererea la fiecare ciclu', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      guestsList: ReturnType<typeof vi.fn>;
      invitationsListForGuest: ReturnType<typeof vi.fn>;
    };
    api.guestsList.mockResolvedValue([guestFixture({ id: 1, name: 'Ana' })]);
    api.invitationsListForGuest.mockRejectedValue({ kind: 'network' });

    const fixture = TestBed.createComponent(Guests);
    const store = TestBed.inject(GuestsStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(api.invitationsListForGuest).toHaveBeenCalledTimes(1);
    expect(api.invitationsListForGuest).toHaveBeenCalledWith(1);

    for (let i = 0; i < 3; i += 1) {
      fixture.detectChanges();
      tick();
    }
    await fixture.whenStable();

    expect(api.invitationsListForGuest).toHaveBeenCalledTimes(1);
  });

  it('invitațiile încărcate ajung în badge-urile rândului', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      guestsList: ReturnType<typeof vi.fn>;
      invitationsListForGuest: ReturnType<typeof vi.fn>;
      eventsList: ReturnType<typeof vi.fn>;
      nomenclatureList: ReturnType<typeof vi.fn>;
    };
    api.guestsList.mockResolvedValue([guestFixture({ id: 1, name: 'Ana' })]);
    api.eventsList.mockResolvedValue([
      { id: 5, name: 'Cununie', date: '2026-06-01', location: null, isEstimated: false },
    ]);
    api.invitationsListForGuest.mockResolvedValue([{ guestId: 1, eventId: 5, statusId: 9 }]);
    api.nomenclatureList.mockImplementation((kind: string) =>
      Promise.resolve(
        kind === 'invitation_status'
          ? [
              {
                id: 9,
                kind: 'invitation_status',
                code: 'confirmed',
                label: 'Confirmat',
                color: null,
                sortOrder: 1,
                isSystem: true,
                deletedAt: null,
                usageCount: 0,
              },
            ]
          : [],
      ),
    );

    const fixture = TestBed.createComponent(Guests);
    const store = TestBed.inject(GuestsStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text: string = fixture.nativeElement.textContent ?? '';
    expect(text).toContain('Confirmat');
    expect(api.invitationsListForGuest).toHaveBeenCalledTimes(1);
  });
});

describe('Guests - carduri pe ecran îngust', () => {
  beforeEach(async () => {
    await provideGuestsTestBed();
  });

  it('modul de carduri păstrează bifele și acțiunile rândului', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      guestsList: ReturnType<typeof vi.fn>;
    };
    api.guestsList.mockResolvedValue([guestFixture({ id: 1, name: 'Ana' }), guestFixture({ id: 2, name: 'Bogdan' })]);
    const fixture = TestBed.createComponent(Guests);
    const store = TestBed.inject(GuestsStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const wrap: HTMLElement | null = fixture.nativeElement.querySelector('.wt-guests__table-wrap');
    expect(wrap?.classList.contains('wt-guests__table-wrap--cards')).toBe(true);
    expect(wrap?.querySelector('.p-datatable-thead .wt-guests__col-check p-checkbox')).toBeTruthy();

    const row: HTMLElement | null = fixture.nativeElement.querySelector('tr.wt-guests__row');
    expect(row?.querySelector('td.wt-guests__col-check p-checkbox')).toBeTruthy();
    expect(row?.querySelector('td.wt-guests__col-actions .wt-iconbtn')).toBeTruthy();
    expect(row?.querySelector('td.wt-guests__col-actions .wt-iconbtn')?.getAttribute('aria-label')).toBe(
      'Acțiuni pentru rând',
    );
  });
});

describe('Guests - redenumirea grupului', () => {
  beforeEach(async () => {
    await provideGuestsTestBed();
  });

  it('foaia de redenumire înlocuiește promptul și salvează numele tăiat în nomenclator', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      guestsList: ReturnType<typeof vi.fn>;
      nomenclatureList: ReturnType<typeof vi.fn>;
      nomenclatureUpdate: ReturnType<typeof vi.fn>;
    };
    api.nomenclatureList.mockImplementation((kind: string) =>
      Promise.resolve(
        kind === 'group'
          ? [{ id: 5, kind, code: 'popa', label: 'Popa', color: null, sortOrder: 1, isSystem: false, deletedAt: null, usageCount: 1 }]
          : [],
      ),
    );
    api.guestsList.mockResolvedValue([guestFixture({ id: 1, name: 'Ana', groupId: 5, groupName: 'Popa' })]);
    const promptSpy = vi.spyOn(window, 'prompt');
    const fixture = TestBed.createComponent(Guests);
    await TestBed.inject(GuestsStore).load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const menu: HTMLButtonElement | null = fixture.nativeElement.querySelector(
      '.wt-guests__group-menu-btn',
    );
    expect(menu).not.toBeNull();
    menu?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const rename: HTMLElement | undefined = [
      ...document.querySelectorAll<HTMLElement>('.p-menu .p-menu-item'),
    ].find((entry: HTMLElement) => (entry.textContent ?? '').includes('Redenumește'));
    rename?.querySelector<HTMLElement>('.p-menu-item-link')?.click();
    await vi.waitFor(() => expect(document.getElementById('wt-hhd-name')).not.toBeNull());
    expect(promptSpy).not.toHaveBeenCalled();

    const input: HTMLInputElement = document.getElementById('wt-hhd-name') as HTMLInputElement;
    expect(input.value).toBe('Popa');
    expect(input.getAttribute('maxlength')).toBe('120');
    input.value = '  Popa Nou  ';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const save: HTMLButtonElement | undefined = [
      ...document.querySelectorAll<HTMLButtonElement>('.wt-sheet__actions .wt-button'),
    ].find((button: HTMLButtonElement) => (button.textContent ?? '').includes('Salvează'));
    save?.click();

    await vi.waitFor(() => expect(api.nomenclatureUpdate).toHaveBeenCalledWith(5, { label: 'Popa Nou' }));
    promptSpy.mockRestore();
  });
});
