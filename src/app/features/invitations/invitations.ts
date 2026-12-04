import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  model,
  signal,
  Signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Checkbox } from 'primeng/checkbox';
import { Menu } from 'primeng/menu';
import { MenuItem } from 'primeng/api';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { TooltipModule } from 'primeng/tooltip';
import { PaginatorModule } from 'primeng/paginator';
import { PaginatorState } from 'primeng/types/paginator';

import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { EventContextService } from '../../core/services/event-context.service';
import { ShortcutService } from '../../core/services/shortcut.service';
import { Nomenclature } from '../../core/models';
import { InvitationGroup, InvitationRow, InvitationsStore } from '../../core/invitations.store';
import { formatDate } from '../../shared/util/date.util';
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
import { InvitationDialog, InvitationFormValue } from './invitation-dialog/invitation-dialog';

/** Pagina Invitații: rânduri invitat × eveniment, grupate pe evenimente. */
@Component({
  selector: 'app-invitations',
  imports: [
    FormsModule,
    RouterLink,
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
  templateUrl: './invitations.html',
  styleUrl: './invitations.css',
})
export class Invitations {
  private readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }
  protected readonly store: InvitationsStore = inject(InvitationsStore);
  protected readonly eventContext: EventContextService = inject(EventContextService);
  protected readonly shortcuts: ShortcutService = inject(ShortcutService);
  private readonly dialogs: DialogService = inject(DialogService);

  /** Textul căutat, legat de bara de filtre. */
  protected readonly searchText = model<string>('');

  /** `true` când panoul de filtre avansate este deschis. */
  protected readonly filtersOpen = signal<boolean>(false);

  /** Opțiunile pentru selectorul de canal al filtrului. */
  protected readonly channelOptions: Signal<readonly SelectOption[]> = computed(() =>
    this.toOptions(this.store.nomenclatures().channels),
  );

  /** Grupurile afișate (doar când nu este selectat un eveniment). */
  protected readonly groups = this.store.groupedView;
  /** Rândurile plate (când este selectat un eveniment). */
  protected readonly flatRows = this.store.rows;

  /** Rândurile plate, frâinate la pagina curentă (când este selectat un eveniment). */
  protected readonly pagedFlatRows: Signal<readonly InvitationRow[]> = computed(() =>
    slicePage(this.store.rows(), this.paginatorFirst(), this.pageSize()),
  );

  /** Grupurile paginii curente, reconstruite din rândurile consecutive (fără eveniment selectat). */
  protected readonly pagedGroups: Signal<readonly InvitationGroup[]> = computed(() => {
    const groups: readonly InvitationGroup[] = this.store.groupedView();
    // Fiecare rând poartă indexul grupului sursă; pagina e regrupată pe el.
    const page: readonly { row: InvitationRow; group: number }[] = slicePage(
      this.groupedRows(),
      this.paginatorFirst(),
      this.pageSize(),
    );
    return regroupPage(page).map((bucket) => {
      const source: InvitationGroup | undefined = groups[bucket.key];
      const first: InvitationRow | undefined = bucket.rows[0];
      return {
        eventId: source?.eventId ?? first?.invitation.eventId ?? 0,
        name: source?.name ?? first?.event.name ?? '',
        undated: source?.undated ?? false,
        rows: bucket.rows,
      };
    });
  });

  /** Toate rândurile grupate, în ordinea evenimentelor (pentru paginare). */
  private readonly groupedRows: Signal<readonly { row: InvitationRow; group: number }[]> =
    computed(() =>
      this.store.groupedView().flatMap((group: InvitationGroup, index: number) =>
        group.rows.map((row: InvitationRow) => ({ row, group: index })),
      ),
    );

  /** Numărul de coloane ale tabelului, în funcție de modul de afișare. */
  protected readonly colCount: Signal<number> = computed(() =>
    this.eventContext.selectedId() === null ? 9 : 8,
  );

  /** Rândurile tabelului: antete de grup (modul grupat) și invitații. */
  protected readonly tableRows: Signal<readonly InvitationTableEntry[]> = computed(() => {
    if (this.eventContext.selectedId() !== null) {
      return this.pagedFlatRows().map((row: InvitationRow) => ({ kind: 'row', row }));
    }
    const entries: InvitationTableEntry[] = [];
    for (const group of this.pagedGroups()) {
      entries.push({ kind: 'group', group });
      for (const row of group.rows) {
        entries.push({ kind: 'row', row });
      }
    }
    return entries;
  });

  /** Totalul de rânduri (pentru paginator), identic în ambele moduri. */
  protected readonly totalRows: Signal<number> = computed(() => this.store.rows().length);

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
  protected readonly hasRows: Signal<boolean> = computed(() => this.store.rows().length > 0);
  /** `true` când există invitații selectate (peste grupuri). */
  protected readonly hasSelection: Signal<boolean> = computed(() => this.selectedIds().size > 0);
  /** Numărul de invitații selectate. */
  protected readonly selectedCount: Signal<number> = computed(() => this.selectedIds().size);
  /** Numărul total de invitații afișate. */
  protected readonly totalCount: Signal<number> = computed(() => this.store.rows().length);

  /** Chipurile de status cu numărul lor, în ordinea nomenclatorului. */
  protected readonly statusChips: Signal<readonly StatusChip[]> = computed(() => {
    const counts: ReadonlyMap<number, number> = this.store.statusCounts();
    const active: ReadonlySet<number> = this.store.statusFilter();
    return this.store.nomenclatures().statuses.map((item: Nomenclature) => ({
      id: item.id,
      label: item.label,
      color: item.color,
      count: counts.get(item.id) ?? 0,
      active: active.has(item.id),
    }));
  });

  /** `true` când există filtre de status active. */
  protected readonly hasStatusFilter: Signal<boolean> = computed(
    () => this.store.statusFilter().size > 0,
  );

  /** Eticheta filtrelor active, afișată pe butonul „Filtre”. */
  protected readonly activeFilterCount: Signal<number> = computed(() => {
    let count = 0;
    if (this.store.channelFilter() !== null) count += 1;
    if (this.store.dueOnly()) count += 1;
    return count;
  });

  /** Combinația afișată pentru căutare (mod+F). */
  protected readonly searchKeyshortcuts = computed<string>(() =>
    this.shortcuts.ariaKeyshortcuts({ key: 'f', mod: true }),
  );

  /** Meniul contextual al rândului. */
  protected readonly rowMenu = model<MenuItem[]>([]);

  private readonly selectedState = signal<ReadonlySet<number>>(new Set<number>());
  /** Identificatorii invitațiilor selectate. */
  protected readonly selectedIds: Signal<ReadonlySet<number>> = this.selectedState.asReadonly();

  private searchInput: HTMLInputElement | null = null;

  constructor() {
    void this.store.load();
    this.registerShortcuts();
  }

  /** Înregistrează scurtăturile paginii și le retrage la distrugere. */
  private registerShortcuts(): void {
    const unregister: (() => void)[] = [
      this.shortcuts.register({ key: 'f', mod: true }, () => this.focusSearch()),
    ];
    inject(DestroyRef).onDestroy(() => {
      for (const off of unregister) {
        off();
      }
    });
  }

  /** Data de memento formatată `dd.MM.yyyy`, sau `—` când lipsește. */
  protected remindLabel(remindOn: string | null): string {
    return formatDate(remindOn);
  }

  /** Data trimiterii formatată `dd.MM.yyyy`, sau `—` când lipsește. */
  protected sentLabel(row: InvitationRow): string {
    return formatDate(row.invitation.sentOn);
  }

  /** Data răspunsului formatată `dd.MM.yyyy`, sau `—` când lipsește. */
  protected respondedLabel(row: InvitationRow): string {
    return formatDate(row.invitation.respondedOn);
  }

  /** Setează elementul de căutare. */
  protected registerSearch(el: HTMLInputElement): void {
    this.searchInput = el;
  }

  /** Pune focusul pe câmpul de căutare. */
  protected focusSearch(): void {
    this.searchInput?.focus();
  }

  /** Setează textul căutat. */
  protected onSearch(value: string): void {
    this.searchText.set(value);
    this.pageFirst.set(0);
    this.store.setSearch(value);
  }

  /** Deschide/închide panoul de filtre. */
  protected toggleFilters(): void {
    this.filtersOpen.update((open: boolean) => !open);
  }

  /** Șterge filtrele și textul căutat. */
  protected clearFilters(): void {
    this.searchText.set('');
    this.pageFirst.set(0);
    this.store.setSearch('');
    this.store.setChannelFilter(null);
    this.store.setDueOnly(false);
    this.store.clearStatusFilter();
  }

  /** Schimbă filtrul de canal. */
  protected onChannelFilter(value: number | null): void {
    this.pageFirst.set(0);
    this.store.setChannelFilter(value);
  }

  /** Comută filtrul „doar reamintiri scadente”. */
  protected onDueOnly(value: boolean): void {
    this.pageFirst.set(0);
    this.store.setDueOnly(value);
  }

  /** Comută filtrul unui status (chip). */
  protected toggleStatus(id: number): void {
    this.pageFirst.set(0);
    this.store.toggleStatusFilter(id);
  }

  /** Golește filtrele de status. */
  protected clearStatus(): void {
    this.pageFirst.set(0);
    this.store.clearStatusFilter();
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

  /** Reîncarcă invitațiile de la backend. */
  protected refresh(): void {
    void this.store.load();
  }

  /** Comută selecția unei invitații. */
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
  protected onRowClick(event: MouseEvent, row: InvitationRow): void {
    const target: HTMLElement | null =
      event.target instanceof HTMLElement ? event.target : null;
    if (target?.closest('button, a, input, label, p-checkbox, p-select, p-menu')) {
      return;
    }
    this.toggleSelection(row.invitation.id, !this.selectedIds().has(row.invitation.id));
  }

  /** Selectează sau deselectează invitațiile unui grup. */
  protected toggleGroup(groupId: number, rows: readonly InvitationRow[], checked: boolean): void {
    this.selectedState.update((current: ReadonlySet<number>) => {
      const next = new Set<number>(current);
      for (const row of rows) {
        if (checked) {
          next.add(row.invitation.id);
        } else {
          next.delete(row.invitation.id);
        }
      }
      return next;
    });
  }

  /** `true` dacă toate invitațiile grupului sunt selectate. */
  protected groupAllSelected(rows: readonly InvitationRow[]): boolean {
    return rows.length > 0 && rows.every((row: InvitationRow) => this.selectedIds().has(row.invitation.id));
  }

  /** `true` dacă o parte din invitațiile grupului sunt selectate. */
  protected groupPartial(rows: readonly InvitationRow[]): boolean {
    const selected: number = rows.filter((row: InvitationRow) =>
      this.selectedIds().has(row.invitation.id),
    ).length;
    return selected > 0 && selected < rows.length;
  }

  /** Golește selecția. */
  protected clearSelection(): void {
    this.selectedState.set(new Set<number>());
  }

  /** Deschide foaia de editare pentru un rând. */
  protected openEdit(row: InvitationRow): void {
    void this.dialogs.open<InvitationFormValue>(InvitationDialog, {
      heading: this.ro.invitations.editTitle,
      data: { row },
    });
  }

  /** Deschide meniul contextual al rândului. */
  protected openRowMenu(event: MouseEvent, row: InvitationRow): void {
    this.rowMenu.set([
      {
        label: this.ro.invitations.editButton,
        icon: 'pi pi-pencil',
        command: () => this.openEdit(row),
      },
    ]);
  }

  /** Gestionează Enter pe rând pentru deschiderea foii. */
  protected onRowKeydown(event: KeyboardEvent, row: InvitationRow): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.openEdit(row);
    }
  }

  /** Determină severitatea `p-tag` în funcție de culoarea hex. */
  protected severityFromColor(
    color: string | null,
  ): 'success' | 'info' | 'warn' | 'danger' | 'secondary' {
    if (color === null) {
      return 'secondary';
    }
    const hex: string = color.replace('#', '');
    if (hex.length !== 6) {
      return 'info';
    }
    const r: number = parseInt(hex.slice(0, 2), 16);
    const g: number = parseInt(hex.slice(2, 4), 16);
    const b: number = parseInt(hex.slice(4, 6), 16);
    if (g > r && g > b) {
      return 'success';
    }
    if (r > g && r > b) {
      return 'danger';
    }
    if (b > r && b > g) {
      return 'info';
    }
    return 'warn';
  }

  /** Eticheta unui nomenclator după identificator. */
  protected labelFor(list: readonly Nomenclature[], id: number | null): string {
    if (id === null) {
      return '';
    }
    return list.find((item: Nomenclature) => item.id === id)?.label ?? '';
  }

  /** Culoarea unui nomenclator după identificator. */
  protected colorFor(list: readonly Nomenclature[], id: number | null): string | null {
    if (id === null) {
      return null;
    }
    return list.find((item: Nomenclature) => item.id === id)?.color ?? null;
  }

  /** `true` dacă invitația are memento scadent. */
  protected isDue(row: InvitationRow): boolean {
    return this.store.isReminderDue(row.invitation);
  }

  /** Statusurile scadente sunt cele cu cod `sent` sau `unconfirmed`. */
  protected isDueStatus(id: number): boolean {
    const code: string =
      this.store.nomenclatures().statuses.find((item: Nomenclature) => item.id === id)?.code ?? '';
    return code === 'sent' || code === 'unconfirmed';
  }

  /** Numele afișat al invitatului, fără spații de la capete. */
  protected nameOf(row: InvitationRow): string {
    return row.guest.displayName.trim();
  }

  /** Eticheta numărului de invitații dintr-un grup. */
  protected countLabel(count: number): string {
    return count === 1 ? this.ro.invitations.countOne : this.ro.invitations.countMany;
  }

  /** Transformă o listă de nomenclatoare în opțiuni de select. */
  private toOptions(list: readonly Nomenclature[]): readonly SelectOption[] {
    return list.map((item: Nomenclature) => ({ value: item.id, label: item.label }));
  }
}

/** O opțiune pentru selectoarele PrimeNG (valoare + etichetă). */
interface SelectOption {
  readonly value: number;
  readonly label: string;
}

/** Un chip de status cu numărul său și starea de filtrare. */
interface StatusChip {
  readonly id: number;
  readonly label: string;
  readonly color: string | null;
  readonly count: number;
  readonly active: boolean;
}

/** O intrare de tabel: antet de eveniment sau invitație. */
type InvitationTableEntry =
  | { readonly kind: 'group'; readonly group: InvitationGroup }
  | { readonly kind: 'row'; readonly row: InvitationRow };