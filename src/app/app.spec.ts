import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { providePrimeNG } from 'primeng/config';
import { MessageService } from 'primeng/api';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';
import { Tooltip } from 'primeng/tooltip';
import { By } from '@angular/platform-browser';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import type { InvokeArgs } from '@tauri-apps/api/core';
import { App } from './app';
import { APP_VERSION } from './core/app-version';
import { BUILD_TIME_TOKEN } from './core/build-info';
import type { UpdateInfo } from './core/app-info';
import { EventContextService } from './core/services/event-context.service';
import { UpdateService } from './core/services/update.service';
import type { UpdateError, UpdateProgress } from './core/services/update.service';
import { signal } from '@angular/core';
import type { Event } from './core/models';
import { I18nService } from './core/i18n/i18n.service';
import { THEME_OPTIONS, WEDDING_PRESET } from './core/theme/theme.config';
import { DialogService } from './shared/dialog/dialog.service';
import { cleanupDialogs } from './shared/dialog/testing/dialog-test-cleanup';

/** Marca de timp fixă injectată în teste. */
const BUILD_TIME_FIXTURE = '2026-05-04T09:08:07.000Z';

/** Forma locală așteptată a mărcii de timp, calculată independent de fusul orar. */
const BUILD_STAMP: string = (() => {
  const date: Date = new Date(BUILD_TIME_FIXTURE);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
})();

/** Construiește un eveniment de test. */
function event(id: number, name: string): Event {
  return { id, name, date: null, location: null, isEstimated: true };
}

/** Evenimentele servite de dublura IPC, schimbate de fiecare `setup`. */
let mockedEvents: Event[];

