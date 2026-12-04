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
import { Menu } from 'primeng/menu';
import { MenuItem } from 'primeng/api';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import { TooltipModule } from 'primeng/tooltip';
import { PaginatorModule } from 'primeng/paginator';
import { PaginatorState } from 'primeng/types/paginator';
import { TableModule } from 'primeng/table';

import { appErrorMessage } from '../../core/app-error';
import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { EventContextService } from '../../core/services/event-context.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ShortcutService } from '../../core/services/shortcut.service';
import { ToastService } from '../../core/services/toast.service';
import { VendorSummary, VendorsStore } from '../../core/vendors.store';
import { DialogService } from '../../shared/dialog/dialog.service';
import { clampPageFirst, pageSizeOptions, pageSizeSelectOptions, PageSizeSelectOption, rangeText, slicePage } from '../../shared/ui/page-slice';
import { VendorDialog, VendorFormValue } from './vendor-dialog/vendor-dialog';
import { VendorDetail, VendorDetailData } from './vendor-detail/vendor-detail';

/** Pagina Furnizori: listă cu agregate, căutare și foaia de creare/editare. */
@Component({
  selector: 'app-vendors',
  imports: [FormsModule, Menu, Select, Skeleton, TableModule, TooltipModule, PaginatorModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './vendors.html',
  styleUrl: './vendors.css',
})
export class Vendors {
  private readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  protected readonly store: VendorsStore = inject(VendorsStore);
  protected readonly eventContext: EventContextService = inject(EventContextService);
  protected readonly shortcuts: ShortcutService = inject(ShortcutService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly dialogs: DialogService = inject(DialogService);
  private readonly confirm: ConfirmService = inject(ConfirmService);

  /** Textul căutat, legat de bara de căutare. */
  protected readonly searchText = model<string>('');

  /** Meniul contextual al rândului (editează/șterge). */
  protected readonly rowMenu = model<MenuItem[]>([]);

  /** Combinația afișată pentru căutare (mod+F). */
  protected readonly searchKeyshortcuts = computed<string>(() =>
    this.shortcuts.ariaKeyshortcuts({ key: 'f', mod: true }),
  );

  /** Combinația afișată pentru furnizor nou (mod+N). */
  protected readonly newKeyshortcuts = computed<string>(() =>
    this.shortcuts.ariaKeyshortcuts({ key: 'n', mod: true }),
  );

  /** `true` când există cel puțin un furnizor afișat. */
  protected readonly hasRows: Signal<boolean> = computed(() => this.store.summaries().length > 0);

  /** Furnizorii afișați, sortați după nume și filtrați după textul căutat. */
  protected readonly visibleRows: Signal<readonly VendorSummary[]> = computed(() => {
    const query: string = (this.searchText() ?? '').trim().toLocaleLowerCase('ro');
    const rows: readonly VendorSummary[] = this.store.summaries();
    if (query.length === 0) {
      return rows;
    }
    return rows.filter((entry: VendorSummary) => this.matches(entry, query));
  });

  /** `true` când filtrul ascunde toți furnizorii, deși există. */
  protected readonly hasNoMatches: Signal<boolean> = computed(
    () => this.hasRows() && this.visibleRows().length === 0,
  );

  /** Totalul de furnizori filtrate (pentru paginator). */
  protected readonly totalRows: Signal<number> = computed(() => this.visibleRows().length);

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

  /** Furnizorii paginii curente, tăiați din lista filtrată. */
  protected readonly pagedRows: Signal<readonly VendorSummary[]> = computed(() =>
    slicePage(this.visibleRows(), this.paginatorFirst(), this.pageSize()),
  );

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

  /** Setează textul căutat și revine la prima pagină. */
  protected onSearch(value: string): void {
    this.searchText.set(value);
    this.pageFirst.set(0);
  }

  private searchInput: HTMLInputElement | null = null;

  constructor() {
    void this.store.load();
    this.registerShortcuts();
  }

  /** Înregistrează scurtăturile specifice paginii și le retrage la distrugere. */
  private registerShortcuts(): void {
    const unregister: (() => void)[] = [
      this.shortcuts.register({ key: 'n', mod: true }, () => this.openCreate()),
      this.shortcuts.register({ key: 'f', mod: true }, () => this.focusSearch()),
    ];
    inject(DestroyRef).onDestroy(() => {
      for (const off of unregister) {
        off();
      }
    });
  }

  /** Reîncarcă furnizorii de la backend. */
  protected refresh(): void {
    void this.store.load();
  }

  /** Deschide foaia de creare. */
  protected openCreate(): void {
    void this.dialogs.open<VendorFormValue>(VendorDialog, {
      heading: this.ro.vendors.createTitle,
      data: { vendor: null },
    });
  }

  /** Deschide foaia de editare pentru un furnizor. */
  protected openEdit(entry: VendorSummary): void {
    void this.dialogs.open<VendorFormValue>(VendorDialog, {
      heading: this.ro.vendors.editTitle,
      data: { vendor: entry.vendor },
    });
  }

  /** Deschide foaia de detaliu a furnizorului. */
  protected openDetail(entry: VendorSummary): void {
    void this.dialogs.open<void>(VendorDetail, {
      heading: entry.vendor.name,
      form: false,
      data: { vendor: entry.vendor } satisfies VendorDetailData,
    }).then(() => {
      void this.store.load();
    });
  }

  /** Șterge un furnizor după confirmare, cu numărul de cheltuieli rămase. */
  protected deleteVendor(entry: VendorSummary): void {
    const count: number = entry.liveExpenseCount;
    const message: string =
      count === 0
        ? this.ro.vendors.deleteMessageZero
        : this.ro.vendors.deleteMessage.replace('{N}', String(count));
    void this.confirm.confirm({ message, danger: true }).then((ok: boolean) => {
      if (ok) {
        void this.removeWithToast(entry.vendor.id);
      }
    });
  }

  /** Șterge logic furnizorul și afișează eroarea, dacă apare, ca notificare. */
  private async removeWithToast(id: number): Promise<void> {
    try {
      await this.store.remove(id);
      this.toast.success(this.ro.vendors.deletedToast);
    } catch (cause) {
      this.toast.error(appErrorMessage(cause, this.ro));
    }
  }

  /** Deschide meniul contextual al rândului. */
  protected openRowMenu(event: MouseEvent, entry: VendorSummary): void {
    this.rowMenu.set([
      {
        label: this.ro.vendors.editButton,
        icon: 'pi pi-pencil',
        command: () => this.openEdit(entry),
      },
      {
        label: this.ro.vendors.deleteButton,
        icon: 'pi pi-trash',
        command: () => this.deleteVendor(entry),
      },
    ]);
  }

  /** Eticheta numărului de cheltuieli al unui furnizor. */
  protected expenseCountLabel(count: number): string {
    if (count === 0) {
      return '0';
    }
    const word: string =
      count === 1 ? this.ro.vendors.expensesCountOne : this.ro.vendors.expensesCountMany;
    return `${count} ${word}`;
  }

  /** Câmpul de căutare pentru focusarea cu mod+F. */
  protected registerSearch(el: HTMLInputElement): void {
    this.searchInput = el;
  }

  /** Pune focusul pe câmpul de căutare. */
  protected focusSearch(): void {
    this.searchInput?.focus();
  }

  /** Verifică dacă un furnizor se potrivește textului căutat. */
  private matches(entry: VendorSummary, query: string): boolean {
    const vendor = entry.vendor;
    return (
      vendor.name.toLocaleLowerCase('ro').includes(query) ||
      (vendor.phone?.toLocaleLowerCase('ro').includes(query) ?? false) ||
      (vendor.email?.toLocaleLowerCase('ro').includes(query) ?? false)
    );
  }
}