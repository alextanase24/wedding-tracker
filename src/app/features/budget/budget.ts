import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  model,
  signal,
  Signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Checkbox } from 'primeng/checkbox';
import { Menu } from 'primeng/menu';
import { MenuItem } from 'primeng/api';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { Tag } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import { PaginatorModule } from 'primeng/paginator';
import { PaginatorState } from 'primeng/types/paginator';

import { appErrorMessage } from '../../core/app-error';
import { BudgetGroup, BudgetRow, BudgetStore } from '../../core/budget.store';
import { CurrencyService } from '../../core/currency.service';
import { resolveDictKey } from '../../core/i18n/dict';
import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { Expense, Nomenclature } from '../../core/models';
import { EventContextService } from '../../core/services/event-context.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ShortcutService } from '../../core/services/shortcut.service';
import { ToastService } from '../../core/services/toast.service';
import { VendorsStore } from '../../core/vendors.store';
import { DialogService } from '../../shared/dialog/dialog.service';
import { Field } from '../../shared/ui/field/field';
import {
  clampPageFirst,
  pageSizeOptions,
  pageSizeSelectOptions,
  PageSizeSelectOption,
  rangeText,
  regroupPage,
  slicePage,
} from '../../shared/ui/page-slice';
import { formatDate } from '../../shared/util/date.util';
import { formatMoney } from '../../shared/util/money.util';
import { ExpenseDialog, ExpenseFormValue } from './expense-dialog/expense-dialog';
import { PaymentsDialog } from './payments-dialog/payments-dialog';

/** Pauza de tastare după care pornește cererea de căutare. */
const SEARCH_DEBOUNCE_MS = 200;

