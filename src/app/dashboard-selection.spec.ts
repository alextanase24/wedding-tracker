import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { providePrimeNG } from 'primeng/config';
import { MessageService } from 'primeng/api';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';import type { InvokeArgs } from '@tauri-apps/api/core';

import { App } from './app';
import { routes } from './app.routes';
import { EventContextService } from './core/services/event-context.service';
import type { Event, Guest } from './core/models';
import { THEME_OPTIONS, WEDDING_PRESET } from './core/theme/theme.config';
import { cleanupDialogs } from './shared/dialog/testing/dialog-test-cleanup';

/** Construiește un eveniment de test cu dată viitoare. */
function event(id: number, name: string): Event {
  return { id, name, date: '2099-07-12', location: 'Grădina Ioana', isEstimated: true };
}

/** Setările persistate, servite de dublura IPC și modificate de `settings_set`. */
let settings: Map<string, string>;
/** Evenimentele servite de dublura IPC. */
let mockedEvents: Event[];
/** Invitații serviți de dublura IPC pentru `guests_list`. */
let mockedGuests: Guest[];
/** Câte apeluri `guests_list` au fost făcute. */
let guestsListCalls: number;

/** Cazul din matricea de stare. */
interface SelectionCase {
  readonly label: string;
  readonly events: Event[];
  readonly persisted: string | null;
  readonly cleanExit: string | null;
  readonly expectedSelection: number | null;
}

/** Construiește matricea evenimente × selecție persistată × ieșire curată. */
function buildCases(): SelectionCase[] {
  const sets: Array<{ label: string; events: Event[] }> = [
    { label: '0 evenimente', events: [] },
    { label: '1 eveniment', events: [event(1, 'Cununie')] },
    { label: '2 evenimente', events: [event(1, 'Cununie'), event(2, 'Nuntă')] },
  ];
  const exits: Array<{ label: string; value: string | null }> = [
    { label: 'clean_exit=true', value: 'true' },
    { label: 'clean_exit=false', value: 'false' },
    { label: 'clean_exit lipsă', value: null },
  ];
  const cases: SelectionCase[] = [];
  for (const set of sets) {
    const validId: number | null = set.events[0]?.id ?? null;
    for (const persistedKind of ['fără selecție', 'selecție validă', 'selecție expirată']) {
      if (persistedKind === 'selecție validă' && validId === null) {
        continue;
      }
      for (const exit of exits) {
        const persisted: string | null =
          persistedKind === 'fără selecție'
            ? null
            : persistedKind === 'selecție validă'
              ? String(validId)
              : '99';
        const expectedSelection: number | null =
          persistedKind === 'selecție validă' && exit.value !== 'true' ? validId : null;
        cases.push({
          label: `${set.label} × ${persistedKind} × ${exit.label}`,
          events: set.events,
          persisted,
          cleanExit: exit.value,
          expectedSelection,
        });
      }
    }
  }
  return cases;
}

