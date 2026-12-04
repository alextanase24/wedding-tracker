import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { providePrimeNG } from 'primeng/config';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';

import { EventBanner } from './event-banner';
import { cleanupDialogs } from '../../dialog/testing/dialog-test-cleanup';
import { EventContextService } from '../../../core/services/event-context.service';
import { ApiService } from '../../../core/api.service';
import { Event } from '../../../core/models';
import { WEDDING_PRESET, THEME_OPTIONS } from '../../../core/theme/theme.config';

/** Construiește un eveniment de test. */
function event(id: number, name: string, date: string | null): Event {
  return { id, name, date, location: null, isEstimated: false };
}

describe('EventBanner', () => {
  /** Mock-ul API-ului, referențiat și de `EventContextService`. */
  let api: {
    eventsList: ReturnType<typeof vi.fn>;
    settingsGet: ReturnType<typeof vi.fn>;
    settingsSet: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    localStorage.clear();
    api = {
      eventsList: vi.fn().mockResolvedValue([]),
      settingsGet: vi.fn().mockResolvedValue(null),
      settingsSet: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        PrimeDialogService,
        { provide: ApiService, useValue: api },
      ],
    });
  });

  afterEach(async () => {
    await cleanupDialogs();
  });

  it('nu randează nimic fără eveniment selectat', async () => {
    const context: EventContextService = TestBed.inject(EventContextService);
    api.eventsList.mockResolvedValue([event(1, 'Cununie', '2026-07-12')]);
    await context.load();

    const fixture = TestBed.createComponent(EventBanner);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.wt-banner')).toBeNull();
  });

  it('randează numele și data evenimentului selectat', async () => {
    const context: EventContextService = TestBed.inject(EventContextService);
    api.eventsList.mockResolvedValue([event(1, 'Cununie', '2026-07-12')]);
    await context.load();
    context.select(1);

    const fixture = TestBed.createComponent(EventBanner);
    fixture.detectChanges();
    const banner: HTMLElement | null = fixture.nativeElement.querySelector('.wt-banner');
    expect(banner?.textContent).toContain('Cununie');
    expect(banner?.textContent).toContain('12.07.2026');
  });

  it('deschide foaia de comutare în dialog, cu titlu și fără subsol de salvare', async () => {
    const context: EventContextService = TestBed.inject(EventContextService);
    api.eventsList.mockResolvedValue([event(1, 'Cununie', null), event(2, 'Nuntă', null)]);
    await context.load();
    context.select(1);

    const fixture = TestBed.createComponent(EventBanner);
    fixture.detectChanges();
    const button: HTMLButtonElement | null =
      fixture.nativeElement.querySelector('.wt-banner__change');
    button?.click();

    const sheet: HTMLElement = await vi.waitFor(() => {
      const root: HTMLElement | null = document.querySelector<HTMLElement>('.p-dialog');
      expect(root).not.toBeNull();
      expect(root?.querySelector('wt-event-select')).not.toBeNull();
      return root as HTMLElement;
    });

    expect(sheet.querySelector('.p-dialog-title')?.textContent).toContain(
      'Schimbă evenimentul',
    );
    expect(sheet.querySelector('.wt-sheet__actions')).toBeNull();
    expect(fixture.nativeElement.querySelector('p-dialog')).toBeNull();
  });

  it('poartă numele complet al evenimentului în atributul `title`, chiar la nume lungi', async () => {
    const context: EventContextService = TestBed.inject(EventContextService);
    const longName = 'Cununia familiei Popescu-Ionescu de la Conacul Boșotenu, jud. Argeș';
    api.eventsList.mockResolvedValue([event(1, longName, '2026-07-12')]);
    await context.load();
    context.select(1);

    const fixture = TestBed.createComponent(EventBanner);
    fixture.detectChanges();
    const name: HTMLElement | null = fixture.nativeElement.querySelector('.wt-banner__name');
    expect(name?.textContent).toContain(longName);
    expect(name?.getAttribute('title')).toContain(longName);
  });
});
