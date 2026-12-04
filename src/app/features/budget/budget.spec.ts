import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { providePrimeNG } from 'primeng/config';
import { MessageService } from 'primeng/api';
import { DialogService as PrimeDialogService } from 'primeng/dynamicdialog';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';

import { ApiService } from '../../core/api.service';
import { BudgetStore } from '../../core/budget.store';
import { Expense, Nomenclature } from '../../core/models';
import { WEDDING_PRESET, THEME_OPTIONS } from '../../core/theme/theme.config';
import { Budget } from './budget';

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

/** Un nomenclator minimal pentru test. */
function nomenclature(id: number, label: string): Nomenclature {
  return {
    id,
    kind: 'expense_category',
    code: `c${id}`,
    label,
    color: null,
    sortOrder: id,
    isSystem: true,
    deletedAt: null,
    usageCount: 0,
  } as unknown as Nomenclature;
}

/** O cheltuială minimală pentru test, în subunități. */
function expense(patch: Partial<Expense>): Expense {
  return {
    id: 1,
    title: 'Meniu',
    categoryId: 1,
    vendorId: null,
    eventId: 1,
    payerId: null,
    estimatedAmount: 100000,
    actualAmount: null,
    notes: null,
    deletedAt: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    paidTotal: 0,
    referenceAmount: 100000,
    remaining: 100000,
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
    eventsList: vi.fn().mockResolvedValue([]),
    expensesList: vi.fn().mockResolvedValue([
      expense({ id: 1, title: 'Meniu', categoryId: 1, eventId: 1 }),
      expense({ id: 2, title: 'Lumânări', categoryId: 1, eventId: null, paymentStatus: 'paid', paidTotal: 100000, remaining: 0 }),
    ]),
    expensesTotals: vi.fn().mockResolvedValue({ estimated: 200000, actual: 0, paid: 100000, remaining: 100000 }),
    nomenclatureList: vi.fn().mockImplementation((kind: string) =>
      Promise.resolve(kind === 'expense_category' ? [nomenclature(1, 'Mâncare')] : []),
    ),
    vendorsList: vi.fn().mockResolvedValue([]),
    settingsGet: vi.fn().mockResolvedValue(null),
    settingsSet: vi.fn().mockResolvedValue(undefined),
  };
}

/** Configurează TestBed-ul paginii de buget. */
async function provideBudgetTestBed(): Promise<void> {
  await TestBed.configureTestingModule({
    imports: [Budget],
    providers: [
      provideRouter([]),
      providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
      PrimeDialogService,
      MessageService,
      { provide: ApiService, useValue: apiMock() },
    ],
  }).compileComponents();
}

