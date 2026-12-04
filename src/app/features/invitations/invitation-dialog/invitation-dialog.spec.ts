import { ApplicationRef, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';

import { ApiService } from '../../../core/api.service';
import { RO } from '../../../core/i18n/ro';
import { InvitationRow } from '../../../core/invitations.store';
import type { Event, Guest, Invitation } from '../../../core/models';
import { ToastService } from '../../../core/services/toast.service';
import { UnsavedChangesService } from '../../../core/services/unsaved-changes.service';
import { THEME_OPTIONS, WEDDING_PRESET } from '../../../core/theme/theme.config';
import { DialogService } from '../../../shared/dialog/dialog.service';
import { cleanupDialogs } from '../../../shared/dialog/testing/dialog-test-cleanup';
import { guestFixture } from '../../../shared/testing/fixtures';
import { UnsavedChangesDialog } from '../../../shared/ui/unsaved-changes/unsaved-changes-dialog';
import { InvitationDialog, InvitationFormValue } from './invitation-dialog';

beforeEach(() => {
  mockIPC((): unknown[] => []);
});

afterEach(() => {
  clearMocks();
});

/** Gazda testului: montează confirmul de modificări nesalvate. */
@Component({
  selector: 'app-invitation-dialog-test-host',
  imports: [UnsavedChangesDialog],
  template: '<app-unsaved-changes-dialog />',
})
class TestHost {}

function apiMock(): Partial<ApiService> {
  return {
    eventsList: vi.fn().mockResolvedValue([]),
    guestsList: vi.fn().mockResolvedValue([]),
    nomenclatureList: vi.fn().mockResolvedValue([]),
    invitationsListForGuest: vi.fn().mockResolvedValue([]),
    invitationsUpdate: vi.fn().mockResolvedValue(invitation(1)),
  };
}


function event(id: number, name: string): Event {
  return { id, name, date: null, location: null, isEstimated: false };
}

function invitation(id: number, overrides: Partial<Invitation> = {}): Invitation {
  return {
    id,
    guestId: 1,
    eventId: 1,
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

function row(overrides: Partial<Invitation> = {}): InvitationRow {
  return {
    invitation: invitation(1, overrides),
    guest: guestFixture({ id: 1, name: 'Ana' }),
    event: event(1, 'Nuntă'),
  };
}

describe('InvitationDialog - conținut montat prin DialogService', () => {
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
    const input: HTMLInputElement | HTMLTextAreaElement | null =
      document.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector);
    expect(input).not.toBeNull();
    if (!input) {
      return;
    }
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /** Rădăcina foii de invitație (are selectul de status). */
  function sheet(): HTMLElement | null {
    const roots: HTMLElement[] = [...document.querySelectorAll<HTMLElement>('.p-dialog')];
    return roots.find((root: HTMLElement) => root.querySelector('#wt-inv-status') !== null) ?? null;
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

  /** Deschide foaia de editare pentru un rând. */
  function openEdit(edited: InvitationRow): Promise<InvitationFormValue | null> {
    return dialogs.open<InvitationFormValue>(InvitationDialog, {
      heading: RO.invitations.editTitle,
      data: { row: edited },
    });
  }

  it('salvarea rezolvă cu valoarea formularului și actualizează o singură dată', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      invitationsUpdate: ReturnType<typeof vi.fn>;
    };
    const result = openEdit(row());
    await fixture.whenStable();

    type('#wt-inv-notes', 'Trimis prin poștă');
    keydown({ key: 's', ctrlKey: true });
    keydown({ key: 's', ctrlKey: true });

    await expect(result).resolves.toEqual(
      expect.objectContaining({ statusId: 1, notes: 'Trimis prin poștă' }),
    );
    expect(api.invitationsUpdate).toHaveBeenCalledTimes(1);
    expect(api.invitationsUpdate).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ statusId: 1, notes: 'Trimis prin poștă' }),
    );
  });

  it('Esc pe o foaie curată rezolvă null fără apel de API', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      invitationsUpdate: ReturnType<typeof vi.fn>;
    };
    const result = openEdit(row());
    await fixture.whenStable();

    keydown({ key: 'Escape' });

    await expect(result).resolves.toBeNull();
    expect(api.invitationsUpdate).not.toHaveBeenCalled();
  });

  it('editarea precompletează valorile rândului', async () => {
    const result = openEdit(
      row({ channelId: 3, sentOn: '2026-02-01', notes: 'Telefonic' }),
    );
    await fixture.whenStable();

    expect(document.querySelector<HTMLInputElement>('#wt-inv-sent')?.value).toBe('01.02.2026');
    expect(document.querySelector<HTMLTextAreaElement>('#wt-inv-notes')?.value).toBe('Telefonic');

    keydown({ key: 'Escape' });
    await expect(result).resolves.toBeNull();
  });

  it('eroarea de backend apare inline și ține foaia deschisă', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      invitationsUpdate: ReturnType<typeof vi.fn>;
    };
    api.invitationsUpdate.mockRejectedValue({ kind: 'validation', message: 'invalid' });
    const result = openEdit(row());
    await fixture.whenStable();
    const settled = trackSettlement(result);

    type('#wt-inv-notes', 'Notă');
    keydown({ key: 's', ctrlKey: true });
    await flush();

    expect(sheet()).not.toBeNull();
    expect(settled.done()).toBe(false);
    expect(api.invitationsUpdate).toHaveBeenCalledTimes(1);
    const error: HTMLElement | null = document.querySelector<HTMLElement>(
      '.wt-invitations__form-error[role="alert"]',
    );
    expect(error).not.toBeNull();
    expect(error?.textContent).toContain('Datele introduse');

    keydown({ key: 'Escape' });
    await flush();
    unsaved.resolveDiscard(true);
    await flush();
    await expect(result).resolves.toBeNull();
  });

  it('o modificare nesalvată cere garda la Esc; refuzul păstrează foaia și starea', async () => {
    const result = openEdit(row());
    await fixture.whenStable();
    type('#wt-inv-notes', 'Notă');
    const settled = trackSettlement(result);

    keydown({ key: 'Escape' });
    await flush();

    expect(unsaved.confirmationVisible()).toBe(true);
    expect(sheet()).not.toBeNull();

    confirmButton(RO.dialog.keepEditing)?.click();
    await flush();

    expect(unsaved.confirmationVisible()).toBe(false);
    expect(sheet()).not.toBeNull();
    expect(document.querySelector<HTMLTextAreaElement>('#wt-inv-notes')?.value).toBe('Notă');
    expect(settled.done()).toBe(false);

    keydown({ key: 'Escape' });
    await flush();
    confirmButton(RO.dialog.discard)?.click();

    await expect(result).resolves.toBeNull();
  });

  it('salvarea afișează notificarea de succes', async () => {
    const toast = TestBed.inject(ToastService);
    const successSpy = vi.spyOn(toast, 'success');
    const result = openEdit(row());
    await fixture.whenStable();

    keydown({ key: 's', ctrlKey: true });

    await expect(result).resolves.toEqual(expect.objectContaining({ statusId: 1 }));
    expect(successSpy).toHaveBeenCalledWith(RO.invitations.updatedToast);
  });

  it('notele respectă limita de lungime a backend-ului', async () => {
    const result = openEdit(row());
    await fixture.whenStable();

    const notes: HTMLTextAreaElement | null =
      document.querySelector<HTMLTextAreaElement>('#wt-inv-notes');
    expect(notes?.getAttribute('maxlength')).toBe('2000');

    keydown({ key: 'Escape' });
    await expect(result).resolves.toBeNull();
  });
});
