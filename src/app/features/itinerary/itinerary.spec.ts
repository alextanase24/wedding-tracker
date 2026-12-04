import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { providePrimeNG } from 'primeng/config';
import { MessageService } from 'primeng/api';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';

import { ApiService } from '../../core/api.service';
import { EventContextService } from '../../core/services/event-context.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { Event, ItineraryItem } from '../../core/models';
import { ItineraryStore } from '../../core/itinerary.store';
import { WEDDING_PRESET, THEME_OPTIONS } from '../../core/theme/theme.config';
import { EventSelect } from '../../shared/ui/event-select/event-select';
import type { DragReorderEvent } from '../../shared/ui/drag-reorder/drag-reorder';
import { Itinerary } from './itinerary';
import { PrimeNG } from 'primeng/config';

/** Starea contextului de eveniment pentru fixture. */
type ContextMode = 'gol' | 'faraSelectie' | 'selectat';

beforeEach(() => {
  mockIPC((): unknown[] => []);
});

afterEach(() => {
  clearMocks();
});

/** Un eveniment minimal pentru test. */
function eventData(id: number, name: string): Event {
  return { id, name, date: '2026-07-12', location: null, isEstimated: false };
}

/** Un punct din program minimal pentru test. */
function itemData(patch: Partial<ItineraryItem>): ItineraryItem {
  return {
    id: 1,
    eventId: 1,
    title: 'Cununie',
    startTime: '10:00',
    dayDate: null,
    location: null,
    responsible: null,
    notes: null,
    sortOrder: 1,
    deletedAt: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    ...patch,
  };
}

/** Mock-ul ApiService cu punctele date și reordonarea rezolvată. */
function apiMock(items: readonly ItineraryItem[]): Partial<ApiService> {
  return {
    eventsList: vi.fn().mockResolvedValue([eventData(1, 'Nuntă')]),
    settingsGet: vi.fn().mockResolvedValue(null),
    settingsSet: vi.fn().mockResolvedValue(undefined),
    itineraryList: vi.fn().mockResolvedValue([...items]),
    itineraryReorder: vi
      .fn()
      .mockImplementation(
        (_eventId: number, orderedIds: number[]) =>
          orderedIds.map(
            (id: number) => items.find((entry: ItineraryItem) => entry.id === id) as ItineraryItem,
          ) as ItineraryItem[],
      ),
  };
}