describe('Budget - grupare și badge', () => {
  beforeEach(async () => {
    await provideBudgetTestBed();
  });

  it('afișează grupurile pe categorii și grupul General, cu eticheta stării', async () => {
    const fixture = TestBed.createComponent(Budget);
    const store = TestBed.inject(BudgetStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const headers: string[] = Array.from(
      fixture.nativeElement.querySelectorAll('.wt-budget__group-name') as NodeListOf<HTMLElement>,
    ).map((el) => el.textContent?.trim() ?? '');
    expect(headers).toContain('Mâncare');
    expect(headers).toContain('General');

    const badges: string[] = Array.from(
      fixture.nativeElement.querySelectorAll('p-tag') as NodeListOf<HTMLElement>,
    ).map((el) => el.textContent?.trim() ?? '');
    expect(badges).toContain('Neplătit');
    expect(badges).toContain('Plătit');
  });

  it('afișează totalurile calculate în banda de sus', async () => {
    const fixture = TestBed.createComponent(Budget);
    const store = TestBed.inject(BudgetStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const totals = fixture.nativeElement.querySelector('.wt-budget__totals') as HTMLElement;
    expect(totals).toBeTruthy();
    tick();
    expect(totals.textContent).toContain('Estimat');
    expect(totals.textContent).toContain('Rămas');
  });
});
describe('Budget - toolbar cu acțiuni inactive până la selecție', () => {
  beforeEach(async () => {
    await provideBudgetTestBed();
  });

  it('bara separată de selecție dispare, iar acțiunile din toolbar pornesc inactive', async () => {
    const fixture = TestBed.createComponent(Budget);
    const store = TestBed.inject(BudgetStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.wt-budget__bulk')).toBeNull();
    const toolbar = el.querySelector('.wt-budget__toolbar') as HTMLElement;
    expect(toolbar).toBeTruthy();
    const del = Array.from(toolbar.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => (b.textContent ?? '').includes('Șterge'),
    ) as HTMLButtonElement;
    expect(del.disabled).toBe(true);
    const deselect = toolbar.querySelector('.wt-iconbtn') as HTMLButtonElement;
    expect(deselect.disabled).toBe(true);
    expect(el.querySelector('.wt-budget__count')).toBeNull();

    const component = fixture.componentInstance as unknown as {
      toggleSelection: (id: number, checked: boolean) => void;
    };
    component.toggleSelection(1, true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(del.disabled).toBe(false);
    expect(deselect.disabled).toBe(false);
    const count = el.querySelector('.wt-budget__count') as HTMLElement;
    expect(count.textContent?.trim()).toBe('1 selectate');

    component.toggleSelection(1, false);
    fixture.detectChanges();
    expect(el.querySelector('.wt-budget__count')).toBeNull();
  });
});

describe('Budget - paginare', () => {
  interface BudgetPaged {
    onPage(event: { first: number; rows: number }): void;
    onCategoryFilter(value: number | null): void;
    pageFirst(): number;
  }

  /** Instanța paginii, cu câmpurile de paginare expuse pentru test. */
  function pagedComponent(fixture: ComponentFixture<Budget>): BudgetPaged {
    return fixture.componentInstance as unknown as BudgetPaged;
  }

  /** Montează pagina și întoarce elementul plus instanța. */
  async function providePagedBudget(): Promise<{
    el: HTMLElement;
    component: BudgetPaged;
  }> {
    const rows: Expense[] = [];
    for (let i = 1; i <= 10; i += 1) {
      rows.push(expense({ id: i, title: `Mâncare ${i}`, categoryId: 1 }));
    }
    for (let i = 11; i <= 12; i += 1) {
      rows.push(expense({ id: i, title: `Decor ${i}`, categoryId: 2, estimatedAmount: 200000 }));
    }
    await TestBed.configureTestingModule({
      imports: [Budget],
      providers: [
        provideRouter([]),
        providePrimeNG({ theme: { preset: WEDDING_PRESET, options: THEME_OPTIONS } }),
        PrimeDialogService,
        MessageService,
        {
          provide: ApiService,
          useValue: {
            eventsList: vi.fn().mockResolvedValue([]),
            expensesList: vi.fn().mockResolvedValue(rows),
            expensesTotals: vi.fn().mockResolvedValue({ estimated: 1200000, actual: 0, paid: 0, remaining: 1200000 }),
            nomenclatureList: vi.fn().mockImplementation((kind: string) =>
              Promise.resolve(
                kind === 'expense_category'
                  ? [nomenclature(1, 'Mâncare'), nomenclature(2, 'Decor')]
                  : [],
              ),
            ),
            vendorsList: vi.fn().mockResolvedValue([]),
            settingsGet: vi.fn().mockResolvedValue(null),
            settingsSet: vi.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(Budget);
    const store = TestBed.inject(BudgetStore);
    await store.load();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, component: pagedComponent(fixture) };
  }

  it('afișează prima pagină cu 10 rânduri și paginatorul', async () => {
    const { el } = await providePagedBudget();
    expect(el.querySelectorAll('.wt-budget__row').length).toBe(10);
    expect(el.querySelector('.wt-budget__footer p-paginator')).toBeTruthy();
    expect(el.querySelector('.wt-budget__footer .wt-budget__range')).toBeTruthy();
  });

  it('pagina 2 arată grupul Decor întreg, cu totalurile rândurilor prezente', async () => {
    const { el, component } = await providePagedBudget();
    component.onPage({ first: 10, rows: 10 });
    tick();

    expect(el.querySelectorAll('.wt-budget__row').length).toBe(2);
    const headers: string[] = Array.from(
      el.querySelectorAll('.wt-budget__group-name') as NodeListOf<HTMLElement>,
    ).map((node) => node.textContent?.trim() ?? '');
    expect(headers).toEqual(['Decor']);
    const counts: string[] = Array.from(
      el.querySelectorAll('.wt-budget__group-count') as NodeListOf<HTMLElement>,
    ).map((node) => node.textContent?.trim() ?? '');
    expect(counts).toEqual(['2 cheltuieli']);
    const sums = el.querySelector('.wt-budget__group-sums') as HTMLElement;
    expect(sums.textContent).toContain('Estimat');
    expect(el.textContent).toContain('Decor 11');
    expect(el.textContent).toContain('Decor 12');
  });

  it('schimbarea filtrului revine la prima pagină', async () => {
    const { el, component } = await providePagedBudget();
    component.onPage({ first: 10, rows: 10 });
    tick();
    expect(component.pageFirst()).toBe(10);

    component.onCategoryFilter(1);
    tick();
    expect(component.pageFirst()).toBe(0);
    expect(el.querySelectorAll('.wt-budget__row').length).toBe(10);
  });
});
