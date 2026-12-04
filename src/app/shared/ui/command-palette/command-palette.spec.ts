import { ApplicationRef, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { providePrimeNG } from 'primeng/config';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';

import { RO } from '../../../core/i18n/ro';
import { NavModule, navModules } from '../../../core/nav';
import { THEME_OPTIONS, WEDDING_PRESET } from '../../../core/theme/theme.config';
import { DialogService } from '../../dialog/dialog.service';
import { cleanupDialogs } from '../../dialog/testing/dialog-test-cleanup';
import { CommandPalette } from './command-palette';

/** Gazda testului: dialogul se montează în `body`. */
@Component({ selector: 'app-command-palette-test-host', template: '' })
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

describe('CommandPalette - conținut montat prin DialogService', () => {
  let dialogs: DialogService;
  let router: Router;
  let fixture: ComponentFixture<TestHost>;
  let pending: Promise<null> | null = null;

  beforeEach(async () => {
    installDomShims();
    await TestBed.configureTestingModule({
      imports: [TestHost],
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        PrimeDialogService,
      ],
    }).compileComponents();
    dialogs = TestBed.inject(DialogService);
    router = TestBed.inject(Router);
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

  /** Lasă microtask-urile și un ciclu de detecție în urmă după o acțiune asincronă. */
  async function flush(): Promise<void> {
    await fixture.whenStable();
    await Promise.resolve();
    await Promise.resolve();
    TestBed.inject(ApplicationRef).tick();
  }

  /** Rădăcina paletei, montată în `body`. */
  function sheet(): HTMLElement | null {
    return document.querySelector<HTMLElement>('.p-dialog.wt-palette');
  }

  /** Deschide paleta ca `app.ts`, fără subsol de salvare. */
  function open(): Promise<null> {
    pending = dialogs.open<null>(CommandPalette, {
      heading: RO.palette.title,
      form: false,
      styleClass: 'wt-palette',
    });
    return pending;
  }

  /** Scrie în câmpul de căutare ca un utilizator real. */
  async function type(term: string): Promise<void> {
    const input: HTMLInputElement | null = document.querySelector<HTMLInputElement>(
      '.p-dialog.wt-palette .wt-palette__input',
    );
    expect(input).not.toBeNull();
    if (!input) {
      return;
    }
    input.value = term;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await flush();
  }

  it('se montează ca paletă cu căutare și lista comenzilor, fără subsol de salvare', async () => {
    const result: Promise<null> = open();
    await vi.waitFor(() => expect(sheet()).not.toBeNull());
    const root: HTMLElement = sheet() as HTMLElement;

    expect(root.querySelector('.p-dialog-title')?.textContent).toContain(RO.palette.title);
    expect(root.querySelector('.wt-palette__input')).not.toBeNull();
    expect(root.querySelectorAll('.wt-palette__item').length).toBe(navModules(RO).length);
    expect(root.querySelector('.wt-sheet__actions')).toBeNull();
    expect(fixture.nativeElement.querySelector('p-dialog')).toBeNull();

    escape();
    await expect(result).resolves.toBeNull();
    await vi.waitFor(() => expect(sheet()).toBeNull());
  });

  it('căutarea filtrează lista de comenzi', async () => {
    void open();
    await vi.waitFor(() => expect(sheet()).not.toBeNull());
    const total: number = navModules(RO).length;

    await type('invita');

    const labels: string[] = [
      ...document.querySelectorAll<HTMLElement>('.p-dialog.wt-palette .wt-palette__item span'),
    ].map((node: HTMLElement) => (node.textContent ?? '').toLowerCase());
    expect(labels.length).toBeGreaterThan(0);
    expect(labels.length).toBeLessThan(total);
    expect(labels.every((label: string) => label.includes('invita'))).toBe(true);
  });

  it('alegerea unei comenzi navighează, închide și rezolvă null', async () => {
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const budget: NavModule = navModules(RO).find((item: NavModule) => item.id === 'budget') as NavModule;
    const result: Promise<null> = open();
    await vi.waitFor(() => expect(sheet()).not.toBeNull());

    const item: HTMLButtonElement | null = [
      ...document.querySelectorAll<HTMLButtonElement>('.p-dialog.wt-palette .wt-palette__item'),
    ].find((button: HTMLButtonElement) => (button.textContent ?? '').includes(budget.label)) ?? null;
    expect(item).not.toBeNull();
    item?.click();

    await expect(result).resolves.toBeNull();
    expect(navigate).toHaveBeenCalledWith([budget.path]);
    await vi.waitFor(() => expect(sheet()).toBeNull());
  });

  it('X din antet închide paleta și rezolvă null', async () => {
    const result: Promise<null> = open();
    await vi.waitFor(() => expect(sheet()).not.toBeNull());

    (sheet() as HTMLElement).querySelector<HTMLButtonElement>('.wt-sheet__close')?.click();

    await expect(result).resolves.toBeNull();
    await vi.waitFor(() => expect(sheet()).toBeNull());
    expect(document.querySelectorAll('.p-dialog').length).toBe(0);
  });

  it('Esc închide paleta și rezolvă null', async () => {
    const result: Promise<null> = open();
    await vi.waitFor(() => expect(sheet()).not.toBeNull());

    escape();

    await expect(result).resolves.toBeNull();
    await vi.waitFor(() => expect(sheet()).toBeNull());
    expect(document.querySelectorAll('.p-dialog').length).toBe(0);
  });
});