/** Configurează TestBed-ul paginii și întoarce fixture-ul stabilizat. */
async function setup(
  items: readonly ItineraryItem[],
  mode: ContextMode,
): Promise<ComponentFixture<Itinerary>> {
  await TestBed.configureTestingModule({
    imports: [Itinerary],
    providers: [
      provideRouter([]),
      providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
      PrimeDialogService,
      MessageService,
      { provide: ApiService, useValue: apiMock(items) },
    ],
  }).compileComponents();

  const fixture: ComponentFixture<Itinerary> = TestBed.createComponent(Itinerary);
  if (mode !== 'gol') {
    const context: EventContextService = TestBed.inject(EventContextService);
    await context.load();
    if (mode === 'selectat') {
      context.select(1);
    }
  }
  await fixture.whenStable();
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

describe('Itinerary - stare fără eveniment', () => {
  it('cere alegerea unui eveniment, fără opțiunea „Toate” în selector', async () => {
    const fixture: ComponentFixture<Itinerary> = await setup([], 'faraSelectie');

    expect(fixture.nativeElement.querySelector('.wt-itinerary__pick')).not.toBeNull();
    const directive = fixture.debugElement.query(By.directive(EventSelect));
    expect(directive).not.toBeNull();
    const select = directive.injector.get(EventSelect) as unknown as {
      options: () => readonly { value: number | null; label: string }[];
    };
    const labels: readonly string[] = select.options().map((option) => option.label);
    expect(labels).toEqual(['Nuntă · 12.07.2026']);
    expect(labels).not.toContain('Toate evenimentele');
  });
});

describe('Itinerary - calendar și zile', () => {
  it('randează calendarul inline și antetul zilei implicite', async () => {
    const fixture: ComponentFixture<Itinerary> = await setup(
      [itemData({ id: 1, dayDate: '2026-07-12' })],
      'selectat',
    );

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.wt-itinerary__calendar .p-datepicker-panel-inline')).not.toBeNull();
    const head: HTMLElement = el.querySelector('.wt-itinerary__day-head') as HTMLElement;
    expect(head.textContent).toContain('12 iulie 2026');
    expect(head.textContent).toContain('1 punct');
  });

  it('marchează zilele cu puncte cu numărătoarea lor', async () => {
    const fixture: ComponentFixture<Itinerary> = await setup(
      [
        itemData({ id: 1, dayDate: '2026-07-12' }),
        itemData({ id: 2, title: 'Cină', startTime: '19:00', dayDate: '2026-07-12' }),
      ],
      'selectat',
    );

    const badges: Element[] = Array.from(
      fixture.nativeElement.querySelectorAll('.wt-itinerary__cal-count'),
    );
    expect(badges.map((badge: Element) => badge.textContent?.trim())).toEqual(['2']);
  });

  it('afișează doar punctele zilei alese și restul în secțiunea „Fără zi”', async () => {
    const fixture: ComponentFixture<Itinerary> = await setup(
      [
        itemData({ id: 1, dayDate: '2026-07-12' }),
        itemData({ id: 2, title: 'Probiere', startTime: '12:00', dayDate: '2026-07-11' }),
        itemData({ id: 3, title: 'Restanțe', startTime: '23:00' }),
      ],
      'selectat',
    );

    const el: HTMLElement = fixture.nativeElement;
    // Ziua implicită este data evenimentului (12 iulie), deci rândul 1 e vizibil.
    expect(el.querySelectorAll('[data-item-id="1"]').length).toBe(1);
    expect(el.querySelectorAll('[data-item-id="2"]').length).toBe(0);
    const toggle: HTMLElement = el.querySelector(
      '.wt-itinerary__undated-toggle',
    ) as HTMLElement;
    expect(toggle.textContent).toContain('Fără zi');
    expect(toggle.textContent).toContain('1');
    expect(el.querySelector('[data-item-id="3"]')).toBeNull();
  });

  it('ziua fără puncte arată starea calmă, cu apel de creare', async () => {
    const fixture: ComponentFixture<Itinerary> = await setup(
      [itemData({ id: 1, dayDate: '2026-07-11' })],
      'selectat',
    );

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.wt-itinerary__empty--day')).not.toBeNull();
    expect(el.querySelector('.wt-itinerary__empty--day .pi-plus')).not.toBeNull();
  });

  it('păstrează calendarul vizibil când programul e gol, cu starea zilei', async () => {
    const fixture: ComponentFixture<Itinerary> = await setup([], 'selectat');

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.wt-itinerary__calendar .p-datepicker-panel-inline')).not.toBeNull();
    expect(el.querySelector('.wt-itinerary__empty--day')).not.toBeNull();
    expect(el.querySelector('.wt-itinerary__undated')).toBeNull();
  });

  it('calendarul nu are chenar intern și nu derulează în panoul lui', async () => {
    const fixture: ComponentFixture<Itinerary> = await setup(
      [itemData({ id: 1, dayDate: '2026-07-12' })],
      'selectat',
    );

    const el: HTMLElement = fixture.nativeElement;
    const wrap: HTMLElement = el.querySelector('.wt-itinerary__calendar') as HTMLElement;
    expect(wrap).not.toBeNull();
    const wrapStyle: CSSStyleDeclaration = getComputedStyle(wrap);
    expect(wrapStyle.borderTopWidth).toBe('0px');
    expect(wrapStyle.overflowX).toBe('visible');

    const panel: HTMLElement = el.querySelector('.wt-itinerary__calendar-panel') as HTMLElement;
    expect(panel).not.toBeNull();
    const panelStyle: CSSStyleDeclaration = getComputedStyle(panel);
    expect(panelStyle.borderTopWidth).toBe('0px');
    expect(panelStyle.overflowX).toBe('visible');
  });

  it('traducerea calendarului și antetul zilei urmăresc limba activă', async () => {
    const fixture: ComponentFixture<Itinerary> = await setup(
      [itemData({ id: 1, dayDate: '2026-07-12' })],
      'selectat',
    );
    const i18n: I18nService = TestBed.inject(I18nService);
    const primeng: PrimeNG = TestBed.inject(PrimeNG);

    const head: HTMLElement = fixture.nativeElement.querySelector(
      '.wt-itinerary__day-title',
    ) as HTMLElement;
    expect(head.textContent).toContain('12 iulie 2026');
    expect(primeng.getTranslation('monthNames')[6]).toBe('iulie');

    i18n.setLang('en');
    await fixture.whenStable();
    fixture.detectChanges();

    const headEn: HTMLElement = fixture.nativeElement.querySelector(
      '.wt-itinerary__day-title',
    ) as HTMLElement;
    expect(headEn.textContent).toContain('12 July 2026');
    expect(primeng.getTranslation('monthNames')[6]).toBe('July');

    i18n.setLang('ro');
  });

  it('arată „Vi” pentru vineri în antetul calendarului, iar „Fr” în engleză', async () => {
    const fixture: ComponentFixture<Itinerary> = await setup([], 'selectat');
    const i18n: I18nService = TestBed.inject(I18nService);
    const primeng: PrimeNG = TestBed.inject(PrimeNG);
    const headers = (): string[] =>
      Array.from(
        fixture.nativeElement.querySelectorAll('.wt-itinerary__calendar .p-datepicker-weekday'),
      ).map((cell) => ((cell as Element).textContent ?? '').trim());

    expect(primeng.getTranslation('dayNamesMin')[5]).toBe('Vi');
    expect(headers()).toContain('Vi');
    expect(headers()).not.toContain('Vâ');

    i18n.setLang('en');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(primeng.getTranslation('dayNamesMin')[5]).toBe('Fr');
    expect(headers()).toContain('Fr');

    i18n.setLang('ro');
  });

  it('alegerea unei zile din calendar schimbă lista afișată', async () => {
    const fixture: ComponentFixture<Itinerary> = await setup(
      [
        itemData({ id: 1, dayDate: '2026-07-12' }),
        itemData({ id: 2, title: 'Probiere', startTime: '12:00', dayDate: '2026-07-11' }),
      ],
      'selectat',
    );

    const picker: HTMLElement = fixture.nativeElement.querySelector(
      '.wt-itinerary__calendar .p-datepicker-panel-inline',
    ) as HTMLElement;
    expect(picker).not.toBeNull();

    // Selectarea prin componentă: ziua 11 iulie 2026.
    const page: Itinerary = fixture.componentInstance as unknown as Itinerary;
    (page as unknown as { onPickDay: (value: Date | null) => void }).onPickDay(
      new Date(2026, 6, 11),
    );
    await fixture.whenStable();
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-item-id="2"]')).not.toBeNull();
    expect(el.querySelector('[data-item-id="1"]')).toBeNull();
  });
});