describe('App', () => {
  beforeEach(() => {
    localStorage.clear();
    mockedEvents = [];
    // mockIPC păstrează modulul real, fără scurgeri de mock-uri între fișiere.
    mockIPC((cmd: string, _args?: InvokeArgs): unknown =>
      cmd === 'events_list' ? mockedEvents : null,
    );
  });

  afterEach(async () => {
    // Închide foile rămase deschise, ca listener-ul lor de tastatură să nu supraviețuiască testului.
    await cleanupDialogs();
    clearMocks();
    document.documentElement.className = '';
    document.documentElement.style.colorScheme = '';
    document.documentElement.style.fontSize = '';
  });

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

  /** Trimite o tastă pe `document`; evenimentul nu e anulabil, ca alți ascultători rămași în DOM să nu-l consume. */
  function keydown(init: KeyboardEventInit): void {
    document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }));
  }

  /** Construiește fixture-ul cu evenimente mockate, încărcate explicit. */
  async function setup(events: Event[]): Promise<{
    fixture: ComponentFixture<App>;
    context: EventContextService;
  }> {
    mockedEvents = events;
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        MessageService,
        PrimeDialogService,
        { provide: BUILD_TIME_TOKEN, useValue: BUILD_TIME_FIXTURE },
      ],
    }).compileComponents();

    const fixture: ComponentFixture<App> = TestBed.createComponent(App);
    const context: EventContextService = TestBed.inject(EventContextService);
    await context.load();
    fixture.detectChanges();
    return { fixture, context };
  }

  it('creează scheletul aplicației', async () => {
    const { fixture } = await setup([]);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('afișează eticheta versiunii în subsolul fixat în dreapta-jos, sub stiva de notificări', async () => {
    const { fixture } = await setup([]);
    const container: HTMLElement = fixture.nativeElement;
    const version: HTMLElement | null = container.querySelector('.wt-footer .wt-version');
    expect(version).toBeTruthy();
    expect(version?.textContent?.trim()).toBe(`v${APP_VERSION}`);

    // Prezența regulilor CSS (fără spațiere, ca să nu depindem de minificare).
    const css: string = Array.from(document.querySelectorAll('style'))
      .map((style: HTMLStyleElement) => style.textContent ?? '')
      .join('\n')
      .replace(/\s+/g, '');
    const footerBlock: RegExpMatchArray | null = css.match(/\.wt-footer[^{]*{[^}]*}/);
    expect(footerBlock).toBeTruthy();
    expect(footerBlock?.[0]).toContain('position:fixed');
    expect(footerBlock?.[0]).toContain('right:0');
    expect(footerBlock?.[0]).toContain('bottom:0');
    expect(footerBlock?.[0]).toContain('left:var(--wt-sidebar-width)');
    expect(footerBlock?.[0]).toContain('justify-content:flex-end');

    // Eticheta nu mai e poziționată singură, ci doar în interiorul subsolului.
    const versionBlock: RegExpMatchArray | null = css.match(/\.wt-version[^{]*{[^}]*}/);
    expect(versionBlock).toBeTruthy();
    expect(versionBlock?.[0]).not.toContain('position:fixed');
    expect(versionBlock?.[0]).not.toContain('right:');

    // Stiva de notificări e ridicată deasupra etichetei (stilul inline PrimeNG cere `!important`).
    expect(css).toMatch(/\.wt-toast\.p-toast[^{]*{[^}]*bottom:2\.5rem!important/);
  });

  it('pastila versiunii din subsol este focusabilă și poartă marca de timp a construcției', async () => {
    const { fixture } = await setup([]);
    const element: HTMLElement = fixture.nativeElement;
    const pill: HTMLElement | null = element.querySelector('.wt-version');
    expect(pill).toBeTruthy();
    expect(element.querySelector('.wt-footer')).toBeTruthy();
    expect(pill?.getAttribute('tabindex')).toBe('0');
    expect(pill?.getAttribute('aria-label')).toBe(`v${APP_VERSION} · Ultima actualizare: ${BUILD_STAMP}`);

    const tip = fixture.debugElement
      .query(By.css('.wt-version'))
      .injector.get(Tooltip) as unknown as {
        content: string;
        disabled: boolean | null;
        tooltipEvent: string;
        tooltipPosition: string;
      };
    expect(tip.content).toBe(`Ultima actualizare: ${BUILD_STAMP}`);
    expect(tip.tooltipEvent).toBe('both');
    expect(tip.disabled).toBe(false);
    expect(tip.tooltipPosition).toBe('top');

    // Tooltipul randat e ancorat deasupra pastilei și e atașat corpului, în afara subsolului.
    const pillNode: HTMLElement = pill as HTMLElement;
    pillNode.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false, relatedTarget: pillNode }));
    const rendered: Element | null = document.querySelector('.p-tooltip');
    expect(rendered?.classList.contains('p-tooltip-top')).toBe(true);
    expect(rendered?.parentElement).toBe(document.body);

    pillNode.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false, relatedTarget: pillNode }));
    expect(document.querySelectorAll('.p-tooltip').length).toBe(0);
  });

  it('eticheta versiunii urmează limba activă, cu aceeași dată formatată în RO și EN', async () => {
    const { fixture } = await setup([]);
    const tipText = (): string =>
      (
        fixture.debugElement.query(By.css('.wt-version')).injector.get(Tooltip) as unknown as {
          content: string;
        }
      ).content;
    const aria = (): string | null =>
      fixture.nativeElement.querySelector('.wt-version')?.getAttribute('aria-label') ?? null;

    expect(tipText()).toBe(`Ultima actualizare: ${BUILD_STAMP}`);
    expect(aria()).toBe(`v${APP_VERSION} · Ultima actualizare: ${BUILD_STAMP}`);

    TestBed.inject(I18nService).setLang('en');
    fixture.detectChanges();

    expect(tipText()).toBe(`Last updated: ${BUILD_STAMP}`);
    expect(aria()).toBe(`v${APP_VERSION} · Last updated: ${BUILD_STAMP}`);
  });

  it('fără BUILD_TIME valid, subsolul arată doar versiunea, fără tooltip', async () => {
    mockedEvents = [];
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        MessageService,
        PrimeDialogService,
        { provide: BUILD_TIME_TOKEN, useValue: '' },
      ],
    }).compileComponents();
    const fixture: ComponentFixture<App> = TestBed.createComponent(App);
    await TestBed.inject(EventContextService).load();
    fixture.detectChanges();

    const pill: HTMLElement | null = fixture.nativeElement.querySelector('.wt-version');
    expect(pill?.textContent?.trim()).toBe(`v${APP_VERSION}`);
    expect(pill?.getAttribute('aria-label')).toBe(`v${APP_VERSION}`);

    const tip = fixture.debugElement
      .query(By.css('.wt-version'))
      .injector.get(Tooltip) as unknown as { disabled: boolean | null };
    expect(tip.disabled).toBe(true);
  });

  it('fără eveniment selectat arată ecranul de bun venit și doar Panou și Evenimente în listă', async () => {
    const { fixture } = await setup([]);
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('wt-welcome')).toBeTruthy();
    expect(element.querySelector('router-outlet')).toBeNull();
    expect(element.querySelector('wt-event-banner')).toBeNull();
    const labels: string[] = Array.from(
      element.querySelectorAll('ul.wt-nav .wt-nav__label'),
    ).map(
      (node: Element) => node.textContent?.trim() ?? '',
    );
    expect(labels).toEqual(['Panou', 'Evenimente']);
    // Setări este fixat în subsol, nu în lista de module.
    expect(element.querySelector('.wt-sidebar__settings')?.textContent).toContain('Setări');
    expect(element.querySelector('.wt-sidebar__divider')).toBeTruthy();
  });

  it('un identificator persistat expirat nu blochează navigarea: Panou, Evenimente și Setări rămân accesibile', async () => {
    mockedEvents = [event(1, 'Cununie')];
    mockIPC((cmd: string, _args?: InvokeArgs): unknown => {
      if (cmd === 'events_list') {
        return mockedEvents;
      }
      if (cmd === 'settings_get') {
        return '99';
      }
      return null;
    });
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        MessageService,
        PrimeDialogService,
      ],
    }).compileComponents();
    const fixture: ComponentFixture<App> = TestBed.createComponent(App);
    const context: EventContextService = TestBed.inject(EventContextService);
    await context.load();
    fixture.detectChanges();

    expect(context.selectedId()).toBeNull();
    const element: HTMLElement = fixture.nativeElement;
    const labels: string[] = Array.from(
      element.querySelectorAll('ul.wt-nav .wt-nav__label'),
    ).map((node: Element) => node.textContent?.trim() ?? '');
    expect(labels).toEqual(['Panou', 'Evenimente']);
    expect(
      element.querySelector('.wt-sidebar__settings')?.textContent,
    ).toContain('Setări');
  });

  it('cu eveniment selectat ascunde bun venit și arată toate modulele mai puțin Setări, în ordinea din NAV_MODULES', async () => {
    const { fixture, context } = await setup([event(1, 'Cununie')]);
    context.select(1);
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('wt-welcome')).toBeNull();
    const labels: string[] = Array.from(
      element.querySelectorAll('ul.wt-nav .wt-nav__label'),
    ).map(
      (node: Element) => node.textContent?.trim() ?? '',
    );
    expect(labels.length).toBe(11); // 12 module, minus Setări (fixat în subsol)
    expect(labels[0]).toBe('Panou');
    expect(labels).toContain('Invitați');
    expect(labels).not.toContain('Setări');
    expect(element.querySelector('.wt-sidebar__footer .wt-nav__link')).toBeTruthy();
    expect(element.querySelector('.wt-sidebar__divider')).toBeTruthy();
  });

  it('bara laterală este mereu randată, fără declanșator de sertar și fără fundal', async () => {
    const { fixture } = await setup([]);
    const element: HTMLElement = fixture.nativeElement;
    const aside: HTMLElement | null = element.querySelector<HTMLElement>('.wt-sidebar');
    expect(aside).toBeTruthy();
    expect(element.querySelector('.wt-topbar__menu')).toBeNull();
    expect(element.querySelector('.wt-drawer-backdrop')).toBeNull();
    expect(element.querySelector('.wt-sidebar__close')).toBeNull();
    expect(aside?.getAttribute('role')).toBeNull();
    expect(aside?.getAttribute('aria-modal')).toBeNull();
    expect(aside?.classList.contains('is-open')).toBe(false);
  });

  it('butonul de colaps păstrează semantica aria-expanded și comută clasa restrânsă', async () => {
    const { fixture } = await setup([]);
    const element: HTMLElement = fixture.nativeElement;
    const toggle: HTMLButtonElement | null = element.querySelector<HTMLButtonElement>(
      '.wt-topbar__toggle',
    );
    expect(toggle?.getAttribute('aria-expanded')).toBe('true');

    toggle?.click();
    fixture.detectChanges();

    expect(element.querySelector('.wt-shell.is-collapsed')).toBeTruthy();
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    expect(element.querySelector('.wt-sidebar')).toBeTruthy();
  });

  it('tooltip-urile apar doar când bara laterală este restrânsă', async () => {
    const { fixture } = await setup([]);
    const element: HTMLElement = fixture.nativeElement;

    const moduleLink: HTMLElement | null = element.querySelector<HTMLElement>(
      'ul.wt-nav .wt-nav__link',
    );
    const settingsLink: HTMLElement | null = element.querySelector<HTMLElement>(
      '.wt-sidebar__settings',
    );
    const toggle: HTMLElement | null = element.querySelector<HTMLElement>('.wt-topbar__toggle');
    expect(moduleLink).toBeTruthy();
    expect(settingsLink).toBeTruthy();
    expect(toggle).toBeTruthy();

    const moduleNode: HTMLElement = moduleLink as HTMLElement;
    const settingsNode: HTMLElement = settingsLink as HTMLElement;
    const toggleNode: HTMLElement = toggle as HTMLElement;

    // Tooltip nu expune clasa pe element, deci citim instanța directivei de pe fiecare element.
    const tip = (node: HTMLElement): { disabled: boolean | null; tooltipPosition: string } =>
      fixture.debugElement
        .query(By.css(`[aria-label="${node.getAttribute('aria-label')}"]`))
        .injector.get(Tooltip) as unknown as { disabled: boolean | null; tooltipPosition: string };
    const state = (tip: { disabled: boolean | null; tooltipPosition: string }): string =>
      `${tip.tooltipPosition}:${tip.disabled === true}`;

    expect(state(tip(moduleNode))).toBe('right:true');
    expect(state(tip(settingsNode))).toBe('right:true');
    expect(state(tip(toggleNode))).toBe('bottom:false');

    const toggleButton: HTMLButtonElement | null = element.querySelector<HTMLButtonElement>(
      '.wt-topbar__toggle',
    );
    toggleButton?.click();
    fixture.detectChanges();

    expect(state(tip(moduleNode))).toBe('right:false');
    expect(state(tip(settingsNode))).toBe('right:false');
    expect(state(tip(toggleNode))).toBe('bottom:false');
    expect(moduleNode.getAttribute('aria-label')).toBeTruthy();
    expect(settingsNode.getAttribute('aria-label')).toBeTruthy();
  });

  it('click pe badge-ul de versiune nouă deschide dialogul de actualizare', async () => {
    const available = signal<UpdateInfo | null>({ version: '0.10.0', notes: 'fix' });
    const dialogOpen = signal<boolean>(false);
    const stub = {
      available: available.asReadonly(),
      dialogOpen,
      installing: signal<boolean>(false),
      progress: signal<UpdateProgress | null>(null),
      lastError: signal<UpdateError | null>(null),
      lastCheckAt: signal<number | null>(null),
      check: vi.fn().mockResolvedValue(false),
      install: vi.fn().mockResolvedValue(false),
      openDialog: vi.fn((): void => dialogOpen.set(true)),
      closeDialog: vi.fn((): void => dialogOpen.set(false)),
    };
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        MessageService,
        PrimeDialogService,
        { provide: BUILD_TIME_TOKEN, useValue: BUILD_TIME_FIXTURE },
        { provide: UpdateService, useValue: stub },
      ],
    }).compileComponents();
    const fixture: ComponentFixture<App> = TestBed.createComponent(App);
    await TestBed.inject(EventContextService).load();
    fixture.detectChanges();

    const badge: HTMLElement | null = fixture.nativeElement.querySelector('.wt-sidebar__update');
    expect(badge).toBeTruthy();
    const chip: HTMLElement | null = badge?.querySelector<HTMLElement>('.wt-sidebar__update-version') ?? null;
    expect(chip?.textContent?.trim()).toBe('v0.10.0');
    badge?.click();
    fixture.detectChanges();

    expect(stub.openDialog).toHaveBeenCalledTimes(1);
    expect(dialogOpen()).toBe(true);
    expect(fixture.nativeElement.querySelector('wt-update-dialog')).toBeTruthy();
  });

  it('fără versiune nouă, badge-ul rămâne montat dar ascuns și inert', async () => {
    const available = signal<UpdateInfo | null>(null);
    const stub = {
      available: available.asReadonly(),
      dialogOpen: signal<boolean>(false),
      installing: signal<boolean>(false),
      progress: signal<UpdateProgress | null>(null),
      lastError: signal<UpdateError | null>(null),
      lastCheckAt: signal<number | null>(null),
      check: vi.fn().mockResolvedValue(false),
      install: vi.fn().mockResolvedValue(false),
      openDialog: vi.fn(),
      closeDialog: vi.fn(),
    };
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        MessageService,
        PrimeDialogService,
        { provide: BUILD_TIME_TOKEN, useValue: BUILD_TIME_FIXTURE },
        { provide: UpdateService, useValue: stub },
      ],
    }).compileComponents();
    const fixture: ComponentFixture<App> = TestBed.createComponent(App);
    await TestBed.inject(EventContextService).load();
    fixture.detectChanges();

    const badge: HTMLElement | null = fixture.nativeElement.querySelector('.wt-sidebar__update');
    expect(badge).toBeTruthy();
    expect(badge?.getAttribute('aria-hidden')).toBe('true');
    expect(badge?.getAttribute('tabindex')).toBe('-1');
    badge?.click();
    fixture.detectChanges();
    expect(stub.openDialog).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('wt-update-dialog')).toBeNull();
  });

  it('regulile proprii de sertar și de lățime sunt în stilele încărcate', async () => {
    const { fixture } = await setup([]);
    const css: string = Array.from(document.querySelectorAll('style'))
      .map((style: HTMLStyleElement) => style.textContent ?? '')
      .join('\n')
      .replace(/\[_ngcontent[^\]]*\]/g, '')
      .replace(/\s+/g, '');

    expect(css).toMatch(/grid-template-columns:var\(--wt-sidebar-width\)minmax\(0,1fr\)/);
    expect(css).toMatch(/@media\(max-width:519px\)/);
    expect(css).not.toContain('wt-drawer-backdrop');
    expect(css).not.toContain('wt-topbar__menu');
    expect(css).toContain('repeat(auto-fill,minmax(min(100%,15rem),1fr))');
    expect(fixture.nativeElement.querySelector('p-toast.wt-toast')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('wt-welcome')).toBeTruthy();
  });

  it('mod+K deschide paleta; re-trigger cât e deschisă e no-op (`open()` rezolvă null)', async () => {
    installDomShims();
    const { fixture } = await setup([]);

    keydown({ key: 'k', ctrlKey: true });
    await vi.waitFor(() =>
      expect(document.querySelectorAll('.p-dialog.wt-palette').length).toBe(1),
    );
    expect(fixture.nativeElement.querySelector('app-command-palette')).toBeNull();

    keydown({ key: 'k', ctrlKey: true });
    await fixture.whenStable();
    expect(document.querySelectorAll('.p-dialog.wt-palette').length).toBe(1);
    expect(document.querySelectorAll('.p-dialog-mask').length).toBe(1);

    document.querySelector<HTMLButtonElement>('.p-dialog.wt-palette .wt-sheet__close')?.click();
    await vi.waitFor(() => expect(document.querySelectorAll('.p-dialog').length).toBe(0));
  });

  it('tasta ? deschide scurtăturile; X și Esc le închid cu null', async () => {
    installDomShims();
    await setup([]);
    const dialogs: DialogService = TestBed.inject(DialogService);
    const open = vi.spyOn(dialogs, 'open');

    keydown({ key: '?' });
    await vi.waitFor(() =>
      expect(document.querySelectorAll('.p-dialog.wt-sheet--cheatsheet').length).toBe(1),
    );
    const first = open.mock.results[0]?.value as Promise<unknown>;
    expect(first).toBeInstanceOf(Promise);

    document
      .querySelector<HTMLButtonElement>('.p-dialog.wt-sheet--cheatsheet .wt-sheet__close')
      ?.click();
    await expect(first).resolves.toBeNull();
    await vi.waitFor(() => expect(document.querySelectorAll('.p-dialog').length).toBe(0));

    keydown({ key: '?' });
    await vi.waitFor(() =>
      expect(document.querySelectorAll('.p-dialog.wt-sheet--cheatsheet').length).toBe(1),
    );

    keydown({ key: 'Escape' });
    await vi.waitFor(() => expect(document.querySelectorAll('.p-dialog').length).toBe(0));
    await expect(open.mock.results[1]?.value).resolves.toBeNull();
  });
});
