import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { providePrimeNG } from 'primeng/config';
import { MessageService, ToastMessageOptions } from 'primeng/api';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';

import { Events } from './events';
import { cleanupDialogs } from '../../shared/dialog/testing/dialog-test-cleanup';
import { ApiService } from '../../core/api.service';
import { RO } from '../../core/i18n/ro';
import { ConfirmService } from '../../core/services/confirm.service';
import { EventContextService } from '../../core/services/event-context.service';
import { Event, EventPatch, NewEvent } from '../../core/models';
import { WEDDING_PRESET, THEME_OPTIONS } from '../../core/theme/theme.config';

let db: Event[];

function event(id: number, name: string, date: string | null, isEstimated: boolean, location: string | null): Event {
  return { id, name, date, location, isEstimated };
}

function apiMock(): Partial<ApiService> {
  let nextId = 100;
  return {
    eventsList: vi.fn(() => Promise.resolve([...db])),
    eventsCreate: vi.fn((input: NewEvent) => {
      const created: Event = event(
        nextId,
        input.name,
        input.date ?? null,
        input.isEstimated === true,
        input.location ?? null,
      );
      db = [...db, created];
      return Promise.resolve(created);
    }),
    eventsUpdate: vi.fn((id: number, patch: EventPatch) => {
      db = db.map((item: Event) =>
        item.id === id
          ? {
              ...item,
              name: patch.name ?? item.name,
              date: patch.date !== undefined ? (patch.date ?? null) : item.date,
              location: patch.location !== undefined ? (patch.location ?? null) : item.location,
              isEstimated: patch.isEstimated ?? item.isEstimated,
            }
          : item,
      );
      return Promise.resolve(db.find((item: Event) => item.id === id) as Event);
    }),
    eventsDelete: vi.fn((id: number) => {
      db = db.filter((item: Event) => item.id !== id);
      return Promise.resolve({ unlinked: 0, itineraryItems: 0, menuItems: 0, tables: 0 });
    }),
    settingsGet: vi.fn(() => Promise.resolve(null)),
    settingsSet: vi.fn(() => Promise.resolve()),
  };
}

