import { ApplicationRef, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';

import { ApiService } from '../../core/api.service';
import { RO } from '../../core/i18n/ro';
import type { Event, EventPatch, NewEvent } from '../../core/models';
import { EventContextService } from '../../core/services/event-context.service';
import { ToastService } from '../../core/services/toast.service';
import { UnsavedChangesService } from '../../core/services/unsaved-changes.service';
import { THEME_OPTIONS, WEDDING_PRESET } from '../../core/theme/theme.config';
import { DialogService } from '../dialog/dialog.service';
import { cleanupDialogs } from '../dialog/testing/dialog-test-cleanup';
import { UnsavedChangesDialog } from '../ui/unsaved-changes/unsaved-changes-dialog';
import { EventDialog, EventFormValue } from './event-dialog';

/** Gazda testului: montează confirmul de modificări nesalvate. */
@Component({
  selector: 'app-event-dialog-test-host',
  imports: [UnsavedChangesDialog],
  template: '<app-unsaved-changes-dialog />',
})
class TestHost {}

/** Evenimentul editat în teste. */
const EDIT_EVENT: Event = {
  id: 7,
  name: 'Cununie',
  date: '2026-07-12',
  location: 'Cercul Militar',
  isEstimated: true,
};

/** Evenimentul întors de creare. */
const CREATED: Event = {
  id: 42,
  name: 'Nuntă',
  date: '2026-08-01',
  location: 'Iași',
  isEstimated: false,
};

function apiMock(): Partial<ApiService> {
  return {
    eventsList: vi.fn().mockResolvedValue([CREATED]),
    eventsCreate: vi.fn().mockResolvedValue(CREATED),
    eventsUpdate: vi.fn().mockResolvedValue(EDIT_EVENT),
    settingsGet: vi.fn().mockResolvedValue(null),
    settingsSet: vi.fn().mockResolvedValue(undefined),
  };
}

describe('EventDialog - conținut montat prin DialogService', () => {
  let dialogs: DialogService;
  let unsaved: UnsavedChangesService;
  let context: EventContextService;
  let fixture: ComponentFixture<TestHost>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHost],
      providers: [
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        PrimeDialogService,
        MessageService,
        { provide: ApiService, useValue: apiMock() },
      ],
    }).compileComponents();
    dialogs = TestBed.inject(DialogService);
    unsaved = TestBed.inject(UnsavedChangesService);
    context = TestBed.inject(EventContextService);
    fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();
  });

  afterEach(async () => {
    await cleanupDialogs();
  });

  /** Trimite un eveniment de tastatură pe `document`. */
  function keydown(init: KeyboardEventInit): void {
    document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
  }

  /** Scrie într-un câmp ca un utilizator real (keydown + input). */
  function type(selector: string, value: string): void {
    const input: HTMLInputElement | null = document.querySelector<HTMLInputElement>(selector);
    expect(input).not.toBeNull();
    if (!input) {
      return;
    }
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true }),
    );
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /** Rădăcina foii de eveniment (are câmpul numelui). */
  function sheet(): HTMLElement | null {
    const roots: HTMLElement[] = [...document.querySelectorAll<HTMLElement>('.p-dialog')];
    return roots.find((root: HTMLElement) => root.querySelector('#wt-e-name') !== null) ?? null;
  }

  /** Butonul din subsolul foii, după textul afișat. */
  function sheetButton(text: string): HTMLButtonElement | null {
    const buttons: HTMLButtonElement[] = [
      ...document.querySelectorAll<HTMLButtonElement>('.wt-sheet__actions .wt-button'),
    ];
    return (
      buttons
        .filter((button: HTMLButtonElement) => sheet()?.contains(button) === true)
        .find((button: HTMLButtonElement) => (button.textContent ?? '').includes(text)) ?? null
    );
  }

  /** Butonul din confirmul de renunțare, după textul afișat. */
  function confirmButton(text: string): HTMLButtonElement | null {
    const buttons: HTMLButtonElement[] = [
      ...document.querySelectorAll<HTMLButtonElement>('.wt-sheet__actions .wt-button'),
    ];
    return (
      buttons
        .filter((button: HTMLButtonElement) => sheet()?.contains(button) !== true)
        .find((button: HTMLButtonElement) => (button.textContent ?? '').includes(text)) ?? null
    );
  }

  /** Semnalează dacă promisiunea s-a rezolvat deja. */
  function trackSettlement(promise: Promise<unknown>): { readonly done: () => boolean } {
    let done = false;
    void promise.then(() => {
      done = true;
    });
    return { done: (): boolean => done };
  }

  /** Lasă microtask-urile și un ciclu de detecție în urmă după o acțiune asincronă. */
  async function flush(): Promise<void> {
    await fixture.whenStable();
    await Promise.resolve();
    await Promise.resolve();
    TestBed.inject(ApplicationRef).tick();
  }

  /** Deschide foaia de creare. */
  function openCreate(): Promise<EventFormValue | null> {
    return dialogs.open<EventFormValue>(EventDialog, {
      heading: RO.events.createTitle,
      data: { event: null },
    });
  }

  /** Deschide foaia de editare pentru un eveniment. */
  function openEdit(event: Event): Promise<EventFormValue | null> {
    return dialogs.open<EventFormValue>(EventDialog, {
      heading: RO.events.editTitle,
      data: { event },
    });
  }

  /** Textele alertelor inline din foaie. */
  function alertText(): string {
    const alerts: Element[] = [...(sheet()?.querySelectorAll<Element>('[role="alert"]') ?? [])];
    return alerts.map((el: Element) => (el.textContent ?? '').trim()).join(' | ');
  }

  it('salvarea rezolvă cu valoarea formularului, creează o singură dată și selectează evenimentul', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      eventsCreate: ReturnType<typeof vi.fn>;
      eventsList: ReturnType<typeof vi.fn>;
    };
    const result = openCreate();
    await fixture.whenStable();

    type('#wt-e-name', '  Nuntă  ');
    type('#wt-e-date', '01.08.2026');
    type('#wt-e-location', 'Iași');
    keydown({ key: 's', ctrlKey: true });
    keydown({ key: 's', ctrlKey: true });

    await expect(result).resolves.toEqual({
      name: 'Nuntă',
      date: '2026-08-01',
      location: 'Iași',
      isEstimated: false,
    });
    expect(api.eventsCreate).toHaveBeenCalledTimes(1);
    expect(api.eventsCreate).toHaveBeenCalledWith({
      name: 'Nuntă',
      date: '2026-08-01',
      location: 'Iași',
      isEstimated: false,
    } satisfies NewEvent);
    expect(context.selectedId()).toBe(CREATED.id);
  });

  it('Esc pe o foaie curată rezolvă null fără apel de API', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      eventsCreate: ReturnType<typeof vi.fn>;
    };
    const result = openCreate();
    await fixture.whenStable();

    keydown({ key: 'Escape' });

    await expect(result).resolves.toBeNull();
    expect(api.eventsCreate).not.toHaveBeenCalled();
  });

  it('numele lipsă afișează eroare inline sub câmp și ține foaia deschisă', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      eventsCreate: ReturnType<typeof vi.fn>;
    };
    const result = openCreate();
    await fixture.whenStable();
    const settled = trackSettlement(result);

    keydown({ key: 's', ctrlKey: true });
    await flush();

    expect(sheet()).not.toBeNull();
    expect(settled.done()).toBe(false);
    expect(api.eventsCreate).not.toHaveBeenCalled();
    expect(alertText()).toContain(RO.events.nameRequired);

    type('#wt-e-name', 'Nuntă');
    await flush();
    expect(alertText()).not.toContain(RO.events.nameRequired);

    keydown({ key: 'Escape' });
    await flush();
    unsaved.resolveDiscard(true);
    await flush();
    await expect(result).resolves.toBeNull();
  });

  it('data invalidă afișează eroare inline și blochează salvarea până la o dată validă', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      eventsCreate: ReturnType<typeof vi.fn>;
    };
    const result = openCreate();
    await fixture.whenStable();
    const settled = trackSettlement(result);

    type('#wt-e-name', 'Nuntă');
    type('#wt-e-date', '31.02.2027');
    keydown({ key: 's', ctrlKey: true });
    await flush();

    expect(settled.done()).toBe(false);
    expect(api.eventsCreate).not.toHaveBeenCalled();
    expect(alertText()).toContain(RO.events.dateInvalid);

    type('#wt-e-date', '01.08.2026');
    await flush();
    expect(alertText()).not.toContain(RO.events.dateInvalid);

    sheetButton(RO.dialog.save)?.click();
    await expect(result).resolves.toEqual(
      expect.objectContaining({ name: 'Nuntă', date: '2026-08-01' }),
    );
    expect(api.eventsCreate).toHaveBeenCalledTimes(1);
  });

  it('editarea precompletează valorile și salvează patch-ul pe id-ul evenimentului', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      eventsCreate: ReturnType<typeof vi.fn>;
      eventsUpdate: ReturnType<typeof vi.fn>;
    };
    const result = openEdit(EDIT_EVENT);
    await fixture.whenStable();

    expect(document.querySelector<HTMLInputElement>('#wt-e-name')?.value).toBe('Cununie');
    expect(document.querySelector<HTMLInputElement>('#wt-e-date')?.value).toBe('12.07.2026');
    expect(document.querySelector<HTMLInputElement>('#wt-e-location')?.value).toBe(
      'Cercul Militar',
    );

    type('#wt-e-name', 'Cununie religioasă');
    keydown({ key: 's', ctrlKey: true });

    await expect(result).resolves.toEqual(
      expect.objectContaining({ name: 'Cununie religioasă' }),
    );
    expect(api.eventsCreate).not.toHaveBeenCalled();
    expect(api.eventsUpdate).toHaveBeenCalledWith(
      EDIT_EVENT.id,
      {
        name: 'Cununie religioasă',
        date: '2026-07-12',
        location: 'Cercul Militar',
        isEstimated: true,
      } satisfies EventPatch,
    );
  });

  it('ziua de 29 februarie (an bisect) face tur dus-întors în format dd.MM.yyyy', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      eventsCreate: ReturnType<typeof vi.fn>;
    };
    const result = openCreate();
    await fixture.whenStable();

    type('#wt-e-name', 'Nuntă');
    type('#wt-e-date', '29.02.2028');
    await flush();

    const value = document.querySelector<HTMLInputElement>('#wt-e-date')?.value ?? '';
    expect(value).toBe('29.02.2028');
    keydown({ key: 's', ctrlKey: true });

    await expect(result).resolves.toEqual(
      expect.objectContaining({ date: '2028-02-29' }),
    );
    expect(api.eventsCreate).toHaveBeenCalledWith(
      expect.objectContaining({ date: '2028-02-29' }),
    );
  });

  it('septembrie 2027 se afișează 24.09.2027 și emite ISO 2027-09-24', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      eventsCreate: ReturnType<typeof vi.fn>;
    };
    const result = openCreate();
    await fixture.whenStable();

    type('#wt-e-name', 'Nuntă');
    type('#wt-e-date', '24.09.2027');
    keydown({ key: 's', ctrlKey: true });

    await expect(result).resolves.toEqual(
      expect.objectContaining({ name: 'Nuntă', date: '2027-09-24' }),
    );
    expect(api.eventsCreate).toHaveBeenCalledWith(
      expect.objectContaining({ date: '2027-09-24' }),
    );
  });

  it('eroarea de backend ține foaia deschisă și afișează notificarea de eroare', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      eventsCreate: ReturnType<typeof vi.fn>;
    };
    api.eventsCreate.mockRejectedValue({ kind: 'validation', message: 'invalid' });
    const toast = TestBed.inject(ToastService);
    const errorSpy = vi.spyOn(toast, 'error');
    const result = openCreate();
    await fixture.whenStable();
    const settled = trackSettlement(result);

    type('#wt-e-name', 'Nuntă');
    type('#wt-e-date', '01.08.2026');
    keydown({ key: 's', ctrlKey: true });
    await flush();

    expect(sheet()).not.toBeNull();
    expect(settled.done()).toBe(false);
    expect(api.eventsCreate).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('Datele introduse'));

    keydown({ key: 'Escape' });
    await flush();
    unsaved.resolveDiscard(true);
    await flush();
    await expect(result).resolves.toBeNull();
  });

  it('o modificare nesalvată cere garda la Esc; refuzul păstrează foaia și starea', async () => {
    const result = openCreate();
    await fixture.whenStable();
    type('#wt-e-name', 'Nuntă');
    const settled = trackSettlement(result);

    keydown({ key: 'Escape' });
    await flush();

    expect(unsaved.confirmationVisible()).toBe(true);
    expect(sheet()).not.toBeNull();

    confirmButton(RO.dialog.keepEditing)?.click();
    await flush();

    expect(unsaved.confirmationVisible()).toBe(false);
    expect(sheet()).not.toBeNull();
    expect(document.querySelector<HTMLInputElement>('#wt-e-name')?.value).toBe('Nuntă');
    expect(settled.done()).toBe(false);

    keydown({ key: 'Escape' });
    await flush();
    confirmButton(RO.dialog.discard)?.click();

    await expect(result).resolves.toBeNull();
  });

  it('salvarea afișează notificarea de succes', async () => {
    const toast = TestBed.inject(ToastService);
    const successSpy = vi.spyOn(toast, 'success');
    const result = openCreate();
    await fixture.whenStable();

    type('#wt-e-name', 'Nuntă');
    type('#wt-e-date', '01.08.2026');
    keydown({ key: 's', ctrlKey: true });

    await expect(result).resolves.toEqual(expect.objectContaining({ name: 'Nuntă' }));
    expect(successSpy).toHaveBeenCalledWith(RO.events.savedToast);
  });

  it('câmpurile de text poartă limitele de lungime ale backend-ului', async () => {
    void openCreate();
    await fixture.whenStable();

    const name: HTMLInputElement | null = document.querySelector<HTMLInputElement>('#wt-e-name');
    const location: HTMLInputElement | null =
      document.querySelector<HTMLInputElement>('#wt-e-location');
    expect(name?.getAttribute('maxlength')).toBe('80');
    expect(location?.getAttribute('maxlength')).toBe('200');

    keydown({ key: 'Escape' });
    await flush();
  });

  it('Salvează e dezactivat cât timp numele lipsește, iar eroarea e anunțată și legată de câmp', async () => {
    const result = openCreate();
    await fixture.whenStable();
    await flush();

    expect(sheetButton(RO.dialog.save)?.disabled).toBe(true);
    type('#wt-e-name', 'Nuntă');
    await flush();
    expect(sheetButton(RO.dialog.save)?.disabled).toBe(false);

    type('#wt-e-name', '   ');
    await flush();
    expect(sheetButton(RO.dialog.save)?.disabled).toBe(true);

    const field: HTMLInputElement | null = document.querySelector<HTMLInputElement>('#wt-e-name');
    expect(field?.getAttribute('aria-invalid')).toBe('false');

    keydown({ key: 's', ctrlKey: true });
    await flush();
    expect(field?.getAttribute('aria-invalid')).toBe('true');
    expect(field?.getAttribute('aria-describedby')).toBe('wt-e-name-error');
    const error: HTMLElement | null =
      document.querySelector<HTMLElement>('#wt-e-name-error');
    expect(error?.getAttribute('role')).toBe('alert');
    expect(error?.textContent?.trim()).toBe(RO.events.nameRequired);

    keydown({ key: 'Escape' });
    await flush();
    unsaved.resolveDiscard(true);
    await flush();
    await expect(result).resolves.toBeNull();
  });
});
