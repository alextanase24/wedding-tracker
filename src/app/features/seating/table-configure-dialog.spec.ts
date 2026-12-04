import { ApplicationRef, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';

import { ApiService } from '../../core/api.service';
import { RO } from '../../core/i18n/ro';
import { SeatingTable } from '../../core/models';
import { THEME_OPTIONS, WEDDING_PRESET } from '../../core/theme/theme.config';
import { DialogService } from '../../shared/dialog/dialog.service';
import { cleanupDialogs } from '../../shared/dialog/testing/dialog-test-cleanup';
import { TableConfigureDialog } from './table-configure-dialog';

beforeEach(() => {
  mockIPC((): unknown[] => []);
});

afterEach(() => {
  clearMocks();
});

/** Gazda testului: doar creează contextul de detecție pentru foaia montată dinamic. */
@Component({
  selector: 'app-table-configure-dialog-test-host',
  template: '',
})
class TestHost {}

/** O masă pătrată de test, cu distribuția salvată dată. */
function tableFixture(partial: Partial<SeatingTable> & Pick<SeatingTable, 'id'>): SeatingTable {
  return {
    eventId: 1,
    name: `Masa ${partial.id}`,
    shape: 'square',
    seats: 10,
    seatGap: 3,
    sortOrder: partial.id,
    deletedAt: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    seatedCount: 0,
    sides: [],
    groups: [],
    declinedSeated: 0,
    posX: 12,
    posY: 12,
    rotation: 0,
    layout: null,
    ...partial,
  };
}

/** API-ul minim folosit de foaia de configurare. */
function apiMock(): Partial<ApiService> {
  return {
    seatingTablesCreate: vi.fn().mockResolvedValue(tableFixture({ id: 1 })),
    seatingTablesUpdate: vi.fn().mockResolvedValue(tableFixture({ id: 1 })),
    seatingLayoutSides: vi.fn().mockResolvedValue(tableFixture({ id: 1 })),
    eventsList: vi.fn().mockResolvedValue([]),
    settingsGet: vi.fn().mockResolvedValue(null),
    settingsSet: vi.fn().mockResolvedValue(undefined),
    nomenclatureList: vi.fn().mockResolvedValue([]),
  };
}

describe('TableConfigureDialog - locuri pe părți', () => {
  let dialogs: DialogService;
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
    fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();
  });

  afterEach(async () => {
    await cleanupDialogs();
  });

  /** Un ciclu de detecție după o acțiune asincronă sau un eveniment DOM. */
  function tick(): void {
    TestBed.inject(ApplicationRef).tick();
  }

  /** Lasă microtask-urile și un ciclu de detecție în urmă după montarea foii. */
  async function flush(): Promise<void> {
    await fixture.whenStable();
    await Promise.resolve();
    await Promise.resolve();
    tick();
  }

  /** Deschide foaia pentru masa dată și așteaptă montarea. */
  async function open(table: SeatingTable): Promise<void> {
    void dialogs.open(TableConfigureDialog, {
      heading: RO.seating.configure.editTitle,
      data: { table },
    });
    await flush();
  }

  /** Apasă butonul de incrementare sau decrementare al unui contor de parte. */
  function step(side: string, direction: 'inc' | 'dec'): void {
    const root: Element | null = document
      .querySelector(`#wt-config-side-${side}`)
      ?.closest('p-inputnumber') ?? null;
    const selector: string =
      direction === 'inc' ? '.p-inputnumber-increment-button' : '.p-inputnumber-decrement-button';
    const button: HTMLButtonElement | null = root?.querySelector<HTMLButtonElement>(selector) ?? null;
    expect(button).not.toBeNull();
    button?.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
    button?.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    tick();
  }

  /** Butonul Salvează al foii de configurare. */
  function saveButton(): HTMLButtonElement | null {
    const sheet: HTMLElement | null =
      [...document.querySelectorAll<HTMLElement>('.p-dialog')].find(
        (root: HTMLElement) => root.querySelector('.wt-config__sum') !== null,
      ) ?? null;
    return sheet?.querySelector<HTMLButtonElement>('.wt-sheet__actions .wt-button--primary') ?? null;
  }

  /** Textul indicatorului de sumă. */
  function sumText(): string {
    return document.querySelector('.wt-config__sum')?.textContent?.trim() ?? '';
  }

  it('blochează Salvarea când suma pe părți diferă de numărul de locuri și o deblochează la sumă exactă', async () => {
    await open(tableFixture({ id: 1, seats: 10 }));

    expect(saveButton()?.disabled).toBe(false);

    step('right', 'dec');
    step('bottom', 'inc');
    expect(document.querySelector<HTMLInputElement>('#wt-config-side-right')?.value).toBe('2');
    expect(document.querySelector<HTMLInputElement>('#wt-config-side-bottom')?.value).toBe('3');
    expect(sumText()).toContain('10/10');
    expect(saveButton()?.disabled).toBe(false);

    step('left', 'dec');
    expect(document.querySelector<HTMLInputElement>('#wt-config-side-left')?.value).toBe('1');
    expect(sumText()).toContain('9/10');
    expect(saveButton()?.disabled).toBe(true);
  });

  it('Auto readuce distribuția automată și reactivează Salvarea', async () => {
    await open(
      tableFixture({
        id: 2,
        seats: 10,
        layout: { sides: [5, 3, 1, 1], positions: null },
      }),
    );

    step('top', 'inc');
    expect(saveButton()?.disabled).toBe(true);

    const auto: HTMLButtonElement | null = document.querySelector('.wt-config__auto');
    expect(auto).not.toBeNull();
    auto?.click();
    await flush();
    tick();

    expect(saveButton()?.disabled).toBe(false);
    expect(sumText()).toContain('10/10');
    expect(document.querySelector<HTMLInputElement>('#wt-config-side-top')?.value).toBe('3');
    expect(document.querySelector<HTMLInputElement>('#wt-config-side-right')?.value).toBe('3');
    expect(document.querySelector<HTMLInputElement>('#wt-config-side-bottom')?.value).toBe('2');
    expect(document.querySelector<HTMLInputElement>('#wt-config-side-left')?.value).toBe('2');
  });
});
