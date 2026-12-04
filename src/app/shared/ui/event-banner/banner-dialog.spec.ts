import { ApplicationRef, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { providePrimeNG } from 'primeng/config';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';

import { ApiService } from '../../../core/api.service';
import { RO } from '../../../core/i18n/ro';
import { Event } from '../../../core/models';
import { EventContextService } from '../../../core/services/event-context.service';
import { UnsavedChangesService } from '../../../core/services/unsaved-changes.service';
import { THEME_OPTIONS, WEDDING_PRESET } from '../../../core/theme/theme.config';
import { DialogService } from '../../dialog/dialog.service';
import { cleanupDialogs } from '../../dialog/testing/dialog-test-cleanup';
import { BannerDialog, BannerDialogData } from './banner-dialog';

/** Gazda testului: nimic în pagină, dialogul se montează în `body`. */
@Component({ selector: 'app-banner-dialog-test-host', template: '' })
class TestHost {}

/** Construiește un eveniment de test. */
function event(id: number, name: string): Event {
  return { id, name, date: null, location: null, isEstimated: false };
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

/** Completează API-urile DOM lipsă în jsdom, cerute la deschiderea overlay-ului. */
function installDomShims(): void {
  installMatchMedia();
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    configurable: true,
    value: (): void => undefined,
  });
}

describe('BannerDialog - conținut montat prin DialogService', () => {
  let dialogs: DialogService;
  let context: EventContextService;
  let fixture: ComponentFixture<TestHost>;

  beforeEach(async () => {
    installDomShims();
    await TestBed.configureTestingModule({
      imports: [TestHost],
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        PrimeDialogService,
        {
          provide: ApiService,
          useValue: {
            eventsList: vi
              .fn()
              .mockResolvedValue([event(1, 'Cununie'), event(2, 'Nuntă')]),
            settingsGet: vi.fn().mockResolvedValue(null),
            settingsSet: vi.fn().mockResolvedValue(undefined),
          },
        },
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

  /** Trimite un eveniment de tastatură pe `document`. */
  function keydown(init: KeyboardEventInit): void {
    document.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }),
    );
  }

  /** Lasă microtask-urile și un ciclu de detecție în urmă după o acțiune asincronă. */
  async function flush(): Promise<void> {
    await fixture.whenStable();
    await Promise.resolve();
    await Promise.resolve();
    TestBed.inject(ApplicationRef).tick();
  }

  /** Rădăcina foii de comutare (conține comutatorul de eveniment). */
  function sheet(): HTMLElement | null {
    const roots: HTMLElement[] = [...document.querySelectorAll<HTMLElement>('.p-dialog')];
    return (
      roots.find((root: HTMLElement) => root.querySelector('wt-event-select') !== null) ?? null
    );
  }

  /** Deschide foaia cu selecția dată. */
  function open(selectedId: number | null = 1): Promise<number | null> {
    return dialogs.open<number | null, BannerDialogData>(BannerDialog, {
      heading: RO.eventBanner.sheetTitle,
      form: false,
      data: { selectedId },
    });
  }

  /** Alege un rând din comutatorul de eveniment, ca un utilizator real. */
  async function pick(label: string): Promise<void> {
    const trigger: HTMLElement | null = document.querySelector<HTMLElement>(
      '.p-dialog .p-select',
    );
    expect(trigger).not.toBeNull();
    trigger?.click();
    await flush();
    const option: HTMLElement | null = await vi.waitFor(() => {
      const found: HTMLElement | undefined = [
        ...document.querySelectorAll<HTMLElement>('.p-select-option'),
      ].find((item: HTMLElement) => (item.textContent ?? '').includes(label));
      expect(found).toBeTruthy();
      return found as HTMLElement;
    });
    option.click();
    await flush();
  }

  it('se montează cu titlul și comutatorul, fără subsolul de salvare', async () => {
    void open();
    await vi.waitFor(() => expect(sheet()).not.toBeNull());
    const root: HTMLElement = sheet() as HTMLElement;

    expect(root.querySelector('.p-dialog-title')?.textContent).toContain(
      RO.eventBanner.sheetTitle,
    );
    expect(root.querySelector('wt-event-select')).not.toBeNull();
    expect(root.querySelector('.p-select-label')?.textContent).toContain('Cununie');
    expect(root.querySelector('.wt-banner__new')?.textContent).toContain(
      RO.eventBanner.addNew,
    );
    expect(root.querySelector('.wt-sheet__actions')).toBeNull();
  });

  it('alegerea unui eveniment îl selectează, închide și rezolvă cu id-ul', async () => {
    const result = open();
    await vi.waitFor(() => expect(sheet()).not.toBeNull());

    await pick('Nuntă');

    await expect(result).resolves.toBe(2);
    expect(context.selectedId()).toBe(2);
    expect(TestBed.inject(ApiService).settingsSet).toHaveBeenCalledWith('last_event_id', '2');
    await vi.waitFor(() => expect(sheet()).toBeNull());
  });

  it('„Eveniment nou” navighează la /events?new=1 și rezolvă null', async () => {
    const router: Router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const result = open();
    await vi.waitFor(() => expect(sheet()).not.toBeNull());

    const link: HTMLAnchorElement | null = document.querySelector<HTMLAnchorElement>(
      '.p-dialog .wt-banner__new',
    );
    expect(link).not.toBeNull();
    link?.click();

    await expect(result).resolves.toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/events'], { queryParams: { new: '1' } });
    await vi.waitFor(() => expect(sheet()).toBeNull());
  });

  it('mod+S nu salvează, iar Esc închide și rezolvă null fără gardă', async () => {
    const unsaved: UnsavedChangesService = TestBed.inject(UnsavedChangesService);
    const result = open();
    await vi.waitFor(() => expect(sheet()).not.toBeNull());

    keydown({ key: 's', ctrlKey: true });
    await flush();
    expect(unsaved.confirmationVisible()).toBe(false);
    expect(sheet()).not.toBeNull();

    keydown({ key: 'Escape' });

    await expect(result).resolves.toBeNull();
    expect(unsaved.confirmationVisible()).toBe(false);
    await vi.waitFor(() => expect(sheet()).toBeNull());
    expect(document.querySelectorAll('.p-dialog').length).toBe(0);
  });

  it('butonul X închide și lasă DOM-ul curat', async () => {
    const result = open();
    await vi.waitFor(() => expect(sheet()).not.toBeNull());

    const close: HTMLButtonElement | null = sheet()?.querySelector<HTMLButtonElement>(
      '.wt-sheet__close',
    ) ?? null;
    expect(close).not.toBeNull();
    close?.click();

    await expect(result).resolves.toBeNull();
    await vi.waitFor(() => expect(document.querySelectorAll('.p-dialog').length).toBe(0));
  });
});