describe('App: selectarea evenimentului din Panou', () => {
  beforeEach(() => {
    localStorage.clear();
    settings = new Map<string, string>();
    mockedEvents = [];
    mockedGuests = [];
    guestsListCalls = 0;
    mockIPC((cmd: string, args?: InvokeArgs): unknown => {
      if (cmd === 'events_list') {
        return mockedEvents;
      }
      if (cmd === 'guests_list') {
        guestsListCalls += 1;
        return mockedGuests;
      }
      if (cmd === 'expenses_totals') {
        return { estimated: 0, actual: 0, paid: 0, remaining: 0 };
      }
      if (cmd === 'tasks_summary') {
        return { open: 0, overdue: 0, done: 0, dueNext7Days: 0, upcoming: [] };
      }
      if (cmd === 'gifts_summary') {
        return { moneyTotal: 0, giftsCount: 0 };
      }
      if (cmd === 'expenses_list' || cmd === 'expense_payments_list') {
        return [];
      }
      if (cmd === 'nomenclature_list' || cmd === 'invitations_list_for_guest') {
        return [];
      }
      const input: Record<string, unknown> = (args ?? {}) as Record<string, unknown>;
      if (cmd === 'settings_get') {
        return settings.get(String(input['key'])) ?? null;
      }
      if (cmd === 'settings_set') {
        settings.set(String(input['key']), String(input['value']));
        return null;
      }
      return null;
    });
  });

  afterEach(async () => {
    await cleanupDialogs();
    clearMocks();
    document.documentElement.className = '';
  });

  /** Completează API-urile DOM lipsă în jsdom, cerute de overlay-urile PrimeNG. */
  function installDomShims(): void {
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
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value: (): void => undefined,
    });
  }

  /** Lasă microtask-urile în curs (încărcarea din constructor) să se termine. */
  async function flush(): Promise<void> {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }

  /** Creează aplicația pe ruta reală `/dashboard`, cu starea dată. */
  async function setup(
    events: Event[],
    persisted: string | null,
    cleanExit: string | null,
  ): Promise<{
    fixture: ComponentFixture<App>;
    context: EventContextService;
    router: Router;
  }> {
    installDomShims();
    mockedEvents = events;
    settings.clear();
    if (persisted !== null) {
      settings.set('last_event_id', persisted);
    }
    if (cleanExit !== null) {
      settings.set('clean_exit', cleanExit);
    }

    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        MessageService,
        PrimeDialogService,
      ],
    }).compileComponents();

    const fixture: ComponentFixture<App> = TestBed.createComponent(App);
    const context: EventContextService = TestBed.inject(EventContextService);
    const router: Router = TestBed.inject(Router);
    // Încărcarea din constructor e singura sursă a stării, ca în aplicația reală.
    await vi.waitFor(() => expect(settings.get('clean_exit')).toBe('false'));
    await router.navigateByUrl('/dashboard');
    await flush();
    fixture.detectChanges();
    return { fixture, context, router };
  }

  /** Etichetele modulelor din bara laterală. */
  function navLabels(fixture: ComponentFixture<App>): string[] {
    return Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('ul.wt-nav .wt-nav__label'),
    ).map((node: Element) => node.textContent?.trim() ?? '');
  }

  it.each(buildCases())(
    'starea: $label',
    async ({ events, persisted, cleanExit, expectedSelection }: SelectionCase) => {
      const { fixture, context, router } = await setup(events, persisted, cleanExit);
      const element: HTMLElement = fixture.nativeElement;

      // Ruta reală rămâne activă (nu URL-ul gol care masca bug-ul).
      expect(router.url).toBe('/dashboard');
      expect(context.selectedId()).toBe(expectedSelection);

      if (expectedSelection === null) {
        expect(navLabels(fixture)).toEqual(['Panou', 'Evenimente']);
        expect(element.querySelector('.wt-module')).toBeNull();
        expect(element.querySelector('wt-welcome')).toBeTruthy();
        if (events.length === 0) {
          expect(element.querySelector('.wt-welcome__empty')).toBeTruthy();
          expect(
            element.querySelector('.wt-welcome__empty .wt-button')?.textContent,
          ).toContain('Creează un eveniment');
        } else {
          const cards: NodeListOf<HTMLElement> = element.querySelectorAll('.wt-welcome__card');
          expect(cards.length).toBe(events.length);
          expect(cards[0].textContent).toContain(events[0].name);
          expect(cards[0].textContent).toContain('~'); // dată estimată
          expect(cards[0].textContent).toMatch(/Au mai rămas \d+ zile/);
        }
      } else {
        expect(navLabels(fixture).length).toBe(11);
        expect(element.querySelector('wt-welcome')).toBeNull();
        expect(element.querySelector('.wt-module')).toBeTruthy();
      }
    },
  );

  it('panoul cu eveniment selectat arată patru carduri, un singur apel guests_list și acțiunile rapide', async () => {
    const { fixture } = await setup([event(1, 'Cununie')], '1', 'false');
    const element: HTMLElement = fixture.nativeElement;

    await vi.waitFor(() => expect(element.querySelectorAll('.wt-dashboard__fact').length).toBe(4));

    const facts: NodeListOf<HTMLElement> = element.querySelectorAll('.wt-dashboard__fact');
    expect(facts.length).toBe(4);
    expect(element.querySelector('.wt-dashboard__facts')?.textContent).not.toContain('Confirmați');
    expect(guestsListCalls).toBe(1);

    const title: string = element.querySelector('.wt-dashboard__links-title')?.textContent?.trim() ?? '';
    expect(title).toBe('Acțiuni rapide');
    const links: HTMLElement[] = Array.from(
      element.querySelectorAll<HTMLElement>('.wt-dashboard__links a'),
    );
    expect(links.length).toBe(3);
    expect(links.map((link: HTMLElement) => link.getAttribute('href'))).toEqual([
      '/guests',
      '/invitations',
      '/events',
    ]);
    // Fără eveniment selectat rămâne selectorul din bun venit.
    expect(element.querySelector('wt-welcome')).toBeNull();
  });

  it('selectarea cardului din Panou dezvăluie imediat modulele (bug-ul raportat)', async () => {
    const { fixture, context, router } = await setup([event(1, 'Cununie')], null, 'true');

    const card: HTMLButtonElement = (fixture.nativeElement as HTMLElement).querySelector(
      '.wt-welcome__card',
    ) as HTMLButtonElement;
    expect(card).toBeTruthy();
    card.click();
    await flush();
    fixture.detectChanges();

    expect(context.selectedId()).toBe(1);
    expect(navLabels(fixture).length).toBe(11);
    expect((fixture.nativeElement as HTMLElement).querySelector('.wt-module')).toBeTruthy();
    expect(router.url).toBe('/dashboard');
  });
});
