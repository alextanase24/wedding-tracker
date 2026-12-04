import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { providePrimeNG } from 'primeng/config';
import { MessageService } from 'primeng/api';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';

import { ApiService } from '../../core/api.service';
import { Expense, Vendor } from '../../core/models';
import { WEDDING_PRESET, THEME_OPTIONS } from '../../core/theme/theme.config';
import { ConfirmService } from '../../core/services/confirm.service';
import { VendorsStore } from '../../core/vendors.store';
import { Vendors } from './vendors';

beforeEach(() => {
  mockIPC((): unknown[] => []);
});

afterEach(() => {
  clearMocks();
});

/** Rulează un ciclu global de detecție. */
function tick(): void {
  TestBed.inject(ApplicationRef).tick();
}

/** Un furnizor minimal pentru test. */
function vendor(patch: Partial<Vendor> & Pick<Vendor, 'id'>): Vendor {
  return {
    name: `Furnizor ${patch.id}`,
    vendorTypeId: null,
    phone: null,
    email: null,
    notes: null,
    deletedAt: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    ...patch,
  };
}

/** O cheltuială minimală pentru test. */
function expense(patch: Partial<Expense>): Expense {
  return {
    id: 1,
    title: 'Meniu',
    categoryId: 1,
    vendorId: 1,
    eventId: null,
    payerId: null,
    estimatedAmount: 0,
    actualAmount: 10000,
    notes: null,
    deletedAt: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    paidTotal: 0,
    referenceAmount: 0,
    remaining: 0,
    overpaid: false,
    paymentStatus: 'unpaid',
    overdue: false,
    plannedTotal: 0,
    nextDueOn: null,
    ...patch,
  };
}

function apiMock(): Partial<ApiService> {
  return {
    vendorsList: vi.fn().mockResolvedValue([vendor({ id: 1, name: 'Foto' })]),
    expensesList: vi.fn().mockResolvedValue([expense({ id: 1, vendorId: 1, actualAmount: 10000 })]),
    nomenclatureList: vi.fn().mockResolvedValue([]),
    vendorsDelete: vi.fn().mockResolvedValue(1),
    settingsGet: vi.fn().mockResolvedValue(null),
    settingsSet: vi.fn().mockResolvedValue(undefined),
  };
}

async function provideVendorsTestBed(): Promise<void> {
  await TestBed.configureTestingModule({
    imports: [Vendors],
    providers: [
      provideRouter([]),
      providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
      PrimeDialogService,
      MessageService,
      { provide: ApiService, useValue: apiMock() },
    ],
  }).compileComponents();
}

describe('Vendors - listă și confirmare', () => {
  beforeEach(async () => {
    await provideVendorsTestBed();
  });

  it('afișează furnizorii cu numărul de cheltuieli și totalul real', async () => {
    const fixture = TestBed.createComponent(Vendors);
    const store = TestBed.inject(VendorsStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const rows: string[] = Array.from(
      fixture.nativeElement.querySelectorAll('.wt-vendors__row') as NodeListOf<HTMLElement>,
    ).map((el) => el.textContent ?? '');
    expect(rows.length).toBe(1);
    tick();
    expect(rows[0]).toContain('Foto');
    expect(rows[0]).toContain('1 cheltuială');
    expect(rows[0]).toContain('100,00 RON');
  });

  it('nu aruncă la căutare nedefinită și afișează furnizorul', async () => {
    const fixture = TestBed.createComponent(Vendors);
    fixture.componentRef.setInput('searchText', undefined);
    const store = TestBed.inject(VendorsStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const rows: string[] = Array.from(
      fixture.nativeElement.querySelectorAll('.wt-vendors__row') as NodeListOf<HTMLElement>,
    ).map((el) => el.textContent ?? '');
    expect(rows.length).toBe(1);
    expect(rows[0]).toContain('Foto');
  });

  it('confirmarea ștergerii menționează numărul de cheltuieli rămase', async () => {
    const fixture = TestBed.createComponent(Vendors);
    const store = TestBed.inject(VendorsStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();

    const confirm = TestBed.inject(ConfirmService);
    const spy = vi.spyOn(confirm, 'confirm');
    const component = fixture.componentInstance as unknown as {
      deleteVendor(entry: unknown): void;
    };
    component.deleteVendor(store.summaries()[0]);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]?.[0].message).toContain('1 cheltuieli');
  });
});

describe('Vendors - paginare', () => {
  /** Montează pagina cu 12 furnizori. */
  async function providePagedVendors(): Promise<FixtureComponent> {
    const rows: Vendor[] = [];
    for (let i = 1; i <= 12; i += 1) {
      rows.push(vendor({ id: i, name: `Furnizor ${String(i).padStart(2, '0')}` }));
    }
    await TestBed.configureTestingModule({
      imports: [Vendors],
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        PrimeDialogService,
        MessageService,
        {
          provide: ApiService,
          useValue: {
            vendorsList: vi.fn().mockResolvedValue(rows),
            expensesList: vi.fn().mockResolvedValue([]),
            nomenclatureList: vi.fn().mockResolvedValue([]),
            vendorsDelete: vi.fn().mockResolvedValue(1),
            settingsGet: vi.fn().mockResolvedValue(null),
            settingsSet: vi.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(Vendors);
    const store = TestBed.inject(VendorsStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance as unknown as VendorsPaged };
  }

  interface VendorsPaged {
    onPage(event: { first: number; rows: number }): void;
    onSearch(value: string): void;
    pageFirst(): number;
  }

  type FixtureComponent = {
    fixture: ComponentFixture<Vendors>;
    component: VendorsPaged;
  };

  /** Numele vizibile, în ordinea DOM. */
  function visibleNames(el: HTMLElement): string[] {
    return Array.from(
      el.querySelectorAll('.wt-vendors__name') as NodeListOf<HTMLElement>,
    ).map((node) => node.textContent?.trim() ?? '');
  }

  it('pagina 2 arată restul furnizorilor', async () => {
    const { fixture, component } = await providePagedVendors();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelectorAll('.wt-vendors__row').length).toBe(10);
    expect(el.querySelector('.wt-vendors__footer p-paginator')).toBeTruthy();
    expect(el.querySelector('.wt-vendors__footer .wt-vendors__range')).toBeTruthy();
    expect(visibleNames(el)).toContain('Furnizor 01');

    component.onPage({ first: 10, rows: 10 });
    fixture.detectChanges();

    expect(visibleNames(el)).toEqual(['Furnizor 11', 'Furnizor 12']);
  });

  it('căutarea revine la prima pagină și filtrează', async () => {
    const { fixture, component } = await providePagedVendors();
    component.onPage({ first: 10, rows: 10 });
    fixture.detectChanges();
    expect(component.pageFirst()).toBe(10);

    component.onSearch('Furnizor 03');
    fixture.detectChanges();
    expect(component.pageFirst()).toBe(0);
    const el = fixture.nativeElement as HTMLElement;
    expect(visibleNames(el)).toEqual(['Furnizor 03']);
  });
});