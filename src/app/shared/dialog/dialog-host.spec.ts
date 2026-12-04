import { Component, inject, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { providePrimeNG } from 'primeng/config';
import {
  DialogService as PrimeDialogService,
  DynamicDialogRef,
} from 'primeng/dynamicdialog';

import { UnsavedChangesService } from '../../core/services/unsaved-changes.service';
import { RO } from '../../core/i18n/ro';
import { THEME_OPTIONS, WEDDING_PRESET } from '../../core/theme/theme.config';
import { UnsavedChangesDialog } from '../ui/unsaved-changes/unsaved-changes-dialog';
import { DialogRef, FormDialog, injectDialogRef } from './dialog-ref';
import { DialogService } from './dialog.service';
import { cleanupDialogs } from './testing/dialog-test-cleanup';

/** Payload-ul formularului de test. */
interface NamePayload {
  readonly name: string;
}

@Component({
  selector: 'app-host-form-content',
  template: `
    <input class="form-name" [value]="name" (input)="onName($event)" />
    <textarea class="form-notes" (input)="onName($event)"></textarea>
  `,
})
class FormContent implements FormDialog {
  static submits = 0;

  private readonly ref = injectDialogRef<NamePayload>();
  private readonly unsaved: UnsavedChangesService = inject(UnsavedChangesService);

  name = '';

  /** Copiază valoarea tastată și marchează formularul murdar. */
  onName(event: Event): void {
    this.name = (event.target as HTMLInputElement).value;
    this.unsaved.markDirty();
  }

  /** Validează numele și închide doar la submit valid. */
  submit(): void {
    FormContent.submits += 1;
    if (this.name.trim() === '') {
      return;
    }
    this.unsaved.markClean();
    void this.ref.close({ name: this.name });
  }
}

@Component({
  selector: 'app-host-gated-content',
  template: '<input class="gated-name" />',
})
class GatedFormContent implements FormDialog {
  static submits = 0;
  static readonly valid = signal<boolean>(false);

  readonly valid = GatedFormContent.valid;

  /** Numără cererile de salvare primite. */
  submit(): void {
    GatedFormContent.submits += 1;
  }
}

@Component({
  selector: 'app-host-orphan-content',
  template: '<button type="button" class="orphan-cancel" (click)="cancel()">Anulează</button>',
})
class OrphanContent {
  private readonly ref = injectDialogRef<NamePayload>();

  /** Închide fără payload, ca ascultătorul global să fie scos. */
  cancel(): void {
    void this.ref.cancel();
  }
}

@Component({
  selector: 'app-host-test-trigger',
  imports: [UnsavedChangesDialog],
  template: '<app-unsaved-changes-dialog />',
})
class TestHost {}

describe('Host dinamic de dialog', () => {
  let dialogs: DialogService;
  let unsaved: UnsavedChangesService;
  let fixture: ComponentFixture<TestHost>;

  beforeEach(async () => {
    FormContent.submits = 0;
    GatedFormContent.submits = 0;
    GatedFormContent.valid.set(false);
    await TestBed.configureTestingModule({
      imports: [TestHost, UnsavedChangesDialog],
      providers: [
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        PrimeDialogService,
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
  function keydown(init: KeyboardEventInit, target: EventTarget = document): void {
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
  }

  /** Scrie în câmpul de nume ca un utilizator real. */
  function typeName(value: string): void {
    const input: HTMLInputElement | null = document.querySelector<HTMLInputElement>('.form-name');
    expect(input).not.toBeNull();
    if (!input) {
      return;
    }
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /** Rădăcina dialogului de conținut (o distinge de confirmul de renunțare). */
  function sheet(): HTMLElement | null {
    const roots: HTMLElement[] = [...document.querySelectorAll<HTMLElement>('.p-dialog')];
    return roots.find((root: HTMLElement) => root.querySelector('.wt-sheet__title') !== null) ?? null;
  }

  /** Găsește butonul din subsolul unei foi după textul afișat. */
  function sheetButton(text: string): HTMLButtonElement | null {
    const buttons: HTMLButtonElement[] = [
      ...(sheet()?.querySelectorAll<HTMLButtonElement>('.wt-sheet__actions .wt-button') ?? []),
    ];
    return buttons.find((button: HTMLButtonElement) => (button.textContent ?? '').includes(text)) ?? null;
  }

  /** Găsește butonul din confirmul de modificări nesalvate după textul afișat. */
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

  /** Lasă microtask-urile în urmă după o acțiune asincronă. */
  async function flush(): Promise<void> {
    await fixture.whenStable();
    await Promise.resolve();
    await Promise.resolve();
  }

  /** Așteaptă demontarea efectivă a foii (animația de ieșire rulează pe timere). */
  async function waitForRemoval(): Promise<void> {
    for (let attempt = 0; attempt < 40 && sheet() !== null; attempt += 1) {
      await new Promise<void>((resolve) => setTimeout(resolve, 25));
    }
  }

  it('mod+S cere o singură salvare și promisiunea se rezolvă la închiderea reală', async () => {
    const result = dialogs.open<NamePayload>(FormContent, { heading: 'Titlu' });
    await fixture.whenStable();
    typeName('Ana');

    keydown({ key: 's', ctrlKey: true });

    await expect(result).resolves.toEqual({ name: 'Ana' });
    expect(FormContent.submits).toBe(1);
  });

  it('Enter într-un INPUT salvează, Enter într-un TEXTAREA nu', async () => {
    const result = dialogs.open<NamePayload>(FormContent, { heading: 'Titlu' });
    await fixture.whenStable();
    typeName('Ana');

    const notes: HTMLTextAreaElement | null = document.querySelector<HTMLTextAreaElement>('.form-notes');
    expect(notes).not.toBeNull();
    if (notes) {
      keydown({ key: 'Enter' }, notes);
    }
    await flush();
    expect(FormContent.submits).toBe(0);
    expect(sheet()).not.toBeNull();

    const input: HTMLInputElement | null = document.querySelector<HTMLInputElement>('.form-name');
    if (input) {
      keydown({ key: 'Enter' }, input);
    }

    await expect(result).resolves.toEqual({ name: 'Ana' });
    expect(FormContent.submits).toBe(1);
  });

  it('numele invalid ține dialogul deschis și promisiunea nerezolvată', async () => {
    const result = dialogs.open<NamePayload>(FormContent, { heading: 'Titlu' });
    await fixture.whenStable();
    const settled = trackSettlement(result);

    keydown({ key: 's', ctrlKey: true });
    await flush();

    expect(FormContent.submits).toBe(1);
    expect(sheet()).not.toBeNull();
    expect(settled.done()).toBe(false);

    keydown({ key: 'Escape' });
    await expect(result).resolves.toBeNull();
  });

  it('form: false ignoră mod+S, nu are subsol și închide cu Esc fără gardă', async () => {
    const result = dialogs.open<NamePayload>(FormContent, { heading: 'Titlu', form: false });
    await fixture.whenStable();
    typeName('Ana');

    expect(document.querySelector('.wt-sheet__actions')).toBeNull();
    keydown({ key: 's', ctrlKey: true });
    await flush();
    expect(FormContent.submits).toBe(0);
    expect(unsaved.confirmationVisible()).toBe(false);

    keydown({ key: 'Escape' });

    await expect(result).resolves.toBeNull();
    expect(FormContent.submits).toBe(0);
  });

  it('Esc pe formular curat închide și rezolvă null', async () => {
    const result = dialogs.open<NamePayload>(FormContent, { heading: 'Titlu' });
    await fixture.whenStable();

    keydown({ key: 'Escape' });

    await expect(result).resolves.toBeNull();
    expect(unsaved.confirmationVisible()).toBe(false);
  });

  it('Esc pe formular murdar cere garda; refuzul păstrează dialogul deschis, starea și promisiunea nerezolvată', async () => {
    const result = dialogs.open<NamePayload>(FormContent, { heading: 'Titlu' });
    await fixture.whenStable();
    typeName('Ana');
    const settled = trackSettlement(result);

    keydown({ key: 'Escape' });
    await flush();

    expect(unsaved.confirmationVisible()).toBe(true);
    expect(sheet()).not.toBeNull();

    const keep: HTMLButtonElement | null = confirmButton(RO.dialog.keepEditing);
    expect(keep).not.toBeNull();
    keep?.click();
    await flush();

    expect(unsaved.confirmationVisible()).toBe(false);
    expect(sheet()).not.toBeNull();
    expect(document.querySelector<HTMLInputElement>('.form-name')?.value).toBe('Ana');
    expect(settled.done()).toBe(false);

    keydown({ key: 'Escape' });
    await flush();
    const discard: HTMLButtonElement | null = confirmButton(RO.dialog.discard);
    expect(discard).not.toBeNull();
    discard?.click();

    await expect(result).resolves.toBeNull();
    await waitForRemoval();
    expect(sheet()).toBeNull();
  });

  it('X-ul din antet trece prin aceeași gardă ca Esc', async () => {
    const result = dialogs.open<NamePayload>(FormContent, { heading: 'Titlu' });
    await fixture.whenStable();
    typeName('Ana');
    const settled = trackSettlement(result);

    const close: HTMLButtonElement | null = sheet()?.querySelector<HTMLButtonElement>('.wt-sheet__close') ?? null;
    expect(close).not.toBeNull();
    expect(close?.getAttribute('aria-label')).toBe(RO.dialog.close);
    expect(close?.querySelector('i.pi-times[aria-hidden="true"]')).not.toBeNull();

    close?.click();
    await flush();

    expect(unsaved.confirmationVisible()).toBe(true);
    expect(sheet()).not.toBeNull();
    expect(settled.done()).toBe(false);

    confirmButton(RO.dialog.keepEditing)?.click();
    await flush();
    expect(sheet()).not.toBeNull();
    expect(settled.done()).toBe(false);

    close?.click();
    await flush();
    confirmButton(RO.dialog.discard)?.click();

    await expect(result).resolves.toBeNull();
  });

  it('Esc cât confirmul e deschis nu re-intră în gardă', async () => {
    const result = dialogs.open<NamePayload>(FormContent, { heading: 'Titlu' });
    await fixture.whenStable();
    typeName('Ana');
    const spy = vi.spyOn(unsaved, 'confirmDiscard');

    keydown({ key: 'Escape' });
    await flush();
    expect(spy).toHaveBeenCalledTimes(1);

    keydown({ key: 'Escape' });
    await flush();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(unsaved.confirmationVisible()).toBe(true);

    confirmButton(RO.dialog.discard)?.click();

    await expect(result).resolves.toBeNull();
    spy.mockRestore();
  });

  it('clic pe mască nu închide dialogul', async () => {
    const result = dialogs.open<NamePayload>(FormContent, { heading: 'Titlu' });
    await fixture.whenStable();
    const settled = trackSettlement(result);

    const mask: HTMLElement | null = document.querySelector<HTMLElement>('.p-dialog-mask');
    mask?.click();
    await flush();

    expect(sheet()).not.toBeNull();
    expect(settled.done()).toBe(false);

    keydown({ key: 'Escape' });
    await expect(result).resolves.toBeNull();
  });

  it('rădăcina poartă wt-sheet, antetul afișează titlul, descrierea și X-ul, iar aria-labelledby indică titlul', async () => {
    const result = dialogs.open<NamePayload>(FormContent, {
      heading: 'Titlu foaie',
      description: 'Text descriptiv',
    });
    await fixture.whenStable();

    const root: HTMLElement | null = sheet();
    expect(root?.classList.contains('wt-sheet')).toBe(true);
    expect(root?.querySelector('.p-dialog-header')).not.toBeNull();

    const title: HTMLElement | null = root?.querySelector<HTMLElement>('.wt-sheet__title') ?? null;
    expect(title?.textContent?.trim()).toBe('Titlu foaie');
    expect(root?.querySelector('.wt-sheet__message')?.textContent?.trim()).toBe('Text descriptiv');
    expect(root?.getAttribute('aria-labelledby')).toBe(title?.id ?? null);

    const save: HTMLButtonElement | null = sheetButton(RO.dialog.save);
    expect(save?.querySelector('i.pi-check[aria-hidden="true"]')).not.toBeNull();
    const close: HTMLButtonElement | null = sheetButton(RO.dialog.close);
    expect(close?.querySelector('i.pi-times[aria-hidden="true"]')).not.toBeNull();

    keydown({ key: 'Escape' });
    await result;
  });

  it('butonul Salvează din subsol cere salvare conținutului', async () => {
    const result = dialogs.open<NamePayload>(FormContent, { heading: 'Titlu' });
    await fixture.whenStable();
    typeName('Ana');

    sheetButton(RO.dialog.save)?.click();

    await expect(result).resolves.toEqual({ name: 'Ana' });
    expect(FormContent.submits).toBe(1);
  });

  it('butonul Salvează stă dezactivat cât timp conținutul se declară invalid', async () => {
    const result = dialogs.open<NamePayload>(GatedFormContent, { heading: 'Titlu' });
    await fixture.whenStable();
    fixture.detectChanges();

    const disabledSave: HTMLButtonElement | null = sheetButton(RO.dialog.save);
    expect(disabledSave?.disabled).toBe(true);
    disabledSave?.click();
    await flush();
    expect(GatedFormContent.submits).toBe(0);

    GatedFormContent.valid.set(true);
    fixture.detectChanges();

    expect(sheetButton(RO.dialog.save)?.disabled).toBe(false);
    sheetButton(RO.dialog.save)?.click();
    await flush();
    expect(GatedFormContent.submits).toBe(1);

    keydown({ key: 'Escape' });
    await expect(result).resolves.toBeNull();
  });

  it('butonul Închide din subsol Închide dialogul și rezolvă null', async () => {
    const result = dialogs.open<NamePayload>(FormContent, { heading: 'Titlu' });
    await fixture.whenStable();

    sheetButton(RO.dialog.close)?.click();

    await expect(result).resolves.toBeNull();
    await waitForRemoval();
    expect(sheet()).toBeNull();
  });

  it('focusul se întoarce pe elementul declanșator la închidere', async () => {
    const trigger: HTMLButtonElement = document.createElement('button');
    trigger.type = 'button';
    document.body.appendChild(trigger);
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    const result = dialogs.open<NamePayload>(FormContent, { heading: 'Titlu' });
    await fixture.whenStable();
    const input: HTMLInputElement | null = document.querySelector<HTMLInputElement>('.form-name');
    input?.focus();
    expect(document.activeElement).toBe(input);

    keydown({ key: 'Escape' });
    await result;
    await flush();

    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });

  it('Esc închide doar foaia de deasupra; cea de dedesubt se închide apoi', async () => {
    const first = dialogs.open<NamePayload>(FormContent, { heading: 'Prima' });
    await fixture.whenStable();
    const second = dialogs.open<NamePayload>(FormContent, { heading: 'A doua', duplicate: true });
    await fixture.whenStable();
    const firstSettled = trackSettlement(first);

    keydown({ key: 'Escape' });
    await expect(second).resolves.toBeNull();
    await flush();

    expect(firstSettled.done()).toBe(false);
    expect(sheet()).not.toBeNull();

    keydown({ key: 'Escape' });
    await expect(first).resolves.toBeNull();
  });

  it('un ref orfan nu răpește Esc pentru foaia nouă și nu lasă ascultător global', async () => {
    const added = vi.spyOn(document, 'addEventListener');
    const removed = vi.spyOn(document, 'removeEventListener');

    const orphan = dialogs.open<NamePayload>(OrphanContent, { heading: 'Orfan', form: false });
    await fixture.whenStable();
    const orphanRoot: HTMLElement | null = sheet();
    const orphanCancel: HTMLButtonElement | null =
      orphanRoot?.querySelector<HTMLButtonElement>('.orphan-cancel') ?? null;
    expect(orphanCancel).not.toBeNull();
    // Simulează curățenia veche: masca dispare fără ca dialogul să se închidă.
    orphanRoot?.closest('.p-dialog-mask')?.remove();

    const next = dialogs.open<NamePayload>(OrphanContent, {
      heading: 'Următoare',
      form: false,
      duplicate: true,
    });
    await fixture.whenStable();

    keydown({ key: 'Escape' });
    await expect(next).resolves.toBeNull();

    orphanCancel?.click();
    await expect(orphan).resolves.toBeNull();

    const addedKeydown: number = added.mock.calls.filter((call) => call[0] === 'keydown').length;
    const removedKeydown: number = removed.mock.calls.filter((call) => call[0] === 'keydown').length;
    expect(addedKeydown - removedKeydown).toBe(0);

    added.mockRestore();
    removed.mockRestore();
  });

  it('requestSave ajunge la conținut chiar dacă montarea e emisă înainte de bind', () => {
    class FakeForm {
      submits = 0;

      /** Numără cererile de salvare primite. */
      submit(): void {
        this.submits += 1;
      }
    }

    const dynRef = new DynamicDialogRef<FakeForm>();
    const content = new FakeForm();
    dynRef.onChildComponentLoaded.next(content);
    const ref = new DialogRef<NamePayload>(true);
    ref.bind(dynRef, () => content);

    ref.requestSave();

    expect(content.submits).toBe(1);
  });
});
