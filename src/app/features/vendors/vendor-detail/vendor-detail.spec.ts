import { ApplicationRef, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { providePrimeNG } from 'primeng/config';
import { MessageService } from 'primeng/api';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';

import { ApiService } from '../../../core/api.service';
import { RO } from '../../../core/i18n/ro';
import { Expense, Vendor } from '../../../core/models';
import { THEME_OPTIONS, WEDDING_PRESET } from '../../../core/theme/theme.config';
import { EventContextService } from '../../../core/services/event-context.service';
import { DialogService } from '../../../shared/dialog/dialog.service';
import { cleanupDialogs } from '../../../shared/dialog/testing/dialog-test-cleanup';
import { expenseFixture } from '../../../shared/testing/fixtures';
import { VendorDetail, VendorDetailData } from './vendor-detail';

beforeEach(() => {
  mockIPC((): unknown[] => []);
});

afterEach(() => {
  clearMocks();
});

/** Un furnizor de test pentru foaia de detaliu. */
function vendorFixture(partial: Partial<Vendor> & Pick<Vendor, 'id'>): Vendor {
  return {
    name: `Furnizor ${partial.id}`,
    vendorTypeId: null,
    phone: '0722000000',
    email: 'foto@example.com',
    notes: 'Contract semnat',
    deletedAt: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    ...partial,
  };
}

function apiMock(): Partial<ApiService> {
  return {
    vendorsList: vi.fn().mockResolvedValue([vendorFixture({ id: 1, name: 'Foto' })]),
    expensesList: vi.fn().mockResolvedValue([
      expenseFixture({ id: 1, vendorId: 1, actualAmount: 10000, paidTotal: 4000, eventId: null }),
    ]),
    expensesTotals: vi
      .fn()
      .mockResolvedValue({ estimated: 12000, actual: 10000, paid: 4000, remaining: 6000 }),
    nomenclatureList: vi.fn().mockResolvedValue([]),
    settingsGet: vi.fn().mockResolvedValue(null),
    settingsSet: vi.fn().mockResolvedValue(undefined),
  };
}

/** Gazda testului: un container gol în care se montează foaia. */
@Component({
  selector: 'app-vendor-detail-test-host',
  template: '',
})
class TestHost {}

describe('VendorDetail - conținut montat prin DialogService', () => {
  let dialogs: DialogService;
  let fixture: ComponentFixture<TestHost>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHost],
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        PrimeDialogService,
        MessageService,
        { provide: ApiService, useValue: apiMock() },
      ],
    }).compileComponents();
    dialogs = TestBed.inject(DialogService);
    fixture = TestBed.createComponent(TestHost);
    void TestBed.inject(EventContextService);
  });

  afterEach(async () => {
    await cleanupDialogs();
  });

  /** Deschide foaia de detaliu pentru furnizorul dat. */
  function openDetail(vendor: Vendor): Promise<void | null> {
    return dialogs.open<void>(VendorDetail, {
      heading: vendor.name,
      form: false,
      data: { vendor } satisfies VendorDetailData,
    });
  }

  /** Lasă microtask-urile și un ciclu de detecție în urmă. */
  async function flush(): Promise<void> {
    await fixture.whenStable();
    await Promise.resolve();
    await Promise.resolve();
    TestBed.inject(ApplicationRef).tick();
  }

  it('afișează contactul, notele și cheltuielile cu totalurile furnizorului', async () => {
    const result = openDetail(vendorFixture({ id: 1, name: 'Foto' }));
    await flush();

    const sheet: HTMLElement | null = document.querySelector<HTMLElement>('.wt-vendor-detail');
    expect(sheet).not.toBeNull();
    expect(sheet?.textContent).toContain('0722000000');
    expect(sheet?.textContent).toContain('Contract semnat');
    expect(sheet?.textContent).toContain('Cheltuială 1');
    expect(sheet?.textContent).toContain('100,00 RON');
    expect(sheet?.textContent).toContain('60,00 RON');
    expect(document.querySelector<HTMLAnchorElement>('a[href="tel:0722000000"]')).not.toBeNull();
    expect(
      document.querySelector<HTMLAnchorElement>('a[href="mailto:foto@example.com"]'),
    ).not.toBeNull();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await expect(result).resolves.toBeNull();
  });

  it('afișează starea goală și CTA-ul când furnizorul nu are cheltuieli', async () => {
    const api = TestBed.inject(ApiService) as unknown as { expensesList: ReturnType<typeof vi.fn> };
    api.expensesList.mockResolvedValue([]);
    const result = openDetail(vendorFixture({ id: 2, name: 'Locație' }));
    await flush();

    const sheet: HTMLElement | null = document.querySelector<HTMLElement>('.wt-vendor-detail');
    expect(sheet?.textContent).toContain(RO.vendors.emptyExpenses);
    expect(sheet?.textContent).toContain(RO.vendors.addExpense);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await expect(result).resolves.toBeNull();
  });

  it('marchează cheltuiala restantă cu pictogramă și text', async () => {
    const api = TestBed.inject(ApiService) as unknown as { expensesList: ReturnType<typeof vi.fn> };
    api.expensesList.mockResolvedValue([
      expenseFixture({ id: 3, vendorId: 1, actualAmount: 10000, overdue: true }),
    ]);
    const result = openDetail(vendorFixture({ id: 1, name: 'Foto' }));
    await flush();

    const sheet: HTMLElement | null = document.querySelector<HTMLElement>('.wt-vendor-detail');
    expect(sheet?.textContent).toContain(RO.vendors.overdue);
    expect(sheet?.querySelector('.wt-vendor-detail__overdue .pi-bell')).not.toBeNull();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await expect(result).resolves.toBeNull();
  });
});