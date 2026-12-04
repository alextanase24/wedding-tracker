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
import { TooltipModule } from 'primeng/tooltip';
import { PaginatorModule } from 'primeng/paginator';
import { PaginatorState } from 'primeng/types/paginator';

import { appErrorMessage } from '../../core/app-error';
import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { Gift, Nomenclature } from '../../core/models';
import { EventContextService } from '../../core/services/event-context.service';
import { ShortcutService } from '../../core/services/shortcut.service';
import { ToastService } from '../../core/services/toast.service';
import {
  GiftGroup,
  GiftsStore,
  GiftRow,
} from '../../core/gifts.store';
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
import { GiftDialog, GiftFormValue } from './gift-dialog/gift-dialog';

/** Pauza de tastare după care pornește cererea de căutare. */
const SEARCH_DEBOUNCE_MS = 200;

/** Pagina Cadouri: totaluri, listă pe evenimente, filtre, selecție multiplă și foaia de cadou. */
@Component({
  selector: 'app-gifts',
  imports: [
    FormsModule,
    Checkbox,
    Menu,
    Select,
    Skeleton,
    TableModule,
    Field,
    PaginatorModule,
    TooltipModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './gifts.html',
  styleUrl: './gifts.css',
})
export class Gifts {
  private readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  protected readonly store: GiftsStore = inject(GiftsStore);
  protected readonly eventContext: EventContextService = inject(EventContextService);
  protected readonly shortcuts: ShortcutService = inject(ShortcutService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly dialogs: DialogService = inject(DialogService);

  /** Textul căutat, legat de bara de filtre. */
  protected readonly searchText = model<string>('');

  /** `true` când panoul de filtre avansate este deschis. */
  protected readonly filtersOpen = signal<boolean>(false);

  /** Opțiunile de tip pentru selectoarele de filtru. */
  protected readonly typeOptions: Signal<readonly GiftSelectOption[]> = computed(() =>
    this.store.types().map((item: Nomenclature) => ({ value: item.id, label: item.label })),
  );

  /** Grupurile vizibile, cu starea de restrângere pe poziție. */
  protected readonly visibleGroups: Signal<readonly VisibleGiftGroup[]> = computed(() => {
    const collapsed: ReadonlySet<number> = this.collapsedState();
    const groups: readonly GiftGroup[] = this.store.groupedView();
    // Fiecare rând poartă indexul grupului sursă; pagina e regrupată pe el.
    const page: readonly { row: GiftRow; group: number }[] = slicePage(
      this.allRows(),
      this.paginatorFirst(),
      this.pageSize(),
    );
    return regroupPage(page).map((bucket, index: number) => {
      const source: GiftGroup = groups[bucket.key] ?? { eventId: null, name: '', rows: [] };
      return {
        group: { eventId: source.eventId, name: source.name, rows: bucket.rows },
        collapsed: collapsed.has(index),
      };
    });
  });

  /** Rândurile tabelului: antete de grup și cadouri, în ordinea paginii. */
  protected readonly tableRows: Signal<readonly GiftTableEntry[]> = computed(() => {
    const entries: GiftTableEntry[] = [];
    this.visibleGroups().forEach((entry: VisibleGiftGroup, index: number) => {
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
  private readonly allRows: Signal<readonly { row: GiftRow; group: number }[]> = computed(() =>
    this.store.groupedView().flatMap((group: GiftGroup, index: number) =>
      group.rows.map((row: GiftRow) => ({ row, group: index })),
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
    this.store.groupedView().some((group: GiftGroup) => group.rows.length > 0),
  );

  /** `true` când există cadouri selectate. */
  protected readonly hasSelection: Signal<boolean> = computed(() => this.selectedIds().size > 0);

  /** Numărul de cadouri selectate. */
  protected readonly selectedCount: Signal<number> = computed(() => this.selectedIds().size);

  /** Meniul contextual al rândului (mulțumire, editare, ștergere). */
  protected readonly rowMenu = model<MenuItem[]>([]);

  private readonly collapsedState = signal<ReadonlySet<number>>(new Set<number>());
  private readonly selectedState = signal<ReadonlySet<number>>(new Set<number>());

  /** Identificatorii cadourilor selectate. */
  protected readonly selectedIds: Signal<ReadonlySet<number>> = this.selectedState.asReadonly();

  /** Eticheta filtrelor active, afișată pe butonul „Filtre”. */
  protected readonly activeFilterCount: Signal<number> = computed(() => {
    let count = 0;
    if (this.store.typeFilter() !== null) count += 1;
    return count;
  });

  /** Combinația afișată pentru căutare (mod+F). */
  protected readonly searchKeyshortcuts = computed<string>(() =>
    this.shortcuts.ariaKeyshortcuts({ key: 'f', mod: true }),
  );

  /** Combinația afișată pentru cadou nou (mod+N). */
  protected readonly newKeyshortcuts = computed<string>(() =>
    this.shortcuts.ariaKeyshortcuts({ key: 'n', mod: true }),
  );

  private searchInput: HTMLInputElement | null = null;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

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
    void this.store.setTypeFilter(null);
  }

  /** Schimbă filtrul de tip. */
  protected onTypeFilter(value: number | null): void {
    this.pageFirst.set(0);
    void this.store.setTypeFilter(value);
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

  /** Reîncarcă cadourile de la backend. */
  protected refresh(): void {
    void this.store.load();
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

  /** Comută selecția unui cadou. */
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
  protected onRowClick(event: MouseEvent, gift: Gift): void {
    const target: HTMLElement | null =
      event.target instanceof HTMLElement ? event.target : null;
    if (target?.closest('button, a, input, label, p-checkbox, p-select, p-menu')) {
      return;
    }
    this.toggleSelection(gift.id, !this.selectedIds().has(gift.id));
  }

  /** Golește selecția. */
  protected clearSelection(): void {
    this.selectedState.set(new Set<number>());
  }

  /** Șterge cadourile selectate (cu acțiune de anulare în store). */
  protected deleteSelected(): void {
    const ids: readonly number[] = [...this.selectedIds()];
    if (ids.length === 0) {
      return;
    }
    this.clearSelection();
    void this.deleteWithToast(ids);
  }

  /** Șterge logic cadourile date și afișează eroarea, dacă apare, ca notificare. */
  private async deleteWithToast(ids: readonly number[]): Promise<void> {
    try {
      await this.store.softDelete(ids);
    } catch (cause) {
      this.toast.error(appErrorMessage(cause, this.ro));
    }
  }

  /** Deschide foaia de creare. */
  protected openCreate(): void {
    void this.dialogs.open<GiftFormValue>(GiftDialog, {
      heading: this.ro.gifts.createTitle,
      data: { gift: null, defaultEventId: this.eventContext.selectedId() },
    });
  }

  /** Deschide foaia de editare pentru un cadou. */
  protected openEdit(gift: Gift): void {
    void this.dialogs.open<GiftFormValue>(GiftDialog, {
      heading: this.ro.gifts.editTitle,
      data: { gift, defaultEventId: this.eventContext.selectedId() },
    });
  }

  /** Șterge un cadou (cu acțiune de anulare). */
  protected deleteGift(gift: Gift): void {
    void this.deleteWithToast([gift.id]);
  }

  /** Deschide meniul contextual al rândului. */
  protected openRowMenu(event: MouseEvent, gift: Gift): void {
    this.rowMenu.set([
      {
        label: this.ro.gifts.editButton,
        icon: 'pi pi-pencil',
        command: () => this.openEdit(gift),
      },
      {
        label: this.ro.gifts.deleteButton,
        icon: 'pi pi-trash',
        command: () => this.deleteGift(gift),
      },
    ]);
  }

  /** Gestionează tasta Delete pentru a șterge cadourile selectate. */
  protected onTableKeydown(event: KeyboardEvent): void {
    if (event.key === 'Delete' && this.hasSelection()) {
      event.preventDefault();
      this.deleteSelected();
    }
  }

  /** Eticheta tipului cadoului. */
  protected typeText(row: GiftRow): string {
    const type: Nomenclature | undefined = this.store.types().find(
      (item: Nomenclature) => item.id === row.gift.giftTypeId,
    );
    return type?.label ?? '';
  }

  /** Câmpul de căutare pentru focusarea cu mod+F. */
  protected registerSearch(el: HTMLInputElement): void {
    this.searchInput = el;
  }

  /** Pune focusul pe câmpul de căutare. */
  protected focusSearch(): void {
    this.searchInput?.focus();
  }
}

/** O opțiune pentru selectoarele PrimeNG (valoare + etichetă). */
interface GiftSelectOption {
  readonly value: number | string | null;
  readonly label: string;
}

/** Un grup vizibil, cu starea sa de restrângere. */
interface VisibleGiftGroup {
  readonly group: GiftGroup;
  readonly collapsed: boolean;
}

/** O intrare de tabel: antet de grup sau cadou. */
type GiftTableEntry =
  | {
      readonly kind: 'group';
      readonly index: number;
      readonly group: GiftGroup;
      readonly collapsed: boolean;
    }
  | { readonly kind: 'row'; readonly row: GiftRow };