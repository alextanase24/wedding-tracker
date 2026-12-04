import { TestBed } from '@angular/core/testing';
import { ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { providePrimeNG } from 'primeng/config';
import { MessageService } from 'primeng/api';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';
import { ApplicationRef } from '@angular/core';

import { ApiService } from '../../core/api.service';
import { RO } from '../../core/i18n/ro';
import { ToastService } from '../../core/services/toast.service';
import { THEME_OPTIONS, WEDDING_PRESET } from '../../core/theme/theme.config';
import { ThemeService } from '../../core/services/theme.service';
import { SavedColorsService } from '../../core/services/saved-colors.service';
import { cleanupDialogs } from '../../shared/dialog/testing/dialog-test-cleanup';
import { SettingsAppearance } from './settings-appearance';

/** PrimeDialogService nu e `providedIn: 'root'`, deci se declară explicit în fiecare TestBed. */
const DIALOG_PROVIDERS = [PrimeDialogService as unknown as never];

describe('SettingsAppearance', () => {
  let api: { settingsGet: ReturnType<typeof vi.fn>; settingsSet: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    api = {
      settingsGet: vi.fn().mockResolvedValue(null),
      settingsSet: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        MessageService,
        ...DIALOG_PROVIDERS,
        { provide: ApiService, useValue: api },
      ],
    });
  });

  afterEach(() => {
    document.documentElement.className = '';
    document.documentElement.style.colorScheme = '';
  });

  it('randează parcursul cu legătură spre indexul de setări și pagina curentă', () => {
    const fixture = TestBed.createComponent(SettingsAppearance);
    fixture.detectChanges();

    const parent: HTMLAnchorElement | null = fixture.nativeElement.querySelector(
      'nav.wt-breadcrumb .wt-breadcrumb__parent',
    );
    expect(parent?.getAttribute('href')).toBe('/settings');
    expect(parent?.textContent).toContain('Setări');
    const current: HTMLElement | null =
      fixture.nativeElement.querySelector('[aria-current="page"]');
    expect(current?.textContent).toContain('Aspect');
  });

  it('are un singur titlu h1, în containerul parcursului', () => {
    const fixture = TestBed.createComponent(SettingsAppearance);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    const h1s: HTMLElement[] = Array.from(el.querySelectorAll('h1'));
    expect(h1s).toHaveLength(1);
    expect(h1s[0]?.getAttribute('aria-current')).toBe('page');
    expect(el.querySelector('nav.wt-breadcrumb')?.contains(h1s[0])).toBe(true);
  });

  it('previzualizarea nu persistă, iar salvarea scrie cheia theme', async () => {
    const fixture = TestBed.createComponent(SettingsAppearance);
    const theme: ThemeService = TestBed.inject(ThemeService);
    await theme.load();
    fixture.detectChanges();

    const modeButtons: HTMLElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.wt-segmented__item'),
    );
    modeButtons[1]?.click();
    fixture.detectChanges();

    expect(theme.mode()).toBe('dark');
    expect(theme.isDirty()).toBe(true);
    expect(api.settingsSet).not.toHaveBeenCalled();

    const save: HTMLButtonElement | null = fixture.nativeElement.querySelector(
      '.wt-button--primary',
    );
    save?.click();
    fixture.detectChanges();

    expect(theme.isDirty()).toBe(false);
    expect(api.settingsSet).toHaveBeenCalledTimes(1);
    const [key, value]: [string, string] = api.settingsSet.mock.calls[0] as [string, string];
    expect(key).toBe('theme');
    expect(JSON.parse(value) as { mode: string }).toMatchObject({ mode: 'dark' });
  });

  it('butonul de anulare este activ doar cu modificări nesalvate', async () => {
    const fixture = TestBed.createComponent(SettingsAppearance);
    const theme: ThemeService = TestBed.inject(ThemeService);
    await theme.load();
    fixture.detectChanges();

    const buttons: HTMLButtonElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.wt-settings__actions .wt-button'),
    );
    expect(buttons.every((button) => button.disabled)).toBe(true);

    theme.previewMode('dark');
    fixture.detectChanges();
    expect(buttons.every((button) => !button.disabled)).toBe(true);
  });
});

