import { ApplicationRef, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';

import { ApiService } from '../../../core/api.service';
import { RO } from '../../../core/i18n/ro';
import { Guest } from '../../../core/models';
import { GuestsStore } from '../../../core/guests.store';
import { EventContextService } from '../../../core/services/event-context.service';
import { ToastService } from '../../../core/services/toast.service';
import { UnsavedChangesService } from '../../../core/services/unsaved-changes.service';
import { THEME_OPTIONS, WEDDING_PRESET } from '../../../core/theme/theme.config';
import { DialogService } from '../../../shared/dialog/dialog.service';
import { cleanupDialogs } from '../../../shared/dialog/testing/dialog-test-cleanup';
import { guestFixture } from '../../../shared/testing/fixtures';
import { UnsavedChangesDialog } from '../../../shared/ui/unsaved-changes/unsaved-changes-dialog';
import { GuestDialog, GuestFormValue } from './guest-dialog';

beforeEach(() => {
  mockIPC((): unknown[] => []);
});

afterEach(() => {
  clearMocks();
});

/** Gazda testului: montează confirmul de modificări nesalvate. */
@Component({
  selector: 'app-guest-dialog-test-host',
  imports: [UnsavedChangesDialog],
  template: '<app-unsaved-changes-dialog />',
})
class TestHost {}

function apiMock(): Partial<ApiService> {
  return {
    guestsList: vi.fn().mockResolvedValue([]),
    guestsCreate: vi.fn().mockResolvedValue({ id: 1 }),
    guestsUpdate: vi.fn().mockResolvedValue({ id: 1 }),
    guestsCreatePlusOne: vi.fn().mockResolvedValue({ id: 9 }),
    invitationsListForGuest: vi.fn().mockResolvedValue([]),
    invitationsSetEvents: vi.fn().mockResolvedValue(undefined),
    eventsList: vi.fn().mockResolvedValue([]),
    householdsList: vi.fn().mockResolvedValue([]),
    householdsCreate: vi.fn().mockResolvedValue({ id: 1, name: 'Popa', memberCount: 0, deletedAt: null }),
    settingsGet: vi.fn().mockResolvedValue(null),
    settingsSet: vi.fn().mockResolvedValue(undefined),
    nomenclatureList: vi.fn().mockResolvedValue([]),
    guestsSetTags: vi.fn().mockResolvedValue([1, 2]),
  };
}


describe('GuestDialog - conținut montat prin DialogService', () => {
  let dialogs: DialogService;
  let unsaved: UnsavedChangesService;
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

  /** Scrie într-un câmp ca un utilizator real. */
  function type(selector: string, value: string): void {
    const input: HTMLInputElement | null = document.querySelector<HTMLInputElement>(selector);
    expect(input).not.toBeNull();
    if (!input) {
      return;
    }
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /** Rădăcina foii de invitat (are câmpul de nume sau grila de evenimente). */
  function sheet(): HTMLElement | null {
    const roots: HTMLElement[] = [...document.querySelectorAll<HTMLElement>('.p-dialog')];
    return (
      roots.find(
        (root: HTMLElement) =>
          root.querySelector('#wt-g-name') !== null ||
          root.querySelector('fieldset.wt-guests__events') !== null,
      ) ?? null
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
  function openCreate(): Promise<GuestFormValue | null> {
    return dialogs.open<GuestFormValue>(GuestDialog, {
      heading: RO.guests.createTitle,
      data: { guest: null, defaultEventIds: [] },
    });
  }

  /** Deschide foaia de editare pentru un invitat. */
  function openEdit(edited: Guest): Promise<GuestFormValue | null> {
    return dialogs.open<GuestFormValue>(GuestDialog, {
      heading: RO.guests.editTitle,
      data: { guest: edited, defaultEventIds: [] },
    });
  }

  it('la deschidere încarcă nomenclatoarele și populează opțiunile de tip și parte', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      nomenclatureList: ReturnType<typeof vi.fn>;
    };
    api.nomenclatureList.mockImplementation((kind: string) =>
      Promise.resolve(
        kind === 'guest_type'
          ? [{ id: 1, kind, code: 'family', label: 'Familie', color: null, sortOrder: 0, isSystem: false, deletedAt: null, usageCount: 0 }]
          : kind === 'side'
            ? [{ id: 2, kind, code: 'bride', label: 'Mireasă', color: null, sortOrder: 0, isSystem: false, deletedAt: null, usageCount: 0 }]
            : [],
      ),
    );
    const result = openCreate();
    await fixture.whenStable();
    await flush();

    expect(api.nomenclatureList).toHaveBeenCalledWith('guest_type');
    expect(api.nomenclatureList).toHaveBeenCalledWith('side');
    const store = TestBed.inject(GuestsStore);
    expect(store.nomenclatures().types.length).toBe(1);
    expect(store.nomenclatures().sides.length).toBe(1);

    keydown({ key: 'Escape' });
    await expect(result).resolves.toBeNull();
  });

  it('opțiunile de grup vin din nomenclatorul „group”', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      nomenclatureList: ReturnType<typeof vi.fn>;
    };
    api.nomenclatureList.mockImplementation((kind: string) =>
      Promise.resolve(
        kind === 'group'
          ? [{ id: 6, kind, code: 'family', label: 'Familie', color: null, sortOrder: 0, isSystem: false, deletedAt: null, usageCount: 0 }]
          : [],
      ),
    );
    const result = openCreate();
    await fixture.whenStable();
    await flush();

    expect(api.nomenclatureList).toHaveBeenCalledWith('group');
    expect(TestBed.inject(GuestsStore).nomenclatures().groups.length).toBe(1);
    expect(document.querySelector('.wt-guests__group-hint')).toBeNull();

    keydown({ key: 'Escape' });
    await expect(result).resolves.toBeNull();
  });

  it('payload-ul de editare păstrează groupId din nomenclator', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      guestsUpdate: ReturnType<typeof vi.fn>;
    };
    const result = openEdit(guestFixture({ id: 1, name: 'Ana', groupId: 5, groupName: 'Familie' }));
    await fixture.whenStable();
    await flush();

    type('#wt-g-name', 'Ana Pop');
    keydown({ key: 's', ctrlKey: true });

    await expect(result).resolves.toEqual(expect.objectContaining({ groupId: 5 }));
    expect(api.guestsUpdate).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ groupId: 5 }),
    );
  });

  it('eroarea inline de nume apare la invalid+atingere și dispare când e valid', async () => {
    const result = openCreate();
    await fixture.whenStable();

    expect(document.querySelector('#wt-g-name-error')).toBeNull();

    const name: HTMLInputElement | null = document.querySelector<HTMLInputElement>('#wt-g-name');
    name?.dispatchEvent(new Event('blur'));
    await flush();
    expect(document.querySelector('#wt-g-name-error')).not.toBeNull();

    type('#wt-g-name', 'Ana');
    await flush();
    expect(document.querySelector('#wt-g-name-error')).toBeNull();

    keydown({ key: 'Escape' });
    await flush();
    unsaved.resolveDiscard(true);
    await flush();
    await expect(result).resolves.toBeNull();
  });

  it('salvarea unui invitat valid rezolvă cu payload-ul și creează o singură dată', async () => {
    const api = TestBed.inject(ApiService) as unknown as { guestsCreate: ReturnType<typeof vi.fn> };
    const result = openCreate();
    await fixture.whenStable();

    type('#wt-g-name', 'Ana Pop');
    keydown({ key: 's', ctrlKey: true });
    keydown({ key: 's', ctrlKey: true });

    await expect(result).resolves.toEqual(
      expect.objectContaining({ id: null, name: 'Ana Pop' }),
    );
    expect(api.guestsCreate).toHaveBeenCalledTimes(1);
  });

  it('Esc pe o foaie curată rezolvă null fără apel de API', async () => {
    const api = TestBed.inject(ApiService) as unknown as { guestsCreate: ReturnType<typeof vi.fn> };
    const result = openCreate();
    await fixture.whenStable();

    keydown({ key: 'Escape' });

    await expect(result).resolves.toBeNull();
    expect(api.guestsCreate).not.toHaveBeenCalled();
  });

  it('numele lipsă ține foaia deschisă, arată eroarea și nu salvează', async () => {
    const api = TestBed.inject(ApiService) as unknown as { guestsCreate: ReturnType<typeof vi.fn> };
    const result = openCreate();
    await fixture.whenStable();
    const settled = trackSettlement(result);

    keydown({ key: 's', ctrlKey: true });
    await flush();

    expect(sheet()).not.toBeNull();
    expect(settled.done()).toBe(false);
    expect(api.guestsCreate).not.toHaveBeenCalled();
    const error: HTMLElement | null = document.querySelector<HTMLElement>('[role="alert"]');
    expect(error?.textContent?.trim()).toBe(RO.guests.nameRequired);

    keydown({ key: 'Escape' });
    await expect(result).resolves.toBeNull();
  });

  it('editarea precompletează valorile din date și salvează pe id-ul invitatului', async () => {
    const api = TestBed.inject(ApiService) as unknown as { guestsUpdate: ReturnType<typeof vi.fn> };
    const result = openEdit(guestFixture({ id: 1, name: 'Ana', phone: '0722' }));
    await fixture.whenStable();

    expect(document.querySelector<HTMLInputElement>('#wt-g-name')?.value).toBe('Ana');
    expect(document.querySelector<HTMLInputElement>('#wt-g-phone')?.value).toBe('0722');

    type('#wt-g-name', 'Ana Pop');
    keydown({ key: 's', ctrlKey: true });

    await expect(result).resolves.toEqual(
      expect.objectContaining({ id: 1, name: 'Ana Pop' }),
    );
    expect(api.guestsUpdate).toHaveBeenCalledWith(1, expect.objectContaining({ name: 'Ana Pop' }));
  });

  it('editarea precompletează evenimentele invitate și nu rescrie invitațiile neschimbate', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      eventsList: ReturnType<typeof vi.fn>;
      invitationsListForGuest: ReturnType<typeof vi.fn>;
      invitationsSetEvents: ReturnType<typeof vi.fn>;
    };
    api.eventsList.mockResolvedValue([
      { id: 1, name: 'Cununie', date: null, location: null, isEstimated: false },
      { id: 2, name: 'Petrecere', date: null, location: null, isEstimated: false },
    ]);
    api.invitationsListForGuest.mockResolvedValue([
      { id: 5, guestId: 1, eventId: 2, statusId: 1, channelId: null, sentOn: null, respondedOn: null, remindOn: null, notes: null },
    ]);
    await TestBed.inject(EventContextService).load();

    const result = openEdit(guestFixture({ id: 1, name: 'Ana' }));
    await fixture.whenStable();
    await flush();

    const boxes: NodeListOf<HTMLInputElement> = document.querySelectorAll<HTMLInputElement>(
      'fieldset.wt-guests__events input[type="checkbox"]',
    );
    const checked: string[] = [...boxes]
      .filter((box: HTMLInputElement) => box.checked)
      .map((box: HTMLInputElement) => box.id);
    expect(checked).toEqual(['wt-ev-2']);

    type('#wt-g-name', 'Ana Pop');
    keydown({ key: 's', ctrlKey: true });

    await expect(result).resolves.toEqual(expect.objectContaining({ id: 1 }));
    expect(api.invitationsSetEvents).not.toHaveBeenCalled();
  });

  it('o modificare nesalvată cere garda la Esc; refuzul păstrează foaia și starea', async () => {
    const result = openCreate();
    await fixture.whenStable();
    type('#wt-g-name', 'Ana');
    const settled = trackSettlement(result);

    keydown({ key: 'Escape' });
    await flush();

    expect(unsaved.confirmationVisible()).toBe(true);
    expect(sheet()).not.toBeNull();

    confirmButton(RO.dialog.keepEditing)?.click();
    await flush();

    expect(unsaved.confirmationVisible()).toBe(false);
    expect(sheet()).not.toBeNull();
    expect(document.querySelector<HTMLInputElement>('#wt-g-name')?.value).toBe('Ana');
    expect(settled.done()).toBe(false);

    keydown({ key: 'Escape' });
    await flush();
    confirmButton(RO.dialog.discard)?.click();

    await expect(result).resolves.toBeNull();
  });

  it('notele alimentare pornesc de la invitatul editat și comutatorul oprit le golește la salvare', async () => {
    const api = TestBed.inject(ApiService) as unknown as { guestsUpdate: ReturnType<typeof vi.fn> };
    const result = openEdit(guestFixture({ id: 1, name: 'Ana', dietaryNotes: 'Fără gluten' }));
    await fixture.whenStable();

    expect(document.querySelector<HTMLTextAreaElement>('#wt-g-dietary')?.value).toBe('Fără gluten');

    const toggle: HTMLInputElement | null =
      document.querySelector<HTMLInputElement>('#wt-g-dietary-switch');
    expect(toggle).not.toBeNull();
    toggle?.click();
    await flush();

    expect(document.querySelector('#wt-g-dietary')).toBeNull();

    keydown({ key: 's', ctrlKey: true });
    await result;

    expect(api.guestsUpdate).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ dietaryNotes: null }),
    );
  });

  it('la creare comutatorul e oprit, iar câmpul apare doar la activare', async () => {
    const result = openCreate();
    await fixture.whenStable();

    expect(document.querySelector('#wt-g-dietary')).toBeNull();

    document.querySelector<HTMLInputElement>('#wt-g-dietary-switch')?.click();
    await flush();

    expect(document.querySelector('#wt-g-dietary')).not.toBeNull();

    keydown({ key: 'Escape' });
    await result;
  });

  it('numele însoțitorului creează însoțitorul pentru invitatul editat', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      guestsCreatePlusOne: ReturnType<typeof vi.fn>;
      guestsList: ReturnType<typeof vi.fn>;
    };
    api.guestsList.mockResolvedValue([guestFixture({ id: 1, name: 'Ana' })]);
    const result = openEdit(guestFixture({ id: 1, name: 'Ana' }));
    await fixture.whenStable();

    type('#wt-g-plusone', 'Ion');
    keydown({ key: 's', ctrlKey: true });

    await expect(result).resolves.toEqual(expect.objectContaining({ plusOneName: 'Ion' }));
    expect(api.guestsCreatePlusOne).toHaveBeenCalledWith(1, 'Ion');
  });

  it('crearea afișează notificarea de succes cu numele invitatului', async () => {
    const toast = TestBed.inject(ToastService);
    const successSpy = vi.spyOn(toast, 'success');
    const result = openCreate();
    await fixture.whenStable();

    type('#wt-g-name', 'Bogdan');
    keydown({ key: 's', ctrlKey: true });

    await expect(result).resolves.toEqual(expect.objectContaining({ name: 'Bogdan' }));
    expect(successSpy).toHaveBeenCalledWith('Invitatul Bogdan a fost adăugat.');
  });

  it('editarea afișează notificarea de succes cu numele invitatului', async () => {
    const toast = TestBed.inject(ToastService);
    const successSpy = vi.spyOn(toast, 'success');
    const result = openEdit(guestFixture({ id: 1, name: 'Ana' }));
    await fixture.whenStable();

    type('#wt-g-name', 'Ana Popescu');
    keydown({ key: 's', ctrlKey: true });

    await expect(result).resolves.toEqual(expect.objectContaining({ id: 1 }));
    expect(successSpy).toHaveBeenCalledWith('Modificările pentru Ana Popescu au fost salvate.');
  });

  it('nu mai are câmp „Grup nou”, iar fără grupuri afișează indicația către setări', async () => {
    void openCreate();
    await fixture.whenStable();
    await flush();

    expect(document.querySelector('.wt-guests__new-household')).toBeNull();
    expect(document.querySelector('#wt-g-group')).not.toBeNull();
    const hint: HTMLElement | null = document.querySelector<HTMLElement>('.wt-guests__group-hint');
    expect(hint?.textContent).toContain(RO.guests.noGroupsHint);
  });

  it('o eroare de backend ține foaia deschisă și afișează notificarea de eroare', async () => {
    const api = TestBed.inject(ApiService) as unknown as { guestsCreate: ReturnType<typeof vi.fn> };
    api.guestsCreate.mockRejectedValue(new Error('backend'));
    const toast = TestBed.inject(ToastService);
    const errorSpy = vi.spyOn(toast, 'error');
    const result = openCreate();
    await fixture.whenStable();
    const settled = trackSettlement(result);

    type('#wt-g-name', 'Ana');
    keydown({ key: 's', ctrlKey: true });
    await flush();

    expect(sheet()).not.toBeNull();
    expect(settled.done()).toBe(false);
    expect(errorSpy).toHaveBeenCalled();
    expect(api.guestsCreate).toHaveBeenCalledTimes(1);

    keydown({ key: 'Escape' });
    await flush();
    unsaved.resolveDiscard(true);
    await flush();
    await expect(result).resolves.toBeNull();
  });

  it('câmpurile poartă limitele de lungime ale backend-ului', async () => {
    const result = openEdit(guestFixture({ id: 1, name: 'Ana' }));
    await fixture.whenStable();

    const check = (selector: string): string | null | undefined =>
      document.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)?.getAttribute('maxlength');
    expect(check('#wt-g-name')).toBe('100');
    expect(check('#wt-g-phone')).toBe('40');
    expect(check('#wt-g-email')).toBe('254');
    expect(check('#wt-g-notes')).toBe('2000');

    keydown({ key: 'Escape' });
    await expect(result).resolves.toBeNull();
  });

  it('Salvează e dezactivat cât timp numele lipsește', async () => {
    const result = openCreate();
    await fixture.whenStable();
    await flush();

    const save = (): HTMLButtonElement | null =>
      [...document.querySelectorAll<HTMLButtonElement>('.wt-sheet__actions .wt-button')].find(
        (button: HTMLButtonElement) => (button.textContent ?? '').includes(RO.dialog.save),
      ) ?? null;
    expect(save()?.disabled).toBe(true);

    type('#wt-g-name', 'Ana');
    await flush();
    expect(save()?.disabled).toBe(false);

    type('#wt-g-name', ' ');
    await flush();
    expect(save()?.disabled).toBe(true);

    keydown({ key: 'Escape' });
    await flush();
    unsaved.resolveDiscard(true);
    await flush();
    await expect(result).resolves.toBeNull();
  });

  it('eroarea de telefon a backend-ului apare inline pe câmpul de telefon', async () => {
    const api = TestBed.inject(ApiService) as unknown as { guestsCreate: ReturnType<typeof vi.fn> };
    api.guestsCreate.mockRejectedValue({ kind: 'validation', message: 'Telefonul nu este valid.' });
    const toast = TestBed.inject(ToastService);
    const errorSpy = vi.spyOn(toast, 'error');
    const result = openCreate();
    await fixture.whenStable();

    type('#wt-g-name', 'Ana');
    type('#wt-g-phone', 'abc');
    keydown({ key: 's', ctrlKey: true });
    await flush();

    const phone: HTMLInputElement | null = document.querySelector<HTMLInputElement>('#wt-g-phone');
    expect(phone?.getAttribute('aria-invalid')).toBe('true');
    expect(phone?.getAttribute('aria-describedby')).toBe('wt-g-phone-error');
    const error: HTMLElement | null = document.querySelector<HTMLElement>('#wt-g-phone-error');
    expect(error?.getAttribute('role')).toBe('alert');
    expect(error?.textContent?.trim()).toBe(RO.errors.validation);
    expect(errorSpy).not.toHaveBeenCalled();

    keydown({ key: 'Escape' });
    await flush();
    unsaved.resolveDiscard(true);
    await flush();
    await expect(result).resolves.toBeNull();
  });
});
