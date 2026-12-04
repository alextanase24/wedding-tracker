import { ApplicationRef, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';

import { ApiService } from '../../../core/api.service';
import { EventContextService } from '../../../core/services/event-context.service';
import { RO } from '../../../core/i18n/ro';
import type { Event, ItineraryItem } from '../../../core/models';
import { THEME_OPTIONS, WEDDING_PRESET } from '../../../core/theme/theme.config';
import { DialogService } from '../../../shared/dialog/dialog.service';
import { cleanupDialogs } from '../../../shared/dialog/testing/dialog-test-cleanup';
import { ItineraryDialog, ItineraryFormValue } from './itinerary-dialog';

beforeEach(() => {
  mockIPC((): unknown[] => []);
});

afterEach(() => {
  clearMocks();
});

/** Gazda testului: montează confirmul de modificări nesalvate. */
@Component({
  selector: 'app-itinerary-dialog-test-host',
  template: '',
})
class TestHost {}

function apiMock(): Partial<ApiService> {
  return {
    eventsList: vi.fn().mockResolvedValue([event(1)]),
    settingsGet: vi.fn().mockResolvedValue(null),
    settingsSet: vi.fn().mockResolvedValue(undefined),
    itineraryCreate: vi.fn().mockResolvedValue(item(1)),
    itineraryUpdate: vi.fn().mockResolvedValue(item(1)),
    itineraryList: vi.fn().mockResolvedValue([]),
  };
}

/** Un eveniment minimal, selectat în context. */
function event(id: number): Event {
  return { id, name: 'Nuntă', date: null, location: null, isEstimated: false };
}

/** Un punct din program minimal. */
function item(id: number, overrides: Partial<ItineraryItem> = {}): ItineraryItem {
  return {
    id,
    eventId: 1,
    title: 'Cununie',
    startTime: null,
    dayDate: null,
    location: null,
    responsible: null,
    notes: null,
    sortOrder: 1,
    deletedAt: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    ...overrides,
  };
}

describe('ItineraryDialog - conținut montat prin DialogService', () => {
  let dialogs: DialogService;
  let context: EventContextService;
  let fixture: ComponentFixture<TestHost>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHost],
      providers: [
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        PrimeDialogService,
        MessageService,
        { provide: ApiService, useValue: apiMock() },
      ],
    }).compileComponents();
    dialogs = TestBed.inject(DialogService);
    context = TestBed.inject(EventContextService);
    await context.load();
    context.select(1);
    fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();
  });

  afterEach(async () => {
    await cleanupDialogs();
  });

  /** Scrie într-un câmp ca un utilizator real. */
  function type(selector: string, value: string): void {
    const input: HTMLInputElement | HTMLTextAreaElement | null =
      document.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector);
    expect(input).not.toBeNull();
    if (!input) {
      return;
    }
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /** Foia de punct, după câmpul de titlu. */
  function sheet(): HTMLElement | null {
    const roots: HTMLElement[] = [...document.querySelectorAll<HTMLElement>('.p-dialog')];
    return roots.find((root: HTMLElement) => root.querySelector('#wt-i-title') !== null) ?? null;
  }

  /** Deschide foaia de creare cu ziua implicită dată. */
  function openCreate(defaultDay: string | null): Promise<ItineraryFormValue | null> {
    return dialogs.open<ItineraryFormValue>(ItineraryDialog, {
      heading: RO.itinerary.createTitle,
      data: { item: null, defaultDay },
    });
  }

  /** Deschide foaia de editare pentru un punct. */
  function openEdit(edited: ItineraryItem): Promise<ItineraryFormValue | null> {
    return dialogs.open<ItineraryFormValue>(ItineraryDialog, {
      heading: RO.itinerary.editTitle,
      data: { item: edited },
    });
  }

  /** Salvează cu combinația standard a foii. */
  function save(): void {
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }),
    );
  }

  it('crearea cu ziua implicită trimite dayDate la store', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      itineraryCreate: ReturnType<typeof vi.fn>;
    };
    const result = openCreate('2026-06-12');
    await fixture.whenStable();

    expect(sheet()).not.toBeNull();
    expect(document.querySelector<HTMLInputElement>('#wt-i-day')?.value).toBe('12.06.2026');

    type('#wt-i-title', 'Cununia');
    save();

    await expect(result).resolves.toEqual(
      expect.objectContaining({ title: 'Cununia', dayDate: '2026-06-12' }),
    );
    expect(api.itineraryCreate).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Cununia', dayDate: '2026-06-12' }),
    );
  });

  it('editarea precompletează ziua și ora opțională rămâne goală', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      itineraryUpdate: ReturnType<typeof vi.fn>;
    };
    const result = openEdit(item(1, { dayDate: '2026-06-12', startTime: '10:00' }));
    await fixture.whenStable();

    expect(document.querySelector<HTMLInputElement>('#wt-i-day')?.value).toBe('12.06.2026');
    expect(document.querySelector<HTMLInputElement>('#wt-i-time')?.value).toBe('10:00');

    save();

    await expect(result).resolves.toEqual(expect.objectContaining({ id: 1 }));
    expect(api.itineraryUpdate).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ dayDate: '2026-06-12', startTime: '10:00' }),
    );
  });

  it('punctul creat fără zi primește dayDate null', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      itineraryCreate: ReturnType<typeof vi.fn>;
    };
    const result = openCreate(null);
    await fixture.whenStable();

    type('#wt-i-title', 'Restanțe');
    save();

    await expect(result).resolves.toEqual(expect.objectContaining({ dayDate: null }));
    expect(api.itineraryCreate).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Restanțe', dayDate: null, startTime: null }),
    );
  });

  it('golirea zilei din selector trimite null la actualizare', async () => {
    const api = TestBed.inject(ApiService) as unknown as {
      itineraryUpdate: ReturnType<typeof vi.fn>;
    };
    const result = openEdit(item(1, { dayDate: '2026-06-12' }));
    await fixture.whenStable();

    const sheetEl: HTMLElement | null = sheet();
    expect(sheetEl).not.toBeNull();
    const clear: Element | null = sheetEl?.querySelector(
      '.wt-field .p-datepicker-clear-icon',
    ) as Element | null;
    expect(clear).not.toBeNull();
    clear?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await fixture.whenStable();

    save();

    await expect(result).resolves.toEqual(expect.objectContaining({ dayDate: null }));
    expect(api.itineraryUpdate).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ dayDate: null }),
    );
  });
});
