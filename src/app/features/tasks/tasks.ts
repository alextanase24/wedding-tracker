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
import { Event, Nomenclature, Task } from '../../core/models';
import { EventContextService } from '../../core/services/event-context.service';
import { ShortcutService } from '../../core/services/shortcut.service';
import { ToastService } from '../../core/services/toast.service';
import {
  monthsBeforeEvent,
  TaskGroup,
  TaskGrouping,
  TaskRow,
  TasksStore,
  TaskStatusFilter,
} from '../../core/tasks.store';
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
import { TaskDialog, TaskFormValue } from './task-dialog/task-dialog';

/** Pauza de tastare după care pornește cererea de căutare. */
const SEARCH_DEBOUNCE_MS = 200;

/** Pagina Sarcini: progres, listă pe scadență sau categorie, filtre, selecție multiplă și foaia de sarcină. */
@Component({
  selector: 'app-tasks',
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
  templateUrl: './tasks.html',
  styleUrl: './tasks.css',
})
export class Tasks {
  private readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  protected readonly store: TasksStore = inject(TasksStore);
  protected readonly eventContext: EventContextService = inject(EventContextService);
  protected readonly shortcuts: ShortcutService = inject(ShortcutService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly dialogs: DialogService = inject(DialogService);

  /** Textul căutat, legat de bara de filtre. */
  protected readonly searchText = model<string>('');

  /** `true` când panoul de filtre avansate este deschis. */
  protected readonly filtersOpen = signal<boolean>(false);

  /** Opțiunile pentru selectoarele de filtru (valoare + etichetă). */
  protected readonly categoryOptions: Signal<readonly TaskSelectOption[]> = computed(() =>
    this.categoryOptionsList().map((item: Nomenclature) => ({
      value: item.id,
      label: item.label,
    })),
  );

  /** Opțiunile de stare a sarcinii, în limba activă. */
  protected readonly statusOptions: Signal<readonly TaskSelectOption[]> = computed(() => [
    { value: 'open', label: this.ro.tasks.statusOpen },
    { value: 'done', label: this.ro.tasks.statusDone },
    { value: 'all', label: this.ro.tasks.statusAll },
  ]);

  /** Opțiunile de grupare, în limba activă. */
  protected readonly groupingOptions: Signal<readonly TaskSelectOption[]> = computed(() => [
    { value: 'due', label: this.ro.tasks.groupByDue },
    { value: 'category', label: this.ro.tasks.groupByCategory },
  ]);

  /** Grupurile vizibile, cu starea de restrângere pe poziție. */
  protected readonly visibleGroups: Signal<readonly VisibleTaskGroup[]> = computed(() => {
    const collapsed: ReadonlySet<number> = this.collapsedState();
    // Grupul finalizatelor pornește restrâns, dar se poate deschide și reînchide.
    const open: ReadonlySet<number> = this.openDoneState();
    const groups: readonly TaskGroup[] = this.store.groupedView();
    const doneLabel: string = this.ro.tasks.bucket.done;
    // Fiecare rând poartă indexul grupului sursă; pagina e regrupată pe el.
    const page: readonly { row: TaskRow; group: number }[] = slicePage(
      this.allRows(),
      this.paginatorFirst(),
      this.pageSize(),
    );
    return regroupPage(page).map((bucket, index: number) => {
      const source: TaskGroup = groups[bucket.key] ?? { bucket: null, label: '', rows: [] };
      const doneGroup: boolean = source.bucket === 'done' || source.label === doneLabel;
      return {
        group: { bucket: source.bucket, label: source.label, rows: bucket.rows },
        collapsed: doneGroup ? !open.has(index) : collapsed.has(index),
        doneGroup,
      };
    });
  });

  /** Rândurile tabelului: antete de grup și sarcini, în ordinea paginii. */
  protected readonly tableRows: Signal<readonly TaskTableEntry[]> = computed(() => {
    const entries: TaskTableEntry[] = [];
    this.visibleGroups().forEach((entry: VisibleTaskGroup, index: number) => {
      entries.push({
        kind: 'group',
        index,
        group: entry.group,
        collapsed: entry.collapsed,
        doneGroup: entry.doneGroup,
      });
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
  private readonly allRows: Signal<readonly { row: TaskRow; group: number }[]> = computed(() =>
    this.store.groupedView().flatMap((group: TaskGroup, index: number) =>
      group.rows.map((row: TaskRow) => ({ row, group: index })),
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
    this.store.groupedView().some((group: TaskGroup) => group.rows.length > 0),
  );

  /** `true` când există sarcini selectate. */
  protected readonly hasSelection: Signal<boolean> = computed(() => this.selectedIds().size > 0);

  /** Numărul de sarcini selectate. */
  protected readonly selectedCount: Signal<number> = computed(() => this.selectedIds().size);

  /** Meniul contextual al rândului (finalizare, editare, ștergere). */
  protected readonly rowMenu = model<MenuItem[]>([]);

  private readonly collapsedState = signal<ReadonlySet<number>>(new Set<number>());
  private readonly openDoneState = signal<ReadonlySet<number>>(new Set<number>());
  private readonly selectedState = signal<ReadonlySet<number>>(new Set<number>());

  /** Identificatorii sarcinilor selectate. */
  protected readonly selectedIds: Signal<ReadonlySet<number>> = this.selectedState.asReadonly();

  /** Eticheta filtrelor active, afișată pe butonul „Filtre”. */
  protected readonly activeFilterCount: Signal<number> = computed(() => {
    let count = 0;
    if (this.store.categoryFilter() !== null) count += 1;
    if (this.store.status() !== 'open') count += 1;
    if (this.store.onlyOverdue()) count += 1;
    return count;
  });

  /** Combinația afișată pentru căutare (mod+F). */
  protected readonly searchKeyshortcuts = computed<string>(() =>
    this.shortcuts.ariaKeyshortcuts({ key: 'f', mod: true }),
  );

  /** Combinația afișată pentru sarcină nouă (mod+N). */
  protected readonly newKeyshortcuts = computed<string>(() =>
    this.shortcuts.ariaKeyshortcuts({ key: 'n', mod: true }),
  );

  /** Procentul rotunjit al sarcinilor finalizate. */
  protected readonly progressPercent: Signal<number> = computed(() => {
    const summary = this.store.summary();
    if (summary === null) {
      return 0;
    }
    const total: number = summary.open + summary.done;
    return total === 0 ? 0 : Math.round((summary.done / total) * 100);
  });

  /** Textul progresului, folosit ca `aria-valuetext`. */
  protected readonly progressText: Signal<string> = computed(() => {
    const summary = this.store.summary();
    const done: number = summary?.done ?? 0;
    const total: number = (summary?.open ?? 0) + done;
    return `${done} ${this.ro.tasks.progressDone} ${total} ${this.ro.tasks.progressTotal}`;
  });

  /** `true` când pagina arată evenimente diferite în rânduri. */
  protected readonly multiEvent: Signal<boolean> = computed(() => {
    const events: readonly Event[] = this.eventContext.events();
    if (this.eventContext.selectedId() === null) {
      return events.length > 1;
    }
    const ids = new Set<number>();
    for (const task of this.store.tasks()) {
      if (task.eventId !== null) {
        ids.add(task.eventId);
      }
    }
    return ids.size > 1;
  });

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
    void this.store.setCategoryFilter(null);
    void this.store.setStatus('open');
    void this.store.setOnlyOverdue(false);
  }

  /** Schimbă filtrul de categorie. */
  protected onCategoryFilter(value: number | null): void {
    this.pageFirst.set(0);
    void this.store.setCategoryFilter(value);
  }

  /** Schimbă starea filtrului. */
  protected onStatusFilter(value: TaskStatusFilter | null): void {
    this.pageFirst.set(0);
    void this.store.setStatus(value ?? 'open');
  }

  /** Comută filtrul pentru restanțe. */
  protected onOnlyOverdue(value: boolean): void {
    this.pageFirst.set(0);
    void this.store.setOnlyOverdue(value);
  }

  /** Schimbă tipul de grupare. */
  protected onGrouping(value: TaskGrouping | null): void {
    this.pageFirst.set(0);
    this.store.setGrouping(value ?? 'due');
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

  /** Reîncarcă sarcinile de la backend. */
  protected refresh(): void {
    void this.store.load();
  }

  /** Comută restrângerea unui grup după poziție. */
  protected toggleGroup(index: number, doneGroup: boolean): void {
    if (doneGroup) {
      this.openDoneState.update((current: ReadonlySet<number>) => {
        const next = new Set<number>(current);
        if (next.has(index)) {
          next.delete(index);
        } else {
          next.add(index);
        }
        return next;
      });
      return;
    }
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

  /** Comută selecția unei sarcini. */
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
  protected onRowClick(event: MouseEvent, task: Task): void {
    const target: HTMLElement | null =
      event.target instanceof HTMLElement ? event.target : null;
    if (target?.closest('button, a, input, label, p-checkbox, p-select, p-menu')) {
      return;
    }
    this.toggleSelection(task.id, !this.selectedIds().has(task.id));
  }

  /** Golește selecția. */
  protected clearSelection(): void {
    this.selectedState.set(new Set<number>());
  }

  /** Comută finalizarea unei sarcini; eroarea revine ca notificare. */
  protected toggleDone(task: Task, done: boolean): void {
    void this.store.toggleDone(task.id, done).catch((cause: unknown) =>
      this.toast.error(appErrorMessage(cause, this.ro)),
    );
  }

  /** Șterge sarcinile selectate (cu acțiune de anulare în store). */
  protected deleteSelected(): void {
    const ids: readonly number[] = [...this.selectedIds()];
    if (ids.length === 0) {
      return;
    }
    this.clearSelection();
    void this.deleteWithToast(ids);
  }

  /** Șterge logic sarcinile date și afișează eroarea, dacă apare, ca notificare. */
  private async deleteWithToast(ids: readonly number[]): Promise<void> {
    try {
      await this.store.softDelete(ids);
    } catch (cause) {
      this.toast.error(appErrorMessage(cause, this.ro));
    }
  }

  /** Marchează sarcinile selectate ca finalizate. */
  protected markSelectedDone(): void {
    const ids: readonly number[] = [...this.selectedIds()];
    this.runBulk(() => this.store.bulkMarkDone(ids, true));
  }

  /** Rulează o operație în bloc și golește selecția; erorile devin notificări. */
  private runBulk(action: () => Promise<void>): void {
    this.clearSelection();
    void action().catch((cause: unknown) => this.toast.error(appErrorMessage(cause, this.ro)));
  }

  /** Deschide foaia de creare. */
  protected openCreate(): void {
    void this.dialogs.open<TaskFormValue>(TaskDialog, {
      heading: this.ro.tasks.createTitle,
      data: { task: null, defaultEventId: this.eventContext.selectedId() },
    });
  }

  /** Deschide foaia de editare pentru o sarcină. */
  protected openEdit(task: Task): void {
    void this.dialogs.open<TaskFormValue>(TaskDialog, {
      heading: this.ro.tasks.editTitle,
      data: { task, defaultEventId: this.eventContext.selectedId() },
    });
  }

  /** Șterge o sarcină (cu acțiune de anulare). */
  protected deleteTask(task: Task): void {
    void this.deleteWithToast([task.id]);
  }

  /** Deschide meniul contextual al rândului. */
  protected openRowMenu(event: MouseEvent, task: Task): void {
    this.rowMenu.set([
      {
        label: task.done ? this.ro.tasks.markUndoneButton : this.ro.tasks.markDoneButton,
        icon: 'pi pi-check',
        command: () => this.toggleDone(task, !task.done),
      },
      {
        label: this.ro.tasks.editButton,
        icon: 'pi pi-pencil',
        command: () => this.openEdit(task),
      },
      {
        label: this.ro.tasks.deleteButton,
        icon: 'pi pi-trash',
        command: () => this.deleteTask(task),
      },
    ]);
  }

  /** Gestionează tasta Delete pentru a șterge sarcinile selectate. */
  protected onTableKeydown(event: KeyboardEvent): void {
    if (event.key === 'Delete' && this.hasSelection()) {
      event.preventDefault();
      this.deleteSelected();
    }
  }

  /** Eticheta categoriei sarcinii. */
  protected categoryText(row: TaskRow): string {
    return row.categoryLabelKey ?? this.ro.tasks.noCategory;
  }

  /** Numele evenimentului după identificator; `null` pentru sarcina generală. */
  protected eventName(id: number | null): string | null {
    if (id === null) {
      return null;
    }
    return this.eventContext.events().find((event: Event) => event.id === id)?.name ?? null;
  }

  /** Textul secundar cu lunile înainte de eveniment, dacă este cazul. */
  protected monthsText(task: Task): string {
    const event: Event | undefined = this.eventContext.events().find(
      (item: Event) => item.id === task.eventId,
    );
    const months: number | null = monthsBeforeEvent(event?.date ?? null, task.dueOn);
    if (months === null) {
      return '';
    }
    return this.ro.tasks.monthsBefore
      .replace('{N}', String(months))
      .replace('{EVENT}', event?.name ?? '');
  }

  /** Câmpul de căutare pentru focusarea cu mod+F. */
  protected registerSearch(el: HTMLInputElement): void {
    this.searchInput = el;
  }

  /** Pune focusul pe câmpul de căutare. */
  protected focusSearch(): void {
    this.searchInput?.focus();
  }

  /** Lista de categorii pentru filtre și etichete. */
  private categoryOptionsList(): readonly Nomenclature[] {
    return [];
  }
}

/** O opțiune pentru selectoarele PrimeNG (valoare + etichetă). */
interface TaskSelectOption {
  readonly value: number | string | null;
  readonly label: string;
}

/** Un grup vizibil, cu starea sa de restrângere. */
interface VisibleTaskGroup {
  readonly group: TaskGroup;
  readonly collapsed: boolean;
  readonly doneGroup: boolean;
}

/** O intrare de tabel: antet de grup sau sarcină. */
type TaskTableEntry =
  | {
      readonly kind: 'group';
      readonly index: number;
      readonly group: TaskGroup;
      readonly collapsed: boolean;
      readonly doneGroup: boolean;
    }
  | { readonly kind: 'row'; readonly row: TaskRow };