/** Pagina Buget: totaluri, listă pe categorii, filtre, selecție multiplă și foile de cheltuială/plăți. */
@Component({
  selector: 'app-budget',
  imports: [
    FormsModule,
    Checkbox,
    Menu,
    Select,
    Skeleton,
    TableModule,
    Tag,
    Field,
    PaginatorModule,
    TooltipModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './budget.html',
  styleUrl: './budget.css',
})
export class Budget {
  private readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  protected readonly store: BudgetStore = inject(BudgetStore);
  protected readonly vendors: VendorsStore = inject(VendorsStore);
  protected readonly eventContext: EventContextService = inject(EventContextService);
  protected readonly shortcuts: ShortcutService = inject(ShortcutService);
  private readonly currency: CurrencyService = inject(CurrencyService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly dialogs: DialogService = inject(DialogService);
  private readonly confirm: ConfirmService = inject(ConfirmService);

  /** Textul căutat, legat de bara de filtre. */
  protected readonly searchText = model<string>('');

  /** `true` când panoul de filtre avansate este deschis. */
  protected readonly filtersOpen = signal<boolean>(false);

  /** Opțiunile pentru selectoarele de filtru (valoare + etichetă). */
  protected readonly categoryOptions: Signal<readonly SelectOption[]> = computed(() =>
    this.toOptions(this.store.nomenclatures().categories),
  );
  protected readonly payerOptions: Signal<readonly SelectOption[]> = computed(() =>
    this.toOptions(this.store.nomenclatures().payers),
  );
  protected readonly vendorOptions: Signal<readonly SelectOption[]> = computed(
    () => this.vendors.options(),
  );

  /** Opțiunile de stare a plății, în limba activă. */
  protected readonly statusOptions: Signal<readonly SelectOption[]> = computed(() => [
    { value: 'unpaid', label: this.ro.budget.status.unpaid },
    { value: 'partial', label: this.ro.budget.status.partial },
    { value: 'paid', label: this.ro.budget.status.paid },
    { value: 'overpaid', label: this.ro.budget.status.overpaid },
  ]);

  /** Grupurile vizibile, cu starea de restrângere pe poziție. */
  protected readonly visibleGroups: Signal<readonly VisibleGroup[]> = computed(() => {
    const collapsed: ReadonlySet<number> = this.collapsedState();
    const groups: readonly BudgetGroup[] = this.store.groupedView();
    // Fiecare rând poartă indexul grupului sursă; pagina e regrupată pe el.
    const page: readonly { row: BudgetRow; group: number }[] = slicePage(
      this.allRows(),
      this.paginatorFirst(),
      this.pageSize(),
    );
    return regroupPage(page).map((bucket, index: number) => {
      const source: BudgetGroup = groups[bucket.key] ?? { categoryId: null, name: '', rows: [] };
      return {
        group: { categoryId: source.categoryId, name: source.name, rows: bucket.rows },
        collapsed: collapsed.has(index),
      };
    });
  });

  /** Rândurile tabelului: antete de grup și cheltuieli, în ordinea paginii. */
  protected readonly tableRows: Signal<readonly BudgetTableEntry[]> = computed(() => {
    const entries: BudgetTableEntry[] = [];
    this.visibleGroups().forEach((entry: VisibleGroup, index: number) => {
      entries.push({ kind: 'group', index, group: entry.group, collapsed: entry.collapsed });
      if (entry.collapsed) {
        return;
      }
      for (const row of entry.group.rows) {
        entries.push({ kind: 'row', row });
      }
    });
    return entries;
  });

  /** Toate rândurile, în ordinea grupurilor (pentru paginare). */
  private readonly allRows: Signal<readonly { row: BudgetRow; group: number }[]> = computed(() =>
    this.store.groupedView().flatMap((group: BudgetGroup, index: number) =>
      group.rows.map((row: BudgetRow) => ({ row, group: index })),
    ),
  );

  /** Totalul de rânduri principale (pentru paginator). */
  protected readonly totalRows: Signal<number> = computed(() => this.allRows().length);

  /** Mărimea paginii curente pentru tabel. */
  protected readonly pageSize = signal<number>(10);

  /** Opțiunile de mărime a paginii, cu „toate” tradus. */
  protected readonly pageSizeOptions = computed(() => pageSizeOptions(this.ro.common.all));

  /** Indexul primei înregistrări pe pagina curentă. */
  protected readonly pageFirst = signal<number>(0);

  /** Prima înregistrare afișată, frânată la totalul existent. */
  protected readonly paginatorFirst: Signal<number> = computed(() =>
    clampPageFirst(this.pageFirst(), this.totalRows(), this.pageSize()),
  );

  /** Opțiunile de mărime a paginii pentru `p-select`. */
  protected readonly pageSizeSelectOptions: Signal<readonly PageSizeSelectOption[]> = computed(() =>
    pageSizeSelectOptions(this.pageSizeOptions(), this.totalRows()),
  );

  /** Textul „afișate X–Y din TOTAL” pentru footer. */
  protected readonly rangeText: Signal<string> = computed(() =>
    rangeText(this.ro.shared.range, this.paginatorFirst(), this.pageSize(), this.totalRows()),
  );

  /** `true` când există cel puțin un rând afișat. */
  protected readonly hasRows: Signal<boolean> = computed(() =>
    this.store.groupedView().some((group: BudgetGroup) => group.rows.length > 0),
  );

  /** `true` când există cheltuieli selectate. */
  protected readonly hasSelection: Signal<boolean> = computed(() => this.selectedIds().size > 0);

  /** Numărul de cheltuieli selectate. */
  protected readonly selectedCount: Signal<number> = computed(() => this.selectedIds().size);

  /** `true` dacă toate cheltuielile vizibile sunt selectate. */
  protected readonly allSelected: Signal<boolean> = computed(() => {
    const ids: readonly number[] = this.visibleExpenseIds();
    return ids.length > 0 && ids.every((id: number) => this.selectedIds().has(id));
  });

  /** Selecție parțială: stare indeterminată pentru bifarea „selectează tot”. */
  protected readonly partialSelection: Signal<boolean> = computed(() => {
    const ids: readonly number[] = this.visibleExpenseIds();
    const selected: number = ids.filter((id: number) => this.selectedIds().has(id)).length;
    return selected > 0 && selected < ids.length;
  });

  /** Meniul contextual al rândului (editează/plăți/șterge). */
  protected readonly rowMenu = model<MenuItem[]>([]);

  private readonly collapsedState = signal<ReadonlySet<number>>(new Set<number>());
  private readonly selectedState = signal<ReadonlySet<number>>(new Set<number>());

  /** Identificatorii cheltuielilor selectate. */
  protected readonly selectedIds: Signal<ReadonlySet<number>> = this.selectedState.asReadonly();

  /** Eticheta filtrelor active, afișată pe butonul „Filtre”. */
  protected readonly activeFilterCount: Signal<number> = computed(() => {
    let count = 0;
    if (this.store.categoryFilter() !== null) count += 1;
    if (this.store.vendorFilter() !== null) count += 1;
    if (this.store.payerFilter() !== null) count += 1;
    if (this.store.statusFilter() !== null) count += 1;
    if (this.store.onlyOverdue()) count += 1;
    return count;
  });

  /** Combinația afișată pentru căutare (mod+F). */
  protected readonly searchKeyshortcuts = computed<string>(() =>
    this.shortcuts.ariaKeyshortcuts({ key: 'f', mod: true }),
  );

  /** Combinația afișată pentru cheltuială nouă (mod+N). */
  protected readonly newKeyshortcuts = computed<string>(() =>
    this.shortcuts.ariaKeyshortcuts({ key: 'n', mod: true }),
  );

  private searchInput: HTMLInputElement | null = null;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    void this.store.load();
    void this.vendors.load();
    this.registerShortcuts();
  }

  /** Înregistrează scurtăturile specifice paginii și le retrage la distrugere. */
  private registerShortcuts(): void {
    const unregister: (() => void)[] = [
      this.shortcuts.register({ key: 'n', mod: true }, () => this.openCreate()),
      this.shortcuts.register({ key: 'f', mod: true }, () => this.focusSearch()),
    ];
    inject(DestroyRef).onDestroy(() => {
      this.cancelPendingSearch();
      for (const off of unregister) {
        off();
      }
    });
  }

  /** Setează elementul de căutare și reîncarcă după o pauză scurtă de tastare. */
  protected onSearch(value: string): void {
    this.searchText.set(value);
    this.pageFirst.set(0);
    this.cancelPendingSearch();
    this.searchTimer = setTimeout(() => {
      this.searchTimer = null;
      void this.store.setSearch(value);
    }, SEARCH_DEBOUNCE_MS);
  }

  /** Anulează o căutare programată și care nu a plecat încă. */
  private cancelPendingSearch(): void {
    if (this.searchTimer !== null) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
  }

  /** Deschide/închide panoul de filtre. */
  protected toggleFilters(): void {
    this.filtersOpen.update((open: boolean) => !open);
  }

  /** Șterge filtrele și textul căutat. */
  protected clearFilters(): void {
    this.cancelPendingSearch();
    this.searchText.set('');
    this.pageFirst.set(0);
    void this.store.setSearch('');
    void this.store.setCategoryFilter(null);
    void this.store.setVendorFilter(null);
    void this.store.setPayerFilter(null);
    void this.store.setStatusFilter(null);
    void this.store.setOnlyOverdue(false);
  }

  /** Schimbă filtrul de categorie. */
  protected onCategoryFilter(value: number | null): void {
    this.pageFirst.set(0);
    void this.store.setCategoryFilter(value);
  }

  /** Schimbă filtrul de furnizor. */
  protected onVendorFilter(value: number | null): void {
    this.pageFirst.set(0);
    void this.store.setVendorFilter(value);
  }

  /** Schimbă filtrul de plătitor. */
  protected onPayerFilter(value: number | null): void {
    this.pageFirst.set(0);
    void this.store.setPayerFilter(value);
  }

  /** Schimbă filtrul de stare a plății. */
  protected onStatusFilter(value: string | null): void {
    this.pageFirst.set(0);
    void this.store.setStatusFilter(value);
  }

  /** Comută filtrul pentru scadențele depășite. */
  protected onOnlyOverdue(value: boolean): void {
    this.pageFirst.set(0);
    void this.store.setOnlyOverdue(value);
  }

  /** Actualizează pagina și mărimea paginii din paginator. */
  protected onPage(event: PaginatorState): void {
    this.pageFirst.set(event.first ?? 0);
    this.pageSize.set(event.rows ?? this.pageSize());
  }

  /** Schimbă mărimea paginii din controlul de sus și revine la prima pagină. */
  protected onPageSizeChange(value: number): void {
    this.pageSize.set(value);
    this.pageFirst.set(0);
  }

  /** Reîncarcă cheltuielile și furnizorii de la backend. */
  protected refresh(): void {
    void this.store.load();
    void this.vendors.load();
  }

  /** Comută restrângerea unui grup după poziție. */
  protected toggleGroup(index: number): void {
    this.collapsedState.update((current: ReadonlySet<number>) => {
      const next = new Set<number>(current);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  }

  /** Comută selecția unei cheltuieli. */
  protected toggleSelection(id: number, checked: boolean): void {
    this.selectedState.update((current: ReadonlySet<number>) => {
      const next = new Set<number>(current);
      if (checked) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }

  /** Comută selecția la clic pe rând; clicurile pe elemente interactive nu selecționează. */
  protected onRowClick(event: MouseEvent, expense: Expense): void {
    const target: HTMLElement | null =
      event.target instanceof HTMLElement ? event.target : null;
    if (target?.closest('button, a, input, label, p-checkbox, p-select, p-menu')) {
      return;
    }
    this.toggleSelection(expense.id, !this.selectedIds().has(expense.id));
  }

  /** Selectează sau deselectează toate cheltuielile vizibile. */
  protected toggleAll(checked: boolean): void {
    this.selectedState.update((current: ReadonlySet<number>) => {
      const next = new Set<number>(current);
      for (const id of this.visibleExpenseIds()) {
        if (checked) {
          next.add(id);
        } else {
          next.delete(id);
        }
      }
      return next;
    });
  }

  /** Golește selecția. */
  protected clearSelection(): void {
    this.selectedState.set(new Set<number>());
  }

  /** Șterge cheltuielile selectate (cu acțiune de anulare în store). */
  protected deleteSelected(): void {
    const ids: readonly number[] = [...this.selectedIds()];
    if (ids.length === 0) {
      return;
    }
    this.clearSelection();
    void this.deleteWithToast(ids);
  }

  /** Șterge logic cheltuielile date și afișează eroarea, dacă apare, ca notificare. */
  private async deleteWithToast(ids: readonly number[]): Promise<void> {
    try {
      await this.store.softDelete(ids);
    } catch (cause) {
      this.toast.error(appErrorMessage(cause, this.ro));
    }
  }

  /** Deschide foaia de creare. */
  protected openCreate(): void {
    void this.dialogs.open<ExpenseFormValue>(ExpenseDialog, {
      heading: this.ro.budget.createTitle,
      data: { expense: null, defaultEventId: this.eventContext.selectedId() },
    });
  }

  /** Deschide foaia de editare pentru o cheltuială. */
  protected openEdit(expense: Expense): void {
    void this.dialogs.open<ExpenseFormValue>(ExpenseDialog, {
      heading: this.ro.budget.editTitle,
      data: { expense, defaultEventId: this.eventContext.selectedId() },
    });
  }

  /** Deschide foaia de plăți a unei cheltuieli. */
  protected openPayments(expense: Expense): void {
    void this.dialogs.open<void>(PaymentsDialog, {
      heading: this.ro.budget.paymentsTitle,
      form: false,
      data: { expenseId: expense.id },
    });
  }

  /** Șterge o cheltuială după confirmare (cu acțiune de anulare). */
  protected deleteExpense(expense: Expense): void {
    void this.confirm
      .confirm({ message: this.ro.budget.deleteMessage, danger: true })
      .then((ok: boolean) => {
        if (ok) {
          void this.deleteWithToast([expense.id]);
        }
      });
  }

  /** Deschide meniul contextual al rândului. */
  protected openRowMenu(event: MouseEvent, expense: Expense): void {
    this.rowMenu.set([
      {
        label: this.ro.budget.editButton,
        icon: 'pi pi-pencil',
        command: () => this.openEdit(expense),
      },
      {
        label: this.ro.budget.paymentsButton,
        icon: 'pi pi-credit-card',
        command: () => this.openPayments(expense),
      },
      {
        label: this.ro.budget.deleteButton,
        icon: 'pi pi-trash',
        command: () => this.deleteExpense(expense),
      },
    ]);
  }

  /** Gestionează tasta Delete pentru a șterge cheltuielile selectate. */
  protected onTableKeydown(event: KeyboardEvent): void {
    if (event.key === 'Delete' && this.hasSelection()) {
      event.preventDefault();
      this.deleteSelected();
    }
  }

  /** Eticheta unui nomenclator după identificator. */
  protected labelFor(list: readonly Nomenclature[], id: number | null): string {
    if (id === null) {
      return '';
    }
    return list.find((item: Nomenclature) => item.id === id)?.label ?? '';
  }

  /** Numele furnizorului după identificator. */
  protected vendorName(id: number | null): string {
    if (id === null) {
      return '';
    }
    return this.vendors.vendors().find((vendor) => vendor.id === id)?.name ?? '';
  }

  /** Textul rezolv al stării plății, din cheia badge-ului. */
  protected badgeText(row: BudgetRow): string {
    return resolveDictKey(this.ro, row.badge.labelKey);
  }

  /** Textul scadenței apropiate, formatat `dd.MM.yyyy`. */
  protected dueText(row: BudgetRow): string {
    return row.expense.nextDueOn === null ? '' : formatDate(row.expense.nextDueOn);
  }

  /** Subtotalul estimat al grupului, formatat în moneda activă. */
  protected groupEstimated(entry: VisibleGroup): string {
    const sum: number = entry.group.rows.reduce(
      (total: number, row: BudgetRow) => total + row.expense.estimatedAmount,
      0,
    );
    return formatMoney(sum, this.currency.currency());
  }

  /** Subtotalul plătit al grupului, formatat în moneda activă. */
  protected groupPaid(entry: VisibleGroup): string {
    const sum: number = entry.group.rows.reduce(
      (total: number, row: BudgetRow) => total + row.expense.paidTotal,
      0,
    );
    return formatMoney(sum, this.currency.currency());
  }

  /** Câmpul de căutare pentru focusarea cu mod+F. */
  protected registerSearch(el: HTMLInputElement): void {
    this.searchInput = el;
  }

  /** Pune focusul pe câmpul de căutare. */
  protected focusSearch(): void {
    this.searchInput?.focus();
  }

  /** Identificatorii cheltuielilor vizibile (toate grupurile). */
  private visibleExpenseIds(): readonly number[] {
    const ids: number[] = [];
    for (const group of this.store.groupedView()) {
      for (const row of group.rows) {
        ids.push(row.expense.id);
      }
    }
    return ids;
  }

  /** Transformă o listă de nomenclatoare în opțiuni de select. */
  private toOptions(list: readonly Nomenclature[]): readonly SelectOption[] {
    return list.map((item: Nomenclature) => ({ value: item.id, label: item.label }));
  }
}

/** O opțiune pentru selectoarele PrimeNG (valoare + etichetă). */
interface SelectOption {
  readonly value: number | string;
  readonly label: string;
}

/** Un grup vizibil, cu starea sa de restrângere. */
interface VisibleGroup {
  readonly group: BudgetGroup;
  readonly collapsed: boolean;
}

/** O intrare de tabel: antet de grup sau cheltuială. */
type BudgetTableEntry =
  | {
      readonly kind: 'group';
      readonly index: number;
      readonly group: BudgetGroup;
      readonly collapsed: boolean;
    }
  | { readonly kind: 'row'; readonly row: BudgetRow };