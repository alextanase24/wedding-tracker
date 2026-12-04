import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { providePrimeNG } from 'primeng/config';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';

import { RO } from '../../../core/i18n/ro';
import { ShortcutEntry, ShortcutService } from '../../../core/services/shortcut.service';
import { THEME_OPTIONS, WEDDING_PRESET } from '../../../core/theme/theme.config';
import { DialogService } from '../../dialog/dialog.service';
import { cleanupDialogs } from '../../dialog/testing/dialog-test-cleanup';
import { ShortcutCheatsheet } from './shortcut-cheatsheet';

/** Gazda testului: dialogul se montează în `body`. */
@Component({ selector: 'app-shortcut-cheatsheet-test-host', template: '' })
class TestHost {}

/** Instalează un `matchMedia` minimal, cerut de overlay-urile PrimeNG în jsdom. */
function installMatchMedia(): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string): MediaQueryList => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: (): void => undefined,
      removeListener: (): void => undefined,
      addEventListener: (): void => undefined,
      removeEventListener: (): void => undefined,
      dispatchEvent: (): boolean => false,
    }),
  });
}

/** Completează API-urile DOM lipsă în jsdom, cerute la deschiderea overlay-ului. */
function installDomShims(): void {
  installMatchMedia();
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    configurable: true,
    value: (): void => undefined,
  });
}

describe('ShortcutCheatsheet - conținut montat prin DialogService', () => {
  let dialogs: DialogService;
  let fixture: ComponentFixture<TestHost>;
  let pending: Promise<null> | null = null;

  beforeEach(async () => {
    installDomShims();
    await TestBed.configureTestingModule({
      imports: [TestHost],
      providers: [
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        PrimeDialogService,
      ],
    }).compileComponents();
    dialogs = TestBed.inject(DialogService);
    fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();
  });

  afterEach(async () => {
    // Închide orice foaie rămasă deschisă și așteaptă rezolvarea, ca listener-ul de tastatură să dispară.
    await cleanupDialogs();
    await pending;
    pending = null;
  });

  /** Trimite Escape neanulabil, ca alți ascultători rămași în DOM să nu-l consume. */
  function escape(): void {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  }

  /** Rădăcina foii de scurtături, montată în `body`. */
  function sheet(): HTMLElement | null {
    return document.querySelector<HTMLElement>('.p-dialog.wt-sheet.wt-sheet--cheatsheet');
  }

  /** Deschide foaia de scurtături ca `app.ts`. */
  function open(): Promise<null> {
    pending = dialogs.open<null>(ShortcutCheatsheet, {
      heading: RO.shortcuts.title,
      form: false,
      styleClass: 'wt-sheet wt-sheet--cheatsheet',
    });
    return pending;
  }

  it('listează toate scurtăturile documentate, cu subsol de salvare absent', async () => {
    const result: Promise<null> = open();
    await vi.waitFor(() => expect(sheet()).not.toBeNull());
    const root: HTMLElement = sheet() as HTMLElement;
    const entries: readonly ShortcutEntry[] = TestBed.inject(ShortcutService).entries();

    expect(root.querySelector('.p-dialog-title')?.textContent).toContain(RO.shortcuts.title);
    expect(root.querySelectorAll('.wt-cheatsheet__row').length).toBe(entries.length);
    const text: string = root.querySelector('.wt-cheatsheet')?.textContent ?? '';
    for (const entry of entries) {
      expect(text).toContain(entry.description);
      expect(text).toContain(entry.keys);
    }
    expect(root.querySelector('.wt-sheet__actions')).toBeNull();
    expect(fixture.nativeElement.querySelector('p-dialog')).toBeNull();

    escape();
    await expect(result).resolves.toBeNull();
    await vi.waitFor(() => expect(sheet()).toBeNull());
  });

  it('Esc închide foaia și rezolvă null', async () => {
    const result: Promise<null> = open();
    await vi.waitFor(() => expect(sheet()).not.toBeNull());

    escape();

    await expect(result).resolves.toBeNull();
    await vi.waitFor(() => expect(sheet()).toBeNull());
    expect(document.querySelectorAll('.p-dialog').length).toBe(0);
  });

  it('butonul X închide foaia și rezolvă null', async () => {
    const result: Promise<null> = open();
    await vi.waitFor(() => expect(sheet()).not.toBeNull());

    const close: HTMLButtonElement | null =
      sheet()?.querySelector<HTMLButtonElement>('.wt-sheet__close') ?? null;
    expect(close).not.toBeNull();
    close?.click();

    await expect(result).resolves.toBeNull();
    await vi.waitFor(() => expect(sheet()).toBeNull());
  });
});
