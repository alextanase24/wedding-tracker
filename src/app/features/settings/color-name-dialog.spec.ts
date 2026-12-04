import { ApplicationRef, Component, inject } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';

import { ApiService } from '../../core/api.service';
import { RO } from '../../core/i18n/ro';
import { SavedColorRole, SavedColorsService } from '../../core/services/saved-colors.service';
import { ToastService } from '../../core/services/toast.service';
import { THEME_OPTIONS, WEDDING_PRESET } from '../../core/theme/theme.config';
import { DialogService } from '../../shared/dialog/dialog.service';
import { cleanupDialogs } from '../../shared/dialog/testing/dialog-test-cleanup';
import { ColorNameDialog, ColorNameDialogData } from './color-name-dialog';

/** Gazda testului: deschide foaia de numire prin DialogService. */
@Component({ selector: 'app-color-name-test-host', template: '' })
class TestHost {
  private readonly dialogs: DialogService = inject(DialogService);

  open(role: SavedColorRole, value: string): Promise<boolean | null> {
    return this.dialogs.open<boolean, ColorNameDialogData>(ColorNameDialog, {
      heading: 'Salvează culoarea',
      data: { role, value },
    });
  }
}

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

describe('ColorNameDialog - conținut montat prin DialogService', () => {
  let fixture: ComponentFixture<TestHost>;
  let saved: SavedColorsService;

  /** Lasă microtask-urile și un ciclu de detecție în urmă după o acțiune asincronă. */
  async function flush(): Promise<void> {
    await fixture.whenStable();
    await Promise.resolve();
    await Promise.resolve();
    TestBed.inject(ApplicationRef).tick();
  }

  beforeEach(async () => {
    installMatchMedia();
    await TestBed.configureTestingModule({
      imports: [TestHost],
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        PrimeDialogService,
        MessageService,
        {
          provide: ApiService,
          useValue: { settingsGet: vi.fn().mockResolvedValue(null), settingsSet: vi.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compileComponents();
    saved = TestBed.inject(SavedColorsService);
    await saved.load();
    fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();
  });

  afterEach(async () => {
    await cleanupDialogs();
  });

  it('salvează culoarea cu numele scris și închide foaia', async () => {
    const decided: Promise<boolean | null> = fixture.componentInstance.open('primary', '#7c3aed');
    await vi.waitFor(() => expect(document.getElementById('wt-colord-name')).not.toBeNull());

    const input: HTMLInputElement = document.getElementById('wt-colord-name') as HTMLInputElement;
    expect(input.value).toBe('#7c3aed');
    input.value = 'Mov nuntă';
    input.dispatchEvent(new Event('input'));
    await flush();

    const save: HTMLButtonElement | null = document.querySelector(
      '.p-dialog .wt-sheet__actions .wt-button--primary',
    );
    save?.click();

    expect(await decided).toBe(true);
    expect(saved.colors('primary')()).toEqual([{ name: 'Mov nuntă', value: '#7c3aed' }]);
  });

  it('numele gol sau doar spații cade înapoi pe hex-ul micșorat', async () => {
    const decided: Promise<boolean | null> = fixture.componentInstance.open('secondary', '#A1B2C3');
    await vi.waitFor(() => expect(document.getElementById('wt-colord-name')).not.toBeNull());

    const input: HTMLInputElement = document.getElementById('wt-colord-name') as HTMLInputElement;
    input.value = '   ';
    input.dispatchEvent(new Event('input'));
    await flush();

    const save: HTMLButtonElement | null = document.querySelector(
      '.p-dialog .wt-sheet__actions .wt-button--primary',
    );
    save?.click();

    expect(await decided).toBe(true);
    expect(saved.colors('secondary')()).toEqual([{ name: '#a1b2c3', value: '#a1b2c3' }]);
  });

  it('anularea închide foaia fără să salveze', async () => {
    const decided: Promise<boolean | null> = fixture.componentInstance.open('primary', '#7c3aed');
    await vi.waitFor(() => expect(document.getElementById('wt-colord-name')).not.toBeNull());

    const cancel: HTMLButtonElement | null = document.querySelector(
      '.p-dialog .wt-sheet__actions .wt-button--text',
    );
    cancel?.click();

    expect(await decided).toBeNull();
    expect(saved.colors('primary')().length).toBe(0);
  });

  it('o culoare duplicată afișează avertisment și ține foaia deschisă', async () => {
    await saved.add('primary', '#7c3aed', 'Mov');
    const toast = TestBed.inject(ToastService);
    const warnSpy = vi.spyOn(toast, 'warn');
    const decided: Promise<boolean | null> = fixture.componentInstance.open('primary', '#7c3aed');
    await vi.waitFor(() => expect(document.getElementById('wt-colord-name')).not.toBeNull());

    const save: HTMLButtonElement | null = document.querySelector(
      '.p-dialog .wt-sheet__actions .wt-button--primary',
    );
    save?.click();
    await flush();

    expect(warnSpy).toHaveBeenCalledWith(RO.settings.theme.colorSaveFailed);
    expect(document.getElementById('wt-colord-name')).not.toBeNull();
    expect(saved.colors('primary')().length).toBe(1);

    const cancel: HTMLButtonElement | null = document.querySelector(
      '.p-dialog .wt-sheet__actions .wt-button--text',
    );
    cancel?.click();
    expect(await decided).toBeNull();
  });

  it('câmpul de nume este limitat la 40 de caractere', async () => {
    void fixture.componentInstance.open('primary', '#7c3aed');
    await vi.waitFor(() => expect(document.getElementById('wt-colord-name')).not.toBeNull());

    const input: HTMLInputElement = document.getElementById('wt-colord-name') as HTMLInputElement;
    expect(input.getAttribute('maxlength')).toBe('40');
  });
});
