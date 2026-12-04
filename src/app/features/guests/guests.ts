import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  model,
  signal,
  Signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Checkbox } from 'primeng/checkbox';
import { Menu } from 'primeng/menu';
import { MenuItem } from 'primeng/api';
import { PaginatorModule } from 'primeng/paginator';
import { PaginatorState } from 'primeng/types/paginator';
import { Select } from 'primeng/select';
import { Skeleton } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { Tag } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';

import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { ApiService } from '../../core/api.service';
import { appErrorMessage } from '../../core/app-error';
import { EventContextService } from '../../core/services/event-context.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ShortcutService } from '../../core/services/shortcut.service';
import { ToastService } from '../../core/services/toast.service';
import { Event, Guest, Invitation, Nomenclature } from '../../core/models';
import { GuestGroup, GuestRow, GuestsStore } from '../../core/guests.store';
import { DialogService } from '../../shared/dialog/dialog.service';
import { Field } from '../../shared/ui/field/field';
import {
  clampPageFirst,
  pageSizeOptions,
  pageSizeSelectOptions,
  PageSizeSelectOption,
  rangeText,
} from '../../shared/ui/page-slice';
import { GuestDialog, GuestFormValue } from './guest-dialog/guest-dialog';
import { GuestInvitationsBadge } from './guest-invitations-badge';
import { HouseholdNameDialog, HouseholdNameDialogData } from './household-name-dialog';

/** Pauza de tastare după care pornește cererea de căutare. */
const SEARCH_DEBOUNCE_MS = 200;