describe('Itinerary - cronologie', () => {
  it('arată marcajul „Ora nu respectă ordinea” cu iconiță și text', async () => {
    const fixture: ComponentFixture<Itinerary> = await setup(
      [
        itemData({ id: 1, startTime: '10:00' }),
        itemData({ id: 2, title: 'Cină', startTime: '09:00' }),
      ],
      'selectat',
    );

    const hint = fixture.nativeElement.querySelector('.wt-itinerary__hint') as HTMLElement;
    expect(hint).toBeTruthy();
    expect(hint.textContent).toContain('Ora nu respectă ordinea');
    expect(hint.querySelector('.pi-exclamation-triangle')).not.toBeNull();
  });

  it('nu mai afișează butoanele de mutare, doar mânerul de glisare', async () => {
    const fixture: ComponentFixture<Itinerary> = await setup(
      [
        itemData({ id: 1, startTime: '10:00' }),
        itemData({ id: 2, title: 'Cină', startTime: '11:00' }),
        itemData({ id: 3, title: 'Dans', startTime: '23:00' }),
      ],
      'selectat',
    );

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[aria-label="Mută mai sus"]')).toBeNull();
    expect(el.querySelector('[aria-label="Mută mai jos"]')).toBeNull();
    expect(el.querySelectorAll('.wt-itinerary__drag').length).toBe(3);
    expect(el.querySelectorAll('.wt-itinerary__card').length).toBe(3);

    const firstCard: HTMLElement = el.querySelector('.wt-itinerary__card') as HTMLElement;
    const handle: HTMLElement = firstCard.querySelector('.wt-itinerary__drag') as HTMLElement;
    const menu: HTMLElement = firstCard.querySelector(
      '.wt-itinerary__controls .wt-iconbtn',
    ) as HTMLElement;
    expect(handle.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('mută punctul prin Alt+Săgeată și anunță poziția nouă', async () => {
    const fixture: ComponentFixture<Itinerary> = await setup(
      [
        itemData({ id: 1, startTime: '10:00' }),
        itemData({ id: 2, title: 'Cină', startTime: '11:00' }),
      ],
      'selectat',
    );
    const store: ItineraryStore = TestBed.inject(ItineraryStore);
    const cards: HTMLElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.wt-itinerary__card'),
    );

    cards[1].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }),
    );
    await fixture.whenStable();
    fixture.detectChanges();

    expect(store.items().map((entry: ItineraryItem) => entry.id)).toEqual([2, 1]);
    const live: HTMLElement = fixture.nativeElement.querySelector('.wt-itinerary__sr');
    expect(live.textContent).toContain('Mutat pe poziția 1 din 2');
    const orderedCards: Element[] = Array.from(
      fixture.nativeElement.querySelectorAll('[data-item-id]'),
    );
    const orderedInDom: string[] = orderedCards.map(
      (card: Element) => card.getAttribute('data-item-id') as string,
    );
    expect(orderedInDom).toEqual(['2', '1']);
  });

  it('randează cronologia prin PrimeNG Timeline, cu punctele pe evenimentele ei', async () => {
    const fixture: ComponentFixture<Itinerary> = await setup(
      [
        itemData({ id: 1, startTime: '10:00' }),
        itemData({ id: 2, title: 'Cină', startTime: '11:00' }),
        itemData({ id: 3, title: 'Dans', startTime: '23:00' }),
      ],
      'selectat',
    );

    const el: HTMLElement = fixture.nativeElement;
    const timeline: HTMLElement = el.querySelector('.wt-itinerary__timeline') as HTMLElement;
    expect(timeline).not.toBeNull();
    expect(timeline.classList.contains('p-timeline')).toBe(true);
    expect(el.querySelectorAll('.p-timeline-event').length).toBe(3);
    const cardsInDom: Element[] = Array.from(el.querySelectorAll('[data-item-id]'));
    const ids: string[] = cardsInDom.map(
      (card: Element) => card.getAttribute('data-item-id') as string,
    );
    expect(ids).toEqual(['1', '2', '3']);
    expect(el.querySelectorAll('.p-timeline-event-opposite .wt-itinerary__time').length).toBe(3);
  });

  it('deschide meniul contextual al rândului din cronologie', async () => {
    const fixture: ComponentFixture<Itinerary> = await setup(
      [itemData({ id: 1, startTime: '10:00' })],
      'selectat',
    );

    const button: HTMLElement = fixture.nativeElement.querySelector(
      '.wt-itinerary__controls .wt-iconbtn',
    ) as HTMLElement;
    button.click();
    await fixture.whenStable();
    fixture.detectChanges();

    const labels: string[] = Array.from(document.querySelectorAll('.p-menu-item-label')).map(
      (entry: Element) => (entry.textContent ?? '').trim(),
    );
    expect(labels).toEqual(['Editează', 'Șterge']);
  });

  it('reinserază submulțimea zilei la pozițiile ei la reordonare', async () => {
    const items: ItineraryItem[] = [
      itemData({ id: 1, dayDate: '2026-07-12' }),
      itemData({ id: 2, title: 'Zi alta', dayDate: '2026-07-11' }),
      itemData({ id: 3, title: 'Cină', dayDate: '2026-07-12' }),
      itemData({ id: 4, title: 'Restanțe' }),
    ];
    const fixture: ComponentFixture<Itinerary> = await setup(items, 'selectat');
    const api: { itineraryReorder: ReturnType<typeof vi.fn> } = TestBed.inject(
      ApiService,
    ) as unknown as { itineraryReorder: ReturnType<typeof vi.fn> };
    const page: Itinerary = fixture.componentInstance as unknown as Itinerary;

    await (page as unknown as { onItemMoved: (event: DragReorderEvent) => Promise<void> }).onItemMoved(
      { id: 3, fromIndex: 1, toIndex: 0, orderedIds: [3, 1] },
    );

    // Pozițiile submulțimii {1,3} din [1,2,3,4] sunt [0,2]; noua ordine [3,1] le înlocuiește.
    expect(api.itineraryReorder).toHaveBeenLastCalledWith(1, [3, 2, 1, 4]);
  });
});