describe('SettingsAppearance - control derulant pe ecran îngust', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        MessageService,
        ...DIALOG_PROVIDERS,
        { provide: ApiService, useValue: { settingsGet: vi.fn().mockResolvedValue(null), settingsSet: vi.fn() } },
      ],
    });
  });

  it('grupul segmentat poartă cârligul de derulare orizontală', () => {
    const fixture = TestBed.createComponent(SettingsAppearance);
    fixture.detectChanges();
    const groups: HTMLElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.wt-segmented'),
    ) as HTMLElement[];
    expect(groups.length).toBe(2);
    groups.forEach((group, index) => {
      expect(group.classList.contains('wt-segmented--scroll'), `grupul ${index}`).toBe(true);
    });
  });

  it('rădăcina paginii are clasa de animație la intrare', () => {
    const fixture = TestBed.createComponent(SettingsAppearance);
    fixture.detectChanges();

    const root: HTMLElement | null = fixture.nativeElement.querySelector('section');
    expect(root?.classList.contains('wt-settings-enter')).toBe(true);
  });
});

describe('SettingsAppearance - culori salvate și aplicare accent secundar', () => {
  let api: { settingsGet: ReturnType<typeof vi.fn>; settingsSet: ReturnType<typeof vi.fn> };
  let fixture: ComponentFixture<SettingsAppearance>;
  let theme: ThemeService;
  let saved: SavedColorsService;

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

  /** Lasă microtask-urile și un ciclu de detecție în urmă după o acțiune asincronă. */
  async function flush(): Promise<void> {
    await fixture.whenStable();
    await Promise.resolve();
    await Promise.resolve();
    TestBed.inject(ApplicationRef).tick();
  }

  beforeEach(async () => {
    installMatchMedia();
    api = {
      settingsGet: vi.fn().mockResolvedValue(null),
      settingsSet: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        MessageService,
        PrimeDialogService,
        ...DIALOG_PROVIDERS,
        { provide: ApiService, useValue: api },
      ],
    });
    saved = TestBed.inject(SavedColorsService);
    await saved.load();
    theme = TestBed.inject(ThemeService);
    await theme.load();
    fixture = TestBed.createComponent(SettingsAppearance);
    fixture.detectChanges();
  });

  afterEach(async () => {
    await cleanupDialogs();
    document.documentElement.className = '';
    document.documentElement.style.colorScheme = '';
  });

  it('eroarea de persistare afișează eroare, nu succes', async () => {
    const toast = TestBed.inject(ToastService);
    const successSpy = vi.spyOn(toast, 'success');
    const errorSpy = vi.spyOn(toast, 'error');
    api.settingsSet.mockRejectedValueOnce(new Error('scriere eșuată'));
    theme.previewMode('dark');
    fixture.detectChanges();

    const save: HTMLButtonElement | null = fixture.nativeElement.querySelector(
      '.wt-settings__actions .wt-button--primary',
    );
    save?.click();
    await flush();

    expect(errorSpy).toHaveBeenCalledWith(RO.settings.theme.saveFailed);
    expect(successSpy).not.toHaveBeenCalledWith(RO.settings.theme.savedToast);
    expect(theme.isDirty()).toBe(true);
  });

  it('clic pe o mostră salvată previzualizează culoarea, fără să persiste', async () => {
    await saved.add('primary', '#aabbcc', 'Mov deschis');
    fixture.detectChanges();

    const swatches: HTMLButtonElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.wt-swatch--saved'),
    );
    expect(swatches.length).toBe(1);
    expect(swatches[0].getAttribute('aria-label')).toBe('Mov deschis');

    swatches[0].click();
    fixture.detectChanges();

    expect(theme.primary()).toBe('#aabbcc');
    expect(theme.isDirty()).toBe(true);
    const themeWrites = (api.settingsSet.mock.calls as [string][]).filter(
      ([key]) => key === 'theme',
    );
    expect(themeWrites).toHaveLength(0);
  });

  it('butonul de eliminare șterge culoarea din listă și are eticheta cu numele', async () => {
    await saved.add('secondary', '#112233', 'Albastru închis');
    fixture.detectChanges();

    const chips: HTMLElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.wt-saved__chip'),
    );
    expect(chips.length).toBe(1);
    const remove: HTMLButtonElement | null = chips[0].querySelector('.wt-saved__remove');
    expect(remove?.getAttribute('aria-label')).toContain('Albastru închis');

    remove?.click();
    fixture.detectChanges();

    expect(saved.colors('secondary')().length).toBe(0);
  });

  it('adăugarea prin foaie persistă culoarea cu numele dat și o afișează', async () => {
    theme.previewPrimary('#aabbcc');
    fixture.detectChanges();

    const add: HTMLButtonElement = fixture.nativeElement.querySelector('.wt-saved__add');
    add.click();
    await vi.waitFor(() => expect(document.getElementById('wt-colord-name')).not.toBeNull());

    const input: HTMLInputElement = document.getElementById('wt-colord-name') as HTMLInputElement;
    expect(input.value).toBe('#aabbcc');
    input.value = 'Mov personalizat';
    input.dispatchEvent(new Event('input'));
    await flush();

    const save: HTMLButtonElement | null = document.querySelector(
      '.p-dialog .wt-sheet__actions .wt-button--primary',
    );
    save?.click();
    await flush();
    fixture.detectChanges();

    const stored = saved.colors('primary')();
    expect(stored.some((color) => color.value === '#aabbcc' && color.name === 'Mov personalizat')).toBe(true);
    expect(fixture.nativeElement.querySelectorAll('.wt-swatch--saved').length).toBe(1);
  });

  it('anularea foii nu salvează nicio culoare', async () => {
    theme.previewSecondary('#445566');
    fixture.detectChanges();

    const adds: HTMLButtonElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.wt-saved__add'),
    );
    adds[1].click();
    await vi.waitFor(() => expect(document.getElementById('wt-colord-name')).not.toBeNull());

    const cancel: HTMLButtonElement | null = document.querySelector(
      '.p-dialog .wt-sheet__actions .wt-button--text',
    );
    cancel?.click();
    await flush();

    expect(saved.colors('secondary')().length).toBe(0);
  });

  it('comutatoarele de aplicare schimbă previzualizarea semnalelor', () => {
    expect(theme.secondaryChrome()).toBe(true);
    expect(theme.secondaryUi()).toBe(true);

    const chrome: HTMLInputElement = document.getElementById('wt-sec-chrome') as HTMLInputElement;
    chrome.click();
    fixture.detectChanges();
    expect(theme.secondaryChrome()).toBe(false);
    expect(theme.secondaryUi()).toBe(true);

    const ui: HTMLInputElement = document.getElementById('wt-sec-ui') as HTMLInputElement;
    ui.click();
    fixture.detectChanges();
    expect(theme.secondaryUi()).toBe(false);
  });

  it('la 20 de culori salvate butonul de salvare e dezactivat, cu indicația de limită', async () => {
    for (let i = 0; i < 20; i++) {
      const suffix: string = i.toString(16).padStart(2, '0');
      await saved.add('primary', `#${suffix}${suffix}${suffix}`, `Culoare ${i}`);
    }
    fixture.detectChanges();

    const add: HTMLButtonElement = fixture.nativeElement.querySelector('.wt-saved__add');
    expect(add.disabled).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Maxim 20 de culori');
  });
});