describe('Events', () => {
  let api: Partial<ApiService>;
  let confirm: ConfirmService;
  let emitted: ToastMessageOptions[];

  /** Scrie într-un câmp din foaia deschisă, ca un utilizator real. */
  function typeInto(selector: string, value: string): void {
    const input: HTMLInputElement | null = document.querySelector<HTMLInputElement>(selector);
    expect(input).not.toBeNull();
    if (!input) {
      return;
    }
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true }));
    input.value = value;
    input.dispatchEvent(new globalThis.Event('input', { bubbles: true }));
  }

  /** Butonul din subsolul foii deschise, după textul afișat. */
  function sheetButton(text: string): HTMLButtonElement | null {
    const buttons: HTMLButtonElement[] = [
      ...document.querySelectorAll<HTMLButtonElement>('.wt-sheet__actions .wt-button'),
    ];
    const root: HTMLElement | null = document.querySelector('.p-dialog.wt-sheet');
    return (
      buttons
        .filter((button: HTMLButtonElement) => root?.contains(button) === true)
        .find((button: HTMLButtonElement) => (button.textContent ?? '').includes(text)) ?? null
    );
  }

  async function setup(): Promise<ComponentFixture<Events>> {
    const fixture: ComponentFixture<Events> = TestBed.createComponent(Events);
    await TestBed.inject(EventContextService).load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    db = [];
    api = apiMock();
    TestBed.configureTestingModule({
      imports: [Events],
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        MessageService,
        PrimeDialogService,
        { provide: ApiService, useValue: api },
      ],
    });
    confirm = TestBed.inject(ConfirmService);
    const messages: MessageService = TestBed.inject(MessageService);
    emitted = [];
    messages.messageObserver.subscribe((message: ToastMessageOptions | ToastMessageOptions[]) => {
      emitted = emitted.concat(Array.isArray(message) ? message : [message]);
    });
  });

  afterEach(async () => {
    await cleanupDialogs();
  });

  it('creează un eveniment, îl selectează și rândul apare sortat după dată (fără dată la final)', async () => {
    db = [event(1, 'Cină de seară', null, false, null), event(2, 'Cununie', '2026-07-12', true, 'Cercul Militar')];
    const fixture = await setup();
    const context: EventContextService = TestBed.inject(EventContextService);
    const component = fixture.componentInstance as unknown as {
      openCreate: () => void;
    };

    component.openCreate();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.querySelector('.wt-sheet')).toBeTruthy();
    });
    typeInto('#wt-e-name', 'Nuntă');
    typeInto('#wt-e-date', '01.08.2026');
    typeInto('#wt-e-location', 'Iași');
    fixture.detectChanges();
    sheetButton(RO.dialog.save)?.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.querySelector('.wt-sheet')).toBeNull();
    });

    expect(api.eventsCreate).toHaveBeenCalledWith({
      name: 'Nuntă',
      date: '2026-08-01',
      location: 'Iași',
      isEstimated: false,
    });
    expect(context.selectedId()).toBe(100);
    expect(api.settingsSet).toHaveBeenCalledWith('last_event_id', '100');
    const names = [
      ...fixture.nativeElement.querySelectorAll('.wt-events__name'),
    ].map((el: Element) => el.textContent?.trim());
    expect(names).toEqual(['Cununie', 'Nuntă', 'Cină de seară']);
    expect(fixture.nativeElement.textContent).toContain('~12.07.2026');
  });

  it('editează un eveniment și rândul se actualizează', async () => {
    db = [event(1, 'Cununie', '2026-07-12', true, 'Cercul Militar')];
    const fixture = await setup();
    const context: EventContextService = TestBed.inject(EventContextService);
    context.select(1);
    const component = fixture.componentInstance as unknown as {
      openEdit: (event: Event) => void;
    };

    component.openEdit(db[0]);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.querySelector('.wt-sheet')).toBeTruthy();
    });
    typeInto('#wt-e-name', 'Cununie religioasă');
    sheetButton(RO.dialog.save)?.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.querySelector('.wt-sheet')).toBeNull();
    });

    expect(api.eventsUpdate).toHaveBeenCalledWith(1, {
      name: 'Cununie religioasă',
      date: '2026-07-12',
      location: 'Cercul Militar',
      isEstimated: true,
    });
    expect(context.selectedId()).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('Cununie religioasă');
  });

  it('șterge un eveniment cu confirmare, rândul dispare și apare toastul de succes', async () => {
    db = [event(1, 'Cununie', '2026-07-12', true, 'Cercul Militar')];
    const fixture = await setup();
    const component = fixture.componentInstance as unknown as {
      deleteEvent: (event: Event) => Promise<void>;
    };

    const pending: Promise<void> = component.deleteEvent(db[0]);
    expect(confirm.current()?.message).toBe(
      'Ștergeți evenimentul? Invitații atașați vor fi deconectați de la eveniment, dar nu sunt șterși. Acțiunea nu poate fi anulată.',
    );
    expect(confirm.current()?.danger).toBe(true);
    confirm.resolve(true);
    await pending;
    fixture.detectChanges();

    expect(api.eventsDelete).toHaveBeenCalledTimes(1);
    expect(api.eventsDelete).toHaveBeenCalledWith(1);
    expect(fixture.nativeElement.textContent).not.toContain('Cununie');
    const success = emitted.find(
      (message: ToastMessageOptions) => message.severity === 'success',
    );
    expect(success?.detail).toBe('Evenimentul a fost șters.');
  });

  it('toastul anunță invitații deconectați, cu singular și plural', async () => {
    db = [event(1, 'Cununie', '2026-07-12', true, 'Cercul Militar')];
    const fixture = await setup();
    const component = fixture.componentInstance as unknown as {
      deleteEvent: (event: Event) => Promise<void>;
    };

    (api.eventsDelete as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      unlinked: 1,
      itineraryItems: 0,
      menuItems: 0, tables: 0,
    });
    const one: Promise<void> = component.deleteEvent(db[0]);
    confirm.resolve(true);
    await one;

    db = [event(2, 'Nuntă', '2026-07-13', false, null)];
    await TestBed.inject(EventContextService).load();
    (api.eventsDelete as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      unlinked: 3,
      itineraryItems: 0,
      menuItems: 0, tables: 0,
    });
    const many: Promise<void> = component.deleteEvent(db[0]);
    confirm.resolve(true);
    await many;

    const details = emitted
      .filter((message: ToastMessageOptions) => message.severity === 'success')
      .map((message: ToastMessageOptions) => message.detail);
    expect(details).toEqual([
      'Evenimentul a fost șters; o invitație a fost eliminată.',
      'Evenimentul a fost șters; 3 invitații au fost eliminate.',
    ]);
  });

  it('toastul anunță punctele din program eliminate, cu singular și plural', async () => {
    db = [event(1, 'Cununie', '2026-07-12', true, 'Cercul Militar')];
    const fixture = await setup();
    const component = fixture.componentInstance as unknown as {
      deleteEvent: (event: Event) => Promise<void>;
    };

    (api.eventsDelete as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      unlinked: 0,
      itineraryItems: 1,
      menuItems: 0, tables: 0,
    });
    const one: Promise<void> = component.deleteEvent(db[0]);
    confirm.resolve(true);
    await one;

    db = [event(2, 'Nuntă', '2026-07-13', false, null)];
    await TestBed.inject(EventContextService).load();
    (api.eventsDelete as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      unlinked: 0,
      itineraryItems: 3,
      menuItems: 0, tables: 0,
    });
    const many: Promise<void> = component.deleteEvent(db[0]);
    confirm.resolve(true);
    await many;

    const details = emitted
      .filter((message: ToastMessageOptions) => message.severity === 'success')
      .map((message: ToastMessageOptions) => message.detail);
    expect(details).toEqual([
      'Evenimentul a fost șters. 1 punct din program a fost eliminat.',
      'Evenimentul a fost șters. 3 puncte din program au fost eliminate.',
    ]);
  });

  it('ștergerea evenimentului selectat golește selecția și navighează la Panou', async () => {
    db = [event(1, 'Cununie', '2026-07-12', true, 'Cercul Militar')];
    const fixture = await setup();
    const context: EventContextService = TestBed.inject(EventContextService);
    context.select(1);
    const router: Router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const component = fixture.componentInstance as unknown as {
      deleteEvent: (event: Event) => Promise<void>;
    };

    const pending: Promise<void> = component.deleteEvent(db[0]);
    confirm.resolve(true);
    await pending;

    expect(api.eventsDelete).toHaveBeenCalledWith(1);
    expect(context.selectedId()).toBeNull();
    expect(api.settingsSet).toHaveBeenCalledWith('last_event_id', '');
    expect(navigate).toHaveBeenCalledWith(['/dashboard']);
  });

  it('la eroare afișează notificare și păstrează rândul', async () => {
    db = [event(1, 'Cununie', '2026-07-12', true, 'Cercul Militar')];
    (api.eventsDelete as ReturnType<typeof vi.fn>).mockRejectedValue({
      kind: 'not_found',
      message: 'Evenimentul nu există.',
    });
    const fixture = await setup();
    const component = fixture.componentInstance as unknown as {
      deleteEvent: (event: Event) => Promise<void>;
    };

    const pending: Promise<void> = component.deleteEvent(db[0]);
    confirm.resolve(true);
    await pending;
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Cununie');
    const error = emitted.find(
      (message: ToastMessageOptions) => message.severity === 'error',
    );
    expect(error?.detail).toBe('Elementul cerut nu a fost găsit.');
  });

  it('afișează starea goală cu un singur CTA care deschide foaia de creare', async () => {
    const fixture = await setup();
    const element: HTMLElement = fixture.nativeElement;

    const cta = element.querySelector('.wt-events__empty .wt-button--primary') as HTMLButtonElement;
    expect(cta).toBeTruthy();
    expect(element.querySelector('.wt-events__list')).toBeNull();
    expect(element.textContent).toContain('Niciun eveniment. Adaugă unul în Evenimente.');
    expect(document.querySelector('.wt-sheet')).toBeNull();

    cta.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.querySelector('.wt-sheet')).toBeTruthy();
    });
  });

  it('`?new=1` la adresă deschide direct foaia de creare', async () => {
    db = [event(1, 'Cununie', '2026-07-12', true, 'Cercul Militar')];
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Events],
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        MessageService,
        PrimeDialogService,
        { provide: ApiService, useValue: apiMock() },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: { get: (key: string): string | null => (key === 'new' ? '1' : null) },
            },
          },
        },
      ],
    });
    const fixture: ComponentFixture<Events> = TestBed.createComponent(Events);
    await TestBed.inject(EventContextService).load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const roots: NodeListOf<HTMLElement> = document.querySelectorAll<HTMLElement>('.p-dialog');
    expect(roots.length).toBe(1);
    expect(roots[0].classList.contains('wt-sheet')).toBe(true);
    const title: HTMLElement | null = roots[0].querySelector<HTMLElement>('.wt-sheet__title');
    expect(title?.textContent?.trim()).toBe(RO.events.createTitle);
    expect(roots[0].querySelector('#wt-e-name')).not.toBeNull();
  });

  it('nu aplică animația de intrare din Setări', async () => {
    const fixture: ComponentFixture<Events> = await setup();
    expect(fixture.nativeElement.querySelector('.wt-settings-enter')).toBeNull();
  });

  it('foaia de creare: bifa de dată estimată e checkbox, data e câmp stivuit, fără radiobutton', async () => {
    const fixture = await setup();
    const component = fixture.componentInstance as unknown as { openCreate: () => void };
    component.openCreate();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.querySelector('.wt-sheet')).toBeTruthy();
    });
    const sheet = document.querySelector('.wt-sheet') as HTMLElement;

    expect(sheet.querySelector('.p-checkbox')).toBeTruthy();
    expect(sheet.querySelector('p-radiobutton')).toBeNull();
    const stackedFields = sheet.querySelectorAll('wt-field.wt-field--stacked');
    expect(stackedFields.length).toBe(1);
    const label = stackedFields[0].querySelector('label');
    expect(label?.textContent?.trim()).toBe('Data');
    expect(label?.getAttribute('for')).toBe('wt-e-date');
    expect(stackedFields[0].querySelector('#wt-e-date')).not.toBeNull();
    // Numele și locația rămân câmpuri flotante.
    expect(sheet.querySelectorAll('wt-field .wt-field__float').length).toBe(2);
    for (const input of Array.from(sheet.querySelectorAll('wt-field .wt-field__float input'))) {
      expect(input.classList).toContain('p-inputtext');
    }
  });
});

describe('Events - rânduri stivuite pe ecran îngust', () => {
  async function stackedFixture(): Promise<ComponentFixture<Events>> {
    db = [event(1, 'Cununie', '2026-07-12', false, null)];
    TestBed.configureTestingModule({
      imports: [Events],
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        MessageService,
        PrimeDialogService,
        { provide: ApiService, useValue: apiMock() },
      ],
    });
    const fixture: ComponentFixture<Events> = TestBed.createComponent(Events);
    await TestBed.inject(EventContextService).load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('fiecare element poartă cârligul de stivuire și acțiunile rămân în DOM', async () => {
    const fixture = await stackedFixture();
    const item: HTMLElement | null = fixture.nativeElement.querySelector('li.wt-events__item');
    expect(item?.classList.contains('wt-events__item--stacked')).toBe(true);
    expect(item?.querySelectorAll('.wt-events__actions .wt-iconbtn').length).toBe(2);
  });
});