/** Pagina Invitați: listă pe gospodării, filtre, selecție multiplă și foaia de editare. */
@Component({
  selector: 'app-guests',
  imports: [
    FormsModule,
    Checkbox,
    Menu,
    Select,
    Skeleton,
    TableModule,
    Tag,
    Field,
    TooltipModule,
    PaginatorModule,
    GuestInvitationsBadge,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './guests.html',
  styleUrl: './guests.css',
})
export class Guests {
  private readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }
  protected readonly store: GuestsStore = inject(GuestsStore);
  protected readonly eventContext: EventContextService = inject(EventContextService);
  protected readonly shortcuts: ShortcutService = inject(ShortcutService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly dialogs: DialogService = inject(DialogService);

  private readonly api: ApiService = inject(ApiService);
  private readonly confirm: ConfirmService = inject(ConfirmService);

  /** Textul căutat, legat de bara de filtre. */
  protected readonly searchText = model<string>('');

  /** `true` când panoul de filtre avansate este deschis. */
  protected readonly filtersOpen = signal<boolean>(false);

  /** Opțiunile pentru selectoarele de filtru (valoare + etichetă). */
  protected readonly typeOptions: Signal<readonly SelectOption[]> = computed(() =>
    this.toOptions(this.store.nomenclatures().types),
  );
  protected readonly sideOptions: Signal<readonly SelectOption[]> = computed(() =>
    this.toOptions(this.store.nomenclatures().sides),
  );
  protected readonly statusOptions: Signal<readonly SelectOption[]> = computed(() =>
    this.toOptions(this.store.nomenclatures().statuses),
  );
  /** Opțiunile filtrului de restricții alimentare. */
  protected readonly dietaryTagOptions: Signal<readonly SelectOption[]> = computed(() =>
    this.toOptions(this.store.nomenclatures().tags),
  );

  /** Evenimentele încărcate, folosite pentru chipurile „Invitat la”. */
  protected readonly events = this.eventContext.events;

  /** Toate rândurile principale, în ordinea afișării (pentru paginare). */
  private readonly allRows: Signal<readonly GuestRow[]> = computed(() =>
    this.store.groupedView().flatMap((group: GuestGroup) => group.rows),
  );

  /** Totalul de rânduri principale (pentru paginator). */
  protected readonly totalRows: Signal<number> = computed(() => this.allRows().length);

  /** Mărimea paginii curente pentru tabel. */
  protected readonly pageSize = signal<number>(10);

  /** Opțiunile de mărime a paginii, cu „toate” tradus. */
  protected readonly pageSizeOptions = computed(() => pageSizeOptions(this.ro.common.all));

  /** Indexul primei înregistrări pe pagina curentă. */
  protected readonly pageFirst = signal<number>(0);

  /** Prima înregistrare afișată, frânată la ultima pagină validă. */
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

  /** Grupurile paginii curente, regrupate pe gospodării (fără grupurile goale). */
  protected readonly visibleGroups: Signal<readonly VisibleGroup[]> = computed(() => {
    const collapsed: ReadonlySet<number | null> = this.collapsedGroups();
    const page: readonly GuestRow[] = this.allRows().slice(
      this.paginatorFirst(),
      this.paginatorFirst() + this.pageSize(),
    );
    const names = new Map<number | null, string>(
      this.store.groupedView().map((group: GuestGroup) => [group.groupId, group.name]),
    );
    // Regrupăm rândurile paginii: grupurile consecutive se unesc sub un singur antet.
    const buckets: { groupId: number | null; name: string; rows: GuestRow[] }[] = [];
    for (const row of page) {
      const groupId: number | null = row.guest.groupId;
      const last = buckets[buckets.length - 1];
      if (last && last.groupId === groupId) {
        last.rows.push(row);
        continue;
      }
      buckets.push({ groupId, name: names.get(groupId) ?? '', rows: [row] });
    }
    return buckets.map((bucket) => ({
      group: { groupId: bucket.groupId, name: bucket.name, rows: bucket.rows },
      collapsed: bucket.groupId !== null && collapsed.has(bucket.groupId),
    }));
  });

  /** Rândurile tabelului: antete de grup și rânduri de date, în ordinea paginii. */
  protected readonly tableRows: Signal<readonly GuestTableEntry[]> = computed(() => {
    const entries: GuestTableEntry[] = [];
    for (const entry of this.visibleGroups()) {
      entries.push({ kind: 'group', group: entry.group, collapsed: entry.collapsed });
      if (entry.collapsed) {
        continue;
      }
      for (const row of entry.group.rows) {
        entries.push({ kind: 'row', row });
        for (const plusOne of row.plusOnes) {
          entries.push({ kind: 'plusone', plusOne });
        }
      }
    }
    return entries;
  });

  /** `true` când există cel puțin un grup cu rânduri afișate. */
  protected readonly hasRows: Signal<boolean> = computed(() =>
    this.store.groupedView().some((group: GuestGroup) => group.rows.length > 0),
  );

  /** `true` când există invitați selectați (peste grupuri). */
  protected readonly hasSelection: Signal<boolean> = computed(() => this.selectedIds().size > 0);

  /** Numărul de invitați selectați. */
  protected readonly selectedCount: Signal<number> = computed(() => this.selectedIds().size);

  /** `true` dacă toți invitații vizibili sunt selectați. */
  protected readonly allSelected: Signal<boolean> = computed(() => {
    const ids: readonly number[] = this.visibleGuestIds();
    return ids.length > 0 && ids.every((id: number) => this.selectedIds().has(id));
  });

  /** Selecție parțială: stare indeterminată pentru bifarea „selectează tot”. */
  protected readonly partialSelection: Signal<boolean> = computed(() => {
    const ids: readonly number[] = this.visibleGuestIds();
    const selected: number = ids.filter((id: number) => this.selectedIds().has(id)).length;
    return selected > 0 && selected < ids.length;
  });

  /** Meniul contextual al rândului (editează/adaugă însoțitor/șterge). */
  protected readonly rowMenu = model<MenuItem[]>([]);
  /** Meniul contextual al gospodăriei (redenumește/șterge). */
  protected readonly groupMenu = model<MenuItem[]>([]);

  private readonly collapsedState = signal<ReadonlySet<number | null>>(new Set<number | null>());
  private readonly selectedState = signal<ReadonlySet<number>>(new Set<number>());
  /** Invitațiile cache-uite pentru fiecare invitat, citite de badge-urile rândului. */
  protected readonly statusByGuest = signal<ReadonlyMap<number, readonly Invitation[]>>(new Map());
  /** Invitațiile deja cerute (inclusiv cele eșuate), ca o eroare să nu pornească cereri în buclă. */
  private readonly invitationsRequested = new Set<number>();

  /** Identificatorii invitaților selectați. */
  protected readonly selectedIds: Signal<ReadonlySet<number>> = this.selectedState.asReadonly();
  /** Grupurile restrânse. */
  protected readonly collapsedGroups: Signal<ReadonlySet<number | null>> =
    this.collapsedState.asReadonly();

  /** Eticheta filtrelor active, afișată pe butonul „Filtre”. */
  protected readonly activeFilterCount: Signal<number> = computed(() => {
    let count = 0;
    if (this.store.guestTypeFilter() !== null) count += 1;
    if (this.store.sideFilter() !== null) count += 1;
    if (this.store.statusFilter() !== null) count += 1;
    if (this.store.dietaryTagFilter() !== null) count += 1;
    return count;
  });

  /** Combinația afișată pentru căutare (mod+F). */
  protected readonly searchKeyshortcuts = computed<string>(() =>
    this.shortcuts.ariaKeyshortcuts({ key: 'f', mod: true }),
  );

  private searchInput: HTMLInputElement | null = null;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly newKeyshortcuts = computed<string>(() =>
    this.shortcuts.ariaKeyshortcuts({ key: 'n', mod: true }),
  );

  constructor() {
    void this.store.load();
    this.registerShortcuts();
    // Invitațiile rândurilor vizibile se preîncarcă aici, nu din template.
    effect(() => this.prefetchInvitations());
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
    void this.store.setGuestTypeFilter(null);
    void this.store.setSideFilter(null);
    void this.store.setStatusFilter(null);
    void this.store.setDietaryTagFilter(null);
  }

  /** Schimbă filtrul de tip. */
  protected onTypeFilter(value: number | null): void {
    this.pageFirst.set(0);
    void this.store.setGuestTypeFilter(value);
  }

  /** Schimbă filtrul de parte. */
  protected onSideFilter(value: number | null): void {
    this.pageFirst.set(0);
    void this.store.setSideFilter(value);
  }

  /** Schimbă filtrul de status. */
  protected onStatusFilter(value: number | null): void {
    this.pageFirst.set(0);
    void this.store.setStatusFilter(value);
  }

  /** Schimbă filtrul de restricții alimentare. */
  protected onDietaryTagFilter(value: number | null): void {
    this.pageFirst.set(0);
    void this.store.setDietaryTagFilter(value);
  }

  /** Schimbă criteriul de sortare. */
  protected onSort(value: string): void {
    this.pageFirst.set(0);
    void this.store.setSort(value);
  }

  /** Reîncarcă invitații de la backend, ca la încărcarea paginii. */
  protected refresh(): void {
    // Reîmprospătarea reîncearcă și invitațiile care au eșuat.
    this.invitationsRequested.clear();
    void this.store.load();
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

  /** Editează invitatul selectat (doar când selecția e singulară). */
  protected editSelected(): void {
    const guest: Guest | undefined = this.singleSelected();
    if (guest) {
      this.openEdit(guest);
    }
  }

  /** Adaugă rapid un însoțitor invitatului selectat (selecție singulară). */
  protected addPlusOneSelected(): void {
    const guest: Guest | undefined = this.singleSelected();
    if (guest) {
      void this.quickAddPlusOne(guest);
    }
  }

  /** Invitatul selectat când selecția conține exact un rând. */
  private singleSelected(): Guest | undefined {
    if (this.selectedIds().size !== 1) {
      return undefined;
    }
    const [id]: readonly number[] = [...this.selectedIds()];
    return this.store.guests().find((guest: Guest) => guest.id === id);
  }

  /** Comută restrângerea unui grup. */
  protected toggleGroup(groupId: number | null): void {
    if (groupId === null) {
      return;
    }
    this.collapsedState.update((current: ReadonlySet<number | null>) => {
      const next = new Set<number | null>(current);
      if (next.has(groupId)) {
        next.delete(groupId);
      } else {
        next.add(groupId);
      }
      return next;
    });
  }

  /** Comută selecția unui invitat. */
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
  protected onRowClick(event: MouseEvent, guest: Guest): void {
    const target: HTMLElement | null =
      event.target instanceof HTMLElement ? event.target : null;
    if (target?.closest('button, a, input, label, p-checkbox, p-select, p-menu')) {
      return;
    }
    this.toggleSelection(guest.id, !this.selectedIds().has(guest.id));
  }

  /** Selectează sau deselectează toți invitații vizibili. */
  protected toggleAll(checked: boolean): void {
    this.selectedState.update((current: ReadonlySet<number>) => {
      const next = new Set<number>(current);
      for (const id of this.visibleGuestIds()) {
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

  /** Șterge invitații selectați (cu acțiune de anulare în store). */
  protected deleteSelected(): void {
    const ids: readonly number[] = [...this.selectedIds()];
    if (ids.length === 0) {
      return;
    }
    this.clearSelection();
    void this.deleteWithToast(ids);
  }

  /** Etichetele restricțiilor unui invitat, în ordinea nomenclatorului. */
  protected dietaryTagChips(guest: Guest): readonly string[] {
    const labels = new Map<number, string>(
      this.store.nomenclatures().tags.map((tag: Nomenclature) => [tag.id, tag.label]),
    );
    return guest.dietaryTagIds
      .map((id: number) => labels.get(id))
      .filter((label: string | undefined): label is string => label !== undefined);
  }

  /** Șterge logic invitații dați și afișează eroarea, dacă apare, ca notificare. */
  private async deleteWithToast(ids: readonly number[]): Promise<void> {
    try {
      await this.store.softDelete(ids);
    } catch (cause) {
      this.toast.error(appErrorMessage(cause, this.ro));
    }
  }

  /** Deschide foaia de creare. */
  protected openCreate(): void {
    void this.dialogs.open<GuestFormValue>(GuestDialog, {
      heading: this.ro.guests.createTitle,
      data: { guest: null, defaultEventIds: this.defaultEventIds() },
    });
  }

  /** Deschide foaia de editare pentru un invitat. */
  protected openEdit(guest: Guest): void {
    void this.dialogs.open<GuestFormValue>(GuestDialog, {
      heading: this.ro.guests.editTitle,
      data: { guest, defaultEventIds: this.defaultEventIds() },
    });
  }

  /** Șterge un invitat (cu confirmare și anulare). */
  protected deleteGuest(guest: Guest): void {
    void this.confirm
      .confirm({ message: this.ro.guests.deleteGuestMessage, danger: true })
      .then((ok: boolean) => {
        if (ok) {
          void this.deleteWithToast([guest.id]);
        }
      });
  }

  /** Deschide meniul contextual al rândului. */
  protected openRowMenu(event: MouseEvent, guest: Guest): void {
    this.rowMenu.set([
      {
        label: this.ro.guests.editButton,
        icon: 'pi pi-pencil',
        command: () => this.openEdit(guest),
      },
      {
        label: this.ro.guests.addPlusOne,
        icon: 'pi pi-user-plus',
        command: () => void this.quickAddPlusOne(guest),
      },
      {
        label: this.ro.guests.deleteButton,
        icon: 'pi pi-trash',
        command: () => this.deleteGuest(guest),
      },
    ]);
  }

  /** Deschide meniul rândului de însoțitor: editare și ștergere. */
  protected openPlusOneMenu(plusOne: Guest): void {
    this.rowMenu.set([
      {
        label: this.ro.guests.editButton,
        icon: 'pi pi-pencil',
        command: () => this.openEdit(plusOne),
      },
      {
        label: this.ro.guests.deleteButton,
        icon: 'pi pi-trash',
        command: () => this.deleteGuest(plusOne),
      },
    ]);
  }

  /** Adaugă rapid un însoțitor invitatului dat, cu notificare de succes. */
  private async quickAddPlusOne(guest: Guest): Promise<void> {
    try {
      await this.api.guestsCreatePlusOne(guest.id, null);
      await this.store.load();
      this.toast.success(this.ro.guests.plusOneCreatedToast);
    } catch (cause) {
      this.toast.error(appErrorMessage(cause, this.ro));
    }
  }

  /** Deschide meniul contextual al grupului. */
  protected openGroupMenu(event: MouseEvent, group: GuestGroup): void {
    if (group.groupId === null) {
      return;
    }
    const id: number = group.groupId;
    this.groupMenu.set([
      {
        label: this.ro.guests.renameHousehold,
        icon: 'pi pi-pencil',
        command: () => void this.renameGroup(id),
      },
      {
        label: this.ro.guests.deleteHousehold,
        icon: 'pi pi-trash',
        command: () => void this.deleteGroup(id),
      },
    ]);
  }

  /** Redenumește un grup într-o foaie proprie, cu validare inline. */
  private async renameGroup(id: number): Promise<void> {
    const current: Nomenclature | undefined = this.store
      .nomenclatures()
      .groups.find((group: Nomenclature) => group.id === id);
    const name: string | null = await this.dialogs.open<string, HouseholdNameDialogData>(
      HouseholdNameDialog,
      {
        heading: this.ro.guests.renameHouseholdTitle,
        data: { name: current?.label ?? '' },
      },
    );
    if (name === null) {
      return;
    }
    try {
      await this.store.renameGroup(id, name);
    } catch (cause) {
      this.toast.error(appErrorMessage(cause, this.ro));
    }
  }

  /** Șterge un grup după confirmare; membrii rămân fără grup. */
  private async deleteGroup(id: number): Promise<void> {
    const ok: boolean = await this.confirm.confirm({
      message: this.ro.guests.deleteHouseholdMessage,
      danger: true,
    });
    if (!ok) {
      return;
    }
    try {
      await this.store.deleteGroup(id);
    } catch (cause) {
      this.toast.error(appErrorMessage(cause, this.ro));
    }
  }

  /** Gestionează tasta Delete pentru a șterge invitații selectați. */
  protected onTableKeydown(event: KeyboardEvent): void {
    if (event.key === 'Delete' && this.hasSelection()) {
      event.preventDefault();
      this.deleteSelected();
    }
  }

  /** Întoarce eticheta unui nomenclator după identificator. */
  protected labelFor(list: readonly Nomenclature[], id: number | null): string {
    if (id === null) {
      return '';
    }
    return list.find((item: Nomenclature) => item.id === id)?.label ?? '';
  }

  /** Întoarce culoarea unui nomenclator după identificator. */
  protected colorFor(list: readonly Nomenclature[], id: number | null): string | null {
    if (id === null) {
      return null;
    }
    return list.find((item: Nomenclature) => item.id === id)?.color ?? null;
  }

  /** Chipurile evenimentelor la care este invitat un invitat. */
  protected invitedChips(guestId: number): readonly string[] {
    const events: readonly Event[] = this.events();
    const invitations: readonly Invitation[] = this.statusByGuest().get(guestId) ?? [];
    const ids: ReadonlySet<number> = new Set<number>(
      invitations.map((invitation: Invitation) => invitation.eventId),
    );
    return events
      .filter((event: Event) => ids.has(event.id))
      .map((event: Event) => event.name);
  }

  /**
   * Preîncarcă invitațiile rândurilor vizibile, o singură dată fiecare;
   * eșecul rămâne marcat până la o reîmprospătare explicită.
   */
  private prefetchInvitations(): void {
    const ids: number[] = [];
    for (const entry of this.visibleGroups()) {
      for (const row of entry.group.rows) {
        ids.push(row.guest.id);
        for (const plusOne of row.plusOnes) {
          ids.push(plusOne.id);
        }
      }
    }
    for (const id of ids) {
      if (this.invitationsRequested.has(id)) {
        continue;
      }
      this.invitationsRequested.add(id);
      void this.api
        .invitationsListForGuest(id)
        .then((invitations: Invitation[]) => this.cacheInvitations(id, invitations))
        .catch(() => undefined);
    }
  }

  /** Salvează invitațiile unui invitat, ca badge-urile să citească doar starea cache-uită. */
  private cacheInvitations(guestId: number, invitations: readonly Invitation[]): void {
    this.statusByGuest.update((current: ReadonlyMap<number, readonly Invitation[]>) => {
      const next = new Map<number, readonly Invitation[]>(current);
      next.set(guestId, invitations);
      return next;
    });
  }

  /** Eticheta numărului de membri al unui grup. */
  protected memberLabel(count: number): string {
    return count === 1 ? this.ro.guests.memberCountOne : this.ro.guests.membersCount;
  }

  /** Câmpul de căutare pentru focusarea cu mod+F. */
  protected registerSearch(el: HTMLInputElement): void {
    this.searchInput = el;
  }

  /** Pune focusul pe câmpul de căutare. */
  protected focusSearch(): void {
    this.searchInput?.focus();
  }

  /** Numele afișat, fără spații de la capete (apărare pentru date existente). */
  protected nameOf(guest: Guest): string {
    return guest.displayName.trim();
  }

  /** Valoarea `aria-sort` pentru o coloană sortabilă. */
  protected sortAria(column: string): 'ascending' | 'descending' | 'none' {
    return this.store.sort() === column ? 'ascending' : 'none';
  }

  /** Identificatorii invitaților vizibili (toate grupurile). */
  private visibleGuestIds(): readonly number[] {
    const ids: number[] = [];
    for (const group of this.store.groupedView()) {
      for (const row of group.rows) {
        ids.push(row.guest.id);
        for (const plusOne of row.plusOnes) {
          ids.push(plusOne.id);
        }
      }
    }
    return ids;
  }

  /** Evenimentele implicite pentru un invitat nou: doar cel selectat, sau niciunul. */
  private defaultEventIds(): readonly number[] {
    const selected: number | null = this.eventContext.selectedId();
    return selected !== null ? [selected] : [];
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

/** Un grup vizibil, cu starea sa de restrângere. */
interface VisibleGroup {
  readonly group: GuestGroup;
  readonly collapsed: boolean;
}

/** O intrare de tabel: antet de grup, rând principal sau însoțitor. */
type GuestTableEntry =
  | { readonly kind: 'group'; readonly group: GuestGroup; readonly collapsed: boolean }
  | { readonly kind: 'row'; readonly row: GuestRow }
  | { readonly kind: 'plusone'; readonly plusOne: Guest };
