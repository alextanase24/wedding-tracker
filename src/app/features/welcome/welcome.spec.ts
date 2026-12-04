import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { providePrimeNG } from 'primeng/config';
import { MessageService } from 'primeng/api';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';

import { Welcome } from './welcome';
import { cleanupDialogs } from '../../shared/dialog/testing/dialog-test-cleanup';
import { RO } from '../../core/i18n/ro';
import { EventContextService } from '../../core/services/event-context.service';
import { ApiService } from '../../core/api.service';
import { Event } from '../../core/models';
import { WEDDING_PRESET, THEME_OPTIONS } from '../../core/theme/theme.config';

/** Construiește un eveniment de test. */
function event(id: number, name: string, date: string | null, location: string | null): Event {
  return { id, name, date, location, isEstimated: false };
}

describe('Welcome', () => {
  /** Mock-ul API-ului, referențiat și de `EventContextService`. */
  let api: {
    eventsList: ReturnType<typeof vi.fn>;
    eventsCreate: ReturnType<typeof vi.fn>;
    settingsGet: ReturnType<typeof vi.fn>;
    settingsSet: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    localStorage.clear();
    api = {
      eventsList: vi.fn().mockResolvedValue([]),
      eventsCreate: vi.fn(),
      settingsGet: vi.fn().mockResolvedValue(null),
      settingsSet: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        MessageService,
        PrimeDialogService,
        { provide: ApiService, useValue: api },
      ],
    });
  });

  afterEach(async () => {
    await cleanupDialogs();
  });

  /** Scrie într-un câmp din foaia deschisă, ca un utilizator real. */
  function typeInto(selector: string, value: string): void {
    const input: HTMLInputElement | null = document.querySelector<HTMLInputElement>(selector);
    expect(input).not.toBeNull();
    if (!input) {
      return;
    }
    input.value = value;
    input.dispatchEvent(new globalThis.Event('input', { bubbles: true }));
  }

  /** Butonul din subsolul foii deschise, după textul afișat. */
  function sheetButton(text: string): HTMLButtonElement | null {
    const buttons: HTMLButtonElement[] = [
      ...document.querySelectorAll<HTMLButtonElement>('.wt-sheet__actions .wt-button'),
    ];
    const root: HTMLElement | null = document.querySelector('.p-dialog.wt-sheet');
    return (
      buttons
        .filter((button: HTMLButtonElement) => root?.contains(button) === true)
        .find((button: HTMLButtonElement) => (button.textContent ?? '').includes(text)) ?? null
    );
  }

  it('randează titlul și explicația', () => {
    const fixture = TestBed.createComponent(Welcome);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('.wt-welcome__title')?.textContent).toContain('Bine ai venit');
    expect(element.querySelector('.wt-welcome__lead')?.textContent).toBeTruthy();
  });

  it('afișează un card pe eveniment, cu dată formatată și locație', async () => {
    const fixture = TestBed.createComponent(Welcome);
    const context: EventContextService = TestBed.inject(EventContextService);
    api.eventsList.mockResolvedValue([
      event(1, 'Cununie', '2026-07-12', 'Grădina Ioana'),
      event(2, 'Botez', null, null),
    ]);
    await context.load();
    fixture.detectChanges();

    const cards = fixture.nativeElement.querySelectorAll('.wt-welcome__card');
    expect(cards.length).toBe(2);
    const first: HTMLElement = cards[0];
    expect(first.textContent).toContain('Cununie');
    expect(first.textContent).toContain('12.07.2026'); // dată formatată numeric
    expect(first.textContent).toContain('Grădina Ioana');
    expect(cards[1].querySelectorAll('.wt-welcome__card-meta').length).toBe(0);
  });

  it('selectează evenimentul la apăsarea cardului', async () => {
    const fixture = TestBed.createComponent(Welcome);
    const context: EventContextService = TestBed.inject(EventContextService);
    api.eventsList.mockResolvedValue([event(1, 'Cununie', '2026-07-12', null)]);
    await context.load();
    fixture.detectChanges();

    const card: HTMLButtonElement = fixture.nativeElement.querySelector('.wt-welcome__card');
    card.click();
    fixture.detectChanges();
    expect(context.selectedId()).toBe(1);
    expect(context.hasSelection()).toBe(true);
  });

  it('afișează numele lungi întregi în carduri, fără tăiere', async () => {
    const fixture = TestBed.createComponent(Welcome);
    const context: EventContextService = TestBed.inject(EventContextService);
    const longName = 'Cununia familiei Popescu-Ionescu de la Conacul Boșotenu, jud. Argeș';
    api.eventsList.mockResolvedValue([event(1, longName, null, null)]);
    await context.load();
    fixture.detectChanges();

    const name: HTMLElement | null =
      fixture.nativeElement.querySelector('.wt-welcome__card-name');
    expect(name?.textContent).toBe(longName);
  });

  it('starea goală deschide foaia de creare fără navigare', async () => {
    const fixture = TestBed.createComponent(Welcome);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('.wt-welcome__empty')).toBeTruthy();
    const cta: HTMLButtonElement | null = element.querySelector('.wt-welcome__empty .wt-button');
    expect(cta?.tagName).toBe('BUTTON');
    expect(element.querySelector('.wt-welcome__empty a')).toBeNull();
    expect(cta?.textContent).toContain('Creează un eveniment');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    cta?.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.querySelector('.wt-sheet')).toBeTruthy();
    });

    const title: HTMLElement | null = document.querySelector<HTMLElement>('.wt-sheet__title');
    expect(title?.textContent?.trim()).toBe(RO.events.createTitle);
    expect(document.querySelector('#wt-e-name')).not.toBeNull();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('crearea din foaie selectează evenimentul nou creat', async () => {
    api.eventsCreate.mockResolvedValue(event(5, 'Nuntă', null, null));
    api.eventsList.mockResolvedValue([event(5, 'Nuntă', null, null)]);
    const fixture = TestBed.createComponent(Welcome);
    const context: EventContextService = TestBed.inject(EventContextService);
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('.wt-welcome__empty .wt-button') as HTMLButtonElement)
      .click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.querySelector('.wt-sheet')).toBeTruthy();
    });
    typeInto('#wt-e-name', 'Nuntă');
    fixture.detectChanges();
    sheetButton(RO.dialog.save)?.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(context.selectedId()).toBe(5);
    });
    await vi.waitFor(() => {
      expect(document.querySelector('.wt-sheet')).toBeNull();
    });

    expect(api.eventsCreate).toHaveBeenCalledTimes(1);
  });

  it('butonul „Eveniment nou” din grilă deschide foaia de creare', async () => {
    const fixture = TestBed.createComponent(Welcome);
    const context: EventContextService = TestBed.inject(EventContextService);
    api.eventsList.mockResolvedValue([event(1, 'Cununie', '2026-07-12', null)]);
    await context.load();
    fixture.detectChanges();

    const button: HTMLButtonElement | null = fixture.nativeElement.querySelector(
      '.wt-welcome__grid-head .wt-button',
    );
    expect(button?.tagName).toBe('BUTTON');
    button?.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.querySelector('.wt-sheet')).toBeTruthy();
    });

    const title: HTMLElement | null = document.querySelector<HTMLElement>('.wt-sheet__title');
    expect(title?.textContent?.trim()).toBe(RO.events.createTitle);
  });
});